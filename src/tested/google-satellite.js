const api = 'https://tile.googleapis.com';

async function request(url, options) {
  const response = await fetch(url, options);
  if (!response.ok) {
    const error = new Error('Google Maps HTTP ' + response.status);
    error.status = response.status;
    throw error;
  }
  return response.json();
}

// Google sessions are temporary. Keep the token out of saved scene data.
export async function googleSatellite(data, signal) {
  const { latitude, longitude, urlTemplate } = data;
  const key = new URL(urlTemplate).searchParams.get('key');
  const { session, expiry } = await request(
    api + '/v1/createSession?' + new URLSearchParams({ key }),
    {
      method: 'POST',
      signal,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        mapType: 'satellite',
        language: 'en-US',
        region: 'US'
      })
    }
  );
  if (!session) throw new Error('Missing Google Maps session');
  // Probe coverage around the street anchor before requesting fine detail.
  const params = new URLSearchParams({
    session,
    key,
    zoom: data.maxLevel,
    north: Math.min(90, latitude + 0.005),
    south: Math.max(-90, latitude - 0.005),
    east: Math.min(180, longitude + 0.005),
    west: Math.max(-180, longitude - 0.005)
  });
  const { copyright, maxZoomRects = [] } = await request(
    api + '/tile/v1/viewport?' + params,
    { signal }
  );
  const levels = maxZoomRects
    .filter(
      (r) =>
        latitude >= r.south &&
        latitude <= r.north &&
        (r.west <= r.east
          ? longitude >= r.west && longitude <= r.east
          : longitude >= r.west || longitude <= r.east)
    )
    .map((r) => r.maxZoom);
  return {
    urlTemplate: urlTemplate.replace('{session}', encodeURIComponent(session)),
    maxLevel: Math.min(
      data.maxLevel,
      levels.length ? Math.max(...levels) : data.maxLevel
    ),
    attribution: ['Google Maps', copyright].filter(Boolean).join(' · '),
    expiry: Number(expiry) * 1000
  };
}
