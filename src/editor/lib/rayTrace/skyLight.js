/**
 * The light of a ray traced render as one HDR equirectangular map: the
 * scene's sky image plus a sun disk bright enough to cast shadows.
 *
 * The viewport lights the scene with a flat ambient light, a point-like
 * directional light and the SDR sky image, whose sun is clipped to white. A
 * path tracer importance-samples an HDR map, so putting the sun in the map
 * gives penumbrae and sky-coloured shadows without a separate light.
 *
 * Direction → pixel is three's equirect convention: u = atan2(z, x) / 2π + ½,
 * v = up. Rows run bottom to top, as a DataTexture with flipY off wants.
 */
import * as THREE from 'three';

export const SKY_LIGHT_WIDTH = 1024;
export const SKY_LIGHT_HEIGHT = 512;

const LUMA = [0.2126, 0.7152, 0.0722];

const srgbToLinear = (c) =>
  c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;

/**
 * Colour of sunlight at `elevation` degrees, normalized to luminance 1:
 * near white overhead, orange at the horizon.
 */
export function sunColor(elevation, warmth = 1) {
  const low = Math.exp(-Math.max(0, elevation) / 14) * warmth;
  const rgb = [
    1,
    1 - 0.07 * warmth - 0.42 * low,
    1 - 0.16 * warmth - 0.7 * low
  ];
  const luma = rgb.reduce((sum, c, i) => sum + c * LUMA[i], 0);
  return rgb.map((c) => c / luma);
}

/**
 * The scene's sun: its brightest directional light. The direction comes from
 * the light and its target together, because the shadow follow system moves
 * both with the camera.
 * @returns {{direction: THREE.Vector3, intensity: number}|null} direction
 *   points at the sun; null when no light casts shadows (fog)
 */
export function findSun(scene) {
  let sun = null;
  scene.traverseVisible((node) => {
    if (!node.isDirectionalLight || !node.castShadow) return;
    if (!(node.intensity > 0) || node.intensity <= (sun?.intensity ?? 0)) {
      return;
    }
    const direction = new THREE.Vector3()
      .setFromMatrixPosition(node.matrixWorld)
      .sub(new THREE.Vector3().setFromMatrixPosition(node.target.matrixWorld));
    if (direction.lengthSq() < 1e-9) return;
    sun = { direction: direction.normalize(), intensity: node.intensity };
  });
  return sun;
}

/** An sRGB sky image's pixels at `width` x `height`, top row first, or null. */
export function readSkyPixels(texture, width, height) {
  const image = texture?.image;
  if (!image?.width || image.data) return null;
  try {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(image, 0, 0, width, height);
    return ctx.getImageData(0, 0, width, height).data;
  } catch (error) {
    // A cross-origin image without CORS headers taints the canvas.
    console.warn('ray trace: sky image is unreadable, using plain sky:', error);
    return null;
  }
}

/**
 * @param {Object} options
 * @param {Uint8ClampedArray|null} options.pixels - sRGB RGBA, top row first;
 *   null uses a plain blue-grey sky
 * @param {number} [options.rotationY] - scene.environmentRotation.y
 * @param {{direction: THREE.Vector3, intensity: number}|null} options.sun
 * @param {Object} options.look - see look.js
 * @returns {{data: Float32Array, width: number, height: number,
 *   sunIrradiance: number, skyIrradiance: number}} irradiances are
 *   luminances on level ground
 */
export function buildSkyLight({
  pixels,
  rotationY = 0,
  sun,
  look,
  width = SKY_LIGHT_WIDTH,
  height = SKY_LIGHT_HEIGHT
}) {
  const data = new Float32Array(width * height * 4);
  const lut = Float32Array.from({ length: 256 }, (_, i) =>
    srgbToLinear(i / 255)
  );
  const shift = Math.round((rotationY / (2 * Math.PI)) * width);
  const texelAngles = ((2 * Math.PI) / width) * (Math.PI / height);
  let skyIrradiance = 0;

  for (let y = 0; y < height; y++) {
    const elevation = ((y + 0.5) / height - 0.5) * Math.PI;
    const weight =
      Math.max(0, Math.sin(elevation)) * Math.cos(elevation) * texelAngles;
    const srcRow = (height - 1 - y) * width;
    for (let x = 0; x < width; x++) {
      const out = (y * width + x) * 4;
      const src = (srcRow + ((((x + shift) % width) + width) % width)) * 4;
      const r = pixels ? lut[pixels[src]] : 0.32;
      const g = pixels ? lut[pixels[src + 1]] : 0.42;
      const b = pixels ? lut[pixels[src + 2]] : 0.55;
      const gray = r * LUMA[0] + g * LUMA[1] + b * LUMA[2];
      const tint = (c) =>
        (gray + (c - gray) * look.skySaturation) * look.skyStrength;
      data[out] = tint(r);
      data[out + 1] = tint(g);
      data[out + 2] = tint(b);
      data[out + 3] = 1;
      skyIrradiance += gray * look.skyStrength * weight;
    }
  }

  let sunIrradiance = 0;
  if (sun) {
    const { direction, intensity } = sun;
    const elevation = Math.asin(THREE.MathUtils.clamp(direction.y, -1, 1));
    const color = sunColor(THREE.MathUtils.radToDeg(elevation), look.sunWarmth);
    const normalIrradiance = intensity * look.sunStrength;
    sunIrradiance = normalIrradiance * Math.max(0, direction.y);
    addSunDisk(data, width, height, direction, look.sunRadius, (w) =>
      color.map((c) => c * normalIrradiance * w)
    );
  }
  return { data, width, height, sunIrradiance, skyIrradiance };
}

/**
 * Add a disk around `direction` to the map. `radianceFor(w)` gets the
 * radiance weight that makes the disk's irradiance on a surface facing it 1.
 */
function addSunDisk(data, width, height, direction, radiusDeg, radianceFor) {
  // Never narrower than the map can hold.
  const radius = Math.max(
    THREE.MathUtils.degToRad(radiusDeg),
    (1.5 * Math.PI) / height
  );
  const feather = Math.PI / height;
  const texels = [];
  let total = 0;
  for (let y = 0; y < height; y++) {
    const elevation = ((y + 0.5) / height - 0.5) * Math.PI;
    if (Math.abs(elevation - Math.asin(direction.y)) > radius + feather) {
      continue;
    }
    const cos = Math.cos(elevation);
    const solidAngle = ((2 * Math.PI) / width) * (Math.PI / height) * cos;
    for (let x = 0; x < width; x++) {
      const azimuth = ((x + 0.5) / width - 0.5) * 2 * Math.PI;
      const dot =
        cos * Math.cos(azimuth) * direction.x +
        Math.sin(elevation) * direction.y +
        cos * Math.sin(azimuth) * direction.z;
      const angle = Math.acos(Math.min(1, dot));
      const cover = THREE.MathUtils.clamp(
        (radius - angle) / feather + 0.5,
        0,
        1
      );
      if (cover <= 0) continue;
      texels.push([(y * width + x) * 4, cover]);
      total += cover * solidAngle;
    }
  }
  for (const [index, cover] of texels) {
    const rgb = radianceFor(cover / total);
    for (let c = 0; c < 3; c++) data[index + c] += rgb[c];
  }
}

/**
 * Exposure that puts mid-toned ground at a set brightness, part-way
 * (`look.autoExposure`) so that night still reads darker than noon.
 */
export function exposureFor({ sunIrradiance, skyIrradiance }, look) {
  const level = Math.max(1e-3, (sunIrradiance + skyIrradiance) / Math.PI);
  return look.exposure * Math.pow(level, -look.autoExposure);
}

/**
 * Radiance of white in a photographic surface (3D Tiles, placed images). By
 * day it is shown exactly as it is; when the scene is lit less, less.
 */
export function photoGainFor(light, look) {
  const exposure = exposureFor(light, look);
  const white =
    (exposure * (light.sunIrradiance + light.skyIrradiance)) / Math.PI;
  return Math.min(1, white / look.photoWhite) / exposure;
}
