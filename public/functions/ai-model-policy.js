/**
 * Which AI models a user's teams let them use (#2370, docs/orgs.md, "AI
 * models"). Every callable that runs a model for a user checks it here,
 * before any charge or provider call. The rule is pure: allowedAiModelsOf in
 * org-utils.js.
 */
const functions = require('firebase-functions/v1');
const { allowedAiModelsOf } = require('./org-utils.js');
const { readUserOrgs } = require('./orgs.js');
const { readActiveOrgId } = require('./team-wallet.js');
const { REPLICATE_MODELS } = require('./replicate-models.js');

// The Console's model in a team's list. Not the Gemini version, so an upgrade
// of it is not a new model that teams with a list would have to allow again.
const CONSOLE_MODEL = { id: 'gemini-flash', name: 'Gemini Flash' };

const REFUSAL_REASON = 'ai-model-not-allowed';

/**
 * A REPLICATE_MODELS entry as teams list it: its `policyId` (the quality
 * tiers of one model share it) or its key. Null for a model that isn't in
 * the table, which no team's list can allow.
 */
function policyModelOf(modelConfig) {
  const key = Object.keys(REPLICATE_MODELS).find((id) => REPLICATE_MODELS[id] === modelConfig);
  return { id: modelConfig?.policyId || key || null, name: modelConfig?.name };
}

/**
 * Throws permission-denied (details.reason 'ai-model-not-allowed') when a
 * team where `uid` holds a seat doesn't allow the model. A failed read
 * propagates: better no render than one the team turned off.
 * @param {string} uid
 * @param {{ id: string|null, name?: string }} model
 */
async function assertAiModelAllowed(uid, { id, name }) {
  const [orgs, activeOrgId] = await Promise.all([readUserOrgs(uid), readActiveOrgId(uid)]);
  const allowed = allowedAiModelsOf(orgs, activeOrgId);
  if (!allowed || allowed.includes(id)) return;
  throw new functions.https.HttpsError(
    'permission-denied',
    `Your team doesn't allow ${name || 'this AI model'}. Choose another model, or ask a team owner or manager.`,
    { reason: REFUSAL_REASON, modelId: id }
  );
}

module.exports = { CONSOLE_MODEL, REFUSAL_REASON, policyModelOf, assertAiModelAllowed };
