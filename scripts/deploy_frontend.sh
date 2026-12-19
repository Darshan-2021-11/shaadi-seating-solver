#!/usr/bin/env bash
# Deploy a static build directory to AWS Amplify Hosting (manual deploy, no Git connection).
# Usage: scripts/deploy_frontend.sh <dist_dir>
set -euo pipefail

REGION="${AWS_REGION:-ap-south-1}"
APP_NAME="${AMPLIFY_APP_NAME:-shaadi-seating}"
BRANCH="${AMPLIFY_BRANCH:-main}"
DIST="${1:?usage: deploy_frontend.sh <dist_dir>}"

if [ "${VITE_USE_FAKE_API:-0}" = "1" ]; then
  echo "refusing to deploy a FAKE API build"
  exit 1
fi

if [ ! -f "$DIST/index.html" ]; then
  echo "missing $DIST/index.html" >&2
  exit 1
fi

APP_ID="$(aws amplify list-apps --region "$REGION" --query "apps[?name=='$APP_NAME'].appId | [0]" --output text)"
if [ -z "$APP_ID" ] || [ "$APP_ID" = "None" ]; then
  echo "creating Amplify app $APP_NAME"
  APP_ID="$(aws amplify create-app --name "$APP_NAME" --platform WEB --region "$REGION" --query app.appId --output text)"
fi
echo "app id: $APP_ID"

if ! aws amplify get-branch --app-id "$APP_ID" --branch-name "$BRANCH" --region "$REGION" >/dev/null 2>&1; then
  echo "creating branch $BRANCH"
  aws amplify create-branch --app-id "$APP_ID" --branch-name "$BRANCH" --region "$REGION" >/dev/null
fi

mkdir -p build && rm -f build/site.zip
python3 -c "import shutil,sys; shutil.make_archive('build/site','zip',sys.argv[1])" "$DIST"

read -r JOB_ID UPLOAD_URL < <(aws amplify create-deployment --app-id "$APP_ID" --branch-name "$BRANCH" --region "$REGION" --query "[jobId, zipUploadUrl]" --output text)
echo "job id: $JOB_ID"

# Upload. If S3 answers 403 SignatureDoesNotMatch, retry once with an explicit Content-Type.
RESP="$(mktemp)"
trap 'rm -f "$RESP"' EXIT
CODE="$(curl -sS -X PUT -T build/site.zip "$UPLOAD_URL" -o "$RESP" -w '%{http_code}')"
if [ "$CODE" = "403" ] && grep -q SignatureDoesNotMatch "$RESP"; then
  echo "upload got 403 SignatureDoesNotMatch; retrying with Content-Type: application/zip"
  CODE="$(curl -sS -X PUT -H "Content-Type: application/zip" -T build/site.zip "$UPLOAD_URL" -o "$RESP" -w '%{http_code}')"
fi
if [ "${CODE:0:1}" != "2" ]; then
  echo "upload failed (HTTP $CODE)"
  exit 1
fi
echo "uploaded build/site.zip"

aws amplify start-deployment --app-id "$APP_ID" --branch-name "$BRANCH" --job-id "$JOB_ID" --region "$REGION" >/dev/null

STATUS=""
for _ in $(seq 1 60); do
  STATUS="$(aws amplify get-job --app-id "$APP_ID" --branch-name "$BRANCH" --job-id "$JOB_ID" --region "$REGION" --query job.summary.status --output text)"
  case "$STATUS" in
    SUCCEED) break ;;
    FAILED|CANCELLED) echo "deployment $STATUS"; exit 1 ;;
  esac
  sleep 5
done
if [ "$STATUS" != "SUCCEED" ]; then
  echo "deployment timed out (status=$STATUS)"
  exit 1
fi
echo "deployment SUCCEED"

echo "AMPLIFY_URL=https://$BRANCH.$APP_ID.amplifyapp.com"
