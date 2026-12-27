/**
 * One editor at a time on team scenes (#1267 Phase 2, docs/team-scenes.md).
 *
 * The scene doc's editLock is { uid, name (@username), expiresAt }. This tab takes it
 * when a team editor opens the scene in the editor, renews it every 30
 * seconds (it lasts 2 minutes, so a closed tab frees it within 2 minutes
 * at most), and releases it when leaving the scene or the editor, or when
 * the tab closes (sendReleaseOnClose). Firestore rules
 * refuse saves without it. When someone else holds it, this tab goes to the
 * viewer and only watches (watchEditLock): a tab left waiting never takes the
 * lock, the user does by opening the editor. Owners and admins can take it
 * over.
 *
 * Getting the lock never overwrites someone else's work: each in-place save
 * of a team scene increments the doc's `revision`, and this tab knows the
 * revision it has (store.sceneRevision). When it takes the lock (first time,
 * after waiting, or taking over) and the doc's revision differs, it reloads
 * the scene from that doc first. Commands are refused until it has the lock
 * (#2196), so that reload drops no changes.
 *
 * State lives in the store (editLock: { status, holderName, holderUid,
 * reloaded, freed }): status 'none' | 'acquiring' | 'mine' | 'other'; reloaded
 * is true when getting the lock reloaded the scene, freed when the lock this
 * tab was waiting for became free.
 */
import {
  doc,
  onSnapshot,
  runTransaction,
  Timestamp,
  updateDoc
} from 'firebase/firestore';
import {
  auth,
  currentAppCheckToken,
  db,
  firebaseConfig
} from '@shared/services/firebase';
import { isEmulatorMode } from '@shared/utils/emulators';
import useStore from '@/store';
import { createElementsForScenesFromJSON } from '@/editor/lib/SceneUtils';
import { formatSharedMessage } from '@shared/i18n/sharedMessages';
import { publicNameOf } from '@shared/utils/username';

const LOCK_TTL_MS = 2 * 60 * 1000;
const RENEW_MS = 30 * 1000;
const EXPIRY_CHECK_MS = 10 * 1000;
const NONE = {
  status: 'none',
  holderName: null,
  holderUid: null,
  reloaded: false
};

let current = null; // { sceneId, user, timer }
let watching = null; // { sceneId, stop }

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
 * lock controller (EditAccess) never sees the scene go away.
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

/*
 * Releasing on tab close. A Firestore SDK write in `pagehide` rarely lands:
 * the SDK sends it asynchronously over a stream the browser tears down with
 * the page, so the lock lingered its full 2 minutes. A keepalive fetch is
 * the one request the browser finishes after the page is gone, so the
 * release also goes that way, straight to Firestore's REST API (the same
 * rules apply: only the holder may clear it). There's no time to get tokens
 * during unload, so each renewal caches them: a Firebase ID token lasts an
 * hour, an App Check token at least as long, and renewals run every 30 s.
 */
let closeCredentials = null; // { idToken, appCheckToken }
let pausedOnPageHide = null; // { sceneId, user } for bfcache restore

async function cacheCloseCredentials() {
  // The emulators live elsewhere: the SDK release reaches them as is.
  if (isEmulatorMode()) {
    closeCredentials = null;
    return;
  }
  const owner = current;
  if (!owner) return;
  try {
    const idToken = await auth.currentUser?.getIdToken();
    const appCheckToken = idToken ? await currentAppCheckToken() : null;
    // Discard if stopEditLock or another lock superseded this one mid-await.
    if (current !== owner) return;
    closeCredentials = idToken ? { idToken, appCheckToken } : null;
  } catch {
    if (current === owner) closeCredentials = null;
  }
}

/** Clear `sceneId`'s lock with a request that outlives the page. */
export function sendReleaseOnClose(sceneId, credentials = closeCredentials) {
  if (!credentials?.idToken || !firebaseConfig?.projectId) return false;
  const url =
    `https://firestore.googleapis.com/v1/projects/${firebaseConfig.projectId}` +
    `/databases/(default)/documents/scenes/${encodeURIComponent(sceneId)}` +
    '?updateMask.fieldPaths=editLock';
  try {
    fetch(url, {
      method: 'PATCH',
      keepalive: true,
      headers: {
        Authorization: `Bearer ${credentials.idToken}`,
        'Content-Type': 'application/json',
        ...(credentials.appCheckToken && {
          'X-Firebase-AppCheck': credentials.appCheckToken
        })
      },
      body: JSON.stringify({ fields: { editLock: { nullValue: null } } })
    }).catch(() => {});
    return true;
  } catch {
    // A browser without keepalive: the SDK release and the expiry remain.
    return false;
  }
}

async function tick() {
  if (!current) return;
  const { sceneId, user } = current;
  try {
    const next = await claim(sceneId, user);
    if (current?.sceneId !== sceneId) return; // left meanwhile
    apply(sceneId, next);
    if (next.status === 'mine') cacheCloseCredentials();
  } catch (error) {
    // e.g. offline: keep the last state; the lock expires on its own if
    // this tab can't renew it.
    console.warn('editLock: could not renew the lock', error);
  }
}

/** Start editing `sceneId` as `user` (a team editor). Idempotent. */
export function startEditLock(sceneId, user) {
  pausedOnPageHide = null;
  if (current?.sceneId === sceneId && current.user.uid === user.uid) return;
  stopEditLock();
  current = { sceneId, user, timer: setInterval(tick, RENEW_MS) };
  setState({ status: 'acquiring', holderName: null, holderUid: null });
  tick();
}

/** Stop editing: release the lock if this tab holds it. */
export function stopEditLock() {
  pausedOnPageHide = null;
  if (watching) {
    stopWatching();
    setState(NONE);
  }
  if (!current) return;
  const { sceneId, timer } = current;
  clearInterval(timer);
  // Never kept past the lock (a sign-out, another user in this tab).
  closeCredentials = null;
  const held = useStore.getState().editLock.status === 'mine';
  current = null;
  setState(NONE);
  if (held) {
    updateDoc(doc(db, 'scenes', sceneId), { editLock: null }).catch((error) =>
      console.warn('editLock: could not release the lock', error)
    );
  }
}

function stopWatching() {
  watching?.stop();
  watching = null;
}

/**
 * Wait in the viewer for the lock someone else has on `sceneId`, without
 * taking it: follows who holds it, and once it is released or has expired (a
 * closed tab changes nothing in the doc) the status is 'none', freed.
 */
export function watchEditLock(sceneId) {
  if (watching?.sceneId === sceneId) return;
  stopWatching();
  // Not ours, so there is nothing to release.
  clearInterval(current?.timer);
  current = null;
  let lock;
  const check = () => {
    if (lock === undefined || watching?.stop !== stop) return;
    if (!isLive(lock)) {
      stopWatching();
      setState({ ...NONE, freed: true });
      return;
    }
    const { holderUid, holderName } = useStore.getState().editLock;
    if (lock.uid === holderUid && (!lock.name || lock.name === holderName)) {
      return;
    }
    setState({
      ...NONE,
      status: 'other',
      holderName: lock.name || null,
      holderUid: lock.uid
    });
  };
  const timer = setInterval(check, EXPIRY_CHECK_MS);
  let unsubscribe = null;
  const stop = () => {
    clearInterval(timer);
    unsubscribe?.();
  };
  watching = { sceneId, stop };
  unsubscribe = onSnapshot(
    doc(db, 'scenes', sceneId),
    (snapshot) => {
      lock = snapshot.data()?.editLock ?? null;
      check();
    },
    (error) => console.warn('editLock: could not watch the lock', error)
  );
  // The first snapshot can come from the cache, before onSnapshot returns.
  if (watching?.stop !== stop) unsubscribe();
}

/**
 * Take the lock over from its holder (owners and admins; the rules check).
 * Opens the editor in the same step: a render in between would find this tab
 * holding a lock in the viewer, and release it (EditAccess).
 */
export async function takeOverEditLock(sceneId, user) {
  const next = await claim(sceneId, user, { force: true });
  // Left the scene meanwhile: the lock expires by itself.
  if (watching?.sceneId !== sceneId || next.status !== 'mine') return;
  stopWatching();
  current = { sceneId, user, timer: setInterval(tick, RENEW_MS) };
  // First, as it ends playing: apply() may reload the scene.
  useStore.getState().setIsInspectorEnabled(true);
  apply(sceneId, next);
  cacheCloseCredentials();
}

/**
 * The tab is going away: release with a keepalive request (see
 * sendReleaseOnClose), and through the SDK as before. Whichever lands
 * first clears the lock; the other is then refused by the rules, harmlessly.
 * The 2-minute expiry still covers a release that reaches neither.
 * If the browser puts the page in bfcache (`event.persisted`), remember the
 * active session so `resumeOnPageShow` re-acquires the lock on Back/Forward.
 */
export function releaseOnPageHide(event) {
  const resumeTarget =
    event?.persisted && current
      ? { sceneId: current.sceneId, user: current.user }
      : null;
  if (current && useStore.getState().editLock.status === 'mine') {
    sendReleaseOnClose(current.sceneId);
  }
  stopEditLock();
  pausedOnPageHide = resumeTarget;
}

export function resumeOnPageShow(event) {
  if (!event?.persisted || !pausedOnPageHide) return;
  const { sceneId, user } = pausedOnPageHide;
  pausedOnPageHide = null;
  if (!current) startEditLock(sceneId, user);
}

window.addEventListener('pagehide', releaseOnPageHide);
window.addEventListener('pageshow', resumeOnPageShow);
