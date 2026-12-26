# Live transit layers and Living San Francisco

The `transit` kind of `geo-layer` ([geo-data-layers.md](geo-data-layers.md))
draws an agency's routes on the streets and its vehicles where they last
reported to be. It is the first moving, live data layer, built for a "Living
City": **a city should be an ordinary 3DStreet scene**, registered components
with declarative settings, not an app of its own. There is no template or
manifest; `docs/examples/living-san-francisco.3dstreet.json` is a scene file
that File → Open loads.

## Pieces

| Piece    | File                                         | Role                                                                                                            |
| -------- | -------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| Feeds    | `public/functions/transit-feeds.js`          | The agencies the relay may read, the GTFS zip reader, routes and shapes from it, the shared cache of positions. |
| Relay    | `public/functions/transit.js`                | `/transit/<feed>/vehicles.pb` and `/transit/<feed>/routes.json`.                                                |
| Source   | `src/tested/geo-data-sources.js`             | One descriptor per agency: coverage, license, notice, `pollS`, `delayS`.                                        |
| Model    | `src/tested/transit.js`                      | GTFS Realtime decoder, matching to a route's shape, movement between reports, how a route type looks. Pure.     |
| Renderer | `src/aframe-components/geo-layer-transit.js` | Route strips, instanced vehicles, polling.                                                                      |
| Settings | `geo-layer` schema, `GeoLayerSidebar`        | `radius`, `routes`, `vehicleSize` and `opacity`. Nothing else is saved.                                         |

## Rules

- **No agency or city in the model, renderer or panel.** What differs goes in the
  two tables.
- **Vehicles are not entities** and never reach scene JSON.
- **Nothing is extrapolated.** Vehicles are drawn `delayS` behind the clock,
  between two reports that both exist, along the route's shape. A vehicle
  without a newer report stands still, and is dropped after five minutes. A move
  faster than 45 m/s is a jump, not a move.
- **Only listed feeds.** The relay never fetches a URL from a request.
- `delayS` must exceed the relay's `refreshS` plus the client's `pollS` (tested),
  or vehicles stop and start.
- A hidden layer does not poll.

## The relay

It exists because browsers cannot read these feeds: 511.org needs a secret key
as a query parameter and limits requests per key, and MBTA sends no CORS
headers. All visitors share one upstream request per `refreshS`. `transitVehicles`
has `maxInstances: 1` for that reason: a second instance would double the
requests. A response holds the last two feeds one after the other, which is valid
protobuf, so a new visitor sees movement at once, unless nobody was watching
before: then nothing moves for about `delayS`.

**Deploying.** The app gets the relay from its own origin; on localhost, from
`dev-3dstreet.web.app`. Both functions and the hosting rewrites must be
deployed, functions first. `TRANSIT_511_API_KEY` must exist or the functions
deploy fails; set it to `none` until there is a key
(<https://511.org/open-data/token>), and the Muni layer shows its routes and says
that live positions are not available yet.

## Adding an agency

1. An entry in `TRANSIT_FEEDS`: the VehiclePositions URL, the static GTFS zip,
   `refreshS` within the agency's limits, and `keyParam` + `keyEnv` if it needs a
   key (declare the secret on `transitVehicles`).
2. A source with the same `id` in `GEO_DATA_SOURCES`, icon `transit`, with the
   license's notice as `attribution`. Check what the license says about the
   agency's name and marks: SFMTA's forbids using them, hence "San Francisco
   transit".

No other code changes. The agency must publish `shapes.txt` and GTFS Realtime
vehicle positions as protobuf.

## What building Living San Francisco showed

What an author still cannot do, or has to work around. This is the input for
deciding which reusable parts, and in the end templates, are worth building.

**Data**

- A new agency needs two table entries and a deploy. An author cannot paste a feed
  URL. That needs per-user relay limits and key storage first.
- Moving a scene to another city leaves the old city's layer in place, saying it
  has no data there. Nothing offers the matching one. The author removes one
  and switches on the other.
- Oakland (AC Transit) also needs an API key before it can be tried.

**Moving a scene to another city**

- The base map, transit layer and environment carry over. Shots and streets do
  not: they are in metres from the origin, so every view must be framed again.

**Streets**

- A managed street and the live vehicles share the ground but do not know each
  other. Vehicles keep to the agency's line, not to a lane: moving a bus lane does
  not move the buses.
- A street has to be placed and turned by hand to match the real one. Its position
  is its end, not its middle.

**Vehicles**

- Vehicles cannot be clicked, inspected or followed.
- Subways and Muni Metro are drawn on the surface.
- Ferries and commuter trains are blocks; there is no model for them.
- Muni reports about once a minute, so stops between two reports are smoothed over.
