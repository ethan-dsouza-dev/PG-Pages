#!/bin/sh
# Runs the sync tests against the local Supabase started by `npm run sync:start`.
set -e
status=$(npx --yes supabase@3.8.0 status -o env)
value() { printf '%s\n' "$status" | sed -n "s/^$1=\"\{0,1\}\([^\"]*\)\"\{0,1\}$/\1/p"; }
VITE_TEST_SUPABASE_URL=$(value API_URL)
VITE_TEST_SUPABASE_KEY=$(value PUBLISHABLE_KEY)
export VITE_TEST_SUPABASE_URL VITE_TEST_SUPABASE_KEY
if [ -z "$VITE_TEST_SUPABASE_KEY" ]; then
  echo "Local Supabase isn't running. Start it with: npm run sync:start" >&2
  exit 1
fi
exec npx vitest run src/data/sync/supabase.integration.test.ts
