#!/usr/bin/env bash
# Smoke test: builds the server, then runs it once per APP value against a freshly seeded
# throwaway database (never drawer.db) and checks each app's server answers its own routes
# and not the other app's. Needs no .env or secrets.
#
#   cd server && ./scripts/smoke.sh
set -euo pipefail

cd "$(dirname "$0")/.."
PORT="${SMOKE_PORT:-18090}"
WORK="$(mktemp -d)"
trap 'kill "${PID:-}" 2>/dev/null || true; rm -rf "$WORK"' EXIT

go build -o "$WORK/drawer" ./cmd/drawer
cp -R migrations "$WORK/"
FAILED=0

# expect <method> <path> <status>
expect() {
  local got
  got=$(curl -s -o /dev/null -w '%{http_code}' -X "$1" -H 'X-Cron-Secret: smoke' "localhost:$PORT$2")
  # 2xx: any success
  if [[ "$got" == "$3" || ( "$3" == 2xx && "$got" == 2?? ) ]]; then
    echo "  ok   $1 $2 -> $got"
  else
    echo "  FAIL $1 $2 -> $got, want $3"
    FAILED=1
  fi
}

start() {
  rm -f "$WORK"/drawer.db*
  (cd "$WORK" && exec env -i PATH="$PATH" HOME="$HOME" APP="$1" PORT="$PORT" \
    ENV=development DEV_AUTH_BYPASS=true DEV_AUTH_USER_ID=user1 DEV_SEED_DATA=true \
    CRON_SECRET=smoke CROSSWORD_SYNC=false EVENT_NOTIFICATIONS_ENABLED=false \
    ./drawer >"$WORK/$1.log" 2>&1) &
  PID=$!
  for _ in $(seq 1 60); do
    curl -s -o /dev/null "localhost:$PORT/api/v1/settings" && return 0
    if ! kill -0 "$PID" 2>/dev/null; then break; fi
    sleep 0.5
  done
  echo "  FAIL server with APP=$1 didn't start:"; tail -20 "$WORK/$1.log"; exit 1
}

stop() { kill "$PID" 2>/dev/null || true; wait "$PID" 2>/dev/null || true; PID=; }

echo "APP=all"
start all
expect GET /api/v1/user/me 2xx
expect GET /api/v1/settings 200
expect GET /api/v1/feed 200
expect GET /api/v1/submission/daily 200
expect GET /api/v1/crossword/me 200
expect GET /api/v1/admin/dashboard 200
expect GET /api/v1/admin/crossword/health 200
stop

echo "APP=doodle"
start doodle
expect GET /api/v1/user/me 2xx
expect GET /api/v1/feed 200
expect GET /api/v1/crossword/me 404
expect GET /api/v1/admin/crossword/health 404
# Doodle's jobs only: the event and prompt broadcasts are off, duels have nothing due
expect POST /api/v1/cron/tick 204
stop

echo "APP=crossword"
start crossword
expect GET /api/v1/user/me 2xx
expect GET /api/v1/crossword/me 200
expect GET /api/v1/admin/crossword/health 200
expect GET /api/v1/feed 404
expect GET /api/v1/submission/daily 404
stop

echo "APP=wordle (should refuse to start)"
out=$(cd "$WORK" && env -i PATH="$PATH" APP=wordle ENV=development DEV_AUTH_BYPASS=true DEV_SEED_DATA=true PORT="$PORT" ./drawer 2>&1 || true)
if grep -q 'no app named wordle' <<<"$out"; then
  echo "  ok   refused"
else
  echo "  FAIL started, or failed for another reason"; FAILED=1
fi

if [[ "$FAILED" == 1 ]]; then echo "SMOKE FAILED"; exit 1; fi
echo "SMOKE OK"
