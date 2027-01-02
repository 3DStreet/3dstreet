// Solar, lunar and seasonal calculations adapted from Living Boston
// engine/sky.ts (MIT).
// See LIVING-BOSTON-LICENSE.txt. Angles use the editor's compass convention.
const radians = Math.PI / 180;

export function smooth(a, b, x) {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

// Takes the city's own calendar day, even after UTC midnight. Calculated when a
// time is applied, never in the renderer's frame loop.
export function foliageAtDate(local) {
  const day =
    (Date.parse(local.slice(0, 10)) -
      Date.parse(local.slice(0, 4) + '-01-01')) /
      86400000 +
    1;
  return [
    Math.min(smooth(108, 140, day), 1 - smooth(298, 332, day)),
    smooth(262, 292, day),
    smooth(104, 118, day) * (1 - smooth(125, 148, day)),
    Math.min(smooth(88, 122, day), 1 - 0.85 * smooth(305, 345, day))
  ];
}

export function sunAtTime(ms, latitude, longitude) {
  const days = ms / 86400000 - 10957.5;
  const anomaly = (357.529 + 0.98560028 * days) * radians;
  const meanLongitude = 280.459 + 0.98564736 * days;
  const lambda =
    (meanLongitude + 1.915 * Math.sin(anomaly) + 0.02 * Math.sin(2 * anomaly)) *
    radians;
  const tilt = (23.439 - 0.00000036 * days) * radians;
  const sidereal =
    ((18.697374558 + 24.06570982441908 * days) * 15 + longitude) * radians;
  const phi = latitude * radians;
  function horizontal(lon, lat) {
    const rightAscension = Math.atan2(
      Math.sin(lon) * Math.cos(tilt) - Math.tan(lat) * Math.sin(tilt),
      Math.cos(lon)
    );
    const declination = Math.asin(
      Math.sin(lat) * Math.cos(tilt) +
        Math.cos(lat) * Math.sin(tilt) * Math.sin(lon)
    );
    const hourAngle = sidereal - rightAscension;
    const elevation = Math.asin(
      Math.sin(phi) * Math.sin(declination) +
        Math.cos(phi) * Math.cos(declination) * Math.cos(hourAngle)
    );
    const azimuth = Math.atan2(
      -Math.sin(hourAngle),
      Math.tan(declination) * Math.cos(phi) -
        Math.sin(phi) * Math.cos(hourAngle)
    );
    return { azimuth, elevation };
  }
  const { azimuth, elevation } = horizontal(lambda, 0);
  const meanMoon = 218.316 + 13.176396 * days;
  const moonAnomaly = (134.963 + 13.064993 * days) * radians;
  const moonLongitude = (meanMoon + 6.289 * Math.sin(moonAnomaly)) * radians;
  const moonLatitude =
    5.128 * Math.sin((93.272 + 13.22935 * days) * radians) * radians;
  const moon = horizontal(moonLongitude, moonLatitude);
  const lit = (1 - Math.cos(moonLongitude - lambda)) / 2;
  return {
    azimuth: (azimuth / radians + 360) % 360,
    elevation: elevation / radians,
    moon: {
      direction: [
        Math.cos(moon.elevation) * Math.sin(moon.azimuth),
        Math.sin(moon.elevation),
        -Math.cos(moon.elevation) * Math.cos(moon.azimuth)
      ],
      intensity:
        smooth(-2, 12, moon.elevation / radians) *
        lit *
        (1 - smooth(-4, 10, elevation / radians))
    }
  };
}

const formatters = new Map();
function formatter(timeZone) {
  let format = formatters.get(timeZone);
  if (!format) {
    format = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit'
    });
    formatters.set(timeZone, format);
  }
  return format;
}
/** An instant as the city's own clock shows it, like a datetime-local value. */
export function cityTime(ms, timeZone) {
  const { year, month, day, hour, minute } = Object.fromEntries(
    formatter(timeZone)
      .formatToParts(ms)
      .map(({ type, value }) => [type, value])
  );
  return `${year}-${month}-${day}T${hour}:${minute}`;
}

// datetime-local has no zone. Check the offsets on either side of a DST
// change. Skip nonexistent spring times and prefer the first fall occurrence.
export function cityInstant(value, timeZone) {
  if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(value)) return null;
  const local = Date.parse(value + 'Z');
  if (!Number.isFinite(local)) return null;
  for (const sample of [local - 86400000, local + 86400000]) {
    const utc = local + sample - Date.parse(cityTime(sample, timeZone) + 'Z');
    if (Number.isFinite(utc) && cityTime(utc, timeZone) === value) return utc;
  }
  return null;
}
