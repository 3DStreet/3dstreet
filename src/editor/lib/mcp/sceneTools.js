/**
 * MCP-only scene persistence tools: saveScene / loadScene.
 *
 * WebMCP round 3: an agent built a street, the session reloaded, and the
 * scene was blank — nothing on the tool surface could persist it. These wrap
 * the same save/load paths the toolbar and Scenes modal use. After the
 * first save the editor's autosave (Save.component.jsx, debounced on
 * `historychanged`) persists every later edit by the author, so an agent
 * only needs saveScene once per new scene. loadScene is the "resume"
 * fallback: the agent keeps the scene id in its own memory across sessions
 * and reopens it on request.
 *
 * Flagged `mutating: true` so the read-only gate blocks them like commands.
 */

import useStore from '@/store.js';
import { sceneJsonBaseURL } from '@shared/utils/emulators.js';
import { auth } from '@shared/services/firebase';
import {
  createElementsForScenesFromJSON,
  saveSceneWithScreenshot
} from '../SceneUtils.js';
import { scenePath } from '@/tested/scene-url-utils.js';
import { sceneSaveMode } from '../sceneAccess.js';
import { scenePersistence } from '../scenePersistence.js';

const UUID_RE = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;

export function sceneUrlFor(sceneId) {
  // Path form so the link is server-visible (social unfurls / OG tags, #1970)
  return `${window.location.origin}${scenePath(sceneId)}`;
}

/**
 * Whether edits in this tab are being persisted: a cloud scene id exists and
 * the signed-in user can save it in place (`sceneSaveMode`, the one answer
 * to "can I save this?": their own scene, or a team scene this tab holds the
 * edit lock of). `persistence` is where the edits stand (scenePersistence).
 */
export function describeSaveState(currentUser) {
  const sceneId = STREET.utils.getCurrentSceneId?.() || null;
  const saveMode = currentUser ? sceneSaveMode(currentUser) : null;
  const canSave = saveMode === 'own' || saveMode === 'team';
  const sceneUrl = sceneId ? sceneUrlFor(sceneId) : null;
  return {
    sceneId,
    sceneUrl,
    isAuthor: canSave,
    saved: !!sceneId && canSave,
    signedIn: !!currentUser,
    saveMode,
    persistence: scenePersistence.describe({
      sceneId,
      sceneUrl,
      canSaveInPlace: canSave,
      signedIn: !!currentUser,
      saveMode
    })
  };
}

/**
 * The trailing lines of a mutating tool result: where the edits stand, and,
 * while nothing is being autosaved, what to do about it. Agents otherwise
 * built whole streets that vanished on reload, and 24 shapes before a first
 * save (#2224).
 */
export function persistenceLines(currentUser) {
  const state = describeSaveState(currentUser);
  const { status, unsavedEdits, sceneUrl, lastError } = state.persistence;
  const lines = [
    `persistence: ${JSON.stringify({ status, unsavedEdits, sceneUrl, ...(lastError ? { lastError } : {}) })}`
  ];
  const nudge = saveNudge(currentUser, state);
  if (nudge) lines.push(nudge);
  else if (status === 'failed') {
    lines.push(`nextStep: ${state.persistence.guidance}`);
  }
  return lines;
}

/** One-line nudge appended to mutation results while edits are unsaved. */
export function saveNudge(currentUser, state = describeSaveState(currentUser)) {
  if (state.saved) return null;
  if (!state.signedIn) {
    return 'nextStep: edits are NOT persisted (signed out) and are lost if this tab closes or reloads. Ask the user to sign in in the 3DStreet tab, then call saveScene; the scene URL it returns is how to reopen this work later.';
  }
  if (
    ['team-locked', 'team-viewer', 'team-inactive'].includes(state.saveMode)
  ) {
    return `nextStep: edits are NOT persisted. ${state.persistence.guidance}`;
  }
  if (state.sceneId) {
    return "nextStep: edits are NOT persisted — this scene belongs to another user. Call saveScene to save a copy under the user's account (returns the new scene URL).";
  }
  return 'nextStep: edits are NOT persisted yet and are lost if this tab closes or reloads. Call saveScene now (autosave takes over afterwards) and give the user the scene URL it returns, before making more edits.';
}

async function saveSceneHandler(args, currentUser) {
  if (!currentUser) {
    // The agent cannot sign in on the user's behalf; open the modal so the
    // human sees exactly what is needed.
    useStore.getState().setModal('signin');
    throw new Error(
      'Not signed in. The sign-in modal is now open in the 3DStreet tab — ask the user to sign in, then call saveScene again.'
    );
  }
  if (args?.title) {
    useStore.getState().setSceneTitle(String(args.title));
  }
  const before = describeSaveState(currentUser);
  let sceneId;
  try {
    sceneId = await saveSceneWithScreenshot(currentUser, false, false);
  } catch (error) {
    console.error('saveScene tool: cloud write failed:', error);
    throw new Error(
      `Cloud write failed: ${error?.message || error}. Edits exist only in this tab: do not close or reload it. Retry saveScene; if it fails again, tell the user.`
    );
  }
  if (!sceneId) {
    // A team rule or a cancelled prompt stopped the save; its notice (in
    // editorNotices below) says which.
    throw new Error(
      `Nothing was saved (persistence: ${describeSaveState(currentUser).persistence.status}). The editor declined the save; its notice says why.`
    );
  }
  return {
    message:
      before.sceneId && !before.isAuthor
        ? 'Saved a copy under your account (original belongs to another user). Autosave is now on for this copy.'
        : 'Scene saved. Autosave is now on: every further edit in this tab persists automatically.',
    sceneId,
    title: useStore.getState().sceneTitle || null,
    sceneUrl: sceneUrlFor(sceneId),
    resume: `To reopen this scene in a future session, open the sceneUrl or call loadScene with sceneId "${sceneId}".`,
    persistence: describeSaveState(currentUser).persistence
  };
}

async function loadSceneHandler(args) {
  const match = UUID_RE.exec(String(args?.sceneId || ''));
  if (!match) {
    throw new Error(
      'sceneId must be a scene UUID (or a 3DStreet URL containing /scenes/<uuid>)'
    );
  }
  const sceneId = match[0].toLowerCase();
  // Same endpoint the /scenes/<id> loader fetches at startup
  // (set-loader-from-hash in json-utils_1.1.js), including its localhost
  // rewrite to the dev deployment or the local functions emulator.
  const base = sceneJsonBaseURL();
  // Signed in, send the ID token so the author can load their private
  // scenes (#1267); getScene ignores it for the others.
  await auth.authStateReady();
  const headers = auth.currentUser
    ? { Authorization: `Bearer ${await auth.currentUser.getIdToken()}` }
    : {};
  const response = await fetch(`${base}/scenes/${sceneId}.json`, { headers });
  if (response.status === 403) {
    throw new Error(`Scene ${sceneId} is private`);
  }
  if (response.status === 404) {
    throw new Error(`Scene ${sceneId} not found`);
  }
  if (!response.ok) {
    throw new Error(
      `Could not fetch scene ${sceneId} (HTTP ${response.status})`
    );
  }
  const json = await response.json();
  if (!Array.isArray(json?.data)) {
    throw new Error(`Scene ${sceneId} has no scene data`);
  }
  useStore.getState().startLoadingScene('Loading scene from cloud...');
  createElementsForScenesFromJSON(json.data, json.memory);
  window.history.pushState(null, '', scenePath(sceneId));
  AFRAME.scenes[0].setAttribute('metadata', 'sceneId', sceneId);
  if (json.author) {
    AFRAME.scenes[0].setAttribute('metadata', 'authorId', json.author);
  }
  if (json.title) {
    useStore.getState().setSceneTitle(json.title);
  }
  useStore.getState().setSceneVisibility(json.visibility);
  useStore.getState().setSceneAllowRemix(json.allowRemix);
  useStore
    .getState()
    .setSceneTeam({ orgId: json.orgId, projectId: json.projectId });
  useStore.getState().setSceneRevision(json.revision);
  return {
    message: 'Scene loaded; replaced the previous scene contents in this tab.',
    sceneId,
    title: json.title || null,
    sceneUrl: sceneUrlFor(sceneId)
  };
}

export const mcpSceneTools = [
  {
    name: 'saveScene',
    description:
      "Persist the current scene to the signed-in user's cloud account. Edits are NOT saved until this is called once, and are lost if the tab closes or reloads; afterwards autosave persists every further edit in this tab. Workflow for a new scene: setLatLon (if geographic), then saveScene with a title, BEFORE building anything substantial, so a closed tab loses at most the last few seconds. Do not call it for dry runs or speculative work you may throw away. Returns sceneId, sceneUrl and `persistence` (status confirmed once written) — always give the user the sceneUrl (or remember the sceneId) so the work can be reopened in a later session with loadScene. Every later mutation result carries a `persistence:` line (unsaved / pending / saving / confirmed / failed); getSessionInfo.persistence reports the same. Signed out: opens the sign-in modal and errors; ask the user to sign in, then retry. If the open scene belongs to someone else, saves a copy.",
    inputSchema: {
      type: 'object',
      properties: {
        title: {
          type: 'string',
          description:
            'Optional scene title to set before saving (e.g. "Geary Blvd BRT").'
        }
      },
      required: []
    },
    mutating: true,
    // WebMCP consequentialHint: writes to the user's cloud account.
    consequential: true,
    handler: saveSceneHandler
  },
  {
    name: 'loadScene',
    description:
      'Replace the current scene with a saved cloud scene by id — the way to resume earlier work (e.g. when the user says "resume my scene" and you remember its sceneId, or from a sceneUrl). Unsaved edits in the current scene are discarded, so saveScene first if they matter.',
    inputSchema: {
      type: 'object',
      properties: {
        sceneId: {
          type: 'string',
          description:
            'Scene UUID, or a 3DStreet URL containing /scenes/<uuid>.'
        }
      },
      required: ['sceneId']
    },
    mutating: true,
    // WebMCP consequentialHint: discards unsaved edits in the open scene.
    consequential: true,
    handler: loadSceneHandler
  }
];
