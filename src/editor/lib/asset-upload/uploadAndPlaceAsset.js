/**
 * Inline drop / upload.
 *
 * A PDF becomes an image of one of its pages first (planFile.js), laid flat
 * like the plan it usually is; from there it is an image like any other.
 *
 * Flow:
 *   1. Validate file type & per-file size cap (50MB GLB / 10MB image);
 *      .gltf JSON is sniffed and rejected when it references sibling files
 *   2. Pre-flight quota check via callable Cloud Function
 *   3. Create entity at drop position with local blob URL; a GLB that fails
 *      to load locally (model-error) is kept as local_error, never uploaded
 *   4. (GLB only) optimize via gltf-transform (also converts .gltf → GLB)
 *   5. Upload via assetsService.addAsset
 *   6. On success: write data-asset-id + data-asset-owner-uid (the only
 *      persistent identity attrs), swap blob URL for cloud URL, revoke blob.
 *   7. On failure: leave blob URL so the model still renders locally.
 *
 * In-flight transient state (status, progress, sizeBytes, originalFilename)
 * lives in the Zustand assetUploadStore keyed by entity.id, not on DOM
 * attributes. It does not survive scene save/reload — by design.
 *
 * Once the placeholder exists the flow keeps only its id and looks the entity
 * up whenever it needs it: moving an item in the layer panel replaces its
 * element (same id), and a delete or undo can remove it while the upload runs.
 *
 * With a group open for editing, the item is placed in the group that was open
 * when the upload began (see groups/groupPlacement.js), checked again just
 * before the placeholder is created; if that group has gone, nothing is placed
 * and nothing is uploaded.
 */

import { publicNameOf } from '@shared/utils/username';
import posthog from 'posthog-js';
import { httpsCallable } from 'firebase/functions';
import { auth, functions } from '@shared/services/firebase.js';
import {
  assetsService,
  teamAssetOwner,
  ASSET_TYPES,
  ASSET_CATEGORIES
} from '@shared/assets';
import {
  assetAllowedInScene,
  sceneTeamId,
  teamSceneAssetMessage
} from '@/editor/lib/asset-upload/teamSceneAssets.js';
import { getServedUrl } from '@shared/assets/utils.js';
import useCurrentUploadStore from '@shared/assets/state/currentUploadStore.js';
import {
  MAX_FILE_BYTES,
  getAssetKind,
  extractGlbAttribution,
  buildStoredAttribution,
  optimizeGlb,
  isGltfJsonFile,
  analyzeGltfFile,
  gltfRejectionMessage
} from '@shared/asset-upload';
import { autoScaleOnLoad } from './autoScaleModel.js';
import { isPdfFile, pdfToImageFile } from './planFile.js';
import useAssetUploadStore from '@/editor/state/assetUploadStore.js';
import Events from '@/editor/lib/Events.js';
import { groupMessage } from '@/editor/lib/groups/groupMessages.js';
import {
  beginPlacement,
  defaultPlacementPoint,
  executePlacedCreate,
  placeDefinition
} from '@/editor/lib/groups/groupPlacement.js';
import {
  TRANSFORM_REFUSED,
  notifyRefusal
} from '@/editor/lib/transformGuard.js';

function captureUploadEvent(kind, status, durationMs, optimizationMetadata) {
  const props = {
    file_type: kind,
    status,
    duration_ms: durationMs
  };
  if (kind === 'glb' && optimizationMetadata) {
    const {
      inputBytes,
      outputBytes,
      optimizationSkipped,
      reason,
      hadDraco,
      hadWebP
    } = optimizationMetadata;
    props.file_size_input = inputBytes;
    props.file_size_optimized = outputBytes;
    props.compression_ratio =
      inputBytes > 0
        ? Math.round((outputBytes / inputBytes) * 1000) / 1000
        : null;
    props.optimization_skipped = optimizationSkipped;
    props.skip_reason = reason ?? null;
    props.optimization_made_bigger = reason === 'not_smaller';
    props.already_had_draco = hadDraco ?? false;
    props.already_had_webp = hadWebP ?? false;
  }
  posthog.capture('asset_uploaded', props);
}

// Fires when the editor upload pipeline rejects a file before any bytes go
// over the wire (size cap, missing auth, quota denial, busy system). Paired
// with `asset_uploaded` so funnels can compare attempts vs. completions.
function captureUploadBlockedEvent(kind, reason, extra = {}) {
  posthog.capture('asset_upload_blocked', {
    file_type: kind,
    reason,
    ...extra
  });
}

function notifyError(msg) {
  if (window.STREET?.notify?.errorMessage) {
    window.STREET.notify.errorMessage(msg);
  } else {
    console.error('[asset-upload]', msg);
  }
}

function notifySuccess(msg) {
  if (window.STREET?.notify?.successMessage) {
    window.STREET.notify.successMessage(msg);
  }
}

function notifyInfo(msg) {
  if (window.STREET?.notify?.infoMessage) {
    window.STREET.notify.infoMessage(msg);
  }
}

// Uploads that finished after their item had left the scene: entity id ->
// the attributes that finish the item. Undoing its deletion, or redoing its
// creation, brings the item back as it was while uploading: on a blob: URL
// that has since been revoked, and marked temporary, so the scene would never
// save it. It is finished as it comes back, with no history entry of its own.
// Kept until the history is cleared (a new scene): until then any undo or
// redo can bring the item back again.
const finishedWhileGone = new Map();

function finishReturnedItems(cmd) {
  // History.clear() announces itself with no command.
  if (cmd === null) {
    finishedWhileGone.clear();
    Events.off('historychanged', finishReturnedItems);
    return;
  }
  for (const [entityId, attributes] of finishedWhileGone) {
    const el = document.getElementById(entityId);
    if (!el?.hasAttribute('data-temporary-file')) continue;
    for (const [name, value] of attributes) el.setAttribute(name, value);
    el.removeAttribute('data-temporary-file');
  }
}

function finishIfItReturns(entityId, attributes) {
  if (!finishedWhileGone.size) {
    Events.on('historychanged', finishReturnedItems);
  }
  finishedWhileGone.set(entityId, attributes);
}

// A placed image is usually a photo with its lighting baked in, so it stays
// unlit (`flat-shadow` renders like `flat`) but shows the shadows of objects
// placed on it (#2123). A flat plane casting its own shadow is never wanted.
const IMAGE_PLANE_SHADING = {
  material: 'shader: flat-shadow',
  shadow: 'cast: false; receive: true'
};

// Longest side of a placed image plane, in meters. The other side is scaled
// to preserve aspect ratio. Keeps the 4m default for square images so existing
// behavior is unchanged.
const IMAGE_PLANE_MAX_DIM = 4;

// The same for a plan laid flat, before it is aligned to the map: about the
// size of a city block.
const PLAN_MAX_DIM = 100;
// Metres a plan lies above the ground, so the two don't flicker.
const PLAN_LIFT = 0.1;

function imagePlaneSize(width, height, maxDim = IMAGE_PLANE_MAX_DIM) {
  if (!width || !height) return { width: maxDim, height: maxDim };
  const aspect = width / height;
  return aspect >= 1
    ? { width: maxDim, height: maxDim / aspect }
    : { width: maxDim * aspect, height: maxDim };
}

const liftPosition = (position, lift) => {
  const { x, y, z } =
    typeof position === 'string'
      ? AFRAME.utils.coordinates.parse(position)
      : position;
  return { x, y: y + lift, z };
};

function readImageDimensions(blob) {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve({ width: img.naturalWidth, height: img.naturalHeight });
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      resolve({ width: 0, height: 0 });
    };
    img.src = url;
  });
}

// Where an item with no position of its own goes, read when called: the
// stand point of the group the ticket names, else the scene origin.
function defaultPosition(ticket) {
  return defaultPlacementPoint(ticket) ?? '0 0 0';
}

// Resolves to { entity: null } when the placement is refused.
async function createPlaceholderEntity(file, position, kind, ticket, isPlan) {
  const blobUrl = URL.createObjectURL(file);
  const kindLabel =
    kind === 'glb' ? 'glTF Model' : kind === 'splat' ? 'Splat' : 'Image';
  const baseComponents = {
    position,
    'data-layer-name': `${kindLabel} • ${file.name}`,
    // Marks the entity as carrying a transient blob: URL so the scene
    // serializer skips it. Removed (via entityupdate) on upload success.
    'data-temporary-file': 'true'
  };

  let definition;
  if (kind === 'glb') {
    definition = {
      components: {
        ...baseComponents,
        'gltf-model': `url(${blobUrl})`,
        shadow: 'receive: true; cast: true;'
      }
    };
  } else if (kind === 'splat') {
    // The splat component (Spark) loads .ply/.splat/.spz/.rad from a URL. A
    // blob: URL has no extension and .splat is headerless, so Spark can't
    // identify the local preview — pass the original extension as a `format`
    // hint. Cloud URLs keep their extension on the swap and don't need it.
    const ext = (file.name.split('.').pop() || '').toLowerCase();
    definition = {
      class: 'splat-model',
      components: {
        ...baseComponents,
        splat: `src: ${blobUrl}; format: ${ext}`
      }
    };
  } else {
    const { width, height } = await readImageDimensions(file);
    const plane = imagePlaneSize(
      width,
      height,
      isPlan ? PLAN_MAX_DIM : undefined
    );
    definition = {
      element: 'a-image',
      components: {
        ...baseComponents,
        ...(isPlan && { rotation: '-90 0 0' }),
        src: blobUrl,
        width: plane.width,
        height: plane.height,
        ...IMAGE_PLANE_SHADING
      }
    };
  }

  // Checked here, after the reads above, just before the item is created:
  // the group's pose now, not when the file was picked.
  if (position == null) {
    definition.components.position = defaultPosition(ticket);
  }
  if (isPlan) {
    definition.components.position = liftPosition(
      definition.components.position,
      PLAN_LIFT
    );
  }
  const placed = placeDefinition(definition, ticket);
  if (placed.refusal) {
    notifyRefusal(null, placed.refusal);
    URL.revokeObjectURL(blobUrl);
    return { entity: null, blobUrl: null };
  }

  return new Promise((resolve) => {
    const result = AFRAME.INSPECTOR.execute(
      'entitycreate',
      placed.definition,
      undefined,
      (entity) => resolve({ entity, blobUrl })
    );
    if (result === TRANSFORM_REFUSED) {
      URL.revokeObjectURL(blobUrl);
      resolve({ entity: null, blobUrl: null });
    }
  });
}

/**
 * Place an already-uploaded asset into the scene at the given position.
 * Used by drag-from-gallery-card. No upload, no temp marker — the entity
 * starts in its persistent state (data-asset-id + data-asset-owner-uid +
 * cloud URL in gltf-model / src).
 *
 * @param {object} asset
 * @param {string} asset.assetId
 * @param {string} asset.ownerUid
 * @param {string} asset.storageUrl
 * @param {string} asset.name
 * @param {string} asset.type     - 'mesh' | 'image' | 'splat'
 * @param {THREE.Vector3 | string} position
 * @param {object|null} [ticket] - Where it goes with a group open, from
 *   groups/groupPlacement.js `beginPlacement`; taken now when not given.
 */
export function placeCloudAsset(asset, position, ticket = beginPlacement()) {
  if (!asset?.assetId || !getServedUrl(asset)) return;
  if (!assetAllowedInScene(asset.ownerUid)) {
    notifyError(teamSceneAssetMessage());
    return;
  }
  const isMesh = asset.type === 'mesh';
  const isSplat = asset.type === 'splat';
  const servedUrl = getServedUrl(asset);
  const baseComponents = {
    position,
    'data-layer-name': asset.name || asset.assetId,
    'data-asset-id': asset.assetId,
    'data-asset-owner-uid': asset.ownerUid
  };
  let definition;
  if (isMesh) {
    definition = {
      components: {
        ...baseComponents,
        'gltf-model': `url(${servedUrl})`,
        shadow: 'receive: true; cast: true;'
      }
    };
  } else if (isSplat) {
    // Splats use the `splat` component with a bare `src:` (no url() wrapper).
    definition = {
      class: 'splat-model',
      components: {
        ...baseComponents,
        splat: `src: ${servedUrl}`
      }
    };
  } else {
    const plane = imagePlaneSize(asset.width, asset.height);
    definition = {
      element: 'a-image',
      components: {
        ...baseComponents,
        src: servedUrl,
        width: plane.width,
        height: plane.height,
        ...IMAGE_PLANE_SHADING
      }
    };
  }
  if (position == null) {
    definition.components.position = defaultPosition(ticket);
  }
  // A redo of the creation runs the callback again; the size is judged once,
  // so a correction the user has undone stays undone.
  let judged = false;
  executePlacedCreate(definition, {
    ticket,
    callback: (entity) => {
      if (!isMesh || judged) return;
      judged = true;
      autoScaleOnLoad(entity.id, { source: 'gallery' });
    }
  });
}

async function preflightQuota(proposedBytes, orgId = null) {
  if (!auth.currentUser) return { allowed: false, reason: 'not_signed_in' };
  try {
    const callable = httpsCallable(functions, 'getUploadQuota');
    const { data } = await callable({
      proposedBytes,
      ...(orgId && { orgId })
    });
    return data;
  } catch (err) {
    console.warn(
      '[asset-upload] quota check unavailable, skipping pre-flight',
      err
    );
    return { allowed: true, soft: true };
  }
}

/**
 * Upload a dropped/picked file and place it in the scene.
 *
 * @param {File} file - The dropped or picked file, or a PDF to take a page of.
 * @param {THREE.Vector3 | string} [position] - Drop position in world space.
 * @param {Element} [existingEntity] - When retrying a failed upload, the
 *   existing placeholder entity. Skips creating a new placeholder.
 * @param {object|null} [ticket] - Where the item goes with a group open,
 *   from groups/groupPlacement.js `beginPlacement`, taken when the operation
 *   began (a file picker takes it on the click that opened it). Taken now,
 *   before anything is awaited, when not given.
 * @param {object} [options]
 * @param {string|null} [options.orgId] - The library the asset goes to:
 *   a team's (#1267 Phase 4) or the user's own (null). Defaults to the open
 *   scene's team: a team scene only uses its team's assets
 *   (docs/team-assets.md).
 * @returns {Promise<{ entity: Element, assetId: string | null, kind: string }>}
 */
export async function uploadAndPlaceAsset(
  file,
  position,
  existingEntity,
  ticket = existingEntity ? null : beginPlacement(),
  options = {}
) {
  const isPlan = isPdfFile(file);
  if (isPlan) {
    file = await pdfToImageFile(file);
    if (!file) return { entity: null, assetId: null, kind: null };
  }
  const kind = getAssetKind(file);
  if (!kind) {
    captureUploadBlockedEvent(null, 'unsupported_file_type', {
      file_size: file?.size ?? null,
      filename: file?.name ?? null,
      mime_type: file?.type ?? null,
      extension: file?.name?.includes('.')
        ? file.name.split('.').pop().toLowerCase()
        : null
    });
    notifyError(`Unsupported file type: ${file.name}`);
    return { entity: null, assetId: null, kind: null };
  }

  // A .gltf that references sibling files (scene.bin, textures/) can never
  // render from a single-file drop — the browser only hands us this one File.
  // Reject before creating a placeholder or spending quota, with conversion
  // instructions (#1951). Self-contained .gltf (embedded data: URIs) proceeds
  // and the optimize worker converts it to GLB when it can.
  if (kind === 'glb' && isGltfJsonFile(file)) {
    const analysis = await analyzeGltfFile(file);
    if (analysis.status === 'external-refs' || analysis.status === 'invalid') {
      captureUploadBlockedEvent(
        kind,
        `gltf_${analysis.status.replace('-', '_')}`,
        {
          file_size: file.size,
          filename: file.name,
          external_ref_count: analysis.externalRefs.length
        }
      );
      notifyError(gltfRejectionMessage(file.name, analysis));
      return { entity: null, assetId: null, kind: null };
    }
  }

  // Enforce one-at-a-time across all upload surfaces. The gallery's pending
  // card is the single source of truth for "an upload is happening" — drops
  // and Upload-button clicks are blocked until it clears.
  const currentUploadStore = useCurrentUploadStore.getState();
  if (currentUploadStore.isBusy()) {
    captureUploadBlockedEvent(kind, 'concurrent_upload', {
      file_size: file.size
    });
    notifyError(
      'An upload is already in progress. Please wait for it to finish.'
    );
    return { entity: null, assetId: null, kind };
  }
  currentUploadStore.start({
    filename: file.name,
    sizeBytes: file.size,
    kind
  });
  const signal = currentUploadStore.getSignal();

  // Create the placeholder *before* enforcing the upload size cap so the
  // user can still preview oversize files locally (e.g. raw photogrammetry
  // GLBs that exceed our 50 MB cloud cap). The cap is enforced below by
  // skipping the upload and marking the entity local_error instead.
  let entity;
  let blobUrl = null;
  if (existingEntity) {
    // Retry path: reuse the existing failed placeholder. Its current
    // gltf-model/src blob URL (allocated on the first attempt) is still
    // valid. Pull it from the upload slot so we can revoke it on success.
    entity = existingEntity;
    blobUrl =
      useAssetUploadStore.getState().uploads[entity.id]?.blobUrl || null;
  } else {
    ({ entity, blobUrl } = await createPlaceholderEntity(
      file,
      position,
      kind,
      ticket,
      isPlan
    ));
    if (!entity) {
      // The group it was going into has gone: nothing was placed, and
      // nothing is uploaded.
      currentUploadStore.clear();
      return { entity: null, assetId: null, kind };
    }
    if (kind === 'glb') autoScaleOnLoad(entity.id, { source: 'upload' });
  }
  const entityId = entity.id;
  // Start watching the local preview's load outcome immediately — before any
  // awaits — so a fast model-error can't slip past. Consumed below (after the
  // quota check) to refuse uploading a model that can't even render locally.
  const modelLoadGate = kind === 'glb' ? watchModelLoad(entityId) : null;
  const { setUpload, clearUpload } = useAssetUploadStore.getState();

  setUpload(entityId, {
    // Nothing is moving yet — quota preflight and the model-load gate come
    // first. The flow flips this to optimizing/uploading as bytes move.
    status: 'validating',
    progress: 0,
    reason: null,
    sizeBytes: file.size,
    originalFilename: file.name,
    // Stashed so the Retry button on a failed upload can re-invoke this
    // function without the user having to re-drop the file.
    file,
    // Stashed so a successful retry can revoke the original blob URL —
    // the retry path doesn't allocate a new one.
    blobUrl
  });

  // Revoke the blob URL when the entity is removed from the scene (undo,
  // delete), preventing local/local_error blobs from leaking across the session.
  // The success and AbortError paths explicitly revoke and clear the slot
  // first, so this listener is a no-op in those cases.
  if (!existingEntity && entity) {
    entity.addEventListener(
      'removed',
      () => {
        const slot = useAssetUploadStore.getState().uploads[entityId];
        if (slot?.blobUrl) URL.revokeObjectURL(slot.blobUrl);
      },
      { once: true }
    );
  }

  // Fast, type-agnostic reject for files past the absolute ceiling (top plan).
  // The per-plan cap (smaller for FREE/PRO) is enforced by preflightQuota below.
  if (file.size > MAX_FILE_BYTES) {
    const limitGb = MAX_FILE_BYTES / 1000 / 1000 / 1000;
    captureUploadBlockedEvent(kind, 'too_large', {
      file_size: file.size,
      size_cap: MAX_FILE_BYTES
    });
    notifyError(
      `${file.name} is over the ${limitGb} GB cloud upload limit — kept local for preview only.`
    );
    setUpload(entityId, {
      status: 'local_error',
      reason: 'too_large',
      progress: 0
    });
    currentUploadStore.clear();
    return { entity, assetId: null, kind };
  }

  if (!auth.currentUser) {
    captureUploadBlockedEvent(kind, 'not_signed_in', {
      file_size: file.size
    });
    setUpload(entityId, {
      status: 'local',
      reason: 'not_signed_in',
      progress: 0
    });
    notifyError('Sign in to save assets to the cloud.');
    currentUploadStore.clear();
    return { entity, assetId: null, kind };
  }

  const userId = auth.currentUser.uid;
  const orgId =
    options.orgId !== undefined ? options.orgId : sceneTeamId() || null;
  // The owner key written on the entity (assetOwner.js): a team asset
  // belongs to the team.
  const owner = orgId ? teamAssetOwner(orgId) : userId;

  const quota = await preflightQuota(file.size, orgId);
  if (quota && quota.allowed === false && !quota.soft) {
    if (quota.reason === 'file_too_large') {
      const fileLimitMb = Math.round((quota.perFileLimit || 0) / 1000 / 1000);
      captureUploadBlockedEvent(kind, 'file_too_large', {
        file_size: file.size,
        per_file_limit: quota.perFileLimit ?? null,
        plan: quota.planName ?? quota.tier ?? null
      });
      notifyError(
        `${file.name} is too large for your ${quota.planName || quota.tier || 'current'} plan (max ${fileLimitMb} MB per file). Upgrade to upload larger files — kept local for preview only.`
      );
      setUpload(entityId, {
        status: 'local_error',
        reason: 'file_too_large',
        progress: 0
      });
    } else if (quota.reason === 'over_limit' || quota.bytesUsed != null) {
      const usedMb = ((quota.bytesUsed || 0) / 1000 / 1000).toFixed(1);
      const limitMb = Math.round((quota.planLimit || 0) / 1000 / 1000);
      captureUploadBlockedEvent(kind, 'over_quota', {
        file_size: file.size,
        bytes_used: quota.bytesUsed ?? null,
        plan_limit: quota.planLimit ?? null,
        plan: quota.plan ?? null
      });
      notifyError(
        `Storage full — using ${usedMb} / ${limitMb} MB. Delete assets or upgrade.`
      );
      setUpload(entityId, {
        status: 'local_error',
        reason: 'over_quota',
        progress: 0
      });
    } else {
      captureUploadBlockedEvent(kind, 'upload_blocked', {
        file_size: file.size,
        quota_reason: quota.reason ?? null
      });
      notifyError('Upload blocked.');
      setUpload(entityId, {
        status: 'local_error',
        reason: 'upload_blocked',
        progress: 0
      });
    }
    currentUploadStore.clear();
    return { entity, assetId: null, kind };
  }

  // Refuse to upload a model the local preview couldn't load (#1951): if the
  // blob URL fired model-error, the cloud copy would be just as broken — a
  // permanently dead asset that still counts against quota. A load timeout
  // passes (benefit of the doubt for huge meshes); a real error blocks.
  if (modelLoadGate) {
    const loadResult = await modelLoadGate;
    if (!loadResult.loaded) {
      captureUploadBlockedEvent(kind, 'model_load_failed', {
        file_size: file.size,
        filename: file.name
      });
      notifyError(
        `${file.name} couldn't be loaded as a 3D model, so it wasn't uploaded. The file may be invalid or incomplete.`
      );
      setUpload(entityId, {
        status: 'local_error',
        reason: 'load_failed',
        progress: 0
      });
      currentUploadStore.clear();
      return { entity, assetId: null, kind };
    }
  }

  const uploadStartTime = Date.now();
  let pendingAssetId = null;
  let optimizationMetadata = null;
  const onProgress = (e) => {
    const detail = e.detail || {};
    if (pendingAssetId && detail.assetId !== pendingAssetId) return;
    const pct = Math.round(detail.progress || 0);
    setUpload(entityId, { progress: pct });
    currentUploadStore.update({ progress: pct });
  };
  assetsService.events.addEventListener('uploadProgress', onProgress);

  let attribution = null;
  try {
    let optimizedBlob = null;
    let thumbnailCapture = null;
    if (kind === 'glb') {
      setUpload(entityId, { status: 'optimizing', progress: 0 });
      currentUploadStore.update({ status: 'optimizing', progress: 0 });

      // Extract attribution from the GLB header before the optimization pass
      // touches the document. Cheap (single arrayBuffer read of an already-on-
      // disk File) and always best-effort, a failed parse just yields an
      // object with hasMetadata=false and we proceed without it.
      attribution = await extractGlbAttribution(file);

      ({ blob: optimizedBlob, metadata: optimizationMetadata } =
        await optimizeGlb(file, { signal }));
      if (signal?.aborted) {
        throw new DOMException('Upload cancelled', 'AbortError');
      }
      // Don't pass optimizedBlob when optimization was skipped, in that case
      // the blob is identical to the original and we'd upload the same bytes twice.
      if (optimizationMetadata.optimizationSkipped) optimizedBlob = null;
      setUpload(entityId, { sizeBytes: file.size, optimizationMetadata });
      currentUploadStore.update({ sizeBytes: file.size, optimizationMetadata });

      // Serial: only kick off thumbnail capture after optimization is
      // done (or timed out). During optimization the worker and the
      // placeholder GLTF parse already saturate CPU; adding the
      // model-viewer iframe to that fight made everything slower for
      // heavy meshes. Post-optimize, capture runs in parallel with the
      // upload itself (which is network-bound, not CPU-bound) and
      // benefits from the smaller optimized blob when we have one.
      const blobToCapture = optimizedBlob || file;
      thumbnailCapture = import('@shared/asset-upload/captureThumbnail.js')
        .then(({ captureGlbThumbnail }) => captureGlbThumbnail(blobToCapture))
        .catch((err) => {
          console.warn('[asset-upload] thumbnail capture failed', err);
          return null;
        });
      thumbnailCapture.then((jpegBlob) => {
        if (jpegBlob) currentUploadStore.setThumbnailBlob(jpegBlob);
      });
    }

    setUpload(entityId, { status: 'uploading', progress: 0 });
    currentUploadStore.update({ status: 'uploading', progress: 0 });
    const assetType =
      kind === 'glb'
        ? ASSET_TYPES.MESH
        : kind === 'splat'
          ? ASSET_TYPES.SPLAT
          : ASSET_TYPES.IMAGE;
    // The extracted `title` (if any) seeds the asset doc's Display name —
    // it's typically richer than the filename basename (e.g. "Generic
    // passenger car pack" vs. "passenger-car-pack-v2"). `title` itself is
    // not persisted on the attribution object; once it's the Display name
    // there's no second source of truth needed.
    const initialName = attribution?.title?.trim() || undefined;
    const storedAttribution = buildStoredAttribution(attribution);
    const assetId = await assetsService.addAsset(
      file,
      { originalFilename: file.name, name: initialName },
      assetType,
      ASSET_CATEGORIES.UPLOAD,
      userId,
      {
        signal,
        optimizedFile: optimizedBlob,
        optimizationMetadata,
        attribution: storedAttribution,
        orgId,
        // Team members read it: the @username, never the email.
        addedByName: orgId ? await publicNameOf(auth.currentUser.uid) : null
      }
    );
    pendingAssetId = assetId;
    // Thumbnail capture ran in parallel with the upload. Fire-and-forget
    // the upload step — errors are logged but never block the success
    // toast. The 'assetUpdated' event from updateAsset will replace the
    // gallery card placeholder with the generated JPEG when it lands.
    const uploadThumbnail = () => {
      thumbnailCapture?.then((jpegBlob) => {
        if (!jpegBlob) return;
        import('@shared/asset-upload/captureThumbnail.js').then(
          ({ uploadCapturedThumbnail }) => {
            uploadCapturedThumbnail(assetId, owner, jpegBlob);
          }
        );
      });
    };
    // Hide the new asset from the gallery grid while finalization runs
    // (preload + entity swap). The pending card keeps showing progress
    // until we call clear() below — atomic swap, no overlap.
    currentUploadStore.markAwaiting(assetId);
    // Bytes are up and the doc exists; what remains is preload (up to 12s)
    // and the entity swap. Say so on the properties panel too, rather than
    // leaving it on "Uploading 100%" while the card says Finishing (#1989).
    setUpload(entityId, { status: 'finishing', progress: 100 });

    const asset = await assetsService.getAsset(assetId, owner);
    // Prefer the optimized GLB when available; fall back to the original source.
    const cloudUrl = getServedUrl(asset);
    if (!cloudUrl) {
      throw new Error('Upload succeeded but no cloud URL returned');
    }

    // On slow connections the GLB swap pops the model out (blob removed,
    // cloud still downloading). Warm A-Frame/THREE.Cache via a hidden probe
    // entity so the real entity's load is near-instant after the swap.
    // Best-effort: bounded by a short timeout so a flaky probe never blocks
    // the upload from finalizing. Images don't have this issue (they swap
    // through the browser image cache quickly).
    if (kind === 'glb') {
      await preloadGltfWithTimeout(cloudUrl, 12000);
    }

    let modelComponent;
    let modelValue;
    if (kind === 'glb') {
      modelComponent = 'gltf-model';
      modelValue = `url(${cloudUrl})`;
    } else if (kind === 'splat') {
      modelComponent = 'splat';
      modelValue = `src: ${cloudUrl}`;
    } else {
      modelComponent = 'src';
      modelValue = cloudUrl;
    }

    // The item may have been deleted (or its creation undone) while the
    // upload ran. It is not brought back: the asset is in the user's library.
    const placed = document.getElementById(entityId);
    if (!placed) {
      finishIfItReturns(entityId, [
        [modelComponent, modelValue],
        ['data-asset-id', assetId],
        ['data-asset-owner-uid', owner]
      ]);
      if (blobUrl) URL.revokeObjectURL(blobUrl);
      clearUpload(entityId);
      currentUploadStore.clear();
      uploadThumbnail();
      notifyInfo(groupMessage('uploadFinishedItemGone'));
      captureUploadEvent(
        kind,
        'success',
        Date.now() - uploadStartTime,
        optimizationMetadata
      );
      return { entity: null, assetId, kind };
    }

    // Swap the temp blob URL for the cloud URL and write persistent identity
    // attrs (data-asset-id, data-asset-owner-uid). These go through
    // entityupdate commands wrapped in a single MultiCommand so:
    //   - the editor's dirty/save-state machinery fires,
    //   - the change is one history entry, undoable as a unit,
    //   - serializer picks them up on next save (data-asset-* are special-
    //     cased to persist; see src/json-utils_1.1.js).
    AFRAME.INSPECTOR.execute(
      'multi',
      [
        [
          'entityupdate',
          {
            entity: placed,
            component: modelComponent,
            value: modelValue,
            noSelectEntity: true
          }
        ],
        [
          'entityupdate',
          {
            entity: placed,
            component: 'data-asset-id',
            value: assetId,
            noSelectEntity: true
          }
        ],
        [
          'entityupdate',
          {
            entity: placed,
            component: 'data-asset-owner-uid',
            value: owner,
            noSelectEntity: true
          }
        ],
        [
          // Remove the temporary-file marker so the serializer starts
          // including this entity in saved scenes.
          'entityupdate',
          {
            entity: placed,
            component: 'data-temporary-file',
            value: null,
            noSelectEntity: true
          }
        ]
      ],
      'Upload asset to cloud'
    );
    if (blobUrl) URL.revokeObjectURL(blobUrl);

    // Drop the in-flight slot — the hook now reads from the Firestore cache.
    clearUpload(entityId);

    // Finalization done — dismiss the pending card. Because markAwaiting was
    // set earlier, the new asset card was hidden from the grid until now, so
    // this is the moment of the atomic swap: card vanishes, real item appears.
    currentUploadStore.clear();

    uploadThumbnail();

    notifySuccess(`Uploaded ${file.name}`);
    captureUploadEvent(
      kind,
      'success',
      Date.now() - uploadStartTime,
      optimizationMetadata
    );
    return { entity: placed, assetId, kind };
  } catch (err) {
    if (err.name === 'AbortError') {
      // User cancelled — remove the placeholder entity and clean up silently.
      const placed = document.getElementById(entityId);
      if (placed) {
        AFRAME.INSPECTOR.execute('entityremove', placed);
      }
      if (blobUrl) URL.revokeObjectURL(blobUrl);
      clearUpload(entityId);
      captureUploadEvent(
        kind,
        'cancelled',
        Date.now() - uploadStartTime,
        optimizationMetadata
      );
      // currentUploadStore already cleared by cancel()
      return { entity: null, assetId: null, kind };
    }
    console.error('[asset-upload] failed', err);
    notifyError(`Upload failed: ${err.message || err}`);
    setUpload(entityId, { status: 'failed' });
    captureUploadEvent(
      kind,
      'failed',
      Date.now() - uploadStartTime,
      optimizationMetadata
    );
    return { entity, assetId: null, kind };
  } finally {
    assetsService.events.removeEventListener('uploadProgress', onProgress);
    // Idempotent — success path already cleared. Catches error/abort paths
    // so the pending card never gets stuck. Per-entity sidebar/dot
    // indicators retain their failed/local_error status.
    currentUploadStore.clear();
  }
}

// How long the pre-upload gate waits for the local preview to finish loading
// before giving the file the benefit of the doubt. Heavy photogrammetry GLBs
// can legitimately parse for a long time; only an explicit model-error blocks.
const MODEL_LOAD_GATE_TIMEOUT_MS = 30000;

/**
 * Resolve with the placeholder entity's local load outcome:
 * `{ loaded: true }` on model-loaded (or an already-present mesh, e.g. the
 * retry path), `{ loaded: false }` on model-error, `{ loaded: true }` on
 * timeout so a slow parse never blocks an upload.
 *
 * Listens at the document, filtered by id, so the outcome still arrives when
 * the entity is moved in the layer panel (which replaces its element) before
 * its model loads. Both events bubble.
 */
function watchModelLoad(entityId, timeoutMs = MODEL_LOAD_GATE_TIMEOUT_MS) {
  return new Promise((resolve) => {
    if (document.getElementById(entityId)?.getObject3D('mesh')) {
      resolve({ loaded: true });
      return;
    }
    let done = false;
    const finish = (result) => {
      if (done) return;
      done = true;
      document.removeEventListener('model-loaded', onLoaded);
      document.removeEventListener('model-error', onError);
      clearTimeout(timer);
      resolve(result);
    };
    const isOurs = (event) => event.target?.id === entityId;
    const onLoaded = (event) => isOurs(event) && finish({ loaded: true });
    const onError = (event) => isOurs(event) && finish({ loaded: false });
    document.addEventListener('model-loaded', onLoaded);
    document.addEventListener('model-error', onError);
    const timer = setTimeout(
      () => finish({ loaded: true, timedOut: true }),
      timeoutMs
    );
  });
}

/**
 * Hidden probe entity that triggers A-Frame's gltf-model component, which
 * loads via THREE.GLTFLoader and populates THREE.Cache. When the real entity
 * subsequently sets its gltf-model to the same URL, parse is fast and the
 * blob → cloud swap doesn't briefly render an empty entity.
 *
 * Best-effort: any error or timeout falls through and the caller proceeds
 * with the swap anyway. The visible entity's own gltf-model error handling
 * surfaces a real load failure.
 */
function preloadGltfWithTimeout(url, timeoutMs) {
  return new Promise((resolve) => {
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      probe.removeEventListener('model-loaded', onLoaded);
      probe.removeEventListener('model-error', onError);
      if (probe.parentNode) probe.parentNode.removeChild(probe);
      clearTimeout(timer);
      resolve();
    };
    const onLoaded = () => finish();
    const onError = (e) => {
      console.warn('[asset-upload] cloud GLB preload failed', e?.detail);
      finish();
    };

    const probe = document.createElement('a-entity');
    probe.setAttribute('visible', 'false');
    probe.setAttribute('position', '0 -1000000 0');
    probe.setAttribute('data-ignore-raycaster', '');
    probe.classList.add('hideFromSceneGraph');
    probe.addEventListener('model-loaded', onLoaded);
    probe.addEventListener('model-error', onError);

    const timer = setTimeout(() => {
      console.warn(
        `[asset-upload] cloud GLB preload timed out after ${timeoutMs}ms — swapping anyway`
      );
      finish();
    }, timeoutMs);

    AFRAME.scenes[0].appendChild(probe);
    probe.setAttribute('gltf-model', `url(${url})`);
  });
}
