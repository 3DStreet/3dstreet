// ADD keeps coarse content resident and lets the renderer request only
// in-frustum children. Replace as a unit, including after a camera change.
export function refine(parent, visible, frame) {
  const mesh = parent.engineData?.scene;
  if (!mesh) return;
  const wanted = parent.children.filter(
    (c) =>
      c.traversal?.lastFrameVisited === frame &&
      c.traversal.inFrustum &&
      c.traversal.used
  );
  const complete = wanted.length > 0 && wanted.every((c) => visible.has(c));
  mesh.visible = !complete;
  for (const child of parent.children) {
    if (child.engineData?.scene) child.engineData.scene.visible = complete;
  }
}
