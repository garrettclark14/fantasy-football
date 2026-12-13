#!/usr/bin/env bash
# macOS/Linux launcher. ./start-redzone.sh [demo]
set -e
cd "$(dirname "$0")"
command -v node >/dev/null || { echo "Node.js 20+ required: https://nodejs.org/"; exit 1; }
[ -d node_modules ] || npm install
[ "$1" = "demo" ] && export SIMULATE=1
npm start
