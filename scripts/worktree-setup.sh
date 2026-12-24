#!/usr/bin/env bash
# Sets up a new git worktree. Orca runs it for every worktree it creates: the repo's Orca setup
# script is `bash scripts/worktree-setup.sh`. Link each untracked file a worktree needs from the
# main checkout as "$root/<file>"; that is also what gets copied to the PC for workers there.
set -euo pipefail

# The main checkout. Orca names it; plain git worktrees fall back to git.
root="${ORCA_ROOT_PATH:-$(dirname "$(git rev-parse --path-format=absolute --git-common-dir)")}"

if [ -f "$root/.env.local" ]; then ln -sfn "$root/.env.local" .env.local; fi
if [ -d "$root/.vercel" ]; then ln -sfn "$root/.vercel" .vercel; fi

npm ci
