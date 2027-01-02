/**
 * Which AI models the user's teams let them use (#2370, docs/orgs.md, "AI
 * models"), for the pickers. The server checks the same at every request
 * (public/functions/ai-model-policy.js); allowedAiModelsOf mirrors
 * org-utils.js, drift-guarded by test/shared/ai-model-policy-sync.test.js.
 */
import { REPLICATE_MODELS } from '@shared/constants/replicateModels.js';

const SEAT_ROLES = ['owner', 'admin', 'member'];

/**
 * Null for every model, else the ids that all the teams restricting them
 * allow: their active teams where the user holds a seat (one they're in as
 * 3DStreet staff only while it's the active team), whichever they work in.
 */
export const allowedAiModelsOf = (currentUser) =>
  (currentUser?.orgs || [])
    .filter(
      (org) =>
        SEAT_ROLES.includes(org.role) &&
        org.status === 'active' &&
        (!org.isStaff || org.orgId === currentUser.activeOrgId) &&
        Array.isArray(org.allowedAiModels)
    )
    .reduce(
      (allowed, org) =>
        allowed
          ? allowed.filter((id) => org.allowedAiModels.includes(id))
          : org.allowedAiModels,
      null
    );

/** `allowed`: what allowedAiModelsOf returned. */
export const isAiModelAllowed = (allowed, modelId) =>
  !allowed || allowed.includes(modelId);

/** `preferredId` if allowed, else the first allowed of `modelIds`, or null. */
export const pickAllowedModel = (allowed, modelIds, preferredId) =>
  isAiModelAllowed(allowed, preferredId)
    ? preferredId
    : (modelIds.find((id) => isAiModelAllowed(allowed, id)) ?? null);

/** The image models the user may use, as a REPLICATE_MODELS table. */
export const allowedImageModels = (allowed) =>
  Object.fromEntries(
    Object.entries(REPLICATE_MODELS).filter(([id]) =>
      isAiModelAllowed(allowed, id)
    )
  );

const RENDERS_IN_4X = 4;

/**
 * The models of a mixed 4x render, one per image: the allowed 4x models,
 * repeated when there are fewer than four. Any other allowed image model
 * stands in when no 4x one is allowed; empty when none is at all.
 */
export const mixed4xModels = (allowed) => {
  const models = allowedImageModels(allowed);
  const ids = Object.keys(models);
  const made4x = ids.filter((id) => models[id].includeIn4x);
  const pool = made4x.length ? made4x : ids;
  return pool.length
    ? Array.from({ length: RENDERS_IN_4X }, (_, i) => pool[i % pool.length])
    : [];
};

/** The server refused a model the user's team doesn't allow. */
export const isAiModelRefusal = (error) =>
  error?.details?.reason === 'ai-model-not-allowed';
