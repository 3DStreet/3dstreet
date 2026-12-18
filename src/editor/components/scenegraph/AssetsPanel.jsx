/**
 * Editor-side Assets panel: one place to add things to the scene.
 *
 * A source switch at the top picks between the shared 3DStreet catalog
 * (AddLayerCatalog, formerly the bottom Add Layer panel) and the user's own
 * or a team's library (the shared AssetsPanelBody). The library pill is
 * also the team library switch. This wrapper supplies the editor glue:
 * place-in-scene at the view centre and the editor's drop-and-place upload
 * (placeholder entity + scene command).
 */

import { AssetsPanelBody, teamAssetOwner } from '@shared/assets';
import useAssetLibraryChoice from '@shared/assets/hooks/useAssetLibraryChoice.js';
import { teamsUserCanAddTo } from '@shared/assets/teamLibrary.js';
import { uploadAsset, FILE_PICKER_ACCEPT } from '@shared/asset-upload';
import { useSharedMessages } from '@shared/i18n/sharedMessages';
import { useAuthContext } from '@shared/contexts';
import posthog from 'posthog-js';
import { assetAllowedInScene } from '@/editor/lib/asset-upload/teamSceneAssets.js';
import {
  uploadAndPlaceAsset,
  placeCloudAsset
} from '@/editor/lib/asset-upload/uploadAndPlaceAsset.js';
import {
  openInGenerator,
  focusSnapshotScene
} from '@/editor/lib/asset-modal-handlers.js';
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
 * personal (or another team's) upload only lands in its library.
 */
const handleUpload = (file, { orgId = null } = {}) => {
  // Any non-team key stands for a personal asset here.
  const owner = orgId ? teamAssetOwner(orgId) : 'personal';
  if (assetAllowedInScene(owner)) {
    return uploadAndPlaceAsset(file, undefined, undefined, undefined, {
      orgId
    });
  }
  return uploadAsset(file, { orgId }).then((res) => {
    if (!res.ok && res.error) STREET.notify.errorMessage(res.error);
  });
};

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
  // A team scene opens its team's library first (#1267 Phase 4).
  const sceneOrgId = useStore((state) => state.sceneOrgId);
  const source = useStore((state) => state.assetsSource);
  const setAssetsSource = useStore((state) => state.setAssetsSource);
  const { library, libraryTeam, teams, chooseLibrary } = useAssetLibraryChoice(
    sceneOrgId || null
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
    input.accept = FILE_PICKER_ACCEPT;
    input.onchange = (event) => {
      const file = event.target.files?.[0];
      if (file) handleUpload(file, { orgId: library });
    };
    input.click();
  };

  return (
    <div className={styles.panel}>
      <div
        className={styles.sourceSwitch}
        role="group"
        aria-label={t('assetSourceSwitch')}
      >
        <button
          type="button"
          className={`${styles.pill} ${!showingLibrary ? styles.pillActive : ''}`}
          aria-pressed={!showingLibrary}
          onClick={() => showSource('catalog', 'pill')}
        >
          {t('assetSourceCatalog')}
        </button>
        {showingLibrary && teams.length > 0 ? (
          // The library pill is the team switch once it is showing.
          <label className={`${styles.pill} ${styles.pillActive}`}>
            <span className={styles.pillLabel}>{libraryLabel}</span>
            <ChevronDown />
            <select
              className={styles.pillSelect}
              value={library || ''}
              onChange={(e) => chooseLibrary(e.target.value || null)}
              aria-label={t('assetLibrary')}
            >
              <option value="">{t('assetLibraryMine')}</option>
              {teams.map((org) => (
                <option key={org.orgId} value={org.orgId}>
                  {t('assetLibraryTeam', { team: org.name })}
                </option>
              ))}
            </select>
          </label>
        ) : (
          <button
            type="button"
            className={`${styles.pill} ${showingLibrary ? styles.pillActive : ''}`}
            aria-pressed={showingLibrary}
            onClick={() => showSource('library', 'pill')}
          >
            <span className={styles.pillLabel}>{libraryLabel}</span>
            {teams.length > 0 && <ChevronDown />}
          </button>
        )}
      </div>
      {showingLibrary ? (
        <AssetsPanelBody
          library={library}
          showLibrarySwitch={false}
          uploadHint={t('uploadTileHintScene')}
          sceneOrgId={sceneOrgId || null}
          placeable
          onPlaceAsset={handlePlaceAsset}
          onUpload={handleUpload}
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
