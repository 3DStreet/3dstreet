/**
 * One editor at a time on team scenes (#1267 Phase 2, docs/team-scenes.md).
 *
 * The scene doc's editLock is { uid, name (@username), expiresAt }. This tab takes it
 * when a team editor opens the scene in the editor, renews it every 30
 * seconds (it lasts 2 minutes, so a closed tab frees it within 2 minutes),
 * and releases it when leaving the scene or the editor. Firestore rules
 * refuse saves without it. While someone else holds it, this tab retries
 * every 30 seconds and takes it as soon as it's free. Owners and admins can
 * take it over.
 *
 * Getting the lock never overwrites someone else's work: each in-place save
 * of a team scene increments the doc's `revision`, and this tab knows the
 * revision it has (store.sceneRevision). When it takes the lock (first time,
 * after waiting, or taking over) and the doc's revision differs, it reloads
 * the scene from that doc first. Changes made here while someone else held
 * the lock are discarded: nothing was saved while it was theirs.
 *
 * State lives in the store (editLock: { status, holderName, holderUid,
 * reloaded }): status 'none' | 'acquiring' | 'mine' | 'other'; reloaded is
 * true when getting the lock reloaded the scene.
 */
import {
  doc,
  increment,
  runTransaction,
  serverTimestamp,
  Timestamp,
  updateDoc
} from 'firebase/firestore';
import { db } from '@shared/services/firebase';
import useStore from '@/store';
import { createElementsForScenesFromJSON } from '@/editor/lib/SceneUtils';
import { formatSharedMessage } from '@shared/i18n/sharedMessages';
import { publicNameOf } from '@shared/utils/username';

const LOCK_TTL_MS = 2 * 60 * 1000;
const RENEW_MS = 30 * 1000;
const NONE = {
  status: 'none',
  holderName: null,
  holderUid: null,
  reloaded: false
};

let current = null; // { sceneId, user, timer }

const setState = (state) => useStore.getState().setEditLock(state);

const isLive = (lock) =>
  typeof lock?.expiresAt?.toMillis === 'function' &&
  lock.expiresAt.toMillis() > Date.now();

/**
 * Take (or renew) the lock in a transaction. `force` takes it over from
 * someone else (owners and admins; the rules check). Returns the new status,
 * with the doc as read by the transaction (scene) when the lock is ours.
 */
async function claim(sceneId, user, options) {
  const next = await claimLock(sceneId, user, options);
  // A lock taken while its holder's @username lookup failed has no name.
  if (next.status === 'other' && !next.holderName) {
    next.holderName = await publicNameOf(next.holderUid);
  }
  return next;
}

async function claimLock(sceneId, user, { force = false } = {}) {
  const ref = doc(db, 'scenes', sceneId);
  // Anyone who can open the scene reads the lock: the @username only.
  const name = await publicNameOf(user.uid);
  return runTransaction(db, async (tx) => {
    const snapshot = await tx.get(ref);
    if (!snapshot.exists()) return NONE;
    const lock = snapshot.data().editLock;
    if (!force && isLive(lock) && lock.uid !== user.uid) {
      return { status: 'other', holderName: lock.name, holderUid: lock.uid };
    }
    // A renewal keeps a live lock of ours; anything else is a fresh take,
    // even when this tab still thinks it holds it (it expired meanwhile,
    // e.g. the laptop slept, and someone else may have saved since).
    const renewed = isLive(lock) && lock.uid === user.uid;
    tx.update(ref, {
      editLock: {
        uid: user.uid,
        name,
        expiresAt: Timestamp.fromMillis(Date.now() + LOCK_TTL_MS)
      }
    });
    return {
      status: 'mine',
      holderName: null,
      holderUid: user.uid,
      scene: snapshot.data(),
      renewed
    };
  });
}

/**
 * Replace the open scene with the doc's content, keeping the lock: the
 * store's scene fields are restored in the same synchronous step, so the
 * lock controller (EditLockBanner) never sees the scene go away.
 */
function reloadScene(sceneId, scene) {
  const store = useStore.getState();
  store.startLoadingScene(formatSharedMessage('sceneLoading'));
  createElementsForScenesFromJSON(scene.data, scene.memory);
  AFRAME.scenes[0].setAttribute('metadata', 'sceneId', sceneId);
  AFRAME.scenes[0].setAttribute('metadata', 'authorId', scene.author);
  store.setSceneTitle(scene.title);
  store.setSceneVisibility(scene.visibility);
  store.setSceneAllowRemix(scene.allowRemix);
  store.setSceneTeam({ orgId: scene.orgId, projectId: scene.projectId });
  store.setSceneRevision(scene.revision);
}

/**
 * Apply a claim's result. Getting the lock (anything but renewing a live
 * lock this tab held) reloads the scene when Firestore has a newer revision
 * than this tab.
 */
function apply(sceneId, next) {
  const before = useStore.getState().editLock.status;
  const { scene, renewed, ...state } = next;
  let reloaded = false;
  if (
    state.status === 'mine' &&
    (before !== 'mine' || !renewed) &&
    scene &&
    (scene.revision || 0) !== useStore.getState().sceneRevision
  ) {
    reloadScene(sceneId, scene);
    reloaded = true;
  }
  setState({ ...state, reloaded });
}

async function tick() {
  if (!current) return;
  const { sceneId, user } = current;
  try {
    const next = await claim(sceneId, user);
    if (current?.sceneId !== sceneId) return; // left meanwhile
    apply(sceneId, next);
  } catch (error) {
    // e.g. offline: keep the last state; the lock expires on its own if
    // this tab can't renew it.
    console.warn('editLock: could not renew the lock', error);
  }
}

/** Start editing `sceneId` as `user` (a team editor). Idempotent. */
export function startEditLock(sceneId, user) {
  if (current?.sceneId === sceneId && current.user.uid === user.uid) return;
  stopEditLock();
  current = { sceneId, user, timer: setInterval(tick, RENEW_MS) };
  setState({ status: 'acquiring', holderName: null, holderUid: null });
  tick();
}

/** Stop editing: release the lock if this tab holds it. */
export function stopEditLock() {
  if (!current) return;
  const { sceneId, timer } = current;
  clearInterval(timer);
  const held = useStore.getState().editLock.status === 'mine';
  current = null;
  setState(NONE);
  if (held) {
    updateDoc(doc(db, 'scenes', sceneId), { editLock: null }).catch((error) =>
      console.warn('editLock: could not release the lock', error)
    );
  }
}

/** Take the lock over from its holder (owners and admins). */
export async function takeOverEditLock() {
  if (!current) return;
  const { sceneId, user } = current;
  const next = await claim(sceneId, user, { force: true });
  if (current?.sceneId === sceneId) apply(sceneId, next);
}

/** Try right away instead of waiting for the next 30-second retry. */
export const retryEditLock = () => tick();

// Best-effort release when the tab goes away; the 2-minute expiry covers a
// release that doesn't reach Firestore.
window.addEventListener('pagehide', stopEditLock);

/** True while `lock` (a scene doc's editLock) is held: unexpired. */
export const isEditLockLive = isLive;

/**
 * Rename a team scene from outside the editor (the Open window's card
 * menu). The rules accept a team scene write only from the lock holder, so
 * this takes the lock (only when nobody holds it, us in another window
 * included: an open editor would save its own title over this one), writes
 * the title, and releases it. The revision bump makes a tab that has the
 * scene open reload it before its next save. Throws { code: 'locked',
 * holderName } when the scene is being edited.
 */
export async function renameTeamScene(sceneId, title, user) {
  const ref = doc(db, 'scenes', sceneId);
  const name = await publicNameOf(user.uid);
  await runTransaction(db, async (tx) => {
    const snapshot = await tx.get(ref);
    const lock = snapshot.data()?.editLock;
    if (isLive(lock)) {
      throw Object.assign(new Error('locked'), {
        code: 'locked',
        holderName: lock.name,
        holderUid: lock.uid
      });
    }
    tx.update(ref, {
      editLock: {
        uid: user.uid,
        name,
        expiresAt: Timestamp.fromMillis(Date.now() + LOCK_TTL_MS)
      }
    });
  });
  try {
    await updateDoc(ref, {
      title,
      updateTimestamp: serverTimestamp(),
      lastEditedBy: user.uid,
      revision: increment(1)
    });
  } finally {
    await updateDoc(ref, { editLock: null }).catch((error) =>
      console.warn('editLock: could not release the lock', error)
    );
  }
}
