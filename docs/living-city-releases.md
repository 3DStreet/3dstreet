# Living Cities releases

[Living Cities](https://github.com/RealMithrandir/living-boston) are community 3D city models that share one file format. Each city the editor knows is one [geospatial data layer](geo-data-layers.md#living-cities), and its files are a folder of static tiles the browser reads directly. No city needs a server of its own.

**Status:** nine cities are in the catalog and work with files on this machine. They are not published: until `LIVING_CITIES_HOST` in [geo-data-sources.js](../src/tested/geo-data-sources.js) has an address, no build offers them. The hosting sections below are a proposal; nothing in them has been set up.

| City                      | Slug            |  Files |   Size |
| ------------------------- | --------------- | -----: | -----: |
| Boston                    | `boston`        |  7,519 | 195 MB |
| Prague                    | `prague`        |  4,712 | 134 MB |
| Toronto                   | `toronto`       |  4,467 | 121 MB |
| Atlanta                   | `atlanta`       |  4,977 |  88 MB |
| Washington, DC            | `dc`            |  2,588 |  90 MB |
| San Francisco Bay Area    | `bay-area`      | 17,536 | 353 MB |
| Kansas City               | `kansas-city`   | 20,283 | 354 MB |
| Windsor-Essex, Ontario    | `windsor-essex` | 10,729 |  50 MB |
| Kelowna, British Columbia | `kelowna`       | 18,755 |  89 MB |

About 1.5 GB in all.

## Get the cities and run the editor

```sh
node scripts/geo/fetch-living-cities.mjs ~/living-cities            # or add slugs
LIVING_CITIES_DIR=~/living-cities npx rspack serve --config rspack.config.js
```

Keep the directory outside the repository. The [script](../scripts/geo/fetch-living-cities.mjs) downloads each archive, checks it against the SHA-256 in the catalog, runs the [packager](../scripts/geo/prepare-living-release.mjs) and puts the result in `<slug>/<version>/`. A version that is already there is kept. `LIVING_CITIES_URL` points the dev server at a host with the same folders instead.

Then set a scene's location in one of the cities and check it under **Geospatial → Data Layers**.

The packager works offline. It decodes every mesh and raster, checks the city, its build date, the index and the labels, and refuses ground materials or building styles the editor does not know. So a change of format upstream fails here, not in someone's scene. Edge tiles with no coarse tile to refine are left out. Files are stored gzipped and listed in `inventory.json` with their sizes and SHA-256 hashes.

## Add or update a city

1. Check the city's data sources and licenses. The engine's code is MIT, the city data is usually ODbL plus the municipal sources. Look for a statement in that city's own repository: several forks still carry Boston's.
2. Add or change its entry in [cities.js](../src/living/cities.js): the archive, its SHA-256, the time zone, the credits. The slug is saved in scenes as `living-<slug>`: never change it.
3. Run the fetch script for that slug with `--write-catalog`. It writes the version, build date and coverage to `src/living/city-releases.js`.
4. Look at the city in the editor. Then upload its folder before the catalog change ships.

Known limits: only the trees in the tree tiles are drawn, so Kelowna's forests, which its own app generates from a canopy grid, are missing. The custom colors some cities set for their own app are not applied.

## Where the files should live

The [existing asset distribution](https://github.com/3DStreet/3dstreet-assets-dist) serves the [editor’s assets](../src/assets.js) at [assets.3dstreet.app](https://assets.3dstreet.app/) through GitHub Pages. Reuse the asset release workflow. For a shared CDN that can route by path, point `/cities/*` at the city bucket and leave existing paths alone. With today's Pages setup, use a sibling asset hostname for that bucket so the current models and textures keep working. The examples use `city-assets.example.org` as a placeholder.

[GitHub Pages limits](https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits) include a 1 GB published site and 100 GB/month soft bandwidth limit, shared with the other assets. One Boston release is modest. Ten thousand cold map opens alone approach 85 GB. Check hosting terms before production use. Keep the generated files out of Git, Firebase's app directory and the user upload bucket.

## How often to update

| When        | Decision                                                                                                                             |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| Weekly      | Check upstream release hashes, municipal revisions and source dates. Skip unchanged inputs.                                          |
| Monthly     | For active cities, rebuild or import changed roads, buildings and labels, run the checks below and promote only improvements.        |
| Quarterly   | Review lower-use cities, stale inputs, attribution and usage. Refresh terrain and lidar when their publishers issue better coverage. |
| Immediately | Correct unsafe or invalid data, attribution issues and major alignment regressions, or roll back the affected city.                  |

These are suggested review intervals. An unchanged source can produce a newer build date. Keep a release record with the upstream commit, archive SHA-256, input versions and observation dates when known, credits, build date, release digest and UTC promotion time. Never use a download date, editor release or the Environment clock for map freshness.

The active layer reads `meta.built` from the loaded manifest. Boston reports **Map built Nov 30, 2026**. The upstream bake supplies a calendar date only. The editor preserves that day across time zones and omits the label if invalid or missing. If the catalog later exposes `publishedAt`, label it **Published** separately. Only describe the map as current through a date supported by its sources.

## Host the assets on GCP

Use a shared asset CDN route if it supports private origins, header control, caching, access checks and per-path metrics. The following is the Cloud Storage and Cloud CDN version for an operator setting up a new route. All cloud steps are future work. Test in a separate staging environment first.

### One-time setup

1. Pick a dedicated map bucket and account for its project and region. Keep settings, user uploads and editor bundles separate. Use an uploader identity with create-only access to the release prefix, an independent verifier with read access and a separate operator for retention and catalog promotion. Use workload identity in CI. Keep signing material in Secret Manager.
2. Use a [private bucket](https://docs.cloud.google.com/storage/docs/public-access-prevention) and a [Cloud CDN backend bucket](https://docs.cloud.google.com/cdn/docs/setting-up-cdn-with-bucket). Substitute the staging project ID, globally unique bucket name, storage location and backend name.

```sh
gcloud storage buckets create "gs://$BUCKET" --project="$PROJECT" \
  --location="$REGION" --uniform-bucket-level-access --public-access-prevention
gcloud compute backend-buckets create "$BACKEND" --project="$PROJECT" \
  --gcs-bucket-name="$BUCKET" --enable-cdn
```

3. Follow [signed request setup](https://docs.cloud.google.com/cdn/docs/using-signed-urls) to add the first signing key to that backend. This creates the CDN cache-fill identity. Grant `roles/storage.objectViewer` on this bucket to `service-PROJECT_NUMBER@cloud-cdn-fill.iam.gserviceaccount.com` using the CDN project's **number**. Keep public access prevention enabled. Cloud CDN can forward unsigned requests to the origin, so making the bucket public defeats this design.
4. Route the HTTPS asset host's `/cities/*` through the external Application Load Balancer URL map to this backend. Preserve the full path, configure DNS and a managed certificate, and deny unrelated routes. Reuse an existing load balancer where possible. Keep this host separate from the [Firebase SPA fallback](../public/firebase.json). A missing authorized object must return an error, never the editor HTML.
5. Configure [CORS](https://docs.cloud.google.com/storage/docs/using-cors) for the exact HTTPS editor and viewer origins with GET and HEAD. Use different allowed origins in staging. Verify response headers on cold and cached requests from each origin, including `Vary: Origin` where the response varies. CORS governs which browser scripts can read responses. It cannot authorize downloads.

### Publish one immutable version

Use `/cities/<slug>/<version>/meta.json`, with all child paths relative to that directory. The packager turns `g/0_0.bin.gz` into `city/g/0_0.bin` for upload. Store the existing gzip bytes under that logical key with `Content-Encoding: gzip`. [Prevent decompressive transcoding](https://docs.cloud.google.com/storage/docs/transcoding) with `no-transform`. Never recompress these bytes.

Use a reviewed, read-only staging package. The Bash example below verifies every file before the first upload and batches each directory with [Storage CLI](https://docs.cloud.google.com/sdk/gcloud/reference/storage/cp) input paths. The [trailing slash](https://docs.cloud.google.com/storage/docs/objects#command-line) and a separate batch per directory preserve names such as `g/0_0.bin` and `b/0_0.bin`. It uses [create-only preconditions](https://docs.cloud.google.com/storage/docs/request-preconditions) and copies the manifest last. Set `PACKAGE` to a city's `<slug>/<version>` folder and `PROJECT` and `BUCKET` explicitly. Run this in a fresh Bash shell with `jq`, `shasum` and a staging identity.

```bash
set -euo pipefail
cd "${PACKAGE:?}"
prefix=$(jq -er '"cities/" + .city + "/" + .upstream' inventory.json)
target="gs://${BUCKET:?}/$prefix"
jq -er '.objects[] | .sha256 + "  city/" + .key' inventory.json | shasum -a 256 -c -
flags=(--project="${PROJECT:?}" --if-generation-match=0 --content-encoding=gzip
       --cache-control='private,max-age=300,no-transform')
binary=("${flags[@]}" --content-type=application/octet-stream)
json=("${flags[@]}" --content-type=application/json)
for dir in b f g l m t; do
  files=$(jq -r --arg dir "$dir/" '.objects[].key | select(startswith($dir)) | "city/" + .' inventory.json)
  if [[ -n "$files" ]]; then
    printf '%s\n' "$files" | gcloud storage cp "${binary[@]}" -I "$target/$dir/"
  fi
done
gcloud storage cp "${binary[@]}" city/height.bin city/shore.bin "$target/"
gcloud storage cp "${json[@]}" city/places.json "$target/places.json"
gcloud storage cp "${json[@]}" city/meta.json "$target/meta.json"
```

For a retry, compare already stored bytes against the trusted inventory and resume with missing objects only. Treat any mismatch as a failed release. Set the signed CDN cache TTL independently of the browser TTL, for example one day for immutable assets. [Signed CDN cache behavior](https://docs.cloud.google.com/cdn/docs/authenticate-content) lets valid grants reuse cached bytes. The catalog can use a short TTL such as 60 seconds. Grant responses must use `no-store`.

## Prevent hotlinking without proxying tiles

A public CDN path works for assets anyone can reuse. It also lets another site use 3DStreet's bandwidth indefinitely. Referrer checks can filter casual embeds. Missing or forged referrers and non-browser requests make them unreliable as an access control.

For a metered production route, use a private origin with **one short-lived [signed URL prefix](https://docs.cloud.google.com/cdn/docs/using-signed-urls) per active map**. A shared backend issues access. Tile bytes travel directly from the CDN to the browser.

1. On explicit selection or opening a visible saved map, request access from a trusted server. Validate the caller with [Firebase App Check](https://firebase.google.com/docs/app-check/cloud-functions) and the existing session and entitlement rules. For a public viewer, support an attested guest with tighter quotas if the product allows it. [App Check reduces abuse](https://firebase.google.com/docs/app-check) but cannot rule out automated users.
2. Limit new grants and renewals per user or guest, with an IP backstop that allows for offices and schools behind shared addresses. Enforce city and global grant limits on the issuing server. Let operators pause a release. Derive the exact host and allowed release from a server-controlled catalog. Never sign an arbitrary client URL. Include the trailing slash in `https://city-assets.example.org/cities/boston/<version>/`. Start with ten minutes and renew only for a map still in use.
3. Add the signed fields **to every object request**. A relative child URL drops the manifest's query string. Cover the initial fetch, renderer tile requests and labels in [layer.js](../src/living/layer.js) plus height and shore in [city.js](../src/living/city.js). Check the destination against the granted prefix. Share one renewal among concurrent requests, retry an expired grant once, respect throttling and retain cancellation. No retry loop on 403, 429 or 5xx. The current local client has no signer.
4. A signed URL is reusable by anyone who sees it until it expires. Keep signatures in memory and out of saved scenes, diagnostics, analytics and shared URLs. Limit access to request logs that contain query strings and redact them before export. Rotate keys with an overlap longer than outstanding grants. Clients can retain bytes already delivered.
5. Stop new grants first during abuse. Outstanding grants still work until expiry. For an urgent block, use a pretested [Cloud Armor edge policy](https://docs.cloud.google.com/armor/docs/security-policy-overview#edge-policies) on the affected path or revoke a compromised key. Test the edge rule on a warm cache. A backend limiter cannot count CDN hits. A limit on grants alone cannot cap bytes served to a valid grant. Leave the editor and other map providers running.

## Estimate cost and detect abuse

For a project opened once per session, count the requests and encoded bytes for that view. Storage is shared across users. In the local editor with the full regional package and default display settings, six opening views requested **3.48–8.54 MB** of city objects each. Downtown requested 56 files totaling 8,539,699 bytes, including terrain, labels and the manifest. Keeping the whole region available added only 10,690 bytes of manifest data to the same downtown tile list.

Example in USD using the first North America tier on the [Cloud CDN pricing page](https://cloud.google.com/cdn/pricing). Multiply cold downtown opens by `8,539,699 / 2^30 × $0.08 + 56 / 10,000 × $0.0075`. This models compressed map bodies and lookup requests. Check current rates and billing regions before budgeting.

| Monthly sessions with one cold downtown open | Delivered GiB |    Lookups | Estimated transfer + lookups |
| -------------------------------------------: | ------------: | ---------: | ---------------------------: |
|                                        1,000 |          7.95 |     56,000 |                        $0.68 |
|                                       10,000 |         79.53 |    560,000 |                        $6.78 |
|                                      100,000 |        795.32 |  5,600,000 |                       $67.83 |
|                                    1,000,000 |      7,953.21 | 56,000,000 |                      $678.26 |

Edge hits reduce origin work. They still incur CDN delivery and lookup charges. Browser hits can save a network request. Add cache fills, response overhead, storage and operations, load balancer processing, logging, grant issuance and optional protection costs. A new [load balancer](https://cloud.google.com/load-balancing/pricing) at $0.025/hour for the first group of forwarding rules would add about $18.25 over 730 hours. Check the existing infrastructure before adding a fixed charge. One backend can serve every city.

Use [CDN metrics and logs](https://docs.cloud.google.com/cdn/docs/logging) to compare bytes, requests, cache hits, error rates and grants by city and release. Track median and 95th percentile bytes per map session including pans, zoom, skyline and repeat opens. The six-stop pan test made 1,046 requests including movement between stops. One city can still mean many viewpoints. Estimate the real bill from measured session totals and the region mix.

Set [billing alerts](https://docs.cloud.google.com/billing/docs/how-to/budgets) at 50%, 80% and 100% of the monthly budget and on forecast overspend. Budget notifications can lag and do not cap traffic. Also alert on short-term delivery spikes, low cache hits, unexpected grants, and 403 or 429 surges. For example, investigate a sustained 3× increase in bytes per grant versus the same hour last week, with a minimum traffic floor. Agree on an emergency bytes-per-minute threshold and test the path-specific pause before launch.

## Verify, promote and roll back

- **Inspect staging.** Independently compare stored object counts, compressed lengths, hashes and headers with the inventory. Check each tile family and the JSON files through the actual CDN. Confirm one decompression in the browser, the correct MIME type, and a real failure for a missing key. Test unauthorized, expired, wrong-prefix and direct bucket requests before and after warming the cache. Verify the correct CORS headers for each allowed origin. Confirm a renewed grant still uses the same release and gets cache hits.
- **Use the editor.** For an accessible unsigned test route, set `LIVING_CITIES_URL` to its address, up to the slug. A protected route needs the client integration above. Test a blank scene and a saved scene, downtown and an outer pin, terrain and sea level, object and street placement, date, Environment sun and shadows, navigation, map switching, failed children and cleanup. An invalid pin, hidden layer or zero opacity must initiate no downloads. Confirm no Google requests for the Living view. Check [release targets and outstanding gaps](living-layer-log.md#remaining-release-checks).
- **Promote one city.** Keep an immutable release directory and update only the reviewed catalog entry. Record the UTC publication time, digest, previous version and test result. Use a generation precondition on a mutable storage catalog to prevent concurrent promotions from overwriting each other. Start with a small cohort and compare errors, placement, appearance and delivery with the last release. Avoid per-tile overwrites or a global cache purge.
- **Roll back.** Restore that city's previous catalog pointer with the same concurrency check. Test a new open after the catalog TTL and verify the old build date and terrain. Keep existing sessions on their original release unless it was withdrawn for safety. Retain the last known good version and any release still eligible for renewal. Remove obsolete versions only after the rollback window, active sessions and license obligations have been accounted for.
