/**
 * Upload the pinned version of each Living City to its bucket:
 *
 *   node scripts/geo/publish-living-cities.mjs DIRECTORY BUCKET [SLUG...] [--dry-run]
 *
 * A version that is already published is skipped; one that is not is taken from
 * DIRECTORY, or downloaded and packaged there first. Published files are never
 * changed or removed: every version has a folder of its own. Needs gcloud,
 * signed in with an account that can create objects in the bucket. Usually run
 * by .github/workflows/living-cities.yml. See docs/living-city-releases.md.
 */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, packageCity, selectCities } from './fetch-living-cities.mjs';

// An address always means the same bytes, so browsers can keep them. They are
// stored gzipped; no-transform keeps Google from unpacking them on the way.
const CACHE = 'public, max-age=31536000, immutable, no-transform';
const ORIGIN = 'https://3dstreet.app';

const hash = (algorithm, bytes, encoding) =>
  createHash(algorithm).update(bytes).digest(encoding);

function gcloud(...args) {
  return execFileSync('gcloud', ['storage', ...args, '--quiet'], {
    encoding: 'utf8',
    maxBuffer: 256 * 1024 * 1024,
    // Progress and errors go to the log.
    stdio: ['ignore', 'pipe', 'inherit']
  });
}

/** Check the packaged files against the inventory. Returns key → stored MD5. */
export function verifyPackage(directory, { objects }) {
  return new Map(
    objects.map(({ key, bytes, sha256 }) => {
      const data = readFileSync(join(directory, 'city', key));
      assert(
        data.length === bytes && hash('sha256', data, 'hex') === sha256,
        `${key} is not the packaged file`
      );
      return [key, hash('md5', data, 'base64')];
    })
  );
}

/** Compare what the bucket lists for a version with what it must hold. */
export function verifyListing(listing, prefix, expected) {
  const stored = new Map(listing.map((o) => [o.name, o]));
  for (const [key, md5] of expected) {
    const object = stored.get(prefix + key);
    assert(object, `${key} did not arrive`);
    assert.equal(object.md5_hash, md5, `${key} arrived with other content`);
    assert.equal(object.content_encoding, 'gzip', `${key} is not marked gzip`);
    stored.delete(prefix + key);
  }
  assert.equal(stored.size, 0, `Unexpected files: ${[...stored.keys()]}`);
}

/** Read two files the way the editor does, from another origin. */
async function verifyPublic(address) {
  for (const key of ['meta.json', 'f/0_0.bin']) {
    const response = await fetch(address + key, {
      headers: { Origin: ORIGIN }
    });
    assert(response.ok, `${address + key} answers ${response.status}`);
    assert(
      ['*', ORIGIN].includes(
        response.headers.get('access-control-allow-origin')
      ),
      `The bucket does not allow ${ORIGIN} to read it (CORS)`
    );
    const data = Buffer.from(await response.arrayBuffer());
    if (key === 'meta.json') JSON.parse(data);
    else assert.equal(data.toString('latin1', 0, 4), 'LBT2', 'Not a tile');
  }
}

function upload(directory, bucket, prefix, inventory) {
  const expected = verifyPackage(directory, inventory);
  const source = join(directory, 'city');
  const target = `gs://${bucket}/${prefix}`;
  const flags = [
    '--content-encoding=gzip',
    `--cache-control=${CACHE}`,
    // Not a line per file. Errors are still printed.
    '--no-user-output-enabled'
  ];
  // rsync sends what is missing, so a publish that stopped can be run again.
  gcloud(
    'rsync',
    source,
    target,
    '--recursive',
    '--checksums-only',
    '--exclude=.*\\.json$',
    '--content-type=application/octet-stream',
    ...flags
  );
  const json = (key) =>
    gcloud(
      'cp',
      join(source, key),
      target + key,
      '--no-clobber',
      '--content-type=application/json',
      ...flags
    );
  json('places.json');
  const meta = expected.get('meta.json');
  expected.delete('meta.json');
  const list = () =>
    JSON.parse(
      gcloud(
        'objects',
        'list',
        `${target}**`,
        '--format=json(name,md5_hash,content_encoding)'
      )
    );
  verifyListing(list(), prefix, expected);
  // The editor starts from meta.json, so a version exists once it is there.
  json('meta.json');
  expected.set('meta.json', meta);
  verifyListing(list(), prefix, expected);
}

async function main(args) {
  const dry = args.includes('--dry-run');
  const [directory, bucket, ...slugs] = args.filter(
    (arg) => !arg.startsWith('--')
  );
  assert(
    directory && /^[a-z0-9][a-z0-9._-]+$/.test(bucket),
    'Usage: node scripts/geo/publish-living-cities.mjs DIRECTORY BUCKET [SLUG...] [--dry-run]'
  );
  const root = resolve(directory);
  mkdirSync(root, { recursive: true });
  // gcloud's own setting, for a storage emulator.
  const host =
    process.env.CLOUDSDK_API_ENDPOINT_OVERRIDES_STORAGE?.replace(
      /\/storage\/v1\/?$/,
      ''
    ).replace(/\/$/, '') ?? 'https://storage.googleapis.com';
  for (const city of selectCities(slugs)) {
    try {
      assert(city.version, 'Not released yet');
      const prefix = `${city.slug}/${city.version}/`;
      const address = `${host}/${bucket}/${prefix}`;
      const { status } = await fetch(address + 'meta.json', { method: 'HEAD' });
      if (status === 200) {
        console.log(`${city.slug}: already published, ${city.version}`);
        continue;
      }
      // A bucket that is not there, or not public, is no reason to upload.
      assert.equal(status, 404, `${address} answers ${status}`);
      if (dry) {
        console.log(`${city.slug}: would publish ${city.version}`);
        continue;
      }
      const inventory = packageCity(root, city);
      upload(join(root, city.slug, city.version), bucket, prefix, inventory);
      await verifyPublic(address);
      console.log(`${city.slug}: PUBLISHED ${describe(inventory)}`);
    } catch (error) {
      console.log(`${city.slug}: FAILED, ${error.message}`);
      process.exitCode = 1;
    }
  }
}

if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  await main(process.argv.slice(2));
}
