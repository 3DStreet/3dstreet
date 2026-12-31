// Daylight colors adapted from Living Boston engine/sky.ts (MIT, see
// LIVING-BOSTON-LICENSE.txt). Use the editor's actual light, not a second
// ephemeris or a stored direction that would miss SunDial drag previews.
const seasons = {
  winter: [0, 1, 0, 0.15],
  spring: [0.7, 0, 1, 0.9],
  summer: [1, 0, 0, 1],
  autumn: [0.95, 1, 0, 0.8]
};
const daylight = [
  [
    4,
    [4.2, 2.05, 0.92],
    [0.185, 0.235, 0.295],
    [0.185, 0.135, 0.1],
    [0.98, 0.7, 0.49],
    [0.22, 0.36, 0.58]
  ],
  [
    12,
    [3.5, 2.45, 1.55],
    [0.31, 0.37, 0.46],
    [0.22, 0.19, 0.17],
    [0.9, 0.8, 0.68],
    [0.28, 0.47, 0.7]
  ],
  [
    28,
    [2.95, 2.48, 1.92],
    [0.38, 0.46, 0.56],
    [0.27, 0.245, 0.215],
    [0.8, 0.85, 0.88],
    [0.28, 0.51, 0.77]
  ],
  [
    60,
    [2.7, 2.46, 2.1],
    [0.45, 0.55, 0.66],
    [0.3, 0.28, 0.25],
    [0.78, 0.86, 0.92],
    [0.26, 0.5, 0.78]
  ]
];
function smooth(a, b, x) {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

function tint(color, amount, gain) {
  const l = color.x * 0.3 + color.y * 0.59 + color.z * 0.11;
  const k = 1 - amount;
  color
    .set(
      k * color.x + amount * l * 0.96,
      k * color.y + amount * l,
      k * color.z + amount * l * 1.05
    )
    .multiplyScalar(gain);
}

function palette(u, angle, cloudy) {
  let i = 1;
  while (i < daylight.length - 1 && angle > daylight[i][0]) i++;
  const low = daylight[i - 1];
  const high = daylight[i];
  const t = Math.max(0, Math.min(1, (angle - low[0]) / (high[0] - low[0])));
  [u.uSunCol, u.uSkyCol, u.uGndCol, u.uHorizon, u.uZenith].forEach(
    ({ value }, j) => {
      const a = low[j + 1];
      const b = high[j + 1];
      value.set(
        a[0] + (b[0] - a[0]) * t,
        a[1] + (b[1] - a[1]) * t,
        a[2] + (b[2] - a[2]) * t
      );
    }
  );
  // Retain the cloudy presets' direct-light ratio while diffusing skylight.
  const cover = cloudy ? (1 - 0.6 / 2.2) / 0.86 : 0;
  u.uFogCol.value.copy(u.uHorizon.value);
  tint(u.uFogCol.value, cover * 0.8 + 0.1, 0.92 - cover * 0.12);
  u.uFogCol.value.lerp(u.uZenith.value, 0.28);
  if (cloudy) {
    tint(u.uSunCol.value, cover * 0.8, 0.6 / 2.2);
    tint(u.uSkyCol.value, cover * 0.75, 1 + cover * 0.5);
    tint(u.uGndCol.value, cover * 0.6, 1 + cover * 0.25);
    tint(u.uHorizon.value, cover * 0.85, 1 - cover * 0.2);
    tint(u.uZenith.value, cover * 0.85, 1 + cover * 0.2);
  }
  u.uExposure.value =
    1.16 + 0.55 * (1 - smooth(2, 30, angle)) + 0.3 * (1 - smooth(6, 18, angle));
}

export function syncEnvironment(u, env, settings) {
  const { display, surface, season } = settings;
  const preset = env?.data.preset || 'day';
  const night = preset === 'night';
  const fog = preset === 'foggy';
  const cloudy = fog || preset.startsWith('cloudy');
  const light = env?.light2;
  // The directional light inside this entity moves with shadow-follow.
  // Its parent stays at the sun's world direction, including live previews.
  if (light) light.object3D.getWorldPosition(u.uSunDir.value);
  else u.uSunDir.value.set(-40, 56, -43);
  u.uSunDir.value.transformDirection(u.toCity.value);
  const elevation = (Math.asin(u.uSunDir.value.y) * 180) / Math.PI;
  if (night) {
    u.uSunCol.value.set(0.035, 0.04, 0.065);
    u.uSkyCol.value.set(0.035, 0.046, 0.087);
    u.uGndCol.value.set(0.026, 0.022, 0.03);
    u.uHorizon.value.set(0.065, 0.074, 0.123);
    u.uZenith.value.set(0.01, 0.018, 0.046);
    u.uFogCol.value.copy(u.uHorizon.value).lerp(u.uZenith.value, 0.28);
    u.uExposure.value = 1.91;
  } else {
    palette(u, elevation, cloudy);
  }
  u.uFogDen.value = fog ? 0.00048 : 0.000016;
  u.uHaze.value = fog ? 0.68 : 0;
  u.uCloud.value = cloudy ? 0.9 : 0.3;
  u.uNight.value = Number(night);
  u.uHour.value = night
    ? 21
    : preset === 'sunny-morning'
      ? 9
      : preset.endsWith('afternoon')
        ? 16
        : 12;
  // A time is a shortcut for setting the shared scene sun. Once the dial
  // moves independently or resets, use the preset's representative hour.
  const clock = settings.solar?.[night ? 'night' : 'day'];
  if (
    clock &&
    (night ||
      (env?.data.sunCustom &&
        env.data.sunAzimuth === clock.azimuth &&
        env.data.sunElevation === clock.elevation))
  ) {
    u.uHour.value = clock.hour;
  }
  u.uLamps.value = Number(night && display.lights);
  u.uShadowOn.value = Number(display.shadows && !night && !fog);
  u.uPlain.value = Number(!display.facades);
  u.uTrafficOn.value = Number(display.traffic);
  const [leaf, autumn, spring, grass] = seasons[season];
  u.uLeaf.value = leaf;
  u.uAutumn.value = autumn;
  u.uSpring.value = spring;
  u.uGrass.value = grass;
  u.uSnow.value = Number(surface === 'snow');
  u.uWet.value = Number(surface === 'wet');
}
