/**
 * A-Frame splits a component string at every `;` outside `url(…)`, so a saved
 * `src: data:image/png;base64,…` loads as just `data:image/png` and the image
 * is lost. Wrap such values so they load whole; A-Frame removes the `url()`.
 */
const BARE_DATA_URI =
  /((?:^|;)\s*[\w-]+:\s*)(data:image\/[\w.+-]+;base64,[A-Za-z0-9+/=]+)/g;

export function wrapDataUris(value) {
  return typeof value === 'string' && value.includes('data:image/')
    ? value.replace(BARE_DATA_URI, '$1url($2)')
    : value;
}
