/**
 * Render the thumbnails of the catalog's Shapes folder
 * (ui_assets/cards/shapes/*.jpg), so every card shows the object it places,
 * seen the same way.
 *
 * Places each card in the running editor, then draws that entity alone with
 * one camera, light and background. Run it after adding a shape card or
 * changing what one creates:
 *
 *   npx rspack serve --config rspack.config.js --no-open --port 3333
 *   node scripts/assets/render-shape-thumbnails.mjs [name ...]
 *
 * Needs Playwright's Chromium (`npm run test:setup`, or CHROMIUM_PATH) and
 * network access to the asset CDN for the textured shapes.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const OUT = join(ROOT, 'ui_assets', 'cards', 'shapes');
const URL_BASE = process.env.APP_URL || 'http://localhost:3333/';

// Card name and file, read from the card list itself.
const panel = 'src/editor/components/elements/AddLayerPanel';
const messages = readFileSync(join(ROOT, panel, 'addLayerMessages.js'), 'utf8');
const cards = [
  ...readFileSync(join(ROOT, panel, 'layersData.js'), 'utf8').matchAll(
    /card\(m\.(\w+Name)[^{]*\{\s*img: '\/ui_assets\/cards\/shapes\/([\w-]+)\.jpg'/g
  )
].map(([, key, file]) => ({
  file,
  // The plain shapes change color with every placement; show them neutral.
  color: key.startsWith('basic') ? '#d5d9e0' : null,
  name: messages.match(
    new RegExp(`${key}: \\{[^}]*defaultMessage:\\s*'([^']+)'`)
  )[1]
}));
const only = process.argv.slice(2);
const wanted = cards.filter(({ file }) => !only.length || only.includes(file));

const proxy = process.env.HTTPS_PROXY;
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH || undefined,
  proxy: proxy ? { server: proxy, bypass: 'localhost' } : undefined,
  args: [
    '--no-sandbox',
    '--use-gl=angle',
    '--use-angle=swiftshader',
    '--enable-unsafe-swiftshader',
    ...(proxy
      ? ['--ssl-version-max=tls1.2', '--ignore-certificate-errors']
      : [])
  ]
});

try {
  const page = await browser.newPage({
    viewport: { width: 1200, height: 900 }
  });
  page.setDefaultTimeout(20000);
  // Only the app and the shapes' textures; the rest would just slow it down.
  await page.route('**/*', (route) => {
    const url = route.request().url();
    if (url.includes('aframe.min.js')) {
      const { version } = JSON.parse(
        readFileSync(join(ROOT, 'node_modules/aframe/package.json'), 'utf8')
      );
      return route.fulfill({
        path: join(ROOT, `node_modules/aframe/dist/aframe-v${version}.min.js`),
        contentType: 'text/javascript'
      });
    }
    return /^(blob|data):|\/\/localhost|assets\.3dstreet\.app/.test(url)
      ? route.continue()
      : route.abort();
  });
  await page.goto(URL_BASE, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(
    () =>
      window.AFRAME?.INSPECTOR?.opened &&
      document.querySelector('#street-container')?.hasLoaded,
    null,
    { timeout: 90000 }
  );
  await page.evaluate(() => window.STREET.store.getState().setModal(null));
  await page.getByText('Assets', { exact: true }).first().click();
  await page
    .getByText(/Shapes/)
    .first()
    .click();

  mkdirSync(OUT, { recursive: true });
  for (const { name, file, color } of wanted) {
    const before = await page.evaluate(
      () => window.AFRAME.INSPECTOR.selectedEntity?.object3D.uuid
    );
    await page.getByText(name, { exact: true }).first().click();
    await page.waitForFunction(
      (uuid) => {
        const el = window.AFRAME.INSPECTOR.selectedEntity;
        const map = el?.getObject3D('mesh')?.material?.map;
        const textured = !!el?.getAttribute('material')?.src;
        return (
          el &&
          el.object3D.uuid !== uuid &&
          el.object3D.getObjectByProperty('isMesh', true) &&
          (!textured || map?.image?.naturalWidth > 1 || map?.image?.width > 1)
        );
      },
      before,
      { timeout: 20000 }
    );
    await page.waitForTimeout(700);
    const data = await page.evaluate(renderSelected, color);
    writeFileSync(join(OUT, `${file}.jpg`), Buffer.from(data, 'base64'));
    console.log(`${file}.jpg  ${name}`);
  }
} finally {
  await browser.close();
}

// Runs in the page.
function renderSelected(color) {
  const { THREE, INSPECTOR } = window.AFRAME;
  // Twice the card's 206 x 114, for dense screens.
  const [WIDTH, HEIGHT] = [412, 228];
  const source = INSPECTOR.selectedEntity.object3D;

  if (!window.thumbnailRenderer) {
    window.thumbnailRenderer = new THREE.WebGLRenderer({
      antialias: true,
      preserveDrawingBuffer: true
    });
    const r = window.thumbnailRenderer;
    r.setSize(WIDTH, HEIGHT, false);
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFSoftShadowMap;
    r.toneMapping = THREE.NeutralToneMapping;
    // Something for metal to reflect: a dim room with bright panels.
    const room = new THREE.Scene();
    room.background = new THREE.Color('#565a66');
    for (const [x, y, z, w, h] of [
      [0, 6, 0, 7, 7],
      [-6, 2, 3, 3, 6],
      [6, 1, 4, 2, 5]
    ]) {
      const light = new THREE.Mesh(
        new THREE.PlaneGeometry(w, h),
        new THREE.MeshBasicMaterial({ color: '#fff', side: THREE.DoubleSide })
      );
      light.material.color.multiplyScalar(4);
      light.position.set(x, y, z);
      light.lookAt(0, 0, 0);
      room.add(light);
    }
    window.thumbnailEnvironment = new THREE.PMREMGenerator(r).fromScene(
      room,
      0.03
    ).texture;
  }
  const renderer = window.thumbnailRenderer;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#3b3650');
  scene.environment = window.thumbnailEnvironment;
  scene.environmentIntensity = 0.45;

  // Scaled to a unit size and stood on the ground at the origin.
  const object = source.clone(true);
  object.position.set(0, 0, 0);
  const holder = new THREE.Group();
  holder.add(object);
  scene.add(holder);
  holder.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(object);
  const center = box.getCenter(new THREE.Vector3());
  object.position.sub(new THREE.Vector3(center.x, box.min.y, center.z));
  holder.scale.setScalar(1 / box.getBoundingSphere(new THREE.Sphere()).radius);
  object.traverse((node) => {
    if (!node.isMesh) return;
    node.castShadow = node.receiveShadow = true;
    if (color) {
      node.material = node.material.clone();
      node.material.color.set(color);
    }
  });
  holder.updateMatrixWorld(true);
  const fitted = new THREE.Box3().setFromObject(holder);

  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(40, 40),
    new THREE.ShadowMaterial({ opacity: 0.35 })
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.004;
  ground.receiveShadow = true;
  scene.add(ground);

  const sun = new THREE.DirectionalLight('#ffffff', 2.4);
  sun.position.set(-3, 5, 3.5);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.radius = 5;
  sun.shadow.bias = -0.0005;
  sun.shadow.normalBias = 0.02;
  Object.assign(sun.shadow.camera, { left: -3, right: 3, top: 3, bottom: -3 });
  scene.add(sun, new THREE.HemisphereLight('#ffffff', '#6b6880', 0.7));

  // One view direction for all, close enough to fill the card's height or
  // width with the object.
  const camera = new THREE.PerspectiveCamera(24, WIDTH / HEIGHT, 0.1, 100);
  const target = fitted.getCenter(new THREE.Vector3());
  const direction = new THREE.Vector3(0.62, 0.5, 1).normalize();
  let distance = 2;
  const corner = new THREE.Vector3();
  const fits = () => {
    camera.position.copy(target).addScaledVector(direction, distance);
    camera.lookAt(target);
    camera.updateMatrixWorld(true);
    for (let i = 0; i < 8; i++) {
      corner
        .set(
          i & 1 ? fitted.max.x : fitted.min.x,
          i & 2 ? fitted.max.y : fitted.min.y,
          i & 4 ? fitted.max.z : fitted.min.z
        )
        .project(camera);
      if (Math.abs(corner.x) > 0.8 || Math.abs(corner.y) > 0.8) return false;
    }
    return true;
  };
  while (!fits()) distance += 0.05;

  renderer.render(scene, camera);
  return renderer.domElement
    .toDataURL('image/jpeg', 0.88)
    .replace(/^data:image\/jpeg;base64,/, '');
}
