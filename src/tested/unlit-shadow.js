/**
 * How much a full shadow darkens a photographic (unlit) surface by default. The
 * photo's own shadows are partly lit by sky light, so a black shadow would read
 * as a hole. Apart from flat-shadow.js, which registers a shader on import, so
 * that editor code can use the number without A-Frame.
 */
export const DEFAULT_UNLIT_SHADOW_STRENGTH = 0.75;
