// The local editor serves packaged cities at the addresses, and with the
// encoded bytes, that a published copy has: /<city>/<version>/<file>.
// Only map assets have a route. Never serve anything else from the directory.
import { createReadStream } from 'node:fs';
import { join } from 'node:path';

const asset =
  /^\/([a-z0-9-]+)\/([a-zA-Z0-9]+)\/((?:meta|places)\.json|(?:height|shore|[bglfmt]\/-?\d+_-?\d+)\.bin)$/;

export function livingCityFiles(directory) {
  return (req, res) => {
    const match = asset.exec(req.url.split('?')[0]);
    if (!match) {
      res.statusCode = 404;
      res.end();
      return;
    }
    const [, city, version, key] = match;
    const stream = createReadStream(
      join(directory, city, version, 'city', key)
    );
    // Rspack passes a Node ServerResponse. An unavailable child needs
    // a real HTTP error so the renderer can keep its parent visible.
    stream.on('error', (error) => {
      if (res.headersSent) return res.destroy();
      res.statusCode = error.code === 'ENOENT' ? 404 : 500;
      res.end();
    });
    res.on('close', () => stream.destroy());
    stream.on('open', () => {
      res.setHeader(
        'Content-Type',
        key.endsWith('.json') ? 'application/json' : 'application/octet-stream'
      );
      res.setHeader('Content-Encoding', 'gzip');
      stream.pipe(res);
    });
  };
}
