#!/usr/bin/env bash
# Poll origin/main and run update-deploy.sh when there is something new.
# Meant to be run by cron (see scripts/install-auto-deploy.sh). Outbound only:
# nothing listens on your machine and no GitHub token is needed for a public repo.
#
# The marker is rebuilt only when marker/ or the shared checkers changed, using
# the secret in $MARKER_ENV_FILE (default ~/.config/codelab/marker.env, a line
# MARKER_SHARED_SECRET=...). That file is never part of the repo.
#
# A commit whose deploy failed is not retried until a newer commit arrives.
set -uo pipefail

REPO="${CODELAB_REPO:-$HOME/code-lab}"
BRANCH="${DEPLOY_BRANCH:-main}"
STATE="${DEPLOY_STATE_DIR:-$HOME/.local/state/codelab-deploy}"
MARKER_ENV_FILE="${MARKER_ENV_FILE:-$HOME/.config/codelab/marker.env}"
UPDATE="${UPDATE_SCRIPT:-$REPO/scripts/update-deploy.sh}"
export PATH="/usr/local/bin:/usr/bin:/bin:$PATH"

mkdir -p "$STATE"
LOG="$STATE/deploy.log"
log() { printf '%s %s\n' "$(date '+%F %T')" "$*" >> "$LOG"; }

main() {
  exec 9>"$STATE/lock"
  flock -n 9 || exit 0   # a deploy is already running

  git -C "$REPO" fetch -q origin "$BRANCH" || { log "fetch failed"; exit 0; }
  new=$(git -C "$REPO" rev-parse "origin/$BRANCH")
  old=$(git -C "$REPO" rev-parse HEAD)
  done_sha=$(cat "$STATE/deployed" 2>/dev/null || true)
  failed_sha=$(cat "$STATE/failed" 2>/dev/null || true)

  [ "$new" = "$done_sha" ] && exit 0
  [ "$new" = "$failed_sha" ] && exit 0
  if [ -z "$done_sha" ] && [ "$new" = "$old" ]; then
    # First run on an already-current checkout: remember it, don't redeploy.
    echo "$new" > "$STATE/deployed"; exit 0
  fi

  base="${done_sha:-$old}"
  if ! git -C "$REPO" merge -q --ff-only "origin/$BRANCH" >> "$LOG" 2>&1; then
    log "cannot fast-forward $REPO (local changes or divergence); fix by hand"
    echo "$new" > "$STATE/failed"; exit 0
  fi

  args=(--no-pull)
  if git -C "$REPO" diff --name-only "$base" "$new" 2>/dev/null \
      | grep -qE '^(marker/|frontend/src/tasks/checkers/|frontend/src/runners/|frontend/src/databases/)'; then
    if [ -r "$MARKER_ENV_FILE" ]; then
      # shellcheck disable=SC1090
      set -a; . "$MARKER_ENV_FILE"; set +a
      if [ -n "${MARKER_SHARED_SECRET:-}" ]; then args+=(--marker); fi
    fi
    [[ " ${args[*]} " == *" --marker "* ]] || log "marker files changed but no secret in $MARKER_ENV_FILE; marker NOT rebuilt"
  fi

  log "deploying ${new:0:7} (${args[*]})"
  if "$UPDATE" "${args[@]}" >> "$LOG" 2>&1; then
    echo "$new" > "$STATE/deployed"; rm -f "$STATE/failed"
    log "deployed ${new:0:7}"
  else
    echo "$new" > "$STATE/failed"
    log "DEPLOY FAILED for ${new:0:7}; will not retry until a newer commit (see log above)"
  fi
  exit 0
}
main "$@"
