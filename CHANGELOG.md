# What's New in 3DStreet

Release notes for [3dstreet.app](https://3dstreet.app).

<!-- Maintainers: see docs/releasing.md for how releases are versioned and
cut. Write PR numbers as full markdown links; GitHub does not autolink bare
PR numbers in rendered .md files. Versions are CalVer (YYYY.M.patch); the
build SHA shown in-app (+a1b2c3d) identifies the exact deployed commit. -->

## Unreleased

- **Draw road markings.** Lines you draw with the Shape Tool are now flat road
  paint, in any color and width. Under _Line_, pick solid, dashed, double or
  mixed, then set dash, gap and spacing. Dashes keep their size when you stretch
  the line, and _Side offset_ and _Dash start_ line it up with other markings. For the
  raised line you had before, set _Line type_ to _3D line_. Shapes in your
  existing scenes don't change
  ([#2243](https://github.com/3DStreet/3dstreet/issues/2243)).
- **Lane lines in any color and pattern.** A street segment's _Striping_ now has
  the same choices as a line you draw: pick the line, then its color, width, dash,
  gap and spacing. Lines are drawn as clean, sharp paint, so lane lines in your
  existing streets lose their worn look but keep their place, color and dashes
  ([#1567](https://github.com/3DStreet/3dstreet/issues/1567)).
- **Take a lane line off the street.** _Duplicate as Shape_ copies a street's lane
  line into a line you can extend, bend and restyle, with its dashes in the same
  places. _Convert to Shapes_ now turns lane lines into the same editable lines
  ([#2243](https://github.com/3DStreet/3dstreet/issues/2243)).
- **Buildings no longer trap the camera.** Zoom in on something behind a building
  and you now pass through instead of slowing to a stop at the wall. Orbit into a
  building and you keep turning around the same point, and the camera stays where
  you leave it ([#2345](https://github.com/3DStreet/3dstreet/issues/2345)).
- **Zooming at an angle is as fast as from above.** On a map, zooming in or out of
  a tilted view no longer crawls
  ([#2353](https://github.com/3DStreet/3dstreet/issues/2353)).
- **Easier to work in several teams.** _Open_ remembers the tab you picked last,
  long lists of teams scroll instead of running off the screen, and a team's
  page in Settings has a button straight to its scenes
  ([#2220](https://github.com/3DStreet/3dstreet/issues/2220),
  [#2221](https://github.com/3DStreet/3dstreet/issues/2221),
  [#2222](https://github.com/3DStreet/3dstreet/issues/2222)).
- **Tidier dialogs in small windows.** _Set Scene Location_ scrolls instead of
  covering its own coordinates field, and dialogs show a scroll bar only when
  there is something to scroll
  ([#2358](https://github.com/3DStreet/3dstreet/issues/2358)).
- **Start designing before you sign in.** Picking a template, or opening a
  Streetmix or StreetPlan link, now takes you straight to your street. Without
  an account your work stays in the tab, and 3DStreet asks you to sign in when
  you save or share it.
- **Three short tutorials.** _Help → Tutorials_ now has _Getting Started_, _Add a
  Location_ and _Capture & AI Render_. Each one walks you through a real scene,
  one step at a time, marks what to click and moves on when you do it. Start any
  of them over whenever you like.
- **A status bar that tells you what's going on.** Turn on _View → Show Status
  Bar_ for one line above the toolbar: what is selected, and what a click or drag
  will do.
- **Laser scans of streets across the US.** The lidar layer is no longer only for
  San Francisco: over 2,000 USGS surveys are now under Geospatial → Data Layers,
  covering most large US cities. Set your scene's location to see which ones
  cover it, newest first
  ([#2263](https://github.com/3DStreet/3dstreet/issues/2263)).
- **The editor fits small screens.** On a phone or in a narrow window the
  toolbars no longer cover the menus and _Share_, and the side panels start
  hidden or one at a time instead of covering your scene
  ([#2338](https://github.com/3DStreet/3dstreet/issues/2338)).
- **Scene links show your scene.** Paste a link to a public or unlisted scene into
  Slack, Discord, X or a message and the preview shows the scene's own title and
  thumbnail. Links to private scenes show no preview
  ([#1970](https://github.com/3DStreet/3dstreet/issues/1970)).
- **Grow grass on the shapes you draw.** Select a closed shape and choose _Grass_
  under Add Component. The blades fill the outline and regrow when you edit it
  ([#2321](https://github.com/3DStreet/3dstreet/issues/2321)).
- **Clear when you can't edit a scene.** If the editor is open, you can edit. If
  you can't, the scene opens in the viewer, which now has the same menus and title
  as the editor and says why: it's someone else's scene, or a teammate is editing
  it. From there you can make your own copy, open another scene or start a new
  one, and _Edit_ turns on when your teammate is done
  ([#2196](https://github.com/3DStreet/3dstreet/issues/2196)).
- **Show and hide each side panel on its own.** The left and right panels each
  have their own button, on the edge nearest your scene. Press `[` for the left
  panel, `]` for the right, or `` ` `` for both. The menus, title and Share
  stay on screen when the panels are hidden.
- **Size buildings in feet, up from the ground.** Switch to Imperial in the
  toolbar and a shape's width, height and depth read in feet; type `45`, `13'6"`
  or `10m`. They stay true to life when you scale the shape. New boxes and
  cylinders stand on their base, so changing the height never sinks
  them into the ground. For shapes you already have, turn on _Fixed base_
  ([#2205](https://github.com/3DStreet/3dstreet/issues/2205)).
- **Make a model 45 feet tall.** Select a generated or imported 3D model and type
  its real width, height or depth under _Size_, or drag the number. The rest
  scales to match, and its base stays where it is
  ([#2205](https://github.com/3DStreet/3dstreet/issues/2205)).
- **Build Areas are gone.** The experimental _Visitor Build_ from 2026.11.0, where
  visitors placed objects on a shape while playing, has been removed. Shapes that had a Build Area stay as ordinary shapes, embedded
  scenes keep working, and links made with _Open in 3DStreet_ still open
  ([#2333](https://github.com/3DStreet/3dstreet/issues/2333)).
- **More basic shapes.** The Shapes folder now has a plain Box, Sphere, Cone,
  Cylinder, Pyramid and Dome, plus a person-sized Pill for showing scale. They
  stand on the ground, take real sizes in feet or metres, and each new one comes
  in the next color. Every shape now has
  a preview picture. Box replaces Building Box: type the size of your building.
  The Highlight Ring lies flat around what it marks.
- **3DStreet opens with a smaller download.** The editor's first download is over
  40% smaller, which helps most on slow connections. Maps, translations, the
  Assets tab and other windows arrive right after, or when you first use them
  ([#2314](https://github.com/3DStreet/3dstreet/issues/2314)).
- **A clearer sign-in window.** The Google, Microsoft and Apple buttons now
  match, are translated and work from the keyboard. The one you used last on
  this device is marked, problems are explained right in the window, and closing
  the provider's window lets you pick another straight away
  ([#2223](https://github.com/3DStreet/3dstreet/issues/2223)).
- **See the real street in photos.** Turn on _Street photos (Mapillary)_ under
  Geospatial → Data Layers to see where street-level photos were taken. Click
  one to look from the same spot, fade it over your scene to compare, and step
  along the street from photo to photo. _Search this area_ finds photos wherever
  you are looking
  ([#2103](https://github.com/3DStreet/3dstreet/issues/2103)).
- **Put your site plan on the map.** Drop a PDF or an image into your scene, then
  choose _Align to map_ and click two places on the plan and the same two in the
  scene. The plan turns, scales and stays pinned there, with its own opacity
  under Geospatial. You can also lock any image in place, so you can work on top
  of it without moving it
  ([#2278](https://github.com/3DStreet/3dstreet/issues/2278)).
- **Ray traced renders, free.** Pick _Ray Traced_ in Screenshot & Render to see
  your street with realistic sunlight, soft shadows and reflections. It shows
  exactly what you built, uses no tokens and runs on your own graphics card, so
  a faster computer finishes sooner.
- **See where bike lanes get blocked.** Turn on _Blocked bike lanes (Bike
  Bureau)_ under Geospatial → Data Layers to see how many vehicles people have
  reported parked in bike lanes on each stretch of street, for all time or the
  last year, month or week
  ([#2266](https://github.com/3DStreet/3dstreet/issues/2266)).
- **See which streets have bike lanes.** Turn on _Bike lanes (Bike Bureau)_ under
  Geospatial → Data Layers to see painted, protected and separated lanes in over
  100 cities, drawn under the reports of blocked lanes.
- **Find your way back to your scene.** _Go to Location_, next to Change Location
  in the Geospatial panel, flies the camera back from wherever you have
  wandered. Reset Camera View now flies there too, instead of jumping.
- **Tidier map credits.** Credits for the base map and data layers share one line
  at the bottom of the scene, and always match the map in view.
- **San Francisco in lidar.** In a San Francisco scene, turn on _San Francisco
  lidar 2023_ under Geospatial → Data Layers to see the city as
  laser-measured points. Detail loads as you move around
  ([#2263](https://github.com/3DStreet/3dstreet/issues/2263)).
- **Shots.** Save the camera views that tell your scene's story, in the new
  Story tab on the left. Drag to reorder them, click one to return to it, and
  find the images you captured from it. Your scene opens at the first shot.
  Visitors press Next to see the others, exactly as you framed them.
  If your scene has a car or helicopter, they can drive or fly it after the
  last one. Presentation remotes work too
  ([#2230](https://github.com/3DStreet/3dstreet/issues/2230)).
- **AI agents can save stills of your shots.** An agent working in your scene can
  add a capture to a shot without opening Capture & Render or spending tokens
  ([#2275](https://github.com/3DStreet/3dstreet/issues/2275)).
- **Work on several shots at once.** In the Story tab, tick the shots you want,
  then delete or render them together. Rendering uses AI: choose one style for
  all of them, check each image, prompt and token cost, and approve them all
  with one click. You can
  keep working while they are made, and each picture is saved under its shot.
  AI assistants connected to 3DStreet can ask for a set of renders the same
  way, and nothing is spent until you approve
  ([#2267](https://github.com/3DStreet/3dstreet/issues/2267)).
- **See and hide your base map from the Scene tab.** The map you chose (Google
  3D, satellite or 2.5D buildings) now has its own row under Geospatial. Click
  its eye to hide the map without losing your choice or its opacity.
- **Add everything from the Assets tab.** The Add Layer panel has moved into
  the Assets tab on the left. Pick the 3DStreet Library, your own assets, or
  your team's library from one menu, and browse the 3DStreet Library by
  folder. The + button in Layers takes you straight there
  ([#2216](https://github.com/3DStreet/3dstreet/pull/2216)).
- **Shape fills mix correctly with splats and 3D Tiles.** A fill at 100%
  opacity no longer paints over splats standing in front of it, and
  see-through 3D Tiles and data layers no longer hide the fills beneath them or
  tint the ones above them
  ([#2219](https://github.com/3DStreet/3dstreet/issues/2219)).
- **Dimmed layers no longer vanish behind the grid.** In the editor, a map or data
  layer below 100% opacity now stays visible at and below ground level.
- **Clearer names for downloaded images.** Snapshots, AI renders, videos and
  3D models you download are now named after 3DStreet, your scene, the type of
  capture, the AI model, and when you made it, like
  `3DStreet_Market-Street_AI-Render_Nano-Banana-Pro_2026-12-21_14-22-02.jpg`
  ([#2268](https://github.com/3DStreet/3dstreet/issues/2268)).
- **Keyboard shortcuts for gallery images.** With an image or video open,
  press Delete to delete it or Shift+D to download it
  ([#2258](https://github.com/3DStreet/3dstreet/issues/2258)).
- **The Console remembers.** Your list of changes and your AI chat are still in
  the Console after you press Play and Stop, and agents you set to read-only stay
  read-only ([#2281](https://github.com/3DStreet/3dstreet/issues/2281)).
- **Swapping a repeated model replaces the whole row.** When an AI assistant
  changed the model of a row you had added to a lane yourself, the old row could
  stay on screen under the new one. Now it is replaced
  ([#2303](https://github.com/3DStreet/3dstreet/issues/2303)).

## 2026.12.0

Thanks to **Vincent Fretin** (Teams, private scenes, sign-in fixes) and
**Diarmid Mackenzie** (shape fills, shape tool settings) for critical
contributions to this release.

- **Private and unlisted scenes (Pro).** Choose who can open a scene under
  General access in the Share dialog: anyone, anyone with the link, or only
  you. You can also stop others from opening a copy in the editor. Scenes are
  public until you change this ([docs](https://www.3dstreet.com/docs/3dstreet-editor/sharing-and-privacy), [#2181](https://github.com/3DStreet/3dstreet/pull/2181)).
- **Teams.** A shared workspace for an organization: team projects, team-only
  scenes with one editor at a time, a shared asset library, and AI tokens the
  whole team draws from ([docs](https://www.3dstreet.com/docs/key-features/teams), [#2181](https://github.com/3DStreet/3dstreet/pull/2181)).
- **One Settings window.** Your account, public profile, and teams are now in
  one place, opened from the profile menu ([#2181](https://github.com/3DStreet/3dstreet/pull/2181)).
- **Shape fills.** Fill a closed shape with concrete, grass, gravel, and other
  surfaces, and add stripes, crosshatch, checkerboard, or dots on top
  ([#2162](https://github.com/3DStreet/3dstreet/pull/2162)).
- **Shape tool settings.** Show or hide side lengths, area, and angles, and
  snap to angles while you draw ([#2162](https://github.com/3DStreet/3dstreet/pull/2162)).
- **Flatten terrain with a shape.** Draw a closed shape and add Flatten
  Terrain to level Google 3D Tiles inside its outline ([#2198](https://github.com/3DStreet/3dstreet/pull/2198)).
- **Assets panel tabs show everything.** The Splats, 3D Models, and Video tabs
  no longer look empty when you have many images ([#2197](https://github.com/3DStreet/3dstreet/pull/2197)).
- **Token balance updates right away.** New tokens show up after a purchase
  without reloading the page ([#2194](https://github.com/3DStreet/3dstreet/pull/2194)).
- **AI agents in Chrome.** The WebMCP tools work in Chrome again
  ([#2200](https://github.com/3DStreet/3dstreet/pull/2200)).
- **Max is billed monthly.** Pro keeps its yearly option ([#2183](https://github.com/3DStreet/3dstreet/pull/2183)).
- **Classic street importer retired.** Every Streetmix import is now a managed
  street. Saved classic streets still load ([#2159](https://github.com/3DStreet/3dstreet/pull/2159)).
- **Fixes.** Cancelling a Streetmix import keeps your current scene
  ([#2168](https://github.com/3DStreet/3dstreet/pull/2168)). Signing in no longer saves a scene you didn't ask to
  save ([#2171](https://github.com/3DStreet/3dstreet/pull/2171)). Browsers that can't run 3D now get a clear message
  instead of an endless loading screen ([#2174](https://github.com/3DStreet/3dstreet/pull/2174)). Nano Banana Pro
  works again ([#2164](https://github.com/3DStreet/3dstreet/pull/2164)).

## 2026.11.0

Thanks to **Diarmid Mackenzie** (groups, the combined move and rotate tool,
keeping placed objects within their limits) for critical contributions to
this release.

- **Managed streets are now the default.** After two years in beta, every
  street you import from Streetmix, whether from a Streetmix link, New Scene,
  or the Add Layer panel, is a managed street: edit lanes in the cross-section,
  reorder and resize segments, toggle vehicles and striping, reload from
  Streetmix, and more. Your existing scenes load as before, and a classic
  street can still be converted from its properties panel ([#2156](https://github.com/3DStreet/3dstreet/pull/2156)).
- **Convert a classic street.** Older Streetmix streets show a notice with a
  Convert to managed street button that re-fetches the street from Streetmix
  ([#2105](https://github.com/3DStreet/3dstreet/pull/2105)). Coastmix links import too ([#2110](https://github.com/3DStreet/3dstreet/pull/2110)).
- **Move one car, tree, or stencil.** Drag any object a managed street
  generated, or click Detach, to make it your own without converting the
  whole street ([#2013](https://github.com/3DStreet/3dstreet/pull/2013)). **Detach all** does the same for every object of
  one kind in a lane ([#2051](https://github.com/3DStreet/3dstreet/pull/2051)).
- **Groups.** Nest layers into groups, move and turn a group about its
  center, and open a group to edit its members, drawn shapes included
  ([#2094](https://github.com/3DStreet/3dstreet/pull/2094), [#2107](https://github.com/3DStreet/3dstreet/pull/2107), [#2108](https://github.com/3DStreet/3dstreet/pull/2108), [#2111](https://github.com/3DStreet/3dstreet/pull/2111), [#2112](https://github.com/3DStreet/3dstreet/pull/2112), [#2115](https://github.com/3DStreet/3dstreet/pull/2115)).
- **Move and rotate in one tool.** Drag objects along streets, roofs, and 3D
  Tiles and turn them with the same handles ([#2007](https://github.com/3DStreet/3dstreet/pull/2007), [#2063](https://github.com/3DStreet/3dstreet/pull/2063)). Streets,
  intersections, and shapes stay within their limits when placed
  ([#2109](https://github.com/3DStreet/3dstreet/pull/2109)).
- **Visitor Build.** Draw a closed shape and add a Build Area: visitors to
  your scene can place objects from a palette you choose while playing, then
  open the result in 3DStreet. Works in embeds too ([#2029](https://github.com/3DStreet/3dstreet/pull/2029)).
- **Better shadows and lighting.** Placed objects cast shadows onto image
  planes and 3D Tiles ([#2124](https://github.com/3DStreet/3dstreet/pull/2124)), shadows follow the camera across large
  scenes ([#2125](https://github.com/3DStreet/3dstreet/pull/2125)), and a sun dial sets the light angle. A color background
  no longer darkens your models ([#2126](https://github.com/3DStreet/3dstreet/pull/2126)).
- **Project Pass.** 90 days of Pro plus 300 AI tokens, with no subscription.
  Buy one at checkout or redeem a pass code ([#2071](https://github.com/3DStreet/3dstreet/pull/2071), [#2097](https://github.com/3DStreet/3dstreet/pull/2097)).
- **Shareable scene links.** Cloud scenes now live at `/scenes/...` links that
  preview properly when shared. Old links keep working ([#1972](https://github.com/3DStreet/3dstreet/pull/1972)).
- **New AI models.** Image: Flux 3, Seedream 5.0 Pro, Grok Imagine 2.0, and
  Muse Image ([#2086](https://github.com/3DStreet/3dstreet/pull/2086)), plus a 4K output option for Nano Banana Pro
  ([#2121](https://github.com/3DStreet/3dstreet/pull/2121)). Video: Seedance 2.0 Fast, Wan 2.7, and LTX-2.5 Fast
  ([#2082](https://github.com/3DStreet/3dstreet/pull/2082)). 3D: Hunyuan3D 3.1 Rapid and Meshy 7.1 ([#2075](https://github.com/3DStreet/3dstreet/pull/2075)). Every model
  menu now shows its token cost ([#2079](https://github.com/3DStreet/3dstreet/pull/2079)).
- **Splats behind glass and map layers.** Splats now draw correctly behind
  see-through models and translucent map layers ([#2045](https://github.com/3DStreet/3dstreet/pull/2045)), and SPZ v4 splats
  load ([#2138](https://github.com/3DStreet/3dstreet/pull/2138)).
- **Fixes.** Add Layer cards land where the preview arrow points ([#2028](https://github.com/3DStreet/3dstreet/pull/2028)).
  Duplicating a lane gives it fresh random placement ([#2050](https://github.com/3DStreet/3dstreet/pull/2050)). New scenes
  and Reset Camera View reset the field of view ([#2040](https://github.com/3DStreet/3dstreet/pull/2040), [#2046](https://github.com/3DStreet/3dstreet/pull/2046)).
  Imported scenes no longer keep the previous scene's link ([#2067](https://github.com/3DStreet/3dstreet/pull/2067)).
  Locations no longer resolve to the wrong country ([#2114](https://github.com/3DStreet/3dstreet/pull/2114)). A freshly
  dropped rigged vehicle can be selected right away ([#2119](https://github.com/3DStreet/3dstreet/pull/2119)). Splat uploads
  no longer get stuck on "Preparing..." ([#2136](https://github.com/3DStreet/3dstreet/pull/2136)). AI chat replies no longer
  come back empty ([#2130](https://github.com/3DStreet/3dstreet/pull/2130)).
- **Splat selection boxes fit the splat.** The box around a selected splat now
  wraps it, including after you move, turn, or scale it ([#2152](https://github.com/3DStreet/3dstreet/pull/2152)).
- **Splat icon in the scene graph.** Splats now have their own layer icon,
  matching their asset card ([#2152](https://github.com/3DStreet/3dstreet/pull/2152)).
- **Transform for managed streets.** Position and rotation now show in the
  street's properties panel, so you no longer need to open Advanced ([#2152](https://github.com/3DStreet/3dstreet/pull/2152)).
- **Veo 3.1 Lite removed.** The model is no longer available from the provider,
  so it's gone from the video model list ([#2152](https://github.com/3DStreet/3dstreet/pull/2152)).
- **Smoother large splat scans.** Big scans no longer keep your computer
  working flat out once they have loaded. The editor stops redrawing while
  nothing is changing, downloads pause while the tab is in the background,
  very large scans stream less data, and the view stays more responsive while
  you move the camera ([#2048](https://github.com/3DStreet/3dstreet/pull/2048)).
- **Replace missing assets.** When a scene points to a model, splat, or image
  you can't use, such as in a remixed scene or after a deletion, Replace lets
  you choose one of your own assets instead, as a single undo step ([#2144](https://github.com/3DStreet/3dstreet/pull/2144)).
- **Choose from my assets in the generator.** The Image and Video tabs can now
  use an image from your assets as the source image or first frame ([#2144](https://github.com/3DStreet/3dstreet/pull/2144)).
- **Layer groups stay open after Play.** Groups you expanded in the scene graph
  are still expanded when you stop playing ([#2141](https://github.com/3DStreet/3dstreet/pull/2141)).
- **Slope in the street cross-section.** Sloped segments now show a slanted top
  in the cross-section strip, and bar heights better reflect elevation ([#2141](https://github.com/3DStreet/3dstreet/pull/2141)).

## 2026.9.0

Thanks to **Diarmid Mackenzie** (navigation overhaul, shapes) and **Vincent
Fretin** (A-Frame 1.8 upgrade, runtime batching, asset Reoptimize, GLB export
fixes, test tooling) for critical contributions to this release. Thanks to **Hannah Norris** and **Dean Wysocki** for feedback and testing.

Managed Street features below are still labeled "(Beta)" in the Add Layer
panel. Streetmix URL imports continue to build legacy streets; use the
"(Beta) Managed Street from Streetmix URL" card to get the new editing tools.

- **Streets from OpenStreetMap.** In 2.5D map mode, click any street on the
  basemap and press "Generate Street": one managed street along the
  real centerline, split at junctions with managed intersections minted where
  generated streets meet, with a single undo step ([#1974](https://github.com/3DStreet/3dstreet/pull/1974)). Cross-sections
  come from OSM tags where present (lanes, oneway, sidewalks, parking,
  cycleways, bus lanes, surface), with rail and transit presets ([#2004](https://github.com/3DStreet/3dstreet/pull/2004),
  [#2006](https://github.com/3DStreet/3dstreet/pull/2006)). The chip explains when a stretch can't be generated.

  This feature is genuinely useful but is in active development and expect more changes soon. You can generate a few streets in 2.5D mode and switch back to 3D mode to show the streets in real life context.

- **Curved streets (prototype).** A managed street can follow a drawn shape:
  smooth, arc, or linear curve styles, live re-layout when a vertex moves,
  shift-drag a vertex to ramp the street up or down. Surfaces, striping,
  clones, play-mode traffic, and plan export all follow the curve ([#1920](https://github.com/3DStreet/3dstreet/pull/1920)).
- **Street gizmos.** Draggable endpoint handles on every managed street: drag
  one end, the other stays fixed, and position, rotation, and length update
  as one undo step; segment width drag bars ([#1096](https://github.com/3DStreet/3dstreet/pull/1096), [#1218](https://github.com/3DStreet/3dstreet/pull/1218)). Drags preview as a
  footprint outline and apply on release, fixing freezes on heavy scenes
  ([#1940](https://github.com/3DStreet/3dstreet/pull/1940)). Cascading click selection ([#1958](https://github.com/3DStreet/3dstreet/pull/1958)) and gizmo hiding for selected
  segments ([#1961](https://github.com/3DStreet/3dstreet/pull/1961)).
- **Shapes.** New draw tool (`r`) replaces the ruler: polylines and closed
  polygons with area readout, on-canvas vertex insert/move/delete, fill and
  line styling with opacity, an x-ray mode, and inclusion in DXF/PDF plan
  export ([#1920](https://github.com/3DStreet/3dstreet/pull/1920), [#1926](https://github.com/3DStreet/3dstreet/pull/1926)). Saved rulers migrate automatically.
- **Managed street editing.** Condensed sidebar with a live cross-section
  strip, units-aware rows, and fit-to-width focus ([#1957](https://github.com/3DStreet/3dstreet/pull/1957), [#1960](https://github.com/3DStreet/3dstreet/pull/1960)); hatched and
  auto-updating striping ([#1907](https://github.com/3DStreet/3dstreet/pull/1907)); right-click context menu on scene-graph rows
  ([#1950](https://github.com/3DStreet/3dstreet/pull/1950)); "(Beta) Managed Intersection" card with auto geometry and
  snap/trim.
- **Geospatial 2D/2.5D overhaul.** New tiled 2D basemap with level-of-detail
  (hybrid, satellite, streets) replaces Mapbox 2D, with automatic migration of
  saved scenes; 2.5D buildings now come from vector tiles built in a Web
  Worker, shaded and lit, with tile-border duplicates fixed; map picker is
  None / 3D / 2D Satellite / 2.5D ([#1964](https://github.com/3DStreet/3dstreet/pull/1964)). Missing-building retries with a
  single notice ([#1861](https://github.com/3DStreet/3dstreet/pull/1861)); geo readout shows true bearing ([#1940](https://github.com/3DStreet/3dstreet/pull/1940)); session
  re-established after tab inactivity ([#1882](https://github.com/3DStreet/3dstreet/pull/1882)).
- **Faster scene loading.** Textures load lazily and only when used, so the
  splash clears at ~3 s instead of ~8 s on a cold cache; seamless textures
  converted to WebP (about 4.3 MB to 1.4 MB); placeholder tints, ghost boxes
  sized to each model while it downloads, a sky gradient placeholder, and
  ambient load indicators in the scene graph ([#2009](https://github.com/3DStreet/3dstreet/pull/2009), [#2010](https://github.com/3DStreet/3dstreet/pull/2010)). The vendored
  Mapbox script no longer loads on every page ([#1964](https://github.com/3DStreet/3dstreet/pull/1964)); no-cache headers so
  deploys reach browsers immediately ([#1945](https://github.com/3DStreet/3dstreet/pull/1945)).
- **Custom assets.** Uploads now get mesh simplification on top of Draco and
  WebP texture compression, so dense AI-generated and photogrammetry models
  shrink by up to ~90% ([#1985](https://github.com/3DStreet/3dstreet/pull/1985), [#1986](https://github.com/3DStreet/3dstreet/pull/1986)); Reoptimize / Remove optimized controls
  in the asset details modal ([#1986](https://github.com/3DStreet/3dstreet/pull/1986)); `.gltf` uploads converted to GLB
  ([#1953](https://github.com/3DStreet/3dstreet/pull/1953), [#1954](https://github.com/3DStreet/3dstreet/pull/1954)); "Copy to my library" swaps the copy into the scene ([#1997](https://github.com/3DStreet/3dstreet/pull/1997)).
- **Play mode and viewer.** Flyable helicopter with arcade physics, audio,
  and collision against 3D tiles ([#1955](https://github.com/3DStreet/3dstreet/pull/1955), [#2014](https://github.com/3DStreet/3dstreet/pull/2014)); focus hotspots glide the
  camera to a clicked block and open an info panel ([#1971](https://github.com/3DStreet/3dstreet/pull/1971)); View › Set as
  Starting View.
- **Navigation.** New default controls with cursor-anchored zoom, compass,
  Plan View, and rotation ring are now the only scheme ([#1851](https://github.com/3DStreet/3dstreet/pull/1851), [#1963](https://github.com/3DStreet/3dstreet/pull/1963)); faster
  sustained wheel zoom ([#1967](https://github.com/3DStreet/3dstreet/pull/1967)).
- **AI.** WebMCP support so in-browser agents can drive the editor ([#1931](https://github.com/3DStreet/3dstreet/pull/1931),
  [#1936](https://github.com/3DStreet/3dstreet/pull/1936)–[#1944](https://github.com/3DStreet/3dstreet/pull/1944)); editor chat upgraded to a newer Gemini Flash model, sends a
  viewport screenshot, and verifies its own edits ([#1918](https://github.com/3DStreet/3dstreet/pull/1918)); render prompt
  limit raised to 2000 characters; new "Marker Sketch", "Cartoon",
  "Urban Diagram", and "Miniature" render presets.
- **Localization.** Language switcher moved to the top of Help › Language,
  also available from the profile menu when signed out.
- **Fixes.** Editor grid and ghost boxes write logarithmic depth so they no
  longer fight street surfaces ([#2016](https://github.com/3DStreet/3dstreet/pull/2016)); GLB export reliability.

## 2026.8.0

- **Play mode & driving sim.** Unified Viewer with a Start/Stop play lifecycle
  ([#1812](https://github.com/3DStreet/3dstreet/pull/1812)): drive a car through your scene with keyboard or gamepad (Rapier
  physics), race a finish gate with local best times, and watch animated
  traffic that mirrors the vehicles you placed while editing ([#1845](https://github.com/3DStreet/3dstreet/pull/1845)). Scenes
  can also replay real roadside-sensor traffic manifests ([#1875](https://github.com/3DStreet/3dstreet/pull/1875), [#1878](https://github.com/3DStreet/3dstreet/pull/1878)).
  Anyone with view access can press Start — no edit permission needed.
- **Localization.** The editor UI now ships in Spanish, French, and Brazilian
  Portuguese ([#1747](https://github.com/3DStreet/3dstreet/pull/1747), [#1776](https://github.com/3DStreet/3dstreet/pull/1776), [#1857](https://github.com/3DStreet/3dstreet/pull/1857)), and account emails arrive in your language
  too ([#1854](https://github.com/3DStreet/3dstreet/pull/1854)).
- **Export overhaul.** New Export modal ([#1811](https://github.com/3DStreet/3dstreet/pull/1811)) with DXF and PDF plan-view
  export (Pro) covering the whole scene ([#1821](https://github.com/3DStreet/3dstreet/pull/1821), [#1852](https://github.com/3DStreet/3dstreet/pull/1852)), `.managed-street.json`
  export with round-trip import ([#1809](https://github.com/3DStreet/3dstreet/pull/1809)), GLB export fixes for the new batching
  system ([#1794](https://github.com/3DStreet/3dstreet/pull/1794)–[#1796](https://github.com/3DStreet/3dstreet/pull/1796)), and a blocking progress indicator ([#1798](https://github.com/3DStreet/3dstreet/pull/1798)).
- **Editing quality-of-life.** Edit menu with copy/cut/paste for streets,
  segments, and entities ([#1814](https://github.com/3DStreet/3dstreet/pull/1814)); inline scene-title rename ([#1808](https://github.com/3DStreet/3dstreet/pull/1808)); Convert
  to Shapes turns a whole managed street into plain editable entities ([#1822](https://github.com/3DStreet/3dstreet/pull/1822));
  snapshot camera focus and auto-named clones ([#1778](https://github.com/3DStreet/3dstreet/pull/1778)); first-class
  geometry/material sidebar plus an animated grass generator ([#1756](https://github.com/3DStreet/3dstreet/pull/1756)).
- **Managed streets.** Boundary import with a layout model, metric elevation
  migration, per-segment content toggles, and segment slope ([#1792](https://github.com/3DStreet/3dstreet/pull/1792)).
- **Geospatial.** Terrain flattening volumes via the new `geo-flatten`
  component — streets flatten 3D tiles under their footprint by default
  ([#1902](https://github.com/3DStreet/3dstreet/pull/1902)); map opacity control and a `3d-tiles-renderer` 0.5.0 performance
  upgrade ([#1862](https://github.com/3DStreet/3dstreet/pull/1862)); "Use My Location" and typed-address fixes in the Geo modal
  ([#1899](https://github.com/3DStreet/3dstreet/pull/1899), [#1903](https://github.com/3DStreet/3dstreet/pull/1903)).
- **Performance.** Runtime batching of repeated models cuts draw calls
  dramatically in dense scenes ([#1755](https://github.com/3DStreet/3dstreet/pull/1755)); faster navigation raycasts ([#1855](https://github.com/3DStreet/3dstreet/pull/1855)) and
  frame-rate-independent wheel zoom ([#1859](https://github.com/3DStreet/3dstreet/pull/1859)), plus a round of nav fixes
  ([#1851](https://github.com/3DStreet/3dstreet/pull/1851), [#1868](https://github.com/3DStreet/3dstreet/pull/1868), [#1881](https://github.com/3DStreet/3dstreet/pull/1881)).
- **Platform.** Upgraded to A-Frame 1.8.0 / three.js r184 ([#1801](https://github.com/3DStreet/3dstreet/pull/1801)).
- **AI Generator.** Medium-based tabs with async image→3D model generation via
  Hunyuan3D and TRELLIS ([#1779](https://github.com/3DStreet/3dstreet/pull/1779)); all image generations now run as background
  jobs that survive a closed tab, with optional outcome emails ([#1836](https://github.com/3DStreet/3dstreet/pull/1836));
  stylistic render presets like watercolor, blue pencil, and street diagram
  ([#1846](https://github.com/3DStreet/3dstreet/pull/1846)).
- **Accounts.** Lifecycle emails with per-category unsubscribe ([#1819](https://github.com/3DStreet/3dstreet/pull/1819));
  self-service one-time generation-token packs for paid plans ([#1905](https://github.com/3DStreet/3dstreet/pull/1905), [#1909](https://github.com/3DStreet/3dstreet/pull/1909)).
- **Bollard Buddy Web.** Browser-based AR street capture via 8th Wall, with
  iOS-first CTAs and a photo→AI flow ([#1793](https://github.com/3DStreet/3dstreet/pull/1793)).

## 2026.6.0

- Adopt CalVer + git build-stamp versioning, replacing the legacy `0.5.x`
  npm-library version. The deployed build identity (`YYYY.M.patch+sha`) is now
  shown in the Profile modal and tagged on every Sentry issue.
