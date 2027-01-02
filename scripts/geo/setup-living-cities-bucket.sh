#!/usr/bin/env bash
#
# One-time Google Cloud setup for publishing Living Cities: a public, read-only
# bucket for the map files, and an account the GitHub Action can use to add to
# it without a stored key. Safe to run again; it converges to what is here.
#
# Usage, signed in to gcloud as an owner of the project:
#   scripts/geo/setup-living-cities-bucket.sh [PROJECT] [BUCKET] [REGION]
#
# Doc: docs/living-city-releases.md

set -euo pipefail

PROJECT="${1:-dstreet-305604}"
BUCKET="${2:-3dstreet-living-cities}"
REGION="${3:-us-central1}"
REPO="3DStreet/3dstreet"
POOL="github-actions"
PROVIDER="living-cities"
ACCOUNT="living-cities-publisher"
EMAIL="${ACCOUNT}@${PROJECT}.iam.gserviceaccount.com"
HERE="$(cd "$(dirname "$0")" && pwd)"

echo ">> Services in $PROJECT"
gcloud services enable storage.googleapis.com iam.googleapis.com \
  iamcredentials.googleapis.com sts.googleapis.com --project "$PROJECT"

echo ">> Bucket gs://$BUCKET in $REGION"
if ! gcloud storage buckets describe "gs://$BUCKET" --project "$PROJECT" >/dev/null 2>&1; then
  gcloud storage buckets create "gs://$BUCKET" --project "$PROJECT" \
    --location "$REGION" --uniform-bucket-level-access
fi
# Which sites' pages may read the files: the same as for user assets.
gcloud storage buckets update "gs://$BUCKET" --project "$PROJECT" \
  --cors-file "$HERE/../../public/cors.json"

grant() {
  gcloud storage buckets add-iam-policy-binding "gs://$BUCKET" \
    --project "$PROJECT" --member "$1" --role "$2" >/dev/null
}
# Anyone can read and list. Without listing, a missing tile answers 403, not 404.
grant allUsers roles/storage.objectViewer

echo ">> Publisher $EMAIL"
if ! gcloud iam service-accounts describe "$EMAIL" --project "$PROJECT" >/dev/null 2>&1; then
  gcloud iam service-accounts create "$ACCOUNT" --project "$PROJECT" \
    --display-name "Living Cities publisher (GitHub Actions)"
  # A new account takes a moment before it can be given a role.
  sleep 15
fi
# It can add files to this bucket, but never change or delete one.
grant "serviceAccount:$EMAIL" roles/storage.objectCreator
grant "serviceAccount:$EMAIL" roles/storage.legacyBucketReader

echo ">> Sign-in for GitHub Actions of $REPO, main branch only"
if ! gcloud iam workload-identity-pools describe "$POOL" \
  --project "$PROJECT" --location global >/dev/null 2>&1; then
  gcloud iam workload-identity-pools create "$POOL" --project "$PROJECT" \
    --location global --display-name "GitHub Actions"
fi
MAPPING="google.subject=assertion.sub,attribute.repository=assertion.repository"
CONDITION="assertion.repository == '$REPO' && assertion.ref == 'refs/heads/main'"
VERB=create-oidc
if gcloud iam workload-identity-pools providers describe "$PROVIDER" \
  --project "$PROJECT" --location global \
  --workload-identity-pool "$POOL" >/dev/null 2>&1; then
  VERB=update-oidc
fi
gcloud iam workload-identity-pools providers "$VERB" "$PROVIDER" \
  --project "$PROJECT" --location global --workload-identity-pool "$POOL" \
  --issuer-uri "https://token.actions.githubusercontent.com" \
  --attribute-mapping "$MAPPING" --attribute-condition "$CONDITION"
NUMBER="$(gcloud projects describe "$PROJECT" --format 'value(projectNumber)')"
POOL_NAME="projects/$NUMBER/locations/global/workloadIdentityPools/$POOL"
gcloud iam service-accounts add-iam-policy-binding "$EMAIL" --project "$PROJECT" \
  --role roles/iam.workloadIdentityUser \
  --member "principalSet://iam.googleapis.com/$POOL_NAME/attribute.repository/$REPO" \
  >/dev/null

cat <<DONE

Done. In GitHub, under Settings > Secrets and variables > Actions > Variables,
add these repository variables (none of them is secret):

  LIVING_CITIES_BUCKET            $BUCKET
  LIVING_CITIES_SERVICE_ACCOUNT   $EMAIL
  LIVING_CITIES_IDENTITY_PROVIDER $POOL_NAME/providers/$PROVIDER

Then run the "living-cities" workflow on main to publish the cities.
DONE
