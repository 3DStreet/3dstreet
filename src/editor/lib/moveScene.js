/**
 * Moving a scene into a team, or between its team's projects (#1267,
 * docs/team-scenes.md), from Share or a scene card in Open. The server
 * (orgMoveScene) decides; this keeps the open scene's editor state in step.
 */
import posthog from 'posthog-js';
import { defineMessage } from 'react-intl';
import useStore from '@/store';
import { dialog } from '@shared/dialog';
import { mayPublishTeamScene } from '@shared/utils/teamPermissions';
import { moveScene } from '@/editor/api/orgs';
import { teamAssetOwner } from '@shared/assets';
import { replaceCloudAssetInScene } from './asset-upload/swapCloudAsset.js';

/**
 * Point the open scene at the team's copies of its assets (`assets` from
 * orgMoveScene or orgCopySceneAssets), one undo step each. Returns how many
 * entities changed.
 */
export function applyTeamCopiesInScene(orgId, assets = []) {
  const owner = teamAssetOwner(orgId);
  let count = 0;
  for (const { fromAssetId, fromOwnerUid, assetId, url, type } of assets) {
    count += replaceCloudAssetInScene(
      { assetId: fromAssetId, ownerUid: fromOwnerUid },
      { assetId, userId: owner, type, storageUrl: url },
      { label: 'Use team library copy' }
    );
  }
  return count;
}

/**
 * The note after a move or a copy into the team's library: how many
 * assets were copied, and any that couldn't be. Nothing when none were in
 * the scene.
 */
export function notifyCarriedAssets(intl, result) {
  const carried = (result?.copied || 0) + (result?.reused || 0);
  if (carried) {
    STREET.notify.successMessage(
      intl.formatMessage(
        {
          id: 'moveScene.assetsCopied',
          defaultMessage:
            "{count, plural, one {# asset in this scene now uses the team's library.} other {# assets in this scene now use the team's library.}}"
        },
        { count: carried }
      )
    );
  }
  const skipped = result?.skipped?.length || 0;
  if (skipped) {
    STREET.notify.warningMessage(
      intl.formatMessage(
        {
          id: 'moveScene.assetsSkipped',
          defaultMessage:
            "{count, plural, one {# asset couldn't be copied to the team's library (deleted, or still processing). Replace it from its object's panel.} other {# assets couldn't be copied to the team's library (deleted, or still processing). Replace them from their objects' panels.}}"
        },
        { count: skipped }
      )
    );
  }
}

/** Resolves once no cloud save is running (store.isSavingScene). */
const waitForSaveToFinish = () =>
  new Promise((resolve) => {
    if (!useStore.getState().isSavingScene) return resolve();
    const unsubscribe = useStore.subscribe(
      (state) => state.isSavingScene,
      (saving) => {
        if (saving) return;
        unsubscribe();
        resolve();
      }
    );
  });

/**
 * Move `sceneId` (now in `fromOrgId`, null = personal) to a project of
 * `toOrgId` (`toProjectId` null = no project). Returns the server's result
 * ({ orgId, projectId, visibility }). Throws the callable's error.
 */
export async function moveSceneTo({
  sceneId,
  fromOrgId,
  toOrgId,
  toProjectId
}) {
  const store = useStore.getState();
  const isOpenScene = sceneId === STREET.utils.getCurrentSceneId();
  if (isOpenScene) {
    // A save already running (opening Share saves) finishes while the scene
    // is still where it was; saves starting during the move wait (saveScene
    // checks isMovingScene), or they'd be refused once the team owns it.
    await waitForSaveToFinish();
    store.setMovingScene(true);
  }
  try {
    const moved = await moveScene(sceneId, toOrgId, toProjectId || null);
    posthog.capture(
      fromOrgId ? 'scene_project_changed' : 'scene_moved_to_team',
      { scene_id: sceneId, org_id: toOrgId }
    );
    if (isOpenScene) {
      // A move changes no content: the editor already shows what the team
      // now has, so taking the edit lock mustn't reload it (editLock.js
      // compares revisions; a personal scene has none, i.e. 0).
      if (!fromOrgId) store.setSceneRevision(0);
      store.setSceneTeam({
        orgId: toOrgId,
        projectId: toProjectId || null,
        // The user keeps editing; the lock follows in a moment.
        lockExpectedFor: sceneId
      });
      // A member moving into a team that keeps publishing to its managers:
      // the scene became team-only.
      if (moved?.visibility) store.setSceneVisibility(moved.visibility);
      // The server pointed the saved scene at the team's copies of its
      // assets; so does the editor, or its next save would undo that.
      if (moved?.assets?.length) applyTeamCopiesInScene(toOrgId, moved.assets);
    }
    return moved;
  } finally {
    if (isOpenScene) useStore.getState().setMovingScene(false);
  }
}

/** Ask before a personal scene moves into `team` (it can't come back). */
export const confirmMoveIntoTeam = (intl, team) =>
  dialog.confirm({
    title: intl.formatMessage(
      {
        id: 'shareTeam.confirmTitle',
        defaultMessage: 'Move this scene to {team}?'
      },
      { team: team?.name }
    ),
    // A member moving into a team that keeps publishing to its managers:
    // the scene becomes team-only whatever its sharing.
    message: `${moveIntoTeamMessage(intl, team)} ${intl.formatMessage(assetsNoteMessage)}`,
    confirmLabel: intl.formatMessage({
      id: 'shareTeam.move',
      defaultMessage: 'Move'
    })
  });

/** What becomes of the scene's own uploads (said in both move dialogs). */
export const assetsNoteMessage = defineMessage({
  id: 'moveScene.assetsNote',
  defaultMessage:
    "Models and images you uploaded to it are copied to the team's library."
});

const moveIntoTeamMessage = (intl, team) =>
  mayPublishTeamScene(team)
    ? intl.formatMessage({
        id: 'shareTeam.confirmMessage',
        defaultMessage:
          "The scene will belong to the team: its members can open and edit it, and you can't move it back to your scenes. If it's private, it becomes team-only."
      })
    : intl.formatMessage({
        id: 'shareTeam.confirmMessageTeamOnly',
        defaultMessage:
          "The scene will belong to the team: its members can open and edit it, and you can't move it back to your scenes. It becomes team-only: links you've shared stop working for people outside the team."
      });
