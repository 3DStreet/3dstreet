/* global startupProof, AFRAME */
/* Offline production-shell control. No city readiness claim or product changes. */
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const os = require('node:os');
const { chromium } = require('playwright');
const root = process.cwd();
const fixtureDirectory =
  process.env.LIVING_FIXTURE_DIR || '.local-living/fixtures';
const cameraScale = Number(process.env.LIVING_CAMERA_SCALE || 1);
const postDrawObservationMs = Number(process.env.LIVING_POST_DRAW_MS || 0);
if (![0, 6000].includes(postDrawObservationMs)) {
  throw Error('LIVING_POST_DRAW_MS must be 0 (legacy) or 6000');
}
if (![1, 4].includes(cameraScale)) throw Error('Camera scale must be 1 or 4');
const closeStart = process.env.LIVING_CLOSE_START === '1';
const legacyOrbit = process.env.LIVING_LEGACY_ORBIT === '1';
const camera = {
  position: closeStart ? [-600, 800, 600] : [-6000, 8000, 6000].map((v) => v * cameraScale),
  target: [0, 0, 0],
  far: 50000 * cameraScale
};
const replacementMode = process.env.LIVING_REPLACEMENT === '1';
const skipFixtureRaycasts = process.env.LIVING_SKIP_FIXTURE_RAYCASTS === '1';
if (skipFixtureRaycasts && !replacementMode) {
  throw Error('Raycast diagnostic requires replacement mode');
}
const workerBounds = process.env.LIVING_WORKER_BOUNDS === '1';
if (workerBounds && !replacementMode) {
  throw Error('Worker bounds diagnostic requires replacement mode');
}
const workerBoxes = process.env.LIVING_WORKER_BOXES === '1';
if (workerBoxes && (!workerBounds || skipFixtureRaycasts)) {
  throw Error('Worker boxes require worker bounds and normal hit testing');
}
const closeView = process.env.LIVING_CLOSE_VIEW === '1';
if (closeView && (!replacementMode || legacyOrbit)) {
  throw Error('Close view requires fixed-camera replacement');
}
const cpuProfile = process.env.LIVING_CPU_PROFILE === '1';
const deadlineCaptures = process.env.LIVING_DEADLINE_CAPTURES === '1';
if (deadlineCaptures && !replacementMode) {
  throw Error('Deadline captures require replacement mode');
}
if (closeStart && (!deadlineCaptures || !replacementMode || legacyOrbit || closeView)) {
  throw Error('Close start requires deadline captures and fixed replacement without post-load close view');
}
const onsetCaptures = process.env.LIVING_ONSET_CAPTURES === '1';
if (onsetCaptures && !closeStart) {
  throw Error('Onset captures require fixed close start');
}
const captureTargets = onsetCaptures ? [1500, 3000, 4000, 4700, 5000] : [1500, 5000];
const hierarchy = replacementMode && cameraScale === 4;
const perParent = process.env.LIVING_PER_PARENT === '1';
const demandParent = process.env.LIVING_DEMAND_PARENT === '0' ? 0 : null;
const evictReenter = process.env.LIVING_EVICT_REENTER === '1';
if (
  evictReenter &&
  (demandParent !== 0 || process.env.LIVING_FAIL_CHILD === '1')
) {
  throw Error('Eviction control requires parent-0 demand without failure');
}
if (
  process.env.LIVING_DEMAND_PARENT !== undefined &&
  (demandParent !== 0 || !perParent)
) {
  throw Error('Demand control requires per-parent mode and pinned parent 0');
}
if (perParent && (!hierarchy || process.env.LIVING_HIDE_DURING_LOAD === '1')) {
  throw Error('Per-parent control requires visible 8 km replacement');
}
const parentChildren = perParent
  ? (() => {
      const tiles = JSON.parse(
        fs.readFileSync(fixtureDirectory + '/boston-replacement.json')
      ).tiles;
      return tiles
        .filter((t) => t.coarse)
        .map((p) => {
          const [x, z, xx, zz] = p.boundsEastSouthM;
          return tiles
            .filter(
              (t) =>
                !t.coarse &&
                t.boundsEastSouthM[0] >= x &&
                t.boundsEastSouthM[1] >= z &&
                t.boundsEastSouthM[2] <= xx &&
                t.boundsEastSouthM[3] <= zz
            )
            .map((t) => Number(t.name.split('-').at(-1)));
        });
    })()
  : null;
if (legacyOrbit && replacementMode) {
  throw Error(
    'Legacy orbit is only for reproducing the old whole-mesh control'
  );
}
const hideDuringLoad = process.env.LIVING_HIDE_DURING_LOAD === '1';
if (
  hideDuringLoad &&
  (!replacementMode || process.env.LIVING_FAIL_CHILD === '1')
) {
  throw Error('Hide control requires replacement mode without failure control');
}
const repeatCount = Number(process.env.LIVING_REPEAT || 1);
const gcDiagnostic = process.env.LIVING_GC_DIAGNOSTIC === '1';
if (gcDiagnostic && (repeatCount !== 3 || !replacementMode || hideDuringLoad)) {
  throw Error('GC diagnostic requires three normal replacement rounds');
}
if (
  !Number.isInteger(repeatCount) ||
  repeatCount < 1 ||
  repeatCount > 3 ||
  (repeatCount > 1 && (!replacementMode || hideDuringLoad))
) {
  throw Error('LIVING_REPEAT must be 1–3; repeats require normal replacement');
}
const serverTransfers = [];
const failChild = process.env.LIVING_FAIL_CHILD === '1';
if (failChild && !replacementMode) {
  throw Error('Failure control requires replacement mode');
}
const withGeometry = process.env.LIVING_STARTUP_GEOMETRY === '1';
const format = process.env.LIVING_FORMAT || 'glb';
if (!['glb', 'lbt2'].includes(format)) {
  throw Error('LIVING_FORMAT must be glb or lbt2');
}
const zlib = require('node:zlib');
const fixturePayload = withGeometry
  ? zlib.gzipSync(
      fs.readFileSync(`${fixtureDirectory}/boston-scene-surface.${format}`),
      { level: 6 }
    )
  : null;
const out = path.resolve(
  '.local-living/evidence',
  `production-startup-${Date.now()}`
);
fs.mkdirSync(out, { recursive: true });
const save = (name, value) =>
  fs.writeFileSync(path.join(out, name), JSON.stringify(value, null, 2));
const server = http.createServer((req, res) => {
  const pathname = new URL(req.url, 'http://localhost').pathname;
  if (
    replacementMode &&
    /^\/bench\/boston-replacement-(parent(?:-[0-3])?|[0-9]{1,2})\.(glb|lbt2)$/.test(
      pathname
    )
  ) {
    const body = zlib.gzipSync(
      fs.readFileSync(fixtureDirectory + '/' + path.basename(pathname)),
      { level: 6 }
    );
    const transfer = { path: pathname, start: Date.now(), bytes: body.length };
    serverTransfers.push(transfer);
    res.on('close', () => {
      transfer.closed = Date.now();
    });
    const send = () => {
      if (res.destroyed) {
        transfer.cancelledBeforeSend = Date.now();
        return;
      }
      transfer.dispatched = Date.now();
      if (failChild && pathname.includes('replacement-3.')) {
        res.writeHead(503, {
          'Cache-Control': 'no-store',
          'Content-Length': 0
        });
        res.end();
        return;
      }
      res.writeHead(200, {
        'Content-Type': 'application/octet-stream',
        'Content-Encoding': 'gzip',
        'Content-Length': body.length,
        'Cache-Control': 'no-store'
      });
      res.end(body);
    };
    if (pathname.includes('replacement-3.')) setTimeout(send, 2500);
    else send();
    return;
  }
  if (withGeometry && pathname === `/bench/surface.${format}`) {
    res.writeHead(200, {
      'Content-Type': 'application/octet-stream',
      'Content-Encoding': 'gzip',
      'Content-Length': fixturePayload.length,
      'Cache-Control': 'no-store'
    });
    res.end(fixturePayload);
    return;
  }
  if (withGeometry && pathname === '/bench/geometry-worker.js') {
    res.writeHead(200, {
      'Content-Type': 'application/javascript',
      'Cache-Control': 'no-store'
    });
    res.end(
      fs.readFileSync('scripts/living/range-metadata.js', 'utf8') + '\n' +
      fs.readFileSync(`scripts/living/${format}-payload.js`, 'utf8') +
        '\n' +
        fs.readFileSync('scripts/living/geometry-worker.js', 'utf8')
    );
    return;
  }
  const file =
    pathname === '/'
      ? 'index.html'
      : pathname === '/bench/aframe.js'
        ? 'node_modules/aframe/dist/aframe-master.min.js'
        : /^\/(dist|ui_assets|assets)\//.test(pathname)
          ? '.' + pathname
          : null;
  const full = file && path.resolve(root, file);
  if (
    !full ||
    !full.startsWith(root + path.sep) ||
    !fs.existsSync(full) ||
    !fs.statSync(full).isFile()
  ) {
    res.writeHead(404).end();
    return;
  }
  let body = fs.readFileSync(full);
  if (file === 'index.html') {
    body = Buffer.from(
      body
        .toString()
        .replace(
          'https://aframe.io/releases/1.8.0/aframe.min.js',
          '/bench/aframe.js'
        )
    );
  }
  const mime = {
    '.html': 'text/html',
    '.js': 'application/javascript',
    '.css': 'text/css',
    '.png': 'image/png',
    '.svg': 'image/svg+xml'
  };
  res.writeHead(200, {
    'Content-Type': mime[path.extname(full)] || 'application/octet-stream',
    'Content-Length': body.length,
    'Cache-Control': 'no-store'
  });
  res.end(body);
});
async function main() {
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const origin = `http://127.0.0.1:${server.address().port}`;
  const endpoint = process.env.LIVING_BROWSER_ENDPOINT_FILE;
  const browser = endpoint
    ? await chromium.connect(fs.readFileSync(endpoint, 'utf8'))
    : await chromium.launch({ headless: true, chromiumSandbox: true });
  save('host.json', {
    cpu: os.cpus()[0].model,
    memoryBytes: os.totalmem(),
    browser: browser.version(),
    hardwareTier: 'not classified',
    build: 'dist',
    replacementMode,
    deadlineCaptures,
    onsetCaptures,
    captureTargets,
    closeView,
    closeStart,
    cpuProfile,
    skipFixtureRaycasts,
    workerBounds,
    workerBoxes,
    perParent,
    demandParent,
    evictReenter,
    parentChildren,
    repeatCount,
    gcDiagnostic,
    failChild,
    hideDuringLoad,
    format: withGeometry ? format : null,
    payloadContentEncoding: withGeometry ? 'gzip' : null,
    fixture: withGeometry
      ? JSON.parse(
          fs.readFileSync(`${fixtureDirectory}/boston-scene-surface-mesh.json`)
        )
      : null,
    camera,
    cameraScale,
    postDrawObservationMs,
    fixtureDirectory,
    legacyOrbit,
    cameraPolicy: !legacyOrbit
      ? `ECEF north/up/east; fixed ${JSON.stringify(camera.position)}, target origin, all formats/profiles`
      : 'ECEF north/up/east; initial [-2100,1700,1500], target origin; quarter orbit navigation 6000–11000 ms',
    onboarding: 'fresh context; tutorialGroup=control; locale=en'
  });
  try {
    for (const profile of [
      { name: 'desktop', width: 1280, height: 800, dpr: 1 },
      { name: 'phone-sized', width: 390, height: 844, dpr: 2 }
    ]) {
      const context = await browser.newContext({
        viewport: { width: profile.width, height: profile.height },
        deviceScaleFactor: profile.dpr,
        serviceWorkers: 'block'
      });
      try {
        const blocked = {};
        const responses = [];
        let errors = 0;
        await context.route('**/*', (route) => {
          const url = new URL(route.request().url());
          if (url.origin === origin) return route.continue();
          blocked[url.hostname] = (blocked[url.hostname] || 0) + 1;
          return route.abort();
        });
        const page = await context.newPage();
        page.on('pageerror', () => {
          errors++;
        });
        page.on('response', (response) => {
          const url = new URL(response.url());
          if (url.origin === origin) {
            responses.push({ path: url.pathname, status: response.status() });
          }
        });
        await page.addInitScript(
          ({ camera, legacyOrbit, evictReenter }) => {
            localStorage.setItem('3dstreet.tutorialGroup', 'control');
            localStorage.setItem('locale', 'en');
            window.startupProof = { frames: [], tasks: [], samples: [] };
            if (evictReenter) {
              performance.setResourceTimingBufferSize(2000);
              startupProof.resourceTimingBufferFull = 0;
              performance.addEventListener('resourcetimingbufferfull', () => {
                startupProof.resourceTimingBufferFull++;
              });
            }
            new PerformanceObserver((list) =>
              startupProof.tasks.push(
                ...list
                  .getEntries()
                  .map((e) => ({ start: e.startTime, duration: e.duration }))
              )
            ).observe({ type: 'longtask', buffered: true });
            const frame = (t) => {
              startupProof.frames.push(t);
              const scene = document.querySelector('a-scene');
              if (startupProof.geometry && scene?.camera) {
                if (!legacyOrbit) {
                  scene.camera.position.fromArray(camera.position);
                  scene.camera.lookAt(...camera.target);
                } else {
                  const fraction = Math.max(0, Math.min(1, (t - 6000) / 5000));
                  const angle =
                    Math.atan2(1500, -2100) + (fraction * Math.PI) / 2;
                  const radius = Math.hypot(2100, 1500);
                  scene.camera.position.set(
                    radius * Math.cos(angle),
                    1700,
                    radius * Math.sin(angle)
                  );
                  scene.camera.lookAt(0, 0, 0);
                }
              }
              requestAnimationFrame(frame);
            };
            requestAnimationFrame(frame);
            setInterval(() => {
              const scene = document.querySelector('a-scene');
              startupProof.samples.push({
                time: performance.now(),
                cameraPosition: scene?.camera?.position.toArray() ?? null,
                cameraQuaternion: scene?.camera?.quaternion.toArray() ?? null,
                cameraProjection:
                  scene?.camera?.projectionMatrix.toArray() ?? null,
                scenePlaying: scene?.isPlaying || false,
                rendererFrame: scene?.renderer?.info.render.frame ?? null,
                triangles: scene?.renderer?.info.render.triangles ?? null,
                heap: performance.memory?.usedJSHeapSize ?? null
              });
            }, 100);
          },
          { camera, legacyOrbit, evictReenter }
        );
        const cdp = await context.newCDPSession(page);
        await cdp.send('Network.enable');
        await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
        await cdp.send('Network.emulateNetworkConditions', {
          offline: false,
          latency: 40,
          downloadThroughput: 20e6 / 8,
          uploadThroughput: 20e6 / 8
        });
        const traceEvents = [];
        cdp.on('Tracing.dataCollected', (e) => traceEvents.push(...e.value));
        await cdp.send('Tracing.start', {
          categories:
            'devtools.timeline,blink.user_timing,disabled-by-default-devtools.screenshot',
          transferMode: 'ReportEvents'
        });
        if (cpuProfile) {
          await cdp.send('Profiler.enable');
          await cdp.send('Profiler.setSamplingInterval', { interval: 1000 });
          await cdp.send('Profiler.start');
        }
        await page.goto(origin, {
          waitUntil: 'commit',
          timeout: 60000
        });
        const screenshots = (async () => {
          for (const targetMs of [1500, 5000, 15000]) {
            await page.waitForFunction(
              (target) => performance.now() >= target,
              targetMs
            );
            const before = await page.evaluate(() => performance.now());
            await page.screenshot({
              path: path.join(out, `${profile.name}-${targetMs}.png`)
            });
            const after = await page.evaluate(() => performance.now());
            save(`${profile.name}-screenshot-${targetMs}.json`, {
              targetMs,
              before,
              after,
              caveat:
                'Screenshot time is bounded by these observations, not asserted to equal target.'
            });
          }
        })();
        // Handle capture failures immediately while geometry setup runs.
        screenshots.catch(() => {});
        const layerScreenshots = deadlineCaptures ? (async () => {
          for (const targetMs of captureTargets) {
            await page.waitForFunction(
              (target) => startupProof.replacement &&
                performance.now() - startupProof.replacement.layerOn >= target,
              targetMs
            );
            const observe = () => ({
              time: performance.now(),
              layerOn: startupProof.replacement.layerOn
            });
            const before = await page.evaluate(observe);
            await page.screenshot({
              path: path.join(out, `${profile.name}-layer-${targetMs}.png`)
            });
            const after = await page.evaluate(observe);
            save(`${profile.name}-layer-${targetMs}-capture.json`, {
              targetMs, before, after,
              beforeLayerMs: before.time - before.layerOn,
              afterLayerMs: after.time - after.layerOn,
              caveat: 'Full viewport observation after deadline, not exact onset or automatic recognition. Screenshot overhead is included in this opt-in run.'
            });
          }
        })() : Promise.resolve();
        layerScreenshots.catch(() => {});
        const repetitions = [];
        const gcDiagnostics = [];
        const collectDiagnostic = async (iteration) => {
          if (!gcDiagnostic) return;
          gcDiagnostics.push(
            await require('./gc-diagnostic.cjs')({ page, cdp, iteration })
          );
        };
        if (withGeometry) {
          await page
            .getByRole('button', { name: 'New Blank Scene', exact: true })
            .click();
          await page.waitForFunction(
            () => !!document.querySelector('a-scene')?.camera
          );
          if (replacementMode) {
            const run = page.evaluate(require('./replacement-browser.cjs'), {
              payloadFormat: format,
              skipFixtureRaycasts,
              workerBounds,
              workerBoxes,
              closeView,
              hideDuringLoad,
              hierarchy,
              parentChildren,
              demandParent,
              evictReenter,
              camera
            });
            run.catch(() => {});
            await page.waitForFunction(
              () => startupProof.replacement?.parentDraw
            );
            {
              const before = await page.evaluate(() => performance.now());
              await page.screenshot({
                path: path.join(out, `${profile.name}-parent.png`)
              });
              const after = await page.evaluate(() => performance.now());
              save(`${profile.name}-parent-capture.json`, { before, after });
            }
            await page.waitForFunction(
              () =>
                startupProof.replacement?.tiles.length >= 5 &&
                !startupProof.replacement.swap
            );
            {
              const before = await page.evaluate(() => performance.now());
              await page.screenshot({
                path: path.join(out, `${profile.name}-delayed.png`)
              });
              const after = await page.evaluate(() => performance.now());
              save(`${profile.name}-delayed-capture.json`, { before, after });
            }
            if (perParent) {
              await page.waitForFunction(() => {
                const count = startupProof.replacement?.parentSwaps.length;
                return count > 0 && count < 4;
              });
              const before = await page.evaluate(() => performance.now());
              await page.screenshot({
                path: path.join(out, `${profile.name}-mixed.png`)
              });
              const after = await page.evaluate(() => performance.now());
              save(`${profile.name}-mixed-capture.json`, { before, after });
            }
            await page.waitForFunction(
              () =>
                startupProof.replacement?.swap ||
                startupProof.replacement?.failureObserved
            );
            {
              const before = await page.evaluate(() => performance.now());
              await page.screenshot({
                path: path.join(
                  out,
                  `${profile.name}-${hideDuringLoad ? 'hidden' : failChild ? 'failed' : 'children'}.png`
                )
              });
              const after = await page.evaluate(() => performance.now());
              save(
                `${profile.name}-${hideDuringLoad ? 'hidden' : failChild ? 'failed' : 'children'}-capture.json`,
                { before, after }
              );
            }
            if (closeView) {
              await page.waitForFunction(
                () => startupProof.replacement?.closeView?.started
              );
              await page.waitForTimeout(300);
              const before = await page.evaluate(() => performance.now());
              await page.screenshot({
                path: path.join(out, `${profile.name}-close.png`)
              });
              const after = await page.evaluate(() => performance.now());
              save(`${profile.name}-close-capture.json`, { before, after });
            }
            if (evictReenter) {
              for (const stage of ['evicted', 'reentered']) {
                await page.waitForFunction(
                  (key) => !!startupProof.replacement?.[key],
                  stage
                );
                const before = await page.evaluate(() => performance.now());
                await page.screenshot({
                  path: path.join(out, `${profile.name}-${stage}.png`)
                });
                const after = await page.evaluate(() => performance.now());
                save(`${profile.name}-${stage}-capture.json`, {
                  before,
                  after
                });
              }
            }
            await run;
            {
              const before = await page.evaluate(() => performance.now());
              await page.screenshot({
                path: path.join(out, `${profile.name}-unloaded.png`)
              });
              const after = await page.evaluate(() => performance.now());
              save(`${profile.name}-unloaded-capture.json`, { before, after });
            }
            if (repeatCount > 1) {
              repetitions.push(
                await page.evaluate(() => startupProof.replacement)
              );
              await collectDiagnostic(1);
              // Keep detailed previous proofs in Node, not in the measured page.
              for (let iteration = 2; iteration <= repeatCount; iteration++) {
                await page.evaluate(require('./replacement-browser.cjs'), {
                  payloadFormat: format,
                  skipFixtureRaycasts,
                  workerBounds,
                  workerBoxes,
                  hideDuringLoad: false,
                  hierarchy,
                  parentChildren,
                  demandParent,
                  evictReenter,
                  camera
                });
                repetitions.push(
                  await page.evaluate(() => startupProof.replacement)
                );
                await collectDiagnostic(iteration);
                const before = await page.evaluate(() => performance.now());
                await page.screenshot({
                  path: path.join(
                    out,
                    `${profile.name}-repeat-${iteration}-unloaded.png`
                  )
                });
                const after = await page.evaluate(() => performance.now());
                save(`${profile.name}-repeat-${iteration}-capture.json`, {
                  before,
                  after
                });
              }
            }
          } else {
            await page.evaluate(
              async ({ payloadFormat, camera, legacyOrbit }) => {
                const scene = document.querySelector('a-scene');
                const T = AFRAME.THREE;
                scene.camera.position.fromArray(
                  legacyOrbit ? [-2100, 1700, 1500] : camera.position
                );
                scene.camera.lookAt(...camera.target);
                scene.camera.far = legacyOrbit ? 12000 : camera.far;
                scene.camera.updateProjectionMatrix();
                startupProof.geometry = {
                  fetchStart: performance.now(),
                  renderedFrames: []
                };
                const buffer = await (
                  await fetch(`/bench/surface.${payloadFormat}`)
                ).arrayBuffer();
                startupProof.geometry.received = performance.now();
                const worker = new Worker('/bench/geometry-worker.js');
                let decoded;
                try {
                  decoded = await new Promise((resolve, reject) => {
                    worker.onmessage = ({ data }) =>
                      data.error
                        ? reject(Error('Fixture decode failed'))
                        : resolve(data);
                    worker.onerror = () =>
                      reject(Error('Fixture worker failed'));
                    worker.postMessage({ format: payloadFormat, buffer }, [
                      buffer
                    ]);
                  });
                } finally {
                  worker.terminate();
                }
                const geometry = new T.BufferGeometry();
                geometry.setAttribute(
                  'position',
                  new T.BufferAttribute(new Float32Array(decoded.positions), 3)
                );
                geometry.setAttribute(
                  'normal',
                  new T.BufferAttribute(new Float32Array(decoded.normals), 3)
                );
                for (const g of decoded.groups) {
                  geometry.addGroup(g.start, g.count, g.materialIndex);
                }
                const materials = decoded.materials.map(
                  (color) =>
                    new T.MeshStandardMaterial({
                      color: new T.Color().fromArray(color),
                      roughness: 1
                    })
                );
                const mesh = new T.Mesh(geometry, materials);
                const group = new T.Group();
                group.add(mesh, new T.HemisphereLight(0xd9edff, 0x424b53, 3));
                const light = new T.DirectionalLight(0xffffff, 3);
                light.position.set(-600, 1800, -800);
                group.add(light);
                scene.object3D.add(group);

                startupProof.geometry.attached = performance.now();
                startupProof.geometry.workerComputeMs = decoded.computeMs;
                startupProof.geometry.triangles =
                  geometry.attributes.position.count / 3;
                startupProof.geometry.featureRanges = decoded.featureRanges;
                mesh.onAfterRender = () => {
                  const frames = startupProof.geometry.renderedFrames;
                  const frame = scene.renderer.info.render.frame;
                  if (frames.at(-1)?.frame !== frame) {
                    frames.push({ frame, time: performance.now() });
                  }
                  if (startupProof.geometry.firstDraw === undefined) {
                    startupProof.geometry.firstDraw = performance.now();
                  }
                  startupProof.geometry.lastDraw = performance.now();
                  startupProof.geometry.drawCalls =
                    (startupProof.geometry.drawCalls || 0) + 1;
                };
              },
              { payloadFormat: format, camera, legacyOrbit }
            );
            await page.waitForFunction(() => startupProof.geometry?.firstDraw);
            const before = await page.evaluate(() => performance.now());
            await page.screenshot({
              path: path.join(out, `${profile.name}-geometry.png`)
            });
            const after = await page.evaluate(() => performance.now());
            save(`${profile.name}-geometry-capture.json`, { before, after });
            if (postDrawObservationMs) {
              await page.waitForFunction(
                (duration) =>
                  performance.now() >=
                  startupProof.geometry.firstDraw + duration,
                postDrawObservationMs
              );
            }
          }
        }
        await screenshots;
        await layerScreenshots;
        const result = await page.evaluate(() => {
          const scene = document.querySelector('a-scene');
          const gl = scene?.renderer?.getContext();
          const ext = gl?.getExtension('WEBGL_debug_renderer_info');
          return {
            ...startupProof,
            observedUntilMs: performance.now(),
            renderer: gl
              ? gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER)
              : null,
            paints: performance
              .getEntriesByType('paint')
              .map((e) => e.toJSON()),
            navigation: performance
              .getEntriesByType('navigation')
              .map((e) => e.toJSON()),
            resources: performance.getEntriesByType('resource').map((e) => ({
              path: new URL(e.name).pathname,
              start: e.startTime,
              end: e.responseEnd,
              transferSize: e.transferSize,
              encodedBodySize: e.encodedBodySize,
              decodedBodySize: e.decodedBodySize
            })),
            camera: scene?.camera
              ? {
                  position: scene.camera.position.toArray(),
                  quaternion: scene.camera.quaternion.toArray()
                }
              : null
          };
        });
        if (repetitions.length) {
          result.replacement = repetitions[0];
          result.repetitions = repetitions;
        }
        // Navigation entries can contain URLs. Persist no query strings or keys.
        for (const entry of result.navigation) entry.name = '/';
        if (cpuProfile) {
          const { profile: sampled } = await cdp.send('Profiler.stop');
          // Keep only local paths; never persist query strings or remote URLs.
          for (const node of sampled.nodes) {
            const url = node.callFrame.url;
            node.callFrame.url = url.startsWith(origin + '/')
              ? new URL(url).pathname : '';
          }
          save(`${profile.name}-cpu.json`, sampled);
          await cdp.send('Profiler.disable');
        }
        const heap = await cdp.send('Runtime.getHeapUsage');
        const done = new Promise((resolve) =>
          cdp.once('Tracing.tracingComplete', resolve)
        );
        await cdp.send('Tracing.end');
        await done;
        const clean = JSON.stringify({ traceEvents })
          .replace(/AIza[\w-]+/g, '[redacted]')
          .replace(/(https?:\/\/[^\s"?]+)\?[^"\s]*/g, '$1?[redacted]')
          .replace(/wss?:\/\/[^"\s]+/g, '[private endpoint]');
        fs.writeFileSync(path.join(out, `${profile.name}-trace.json`), clean);
        save(`${profile.name}.json`, {
          kind: replacementMode
            ? 'normal-app-replacement-control'
            : withGeometry
              ? 'normal-app-real-geometry-control'
              : 'offline-production-shell-control',
          profile,
          format: withGeometry ? format : null,
          payloadContentEncoding: withGeometry ? 'gzip' : null,
          network: { mbps: 20, latencyMs: 40, coldCache: true, blocked },
          errors,
          responses,
          ...result,
          gcDiagnostics,
          heap,
          firstCityPixelsMs: null,
          recognizableCoverageMs: null,
          usefulDetailMs: null,
          cityFps: null,
          caveats: [
            'No base selected; not Google or original Boston baseline',
            'Normal application UI and render loop retained; external dependencies blocked',
            'Animation frame cadence is not rendered FPS',
            'Phone-sized viewport uses the same host GPU, not physical phone hardware'
          ]
        });
      } finally {
        await context.close();
      }
    }
  } finally {
    await browser.close();
    server.close();
  }
  save('server-transfers.json', serverTransfers);
  console.log(path.relative(root, out));
}
main().catch(() => {
  server.close();
  console.error(
    'Production startup control failed; private details suppressed.'
  );
  process.exitCode = 1;
});
