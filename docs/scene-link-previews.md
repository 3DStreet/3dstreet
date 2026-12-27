# Scene link previews (#1970)

`/scenes/UUID` is served by the `scenePage` function
(`public/functions/scene-page.js`), through the `/scenes/**` rewrite in
`public/firebase.json`. It returns the deployed `index.html` with the scene's
title, Open Graph and Twitter tags in the `<head>`, so a pasted link unfurls
with the scene's own title and thumbnail. People and bots get the same page.

## Rules

- **Two exact anchors, no template.** `<title>3DStreet</title>` and
  `<!-- scene-meta -->` in `index.html` are replaced; nothing else changes. If
  either is missing or repeated, the page is served untouched.
  `test/core/scene-page.test.js` checks that both are there.
- **`index.html` is read from Hosting** (kept in memory for one minute), never
  bundled with the function: Hosting and functions are deployed separately.
- **Scenes anyone with the link can open**, public and unlisted, by the same
  check as `getScene` (`canReadScene` without a user). Unlisted ones also get
  `noindex`, so search engines don't list them. Private and missing scenes, and
  failed reads, get the plain page, which has no preview tags. The author's name
  is left out: signed-out visitors can't read profiles.
- **The app always opens.** If `index.html` can't be read, the visitor is
  redirected to `/#/scenes/UUID`, which the static page loads.
- **Cached 5 minutes on the CDN** (`s-maxage=300`). A Hosting deploy doesn't
  clear function responses, so `/scenes/` pages can lag it by about 6 minutes.
  Keep it short.

## The `scene-meta` JSON

For a public or unlisted scene the page also carries
`<script type="application/json" id="scene-meta">` with `sceneId`, `visibility`
and `allowRemix`, for deciding at boot whether to show or load the editor.
Nothing reads it yet. It is a hint: the client still enforces what `getScene`
says, and no tag means nothing is known.

## Deploying

Deploy the function **before** the hosting that rewrites to it, or every scene
link fails:

```bash
cd public && firebase use <project> && firebase deploy --only functions:scenePage
```

Then `npm run deploy` or `npm run deploy:staging`. An `index.html` without the
marker is served plain until then.

The dev server (`npm start`) has no function and serves the plain page. To see
the tags locally, use `npm run emulator`. Platforms cache previews: re-scrape
with their own debugger when checking a change.
