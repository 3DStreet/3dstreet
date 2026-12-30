/* global AFRAME, startupProof */
// Runs only inside the existing production benchmark page; no product adapter.
module.exports = async function replacement({
  payloadFormat,
  hideDuringLoad = false,
  camera,
  hierarchy = false,
  parentChildren = null
}) {
  const scene = document.querySelector('a-scene');
  const T = AFRAME.THREE;
  const proof = (startupProof.replacement = {
    layerOn: performance.now(),
    beforeLoad: {
      heap: performance.memory?.usedJSHeapSize,
      geometries: scene.renderer.info.memory.geometries,
      textures: scene.renderer.info.memory.textures
    },
    tiles: [],
    frames: [],
    events: [],
    parentChildren,
    parentSwaps: []
  });
  const abort = new AbortController();
  const workers = new Map();
  const group = new T.Group();
  group.add(new T.HemisphereLight(0xd9edff, 0x424b53, 3));
  const light = new T.DirectionalLight(0xffffff, 3);
  light.position.set(-600, 1800, -800);
  group.add(light);
  scene.object3D.add(group);
  scene.camera.position.fromArray(camera.position);
  scene.camera.lookAt(...camera.target);
  scene.camera.far = camera.far;
  scene.camera.updateProjectionMatrix();
  const pose = () => {
    scene.camera.position.fromArray(camera.position);
    scene.camera.lookAt(...camera.target);
  };
  let running = true;
  let parent;
  let parents = [];
  let children = [];
  let swapped = false;
  const dispose = (mesh) => {
    if (mesh.userData.disposed) return;
    mesh.visible = false;
    group.remove(mesh);
    mesh.geometry.dispose();
    mesh.material.forEach((m) => m.dispose());
    mesh.userData.disposed = true;
  };
  const tick = () => {
    if (!running) return;
    pose();
    proof.frames.push({
      time: performance.now(),
      frame: scene.renderer.info.render.frame,
      parentVisible: group.visible && parents.some((m) => m.visible),
      visibleParents: group.visible
        ? parents.filter((m) => m.visible).length
        : 0,
      childrenVisible: group.visible
        ? children.filter((m) => m.visible).length
        : 0,
      coveredParents: parentChildren
        ? parentChildren.map(
            (ids, i) =>
              group.visible &&
              (parents[i]?.visible ||
                ids.every((id) =>
                  children.some(
                    (m) => m.userData.childIndex === id && m.visible
                  )
                ))
          )
        : null,
      geometries: scene.renderer.info.memory.geometries,
      heap: performance.memory?.usedJSHeapSize
    });
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
  async function load(name) {
    const record = { name, fetchStart: performance.now() };
    proof.tiles.push(record);
    const response = await fetch('/bench/' + name + '.' + payloadFormat, {
      signal: abort.signal
    });
    record.status = response.status;
    if (!response.ok) {
      record.failed = performance.now();
      throw Error('Tile response ' + response.status);
    }
    const buffer = await response.arrayBuffer();
    record.received = performance.now();
    const worker = new Worker('/bench/geometry-worker.js');
    let decoded;
    try {
      decoded = await new Promise((resolve, reject) => {
        workers.set(worker, reject);
        worker.onmessage = ({ data }) =>
          data.error ? reject(Error(data.error)) : resolve(data);
        worker.onerror = () => reject(Error('worker failed'));
        worker.postMessage({ format: payloadFormat, buffer }, [buffer]);
      });
    } finally {
      workers.delete(worker);
      worker.terminate();
    }
    if (abort.signal.aborted) throw Error('Layer hidden');
    record.workerComputeMs = decoded.computeMs;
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
      (c) =>
        new T.MeshStandardMaterial({
          color: new T.Color().fromArray(c),
          roughness: 1
        })
    );
    const mesh = new T.Mesh(geometry, materials);
    mesh.visible = false;
    group.add(mesh);
    record.triangles = geometry.attributes.position.count / 3;
    record.featureRanges = decoded.featureRanges;
    record.prepared = performance.now();
    mesh.onAfterRender = () => {
      if (record.firstDraw === undefined) record.firstDraw = performance.now();
      record.lastDraw = performance.now();
      record.renderedFrames ??= [];
      const frame = scene.renderer.info.render.frame;
      if (record.renderedFrames.at(-1)?.frame !== frame) {
        record.renderedFrames.push({ frame, time: performance.now() });
      }
    };
    return mesh;
  }
  const parentNames = hierarchy
    ? [0, 1, 2, 3].map((i) => 'boston-replacement-parent-' + i)
    : ['boston-replacement-parent'];
  parents = await Promise.all(parentNames.map(load));
  parent = parents[0];
  parents.forEach((m) => {
    m.visible = true;
  });
  await new Promise((resolve) => {
    const wait = () =>
      proof.tiles
        .slice(0, parentNames.length)
        .some((t) => t.firstDraw === undefined)
        ? requestAnimationFrame(wait)
        : resolve();
    wait();
  });
  proof.parentDraw = Math.max(
    ...proof.tiles.slice(0, parentNames.length).map((t) => t.firstDraw)
  );
  proof.firstGeometryDraw = Math.min(
    ...proof.tiles.slice(0, parentNames.length).map((t) => t.firstDraw)
  );
  proof.childCount = hierarchy ? 64 : 4;
  proof.parentCount = parentNames.length;
  // The server delays one child by 2500 ms. Other children remain hidden until all exist.
  const hideTimer = hideDuringLoad
    ? setTimeout(() => {
        proof.hidden = performance.now();
        group.visible = false;
        abort.abort();
        for (const [worker, reject] of workers) {
          worker.terminate();
          reject(Error('Layer hidden'));
        }
        proof.events.push({ type: 'hide-and-cancel', time: proof.hidden });
      }, 500)
    : null;
  // Bound in-flight fetch/decode to four. Preserve the complete parent cover
  // until all requested children are resident; this is a full-window stress control.
  const results = new Array(proof.childCount);
  let next = 0;
  await Promise.all(
    Array.from({ length: 4 }, async () => {
      while (next < proof.childCount && !abort.signal.aborted) {
        const index = next++;
        try {
          const mesh = await load('boston-replacement-' + index);
          results[index] = { status: 'fulfilled', value: mesh };
          if (parentChildren) {
            mesh.userData.childIndex = index;
            children.push(mesh);
            const parentIndex = parentChildren.findIndex((ids) =>
              ids.includes(index)
            );
            const ids = parentChildren[parentIndex];
            if (ids.every((id) => results[id]?.status === 'fulfilled')) {
              await new Promise((resolve) =>
                requestAnimationFrame(() => {
                  ids.forEach((id) => {
                    results[id].value.visible = true;
                  });
                  dispose(parents[parentIndex]);
                  proof.parentSwaps.push({
                    parentIndex,
                    time: performance.now(),
                    children: ids
                  });
                  resolve();
                })
              );
            }
          }
        } catch (error) {
          results[index] = { status: 'rejected', reason: error.message };
        }
      }
    })
  );
  clearTimeout(hideTimer);
  children = results
    .filter((r) => r.status === 'fulfilled')
    .map((r) => r.value);
  proof.failedChildren = results.filter((r) => r.status === 'rejected').length;
  if (proof.hidden || proof.failedChildren) {
    proof.failureObserved = performance.now();
    proof.events.push({
      type: proof.hidden
        ? 'cancelled-children'
        : 'retain-parent-after-child-failure',
      time: proof.failureObserved
    });
  } else {
    await new Promise((resolve) =>
      requestAnimationFrame(() => {
        children.forEach((m) => {
          m.visible = true;
        });
        parents.forEach((m) => {
          m.visible = false;
        });
        swapped = true;
        proof.swap = performance.now();
        resolve();
      })
    );
  }
  if (swapped) {
    parents.forEach(dispose);
    if (!parentChildren) parents = [];
    parent = null;
  }
  await new Promise((resolve) => setTimeout(resolve, proof.hidden ? 0 : 2500));
  proof.beforeUnload = {
    time: performance.now(),
    textures: scene.renderer.info.memory.textures,
    geometries: scene.renderer.info.memory.geometries,
    heap: performance.memory?.usedJSHeapSize
  };
  children.forEach(dispose);
  if (parent) {
    parents.forEach(dispose);
    parents = [];
    parent = null;
  }
  scene.object3D.remove(group);
  proof.unloaded = performance.now();
  await new Promise((resolve) =>
    setTimeout(resolve, proof.hidden ? 3500 : 1000)
  );
  running = false;
  proof.afterUnload = {
    time: performance.now(),
    textures: scene.renderer.info.memory.textures,
    geometries: scene.renderer.info.memory.geometries,
    heap: performance.memory?.usedJSHeapSize
  };
  proof.swapped = swapped;
};
