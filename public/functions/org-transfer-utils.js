/**
 * Staff bulk transfer of personal scenes and referenced personal assets into
 * a team (docs/orgs.md#bulk-transfer): the pure rules, no Firebase. The
 * Firestore/Storage side and callables are in org-transfers.js.
 */

const { isPlausibleEmail, normalizeEmail } = require('./org-utils.js');
const { sceneVisibility } = require('./scene-visibility.js');

const MAX_TRANSFER_SCENES = 200;
const MAX_APPROVAL_REF_LENGTH = 500;
const ID_RE = /^[A-Za-z0-9_-]+$/;

/**
 * Parse `scene.data`: usually an array of A-Frame entity nodes, occasionally
 * a JSON-encoded string in older scenes. Returns { parsed, wasString }.
 */
const parseSceneData = (raw) => {
  if (raw == null) return { parsed: null, wasString: false };
  if (typeof raw === 'string') {
    try {
      return { parsed: JSON.parse(raw), wasString: true };
    } catch {
      return { parsed: null, wasString: true };
    }
  }
  if (typeof raw === 'object') return { parsed: raw, wasString: false };
  return { parsed: null, wasString: false };
};

const walkNodes = (node, visit) => {
  if (!node || typeof node !== 'object') return;
  if (Array.isArray(node)) {
    for (const item of node) walkNodes(item, visit);
    return;
  }
  visit(node);
  if (Array.isArray(node.children)) {
    for (const child of node.children) walkNodes(child, visit);
  }
};

const assetRefKey = (ownerUid, assetId) => `${ownerUid}/${assetId}`;

/**
 * Extract unique personal cloud-asset references ({ ownerUid, assetId }) from
 * a saved scene's `data` tree. Team asset refs (`org:<id>`) are ignored.
 */
const extractSceneAssetRefs = (sceneData) => {
  const { parsed } = parseSceneData(sceneData);
  if (!parsed) return [];
  const seen = new Set();
  const refs = [];
  walkNodes(parsed, (node) => {
    const assetId = node['data-asset-id'];
    const ownerUid = node['data-asset-owner-uid'];
    if (typeof assetId !== 'string' || !assetId) return;
    if (typeof ownerUid !== 'string' || !ownerUid || ownerUid.startsWith('org:')) return;
    const key = assetRefKey(ownerUid, assetId);
    if (seen.has(key)) return;
    seen.add(key);
    refs.push({ ownerUid, assetId });
  });
  return refs;
};

/** Replace `src` in a string or object component value, preserving other props. */
const updateSrcComponent = (value, servedUrl) => {
  if (!servedUrl) return value;
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    return { ...value, src: servedUrl };
  }
  if (typeof value === 'string') {
    if (/(^|;\s*)src\s*:/i.test(value)) {
      return value.replace(/((?:^|;\s*)src\s*:\s*)[^;]*/i, `$1${servedUrl}`);
    }
    return value.trim() ? `${value.replace(/;\s*$/, '')}; src: ${servedUrl}` : `src: ${servedUrl}`;
  }
  return value;
};

/**
 * Return a copy of `sceneData` with every personal asset ref present in
 * `mapping` repointed at its team asset (`{ assetId, ownerKey, servedUrl }`).
 * Preserves whether `sceneData` was stored as a JSON string or object/array.
 */
const rewriteSceneAssetRefs = (sceneData, mapping) => {
  const map = mapping instanceof Map ? mapping : new Map(Object.entries(mapping || {}));
  if (map.size === 0) return { data: sceneData, rewrittenCount: 0 };
  const { parsed, wasString } = parseSceneData(sceneData);
  if (!parsed) return { data: sceneData, rewrittenCount: 0 };

  const cloned = JSON.parse(JSON.stringify(parsed));
  let rewrittenCount = 0;
  walkNodes(cloned, (node) => {
    const assetId = node['data-asset-id'];
    const ownerUid = node['data-asset-owner-uid'];
    if (typeof assetId !== 'string' || typeof ownerUid !== 'string') return;
    const target = map.get(assetRefKey(ownerUid, assetId));
    if (!target) return;
    node['data-asset-id'] = target.assetId;
    node['data-asset-owner-uid'] = target.ownerKey;
    if (target.servedUrl && node.components && typeof node.components === 'object') {
      if ('gltf-model' in node.components) {
        node.components['gltf-model'] = `url(${target.servedUrl})`;
      } else if ('splat' in node.components) {
        node.components.splat = updateSrcComponent(node.components.splat, target.servedUrl);
      } else if ('material' in node.components) {
        node.components.material = updateSrcComponent(node.components.material, target.servedUrl);
      }
    }
    rewrittenCount++;
  });

  if (rewrittenCount === 0) return { data: sceneData, rewrittenCount: 0 };
  return { data: wasString ? JSON.stringify(cloned) : cloned, rewrittenCount };
};

/** Ids of the team assets (`org:<orgId>`) a saved scene's `data` uses. */
const teamAssetIdsInScene = (sceneData, orgId) => {
  const { parsed } = parseSceneData(sceneData);
  const ids = new Set();
  walkNodes(parsed, (node) => {
    const assetId = node['data-asset-id'];
    if (typeof assetId === 'string' && node['data-asset-owner-uid'] === `org:${orgId}`) {
      ids.add(assetId);
    }
  });
  return ids;
};

/**
 * Visibility never changes when moving a scene into a team: a public scene
 * stays public, unlisted stays unlisted, and private becomes team-only.
 */
const transferVisibility = (scene) => {
  const before = sceneVisibility(scene);
  return {
    before,
    after: before,
    meaning: before === 'private' ? 'team-only' : before
  };
};

/**
 * Validate a bulk-transfer request. Returns { request } or { refusal }.
 */
const validateTransferRequest = ({
  sourceUid = null,
  sourceEmail = null,
  targetOrgId,
  projectId = null,
  sceneIds = null,
  includeAssets = true,
  approvalRef = null,
  dryRun = true
} = {}) => {
  if (typeof targetOrgId !== 'string' || !ID_RE.test(targetOrgId)) {
    return { refusal: 'invalid-argument' };
  }
  if (projectId !== null && projectId !== '' && (typeof projectId !== 'string' || !ID_RE.test(projectId))) {
    return { refusal: 'invalid-argument' };
  }
  const cleanProjectId = projectId || null;

  const cleanUid = typeof sourceUid === 'string' && sourceUid.trim() ? sourceUid.trim() : null;
  const cleanEmail =
    typeof sourceEmail === 'string' && sourceEmail.trim() ? normalizeEmail(sourceEmail) : null;
  if (cleanEmail && !isPlausibleEmail(cleanEmail)) return { refusal: 'invalid-email' };

  let cleanSceneIds = null;
  if (sceneIds !== null && sceneIds !== undefined) {
    if (!Array.isArray(sceneIds)) return { refusal: 'invalid-argument' };
    const normalized = [
      ...new Set(sceneIds.map((id) => (typeof id === 'string' ? id.trim() : '')).filter(Boolean))
    ];
    if (normalized.length > MAX_TRANSFER_SCENES) return { refusal: 'too-many' };
    if (normalized.length > 0) cleanSceneIds = normalized;
  }

  if (!cleanUid && !cleanEmail && !cleanSceneIds) {
    return { refusal: 'invalid-argument' };
  }
  if (typeof includeAssets !== 'boolean') return { refusal: 'invalid-argument' };

  const cleanApproval =
    typeof approvalRef === 'string' && approvalRef.trim() ? approvalRef.trim() : null;
  if (cleanApproval && cleanApproval.length > MAX_APPROVAL_REF_LENGTH) {
    return { refusal: 'invalid-argument' };
  }
  if (!dryRun && !cleanApproval) {
    return { refusal: 'approval-required' };
  }

  return {
    request: {
      sourceUid: cleanUid,
      sourceEmail: cleanEmail,
      targetOrgId,
      projectId: cleanProjectId,
      sceneIds: cleanSceneIds,
      includeAssets,
      approvalRef: cleanApproval,
      dryRun: !!dryRun
    }
  };
};

module.exports = {
  MAX_TRANSFER_SCENES,
  MAX_APPROVAL_REF_LENGTH,
  assetRefKey,
  extractSceneAssetRefs,
  rewriteSceneAssetRefs,
  teamAssetIdsInScene,
  transferVisibility,
  validateTransferRequest
};
