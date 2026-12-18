/**
 * Team asset library (#1267 Phase 4, docs/team-assets.md): pure rules, no
 * Firebase. Used by team-assets.js and unit-tested in
 * test/core/team-assets-utils.test.js.
 */

const { canEditTeamItem } = require('./org-utils.js');

const MB = 1000 * 1000;
const GB = 1000 * MB;

/** Per-seat storage of a team's library, by plan (the personal limits). */
const STORAGE_PER_SEAT = { PRO: 5 * GB, MAX: 25 * GB };

/**
 * A team's library limit: the limit staff set (`storageLimitGb`, always set
 * for a site license), else its plan's personal storage limit per seat.
 */
function teamStorageLimit({ plan, seats, storageLimitGb }) {
  if (storageLimitGb) return storageLimitGb * GB;
  const perSeat = STORAGE_PER_SEAT[plan] || STORAGE_PER_SEAT.PRO;
  return perSeat * Math.max(1, Number(seats) || 1);
}

/** The file fields of an asset doc: each Storage path with its served URL. */
const FILE_FIELDS = [
  { path: 'storagePath', url: 'storageUrl' },
  { path: 'optimizedSourcePath', url: 'optimizedSourceUrl' },
  { path: 'thumbnailPath', url: 'thumbnailUrl' }
];

/**
 * The Storage copies that put a user's asset (its files under
 * users/{uid}/...) into a team's library: [{ field, urlField, from, to }].
 * Each copy lands in its own folder (`copyId`), so replacing a team asset's
 * file never overwrites the bytes an older scene still points at. Refuses
 * (returns null) a path outside the user's own folder.
 */
function teamAssetCopies(asset, { uid, orgId, assetId, copyId }) {
  const copies = [];
  for (const { path, url } of FILE_FIELDS) {
    const from = asset[path];
    if (!from) continue;
    if (typeof from !== 'string' || !from.startsWith(`users/${uid}/`) || from.includes('..')) {
      return null;
    }
    const name = from.split('/').pop();
    copies.push({
      field: path,
      urlField: url,
      from,
      to: `orgs/${orgId}/assets/${assetId}/${copyId}/${name}`
    });
  }
  return copies.some((c) => c.field === 'storagePath') ? copies : null;
}

/**
 * The fields a team asset takes from the user's asset it was made from:
 * what describes the content, never its owner, files or deletion state.
 */
const CONTENT_FIELDS = [
  'type',
  'category',
  'name',
  'filename',
  'originalFilename',
  'mimeType',
  'size',
  'optimizedSourceSize',
  'optimizationMetadata',
  'bounds',
  'attribution',
  'width',
  'height',
  'duration',
  // How an AI output was made (prompt, model, source scene, ...): the
  // details modal shows it, so a team copy keeps it.
  'generationMetadata',
  'tags'
];

function contentFieldsOf(asset) {
  const fields = {};
  for (const key of CONTENT_FIELDS) {
    if (asset[key] !== undefined) fields[key] = asset[key];
  }
  return fields;
}

/**
 * Why `role` can't change a team asset, or null. Seats (owner, admin,
 * member) add assets and replace their file; owners and admins remove any,
 * members only those they added. In a team whose members edit only their
 * own (`org.memberEditScope: 'own'`), a member replaces only those too.
 */
function teamAssetRefusal({ role, action, addedBy, uid, org = null }) {
  if (!['owner', 'admin', 'member'].includes(role)) return 'not-editor';
  if (action === 'remove' && role === 'member' && addedBy !== uid) {
    return 'not-manager';
  }
  if (
    action === 'replace' &&
    !canEditTeamItem({ role, org, creatorUid: addedBy, uid })
  ) {
    return 'own-only';
  }
  return null;
}

/** Download URL for a Storage object with a token (emulator-aware). */
function downloadUrl(bucketName, path, token) {
  const emulator = process.env.FIREBASE_STORAGE_EMULATOR_HOST;
  const host = emulator ? `http://${emulator}` : 'https://firebasestorage.googleapis.com';
  return `${host}/v0/b/${bucketName}/o/${encodeURIComponent(path)}?alt=media&token=${token}`;
}

/** The owner key scenes use for a team's library (src/shared/assets/assetOwner.js). */
const teamOwnerKey = (orgId) => `org:${orgId}`;

/** The URL a scene loads for an asset doc (src/shared/assets/utils.js getServedUrl). */
const servedUrlOf = (asset) => asset?.optimizedSourceUrl ?? asset?.storageUrl;

/** Each saved entity of a scene's `data` (entities and their `children`). */
function forEachSceneEntity(data, visit) {
  if (!Array.isArray(data)) return;
  for (const entity of data) {
    if (!entity || typeof entity !== 'object') continue;
    visit(entity);
    forEachSceneEntity(entity.children, visit);
  }
}

/**
 * The ids of `ownerUid`'s personal assets a scene's saved data places
 * (data-asset-id with data-asset-owner-uid === ownerUid), each once.
 */
function sceneAssetIdsOf(data, ownerUid) {
  const ids = new Set();
  forEachSceneEntity(data, (entity) => {
    const assetId = entity['data-asset-id'];
    if (entity['data-asset-owner-uid'] === ownerUid && typeof assetId === 'string' && assetId) {
      ids.add(assetId);
    }
  });
  return [...ids];
}

// A `src: <url>` property in an A-Frame component string ("a: 1; src: x").
const SRC_PROPERTY = /(^|;)(\s*)src:\s*[^;]*/;
const withSrc = (value, url) =>
  typeof value === 'string' && SRC_PROPERTY.test(value)
    ? value.replace(SRC_PROPERTY, (_, start, space) => `${start}${space}src: ${url}`)
    : `src: ${url}`;

/**
 * A copy of a scene's saved data with each entity placing one of
 * `ownerUid`'s assets in `replacements` (Map assetId -> { assetId, url })
 * pointed at the team's copy: its id, the team's owner key and the copy's
 * served URL, the way replaceCloudAssetInScene does it in the editor (only
 * the source changes, never placement or size). Returns { data, count }.
 */
function repointSceneAssets(data, { ownerUid, orgId, replacements }) {
  const copy = JSON.parse(JSON.stringify(data ?? []));
  let count = 0;
  forEachSceneEntity(copy, (entity) => {
    if (entity['data-asset-owner-uid'] !== ownerUid) return;
    const target = replacements.get(entity['data-asset-id']);
    if (!target) return;
    entity['data-asset-id'] = target.assetId;
    entity['data-asset-owner-uid'] = teamOwnerKey(orgId);
    const components = entity.components || {};
    // Same order as getEntityAssetType (swapCloudAsset.js).
    if (components.splat !== undefined) {
      components.splat = withSrc(components.splat, target.url);
    } else if (components['gltf-model'] !== undefined) {
      components['gltf-model'] = `url(${target.url})`;
    } else if (components.material !== undefined) {
      components.material = withSrc(components.material, target.url);
    }
    count += 1;
  });
  return { data: copy, count };
}

module.exports = {
  STORAGE_PER_SEAT,
  teamStorageLimit,
  FILE_FIELDS,
  teamAssetCopies,
  contentFieldsOf,
  teamAssetRefusal,
  downloadUrl,
  teamOwnerKey,
  servedUrlOf,
  sceneAssetIdsOf,
  repointSceneAssets
};
