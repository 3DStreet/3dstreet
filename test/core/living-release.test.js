/* global describe, it, beforeEach, afterEach */
import assert from 'node:assert/strict';
import { once } from 'node:events';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync
} from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gzipSync, gunzipSync } from 'node:zlib';
import { livingCityFiles } from '../../scripts/geo/living-city-files.mjs';
import { PAL } from '../../src/living/native/ground.js';
import { prepareLivingRelease } from '../../scripts/geo/prepare-living-release.mjs';

// One synthetic triangle in the native section layout. The validator
// checks the actual compressed bytes, without downloading any city data.
function tile(prefix = '', lastIndex = 2) {
  const header = JSON.stringify({
    s: {
      [prefix + 'p']: [0, 12, 'i2', 4],
      [prefix + 'a']: [24, 12, 'u1', 4],
      [prefix + 'i']: [36, 3, 'u2', 1]
    }
  });
  const bytes = Buffer.alloc(8 + header.length + 42);
  bytes.write('LBT2');
  bytes.writeUInt32LE(header.length, 4);
  bytes.write(header, 8);
  bytes.set([0, 2, 2 * (lastIndex - 1)], 8 + header.length + 36);
  return bytes;
}

describe('Living Cities offline release', () => {
  let root, city, out, meta;
  const write = (key, value) =>
    writeFileSync(join(city, key + '.gz'), gzipSync(value));
  const prepare = () => {
    write('meta.json', JSON.stringify(meta));
    return prepareLivingRelease(city, out, 'boston');
  };

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'living-test-'));
    city = join(root, 'in');
    out = join(root, 'out');
    meta = {
      built: '2026-11-30',
      v: 'test',
      tile: 1000,
      mats: PAL.slice(0, 41).map(([name]) => name),
      styles:
        'wood brick brownstone stone concrete glass industrial civic structure modern'.split(
          ' '
        ),
      cell: 31.25,
      lat0: 42.3554,
      mLat: 111080,
      mLon: 82388,
      lon0: -71.0605,
      gx0: 0,
      gn0: 0,
      gw: 2,
      gh: 2,
      tiles: {
        f: [
          [0, 0],
          [1, 0]
        ],
        g: [
          [0, 0],
          [6, 2]
        ],
        l: [[0, 0]],
        b: [[0, 0]]
      }
    };
    for (const k of ['f', 'g', 'l', 'b']) {
      mkdirSync(join(city, k), { recursive: true });
      write(k + '/0_0.bin', tile(k === 'g' || k === 'f' ? 'b' : ''));
    }
    write('f/1_0.bin', tile('b'));
    write('g/6_2.bin', tile('b'));
    write('height.bin', Buffer.alloc(8));
    const shore = Buffer.alloc(25);
    shore.writeFloatLE(1, 16);
    shore.writeFloatLE(1, 20);
    write('shore.bin', shore);
    write('places.json', JSON.stringify({ places: [], poi: [], streets: [] }));
    write('shapes.json', '{}');
  });
  afterEach(() => rmSync(root, { recursive: true, force: true }));

  it('stages only editor assets and writes a reproducible inventory, with metadata last', () => {
    const release = prepare();
    assert.equal(release.built, meta.built);
    assert.equal(release.contentEncoding, 'gzip');
    assert.equal(release.objects.length, 10);
    assert.deepEqual(release.coverage.grid.rows[2], [[6, 7]]);
    assert.equal(release.objects.at(-1).key, 'meta.json');
    assert(!existsSync(join(out, 'city/shapes.json')));
    const staged = JSON.parse(
      gunzipSync(readFileSync(join(out, 'city/meta.json')))
    );
    assert.deepEqual(staged.tiles, meta.tiles);
    assert.deepEqual(
      readFileSync(join(out, 'city/meta.json')),
      readFileSync(join(city, 'meta.json.gz'))
    );
    assert.deepEqual(
      JSON.parse(readFileSync(join(out, 'inventory.json'))),
      release
    );
    assert.deepEqual(
      prepareLivingRelease(city, join(root, 'second'), 'boston'),
      release
    );
    assert.throws(prepare, /EEXIST/);
  });

  it('rejects missing children and corrupt geometry without a publishable inventory', () => {
    meta.tiles.g.push([1, 0]);
    assert.throws(prepare, /g\/1_0.bin/);
    assert(!existsSync(join(out, 'inventory.json')));
    out = join(root, 'bad');
    write('g/0_0.bin', tile('b', 3));
    assert.throws(prepare, /Bad triangle/);
    assert(!existsSync(join(out, 'inventory.json')));
  });

  it('serves only map files, and keeps serving after a missing tile', async () => {
    mkdirSync(join(root, 'boston'));
    out = join(root, 'boston/test');
    prepare();
    const server = createServer(livingCityFiles(root));
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const base = 'http://127.0.0.1:' + server.address().port;
    try {
      for (const key of [
        '/boston/test/g/-3_2.bin',
        '/boston/test/shapes.json',
        '/boston/test/inventory.json',
        '/prague/test/meta.json'
      ]) {
        const missing = await fetch(base + key);
        assert.equal(missing.status, 404);
        assert.equal(missing.headers.get('content-encoding'), null);
      }
      const json = await fetch(base + '/boston/test/meta.json');
      assert.equal(json.headers.get('content-type'), 'application/json');
      assert.deepEqual(await json.json(), meta);
      const ground = await fetch(base + '/boston/test/g/6_2.bin?v=1');
      assert.equal(ground.headers.get('content-encoding'), 'gzip');
      assert.equal(
        ground.headers.get('content-type'),
        'application/octet-stream'
      );
      assert.deepEqual(Buffer.from(await ground.arrayBuffer()), tile('b'));
    } finally {
      server.close();
    }
  });

  it('rejects a wrong city, an invalid date and formats it does not know', () => {
    meta.city = 'elsewhere';
    assert.throws(prepare, /boston/);
    meta.city = 'boston';
    meta.built = '2026-02-30';
    assert.throws(prepare, /build date/);
    meta.built = '2026-02-28';
    meta.mats.push('lava');
    assert.throws(prepare, /Unknown ground materials/);
    meta.mats.pop();
    meta.styles.push('ice');
    assert.throws(prepare, /Unknown building styles/);
    meta.styles.pop();
    // An edge tile without its coarse tile is left out, not refused.
    meta.tiles.g.push([-1, 0]);
    assert(!prepare().objects.some(({ key }) => key === 'g/-1_0.bin'));
  });

  it('refuses to copy a linked file into a release', () => {
    meta.tiles.g.push([1, 0]);
    symlinkSync(join(city, 'g/0_0.bin.gz'), join(city, 'g/1_0.bin.gz'));
    assert.throws(prepare, /Unexpected link/);
    assert(!existsSync(join(out, 'inventory.json')));
  });
});
