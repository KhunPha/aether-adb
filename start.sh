#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")"

echo "Stopping any previous AetherADB server on port 3456..."
if command -v fuser >/dev/null 2>&1; then
  fuser -k 3456/tcp >/dev/null 2>&1 || true
elif command -v lsof >/dev/null 2>&1; then
  lsof -ti tcp:3456 | xargs -r kill -9 >/dev/null 2>&1 || true
fi

if [ ! -d "node_modules" ]; then
  echo "Installing Node.js dependencies..."
  npm install
fi

if [ ! -d ".venv" ] && command -v python3 >/dev/null 2>&1; then
  echo "Setting up Python venv for Story Video Renderer..."
  python3 -m venv .venv && .venv/bin/pip install --quiet edge-tts pillow || true
fi

if [ ! -f "dist/index.html" ]; then
  echo "Building AetherADB Studio UI..."
  npm run build
fi

echo "Starting AetherADB Studio at http://127.0.0.1:3456 ..."
if command -v xdg-open >/dev/null 2>&1; then
  (sleep 2 && xdg-open "http://127.0.0.1:3456" >/dev/null 2>&1) &
fi

exec node server/index.js

