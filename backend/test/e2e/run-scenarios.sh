#!/usr/bin/env bash
# curl 시나리오 E2E (docs/3-user-scenario.md SC-01~21). 사용: npm run test:e2e
#   BASE_URL=http://host:port 이면 그 서버를 그대로 쓴다(띄우지도 끄지도 않음).
#   없으면 테스트 DB(TEST_DATABASE_URL)로 서버를 PORT=3100에 직접 띄우고 종료 시 그 PID만 끈다.
set -u
cd "$(dirname "$0")/../.." || exit 2
START=$(date +%s)
TMPD=$(mktemp -d)
SERVER_PID=""
cleanup() {
  [ -n "$SERVER_PID" ] && kill "$SERVER_PID" 2>/dev/null
  rm -rf "$TMPD"
}
trap cleanup EXIT

ORIGIN=$(node --env-file=.env -p process.env.APP_ORIGIN)
if [ -z "${BASE_URL:-}" ]; then
  TEST_DB=$(node --env-file=.env -p process.env.TEST_DATABASE_URL)
  npm run migrate:test --silent >"$TMPD/migrate.log" 2>&1 || { cat "$TMPD/migrate.log"; exit 2; }
  DATABASE_URL="$TEST_DB" PORT=3100 LOG_LEVEL=silent node --env-file=.env src/server.ts >"$TMPD/server.log" 2>&1 &
  SERVER_PID=$!
  BASE_URL="http://127.0.0.1:3100"
  for _ in $(seq 1 30); do
    [ "$(curl -s -o /dev/null -w '%{http_code}' "$BASE_URL/api/v1/health")" = "200" ] && break
    sleep 0.5
  done
  [ "$(curl -s -o /dev/null -w '%{http_code}' "$BASE_URL/api/v1/health")" = "200" ] || { echo "서버 기동 실패"; cat "$TMPD/server.log"; exit 2; }
fi
echo "BASE_URL=$BASE_URL"

source test/e2e/lib.sh
source test/e2e/scenarios.sh
source test/e2e/scenarios-schedules.sh
source test/e2e/scenarios-share.sh

# SCENARIOS="sc01 sc02"처럼 일부만 실행할 수 있다
for f in ${SCENARIOS:-sc_bonus sc01 sc02 sc03 sc04 sc05_07 sc08_09 sc10_11 sc13 sc14_19 sc_access sc20 sc21}; do "$f"; done

summary
RC=$?
echo "소요 $(($(date +%s) - START))초"
exit $RC
