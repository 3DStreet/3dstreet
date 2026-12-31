// The local editor serves the same paths and encoded bytes as the CDN.
// Limit this route to the map assets. In particular, never serve property
// records or other data bundled alongside the upstream release.
import { createReadStream, existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { cityCoverage } from '../../src/living/coverage.js';

const asset =
  /^\/(?:(?:meta|places)\.json|(?:height|shore|[bglfmt]\/-?\d+_-?\d+)\.bin)$/;

export function openLivingCity(directory) {
  // Staged releases omit the upstream .gz extension.
  const suffix = existsSync(join(directory, 'meta.json.gz')) ? '.gz' : '';
  const file = (key) => join(directory, key + suffix);
  const meta = JSON.parse(gunzipSync(readFileSync(file('meta.json'))));
  return {
    coverage: cityCoverage(meta),
    middleware(req, res) {
      const path = req.url.split('?')[0];
      if (!asset.test(path)) {
        res.statusCode = 404;
        res.end();
        return;
      }
      const stream = createReadStream(file(path.slice(1)));
      // Rspack passes a Node ServerResponse. An unavailable child needs
      // a real HTTP error so the renderer can keep its parent visible.
      stream.on('error', (error) => {
        if (res.headersSent) return res.destroy();
        res.removeHeader('Content-Encoding');
        res.statusCode = error.code === 'ENOENT' ? 404 : 500;
        res.end();
      });
      res.on('close', () => stream.destroy());
      stream.on('open', () => {
        res.setHeader(
          'Content-Type',
          path.endsWith('.json')
            ? 'application/json'
            : 'application/octet-stream'
        );
        res.setHeader('Content-Encoding', 'gzip');
        stream.pipe(res);
      });
    }
  };
}
