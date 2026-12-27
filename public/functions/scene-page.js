/**
 * The app page of a cloud scene, `/scenes/UUID` (#1970 Phase 2,
 * docs/scene-link-previews.md): the deployed index.html with the scene's title
 * and Open Graph / Twitter tags in its <head>, so a pasted link unfurls with
 * the scene's own title and thumbnail.
 *
 * The page is index.html as Hosting serves it, changed only at two exact
 * anchors. Whatever goes wrong, the visitor still gets the app: without the
 * scene's tags, or, when index.html itself can't be read, through a redirect to
 * the static root.
 */

const functions = require('firebase-functions/v1');
const admin = require('firebase-admin');
const { appBaseForProject } = require('./pass-code-utils.js');
const { canReadScene, sceneVisibility, sceneAllowsRemix } = require('./scene-visibility.js');

// Both must appear exactly once in index.html (test/core/scene-page.test.js).
const TITLE_ANCHOR = '<title>3DStreet</title>';
const META_ANCHOR = '<!-- scene-meta -->';

const DESCRIPTION = 'Explore this 3D street scene in your browser. Made with 3DStreet.';
const MAX_TITLE_LENGTH = 200;

// Hosting's CDN absorbs repeat views; browsers always revalidate, as they do
// for the static index.html. Short, because a Hosting deploy doesn't clear
// function responses from the CDN, and because a scene made private keeps its
// cached preview until this runs out.
const CACHE_CONTROL = 'public, max-age=0, must-revalidate, s-maxage=300';
const INDEX_TTL_MS = 60 * 1000;
const INDEX_TIMEOUT_MS = 5000;
const SCENE_TIMEOUT_MS = 3000;

// Same ids as SCENE_PATHNAME_RE in src/tested/scene-url-utils.js, case kept.
const SCENE_PATH_RE =
  /^\/scenes\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/?$/i;

const sceneIdFromPath = (path) => {
  const match = SCENE_PATH_RE.exec(path || '');
  return match ? match[1] : null;
};

const HTML_ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const escapeHtml = (text) => String(text).replace(/[&<>"']/g, (char) => HTML_ESCAPES[char]);

// Authors write imagePath from the client, so only Firebase Storage URLs count.
const thumbnailUrl = (imagePath) => {
  try {
    const url = new URL(imagePath);
    return url.protocol === 'https:' && url.hostname === 'firebasestorage.googleapis.com'
      ? url.href
      : null;
  } catch {
    return null;
  }
};

const isOnce = (html, anchor) => html.split(anchor).length === 2;

/**
 * index.html with the scene's tags, or untouched for a scene that not everyone
 * with the link can open (private), a missing one, and when an anchor is missing.
 */
function renderScenePage({ html, sceneId, scene, appBase }) {
  if (!scene || !canReadScene(scene, null)) return html;
  if (!isOnce(html, TITLE_ANCHOR) || !isOnce(html, META_ANCHOR)) return html;

  const title =
    typeof scene.title === 'string'
      ? Array.from(scene.title.trim()).slice(0, MAX_TITLE_LENGTH).join('')
      : '';
  const image = thumbnailUrl(scene.imagePath);
  const visibility = sceneVisibility(scene);
  const meta = (attribute, key, value) =>
    `<meta ${attribute}="${key}" content="${escapeHtml(value)}">`;
  // For boot decisions only, never the authority on what a visitor may do.
  // Without this tag nothing is known about the scene.
  const flags = JSON.stringify({
    sceneId,
    visibility,
    allowRemix: sceneAllowsRemix(scene)
  });
  const tags = [
    meta('name', 'description', DESCRIPTION),
    // Link previews ignore this; search engines must not list the scene.
    ...(visibility === 'unlisted' ? [meta('name', 'robots', 'noindex')] : []),
    meta('property', 'og:type', 'website'),
    meta('property', 'og:site_name', '3DStreet'),
    meta('property', 'og:title', title || '3DStreet scene'),
    meta('property', 'og:description', DESCRIPTION),
    meta('property', 'og:url', `${appBase}/scenes/${sceneId}`),
    ...(image ? [meta('property', 'og:image', image)] : []),
    meta('name', 'twitter:card', image ? 'summary_large_image' : 'summary'),
    `<script type="application/json" id="scene-meta">${flags}</script>`
  ].join('\n  ');

  // Replacer functions: `$&` and friends in a title are not patterns.
  const titleTag = title ? `<title>${escapeHtml(title)} · 3DStreet</title>` : TITLE_ANCHOR;
  return html.replace(TITLE_ANCHOR, () => titleTag).replace(META_ANCHOR, () => tags);
}

/**
 * Reads index.html from Hosting, not from a copy deployed with the functions:
 * the two are deployed separately, and an old page with a new bundle can break
 * the app. Kept for INDEX_TTL_MS; a failed refresh keeps the last copy.
 */
function createIndexReader({ url, fetchPage = fetch, now = Date.now }) {
  let html = null;
  let readAt = 0;
  return async () => {
    if (html !== null && now() - readAt < INDEX_TTL_MS) return html;
    try {
      const response = await fetchPage(url, { signal: AbortSignal.timeout(INDEX_TIMEOUT_MS) });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      html = await response.text();
      readAt = now();
    } catch (error) {
      if (html === null) throw error;
      console.error('scenePage: could not refresh index.html:', error);
    }
    return html;
  };
}

/** The fields the page needs, without the scene's (large) content. */
async function readSceneFields(sceneId) {
  const db = admin.firestore();
  const [snapshot] = await db.getAll(db.collection('scenes').doc(sceneId), {
    fieldMask: ['title', 'imagePath', 'visibility', 'allowRemix']
  });
  return snapshot.exists ? snapshot.data() : null;
}

const withTimeout = (promise, ms) => {
  let timer;
  const timeout = new Promise((resolve, reject) => {
    timer = setTimeout(() => reject(new Error(`timed out after ${ms} ms`)), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
};

function createScenePageHandler({
  readIndex,
  readScene,
  appBase,
  sceneTimeoutMs = SCENE_TIMEOUT_MS
}) {
  return async (req, res) => {
    const sceneId = sceneIdFromPath(req.path);
    let cacheControl = CACHE_CONTROL;
    const readSceneOrNull = async () => {
      if (!sceneId) return null;
      try {
        return await withTimeout(readScene(sceneId), sceneTimeoutMs);
      } catch (error) {
        console.error(`scenePage: could not read scene ${sceneId}:`, error);
        cacheControl = 'no-store';
        return null;
      }
    };
    try {
      const [html, scene] = await Promise.all([readIndex(), readSceneOrNull()]);
      const page = renderScenePage({ html, sceneId, scene, appBase });
      res.set('Cache-Control', cacheControl);
      res.status(200).type('html').send(page);
    } catch (error) {
      console.error('scenePage: could not serve index.html:', error);
      // The old hash link opens the scene from the static root page, which
      // turns it back into the path form without another request.
      const queryStart = req.url.indexOf('?');
      const query = queryStart === -1 ? '' : req.url.slice(queryStart);
      res.set('Cache-Control', 'no-store');
      res.redirect(302, `/${query}${sceneId ? `#/scenes/${sceneId}` : ''}`);
    }
  };
}

const appBase = appBaseForProject(process.env.GCLOUD_PROJECT);
// `npm run emulator` serves index.html on the Hosting emulator (firebase.json).
const indexOrigin =
  process.env.FUNCTIONS_EMULATOR === 'true' ? 'http://127.0.0.1:5002' : appBase;

// 512MB for its faster CPU: a cold start delays the whole page.
const scenePage = functions.runWith({ memory: '512MB' }).https.onRequest(
  createScenePageHandler({
    readIndex: createIndexReader({ url: `${indexOrigin}/` }),
    readScene: readSceneFields,
    appBase
  })
);

module.exports = {
  TITLE_ANCHOR,
  META_ANCHOR,
  sceneIdFromPath,
  renderScenePage,
  createIndexReader,
  createScenePageHandler,
  scenePage
};
