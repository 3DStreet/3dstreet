// Solar position adapted from Living Boston engine/sky.ts (MIT).
// See LIVING-BOSTON-LICENSE.txt. Angles use the editor's compass convention.
const radians = Math.PI / 180;

export function sunAtTime(ms, latitude, longitude) {
  const days = ms / 86400000 - 10957.5;
  const anomaly = (357.529 + 0.98560028 * days) * radians;
  const meanLongitude = 280.459 + 0.98564736 * days;
  const lambda =
    (meanLongitude + 1.915 * Math.sin(anomaly) + 0.02 * Math.sin(2 * anomaly)) *
    radians;
  const tilt = (23.439 - 0.00000036 * days) * radians;
  const rightAscension = Math.atan2(
    Math.sin(lambda) * Math.cos(tilt),
    Math.cos(lambda)
  );
  const declination = Math.asin(Math.sin(tilt) * Math.sin(lambda));
  const sidereal =
    ((18.697374558 + 24.06570982441908 * days) * 15 + longitude) * radians;
  const hourAngle = sidereal - rightAscension;
  const phi = latitude * radians;
  const elevation = Math.asin(
    Math.sin(phi) * Math.sin(declination) +
      Math.cos(phi) * Math.cos(declination) * Math.cos(hourAngle)
  );
  const azimuth = Math.atan2(
    -Math.sin(hourAngle),
    Math.tan(declination) * Math.cos(phi) - Math.sin(phi) * Math.cos(hourAngle)
  );
  return {
    azimuth: (azimuth / radians + 360) % 360,
    elevation: elevation / radians
  };
}

const formatter = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/New_York',
  hourCycle: 'h23',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit'
});
export function bostonTime(ms) {
  const parts = Object.fromEntries(
    formatter.formatToParts(ms).map(({ type, value }) => [type, value])
  );
  return (
    parts.year +
    '-' +
    parts.month +
    '-' +
    parts.day +
    'T' +
    parts.hour +
    ':' +
    parts.minute
  );
}

// datetime-local has no zone. Check the offsets on either side of a DST
// change. Skip nonexistent spring times and prefer the first fall occurrence.
export function bostonInstant(value) {
  if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(value)) return null;
  const local = Date.parse(value + 'Z');
  if (!Number.isFinite(local)) return null;
  for (const sample of [local - 86400000, local + 86400000]) {
    const utc = local + sample - Date.parse(bostonTime(sample) + 'Z');
    if (Number.isFinite(utc) && bostonTime(utc) === value) return utc;
  }
  return null;
}
