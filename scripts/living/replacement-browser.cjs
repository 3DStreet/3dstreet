/* global AFRAME, startupProof */
// Runs only inside the existing production benchmark page; no product adapter.
module.exports = async function replacement({
  payloadFormat,
  skipFixtureRaycasts = false,
  workerBounds = false,
  workerBoxes = false,
  closeView = false,
  hideDuringLoad = false,
  camera,
  hierarchy = false,
  parentChildren = null,
  demandParent = null,
  evictReenter = false
}) {
  const scene = document.querySelector('a-scene');
  const T = AFRAME.THREE;
  const proof = (startupProof.replacement = {
    layerOn: performance.now(),
    workerBounds,
    workerBoxes,
    raycastDiagnostic: { skipped: skipFixtureRaycasts, calls: 0 },
    beforeLoad: {
      heap: performance.memory?.usedJSHeapSize,
      geometries: scene.renderer.info.memory.geometries,
      textures: scene.renderer.info.memory.textures
    },
    tiles: [],
    frames: [],
    events: [],
    parentChildren,
    demandParent,
    parentSwaps: []
  });
  performance.mark('living-layer-on', { startTime: proof.layerOn });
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
  let activeCamera = camera;
  const pose = () => {
    scene.camera.position.fromArray(activeCamera.position);
    scene.camera.lookAt(...activeCamera.target);
  };
  let running = true;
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
      parentVisible: group.visible && parents.some((m) => m?.visible),
      visibleParents: group.visible
        ? parents.filter((m) => m?.visible).length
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
        worker.postMessage({ format: payloadFormat, workerBounds, buffer }, [buffer]);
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
    if (workerBounds) {
      geometry.boundingSphere = new T.Sphere(
        new T.Vector3(...decoded.bounds.center), decoded.bounds.radius
      );
    }
    if (workerBoxes) {
      geometry.boundingBox = new T.Box3(
        new T.Vector3(...decoded.bounds.min), new T.Vector3(...decoded.bounds.max)
      );
    }
    const mesh = new T.Mesh(geometry, materials);
    // Diagnostic only: leaves rendering intact but removes fixture hit testing.
    // This run cannot establish navigation correctness or production task parity.
    if (skipFixtureRaycasts) {
      mesh.raycast = () => { proof.raycastDiagnostic.calls++; };
    }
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
  // The server delays child 3 by 2500 ms. Refine only complete parent regions.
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
  // until its requested children are resident. Default demand is the full window.
  const requestedChildren =
    demandParent === null
      ? Array.from({ length: proof.childCount }, (_, i) => i)
      : parentChildren[demandParent];
  proof.requestedChildren = requestedChildren;
  proof.requestedDetailFraction = requestedChildren.length / proof.childCount;
  const results = new Array(proof.childCount);
  let next = 0;
  await Promise.all(
    Array.from({ length: 4 }, async () => {
      while (next < requestedChildren.length && !abort.signal.aborted) {
        const index = requestedChildren[next++];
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
                  parents[parentIndex] = null;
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
        if (!parentChildren) {
          parents.forEach((m) => {
            m.visible = false;
          });
        }
        swapped = true;
        proof.swap = performance.now();
        resolve();
      })
    );
  }
  if (swapped) {
    if (!parentChildren) {
      parents.forEach(dispose);
      parents = [];
    }
  }
  await new Promise((resolve) => setTimeout(resolve, proof.hidden ? 0 : 2500));
  if (closeView && swapped) {
    // Supplemental nearby-detail observation after the complete overview hold.
    // Full bounded payload remains loaded; this is not coverage or demand proof.
    activeCamera = { position: [-600, 800, 600], target: [0, 0, 0] };
    proof.closeView = { ...activeCamera, started: performance.now() };
    pose();
    await new Promise((resolve) => setTimeout(resolve, 2500));
    proof.closeView.ended = performance.now();
    activeCamera = camera;
    pose();
  }
  if (evictReenter) {
    // Explicit local demand transition, not a camera scheduler or cache policy.
    proof.evictionRequested = performance.now();
    parents[demandParent] = await load(parentNames[demandParent]);
    await new Promise((resolve) =>
      requestAnimationFrame(() => {
        parents[demandParent].visible = true;
        children.forEach(dispose);
        children = [];
        results.length = 0;
        proof.evicted = performance.now();
        resolve();
      })
    );
    await new Promise((resolve) => setTimeout(resolve, 1500));
    proof.afterEviction = {
      time: performance.now(),
      heap: performance.memory?.usedJSHeapSize,
      geometries: scene.renderer.info.memory.geometries
    };
    proof.reentryRequested = performance.now();
    next = 0;
    await Promise.all(
      Array.from({ length: 4 }, async () => {
        while (next < requestedChildren.length) {
          const index = requestedChildren[next++];
          const mesh = await load('boston-replacement-' + index);
          mesh.userData.childIndex = index;
          children.push(mesh);
        }
      })
    );
    await new Promise((resolve) =>
      requestAnimationFrame(() => {
        children.forEach((m) => {
          m.visible = true;
        });
        dispose(parents[demandParent]);
        parents[demandParent] = null;
        proof.reentered = performance.now();
        resolve();
      })
    );
    await new Promise((resolve) => setTimeout(resolve, 2500));
  }
  proof.beforeUnload = {
    time: performance.now(),
    textures: scene.renderer.info.memory.textures,
    geometries: scene.renderer.info.memory.geometries,
    heap: performance.memory?.usedJSHeapSize
  };
  children.forEach(dispose);
  parents.filter(Boolean).forEach(dispose);
  parents = [];
  children = [];
  results.length = 0;
  proof.retainedMeshReferencesAfterUnload = 0;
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
