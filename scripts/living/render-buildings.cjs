/* global AFRAME, proof */
/* Local production-app geometry diagnostic. Not either candidate or a baseline. */
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const os = require('node:os');
const zlib = require('node:zlib');
const { chromium } = require('playwright');
const root = process.cwd();
const format = process.env.LIVING_FORMAT || 'raw';
const withGlb = ['glb', 'lbt2'].includes(format);
const payloadPath = `/bench/surface.${format}`;
const withWorker = process.env.LIVING_WORKER === '1';
const withGround = process.env.LIVING_GROUND === '1';
const bundledWorker = process.env.LIVING_BUNDLED_WORKER === '1';
const gzipPayload = process.env.LIVING_GZIP === '1';
if (gzipPayload && !withGlb) throw Error('Gzip experiment requires GLB');
if (withGlb && (!withWorker || !withGround)) {
  throw Error('GLB needs ground and worker');
}
const lifecycleCycles = Number(process.env.LIVING_LIFECYCLE_CYCLES || 0);
if (
  !Number.isInteger(lifecycleCycles) ||
  lifecycleCycles < 0 ||
  lifecycleCycles > 8
) {
  throw Error('Lifecycle cycles must be an integer from 0 to 8');
}
const sceneFrame = process.env.LIVING_SCENE_FRAME === '1';
if (sceneFrame && !withGround) throw Error('Scene frame requires ground');
const fixture = sceneFrame
  ? 'boston-scene-surface'
  : withGround
    ? 'boston-surface'
    : 'boston';
const meshReport = JSON.parse(
  fs.readFileSync(`.local-living/fixtures/${fixture}-mesh.json`)
);
const out = path.resolve('.local-living/evidence', `geometry-${Date.now()}`);
fs.mkdirSync(out, { recursive: true });
const save = (file, value) =>
  fs.writeFileSync(path.join(out, file), JSON.stringify(value, null, 2));
const routes = new Map([
  ['/bench/lbt2-payload.js', 'scripts/living/lbt2-payload.js'],
  ['/bench/surface.lbt2', `.local-living/fixtures/${fixture}.lbt2`],
  ['/bench/glb-payload.js', 'scripts/living/glb-payload.js'],
  ['/bench/surface.glb', `.local-living/fixtures/${fixture}.glb`],
  ['/bench/geometry-worker.js', 'scripts/living/geometry-worker.js'],
  ['/bench/aframe.js', 'node_modules/aframe/dist/aframe-master.min.js'],
  ['/bench/positions.bin', `.local-living/fixtures/${fixture}-positions.bin`]
]);
const mime = {
  '.html': 'text/html',
  '.js': 'application/javascript',
  '.css': 'text/css',
  '.png': 'image/png',
  '.svg': 'image/svg+xml'
};
// Precompress before serving: request latency must not include bake CPU work.
const compressedPayload = gzipPayload
  ? zlib.gzipSync(fs.readFileSync(routes.get(payloadPath)), {
      level: 6
    })
  : null;
const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost');
  let file = routes.get(url.pathname);
  if (url.pathname === '/') file = 'index.html';
  else if (/^\/(dist|ui_assets|assets)\//.test(url.pathname)) {
    file = '.' + url.pathname;
  }
  if (!file) {
    res.writeHead(404).end();
    return;
  }
  const full = path.resolve(root, file);
  if (
    !full.startsWith(root + path.sep) ||
    !fs.existsSync(full) ||
    !fs.statSync(full).isFile()
  ) {
    res.writeHead(404).end();
    return;
  }
  let body = fs.readFileSync(full);
  if (file === 'scripts/living/geometry-worker.js' && bundledWorker) {
    body = Buffer.concat([
      fs.readFileSync(`scripts/living/${format}-payload.js`),
      Buffer.from('\n'),
      body
    ]);
  }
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
  const compressed = gzipPayload && url.pathname === payloadPath;
  if (compressed) body = compressedPayload;
  res.writeHead(200, {
    ...(compressed
      ? { 'Content-Encoding': 'gzip', Vary: 'Accept-Encoding' }
      : {}),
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
    ? await chromium.connect(fs.readFileSync(endpoint, 'utf8').trim())
    : await chromium.launch({ headless: true, chromiumSandbox: true });
  save('host.json', {
    cpu: os.cpus()[0].model,
    memoryBytes: os.totalmem(),
    platform: os.platform(),
    browser: browser.version(),
    hardwareTier: 'not classified',
    mesh: meshReport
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
        let blocked = 0;
        let requests = 0;
        context.on('request', () => {
          requests++;
        });
        await context.route('**/*', (route) => {
          if (new URL(route.request().url()).origin === origin) {
            return route.continue();
          }
          blocked++;
          return route.abort();
        });
        const page = await context.newPage();
        let errors = 0;
        page.on('pageerror', () => {
          errors++;
        });
        const cdp = await context.newCDPSession(page);
        await cdp.send('Network.enable');
        await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
        await cdp.send('Network.emulateNetworkConditions', {
          offline: false,
          latency: 40,
          downloadThroughput: 20e6 / 8,
          uploadThroughput: 20e6 / 8
        });
        await page.goto(origin, {
          waitUntil: 'domcontentloaded',
          timeout: 60000
        });
        await page.waitForFunction(
          () => !!document.querySelector('a-scene')?.renderer,
          null,
          { timeout: 30000 }
        );
        await page.evaluate(
          ({ withGround, sceneFrame }) => {
            const scene = document.querySelector('a-scene');
            scene.pause();
            scene.renderer.setAnimationLoop(null);
            const canvas = scene.renderer.domElement;
            for (const child of document.body.children) {
              if (
                child !== scene &&
                child !== canvas &&
                !child.contains(canvas)
              ) {
                child.style.display = 'none';
              }
            }
            for (const child of scene.children) {
              if (child.tagName !== 'CANVAS') child.style.display = 'none';
            }
            for (const child of scene.object3D.children) child.visible = false;
            canvas.style.cssText =
              'display:block!important;visibility:visible!important;position:fixed;inset:0;width:100vw;height:100vh;z-index:10000';
            scene.renderer.setSize(innerWidth, innerHeight);
            scene.object3D.background = new AFRAME.THREE.Color('#17232f');
            const label = document.createElement('div');
            label.style.cssText =
              'position:fixed;bottom:12px;left:12px;color:white;background:#17232f;padding:8px;font:12px sans-serif;z-index:999999';
            label.textContent = `Boston 2 km • ${withGround ? 'buildings + polygon surfaces' : 'buildings only'} • © OSM contributors, Overture, Esri Community Maps, Microsoft, USGS • ${sceneFrame ? 'assumed ellipsoid' : 'flat base'} / heights partly inferred`;
            document.body.append(label);
            const T = AFRAME.THREE;
            const camera = new T.PerspectiveCamera(
              45,
              innerWidth / innerHeight,
              1,
              12000
            );
            camera.position.set(
              ...(sceneFrame ? [-2100, 1700, 1500] : [1500, 1700, 2100])
            );
            camera.lookAt(0, 0, 0);
            const group = new T.Group();
            scene.object3D.add(group);
            group.add(new T.HemisphereLight(0xd9edff, 0x424b53, 3));
            const light = new T.DirectionalLight(0xffffff, 3);
            light.position.set(
              ...(sceneFrame ? [-600, 1800, -800] : [-800, 1800, 600])
            );
            group.add(light);
            window.proof = {
              scene,
              sceneFrame,
              group,
              camera,
              render() {
                for (const child of scene.object3D.children) {
                  child.visible = child === group;
                }
                scene.object3D.background.set('#17232f');
                scene.object3D.environment = null;
                scene.renderer.render(scene.object3D, camera);
              },
              frames: [],
              tasks: [],
              start: performance.now()
            };
            proof.observer = new PerformanceObserver((list) =>
              proof.tasks.push(
                ...list
                  .getEntries()
                  .map((e) => ({ start: e.startTime, duration: e.duration }))
              )
            );
            proof.observer.observe({ type: 'longtask' });
            proof.render();
          },
          { withGround, sceneFrame }
        );
        const traceEvents = [];
        cdp.on('Tracing.dataCollected', (e) => traceEvents.push(...e.value));
        await cdp.send('Tracing.start', {
          categories:
            'devtools.timeline,blink.user_timing,disabled-by-default-devtools.screenshot',
          transferMode: 'ReportEvents'
        });
        const heapBefore = await cdp.send('Runtime.getHeapUsage');
        const result = await page.evaluate(
          async (args) => {
            proof.loadGeometry = async ({
              meshReport,
              withWorker,
              withGlb,
              format
            }) => {
              const { scene } = proof;
              const T = AFRAME.THREE;
              const start = performance.now();
              proof.fetchStart = start;
              const bytes = await (
                await fetch(
                  withGlb ? `/bench/surface.${format}` : '/bench/positions.bin'
                )
              ).arrayBuffer();
              const received = performance.now();
              const payloadBytes = bytes.byteLength;
              let positions = bytes;
              let workerResult = null;
              const prepareStart = performance.now();
              if (withWorker) {
                const worker = new Worker('/bench/geometry-worker.js');
                try {
                  workerResult = await new Promise((resolve, reject) => {
                    worker.onmessage = ({ data }) =>
                      data.error ? reject(Error(data.error)) : resolve(data);
                    worker.onerror = () => reject(Error('Worker failed'));
                    worker.postMessage(
                      withGlb ? { format, buffer: bytes } : bytes,
                      [bytes]
                    );
                  });
                  positions = workerResult.positions;
                } finally {
                  worker.terminate();
                }
              }
              const setupStart = performance.now();
              performance.mark('living-geometry-setup-start');
              const geometry = new T.BufferGeometry();
              geometry.setAttribute(
                'position',
                new T.BufferAttribute(new Float32Array(positions), 3)
              );
              if (workerResult) {
                geometry.setAttribute(
                  'normal',
                  new T.BufferAttribute(
                    new Float32Array(workerResult.normals),
                    3
                  )
                );
              } else geometry.computeVertexNormals();
              const prepareEnd = performance.now();
              const material = (
                workerResult?.materials ||
                meshReport.materials || [0xc5b9a4]
              ).map(
                (color) =>
                  new T.MeshStandardMaterial({
                    color: Array.isArray(color)
                      ? new T.Color().fromArray(color)
                      : color,
                    roughness: 1
                  })
              );
              for (const group of workerResult?.groups ||
                meshReport.groups || [
                  { start: 0, count: meshReport.vertices, materialIndex: 0 }
                ]) {
                geometry.addGroup(
                  group.start,
                  group.count,
                  group.materialIndex
                );
              }
              const mesh = new T.Mesh(geometry, material);
              proof.group.add(mesh);
              proof.mesh = mesh;
              const setupEnd = performance.now();
              performance.mark('living-first-render-start');
              proof.render();
              proof.drawSubmitted = performance.now();
              performance.mark('living-first-render-end');
              const gl = scene.renderer.getContext();
              const ext = gl.getExtension('WEBGL_debug_renderer_info');
              return {
                fetchStart: start,
                received,
                drawSubmitted: proof.drawSubmitted,
                bytes: positions.byteLength,
                payloadBytes,
                materialColors: material.map((m) => m.color.toArray()),
                expectedMaterialColors: meshReport.materials.map((c) =>
                  new T.Color(c).toArray()
                ),
                colorManagement: T.ColorManagement.enabled,
                format,
                decodedFeatureRanges: workerResult?.featureRanges ?? null,
                worker: withWorker,
                workerPrepareMs: workerResult?.prepareMs ?? null,
                workerComputeMs: workerResult?.computeMs ?? null,
                workerDecoderLoadMs: workerResult?.decoderLoadMs ?? null,
                preparationWallMs: prepareEnd - prepareStart,
                mainGeometrySetupMs: setupEnd - setupStart,
                firstRenderCpuWallMs: proof.drawSubmitted - setupEnd,
                transferredInputDetached: withWorker
                  ? bytes.byteLength === 0
                  : null,
                triangles: scene.renderer.info.render.triangles,
                renderer: gl.getParameter(
                  ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER
                ),
                resources: performance
                  .getEntriesByType('resource')
                  .filter((e) =>
                    /\/bench\/(positions.bin|surface.glb|surface.lbt2|geometry-worker.js|glb-payload.js|lbt2-payload.js)$/.test(
                      e.name
                    )
                  )
                  .map((e) => ({
                    startTime: e.startTime,
                    duration: e.duration,
                    transferSize: e.transferSize,
                    encodedBodySize: e.encodedBodySize,
                    decodedBodySize: e.decodedBodySize
                  })),
                firstCityPixelsMs: null,
                recognizableCoverageMs: null,
                usefulDetailMs: null
              };
            };
            return proof.loadGeometry(args);
          },
          {
            withWorker,
            withGlb,
            format,
            meshReport: {
              materials: meshReport.materials,
              groups: meshReport.groups,
              vertices: meshReport.vertices
            }
          }
        );
        await page.screenshot({
          path: path.join(out, `${profile.name}-first-geometry.png`)
        });
        await page.evaluate(async () => {
          const start = performance.now();
          await new Promise((resolve) => {
            function frame(t) {
              proof.frames.push(t);
              const angle = ((t - start) / 5000) * 0.3;
              proof.camera.position.set(
                1500 * Math.cos(angle),
                1700,
                2100 + 1500 * Math.sin(angle)
              );
              if (proof.sceneFrame) {
                const { x, y, z } = proof.camera.position;
                proof.camera.position.set(-z, y, x);
              }
              proof.camera.lookAt(0, 0, 0);
              proof.render();
              if (t - start >= 5000) resolve();
              else requestAnimationFrame(frame);
            }
            requestAnimationFrame(frame);
          });
        });
        await page.screenshot({
          path: path.join(out, `${profile.name}-orbit.png`)
        });
        const heapLoaded = await cdp.send('Runtime.getHeapUsage');
        const raw = await page.evaluate(() => {
          proof.observer.disconnect();
          const data = {
            frames: proof.frames,
            tasks: proof.tasks,
            memoryLoaded: { ...proof.scene.renderer.info.memory }
          };
          proof.group.remove(proof.mesh);
          proof.mesh.geometry.dispose();
          for (const material of proof.mesh.material) material.dispose();
          proof.mesh = null;
          proof.render();
          data.memoryAfterDispose = { ...proof.scene.renderer.info.memory };
          return data;
        });
        const heapAfterDispose = await cdp.send('Runtime.getHeapUsage');
        const lifecycle = [];
        if (lifecycleCycles) {
          await cdp.send('HeapProfiler.collectGarbage');
          lifecycle.push({
            cycle: 0,
            phase: 'initial-disposal',
            heapAfterForcedGC: await cdp.send('Runtime.getHeapUsage'),
            rendererAfterDispose: raw.memoryAfterDispose
          });
          for (let cycle = 1; cycle <= lifecycleCycles; cycle++) {
            await page.evaluate(() => {
              performance.clearResourceTimings();
              proof.tasks = [];
              proof.observer.observe({ type: 'longtask' });
            });
            const loaded = await page.evaluate(
              (args) => proof.loadGeometry(args),
              {
                withWorker,
                withGlb,
                format,
                meshReport: {
                  materials: meshReport.materials,
                  groups: meshReport.groups,
                  vertices: meshReport.vertices
                }
              }
            );
            const heapLoadedCycle = await cdp.send('Runtime.getHeapUsage');
            if (cycle === lifecycleCycles) {
              await page.screenshot({
                path: path.join(out, `${profile.name}-lifecycle-loaded.png`)
              });
            }
            const rendererState = await page.evaluate(() => {
              const loaded = { ...proof.scene.renderer.info.memory };
              proof.group.remove(proof.mesh);
              proof.mesh.geometry.dispose();
              for (const material of proof.mesh.material) material.dispose();
              proof.mesh = null;
              proof.render();
              return {
                loaded,
                disposed: { ...proof.scene.renderer.info.memory }
              };
            });
            const requestCountAtDispose = requests;
            const blockedAtDispose = blocked;
            const idleStart = Date.now();
            await page.waitForTimeout(1000);
            const idleObservation = {
              durationMs: Date.now() - idleStart,
              requestAttempts: requests - requestCountAtDispose,
              blockedExternal: blocked - blockedAtDispose
            };
            const heapBeforeForcedGC = await cdp.send('Runtime.getHeapUsage');
            await cdp.send('HeapProfiler.collectGarbage');
            const heapAfterForcedGC = await cdp.send('Runtime.getHeapUsage');
            const tasks = await page.evaluate(() => {
              proof.observer.disconnect();
              return proof.tasks;
            });
            lifecycle.push({
              cycle,
              loaded,
              heapLoaded: heapLoadedCycle,
              rendererState,
              idleObservation,
              heapBeforeForcedGC,
              heapAfterForcedGC,
              tasks
            });
          }
          await page.screenshot({
            path: path.join(out, `${profile.name}-lifecycle-disposed.png`)
          });
        }

        const done = new Promise((resolve) =>
          cdp.once('Tracing.tracingComplete', resolve)
        );
        await cdp.send('Tracing.end');
        await done;
        // Never persist query credentials or Google API keys in diagnostic traces.
        const cleanTrace = JSON.stringify({ traceEvents })
          .replace(/AIza[\w-]+/g, '[redacted]')
          .replace(/(https?:\/\/[^\s"?]+)\?[^"\s]*/g, '$1?[redacted]');
        fs.writeFileSync(
          path.join(out, `${profile.name}-trace.json`),
          cleanTrace
        );
        save(`${profile.name}.json`, {
          kind: sceneFrame
            ? 'production-renderer-assumed-ellipsoid-intermediate'
            : withGround
              ? 'production-renderer-flat-surfaces-intermediate'
              : 'production-renderer-buildings-only-intermediate',
          profile,
          network: {
            mbps: 20,
            latencyMs: 40,
            coldCache: true,
            blockedExternal: blocked
          },
          ...result,
          bundledWorker,
          lifecycleCycles,
          lifecycle,
          lifecycleCaveat:
            'Repeated whole-mesh diagnostic, not tile cache or hidden-layer lifecycle. Forced GC explicitly requested only after disposal; not a production memory budget.',
          framePolicy: meshReport.framePolicy || null,
          payloadContentEncoding: gzipPayload ? 'gzip' : 'identity',
          gzipLevel: gzipPayload ? 6 : null,
          ...raw,
          errors,
          heapBefore,
          heapLoaded,
          heapAfterDispose,
          caveats: [
            withGround
              ? 'Flat polygon surfaces only; no terrain elevations, datum alignment or LODs'
              : 'No ground, datum alignment, LODs or worker decode',
            'Timings start after app shell; not a production city baseline',
            'Only benchmark group drawn; late app objects excluded at every draw',
            'Draw submission is not measured first pixels or recognition',
            withGlb
              ? 'Restricted lossless payload worker decode; not 3D Tiles or quantized LBT2 mesh/plugin comparison'
              : 'Raw Float32 preparation control',
            'One five-second orbit; no steady-state memory bound claim',
            'Phone-sized viewport is not a physical phone; no mobile hardware emulation'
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
  console.log(path.relative(root, out));
}
main().catch(() => {
  server.close();
  console.error(
    'Local geometry diagnostic failed; private details suppressed.'
  );
  process.exitCode = 1;
});
