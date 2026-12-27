// Normalized device coordinates (-1..1, y up) to the client coordinates the
// canvas's bounding rect is measured in. The inverse of the conversion in
// `pickSurface.js`, so a point known as NDC can be handed to a pick that takes
// client pixels.

/** Client x for a normalized device x, on a canvas with `rect`. */
export function clientXFromNormalized(rect, normalizedX) {
  return rect.left + ((normalizedX + 1) / 2) * rect.width;
}

/** Client y for a normalized device y, on a canvas with `rect`. */
export function clientYFromNormalized(rect, normalizedY) {
  return rect.top + ((1 - normalizedY) / 2) * rect.height;
}
