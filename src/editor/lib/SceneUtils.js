import posthog from 'posthog-js';
import useStore from '@/store.js';
import { inactiveBillingOrgOf } from '@shared/utils/teamWallet';
import { resolveSavedCameraStates } from '@/tested/scene-camera-pose.js';
import {
  createScene,
  updateScene,
  uploadThumbnailImage
} from '@/editor/api/scene';
import { createUniqueId } from '@/editor/lib/entity.jsx';
import { formatSharedMessage } from '@shared/i18n/sharedMessages';
import {
  activeTeamTarget,
  isTeamEditorRole,
  sceneSaveMode,
  teamRoleOf
} from '@/editor/lib/sceneAccess';
import { mayPublishTeamScene } from '@shared/utils/teamPermissions';
import { getCurrentCameraState } from '@/editor/lib/cameraUtils.js';
import { scenePath, clearedSceneUrl } from '@/tested/scene-url-utils.js';
import { doc, getDoc } from 'firebase/firestore';
import { db } from '@shared/services/firebase';
import { dialog } from '@shared/dialog';
import { formatSharedMessage as t } from '@shared/i18n/sharedMessages';
import { promptStreetmixURL } from '@/editor/lib/importPrompts.js';
import { publicNameOf } from '@shared/utils/username';
import { scenePersistence } from './scenePersistence.js';
import {
  MAX_SCENE_BYTES,
  SceneTooLargeError,
  WARN_SCENE_BYTES,
  isTooLargeError,
  largestLayers,
  sceneDocBytes
} from '@/editor/lib/sceneDocSize';

// A new scene is edited, so it opens the editor when started from the viewer's
// File menu (#2196). Called right before the old scene is erased, in the same
// task: that also ends play while its scene is still there.
function openEditorForNewScene() {
  const { isInspectorEnabled, setIsInspectorEnabled } = useStore.getState();
  if (!isInspectorEnabled) setIsInspectorEnabled(true);
}

export function createBlankScene() {
  // Order matters, all in one task so nothing renders in between:
  // 1. erase the old scene, 2. put the camera where a bare boot puts it,
  // 3. announce the new scene. A blank scene has no saved pose to fly to,
  // so it opens the way an empty editor does — snapped to the default
  // overview at the default fov — with no load fly-in. The New modal saves
  // the new scene on this very event, so by then the camera already IS the
  // default pose rather than the previous scene's (#2037).
  openEditorForNewScene();
  STREET.utils.newScene();
  // A ?camera= deep link parked by a cloud load that never finished must
  // not ride into the next scene loaded after this one.
  delete AFRAME.scenes[0].pendingSceneLoadCamera;
  AFRAME.INSPECTOR?.controls?.snapToDefaultView?.();
  // Emit through the shared helper (not a bare emit) so the parked
  // "last newScene detail" a late-initializing viewport replays is this
  // scene's, not the previous scene's saved camera pose.
  STREET.utils.emitNewScene({ skipFlyIn: true });
}

// Resolves false, leaving the current scene untouched, when the prompt is
// cancelled (in-app dialog, #2192: window.prompt throws in in-app browsers).
export async function inputStreetmix() {
  const streetmixURL = await promptStreetmixURL(
    'https://streetmix.net/kfarr/3/example-street'
  );
  if (!streetmixURL) return false;
  openEditorForNewScene();

  // Clear the scene and its URL. The URL matters: the scene id is also read
  // from a /scenes/UUID path (getCurrentSceneId), so keeping the previous
  // scene's path made the import's first save a copy of that scene, which
  // lost a "New scene in <project>" target and landed in My Scenes. The
  // reset runs right away, before the hash is set below.
  STREET.utils.newScene(true, true);

  setTimeout(function () {
    window.location.hash = streetmixURL;
  });

  AFRAME.scenes[0].addEventListener(
    'managed-street-streetmix-loaded',
    () => {
      // setTimeout very important here, otherwise all entities are positionned at 0,0,0 when reloading the scene
      setTimeout(() => {
        AFRAME.scenes[0].emit('newScene');
      });
    },
    { once: true }
  );

  AFRAME.INSPECTOR.execute('entitycreate', {
    id: createUniqueId(),
    components: {
      'managed-street': {
        sourceType: 'streetmix-url',
        sourceValue: streetmixURL,
        synchronize: true,
        // managed-street fires streetmix_import_completed/_failed with
        // source 'dialog' (#1874).
        importSource: 'dialog'
      }
    }
  });
  return true;
}

export function createElementsForScenesFromJSON(streetData, memoryData) {
  // Clear the scene and its URL. The URL matters: the scene id is also read
  // from a /scenes/UUID path (getCurrentSceneId), so keeping the previous
  // scene's path made the import's first save a copy of that scene, which
  // lost a "New scene in <project>" target and landed in My Scenes. The
  // reset runs right away, before the hash is set below.
  STREET.utils.newScene(true, true);
  useStore.getState().updateLoadingProgress(20, 'Preparing scene...');

  const streetContainerEl = document.getElementById('street-container');

  if (!Array.isArray(streetData)) {
    console.error('Invalid data format. Expected an array.');
    return;
  }

  const processStreetDataForDuplicateIds = (data) => {
    // Keep track of IDs we've seen during processing
    const seenIds = new Set();
    let changeCounter = 0;

    // Main recursive function to process IDs and children
    const processItem = (obj) => {
      if (obj.id) {
        if (seenIds.has(obj.id)) {
          // If we've seen this ID before, generate a new one
          obj.id = createUniqueId();
          changeCounter++;
        } else {
          // First time seeing this ID, add it to seen set
          seenIds.add(obj.id);
        }
      }

      if (obj.children) {
        obj.children = obj.children.map(processItem);
      }

      return obj;
    };
    const output = data.map(processItem);
    if (changeCounter > 0) {
      console.log(`Duplicate IDs fixed: ${changeCounter} instances`);
    }
    return output;
  };

  const correctedStreetData = processStreetDataForDuplicateIds(streetData);

  STREET.utils.migrateDefaultSnapshotToViewerStart(
    correctedStreetData,
    memoryData
  );
  STREET.utils.createEntities(correctedStreetData, streetContainerEl);
  STREET.utils.resolveCloudAssetUrls(streetContainerEl);
  useStore.getState().updateLoadingProgress(80, 'Finalizing scene...');

  STREET.utils.emitNewScene({
    editorCameraState: resolveSavedCameraStates(memoryData).editorCameraState
  });
}

export function fileJSON(event) {
  let reader = new FileReader();

  reader.onload = function () {
    useStore.getState().startLoadingScene('Loading scene from file...');
    const data = JSON.parse(reader.result);
    // Pass the data and memory (which now contains snapshots)
    createElementsForScenesFromJSON(data.data, data.memory);
    // An imported file is a new, unsaved scene. Drop any /scenes/UUID left in
    // the URL by the previously open scene: getCurrentSceneId() falls back to
    // it once the metadata is cleared, which made the import look like that
    // (non-authored) cloud scene, so a title rename never saved it (#1973).
    window.history.replaceState(null, '', clearedSceneUrl(window.location));

    // Reset the file input value so it can be selected again
    // This fixes the issue where selecting a file a second time doesn't work
    event.target.value = '';
  };

  reader.readAsText(event.target.files[0]);
}

// Scene-title-based filename stem for exports (e.g. "Untitled.glb",
// "My Street.3dstreet.json") — callers append the extension.
export function getExportFilename() {
  const sceneTitle = useStore.getState().sceneTitle;
  const sanitized = sceneTitle
    ? sceneTitle.replace(/[<>:"/\\|?*]+/g, '').trim()
    : '';
  return sanitized || 'Untitled';
}

// Serialized scene JSON string (DOM → object, Firebase snapshot merge,
// filterJSONstreet). Shared by the JSON download (convertToObject) and the
// Export modal's code-view preview so both show/save the identical artifact.
export async function getSceneJsonString() {
  const entity = document.getElementById('street-container');
  const data = STREET.utils.convertDOMElToObject(entity);

  // Get current scene ID to fetch snapshots from Firebase
  const currentSceneId = STREET.utils.getCurrentSceneId();

  // If we have a scene ID, try to fetch snapshots from Firebase
  if (currentSceneId) {
    try {
      const { doc, getDoc } = await import('firebase/firestore');
      const { db } = await import('@shared/services/firebase');

      const sceneDocRef = doc(db, 'scenes', currentSceneId);
      const sceneSnapshot = await getDoc(sceneDocRef);

      if (sceneSnapshot.exists()) {
        const sceneData = sceneSnapshot.data();

        // Merge Firebase memory data (including snapshots) with local data
        if (sceneData.memory) {
          data.memory = {
            ...data.memory,
            ...sceneData.memory
          };
        }
      }
    } catch (firebaseError) {
      console.warn('Could not fetch snapshots from Firebase:', firebaseError);
      // Continue with export without snapshots
    }
  }

  return STREET.utils.filterJSONstreet(data);
}

export async function convertToObject() {
  try {
    posthog.capture('export_initiated', {
      export_type: 'json',
      scene_id: STREET.utils.getCurrentSceneId()
    });

    // A blob, not a data: URL: browsers cap the length of those, and the
    // scenes too large to save to the cloud are the ones that need this.
    const url = URL.createObjectURL(
      new Blob([await getSceneJsonString()], { type: 'application/json' })
    );

    const link = document.createElement('a');
    link.href = url;
    link.download = `${getExportFilename()}.3dstreet.json`;

    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60 * 1000);
    STREET.notify.successMessage('3DStreet JSON file saved successfully.');
  } catch (error) {
    STREET.notify.errorMessage(
      `Error trying to save 3DStreet JSON file. Error: ${error}`
    );
    console.error(error);
  }
}

export async function makeScreenshot(hideOverlays = false) {
  await new Promise((resolve, reject) => {
    const screenshotEl = document.getElementById('screenshot');
    screenshotEl.play();

    const screentockImgElement = document.getElementById(
      'screentock-destination'
    );
    screentockImgElement.addEventListener(
      'load',
      () => {
        resolve();
      },
      { once: true }
    );
    const oldVals = {
      showLogo: screenshotEl.getAttribute('screentock').showLogo,
      showTitle: screenshotEl.getAttribute('screentock').showTitle
    };
    screenshotEl.setAttribute('screentock', 'type', 'img');
    screenshotEl.setAttribute(
      'screentock',
      'imgElementSelector',
      '#screentock-destination'
    );
    if (hideOverlays) {
      screenshotEl.setAttribute('screentock', 'showLogo', false);
      screenshotEl.setAttribute('screentock', 'showTitle', false);
    }
    // take the screenshot
    screenshotEl.setAttribute('screentock', 'takeScreenshot', true);
    screenshotEl.setAttribute('screentock', 'showLogo', oldVals.showLogo);
    screenshotEl.setAttribute('screentock', 'showTitle', oldVals.showTitle);
  });
}

/**
 * Make the serialized scene fit to save: upload its embedded images, then
 * check its size. Resolves false when another scene was opened during an
 * upload: the content is still the old scene's, but the editor is not.
 */
async function prepareSceneContent(
  content,
  title,
  orgId,
  { isSameScene = () => true, retryFailed = true } = {}
) {
  // Rarely needed, so loaded on demand. Without it the images stay embedded
  // and the size check below decides.
  if (JSON.stringify(content.data).includes('data:image/')) {
    const inlineImages = await import('@/editor/lib/inlineImages').catch(
      (error) => console.warn('Could not load the image uploader:', error)
    );
    if (inlineImages) {
      content.data = await inlineImages.externalizeInlineImages(content.data, {
        orgId,
        retryFailed
      });
    }
  }
  const bytes = sceneDocBytes({ ...content, title });
  if (bytes > MAX_SCENE_BYTES) {
    throw new SceneTooLargeError(bytes, largestLayers(content.data));
  }
  const stillSame = isSameScene();
  if (stillSame) {
    useStore
      .getState()
      .setSceneSizeWarning(
        bytes > WARN_SCENE_BYTES
          ? { bytes, layers: largestLayers(content.data) }
          : null
      );
  }
  return stillSame;
}

/**
 * Save the open scene (toolbar, autosave, the saveScene tool). Records the
 * write in `scenePersistence` (#2224) so agents can tell a confirmed write
 * from a pending, refused or failed one. A failure is also kept in the store
 * (saveFailure) until a save succeeds or another scene opens, and rethrown.
 */
export async function saveScene(
  currentUser,
  doSaveAs,
  doPromptTitle,
  { autoSave = false } = {}
) {
  const startedOn = STREET.utils.getCurrentSceneId();
  const sceneEl = AFRAME.scenes?.[0];
  let sameScene = true;
  const onNewScene = () => {
    sameScene = false;
  };
  sceneEl?.addEventListener('newScene', onNewScene);
  const isStillSameScene = () =>
    sameScene && STREET.utils.getCurrentSceneId() === startedOn;
  const token = scenePersistence.beginSave();
  try {
    const sceneId = await writeScene(currentUser, doSaveAs, doPromptTitle, {
      isSameScene: () => sameScene,
      retryFailed: !autoSave
    });
    if (sameScene) {
      scenePersistence.endSave(token, { sceneId });
      if (sceneId) useStore.getState().setSaveFailure(null);
    }
    return sceneId;
  } catch (error) {
    if (isStillSameScene()) {
      scenePersistence.endSave(token, { error });
      useStore.getState().setSaveFailure({
        saveAs: !!doSaveAs,
        tooLarge: isTooLargeError(error),
        layers: error.layers || null
      });
    }
    throw error;
  } finally {
    sceneEl?.removeEventListener('newScene', onNewScene);
  }
}

async function writeScene(
  currentUser,
  doSaveAs,
  doPromptTitle,
  { isSameScene = () => true, retryFailed = true } = {}
) {
  const sceneTitle = useStore.getState().sceneTitle;
  let sceneId = STREET.utils.getCurrentSceneId();
  const store = useStore.getState();

  posthog.capture('saving_scene', {
    save_as: doSaveAs,
    user_id: currentUser ? currentUser.uid : null,
    scene_id: sceneId,
    scene_title: sceneTitle
  });

  if (!currentUser) {
    useStore.getState().openSignInToSave();
    return;
  }

  // Who may save what (#1267, sceneAccess.js): your personal scene, or a
  // team scene this tab holds the edit lock of, saves in place; anything
  // else saves as a copy, except a team scene you may not edit right now.
  // Moving into a team (ShareTeamSection): nothing to save in place until
  // the editor knows the scene is the team's; the move changes no content.
  if (store.isMovingScene && !doSaveAs) return;
  const saveMode = sceneSaveMode(currentUser);
  const teamNameOf = (orgId) =>
    (currentUser.orgs || []).find((org) => org.orgId === orgId)?.name || '';
  if (saveMode === 'team-inactive') {
    STREET.notify.warningMessage(
      formatSharedMessage('teamInactiveNotSaved', {
        team: teamNameOf(store.sceneOrgId)
      })
    );
    return;
  }
  // A new scene would land in Personal, and be public, without saying so.
  const inactiveOrgId = inactiveBillingOrgOf(currentUser);
  if (saveMode === 'new' && inactiveOrgId && !store.newSceneTarget) {
    STREET.notify.warningMessage(
      formatSharedMessage('teamInactiveNewScene', {
        team: teamNameOf(inactiveOrgId)
      })
    );
    return;
  }
  const isTeamBlocked =
    saveMode === 'team-locked' || saveMode === 'team-viewer';
  if (isTeamBlocked && !doSaveAs) {
    STREET.notify.warningMessage(
      saveMode === 'team-viewer'
        ? formatSharedMessage('teamSceneViewOnly')
        : formatSharedMessage('teamSceneLocked', {
            name: store.editLock.holderName || '?'
          })
    );
    return;
  }
  if (
    doSaveAs &&
    saveMode === 'team-viewer' &&
    store.sceneVisibility === 'private'
  ) {
    // A viewer copying a team-only scene out would publish it.
    STREET.notify.warningMessage(formatSharedMessage('teamSceneNoCopy'));
    return;
  }
  const isOwnScene = saveMode === 'own' || saveMode === 'team';
  if (!isOwnScene) {
    doSaveAs = true;
  }

  // generate json from 3dstreet core
  const entity = document.getElementById('street-container');
  const data = STREET.utils.convertDOMElToObject(entity);
  const filteredData = JSON.parse(STREET.utils.filterJSONstreet(data));

  // Ensure memory data (including project info) is preserved
  filteredData.memory = data.memory;

  // Auto-save current camera state to memory
  const currentCameraState = getCurrentCameraState();
  if (currentCameraState) {
    filteredData.memory.cameraState = currentCameraState;
  }
  // Once a scene has (or has had) a Starting View entity, the entity owns
  // the start pose: the legacy default-snapshot pose is never migrated
  // into one again, so deleting the entity stays deleted across loads.
  if (
    useStore.getState().viewerStartMigrated ||
    document.querySelector('[viewer-start]')
  ) {
    filteredData.memory.viewerStartMigrated = true;
  }

  // If we have an existing scene ID, fetch and preserve snapshots from Firebase
  if (sceneId && !doSaveAs) {
    try {
      const sceneDocRef = doc(db, 'scenes', sceneId);
      const sceneSnapshot = await getDoc(sceneDocRef);

      if (sceneSnapshot.exists()) {
        const existingSceneData = sceneSnapshot.data();

        // Merge existing snapshots with the local memory data
        if (existingSceneData.memory?.snapshots) {
          filteredData.memory = {
            ...filteredData.memory,
            snapshots: existingSceneData.memory.snapshots
          };
        }
      }
    } catch (error) {
      console.warn('Could not fetch existing snapshots during save:', error);
      // Continue with save even if we couldn't fetch snapshots
    }
  }

  // we want to save, so if we *still* have no sceneID at this point, then create a new one
  const isCreating = !sceneId || !!doSaveAs;
  if (isCreating) {
    let title = sceneTitle;
    if (doPromptTitle) {
      // Prompt user for new scene title when saving as
      const newTitle = await dialog.prompt({
        title: t('saveSceneAsTitle'),
        label: t('saveSceneAsLabel'),
        defaultValue: sceneTitle || 'Untitled',
        confirmLabel: t('dialogSave')
      });
      if (!newTitle) return; // User cancelled the prompt
      store.setSceneTitle(newTitle);
      title = newTitle;
    }
    // Where the new scene goes (#1267, docs/team-scenes.md): a new scene
    // started from a team project goes there, else into the user's active
    // team when they can edit there (the team switcher); a copy made by one
    // of the team's editors stays in the team and project; anything else is
    // a personal scene.
    const team = !sceneId
      ? store.newSceneTarget || activeTeamTarget(currentUser)
      : store.sceneOrgId &&
          isTeamEditorRole(teamRoleOf(currentUser, store.sceneOrgId))
        ? { orgId: store.sceneOrgId, projectId: store.sceneProjectId }
        : null;
    if (
      !(await prepareSceneContent(filteredData, title, team?.orgId || null, {
        isSameScene,
        retryFailed
      }))
    ) {
      STREET.notify.warningMessage(
        formatSharedMessage('sceneChangedBeforeSave')
      );
      return;
    }
    if (team) {
      // A team scene: team-only when new, the source's sharing when a copy
      // (the team's plan covers private), unless the user may not publish
      // the team's scenes. The creator holds the edit lock.
      const visibility =
        sceneId &&
        mayPublishTeamScene(
          (currentUser.orgs || []).find((o) => o.orgId === team.orgId)
        )
          ? store.sceneVisibility
          : 'private';
      sceneId = await createScene(
        currentUser.uid,
        filteredData.data,
        title,
        filteredData.version,
        filteredData.memory,
        false,
        visibility,
        // Anyone who can open the scene reads the lock: the @username only.
        { ...team, lockName: await publicNameOf(currentUser.uid) }
      );
      if (!isSameScene()) return;
      store.setNewSceneTarget(null);
      store.setSceneTeam({ ...team, lockExpectedFor: sceneId });
      store.setSceneVisibility(visibility);
      store.setSceneAllowRemix(true);
      store.setSceneRevision(0);
      finishSave(sceneId, currentUser, { created: true });
      // A new scene or copy: say where it went (an in-place save shows
      // only on the save button).
      STREET.notify.successMessage(
        formatSharedMessage('sceneSavedToTeam', {
          title: title || 'Untitled',
          team: teamNameOf(team.orgId)
        })
      );
      return sceneId;
    }
    // A copy of your own scene keeps its visibility (#1267); a copy of
    // someone else's scene, or a new one, is public. Without Pro (it lapsed)
    // an unlisted or private scene can't be copied: the copy would be public.
    const visibility = isOwnScene ? store.sceneVisibility : 'public';
    try {
      sceneId = await createScene(
        currentUser.uid,
        filteredData.data,
        title,
        filteredData.version,
        filteredData.memory,
        false,
        visibility
      );
    } catch (error) {
      if (error?.details?.reason !== 'pro-required') throw error;
      if (isSameScene()) store.setSceneTitle(sceneTitle);
      STREET.notify.warningMessage(
        formatSharedMessage('restrictedSceneCopyNeedsPro')
      );
      return;
    }
    if (!isSameScene()) return;
    store.setSceneTeam(null);
    useStore.getState().setSceneVisibility(visibility);
    useStore.getState().setSceneAllowRemix(true);
  } else {
    const isTeamScene = !!store.sceneOrgId;
    await prepareSceneContent(
      filteredData,
      sceneTitle,
      store.sceneOrgId || null,
      { isSameScene, retryFailed }
    );
    await updateScene(
      sceneId,
      filteredData.data,
      sceneTitle,
      filteredData.version,
      filteredData.memory,
      { bumpRevision: isTeamScene }
    );
    // Saved, but the editor has moved to another scene: leave its state be.
    if (!isSameScene()) return;
    if (isTeamScene) {
      store.setSceneRevision(useStore.getState().sceneRevision + 1);
    }
  }

  finishSave(sceneId, currentUser, { created: isCreating });
  if (isCreating) {
    STREET.notify.successMessage(
      formatSharedMessage('sceneSavedToMine', { title: sceneTitleOf(store) })
    );
  }
  return sceneId;
}

const sceneTitleOf = (store) =>
  useStore.getState().sceneTitle || store.sceneTitle || 'Untitled';

function finishSave(sceneId, currentUser, { created }) {
  // make sure to update sceneId with new one in metadata component!
  AFRAME.scenes[0].setAttribute('metadata', 'sceneId', sceneId);
  // A scene this save created is the user's; an in-place save keeps the
  // author (a team scene's author is whoever created it).
  if (created) {
    AFRAME.scenes[0].setAttribute('metadata', 'authorId', currentUser.uid);
  }

  // Change the URL to the path form without reloading (#1970). The old
  // #/scenes/ hash form still loads but is no longer written anywhere.
  window.history.pushState(null, '', scenePath(sceneId));
}

export async function saveSceneWithScreenshot(
  currentUser,
  doSaveAs,
  doPromptTitle,
  options
) {
  const currentSceneId = await saveScene(
    currentUser,
    doSaveAs,
    doPromptTitle,
    options
  );
  // if currentSceneId AND the screenshot modal is NOT open
  if (currentSceneId && useStore.getState().modal !== 'screenshot') {
    // Check if the scene has a locked thumbnail (manual snapshot set)
    const sceneDocRef = doc(db, 'scenes', currentSceneId);
    const sceneSnapshot = await getDoc(sceneDocRef);

    if (sceneSnapshot.exists()) {
      const sceneData = sceneSnapshot.data();
      // Only auto-update thumbnail if it's not locked
      if (!sceneData.thumbnailLocked) {
        // wait a bit for models to be loaded, may not be enough...
        await new Promise((resolve) => setTimeout(resolve, 2000));
        await makeScreenshot(true);
        uploadThumbnailImage(currentSceneId);
      }
    }
  }
  return currentSceneId;
}
