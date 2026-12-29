/* global describe, it */

import assert from 'assert';
import zlib from 'zlib';
import { createRequire } from 'module';
import { PbfWriter } from 'pbf';
import {
  buildPaths,
  createPath,
  createTracker,
  cutPath,
  decodePoints,
  decodeVehicles,
  LOST_AFTER_S,
  pointOnPath,
  projectToPath,
  vehicleGrowth
} from '../../src/tested/transit.js';

const require = createRequire(import.meta.url);
const {
  buildTransitRoutes,
  createVehicleCache,
  TRANSIT_FEEDS
} = require('../../public/functions/transit-feeds.js');
const { GEO_DATA_SOURCES, validateDataSource } =
  await import('../../src/tested/geo-data-sources.js');

// A GTFS Realtime feed with the fields agencies send.
function feed(time, vehicles) {
  const pbf = new PbfWriter();
  pbf.writeMessage(
    1,
    (_, p) => {
      p.writeStringField(1, '2.0');
      p.writeVarintField(3, time);
    },
    null
  );
  vehicles.forEach((v, i) =>
    pbf.writeMessage(
      2,
      (_, entity) => {
        entity.writeStringField(1, `e${i}`);
        if (v.deleted) entity.writeBooleanField(2, true);
        entity.writeMessage(
          4,
          (_, p) => {
            p.writeMessage(
              1,
              (_, trip) => {
                trip.writeStringField(1, 't');
                trip.writeStringField(5, v.route ?? 'R');
                trip.writeVarintField(6, v.direction ?? 0);
              },
              null
            );
            p.writeMessage(
              2,
              (_, position) => {
                position.writeFloatField(1, v.lat);
                position.writeFloatField(2, v.lon);
              },
              null
            );
            if (v.time) p.writeVarintField(5, v.time);
            p.writeMessage(8, (_, d) => d.writeStringField(1, v.id), null);
          },
          null
        );
      },
      null
    )
  );
  return pbf.finish();
}

// Files as a zip archive, one stored and the others deflated.
function zip(files) {
  const local = [];
  const central = [];
  let offset = 0;
  Object.entries(files).forEach(([name, content], i) => {
    const raw = Buffer.from(content);
    const data = i ? zlib.deflateRawSync(raw) : raw;
    const head = Buffer.alloc(30);
    head.writeUInt32LE(0x04034b50, 0);
    head.writeUInt16LE(name.length, 26);
    const entry = Buffer.alloc(46);
    entry.writeUInt32LE(0x02014b50, 0);
    entry.writeUInt16LE(i ? 8 : 0, 10);
    entry.writeUInt32LE(data.length, 20);
    entry.writeUInt16LE(name.length, 28);
    entry.writeUInt32LE(offset, 42);
    local.push(head, Buffer.from(name), data);
    central.push(entry, Buffer.from(name));
    offset += 30 + name.length + data.length;
  });
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(Object.keys(files).length, 10);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...local, ...central, end]);
}

// Lon/lat in 1e-5 degrees as metres: scene x is north, z is east.
const toScene = (lon, lat) => [lat * 1e5, 0, lon * 1e5];
const report = (id, time, x, z, more) => ({
  id,
  time,
  latitude: x / 1e5,
  longitude: z / 1e5,
  routeId: 'R',
  ...more
});
const near = (a, b, tolerance = 0.5) =>
  assert.ok(Math.abs(a - b) <= tolerance, `${a} is not ${b}`);
const ROUTES = { routes: [{ id: 'R', type: 3 }] };
const street = createPath([
  [0, 0],
  [1000, 0],
  [1000, 1000]
]);

describe('transit', () => {
  it('has a relay feed for every transit source', () => {
    const sources = GEO_DATA_SOURCES.filter((s) => s.kind === 'transit');
    assert.deepStrictEqual(
      sources.map((s) => s.id).sort(),
      Object.keys(TRANSIT_FEEDS).sort()
    );
    for (const source of sources) {
      assert.deepStrictEqual(validateDataSource(source), []);
      assert.strictEqual(source.baseUrl, `/transit/${source.id}/`);
      // Late enough to have a report on both sides.
      const { refreshS } = TRANSIT_FEEDS[source.id];
      assert.ok(source.delayS > refreshS + source.pollS);
    }
  });

  it('reads a feed, and two feeds sent as one', () => {
    const older = feed(100, [{ id: 'a', lat: 37.5, lon: -122.5 }]);
    const newer = feed(160, [
      { id: 'a', lat: 37.75, lon: -122.5, time: 150, direction: 1 },
      { id: 'no-fix', lat: 0, lon: 0 },
      { id: 'gone', lat: 37, lon: -122, deleted: true }
    ]);
    const reports = decodeVehicles(Buffer.concat([older, newer]));
    assert.deepStrictEqual(
      reports.map(({ id, time, latitude, direction, routeId }) => [
        id,
        time,
        latitude,
        direction,
        routeId
      ]),
      [
        ['a', 100, 37.5, 0, 'R'],
        ['a', 150, 37.75, 1, 'R']
      ]
    );
  });

  it('asks an agency once per interval, however many visitors ask', async () => {
    let clock = 1e6;
    const asked = [];
    let answer = async () => Buffer.from([asked.length]);
    const latest = createVehicleCache({
      now: () => clock,
      fetchFeed: (url) => {
        asked.push(url);
        return answer();
      }
    });
    process.env.TEST_TRANSIT_KEY = 'a&b';
    const agency = {
      vehicles: 'https://example.com/v?agency=X',
      keyParam: 'key',
      keyEnv: 'TEST_TRANSIT_KEY',
      refreshS: 60
    };
    const get = async () => {
      const bytes = await latest('x', agency);
      return bytes && [...bytes];
    };
    assert.deepStrictEqual(await Promise.all([get(), get()]), [[1], [1]]);
    clock += 59e3;
    assert.deepStrictEqual(await get(), [1]);
    assert.deepStrictEqual(asked, ['https://example.com/v?agency=X&key=a%26b']);
    clock += 1e3;
    assert.deepStrictEqual(await get(), [1, 2], 'the last two');

    // A failing agency is not asked more often, and old positions run out.
    const { error } = console;
    console.error = () => {};
    answer = async () => {
      throw new Error('down');
    };
    clock += 60e3;
    assert.deepStrictEqual(await get(), [1, 2]);
    assert.deepStrictEqual(await get(), [1, 2]);
    assert.strictEqual(asked.length, 3);
    clock += 400e3;
    assert.strictEqual(await get(), null);
    console.error = error;
    delete process.env.TEST_TRANSIT_KEY;
  });

  it('turns a GTFS archive into routes and shapes', () => {
    const trips = Array.from({ length: 30 }, (_, i) => `R,s,m${i},0,main,Pier`);
    const routes = buildTransitRoutes(
      zip({
        'routes.txt':
          'route_id,route_short_name,route_long_name,route_type,route_color\n' +
          'R,,"Harbor, ""Express""",3,AA00FF\nunused,U,,3,\n',
        'trips.txt':
          'route_id,service_id,trip_id,direction_id,shape_id,trip_headsign\n' +
          `${trips.join('\n')}\nR,s,x,0,depot,Yard\n`,
        'shapes.txt':
          'shape_id,shape_pt_lat,shape_pt_lon,shape_pt_sequence\n' +
          // Out of order, with a point on a straight line.
          'main,37.02,-122,3\nmain,37,-122,1\nmain,37.01,-122,2\n' +
          'depot,37,-122,1\ndepot,37,-122.1,2\n',
        'stops.txt': 'ignored'
      })
    );
    assert.deepStrictEqual(routes.routes, [
      { id: 'R', name: 'Harbor, "Express"', type: 3, color: '#aa00ff' }
    ]);
    assert.strictEqual(routes.shapes.length, 1, 'the depot run is left out');
    const [shape] = routes.shapes;
    assert.strictEqual(shape.headsign, 'Pier');
    assert.deepStrictEqual(
      [...decodePoints(shape.points)],
      [-122, 37, -122, 37.02]
    );
    assert.throws(() => buildTransitRoutes(zip({ a: 'b' })), /routes\.txt/);
  });

  it('moves a vehicle around a corner between two reports', () => {
    const tracker = createTracker(ROUTES, [street], toScene);
    // Off the line by a few metres, as GPS is.
    tracker.observe([report('a', 160, 1004, 100), report('a', 100, 900, 5)]);
    const [half] = tracker.at(130);
    near(half.x, 1000);
    near(half.z, 0);
    const [later] = tracker.at(145);
    near(later.x, 1000);
    near(later.z, 50);
    near(later.yaw, 0, 0.01);
    // Before the first report and after the last it stands still.
    near(tracker.at(50)[0].x, 900);
    near(tracker.at(400)[0].z, 100);
  });

  it('never invents movement', () => {
    const tracker = createTracker(ROUTES, [street], toScene);
    // GPS noise backwards, then a jump no bus can make.
    tracker.observe([
      report('noise', 100, 500, 0),
      report('noise', 160, 480, 0),
      report('jump', 100, 0, 0),
      report('jump', 110, 1000, 900)
    ]);
    const at = (time) => new Map(tracker.at(time).map((v) => [v.id, v]));
    near(at(160).get('noise').x, 500);
    near(at(109).get('jump').z, 0);
    near(at(110).get('jump').z, 900);
  });

  it('forgets vehicles that stop reporting, and repeated reports', () => {
    const tracker = createTracker(ROUTES, [street], toScene);
    const same = report('a', 100, 500, 0);
    tracker.observe([same]);
    tracker.observe([same]);
    assert.strictEqual(tracker.at(100 + LOST_AFTER_S).length, 1);
    assert.strictEqual(tracker.at(101 + LOST_AFTER_S).length, 0);
  });

  it('shows vehicles off their route or on none', () => {
    const tracker = createTracker(ROUTES, [street], toScene);
    tracker.observe([
      report('detour', 100, 500, 300),
      report('detour', 200, 600, 300),
      report('extra', 100, 10, 0, { routeId: 'other', bearing: 90 })
    ]);
    const [detour, extra] = tracker.at(150);
    near(detour.x, 550);
    near(detour.z, 300);
    assert.strictEqual(detour.path, null);
    assert.strictEqual(extra.route, undefined);
    near(extra.yaw, 0);
  });

  it('tells apart the two passes of an out and back route', () => {
    const outAndBack = createPath([
      [0, 0],
      [1000, 0],
      [0, 0]
    ]);
    const s = (...args) => projectToPath(outAndBack, 300, 3, ...args).s;
    near(s(0, null), 300);
    near(s(180, null), 1700);
    near(s(undefined, 900), 1700);
  });

  it('cuts paths to the radius, in short pieces', () => {
    const pts = Array.from({ length: 31 }, (_, i) => [(i - 10) * 100, 0]);
    const path = createPath(pts);
    const pieces = cutPath(path, 1000, 800);
    assert.strictEqual(pieces[0].from, 0);
    assert.strictEqual(pieces[pieces.length - 1].to, 2000);
    for (const [i, { from, to }] of pieces.entries()) {
      assert.ok(to - from <= 800);
      if (i) assert.strictEqual(from, pieces[i - 1].to);
    }
    near(pointOnPath(path, 99999).x, 2000);
  });

  it('places shapes in the scene', () => {
    const shapes = [{ route: 0, direction: 1, points: [0, 0, 0, 0, 100, 50] }];
    const [path] = buildPaths({ shapes }, toScene);
    assert.strictEqual(path.pts.length, 2, 'repeated points are dropped');
    near(path.pts[1][0], 100);
    near(path.pts[1][1], 50);
  });

  it('enlarges only vehicles too far away to see', () => {
    assert.strictEqual(vehicleGrowth(100, 11), 1);
    assert.ok(vehicleGrowth(3000, 11) > 3);
    assert.ok(vehicleGrowth(1e6, 11) < 20);
  });
});
