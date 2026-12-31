// Sky colors adapted from Living Boston engine/sky.ts (MIT, see
// LIVING-BOSTON-LICENSE.txt). Use the editor's actual light, not a second
// ephemeris or a stored direction that would miss SunDial drag previews.
import { bostonTime, foliageAtDate, smooth } from './solar.js';

const seasons = {
  auto: foliageAtDate(bostonTime(Date.now())),
  winter: [0, 1, 0, 0.15],
  spring: [0.7, 0, 1, 0.9],
  summer: [1, 0, 0, 1],
  autumn: [0.95, 1, 0, 0.8]
};
const sky = [
  [
    -20,
    [0, 0, 0],
    [0.014, 0.021, 0.042],
    [0.016, 0.014, 0.016],
    [0.02, 0.026, 0.046],
    [0.004, 0.008, 0.02]
  ],
  [
    -11,
    [0, 0, 0],
    [0.024, 0.035, 0.07],
    [0.024, 0.023, 0.032],
    [0.06, 0.064, 0.115],
    [0.012, 0.022, 0.058]
  ],
  [
    -5,
    [0.1, 0.055, 0.07],
    [0.085, 0.115, 0.215],
    [0.05, 0.043, 0.055],
    [0.46, 0.27, 0.25],
    [0.05, 0.09, 0.22]
  ],
  [
    -0.5,
    [2.1, 0.86, 0.36],
    [0.12, 0.165, 0.3],
    [0.12, 0.085, 0.075],
    [0.95, 0.5, 0.3],
    [0.11, 0.2, 0.44]
  ],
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
  while (i < sky.length - 1 && angle > sky[i][0]) i++;
  const low = sky[i - 1];
  const high = sky[i];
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
  const twilight = 0.34 * smooth(9, 1, angle) * smooth(-12, -4, angle);
  u.uFogCol.value.lerp(u.uZenith.value, 0.28 + twilight);
  if (cloudy) {
    tint(u.uSunCol.value, cover * 0.8, 0.6 / 2.2);
    tint(u.uSkyCol.value, cover * 0.75, 1 + cover * 0.5);
    tint(u.uGndCol.value, cover * 0.6, 1 + cover * 0.25);
    tint(u.uHorizon.value, cover * 0.85, 1 - cover * 0.2);
    tint(u.uZenith.value, cover * 0.85, 1 + cover * 0.2);
  }
  u.uNight.value = smooth(0, -10, angle);
  u.uExposure.value =
    1.16 +
    0.55 * (1 - smooth(2, 30, angle)) +
    0.2 * u.uNight.value +
    0.3 * smooth(-6, 1, angle) * (1 - smooth(6, 18, angle));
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
  const clock = settings.solar?.[night ? 'night' : 'day'];
  // The Night preset has no negative dial elevations. Use the applied
  // altitude for sky colour and twilight without moving the scene light.
  const angle = night ? (clock?.altitude ?? -20) : elevation;
  palette(u, angle, cloudy);
  const moon = night && clock?.moon;
  if (moon) u.uMoonDir.value.fromArray(moon.direction);
  u.uMoon.value = moon ? moon.intensity : 0;
  u.uFogDen.value = fog ? 0.00048 : 0.000016;
  u.uHaze.value = fog ? 0.68 : 0;
  u.uCloud.value = cloudy ? 0.9 : 0.3;
  u.uHour.value = night
    ? 21
    : preset === 'sunny-morning'
      ? 9
      : preset.endsWith('afternoon')
        ? 16
        : 12;
  // A time is a shortcut for setting the shared scene sun. Once the dial
  // moves independently or resets, use the preset's representative hour.
  if (
    clock &&
    (night ||
      (env?.data.sunCustom &&
        env.data.sunAzimuth === clock.azimuth &&
        env.data.sunElevation === clock.elevation))
  ) {
    u.uHour.value = clock.hour;
  }
  u.uLamps.value = night && display.lights ? smooth(3.5, -3.5, angle) : 0;
  u.uShadowOn.value = Number(display.shadows && !night && !fog);
  u.uPlain.value = Number(!display.facades);
  u.uTrafficOn.value = Number(display.traffic);
  const [leaf, autumn, spring, grass] =
    season === 'auto' && clock?.foliage ? clock.foliage : seasons[season];
  u.uLeaf.value = leaf;
  u.uAutumn.value = autumn;
  u.uSpring.value = spring;
  u.uGrass.value = grass;
  u.uSnow.value = Number(surface === 'snow');
  u.uWet.value = Number(surface === 'wet');
}
