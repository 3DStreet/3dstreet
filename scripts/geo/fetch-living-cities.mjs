/**
 * Download the Living Cities of the catalog (src/living/cities.js), check each
 * archive against its pinned SHA-256, and package it for the editor:
 *
 *   node scripts/geo/fetch-living-cities.mjs DIRECTORY [SLUG...] [--update]
 *
 * Without slugs, every city. Each ends up in DIRECTORY/<slug>/<version>/, and a
 * version that is already there is kept. `--update` first asks each city's
 * repository which archive is current, and records new ones in
 * src/living/city-releases.js once they pass. Any problem with a city is
 * reported, the others still run, and the exit code is 1.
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
import { fileURLToPath } from 'node:url';
import { LIVING_CITIES } from '../../src/living/cities.js';
import { CITY_RELEASES } from '../../src/living/city-releases.js';
import { prepareLivingRelease } from './prepare-living-release.mjs';

const RELEASES = new URL('../../src/living/city-releases.js', import.meta.url);

// curl follows release redirects and uses the machine's proxy settings.
function curl(url, ...args) {
  return execFileSync(
    'curl',
    ['-sSfL', '--proto', '=https', '--retry', '3', ...args, url],
    { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }
  );
}

/**
 * The archive a city's repository says is current, from its tiles.env. That file
 * is someone else's: an address outside their own repository is refused.
 */
export function parseTilesEnv(text, repo) {
  const value = (key) =>
    new RegExp(`^${key}=["']?([^"'\\s]+)["']?\\s*$`, 'm').exec(text)?.[1];
  const file = value('CITY_FILE');
  const sha256 = value('CITY_SHA256');
  const base = value('CITY_URL');
  assert(/^[\w-][\w.-]*\.tar(\.gz)?$/.test(file), 'Unexpected CITY_FILE');
  assert(/^[0-9a-f]{64}$/.test(sha256), 'Unexpected CITY_SHA256');
  const path = new URL(repo).pathname;
  // The first bake, Boston's, may leave the address out.
  const url = new URL(
    `${base ?? `https://github.com${path}/releases/download/city`}/${file}`
  );
  assert(
    url.href.startsWith(`https://github.com${path}/releases/download/`) ||
      url.href.startsWith(`https://raw.githubusercontent.com${path}/`),
    'The archive is not in the repository of the city'
  );
  return { archive: url.href, sha256 };
}

function currentArchive({ repo, slug }) {
  const { pathname } = new URL(repo);
  const url = `https://raw.githubusercontent.com${pathname}/HEAD/cities/${slug}/tiles.env`;
  return parseTilesEnv(curl(url, '-m', '60'), repo);
}

/** Download, check and package one city. Returns its inventory. */
function fetchCity(root, city) {
  const work = mkdtempSync(join(root, '.fetch-'));
  try {
    const archive = join(work, 'city.tar');
    curl(city.archive, '-m', '900', '-o', archive);
    const sum = createHash('sha256')
      .update(readFileSync(archive))
      .digest('hex');
    assert.equal(sum, city.sha256, 'The archive does not have its SHA-256');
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
    assert(
      !city.version || inventory.upstream === city.version,
      `The archive holds version ${inventory.upstream}, not ${city.version}`
    );
    const target = join(root, city.slug, inventory.upstream);
    mkdirSync(join(root, city.slug), { recursive: true });
    rmSync(target, { recursive: true, force: true });
    renameSync(release, target);
    return inventory;
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

/** The package of a city's pinned version: the one in `root`, or a new one. */
export function packageCity(root, city) {
  assert(city.archive, 'Not released yet: run with --update');
  const file = join(root, city.slug, city.version, 'inventory.json');
  return existsSync(file)
    ? JSON.parse(readFileSync(file))
    : fetchCity(root, city);
}

function updateCity(root, city) {
  const current = currentArchive(city);
  if (current.sha256 === city.sha256) return null;
  const inventory = fetchCity(root, { slug: city.slug, ...current });
  // Published versions never change, so the same name cannot mean new files.
  assert(
    inventory.upstream !== city.version,
    'The archive changed but not its version'
  );
  return { inventory, ...current };
}

function writeReleases(releases) {
  const text = readFileSync(RELEASES, 'utf8');
  const lines = Object.entries(releases).map(
    ([slug, release]) => `  '${slug}': ${JSON.stringify(release)}`
  );
  writeFileSync(
    RELEASES,
    text.slice(0, text.indexOf('export const')) +
      `export const CITY_RELEASES = {\n${lines.join(',\n')}\n};\n`
  );
}

/** The cities named by slug, all of them when none is. */
export function selectCities(slugs) {
  for (const slug of slugs) {
    assert(
      LIVING_CITIES.some((city) => city.slug === slug),
      `No city "${slug}" in the catalog`
    );
  }
  return LIVING_CITIES.filter(
    (city) => !slugs.length || slugs.includes(city.slug)
  );
}

export const describe = (inventory) =>
  `${inventory.upstream}, built ${inventory.built}, ${inventory.objects.length} files, ${Math.round(inventory.bytes / 1e6)} MB`;

function main(args) {
  const update = args.includes('--update');
  const [directory, ...slugs] = args.filter((arg) => !arg.startsWith('--'));
  assert(
    directory,
    'Usage: node scripts/geo/fetch-living-cities.mjs DIRECTORY [SLUG...] [--update]'
  );
  const root = resolve(directory);
  mkdirSync(root, { recursive: true });
  const releases = { ...CITY_RELEASES };
  let changed = false;
  for (const city of selectCities(slugs)) {
    try {
      if (!update) {
        console.log(`${city.slug}: ${describe(packageCity(root, city))}`);
        continue;
      }
      const found = updateCity(root, city);
      if (!found) {
        console.log(`${city.slug}: no change, ${city.version}`);
        continue;
      }
      const { inventory, archive, sha256 } = found;
      releases[city.slug] = {
        version: inventory.upstream,
        built: inventory.built,
        archive,
        sha256,
        coverage: inventory.coverage
      };
      changed = true;
      console.log(
        `${city.slug}: NEW ${describe(inventory)} (was ${city.version ?? 'not released'})`
      );
    } catch (error) {
      console.log(`${city.slug}: FAILED, ${error.message}`);
      process.exitCode = 1;
    }
  }
  if (changed) writeReleases(releases);
}

if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  main(process.argv.slice(2));
}
