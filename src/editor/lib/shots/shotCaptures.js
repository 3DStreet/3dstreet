import { assetsService, assetToDisplayItem } from '@shared/assets';
import { teamAssetOwner } from '@shared/assets/assetOwner.js';
import { OPENING_SHOT_ID } from '@/tested/story-model.js';

// A copied scene keeps its shot ids, so the scene has to match too. A capture
// from before the scene was first saved has no scene id; the opening view's
// id is the same in every scene, so there it says nothing.
const isOfScene = ({ sceneId: madeIn, shotId }, sceneId) =>
  madeIn ? madeIn === sceneId : shotId !== OPENING_SHOT_ID;

const createdAtOf = (asset) => asset.createdAt?.toDate?.() || null;

/**
 * The pictures made from a shot, newest first: those in the user's own assets
 * and in the libraries of their teams. The scene stores no list, because a
 * public scene would then reveal them (docs/shots.md).
 * @returns {Promise<Array<object>>} asset docs, each with its `owner` key
 */
async function findCaptureAssets(shotId, user, sceneId) {
  if (!user?.uid) return [];
  await assetsService.init();
  const owners = [
    user.uid,
    ...(user.orgs || []).map((org) => teamAssetOwner(org.orgId))
  ];
  const lists = await Promise.all(
    owners.map(async (owner) => {
      try {
        const assets = await assetsService.getAssetsOfShot(owner, shotId);
        return assets.map((asset) => ({ ...asset, owner }));
      } catch (error) {
        // One library that cannot be read must not hide the others.
        console.error(`could not look up captures in ${owner}:`, error);
        return [];
      }
    })
  );
  return lists
    .flat()
    .filter((asset) => isOfScene(asset.generationMetadata || {}, sceneId))
    .sort((a, b) => (createdAtOf(b) || 0) - (createdAtOf(a) || 0));
}

/**
 * A shot's captures, newest first, as an agent reads them (listShots).
 * @returns {Promise<Array<{ owner, assetId, label, thumbnailUrl, createdAt }>>}
 */
export async function findShotCaptures(shotId, user, sceneId) {
  const assets = await findCaptureAssets(shotId, user, sceneId);
  return assets.map((asset) => ({
    owner: asset.owner,
    assetId: asset.id,
    label: asset.generationMetadata.model || asset.name || '',
    thumbnailUrl: asset.thumbnailUrl || asset.storageUrl || '',
    createdAt: createdAtOf(asset)
  }));
}

/**
 * A shot's captures, newest first, as the gallery's display items, which
 * AssetDetailModal opens and pages through.
 */
export async function findShotCaptureItems(shotId, user, sceneId) {
  const assets = await findCaptureAssets(shotId, user, sceneId);
  return assets.map((asset) => ({
    ...assetToDisplayItem({ ...asset, assetId: asset.id }),
    userId: asset.owner
  }));
}
