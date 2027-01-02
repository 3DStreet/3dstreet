import { createStore } from 'zustand/vanilla';

// Per-device rendering preferences. Weather previews stay in memory, while
// the scene's saved preset and sun continue to belong to street-environment.
export const CITY_DEFAULTS = Object.freeze({
  buildings: true,
  facades: true,
  trees: true,
  labels: true,
  shadows: true,
  fineShadows: true,
  occlusion: true,
  reflections: true,
  skyline: false,
  depthOfField: false,
  bloom: false,
  sharpen: false,
  lights: true,
  wind: false,
  traffic: false
});

// A single action to get the full static view. Continuous redraw is an
// independent choice even on devices that can handle the extra detail.
export function fullDetail(display) {
  return {
    ...CITY_DEFAULTS,
    skyline: true,
    depthOfField: true,
    bloom: true,
    sharpen: true,
    wind: display.wind,
    traffic: display.traffic
  };
}
const key = '3dstreet-living-display';
export function displayOptions(values) {
  return Object.fromEntries(
    Object.entries(CITY_DEFAULTS).map(([name, fallback]) => [
      name,
      typeof values?.[name] === 'boolean' ? values[name] : fallback
    ])
  );
}
function load() {
  try {
    return displayOptions(JSON.parse(localStorage.getItem(key)));
  } catch {
    return CITY_DEFAULTS;
  }
}
export const citySettings = createStore(() => ({
  active: false,
  // `{ name, timeZone }` of the city on screen.
  city: null,
  built: null,
  origin: null,
  solar: {},
  display: load(),
  season: 'auto',
  surface: 'dry'
}));
export function setDisplay(values) {
  const display = displayOptions(values);
  citySettings.setState({ display });
  try {
    localStorage.setItem(key, JSON.stringify(display));
  } catch {
    // A blocked storage write still leaves a working session preference.
  }
}
export function wantsTile(uri, { display }, night) {
  if (/^[blm]\//.test(uri)) return display.buildings;
  // The canopy tile also contains surveyed street lamp positions.
  if (uri?.startsWith('t/')) return display.trees || (night && display.lights);
  return true;
}

// Living uses the same auto footprints as the street inspector. Arbitrary
// flattening solids and polygon outlines still require the Google renderer.
export function isStreetFootprint(component) {
  return (
    component?.data.mode === 'auto' &&
    (component.el.hasAttribute('managed-street') ||
      component.el.hasAttribute('managed-intersection'))
  );
}
