/**
 * Download the Living Cities of the catalog (src/living/cities.js), check each
 * archive against its pinned SHA-256, and package it for the editor:
 *
 *   node scripts/geo/fetch-living-cities.mjs DIRECTORY [SLUG...] [--write-catalog]
 *
 * Without slugs, every city. Each ends up in DIRECTORY/<slug>/<version>/, and a
 * version that is already there is kept. `--write-catalog` records the version,
 * build date and coverage in src/living/city-releases.js. Any problem with a
 * city is reported, the others still run, and the exit code is 1.
 * See docs/living-city-releases.md.
 */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync
} from 'node:fs';
import { join, resolve } from 'node:path';
import { LIVING_CITIES } from '../../src/living/cities.js';
import { CITY_RELEASES } from '../../src/living/city-releases.js';
import { prepareLivingRelease } from './prepare-living-release.mjs';

const RELEASES = new URL('../../src/living/city-releases.js', import.meta.url);

function packaged(root, { slug, version }) {
  const file = version && join(root, slug, version, 'inventory.json');
  return file && existsSync(file) ? JSON.parse(readFileSync(file)) : null;
}

function fetchCity(root, city) {
  const work = mkdtempSync(join(root, '.fetch-'));
  try {
    // curl follows the release redirects and the machine's proxy settings.
    const archive = join(work, 'city.tar');
    execFileSync('curl', ['-sSfL', '-m', '900', '-o', archive, city.archive]);
    const sum = createHash('sha256')
      .update(readFileSync(archive))
      .digest('hex');
    assert.equal(sum, city.sha256, 'The archive is not the reviewed one');
    const unpacked = join(work, 'unpacked');
    mkdirSync(unpacked);
    // Archives made on a Mac add a warning for every file to stderr.
    execFileSync('tar', ['-xf', archive, '-C', unpacked, '--no-same-owner'], {
      stdio: 'ignore'
    });
    // The files are at the top, or in a directory of any name.
    const source = [
      unpacked,
      ...readdirSync(unpacked).map((name) => join(unpacked, name))
    ].find((dir) => existsSync(join(dir, 'meta.json.gz')));
    assert(source, 'No city in the archive');
    const release = join(work, 'release');
    const inventory = prepareLivingRelease(source, release, city.slug);
    const target = join(root, city.slug, inventory.upstream);
    mkdirSync(join(root, city.slug), { recursive: true });
    // Already there when the catalog does not name this version yet.
    if (!existsSync(target)) renameSync(release, target);
    return inventory;
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

function writeCatalog(releases) {
  const all = { ...CITY_RELEASES };
  for (const [slug, { upstream: version, built, coverage }] of releases) {
    all[slug] = { version, built, coverage };
  }
  const text = readFileSync(RELEASES, 'utf8');
  const lines = Object.entries(all).map(
    ([slug, release]) => `  '${slug}': ${JSON.stringify(release)}`
  );
  writeFileSync(
    RELEASES,
    text.slice(0, text.indexOf('export const')) +
      `export const CITY_RELEASES = {\n${lines.join(',\n')}\n};\n`
  );
}

const args = process.argv.slice(2);
const write = args.includes('--write-catalog');
const [directory, ...slugs] = args.filter((arg) => !arg.startsWith('--'));
if (!directory) {
  throw new Error(
    'Usage: node scripts/geo/fetch-living-cities.mjs DIRECTORY [SLUG...] [--write-catalog]'
  );
}
for (const slug of slugs) {
  assert(
    LIVING_CITIES.some((city) => city.slug === slug),
    `No city "${slug}" in the catalog`
  );
}
const root = resolve(directory);
mkdirSync(root, { recursive: true });
const releases = new Map();
for (const city of LIVING_CITIES) {
  if (slugs.length && !slugs.includes(city.slug)) continue;
  try {
    const release = packaged(root, city) ?? fetchCity(root, city);
    releases.set(city.slug, release);
    console.log(
      `${city.slug}: ${release.upstream}, built ${release.built}, ${release.objects.length} files, ${Math.round(release.bytes / 1e6)} MB`
    );
  } catch (error) {
    console.error(`${city.slug}: FAILED, ${error.message}`);
    process.exitCode = 1;
  }
}
if (write) writeCatalog(releases);
