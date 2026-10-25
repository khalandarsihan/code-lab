#!/usr/bin/env bash
# Install (or remove) the cron job that runs auto-deploy.sh every 5 minutes.
#   scripts/install-auto-deploy.sh             install
#   scripts/install-auto-deploy.sh --remove    uninstall
#   scripts/install-auto-deploy.sh --status    show cron line and the last log lines
set -euo pipefail
REPO="${CODELAB_REPO:-$HOME/code-lab}"
TAG="# codelab-auto-deploy"
LINE="*/5 * * * * $REPO/scripts/auto-deploy.sh $TAG"
LOG="$HOME/.local/state/codelab-deploy/deploy.log"
current=$(crontab -l 2>/dev/null | grep -vF "$TAG" || true)

case "${1:-}" in
  --remove) printf '%s\n' "$current" | crontab -; echo "Removed."; ;;
  --status) crontab -l 2>/dev/null | grep -F "$TAG" || echo "Not installed."; tail -n 15 "$LOG" 2>/dev/null || echo "No log yet." ;;
  "")
    mkdir -p "$HOME/.config/codelab"
    if [ ! -e "$HOME/.config/codelab/marker.env" ]; then
      echo "Note: create ~/.config/codelab/marker.env (chmod 600) with MARKER_SHARED_SECRET=... so marker changes deploy too."
    fi
    printf '%s\n%s\n' "$current" "$LINE" | sed '/^$/d' | crontab -
    echo "Installed: $LINE"
    ;;
  *) echo "Unknown option $1" >&2; exit 2 ;;
esac
