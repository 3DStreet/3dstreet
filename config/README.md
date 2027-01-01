For development you'll need a file `.env.development` in this directory.

For production deployment you'll need a file `.env.production` in this directory.

You have 2 options to generate these files:
* use .env.template to create your own .env.development and .env.production with GCP / Firebase keys generated on your own
* or copy these .env files from GCP Secrets for the appropriate project / environment

### Comparing satellite imagery

In the Geo panel, select **2D Satellite** and switch **2D source** at a fixed
camera position. Compare the four imagery-only choices at the same opacity.
Use the browser Network panel to inspect tile requests and the provider
dashboard for billing.

MapTiler and Mapbox use their existing browser keys. Google Satellite uses
the same Map Tiles API key as Google 3D. Check the production project's 2D
tile quota and billing separately from 3D tiles.

### ArcGIS World Imagery

Set `ARCGIS_API_KEY` in the build environment or put `ARCGIS_API_KEY=...`
in the appropriate Git-ignored file. The shell variable takes priority.

| Command | Local override |
| --- | --- |
| `npm start` | `config/.env.local` |
| `npm run dist:staging` or `npm run deploy:staging` | `config/.env.development.local` |
| `npm run dist` or `npm run deploy` | `config/.env.production.local` |

Use a separate browser key for each environment with only the Basemaps
privilege, no private items, and referrers restricted to that deployment's
origins. The default local origin is `http://localhost:3333`. Restart the dev
server or rebuild after changing the key. Without a key the ArcGIS option is
disabled. No key is needed for CI tests, which use mocked imagery.
