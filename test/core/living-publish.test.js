/* global describe, it, beforeEach, afterEach */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { LIVING_CITIES } from '../../src/living/cities.js';
import {
  parseTilesEnv,
  selectCities
} from '../../scripts/geo/fetch-living-cities.mjs';
import {
  verifyListing,
  verifyPackage
} from '../../scripts/geo/publish-living-cities.mjs';

describe('Living Cities updates', () => {
  const repo = 'https://github.com/maker/living-place';
  const sum = 'a'.repeat(64);
  const env = (url, file = 'living-place-city-1f.tar', sha = sum) =>
    `CITY_FILE=${file}\nCITY_SHA256=${sha}\n${url ? `CITY_URL=${url}\n` : ''}OTHER=all\n`;

  it('reads which archive a city repository says is current', () => {
    const release = `${repo}/releases/download/city-1f`;
    assert.deepEqual(parseTilesEnv(env(release), repo), {
      archive: `${release}/living-place-city-1f.tar`,
      sha256: sum
    });
    const branch = 'https://raw.githubusercontent.com/maker/living-place/tiles';
    assert.equal(
      parseTilesEnv(env(branch, 'city.tar.gz'), repo).archive,
      `${branch}/city.tar.gz`
    );
    assert.equal(
      parseTilesEnv(env(''), repo).archive,
      `${repo}/releases/download/city/living-place-city-1f.tar`
    );
  });

  it('refuses an archive from anywhere else, and a file it cannot read', () => {
    for (const url of [
      'https://example.com/releases/download/city',
      'http://github.com/maker/living-place/releases/download/city',
      'https://github.com/other/living-place/releases/download/city',
      'https://raw.githubusercontent.com/maker/living-place/../../other/x',
      'https://github.com/maker/living-place/releases/download/../../../../x'
    ]) {
      assert.throws(() => parseTilesEnv(env(url), repo), /not in the repo/);
    }
    for (const text of [
      '',
      env('', '../city.tar'),
      env('', '-o.tar;rm'),
      env('', 'city.tar', 'abc')
    ]) {
      assert.throws(() => parseTilesEnv(text, repo), /Unexpected CITY_/);
    }
  });

  it('pins every city to an archive of its own repository', () => {
    for (const { archive, sha256, repo: own } of LIVING_CITIES) {
      const cut = archive.lastIndexOf('/');
      const text = env(archive.slice(0, cut), archive.slice(cut + 1), sha256);
      assert.deepEqual(parseTilesEnv(text, own), { archive, sha256 });
    }
    assert.equal(selectCities([]).length, LIVING_CITIES.length);
    assert.deepEqual(
      selectCities(['dc']).map((city) => city.slug),
      ['dc']
    );
    assert.throws(() => selectCities(['atlantis']), /No city/);
  });
});

describe('Living Cities publishing', () => {
  const bytes = Buffer.from('tile');
  const md5 = createHash('md5').update(bytes).digest('base64');
  const inventory = {
    objects: [
      {
        key: 'g/0_0.bin',
        bytes: bytes.length,
        sha256: createHash('sha256').update(bytes).digest('hex')
      }
    ]
  };
  const stored = {
    name: 'dc/1f/g/0_0.bin',
    md5_hash: md5,
    content_encoding: 'gzip'
  };
  let root;
  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'living-publish-'));
    mkdirSync(join(root, 'city/g'), { recursive: true });
    writeFileSync(join(root, 'city/g/0_0.bin'), bytes);
  });
  afterEach(() => rmSync(root, { recursive: true }));

  it('uploads only the files that were packaged', () => {
    assert.deepEqual([...verifyPackage(root, inventory)], [['g/0_0.bin', md5]]);
    writeFileSync(join(root, 'city/g/0_0.bin'), 'tilt');
    assert.throws(() => verifyPackage(root, inventory), /not the packaged/);
  });

  it('notices files that are missing, different, unmarked or extra', () => {
    const expected = new Map([['g/0_0.bin', md5]]);
    const check = (listing) => verifyListing(listing, 'dc/1f/', expected);
    check([stored]);
    assert.throws(() => check([]), /did not arrive/);
    assert.throws(() => check([{ ...stored, md5_hash: 'x' }]), /other content/);
    assert.throws(
      () => check([{ ...stored, content_encoding: undefined }]),
      /gzip/
    );
    assert.throws(
      () => check([stored, { ...stored, name: 'dc/1f/g/1_0.bin' }]),
      /Unexpected files/
    );
  });
});
