#!/bin/sh
# Runs npm inside a Node container as your own user, so the host needs no Node install.
# Usage: scripts/npm.sh install | run test | run build ...
set -eu
cd "$(dirname "$0")/.."
exec docker run --rm --user "$(id -u):$(id -g)" \
  -e HOME=/tmp -e npm_config_cache=/tmp/.npm \
  -v "$PWD/frontend:/app" -w /app node:22-alpine npm "$@"
