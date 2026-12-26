/**
 * Editor-side Assets panel: one place to add things to the scene.
 *
 * One library picker at the top: the shared 3DStreet Library
 * (AddLayerCatalog, formerly the bottom Add Layer panel, browsed as
 * folders), the user's own assets, or a team's library (the shared
 * AssetsPanelBody). This wrapper supplies the editor glue:
 * place-in-scene at the view centre and the editor's drop-and-place upload
 * (placeholder entity + scene command).
 */

import { AssetsPanelBody, teamAssetOwner } from '@shared/assets';
import useAssetLibraryChoice from '@shared/assets/hooks/useAssetLibraryChoice.js';
import { teamsUserCanAddTo } from '@shared/assets/teamLibrary.js';
import { uploadAsset } from '@shared/asset-upload';
import { useSharedMessages } from '@shared/i18n/sharedMessages';
import { useAuthContext } from '@shared/contexts';
import posthog from 'posthog-js';
import { assetAllowedInScene } from '@/editor/lib/asset-upload/teamSceneAssets.js';
import {
  uploadAndPlaceAsset,
  placeCloudAsset
} from '@/editor/lib/asset-upload/uploadAndPlaceAsset.js';
import {
  SCENE_FILE_ACCEPT,
  isPdfFile,
  pdfToImageFile
} from '@/editor/lib/asset-upload/planFile.js';
import {
  openInGenerator,
  focusSnapshotScene
} from '@/editor/lib/asset-modal-handlers.js';
import { useViewOnlyTip } from '@/editor/lib/useViewOnly';
import { isEditingBlocked } from '@/editor/lib/viewOnly';
import { viewCenterPoint } from '@/editor/lib/groups/groupPlacement.js';
import { AddLayerCatalog } from '../elements/AddLayerPanel';
import { signIn } from '../../api';
import useStore from '@/store';
import styles from './AssetsPanel.module.scss';

const handlePlaceAsset = (asset) => {
  const position = viewCenterPoint(AFRAME.INSPECTOR.camera);
  placeCloudAsset(asset, position);
};

/**
 * Upload into the library on screen (#1267 Phase 4). Placed in the scene
 * when the scene can use that library's assets; in a team scene, a
 * personal (or another team's) upload only lands in its library, as every
 * upload does while the scene is view-only (#2196).
 */
const handleUpload = async (file, { orgId = null } = {}) => {
  // Any non-team key stands for a personal asset here.
  const owner = orgId ? teamAssetOwner(orgId) : 'personal';
  if (assetAllowedInScene(owner) && !isEditingBlocked()) {
    return uploadAndPlaceAsset(file, undefined, undefined, undefined, {
      orgId
    });
  }
  // The library holds images, not PDFs: store the page picked.
  const upload = isPdfFile(file) ? await pdfToImageFile(file) : file;
  if (!upload) return undefined;
  const res = await uploadAsset(upload, { orgId });
  if (!res.ok && res.error) STREET.notify.errorMessage(res.error);
  return undefined;
};

// Picker values besides a team's orgId.
const CATALOG = '3dstreet';
const MY_ASSETS = 'mine';

const ChevronDown = () => (
  <svg
    className={styles.chevron}
    width="12"
    height="12"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2.5"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <path d="M6 9l6 6 6-6" />
  </svg>
);

const AssetsPanel = () => {
  const t = useSharedMessages();
  const { currentUser } = useAuthContext();
  const viewOnlyTip = useViewOnlyTip();
  // A team scene opens its team's library first (#1267 Phase 4).
  const sceneOrgId = useStore((state) => state.sceneOrgId);
  const source = useStore((state) => state.assetsSource);
  const setAssetsSource = useStore((state) => state.setAssetsSource);
  // The pick lives in the store: this panel unmounts with its tab.
  const libraryPick = useStore((state) => state.assetsLibraryPick);
  const setLibraryPick = useStore((state) => state.setAssetsLibraryPick);
  const pickOrgId = sceneOrgId || null;
  const { library, libraryTeam, teams, chooseLibrary } = useAssetLibraryChoice(
    pickOrgId,
    {
      pick:
        libraryPick?.sceneOrgId === pickOrgId ? libraryPick.orgId : undefined,
      onPick: (orgId) => setLibraryPick({ sceneOrgId: pickOrgId, orgId })
    }
  );
  const showingLibrary = source === 'library';
  const libraryLabel = libraryTeam
    ? t('assetLibraryTeam', { team: libraryTeam.name })
    : t('assetLibraryMine');

  const showSource = (next, how) => {
    if (next === source) return;
    setAssetsSource(next);
    posthog.capture('assets_source_switched', { source: next, how });
  };

  const pickLibrary = (value) => {
    if (value === CATALOG) {
      showSource('catalog', 'picker');
      return;
    }
    const orgId = value === MY_ASSETS ? null : value;
    if (orgId !== library) chooseLibrary(orgId);
    showSource('library', 'picker');
  };

  // From the catalog: open the library and its file picker, so "upload your
  // own" is one click. Without the right to upload there (signed out, or a
  // team viewer) it just opens the library, which says what to do.
  const canUploadToLibrary =
    !!currentUser &&
    (!library ||
      teamsUserCanAddTo(currentUser.orgs).some((o) => o.orgId === library));
  const uploadOwn = () => {
    showSource('library', 'upload_own');
    if (!canUploadToLibrary) return;
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = SCENE_FILE_ACCEPT;
    input.onchange = (event) => {
      const file = event.target.files?.[0];
      if (file) handleUpload(file, { orgId: library });
    };
    input.click();
  };

  return (
    <div className={styles.panel}>
      {/* One picker for every library: the shared 3DStreet Library, the
          user's own assets and each team's. */}
      <label className={styles.picker}>
        <span className={styles.pickerLabel}>
          {showingLibrary ? libraryLabel : t('assetSourceCatalog')}
        </span>
        <ChevronDown />
        <select
          className={styles.pickerSelect}
          value={showingLibrary ? library || MY_ASSETS : CATALOG}
          onChange={(e) => pickLibrary(e.target.value)}
          aria-label={t('assetLibrary')}
        >
          <option value={CATALOG}>{t('assetSourceCatalog')}</option>
          <option value={MY_ASSETS}>{t('assetLibraryMine')}</option>
          {teams.map((org) => (
            <option key={org.orgId} value={org.orgId}>
              {t('assetLibraryTeam', { team: org.name })}
            </option>
          ))}
        </select>
      </label>
      {showingLibrary ? (
        <AssetsPanelBody
          library={library}
          showLibrarySwitch={false}
          uploadHint={t('uploadTileHintScene')}
          // By library, not by file type: here a click opens the asset
          // (preview, earlier renders, download, Place in scene) and a drag
          // places it; in the 3DStreet Library a click places.
          footerHint={viewOnlyTip || t('assetLibraryHint')}
          sceneOrgId={sceneOrgId || null}
          placeable={!viewOnlyTip}
          onPlaceAsset={handlePlaceAsset}
          onUpload={handleUpload}
          uploadAccept={SCENE_FILE_ACCEPT}
          onUseForGenerator={(item) => openInGenerator(item, 'image')}
          onUseForVideo={(item) => openInGenerator(item, 'video')}
          onFocusScene={focusSnapshotScene}
          onSignIn={() => signIn()}
          onUpgrade={() => useStore.getState().startCheckout('storage')}
        />
      ) : (
        <AddLayerCatalog
          footerAction={
            <button
              type="button"
              className={styles.linkButton}
              onClick={uploadOwn}
            >
              {t('assetSourceUploadOwn')} →
            </button>
          }
        />
      )}
    </div>
  );
};

export default AssetsPanel;
