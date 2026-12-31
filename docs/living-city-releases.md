# Living Cities releases

**Ship city maps like the other 3DStreet assets.** Build once, give each release a versioned URL, then let the browser fetch only the visible tiles. One CDN and one storage bucket per environment can serve every city. The editor stays on Firebase Hosting. No city needs its own running renderer or tile server.

The [Boston editor](living-layer-log.md) and [offline packager](../scripts/geo/prepare-living-release.mjs) work locally. The production catalog, access checks and cloud resources below are a proposed deployment. Production builds have no city endpoint. No publisher runs on a pull request.

[Prepare a release](#prepare-one-release) · [Host on GCP](#host-the-assets-on-gcp) · [Prevent hotlinking](#prevent-hotlinking-without-proxying-tiles) · [Estimate costs](#estimate-cost-and-detect-abuse) · [Promote or roll back](#verify-promote-and-roll-back)

## Where the files should live

The [existing asset distribution](https://github.com/3DStreet/3dstreet-assets-dist) serves the [editor’s assets](../src/assets.js) at [assets.3dstreet.app](https://assets.3dstreet.app/) through GitHub Pages. Reuse the asset release workflow. For a shared CDN that can route by path, point `/cities/*` at the city bucket and leave existing paths alone. With today's Pages setup, use a sibling asset hostname for that bucket so the current models and textures keep working. The examples use `city-assets.example.org` as a placeholder.

[GitHub Pages limits](https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits) include a 1 GB published site and 100 GB/month soft bandwidth limit, shared with the other assets. One Boston release is modest. Ten thousand cold map opens alone approach 85 GB. Check hosting terms before production use. Keep the generated files out of Git, Firebase's app directory and the user upload bucket.

## How often to update

| When | Decision |
| --- | --- |
| Weekly | Check upstream release hashes, municipal revisions and source dates. Skip unchanged inputs. |
| Monthly | For active cities, rebuild or import changed roads, buildings and labels, run the checks below and promote only improvements. |
| Quarterly | Review lower-use cities, stale inputs, attribution and usage. Refresh terrain and lidar when their publishers issue better coverage. |
| Immediately | Correct unsafe or invalid data, attribution issues and major alignment regressions, or roll back the affected city. |

These are suggested review intervals. An unchanged source can produce a newer build date. Keep a release record with the upstream commit, archive SHA-256, input versions and observation dates when known, credits, build date, release digest and UTC promotion time. Never use a download date, editor release or the Environment clock for map freshness.

The active layer reads `meta.built` from the loaded manifest. Boston reports **Map built Nov 30, 2026**. The upstream bake supplies a calendar date only. The editor preserves that day across time zones and omits the label if invalid or missing. If the catalog later exposes `publishedAt`, label it **Published** separately. Only describe the map as current through a date supported by its sources.

## Prepare one release

1. **Choose an input.** Prefer a reviewed upstream archive. Work in a clean, pinned [Living Boston checkout](https://github.com/RealMithrandir/living-boston) with a trusted `cities/<slug>/tiles.env` and `sha256sum` available. Set `CITY_TAR` to the absolute path of the approved archive. The installer verifies the pinned SHA-256 and replaces its output directory, so use a fresh work path. See the [tested archive hash](living-layer-log.md#run-the-editor). Keep volunteer sites out of the delivery path.

   ```sh
   WORK=$(mktemp -d)
   CITY=boston TILES_DIR="$WORK/native" sh tools/get-city.sh "${CITY_TAR:?}"
   ```

2. **To bake from source instead**, create a fresh `WORK` as above. Follow the upstream [city recipe](https://github.com/RealMithrandir/living-boston/blob/main/docs/NEW_CITY.md) at the pinned revision. For a new adapter, `npm run new-city -- "$CITY" "$NAME" "$LAT" "$LON" "$HALF_WIDTH_KM"` prepares the city and bake configuration. Check the polygon, extract bounds, local time zone, elevation and seasonal settings. Set `CITY` to the slug, such as `boston`. With the upstream dependencies and uv installed, run `CITY="$CITY" TILES_DIR="$WORK/native" npm run bake`. This dispatches to the city's recipe or the worldwide OpenStreetMap, Overture and elevation pipeline. Boston adds its municipal model and lidar. A new output directory alone does not refresh the upstream `.geo` input cache. Use a clean checkout or explicitly refresh changed inputs and derived files. Keep build data, API keys and live feeds outside the distribution.
3. **Check rights and provenance.** Record city-specific sources and licenses. [Boston's code and data have different licenses](https://github.com/RealMithrandir/living-boston/blob/main/DATA_LICENSES.md). Preserve MIT notices, attribution in the editor and the applicable database license. Review [ODbL §§4.3–4.7](https://opendatacommons.org/licenses/odbl/1-0/) for the exact distributed package. Budget and provide a separate free, practically accessible machine-readable copy where required, with the notices and reuse rights intact. Restrict consumption of the metered tile service without restricting recipients’ data rights. Keep the download offer available independently of the CDN admission switch.
4. **Package from the 3DStreet checkout.** Use Node 22.12+ with dependencies installed. Set `WORK` to the same absolute workspace as above. For an existing extraction, set `SOURCE` to the directory containing `meta.json.gz`.

```sh
SOURCE="$WORK/native/city"
PACKAGE="$WORK/boston-release"
node scripts/geo/prepare-living-release.mjs "$SOURCE" "$PACKAGE"
LIVING_CITY_DIR="$PACKAGE/city" npx rspack serve --config rspack.config.js --host 127.0.0.1
```

The output directory must be new. The command runs offline. It checks that the source has a version, the expected origin and a valid build date. It walks the [regional tile index](../src/living/native-index.js), checks parent references, decodes every mesh and raster and checks labels. It preserves the original gzip bytes, including the manifest. It writes `inventory.json` last, outside the public directory. Never publish a partial folder.

The inventory includes [coverage by terrain cell](../src/living/coverage.js), object names, MIME types, stored sizes and SHA-256 hashes. Its release ID hashes the ordered object list. Rebuilding the tested Boston source `35e694572c` produced the same digest twice. The complete map has **7,519 objects, 194,629,248 stored bytes**. Review metadata embedded in tiles as well as separate files, since building tiles can carry names.

The region spans roughly 51 × 48 km with 2,021 occupied 1 km terrain cells. A pin needs both terrain and its coarse parent. The editor checks the grid for holes before making a map request. It follows the camera with four nearby 4 km blocks and an optional ring of twelve coarse blocks. A street project at the edge of the map gets the same detail policy as downtown. The camera, terrain anchor, labels and water all use the native grid. Pan and zoom tests can require many more requests than the opening view.

## Adding cities to the editor

The current packager checks Boston's origin and known central tiles. Dropping in a different archive will not enable a city. For the next city, put these checks in a reviewed descriptor with the release URL and digest, coverage rows or polygon, map origin, projection, tile sizes, time zone, seasonal rules, default camera, elevation policy and source credits. Update the packager and runtime together. Check [the registry](../src/tested/geo-data-sources.js), [native index](../src/living/native-index.js), [terrain anchor](../src/living/elevation.js), [solar clock](../src/living/solar.js), [place labels](../src/living/places.js) and [picker](../src/editor/components/elements/GeoSidebar.jsx) for Boston-specific assumptions.

Keep one Living Cities entry. Resolve the pin against the catalog, use a deterministic priority where polygons overlap, and request nothing outside coverage or when hidden. Resolve one immutable release per open layer. Keep the old map visible until its replacement is ready. An open layer must retain its release through later catalog updates and authorization renewals. The scene stores the existing location and map choice. Reopening can pick up a newer release. Exact historical replay would need a separate decision about persistence.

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

Use `/cities/<slug>/<release>/meta.json`, with all child paths relative to that directory. The packager turns `g/0_0.bin.gz` into `city/g/0_0.bin` for upload. Store the existing gzip bytes under that logical key with `Content-Encoding: gzip`. [Prevent decompressive transcoding](https://docs.cloud.google.com/storage/docs/transcoding) with `no-transform`. Never recompress these bytes.

Use a reviewed, read-only staging package. The Bash example below verifies every file before the first upload and batches each directory with [Storage CLI](https://docs.cloud.google.com/sdk/gcloud/reference/storage/cp) input paths. The [trailing slash](https://docs.cloud.google.com/storage/docs/objects#command-line) and a separate batch per directory preserve names such as `g/0_0.bin` and `b/0_0.bin`. It uses [create-only preconditions](https://docs.cloud.google.com/storage/docs/request-preconditions) and copies the manifest last. Set `PACKAGE`, `PROJECT` and `BUCKET` explicitly. Run this in a fresh Bash shell with `jq`, `shasum` and a staging identity.

```bash
set -euo pipefail
cd "${PACKAGE:?}"
prefix=$(jq -er '"cities/" + .city + "/" + .release' inventory.json)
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
2. Limit new grants and renewals per user or guest, with an IP backstop that allows for offices and schools behind shared addresses. Enforce city and global grant limits on the issuing server. Let operators pause a release. Derive the exact host and allowed release from a server-controlled catalog. Never sign an arbitrary client URL. Include the trailing slash in `https://city-assets.example.org/cities/boston/<release>/`. Start with ten minutes and renew only for a map still in use.
3. Add the signed fields **to every object request**. A relative child URL drops the manifest's query string. Cover the initial fetch, renderer tile requests and labels in [layer.js](../src/living/layer.js) plus height and shore in [boston.js](../src/living/boston.js). Check the destination against the granted prefix. Share one renewal among concurrent requests, retry an expired grant once, respect throttling and retain cancellation. No retry loop on 403, 429 or 5xx. The current local client has no signer.
4. A signed URL is reusable by anyone who sees it until it expires. Keep signatures in memory and out of saved scenes, diagnostics, analytics and shared URLs. Limit access to request logs that contain query strings and redact them before export. Rotate keys with an overlap longer than outstanding grants. Clients can retain bytes already delivered.
5. Stop new grants first during abuse. Outstanding grants still work until expiry. For an urgent block, use a pretested [Cloud Armor edge policy](https://docs.cloud.google.com/armor/docs/security-policy-overview#edge-policies) on the affected path or revoke a compromised key. Test the edge rule on a warm cache. A backend limiter cannot count CDN hits. A limit on grants alone cannot cap bytes served to a valid grant. Leave the editor and other map providers running.

## Estimate cost and detect abuse

For a project opened once per session, count the requests and encoded bytes for that view. Storage is shared across users. In the local editor with the full regional package and default display settings, six opening views requested **3.48–8.54 MB** of city objects each. Downtown requested 56 files totaling 8,539,699 bytes, including terrain, labels and the manifest. Keeping the whole region available added only 10,690 bytes of manifest data to the same downtown tile list.

Example in USD using the first North America tier on the [Cloud CDN pricing page](https://cloud.google.com/cdn/pricing). Multiply cold downtown opens by `8,539,699 / 2^30 × $0.08 + 56 / 10,000 × $0.0075`. This models compressed map bodies and lookup requests. Check current rates and billing regions before budgeting.

| Monthly sessions with one cold downtown open | Delivered GiB | Lookups | Estimated transfer + lookups |
| ---: | ---: | ---: | ---: |
| 1,000 | 7.95 | 56,000 | $0.68 |
| 10,000 | 79.53 | 560,000 | $6.78 |
| 100,000 | 795.32 | 5,600,000 | $67.83 |
| 1,000,000 | 7,953.21 | 56,000,000 | $678.26 |

Edge hits reduce origin work. They still incur CDN delivery and lookup charges. Browser hits can save a network request. Add cache fills, response overhead, storage and operations, load balancer processing, logging, grant issuance and optional protection costs. A new [load balancer](https://cloud.google.com/load-balancing/pricing) at $0.025/hour for the first group of forwarding rules would add about $18.25 over 730 hours. Check the existing infrastructure before adding a fixed charge. One backend can serve every city.

Use [CDN metrics and logs](https://docs.cloud.google.com/cdn/docs/logging) to compare bytes, requests, cache hits, error rates and grants by city and release. Track median and 95th percentile bytes per map session including pans, zoom, skyline and repeat opens. The six-stop pan test made 1,046 requests including movement between stops. One city can still mean many viewpoints. Estimate the real bill from measured session totals and the region mix.

Set [billing alerts](https://docs.cloud.google.com/billing/docs/how-to/budgets) at 50%, 80% and 100% of the monthly budget and on forecast overspend. Budget notifications can lag and do not cap traffic. Also alert on short-term delivery spikes, low cache hits, unexpected grants, and 403 or 429 surges. For example, investigate a sustained 3× increase in bytes per grant versus the same hour last week, with a minimum traffic floor. Agree on an emergency bytes-per-minute threshold and test the path-specific pause before launch.

## Verify, promote and roll back

- **Inspect staging.** Independently compare stored object counts, compressed lengths, hashes and headers with the inventory. Check each tile family and the JSON files through the actual CDN. Confirm one decompression in the browser, the correct MIME type, and a real failure for a missing key. Test unauthorized, expired, wrong-prefix and direct bucket requests before and after warming the cache. Verify the correct CORS headers for each allowed origin. Confirm a renewed grant still uses the same release and gets cache hits.
- **Use the editor.** For an accessible unsigned test route, `LIVING_INDEX` can point to the version's `meta.json` with `LIVING_INVENTORY` set to the matching local inventory path. A protected route needs the client integration above. Test a blank scene and a saved scene, downtown and an outer pin, terrain and sea level, object and street placement, date, Environment sun and shadows, navigation, map switching, failed children and cleanup. An invalid pin, hidden layer or zero opacity must initiate no downloads. Confirm no Google requests for the Living view. Check [release targets and outstanding gaps](living-layer-log.md#remaining-release-checks).
- **Promote one city.** Keep an immutable release directory and update only the reviewed catalog entry. Record the UTC publication time, digest, previous version and test result. Use a generation precondition on a mutable storage catalog to prevent concurrent promotions from overwriting each other. Start with a small cohort and compare errors, placement, appearance and delivery with the last release. Avoid per-tile overwrites or a global cache purge.
- **Roll back.** Restore that city's previous catalog pointer with the same concurrency check. Test a new open after the catalog TTL and verify the old build date and terrain. Keep existing sessions on their original release unless it was withdrawn for safety. Retain the last known good version and any release still eligible for renewal. Remove obsolete versions only after the rollback window, active sessions and license obligations have been accounted for.
