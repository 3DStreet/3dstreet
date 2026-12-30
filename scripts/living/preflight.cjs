/* Step 0 capability check only. This is not a city performance baseline. */
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { execFileSync } = require('node:child_process');
const { chromium } = require('playwright');

const root = process.cwd();
const endpointFile = process.env.LIVING_BROWSER_ENDPOINT_FILE;
const out = path.resolve('.local-living/evidence', `preflight-${Date.now()}`);
const profiles = [
  {
    name: 'desktop',
    viewport: { width: 1280, height: 800 },
    deviceScaleFactor: 1
  },
  {
    name: 'phone-sized',
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true
  }
];
const json = (name, value) =>
  fs.writeFileSync(path.join(out, name), JSON.stringify(value, null, 2) + '\n');

async function main() {
  fs.mkdirSync(out, { recursive: true });
  json('host.json', {
    scope:
      'Node host; browser GPU is recorded separately. No hardware tier inferred.',
    platform: os.platform(),
    release: os.release(),
    arch: os.arch(),
    cpu: os.cpus()[0]?.model,
    logicalCpus: os.cpus().length,
    memoryBytes: os.totalmem(),
    revision: execFileSync('git', ['rev-parse', 'HEAD'], {
      encoding: 'utf8'
    }).trim()
  });
  const citiesBytes = fs.readFileSync('.local-living/cities.json');
  const cities = JSON.parse(citiesBytes);
  json('cities-cache.json', {
    source: 'https://world.pja.fyi/cities.json',
    mode: 'cached; no network request',
    sha256: require('node:crypto')
      .createHash('sha256')
      .update(citiesBytes)
      .digest('hex'),
    bytes: citiesBytes.length,
    version: cities.version,
    updated: cities.updated,
    places: cities.cities.length,
    projects: cities.cities.reduce(
      (sum, city) => sum + city.projects.length,
      0
    ),
    boston: cities.cities.find((city) => city.id === 'boston')
  });
  const browser = endpointFile
    ? await chromium.connect(fs.readFileSync(endpointFile, 'utf8').trim(), {
        timeout: 12000
      })
    : await chromium.launch({ headless: true, chromiumSandbox: true });
  try {
    for (const profile of profiles) {
      const { name, ...options } = profile;
      const context = await browser.newContext({
        ...options,
        serviceWorkers: 'block'
      });
      try {
        await context.route('**/*', (route) => route.abort());
        await context.tracing.start({
          screenshots: true,
          snapshots: false,
          sources: false
        });
        const page = await context.newPage();
        await page.setContent(
          '<!doctype html><title>Living capability preflight</title><h1>WebGL capability only</h1><p>Not a city baseline</p><canvas width="320" height="180"></canvas>'
        );
        const raw = await page.evaluate(async () => {
          const canvas = document.querySelector('canvas');
          const gl = canvas.getContext('webgl2');
          if (!gl) throw Error('WebGL2 unavailable');
          const ext = gl.getExtension('WEBGL_debug_renderer_info');
          const renderer = gl.getParameter(
            ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER
          );
          gl.clearColor(0.15, 0.4, 0.55, 1);
          gl.clear(gl.COLOR_BUFFER_BIT);
          const frames = [];
          const tasks = [];
          const observer = new PerformanceObserver((list) => {
            for (const entry of list.getEntries())
              {tasks.push({
                startTime: entry.startTime,
                duration: entry.duration
              });}
          });
          observer.observe({ type: 'longtask', buffered: true });
          await new Promise((resolve) => {
            function tick(t) {
              frames.push(t);
              if (frames.length === 61) resolve();
              else requestAnimationFrame(tick);
            }
            requestAnimationFrame(tick);
          });
          observer.disconnect();
          return {
            renderer,
            userAgent: navigator.userAgent,
            hardwareConcurrency: navigator.hardwareConcurrency,
            deviceMemoryGiB: navigator.deviceMemory ?? null,
            frames,
            longTasks: tasks,
            jsHeapBytes: performance.memory?.usedJSHeapSize ?? null
          };
        });
        await page.screenshot({
          path: path.join(out, `${name}-capability.png`)
        });
        await context.tracing.stop({
          path: path.join(out, `${name}-capability.zip`)
        });
        json(`${name}.json`, {
          kind: 'capability-only',
          profile,
          browser: browser.version(),
          softwareRendering: /swiftshader|llvmpipe|software/i.test(
            raw.renderer
          ),
          network: 'all requests blocked; no throttled transfer measurement',
          ...raw
        });
      } finally {
        await context.close();
      }
    }
    // Production smoke: local files only, no trace containing bundled configuration.
    const context = await browser.newContext({
      viewport: profiles[0].viewport,
      serviceWorkers: 'block'
    });
    try {
      const counts = { localFiles: 0, blockedExternal: 0, missingLocal: 0 };
      await context.route('**/*', async (route) => {
        const url = new URL(route.request().url());
        let file;
        if (url.href === 'https://aframe.io/releases/1.8.0/aframe.min.js') {
          file = path.join(
            root,
            'node_modules/aframe/dist/aframe-master.min.js'
          );
        } else if (url.origin === 'http://living.local.test') {
          const pathname = decodeURIComponent(url.pathname);
          if (pathname === '/') file = path.join(root, 'index.html');
          else if (/^\/(dist|ui_assets|assets)\//.test(pathname))
            {file = path.resolve(root, '.' + pathname);}
          if (file && !file.startsWith(root + path.sep)) file = undefined;
        } else {
          counts.blockedExternal++;
          return route.abort();
        }
        if (!file || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
          counts.missingLocal++;
          return route.fulfill({ status: 404, body: '' });
        }
        counts.localFiles++;
        const mime = {
          '.js': 'application/javascript',
          '.css': 'text/css',
          '.html': 'text/html',
          '.svg': 'image/svg+xml',
          '.png': 'image/png',
          '.wasm': 'application/wasm'
        };
        return route.fulfill({
          path: file,
          contentType: mime[path.extname(file)] || 'application/octet-stream'
        });
      });
      const page = await context.newPage();
      let errors = 0;
      page.on('pageerror', () => {
        errors++;
      }); // Do not log URLs, tokens or page payloads.
      await page.goto('http://living.local.test/', {
        waitUntil: 'domcontentloaded',
        timeout: 30000
      });
      let ready = true;
      try {
        await page.waitForFunction(
          () => !!document.querySelector('a-scene')?.renderer,
          null,
          { timeout: 15000 }
        );
      } catch {
        ready = false;
      }
      const state = await page.evaluate(() => {
        const scene = document.querySelector('a-scene');
        const gl = scene?.renderer?.getContext();
        const ext = gl?.getExtension('WEBGL_debug_renderer_info');
        return {
          renderer: gl
            ? gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER)
            : null,
          aframe: window.AFRAME?.version ?? null,
          three: window.THREE?.REVISION ?? null,
          sceneLoaded: !!scene?.hasLoaded
        };
      });
      await page.screenshot({ path: path.join(out, 'production-smoke.png') });
      json('production-smoke.json', {
        kind: 'offline-production-smoke-not-baseline',
        ready,
        errors,
        ...counts,
        ...state,
        caveats: [
          'A-Frame supplied by installed npm file',
          'External assets and services blocked',
          'Route fulfillment is not an HTTP transfer benchmark',
          'No city loaded; no city metrics claimed'
        ]
      });
    } finally {
      await context.close();
    }
  } finally {
    await browser.close();
  }
  console.log(path.relative(root, out));
}
main().catch(() => {
  console.error(
    'Living preflight failed; private connection details suppressed.'
  );
  process.exitCode = 1;
});
