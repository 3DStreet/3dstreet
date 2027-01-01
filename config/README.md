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

Set `ARCGIS_API_KEY` alongside the other client keys in `config/.env.development`
(local and staging) and `config/.env.production` (production). Both files are
tracked and their client keys are visible in the browser. Use a Basemaps-only
key with no private item access and restrict referrers to the appropriate
origins. The default local origin is `http://localhost:3333`. Restart or rebuild
after changes. An empty value disables World Imagery.
