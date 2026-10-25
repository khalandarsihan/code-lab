#!/usr/bin/env bash
# Update a local docker deployment of Code Lab after pulling new code.
#
#   scripts/update-deploy.sh                 pull, rebuild image, recreate, migrate, import
#   scripts/update-deploy.sh --marker        also rebuild the marker and reconnect networks
#   scripts/update-deploy.sh --no-pull       skip git pull
#
# Settings (override with environment variables):
#   CODELAB_REPO       path to this repo                  (default: ~/code-lab)
#   FRAPPE_DOCKER      path to frappe_docker              (default: ~/frappe_docker)
#   SITE               Frappe site name                   (default: codelab.localhost)
#   MARKER_NETWORK     marker's internal docker network   (default: codelab_marker_internal)
#   MARKER_SHARED_SECRET  required with --marker; must equal codelab_marker_secret in Frappe
#
# Never runs "down -v": the database lives in a volume and is kept.
set -euo pipefail

REPO="${CODELAB_REPO:-$HOME/code-lab}"
FD="${FRAPPE_DOCKER:-$HOME/frappe_docker}"
SITE="${SITE:-codelab.localhost}"
NET="${MARKER_NETWORK:-codelab_marker_internal}"
PULL=1
MARKER=0

for arg in "$@"; do
  case "$arg" in
    --marker) MARKER=1 ;;
    --no-pull) PULL=0 ;;
    -h|--help) sed -n '2,16p' "$0"; exit 0 ;;
    *) echo "Unknown option: $arg" >&2; exit 2 ;;
  esac
done

if [ "$MARKER" = 1 ] && [ -z "${MARKER_SHARED_SECRET:-}" ]; then
  echo "--marker needs MARKER_SHARED_SECRET (the same value as codelab_marker_secret in Frappe)." >&2
  exit 2
fi

step() { printf '\n==> %s\n' "$*"; }

compose() {
  (cd "$FD" && CUSTOM_IMAGE="${CUSTOM_IMAGE:-codelab}" CUSTOM_TAG="${CUSTOM_TAG:-latest}" PULL_POLICY="${PULL_POLICY:-never}" \
    docker compose -p codelab \
      -f compose.yaml -f overrides/compose.mariadb.yaml -f overrides/compose.redis.yaml \
      -f overrides/compose.noproxy.yaml -f overrides/compose.codelab.yaml "$@")
}

if [ "$PULL" = 1 ]; then
  step "Pull latest code"
  git -C "$REPO" pull origin main
fi

step "Rebuild the app image"
(cd "$FD" && docker build --build-context "src=$REPO" -f Dockerfile.codelab -t codelab:latest .)

step "Recreate the Frappe containers on the new image"
compose up -d --force-recreate

step "Wait for the backend"
for _ in $(seq 1 30); do
  docker exec codelab-backend-1 true 2>/dev/null && break
  sleep 2
done
sleep 5

step "Migrate"
docker exec codelab-backend-1 bench --site "$SITE" migrate

step "Refresh the front-end assets"
docker exec codelab-backend-1 bash -c 'rm -rf sites/assets/codelab && cp -r apps/codelab/codelab/public sites/assets/codelab'

step "Import lessons"
docker exec codelab-backend-1 bench --site "$SITE" codelab-import-lessons

if [ "$MARKER" = 1 ]; then
  step "Rebuild the marker"
  (cd "$REPO/marker/deploy" && docker compose up -d --build)
fi

# Recreating the Frappe containers drops their link to the marker network.
if docker network inspect "$NET" >/dev/null 2>&1; then
  step "Connect Frappe containers to $NET"
  for c in codelab-backend-1 codelab-queue-long-1 codelab-queue-short-1; do
    docker network connect "$NET" "$c" 2>/dev/null || true
  done
else
  echo "Network $NET not found; skipping marker connection (set MARKER_NETWORK if yours differs)."
fi

step "Status"
echo "lesson files in image: $(docker exec codelab-backend-1 ls apps/codelab/codelab/lesson_data | wc -l)"
docker ps --format '{{.Names}}\t{{.Image}}\t{{.Status}}' | grep -E 'codelab|marker' || true
echo
echo "Done. Hard-refresh the browser (Ctrl+Shift+R)."
