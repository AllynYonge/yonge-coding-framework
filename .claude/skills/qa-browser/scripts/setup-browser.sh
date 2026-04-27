#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
BROWSER_DIR="$ROOT/scripts/qa-browser"

if ! command -v node >/dev/null 2>&1; then
  echo "Node.js is required for qa-browser." >&2
  exit 1
fi

if ! command -v npm >/dev/null 2>&1; then
  echo "npm is required for qa-browser setup." >&2
  exit 1
fi

cd "$BROWSER_DIR"
if [ -f package-lock.json ]; then
  npm ci
else
  npm install
fi
npm run build
npx playwright install chromium
chmod +x dist/qa-browser

echo "qa-browser ready: $BROWSER_DIR/dist/qa-browser"
