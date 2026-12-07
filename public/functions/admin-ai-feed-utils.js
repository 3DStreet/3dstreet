/**
 * Pure helpers for the 3DStreet Admin live feed of AI outputs (#admin/feed,
 * P4 4.5). No Firebase imports so this runs in fast mocha unit tests.
 */

const { sceneVisibility } = require('./scene-visibility.js');

const ALLOWED_KINDS = ['image', 'video', 'mesh', 'splat', 'splat-rad'];
const ALLOWED_STATUSES = ['queued', 'running', 'finalizing', 'succeeded', 'failed'];
const ALLOWED_SOURCES = ['editor', 'generator'];

const toMs = (value) =>
  value && typeof value.toMillis === 'function' ? value.toMillis() : typeof value === 'number' ? value : null;

/**
 * Classify an AI generation job's visibility for the admin feed badge.
 * Mirrors communityPostLevel (scene-visibility.js): team-paid or team-owned
 * scenes are 'team', personal scenes follow their scene visibility, generator
 * runs without a scene are 'public' (Generator), and editor runs from a
 * scene never saved to the cloud are 'private' (No saved scene: the output
 * itself is still in the user's gallery).
 */
const classifyJobVisibility = (job = {}, scene = null, orgName = null) => {
  if (job.chargedOrgId) {
    return {
      level: 'team',
      label: orgName ? `Team · ${orgName}` : 'Team',
      teamName: orgName || null
    };
  }
  const sceneId = job.generationParams && job.generationParams.scene_id;
  if (typeof sceneId === 'string' && sceneId) {
    if (scene && scene.orgId) {
      const vis = sceneVisibility(scene);
      return {
        level: 'team',
        label: vis === 'private' ? (orgName ? `Team only · ${orgName}` : 'Team only') : orgName ? `Team (${vis}) · ${orgName}` : `Team (${vis})`,
        teamName: orgName || null
      };
    }
    if (!scene) {
      return { level: 'private', label: 'Deleted scene', teamName: null };
    }
    const vis = sceneVisibility(scene);
    if (vis === 'private') return { level: 'private', label: 'Private', teamName: null };
    if (vis === 'unlisted') return { level: 'unlisted', label: 'Unlisted', teamName: null };
    return { level: 'public', label: 'Public', teamName: null };
  }
  if (job.source === 'generator') {
    return { level: 'public', label: 'Generator', teamName: null };
  }
  return { level: 'private', label: 'No saved scene', teamName: null };
};

/**
 * Serialize a raw generationJobs doc for the admin feed, stripping internal
 * secrets (like webhookSecret) and normalizing URLs/timestamps.
 */
const serializeJobForAdmin = ({
  jobId,
  uid,
  job = {},
  user = null,
  scene = null,
  orgName = null,
  // The scene's team, when it differs from the paying team.
  sceneOrgName = orgName
}) => {
  const kind = job.kind || 'splat';
  const params = job.generationParams || {};
  const sceneId = typeof params.scene_id === 'string' && params.scene_id ? params.scene_id : null;
  const outputUrl =
    job.imageUrl || job.videoUrl || job.meshUrl || job.splatUrl || null;
  const model =
    params.model_name || job.model || job.modelId || null;

  return {
    jobId,
    uid,
    userEmail: user?.email || null,
    userDisplayName: user?.displayName || null,
    kind,
    status: job.status || 'queued',
    provider: job.provider || null,
    model,
    modelId: job.modelId || params.model_id || null,
    source: job.source || null,
    prompt: typeof params.prompt === 'string' ? params.prompt : null,
    sceneId,
    sceneTitle: scene?.title || job.galleryMetadata?.sceneTitle || null,
    chargedOrgId: job.chargedOrgId || scene?.orgId || null,
    // `visibility` (the filter and the badge's level): team-paid is 'team'.
    // The cards show two badges: who paid (`payerTeamName`, null when
    // personal) and the scene's own sharing (`sceneVisibility`, also for
    // team-paid jobs).
    visibility: classifyJobVisibility(job, scene, orgName),
    payerTeamName: job.chargedOrgId ? orgName || 'Team' : null,
    sceneVisibility: classifyJobVisibility(
      { ...job, chargedOrgId: null },
      scene,
      sceneOrgName
    ),
    outputUrl,
    assetId: job.assetId || null,
    tokenCost: typeof job.tokenCost === 'number' ? job.tokenCost : null,
    refunded: job.refunded === true,
    error: typeof job.error === 'string' ? job.error : null,
    createdAt: toMs(job.createdAt),
    completedAt: toMs(job.completedAt)
  };
};

/** Client/server filter check on a serialized admin feed item. */
const matchesAdminFeedFilters = (item, { kind, status, visibility, source, search } = {}) => {
  if (kind && kind !== 'all' && item.kind !== kind) return false;
  if (status && status !== 'all' && item.status !== status) return false;
  if (visibility && visibility !== 'all' && item.visibility?.level !== visibility) return false;
  if (source && source !== 'all' && item.source !== source) return false;
  if (search && typeof search === 'string' && search.trim()) {
    const needle = search.trim().toLowerCase();
    const haystack = [
      item.userEmail,
      item.userDisplayName,
      item.uid,
      item.model,
      item.prompt,
      item.sceneTitle,
      item.sceneId,
      item.visibility?.teamName,
      item.visibility?.label,
      item.jobId
    ]
      .filter(Boolean)
      .join(' ')
      .toLowerCase();
    if (!haystack.includes(needle)) return false;
  }
  return true;
};

module.exports = {
  ALLOWED_KINDS,
  ALLOWED_STATUSES,
  ALLOWED_SOURCES,
  classifyJobVisibility,
  serializeJobForAdmin,
  matchesAdminFeedFilters
};
