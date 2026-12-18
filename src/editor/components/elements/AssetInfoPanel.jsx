import { useState } from 'react';
import { FormattedMessage, useIntl } from 'react-intl';
import PropTypes from 'prop-types';
import posthog from 'posthog-js';
import useAssetUploadStatus, {
  STATUS_LABELS,
  REASON_TEXT,
  getStatusText
} from './useAssetUploadStatus';
import { CANCELLABLE_UPLOAD_STAGES } from '@shared/assets/uploadStageLabels.js';
import { useSharedMessages } from '@shared/i18n/sharedMessages.js';
import useAssetUploadStore from '@/editor/state/assetUploadStore.js';
import useCurrentUploadStore from '@shared/assets/state/currentUploadStore.js';
import { uploadAndPlaceAsset } from '@/editor/lib/asset-upload/uploadAndPlaceAsset.js';
import {
  AssetDetailModal,
  AssetPickerModal,
  formatBytes
} from '@shared/assets';
import {
  getEntityAssetType,
  replaceCloudAssetInScene,
  swapCloudAssetInScene
} from '../../lib/asset-upload/swapCloudAsset';
import { signIn } from '../../api';
import { openInGenerator } from '@/editor/lib/asset-modal-handlers.js';
import useStore from '@/store.js';
import { assetsService, teamAssetOwner, teamIdOfOwner } from '@shared/assets';
import { useAuthContext } from '@shared/contexts';
import { assetAllowedInScene } from '@/editor/lib/asset-upload/teamSceneAssets.js';
import { copySceneAssets } from '@/editor/api/orgs';
import { teamLibraryErrorKey } from '@shared/assets/teamLibrary.js';
import { isTeamEditorRole } from '@/editor/lib/sceneAccess';
import {
  applyTeamCopiesInScene,
  notifyCarriedAssets
} from '@/editor/lib/moveScene';
import { Button } from './Button';
import { commonMessages } from '@/editor/i18n/commonMessages';
import { formatNumber } from '@shared/utils/format';

// Pro asset-storage allowance. Kept as a number + locale-aware unit format so
// changing it never requires touching the translation catalogs (the size is
// interpolated into the message, not baked into each translation).
const PRO_STORAGE_GB = 5;
const formatStorage = () =>
  formatNumber(PRO_STORAGE_GB, {
    style: 'unit',
    unit: 'gigabyte',
    unitDisplay: 'short'
  });

const AssetInfoPanel = ({ entity }) => {
  const intl = useIntl();
  const t = useSharedMessages();
  const state = useAssetUploadStatus(entity);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [copyingToTeam, setCopyingToTeam] = useState(false);
  const sceneOrgId = useStore((s) => s.sceneOrgId) || null;
  const { currentUser } = useAuthContext();
  if (!state) return null;

  const meta = STATUS_LABELS[state.status] || STATUS_LABELS.uploaded;
  const sizeStr = state.sizeBytes ? formatBytes(state.sizeBytes) : '';
  const { isOwned } = state;
  // A team scene uses only its team's assets (#1267 Phase 4): Replace picks
  // from the team's library, and a personal asset here is flagged.
  const assetTeamName =
    (currentUser?.orgs || []).find(
      (org) => org.orgId === teamIdOfOwner(state.ownerUid)
    )?.name || '';
  const notTeamAsset =
    !!sceneOrgId &&
    !!state.ownerUid &&
    !assetAllowedInScene(state.ownerUid, sceneOrgId);
  // Another member's personal asset in a team scene, typically one moved in
  // before moves carried assets: the owner can't be asked to fix it, so any
  // of the team's editors copies the scene creator's assets
  // (orgCopySceneAssets) and the team's copies take their place.
  const canCopyToTeam =
    notTeamAsset &&
    !state.isOwned &&
    isTeamEditorRole(
      (currentUser?.orgs || []).find((org) => org.orgId === sceneOrgId)?.role
    );
  const copyToTeam = async () => {
    const sceneId = STREET.utils.getCurrentSceneId();
    if (!sceneId || copyingToTeam) return;
    setCopyingToTeam(true);
    try {
      const result = await copySceneAssets(sceneId);
      applyTeamCopiesInScene(result.orgId, result.assets);
      notifyCarriedAssets(intl, result);
      const covered = (result.assets || []).some(
        (asset) =>
          asset.fromAssetId === state.assetId &&
          asset.fromOwnerUid === state.ownerUid
      );
      if (!covered) {
        STREET.notify.warningMessage(t('teamSceneAssetNotCreators'));
      }
      posthog.capture('team_scene_assets_copied', {
        org_id: result.orgId,
        copied: result.copied,
        reused: result.reused,
        skipped: result.skipped?.length || 0
      });
    } catch (error) {
      console.warn('Copying the scene assets to the team failed:', error);
      STREET.notify.errorMessage(t(teamLibraryErrorKey(error)));
    } finally {
      setCopyingToTeam(false);
    }
  };

  // Upload blocked by the plan's storage quota (#1644). The upload slot
  // keeps the original File, so after a Pro upgrade the same Retry button
  // re-runs the upload without the user having to re-drop the file.
  const isQuotaBlocked =
    state.reason === 'over_quota' || state.reason === 'file_too_large';
  const slotFile = useAssetUploadStore.getState().uploads[entity?.id]?.file;
  // Retry only helps when the same File can succeed on a re-run: a generic
  // failure, or over_quota (the user may free up space, or upgrade, then
  // retry). file_too_large would fail identically without an upgrade, so we
  // show only the Upgrade CTA for it — no dead Retry button.
  const canRetry =
    !!slotFile &&
    !!entity &&
    (state.status === 'failed' ||
      (state.status === 'local_error' && state.reason === 'over_quota'));
  const retryUpload = () => uploadAndPlaceAsset(slotFile, null, entity);
  const upgradeForStorage = () => {
    posthog.capture('storage_upsell_clicked', {
      severity: 'upload_blocked',
      reason: state.reason
    });
    useStore.getState().startCheckout('storage');
  };

  // The percentage rides inside the stage label ("Uploading 42%") so this
  // panel and the gallery's pending card read identically.
  let detail = '';
  if (
    (state.status === 'uploaded' ||
      state.status === 'local' ||
      state.status === 'local_error') &&
    sizeStr
  ) {
    detail = sizeStr;
  }

  const reasonText = state.reason ? REASON_TEXT[state.reason] : null;

  // Replace (#2142): swap this cloud asset for one of the same type from the
  // user's own library — the way out for a missing asset (deleted, purged, or
  // from another project after a JSON import) or one owned by someone else.
  // The type comes from the entity, since a missing asset has no doc.
  const isCloudMissing =
    state.status === 'cloud_missing' || state.status === 'cloud_private';
  const replaceType = getEntityAssetType(entity);
  const canReplace =
    !!state.assetId &&
    !!state.ownerUid &&
    !!replaceType &&
    (state.status === 'uploaded' || isCloudMissing);
  const replaceTitle = t(
    replaceType === 'splat'
      ? 'replaceAssetTitleSplat'
      : replaceType === 'image'
        ? 'replaceAssetTitleImage'
        : 'replaceAssetTitleMesh'
  );
  const confirmReplace = (item) => {
    const count = replaceCloudAssetInScene(
      { assetId: state.assetId, ownerUid: state.ownerUid },
      item
    );
    setPickerOpen(false);
    if (count > 0) {
      posthog.capture('asset_replaced', {
        asset_type: replaceType,
        source_status: state.status,
        source_reason: state.reason,
        source_owned: isOwned,
        entity_count: count
      });
      STREET.notify.successMessage(t('assetReplaced'));
    }
  };

  return (
    <div
      style={{
        padding: '10px 12px',
        margin: '0 0 8px 0',
        background: 'rgba(255,255,255,0.04)',
        borderLeft: `3px solid ${meta.color}`,
        borderRadius: '4px',
        fontSize: '12px',
        lineHeight: 1.4
      }}
      role="status"
      aria-live="polite"
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
        <span
          style={{
            width: 8,
            height: 8,
            borderRadius: '50%',
            background: meta.color,
            display: 'inline-block'
          }}
        />
        <strong style={{ color: meta.color }}>{getStatusText(t, state)}</strong>
        {detail && <span style={{ opacity: 0.7 }}>· {detail}</span>}
        {CANCELLABLE_UPLOAD_STAGES.has(state.status) && (
          <button
            type="button"
            onClick={() => useCurrentUploadStore.getState().cancel()}
            style={{
              marginLeft: 'auto',
              background: 'transparent',
              border: '1px solid currentColor',
              color: 'currentColor',
              borderRadius: 3,
              padding: '2px 6px',
              fontSize: 11,
              cursor: 'pointer'
            }}
          >
            <FormattedMessage {...commonMessages.cancel} />
          </button>
        )}
        {canRetry && (
          <button
            type="button"
            onClick={retryUpload}
            style={{
              marginLeft: 'auto',
              background: 'transparent',
              border: '1px solid currentColor',
              color: 'currentColor',
              borderRadius: 3,
              padding: '2px 6px',
              fontSize: 11,
              cursor: 'pointer'
            }}
          >
            <FormattedMessage {...commonMessages.retry} />
          </button>
        )}
      </div>
      {reasonText && (
        <div
          style={{
            marginTop: 4,
            fontSize: 11,
            color: meta.color,
            opacity: 0.95
          }}
        >
          {reasonText}
        </div>
      )}
      {isQuotaBlocked && (
        <Button
          variant="upgrade"
          onClick={upgradeForStorage}
          style={{
            width: '100%',
            marginTop: 6,
            borderRadius: 4,
            padding: '6px 8px',
            fontSize: 11
          }}
        >
          <FormattedMessage
            id="assetInfo.upgradeStorage"
            defaultMessage="Upgrade for {storage} storage"
            values={{ storage: formatStorage() }}
          />
        </Button>
      )}
      {state.assetId && (
        <div
          style={{
            marginTop: 4,
            opacity: 0.6,
            fontSize: 11,
            display: 'flex',
            alignItems: 'center',
            gap: 6
          }}
        >
          <span>
            <FormattedMessage
              id="assetInfo.assetSource"
              defaultMessage="Asset source: {ownership} · {assetIdShort}…"
              values={{
                ownership: isOwned
                  ? intl.formatMessage({
                      id: 'assetInfo.ownershipYours',
                      defaultMessage: 'your cloud'
                    })
                  : teamIdOfOwner(state.ownerUid)
                    ? intl.formatMessage(
                        {
                          id: 'assetInfo.ownershipTeam',
                          defaultMessage: "{team}'s library"
                        },
                        { team: assetTeamName }
                      )
                    : intl.formatMessage({
                        id: 'assetInfo.ownershipNotOwned',
                        defaultMessage: 'not owned by you'
                      }),
                assetIdShort: state.assetId.slice(0, 8)
              }}
            />
          </span>
          {canReplace && (
            <button
              type="button"
              onClick={() => setPickerOpen(true)}
              style={{
                marginLeft: 'auto',
                background: 'transparent',
                border: '1px solid currentColor',
                color: 'currentColor',
                borderRadius: 3,
                padding: '2px 6px',
                fontSize: 11,
                cursor: 'pointer',
                opacity: 1
              }}
            >
              {t('replace')}
            </button>
          )}
          {/* A missing asset has nothing to show in Details but "Asset not
              available", so Replace stands alone there. */}
          {!isCloudMissing && (
            <button
              type="button"
              onClick={() => setDetailsOpen(true)}
              style={{
                marginLeft: canReplace ? 0 : 'auto',
                background: 'transparent',
                border: '1px solid currentColor',
                color: 'currentColor',
                borderRadius: 3,
                padding: '2px 6px',
                fontSize: 11,
                cursor: 'pointer',
                opacity: 1
              }}
            >
              <FormattedMessage
                id="assetInfo.details"
                defaultMessage="Details"
              />
            </button>
          )}
        </div>
      )}
      {state.originalFilename && (
        <div style={{ marginTop: 2, opacity: 0.5, fontSize: 11 }}>
          {state.originalFilename}
        </div>
      )}
      {notTeamAsset && (
        <div style={{ marginTop: 6, color: '#f0b429', fontSize: 11 }}>
          {state.isOwned
            ? t('teamSceneAssetNotInLibrary')
            : t('teamSceneAssetOfMember')}
          {canCopyToTeam && (
            <div style={{ marginTop: 4 }}>
              <button
                type="button"
                onClick={copyToTeam}
                disabled={copyingToTeam}
                style={{
                  background: 'transparent',
                  border: '1px solid currentColor',
                  color: 'currentColor',
                  borderRadius: 3,
                  padding: '2px 6px',
                  fontSize: 11,
                  cursor: copyingToTeam ? 'default' : 'pointer',
                  opacity: copyingToTeam ? 0.6 : 1
                }}
              >
                {copyingToTeam
                  ? t('teamSceneCopyingAssets')
                  : t('teamSceneCopyAssets')}
              </button>
            </div>
          )}
        </div>
      )}
      {pickerOpen && (
        <AssetPickerModal
          type={replaceType}
          title={replaceTitle}
          excludeAssetId={state.assetId}
          orgId={sceneOrgId || undefined}
          onConfirm={confirmReplace}
          onCancel={() => setPickerOpen(false)}
          onSignIn={() => signIn()}
        />
      )}
      {detailsOpen && state.assetId && state.ownerUid && (
        // AssetDetailModal owns the type→modal routing (mesh/splat → 3D viewer,
        // image/video → AssetsModal) and fetches the doc itself when needed, so
        // this site no longer re-decides it.
        <AssetDetailModal
          assetId={state.assetId}
          ownerUid={state.ownerUid}
          type={state.type}
          onClose={() => setDetailsOpen(false)}
          // Opened from an entity that uses this asset: a copy should take
          // its place in the scene, not just land in the gallery. Fires even
          // if the modal was closed while the copy ran.
          onCopied={(copy) =>
            swapCloudAssetInScene(
              { assetId: state.assetId, ownerUid: state.ownerUid },
              copy
            )
          }
          // Added to this team scene's library: the team's copy takes its
          // place in the scene.
          onAddedToTeam={async ({ orgId, assetId }) => {
            if (orgId !== sceneOrgId) return;
            const owner = teamAssetOwner(orgId);
            const teamAsset = await assetsService.getAsset(assetId, owner);
            if (!teamAsset) return;
            replaceCloudAssetInScene(
              { assetId: state.assetId, ownerUid: state.ownerUid },
              { ...teamAsset, userId: owner }
            );
          }}
          onUseForGenerator={(item) => openInGenerator(item, 'image')}
          onUseForVideo={(item) => openInGenerator(item, 'video')}
        />
      )}
    </div>
  );
};

AssetInfoPanel.propTypes = {
  entity: PropTypes.object
};

export default AssetInfoPanel;
