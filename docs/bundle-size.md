# Bundle size: what loads first, what loads later

`dist/aframe-street-component.js` is everything the page downloads before it can
show the editor. The production build fails when it passes the budget in
`rspack.prod.config.js` (3 MiB, #2314). Check it with `npm run dist`.

Before raising the budget, ask whether the first screen shows the thing that was
added. If not, load it later, in one of these ways:

| What                                   | Use                                                      | Loads                                               |
| -------------------------------------- | -------------------------------------------------------- | --------------------------------------------------- |
| A side panel that is always mounted    | `lazyPart` (`src/editor/components/lazyPart.jsx`)        | right after the first render, retried if it fails   |
| A modal                                | `LoadOnOpen` or `lazyOrReload` (`modals/LoadOnOpen/`)    | when it first opens                                 |
| Something likely to be opened soon     | also `preloadWhenIdle` in `Main.jsx`                     | when the editor has been idle for a few seconds     |
| A library or a table one function uses | `await import(...)` in that function                     | on the first call                                   |
| An A-Frame component                   | `import()` it before setting its attribute on any entity | on first use (`loadThenApplyMapType`, `street-geo`) |

A click must be answered at once, before the code arrives. `LoadOnOpen` shows a
window meanwhile: a plain one, or pass a `skeleton` shaped like the modal. With
`lazyOrReload`, give the `Suspense` around it a fallback that shows something.

Never bare `React.lazy`: a tab left open across a deploy can fail to load a
chunk, and the uncaught error replaces the whole editor.

## Tabs left open across a deploy

Chunk names contain a hash of their content, so an old page never runs a chunk
from a newer build. With fixed names it did, and the chunk failed on modules the
old page doesn't have. `npm run prefirebase` keeps chunks from earlier builds in
`public/dist` for 14 days, so the old page usually still finds its own. That
folder is local: after a deploy from another machine or a fresh checkout, the old
page gets the "save your work, then reload" message instead.

## Things that are easy to undo by accident

- **Analytics.** `import posthog from 'posthog-js'` resolves to
  `src/shims/posthog.js` in the built apps: a queue that loads the library and
  replays what was called before it arrived. It has only the methods the apps
  use, all without a return value; add a method there before calling a new one.
- **Texts.** Only the user's language is downloaded, and English is never a
  catalog: it comes from each message's `defaultMessage`. Don't import
  `locales/en.json`, and read other catalogs through `loadMessages`.
- **Base map components** (`google-maps-aerial`, `tiled-basemap`,
  `osm-buildings`, `osm-streets`) are registered only once `street-geo` has
  loaded `map-tile-layers.js`. Look them up with `?.`. While that download runs,
  `street-geo` has `loadingMapLayers` set, which `mapReadiness.js` reports as
  not ready.
- **`re2js`** is aliased to a stub (`src/shims/re2js.js`): Firestore needs it
  only for pipeline queries, which we don't use.
- **CSS source maps** are off in the css-loader options. Left on, they put the
  whole SCSS source inside the JS.
- **`@shared/assets`** modules are marked free of side effects in the rspack
  configs, so importing the assets service doesn't pull in the gallery. Don't
  give a module there work to do on import.

## Finding what is big

Attribute the bytes of the built file to their sources through its source map
(`dist/aframe-street-component.js.map`), with any source map explorer. JSON and
inlined SVGs have no mappings, so they show up under the module before them.
