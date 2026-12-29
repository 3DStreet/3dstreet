const functions = require('firebase-functions/v1');
const admin = require('firebase-admin');
admin.initializeApp();
const { getGeoidHeight } = require('./geoid-height.js');
const { generateReplicateImage, generateReplicateVideo, generateReplicateSplat, getGenerationJobStatus, setGenerationJobNotify, replicateJobWebhook, modalJobWebhook, falJobWebhook } = require('./replicate.js');
const { checkAndRefillImageTokens, checkUserProStatus } = require('./token-management.js');
const { createStripeSession, checkActiveSubscriptions, createStripeBillingPortal, handleSubscriptionWebhook, stripeWebhook } = require('./stripe.js');
const { redeemPassCode } = require('./pass-codes.js');
const { generateFalImage } = require('./fal-proxy.js');
const { generateFalMesh } = require('./fal-3d.js');
const { sendScheduledEmails, triggerScheduledEmails } = require('./scheduled/scheduledEmails.js');
const { triggerLifecycleEmail, postmarkSubscriptionWebhook } = require('./email/lifecycle-email.js');
const { sendWelcomeEmail } = require('./email/lifecycle-triggers.js');
const { lifecycleEmailSweep, triggerLifecycleSweep } = require('./email/lifecycle-sweeps.js');
const { auditUserSubscriptions, auditUserSubscriptionsHttp } = require('./utilities/user-audit.js');
const { onAssetWritten, getUploadQuota } = require('./asset-quota.js');
const { purgeSoftDeletedAssets, triggerPurgeSoftDeletedAssets } = require('./scheduled/asset-gc.js');
const { reconcileAssetUsage, triggerReconcileAssetUsage } = require('./scheduled/asset-usage-reconcile.js');
const { checkAssetUsageHealth, triggerCheckAssetUsageHealth } = require('./scheduled/asset-usage-health.js');
const { cleanupOrphanedStorage, triggerCleanupOrphanedStorage } = require('./scheduled/asset-orphan-cleanup.js');
const { reconcileGenerationJobs, triggerReconcileGenerationJobs } = require('./scheduled/generation-job-reconcile.js');
const { checkTeamRenewals, triggerTeamRenewals } = require('./scheduled/team-renewals.js');
const { onSplatAssetCreated, onTeamSplatAssetCreated } = require('./rad-dispatch.js');
const { generateEditorChat } = require('./ai-chat-proxy.js');
const { setSceneVisibility, setSceneRemix, createRestrictedSceneCallable, canReadScene, readSceneAccess, uidFromAuthorizationHeader } = require('./scene-visibility.js');
const {
  orgCreate,
  orgUpdate,
  orgDelete,
  orgRename,
  orgUpdateSettings,
  orgInvite,
  orgResendInvitation,
  orgRevokeInvitation,
  orgAcceptInvitation,
  orgDeclineInvitation,
  orgChangeRole,
  orgRemoveMember
} = require('./orgs.js');
const { scenePage } = require('./scene-page.js');
const { orgCreateProject, orgRenameProject, orgDeleteProject, orgMoveScene, orgCopySceneAssets, orgCopySceneToPersonal } = require('./team-scenes.js');
const { orgSetActive, orgSetMemberCap, orgUpdateWallet } = require('./team-wallet.js');
const { orgUpdateContract, orgListTeams } = require('./org-contracts.js');
const { orgBulkTransfer, orgUndoTransfer, orgListTransfers } = require('./org-transfers.js');
const { adminListGenerationJobs } = require('./admin-ai-feed.js');
const { transitVehicles, transitRoutes } = require('./transit.js');
const { orgAddAsset, orgReplaceAssetFile, orgRemoveAsset, onTeamAssetWritten } = require('./team-assets.js');

// Re-export the getGeoidHeight function
exports.getGeoidHeight = getGeoidHeight;

// Re-export the Replicate functions
exports.generateReplicateImage = generateReplicateImage;
exports.generateReplicateVideo = generateReplicateVideo;
exports.generateReplicateSplat = generateReplicateSplat;
exports.getGenerationJobStatus = getGenerationJobStatus;
exports.setGenerationJobNotify = setGenerationJobNotify;
exports.replicateJobWebhook = replicateJobWebhook;
exports.modalJobWebhook = modalJobWebhook;
exports.falJobWebhook = falJobWebhook;

// Re-export the token management functions
exports.checkAndRefillImageTokens = checkAndRefillImageTokens;
exports.checkUserProStatus = checkUserProStatus;

// Re-export the Stripe billing functions (checkout, portal, webhooks) — see stripe.js
exports.createStripeSession = createStripeSession;
exports.checkActiveSubscriptions = checkActiveSubscriptions;
exports.createStripeBillingPortal = createStripeBillingPortal;
exports.handleSubscriptionWebhook = handleSubscriptionWebhook;
exports.stripeWebhook = stripeWebhook;

// One-time Project Pass codes (#1922 follow-up) — see pass-codes.js
exports.redeemPassCode = redeemPassCode;

// Re-export the fal.ai proxy function
exports.generateFalImage = generateFalImage;

// Re-export the fal.ai 3D mesh generation function
exports.generateFalMesh = generateFalMesh;

// Re-export the scheduled email functions
exports.sendScheduledEmails = sendScheduledEmails;
exports.triggerScheduledEmails = triggerScheduledEmails;

// Lifecycle emails — admin test callable, Postmark Subscription Change
// webhook (opt-outs → emailPrefs), welcome-on-signup trigger, and the hourly
// sweep for time-based emails. See docs/email-lifecycle.md.
exports.triggerLifecycleEmail = triggerLifecycleEmail;
exports.postmarkSubscriptionWebhook = postmarkSubscriptionWebhook;
exports.sendWelcomeEmail = sendWelcomeEmail;
exports.lifecycleEmailSweep = lifecycleEmailSweep;
exports.triggerLifecycleSweep = triggerLifecycleSweep;

// Re-export the user audit functions
exports.auditUserSubscriptions = auditUserSubscriptions;
exports.auditUserSubscriptionsHttp = auditUserSubscriptionsHttp;

// Asset upload quota tracking (Firestore trigger + callable pre-flight)
exports.onAssetWritten = onAssetWritten;
exports.getUploadQuota = getUploadQuota;

// Asset garbage collection (daily scheduled + admin-only manual trigger)
exports.purgeSoftDeletedAssets = purgeSoftDeletedAssets;
exports.triggerPurgeSoftDeletedAssets = triggerPurgeSoftDeletedAssets;

// Asset storage usage reconciliation (weekly scheduled + admin-only manual trigger)
exports.reconcileAssetUsage = reconcileAssetUsage;
exports.triggerReconcileAssetUsage = triggerReconcileAssetUsage;

// Storage usage health probe — daily growth + over-cap awareness on System Health
exports.checkAssetUsageHealth = checkAssetUsageHealth;
exports.triggerCheckAssetUsageHealth = triggerCheckAssetUsageHealth;

// Orphaned Storage object cleanup (monthly scheduled + admin-only manual trigger)
exports.cleanupOrphanedStorage = cleanupOrphanedStorage;
exports.triggerCleanupOrphanedStorage = triggerCleanupOrphanedStorage;

// Async generation job reconciliation — dropped-webhook backstop for splat (and
// future async kinds). Every 10 min scheduled + admin-only manual trigger.
exports.reconcileGenerationJobs = reconcileGenerationJobs;
exports.triggerReconcileGenerationJobs = triggerReconcileGenerationJobs;

// --- RAD conversion (splat optimized variant) -----------------------------
exports.onSplatAssetCreated = onSplatAssetCreated;
// Splats uploaded straight into a team's asset library (#1267 Phase 4).
exports.onTeamSplatAssetCreated = onTeamSplatAssetCreated;

// Editor AI Assistant — server-side gate for the Vertex/Gemini chat. The client
// no longer calls Firebase AI Logic directly (model selection was abusable); all
// model access now goes through this authenticated, rate-limited, model-locked
// callable. See ai-chat-proxy.js.
exports.generateEditorChat = generateEditorChat;

// Scene visibility & remix controls (#1267): server-gated sharing settings.
exports.setSceneVisibility = setSceneVisibility;
exports.setSceneRemix = setSceneRemix;
exports.createRestrictedScene = createRestrictedSceneCallable;

// Organizations (#1267 Phase 1, docs/orgs.md). orgCreate / orgUpdate are
// staff-only (admin claim); the rest check the caller's org role.
exports.orgCreate = orgCreate;
exports.orgUpdate = orgUpdate;
exports.orgDelete = orgDelete;
exports.orgRename = orgRename;
exports.orgUpdateSettings = orgUpdateSettings;
exports.orgInvite = orgInvite;
exports.orgResendInvitation = orgResendInvitation;
exports.orgRevokeInvitation = orgRevokeInvitation;
exports.orgAcceptInvitation = orgAcceptInvitation;
exports.orgDeclineInvitation = orgDeclineInvitation;
exports.orgChangeRole = orgChangeRole;
exports.orgRemoveMember = orgRemoveMember;

// Team scenes and projects (#1267 Phase 2, docs/team-scenes.md).
exports.orgCreateProject = orgCreateProject;
exports.orgRenameProject = orgRenameProject;
exports.orgDeleteProject = orgDeleteProject;
exports.orgMoveScene = orgMoveScene;
exports.orgCopySceneAssets = orgCopySceneAssets;
exports.orgCopySceneToPersonal = orgCopySceneToPersonal;

// Team AI token wallets (#1267 Phase 3, docs/team-wallet.md).
exports.orgSetActive = orgSetActive;
exports.orgSetMemberCap = orgSetMemberCap;
exports.orgUpdateWallet = orgUpdateWallet;

// Team renewal terms and the staff team list (docs/orgs.md#contract-terms).
exports.orgUpdateContract = orgUpdateContract;
exports.orgListTeams = orgListTeams;
// Team contract renewal warnings (90/30/7d) and auto-inactivation on paidThrough.
exports.checkTeamRenewals = checkTeamRenewals;
exports.triggerTeamRenewals = triggerTeamRenewals;

// Staff bulk transfer of personal scenes/assets into a team (docs/orgs.md#bulk-transfer).
exports.orgBulkTransfer = orgBulkTransfer;
exports.orgUndoTransfer = orgUndoTransfer;
exports.orgListTransfers = orgListTransfers;

// 3DStreet Admin live feed of AI outputs (#admin/feed, P4 4.5).
exports.adminListGenerationJobs = adminListGenerationJobs;

// Team asset library (#1267 Phase 4, docs/team-assets.md).
exports.orgAddAsset = orgAddAsset;
exports.orgReplaceAssetFile = orgReplaceAssetFile;
exports.orgRemoveAsset = orgRemoveAsset;
exports.onTeamAssetWritten = onTeamAssetWritten;

// Live transit layers (docs/transit-layers.md)
exports.transitVehicles = transitVehicles;
exports.transitRoutes = transitRoutes;

// The app page at /scenes/UUID, with the scene's title and link preview tags (#1970).
exports.scenePage = scenePage;

exports.getScene = functions
  .https
  .onRequest(async (req, res) => {
    res.set('Access-Control-Allow-Origin', '*');
    // A private scene is fetched with an `Authorization: Bearer <ID token>`
    // header, which makes a cross-origin request (localhost against the dev
    // deployment) send a preflight first.
    if (req.method === 'OPTIONS') {
      res.set('Access-Control-Allow-Methods', 'GET');
      res.set('Access-Control-Allow-Headers', 'Authorization');
      res.set('Access-Control-Max-Age', '3600');
      res.status(204).send('');
      return;
    }
    // Extract scene id from the path, remove the .json part
    const documentId = req.path
      .split('/')
      .filter(Boolean)[1]
      .replace('.json', '');
    if (!documentId) {
      res.status(400).send({ error: 'Scene ID is required' });
      return;
    }

    try {
      const doc = await admin
        .firestore()
        .collection('scenes')
        .doc(documentId)
        .get();
      if (!doc.exists) {
        res
          .status(404)
          .send({ error: `Scene not found. DocumentID: ${documentId}` });
      } else {
        const scene = doc.data();
        if (!canReadScene(scene, null)) {
          // Private: identified by the ID token. Never cached, and refused
          // the same way whether signed out or not.
          res.set('Cache-Control', 'private, no-store');
          const uid = await uidFromAuthorizationHeader(req);
          // The author of a personal scene, or a member of a team scene's org.
          if (!(await readSceneAccess(scene, uid))) {
            // `team`: a team-only scene, so the app can say who may open it.
            res.status(403).send({
              error: 'This scene is private.',
              reason: 'private',
              team: !!scene.orgId
            });
            return;
          }
        }
        res.send(scene);
      }
    } catch {
      res.status(500).send({ error: 'Error retrieving scene' });
    }
  });
