#!/usr/bin/env bash
# Deploys one app to Vercel from a clean copy of the repo, without secrets or local files.
# Stops if any key from .secrets appears in that copy.
#
#   VERCEL_ORG_ID=... VERCEL_PROJECT_ID=... scripts/deploy/vercel.sh [--prod]
#
# The project decides which app is built: its Root Directory is apps/web or examples/storefront.
set -euo pipefail

: "${VERCEL_ORG_ID:?Set VERCEL_ORG_ID}"
: "${VERCEL_PROJECT_ID:?Set VERCEL_PROJECT_ID}"

root="$(cd "$(dirname "$0")/../.." && pwd)"
copy="$(mktemp -d)/totalis"
trap 'rm -rf "$(dirname "$copy")"' EXIT

rsync -a \
  --exclude .git --exclude .secrets --exclude '.env*' --exclude .vercel \
  --exclude node_modules --exclude .next --exclude dist --exclude target \
  --exclude .cache --exclude test_snapshots --exclude '*.tsbuildinfo' \
  "$root/" "$copy/"

node -e '
  const { readFileSync, readdirSync } = require("node:fs");
  const [secrets, copy] = process.argv.slice(1);
  const keys = Object.values(JSON.parse(readFileSync(secrets, "utf8")));
  const leaks = readdirSync(copy, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => `${entry.parentPath}/${entry.name}`)
    .filter((path) => keys.some((key) => readFileSync(path, "latin1").includes(key)));
  if (leaks.length) {
    console.error("Secret found in:", leaks.join(", "));
    process.exit(1);
  }
  console.log(`Secret scan clean (${keys.length} keys).`);
' "$root/.secrets/testnet.json" "$copy"

if [[ "${DRY_RUN:-}" == 1 ]]; then
  du -sh "$copy" | cut -f1
  exit 0
fi

cd "$copy"
npx --yes vercel@latest deploy --yes "$@"
