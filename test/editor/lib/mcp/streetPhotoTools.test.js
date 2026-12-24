import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { buildPoseCamera, sceneCompass } from '@/editor/lib/geo/cameraPose.js';
import {
  callToolAsMCPContent,
  getWebMCPAnnotations
} from '@/editor/lib/mcp/dispatch.js';
import { getDataSource } from '../../../../src/tested/geo-data-sources.js';

// #2103: the agent's side of the street photos layer, against a stand-in for
// the provider's API.

const ORIGIN = { latitude: 37.795, longitude: -122.394 };

const image = (id, over = {}) => ({
  id,
  sequence: 'drive',
  computed_geometry: { coordinates: [ORIGIN.longitude, ORIGIN.latitude] },
  // Looks along compass 329.1°, slightly rolled.
  computed_rotation: [1.4167041140168, 0.51806316522515, -0.30337567855645],
  computed_compass_angle: 329.10393622929,
  computed_altitude: 3,
  camera_parameters: [0.84255220012994, 0.069108724330802, -0.0719539858],
  width: 4032,
  height: 3024,
  captured_at: Date.parse('2023-05-01'),
  quality_score: 0.5,
  ...over
});

let images;
let requests;
let serial = 0;

beforeEach(() => {
  // A place of its own per test: searches are cached.
  serial += 1;
  const latitude = ORIGIN.latitude + serial;
  images = [];
  requests = [];
  vi.stubEnv('MAPILLARY_ACCESS_TOKEN', 'test-token');
  document.body.innerHTML = '<div id="reference-layers"></div>';
  document.querySelector('#reference-layers').components = {
    'street-geo': {
      data: {
        ...ORIGIN,
        latitude,
        ellipsoidalHeight: -29,
        geoidHeight: -32,
        orthometricHeight: 3
      }
    }
  };
  vi.stubGlobal('fetch', async (input) => {
    const url = new URL(input);
    requests.push(url);
    if (url.host === 'pictures.test') {
      const blob = new Blob(['jpeg'], { type: 'image/jpeg' });
      return { ok: true, blob: async () => blob };
    }
    const id = url.pathname.slice(1);
    if (id === 'images') return Response.json({ data: images });
    const found = images.find((i) => i.id === id);
    return Response.json({
      ...found,
      thumb_1024_url: 'https://pictures.test/large',
      thumb_2048_url: 'https://pictures.test/full',
      creator: { username: 'someone' }
    });
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  document.body.innerHTML = '';
});

const at = (id, northM, over) =>
  image(id, {
    computed_geometry: {
      coordinates: [
        ORIGIN.longitude,
        ORIGIN.latitude + serial + northM / 111320
      ]
    },
    ...over
  });

const list = async (args = {}) =>
  JSON.parse((await callToolAsMCPContent('listStreetPhotos', args))[0].text);

describe('street photo tools', () => {
  it('only read', () => {
    for (const name of ['listStreetPhotos', 'getStreetPhoto']) {
      expect(getWebMCPAnnotations(name).readOnlyHint).toBe(true);
    }
  });

  it('lists photos nearest first, in scene metres', async () => {
    images = [at('far', 30), at('near', 10)];
    const { photos, found } = await list();
    expect(found).toBe(2);
    expect(photos.map((p) => p.id)).toEqual(['near', 'far']);
    expect(photos[0].position.x).toBeCloseTo(10, 0);
    expect(photos[0]).toMatchObject({
      source: 'mapillary',
      capturedOn: '2023-05-01',
      bearingDeg: 329.1
    });
  });

  it('filters by date and direction before thinning', async () => {
    const old = { captured_at: Date.parse('2015-01-01'), quality_score: 1 };
    images = [at('old', 10, old), at('recent', 10.1)];
    const since = await list({ capturedSince: '2020-01-01', facingDeg: -20 });
    expect(since.photos.map((p) => p.id)).toEqual(['recent']);
    expect((await list({ facingDeg: 150 })).photos).toEqual([]);
  });

  it('searches around any point of the scene', async () => {
    images = [at('there', 1000)];
    const { photos } = await list({ center: { point: { x: 1000, z: 0 } } });
    expect(photos[0].distanceMeters).toBeLessThan(1);
    const [west, south, , north] = requests[0].searchParams
      .get('bbox')
      .split(',')
      .map(Number);
    expect(west).toBeLessThan(ORIGIN.longitude);
    const middle = (south + north) / 2;
    expect(middle).toBeCloseTo(ORIGIN.latitude + serial + 1000 / 111320, 5);
  });

  it('returns a picture and the camera to render the scene from', async () => {
    images = [at(`photo-${serial}`, 10)];
    const content = await callToolAsMCPContent('getStreetPhoto', {
      id: `photo-${serial}`
    });
    expect(content.map((c) => c.type)).toEqual(['text', 'image', 'text']);
    expect(content[1].mimeType).toBe('image/jpeg');
    const meta = JSON.parse(content[2].text);
    expect(meta.author).toBe('someone');
    expect(meta.license).toBe(getDataSource('mapillary').license);

    // The capture's camera is the photo's, but for its roll.
    const { pose, width, height } = meta.captureView;
    const { camera } = buildPoseCamera(
      pose,
      pose.target.point,
      sceneCompass(),
      {
        width,
        height
      }
    );
    expect(camera.position.x).toBeCloseTo(meta.position.x, 1);
    expect(camera.position.y).toBeCloseTo(meta.position.y, 1);
    const forward = camera.getWorldDirection(new THREE.Vector3());
    const bearing = (Math.atan2(forward.z, forward.x) * 180) / Math.PI + 360;
    expect(bearing).toBeCloseTo(meta.bearingDeg, 1);
    expect(width / height).toBeCloseTo(4 / 3, 1);
  });

  it('says where ids come from when a photo does not load', async () => {
    vi.stubGlobal('fetch', async () => {
      throw new TypeError('Failed to fetch');
    });
    await expect(
      callToolAsMCPContent('getStreetPhoto', { id: 'nope' })
    ).rejects.toThrow(/id from listStreetPhotos/);
  });

  it('says what is missing', async () => {
    document.querySelector('#reference-layers').components = {};
    await expect(list()).rejects.toThrow(/setLatLon/);
    vi.stubEnv('MAPILLARY_ACCESS_TOKEN', '');
    await expect(list()).rejects.toThrow(/No street photo source/);
  });
});
