#!/usr/bin/env bash
set -Eeuo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/.."

echo "[post-merge] Installing locked workspace dependencies"
corepack pnpm install --frozen-lockfile

echo "[post-merge] Running the guarded local bootstrap (build, migrations, seeds)"
node --import ./scripts/replit-env.mjs ./scripts/local-bootstrap.mjs

echo "[post-merge] Building the database package"
corepack pnpm --filter @education-template/database run build

echo "[post-merge] Building the web bundle"
corepack pnpm --filter @education-template/web exec vite build

echo "[post-merge] Setup complete"
