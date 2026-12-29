/**
 * Relay for live transit layers (docs/transit-layers.md): the agencies' feeds
 * lack CORS headers, need secret keys or limit how often they are read, so the
 * browser reads them here. Feeds come from the TRANSIT_FEEDS list only; no
 * request can name a URL.
 *
 *   /transit/<feed>/vehicles.pb   GTFS Realtime, passed through unparsed
 *   /transit/<feed>/routes.json   routes and shapes from the static GTFS
 *
 * DEPLOY REQUIREMENT: the TRANSIT_511_API_KEY secret must exist (free key:
 * https://511.org/open-data/token). Until there is a key, set it to `none`:
 * its feeds then answer 503 and their routes still work.
 */

const functions = require('firebase-functions/v1');
const { TRANSIT_FEEDS, buildTransitRoutes, createVehicleCache, download, feedKey } = require('./transit-feeds.js');

const ROUTES_AGE_MS = 24 * 60 * 60 * 1000;

function open (req, res) {
  res.set('Access-Control-Allow-Origin', '*');
  res.set('Access-Control-Expose-Headers', 'X-Served-At');
  const id = req.path.split('/').filter(Boolean).slice(-2)[0];
  const feed = Object.hasOwn(TRANSIT_FEEDS, id) ? TRANSIT_FEEDS[id] : null;
  if (!feed) res.status(404).send({ error: 'Unknown transit feed.' });
  return { id, feed };
}

const latestVehicles = createVehicleCache();

// One instance, so that there is one cache and the feeds' limits hold. The CDN
// answers most requests.
const transitVehicles = functions
  .runWith({ maxInstances: 1, timeoutSeconds: 30, secrets: ['TRANSIT_511_API_KEY'] })
  .https.onRequest(async (req, res) => {
    const { id, feed } = open(req, res);
    if (!feed) return;
    if (feed.keyEnv && !feedKey(feed)) {
      res.set('Cache-Control', 'public, max-age=60').status(503)
        .send({ error: 'This feed has no API key yet.', reason: 'not-configured' });
      return;
    }
    const bytes = await latestVehicles(id, feed);
    if (!bytes) {
      res.set('Cache-Control', 'public, max-age=10').status(502)
        .send({ error: 'The agency is not sending positions.', reason: 'upstream' });
      return;
    }
    // The browser's clock can be minutes off; it reads the time from here.
    res.set('X-Served-At', String(Date.now()));
    res.set('Cache-Control', `public, max-age=0, s-maxage=${Math.min(10, Math.floor(feed.refreshS / 2))}`);
    res.type('application/x-protobuf').send(bytes);
  });

const routesCache = new Map();

const transitRoutes = functions
  .runWith({ maxInstances: 3, timeoutSeconds: 120, memory: '1GB' })
  .https.onRequest(async (req, res) => {
    const { id, feed } = open(req, res);
    if (!feed) return;
    try {
      let entry = routesCache.get(id);
      if (!entry || Date.now() - entry.at > ROUTES_AGE_MS) {
        entry = { at: Date.now(), routes: download(feed.gtfs).then(buildTransitRoutes) };
        routesCache.set(id, entry);
      }
      const routes = await entry.routes;
      res.set('Cache-Control', 'public, max-age=3600, s-maxage=86400').send(routes);
    } catch (error) {
      routesCache.delete(id);
      console.error(`transit ${id}: routes failed:`, error.message);
      res.set('Cache-Control', 'public, max-age=30').status(502)
        .send({ error: 'The agency\'s routes could not be read.', reason: 'upstream' });
    }
  });

module.exports = { transitVehicles, transitRoutes };
