# Living Cities releases

[Living Cities](https://github.com/RealMithrandir/living-boston) are community 3D city models that share one file format. Each city the editor knows is one [geospatial data layer](geo-data-layers.md#living-cities), and its files are a folder of static tiles the browser reads directly. No city needs a server of its own.

**Status:** nine cities are in the catalog and work with files on this machine. The scripts to publish them are ready, but they are not published: until `LIVING_CITIES_HOST` in [geo-data-sources.js](../src/tested/geo-data-sources.js) has an address, no build offers them. See [Publish](#publish).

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

## Updates

Every Living Cities repository names its current archive in `cities/<slug>/tiles.env`. The [living-cities workflow](../.github/workflows/living-cities.yml) reads those every Tuesday. A new version is downloaded, checked against its SHA-256 and run through the packager. Those that pass go into a PR that changes `src/living/city-releases.js`. If a city fails, the run is red and says why, that city stays at its version, and the others still get their PR.

Before merging such a PR, look at the city in the editor: the packager checks the format, not how a place looks. GitHub does not run CI on a PR a workflow opened; close and reopen it to start CI. Merging uploads the new version.

The same by hand: `node scripts/geo/fetch-living-cities.mjs DIRECTORY [SLUG...] --update`.

When an author replaces an archive, the old one is often gone, so a version that was never published may no longer be downloadable. Run the update again to move to the current one.

## Add a city

1. Check the city's data sources and licenses. The engine's code is MIT, the city data is usually ODbL plus the municipal sources. Look for a statement in that city's own repository: several forks still carry Boston's.
2. Add its entry to [cities.js](../src/living/cities.js): the repository, the time zone, the credits. The slug is its folder under `cities/` there, and is saved in scenes as `living-<slug>`: never change it.
3. Run the fetch script for that slug with `--update`. It finds the archive and writes `src/living/city-releases.js`.
4. Look at the city in the editor and open a PR.

Known limits: only the trees in the tree tiles are drawn, so Kelowna's forests, which its own app generates from a canopy grid, are missing. The custom colors some cities set for their own app are not applied.

## Publish

The files go in one public Cloud Storage bucket, apart from user uploads, at `<slug>/<version>/<file>`. A published version is never changed or deleted, so browsers keep the files and a page that is still open on an old version keeps working.

### Set up, once

1. Signed in to `gcloud` as an owner of the production project, run [the setup script](../scripts/geo/setup-living-cities-bucket.sh). It is safe to run again.

   ```sh
   scripts/geo/setup-living-cities-bucket.sh
   ```

   It creates the bucket `3dstreet-living-cities`, lets anyone read it, allows the origins in [cors.json](../public/cors.json), and creates an account for the workflow. That account can add files to this bucket and nothing else, and only the `main` branch of this repository can use it. There is no key to store.

2. Add the three repository variables it prints, in GitHub under **Settings → Secrets and variables → Actions → Variables**. Until then the workflow's publish job is skipped.
3. Run the **living-cities** workflow on `main`. It uploads every city.
4. Set `LIVING_CITIES_HOST` to `https://storage.googleapis.com/3dstreet-living-cities/` and deploy the app.

### After that

A catalog change that lands on `main` uploads the versions that are missing. **Deploy the app after that run is green**: a build asks for the versions in its catalog, published or not.

By hand, signed in to `gcloud`:

```sh
node scripts/geo/publish-living-cities.mjs ~/living-cities 3dstreet-living-cities --dry-run
```

The [publish script](../scripts/geo/publish-living-cities.mjs) compares every file with the inventory, uploads what is missing, compares what the bucket lists, uploads `meta.json` last, and then reads two files back as the editor would. A publish that stopped halfway can be run again.

To go back a version, revert the catalog change and deploy. The old files are still there.

The scripts were tested with a storage emulator, not yet with a real bucket.

## Cost

Storage is about 1.5 GB for all nine cities, a few cents a month, plus each new version. What grows is delivery. In the local editor, opening one of six views in Boston asked for 41–58 files and **3.48–8.54 MB**. At $0.12 per GiB, the first tier for delivery from Cloud Storage in North America (check the [pricing page](https://cloud.google.com/storage/pricing)):

| Monthly opens of a downtown view, nothing cached | Delivered GiB | Estimate |
| -----------------------------------------------: | ------------: | -------: |
|                                            1,000 |             8 |       $1 |
|                                           10,000 |            80 |      $10 |
|                                          100,000 |           795 |      $95 |

Moving around a city loads more. Set a [billing alert](https://docs.cloud.google.com/billing/docs/how-to/budgets); it warns, it does not stop traffic.

CORS keeps other sites' pages from reading the files, not a program. If the traffic grows or someone else uses the bucket, the next step is Cloud CDN in front of it, and after that [signed addresses](https://docs.cloud.google.com/cdn/docs/using-signed-urls) for each open map, which need a change in `src/living/layer.js` and `src/living/city.js`: every tile request would have to carry the signature.
