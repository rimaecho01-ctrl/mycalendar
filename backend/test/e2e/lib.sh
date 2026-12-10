#!/usr/bin/env bash
# 공통 헬퍼: 요청(curl), JSON 조회(node), 단언, 요약. run-scenarios.sh가 source 한다.
# 전제: BASE_URL, ORIGIN(APP_ORIGIN), TMPD(임시 폴더)가 설정돼 있다.

PASS=0
FAIL=0
CUR=""
declare -A PASS_BY FAIL_BY
SC_ORDER=()
declare -A T UID_ EM CK # 계정별 액세스 토큰, userId, 이메일, 리프레시 쿠키 값
PW='e2epass1234'
RUN_ID="$(date +%s)${RANDOM}"

# 시나리오 시작: sc SC-05 "제목"
sc() {
  CUR="$1"
  SC_ORDER+=("$1")
  PASS_BY[$1]=${PASS_BY[$1]:-0}
  FAIL_BY[$1]=${FAIL_BY[$1]:-0}
  echo
  echo "=== $1 $2"
}

# JSON에서 값 꺼내기: jget a.b.0.c [json(기본 $BODY)]. 문자열은 원문, 그 외는 JSON, 없으면 "undefined"
jget() {
  printf '%s' "${2-$BODY}" | node -e '
    let o; try { o = JSON.parse(require("fs").readFileSync(0, "utf8")); } catch { console.log("undefined"); process.exit(); }
    for (const k of process.argv[1].split(".")) { if (o == null) { o = undefined; break; } o = o[k]; }
    console.log(o === undefined ? "undefined" : typeof o === "string" ? o : JSON.stringify(o));
  ' "$1"
}

# 요청: req METHOD PATH [JSON본문] [액세스토큰] [추가헤더...] -> STATUS, BODY, HEADERS
req() {
  local method=$1 path=$2 body=${3:-} token=${4:-}
  shift $(($# < 4 ? $# : 4))
  local args=(-s -o "$TMPD/body" -D "$TMPD/headers" -w '%{http_code}' -X "$method" "$BASE_URL$path")
  if [ -n "$body" ]; then
    printf '%s' "$body" >"$TMPD/req.json" # 한글 본문이 curl 인자 인코딩에 걸리지 않게 파일로 보낸다
    args+=(-H 'Content-Type: application/json' --data-binary "@$TMPD/req.json")
  fi
  [ -n "$token" ] && args+=(-H "Authorization: Bearer $token")
  local h
  for h in "$@"; do args+=(-H "$h"); done
  STATUS=$(curl "${args[@]}")
  BODY=$(cat "$TMPD/body")
  HEADERS=$(tr -d '\r' <"$TMPD/headers")
  LAST_REQ="$method $path ${body:0:200}"
}

hdr() { printf '%s\n' "$HEADERS" | grep -i "^$1:" | head -1 | sed 's/^[^:]*: *//'; }
# 응답의 refresh_token 쿠키 값(삭제 쿠키면 빈 값)
cookie_val() { printf '%s\n' "$HEADERS" | grep -i '^set-cookie: refresh_token=' | head -1 | sed 's/^[^=]*=//; s/;.*//'; }

_mask() { sed -E 's/eyJ[A-Za-z0-9._-]+/<jwt>/g; s/refresh_token=[^;" ]+/refresh_token=<x>/g; s/"refreshToken":"[^"]+"/"refreshToken":"<x>"/g'; }

_pass() { PASS=$((PASS + 1)); PASS_BY[$CUR]=$((${PASS_BY[$CUR]} + 1)); echo "PASS $CUR $1"; }
_fail() {
  FAIL=$((FAIL + 1)); FAIL_BY[$CUR]=$((${FAIL_BY[$CUR]} + 1)); echo "FAIL $CUR $1 ($2)"
  { echo "     요청: $LAST_REQ"; echo "     응답: $STATUS ${BODY:0:300}"; } | _mask
}

# 단언. 마지막 인자는 이름.
expect_status() { [ "$STATUS" = "$1" ] && _pass "$2" || _fail "$2" "status 기대=$1 실제=$STATUS"; }
expect_eq() { [ "$1" = "$2" ] && _pass "$3" || _fail "$3" "기대=$2 실제=$1"; }
expect_ne() { [ "$1" != "$2" ] && _pass "$3" || _fail "$3" "같으면 안 됨: $1"; }
expect_json() { local v; v=$(jget "$1"); [ "$v" = "$2" ] && _pass "$3" || _fail "$3" "$1 기대=$2 실제=$v"; }
expect_contains() { [[ "$1" == *"$2"* ]] && _pass "$3" || _fail "$3" "'$2' 없음"; }
expect_not_contains() { [[ "$1" != *"$2"* ]] && _pass "$3" || _fail "$3" "'$2' 있음"; }
# 오류 응답: expect_err 상태 코드 이름
expect_err() {
  local c; c=$(jget error.code)
  [ "$STATUS" = "$1" ] && [ "$c" = "$2" ] && _pass "$3" || _fail "$3" "기대=$1 $2 실제=$STATUS $c"
}
# 검증 실패 400 + 첫 details reason 일부 확인: expect_400 reason 이름
expect_400() {
  local r; r=$(jget error.details)
  [ "$STATUS" = "400" ] && [ "$(jget error.code)" = "VALIDATION_FAILED" ] && [[ "$r" == *"$1"* ]] && _pass "$2" || _fail "$2" "기대=400 VALIDATION_FAILED/$1 실제=$STATUS $(jget error.code) $r"
}

# ---- 시나리오 보조 ----
# 가입: signup 이름 -> T/UID_/EM/CK 채움
signup() {
  local n=$1
  EM[$n]="e2e-${RUN_ID}-${n}@example.com"
  req POST /api/v1/auth/signup "{\"email\":\"${EM[$n]}\",\"password\":\"$PW\",\"displayName\":\"User $n\"}"
  T[$n]=$(jget accessToken); UID_[$n]=$(jget user.id); CK[$n]=$(cookie_val)
  [ "$STATUS" = "201" ] || { echo "가입 실패($n): $STATUS" >&2; exit 2; }
}
# 요청 단축: as 이름 METHOD PATH [본문]
as() { local n=$1; shift; req "$1" "$2" "${3:-}" "${T[$n]}"; }
# id 조회 보조: 기본 카테고리 id
default_cat() { as "$1" GET /api/v1/categories; jget items | node -e 'const a=JSON.parse(require("fs").readFileSync(0,"utf8"));console.log(a.find(c=>c.isDefault).id)'; }
mkcat() { as "$1" POST /api/v1/categories "{\"name\":\"$2\"}"; jget id; }
# 일정 생성(실패하면 즉시 종료): mkschedule 이름 JSON본문 -> id
mkschedule() {
  as "$1" POST /api/v1/schedules "$2"
  [ "$STATUS" = "201" ] || { echo "일정 생성 실패: $STATUS $BODY" >&2; exit 2; }
  jget id
}
ids() { jget "$1" | node -e 'console.log(JSON.parse(require("fs").readFileSync(0,"utf8")).map(x=>x.id).join(","))'; }

summary() {
  echo
  echo "=== 요약"
  local s
  for s in "${SC_ORDER[@]}"; do
    [ -n "${SEEN_SUM[$s]:-}" ] && continue
    SEEN_SUM[$s]=1
    printf '%-8s PASS %-4s FAIL %s\n' "$s" "${PASS_BY[$s]}" "${FAIL_BY[$s]}"
  done
  echo "TOTAL PASS=$PASS FAIL=$FAIL"
  [ "$FAIL" -eq 0 ]
}
declare -A SEEN_SUM

# 배열에서 id로 항목을 찾아 필드 반환: jitem items <id> <field>  (없으면 "undefined")
jitem() {
  printf '%s' "$BODY" | node -e '
    const o = JSON.parse(require("fs").readFileSync(0, "utf8"));
    const arr = process.argv[1].split(".").reduce((x, k) => x?.[k], o) ?? [];
    const it = arr.find((x) => String(x.id) === process.argv[2]);
    let v = it; for (const k of process.argv[3].split(".")) v = v?.[k];
    console.log(v === undefined ? "undefined" : typeof v === "string" ? v : JSON.stringify(v));
  ' "$1" "$2" "$3"
}
# 공유 요청 + 승인: mkshare 요청자 소유자 "카테고리id,..." -> SR(요청 id), STATUS/BODY는 승인 응답
mkshare() {
  as "$1" POST $V/share-requests "{\"ownerEmail\":\"${EM[$2]}\",\"reason\":\"e2e\"}"
  SR=$(jget id)
  as "$2" POST $V/share-requests/$SR/approve "{\"sharedCategoryIds\":[$3]}"
}
# 문자열 반복: rep 문자 횟수
rep() { local i out=""; for ((i = 0; i < $2; i++)); do out+="$1"; done; printf '%s' "$out"; }
# 배열 필드를 쉼표로: jjoin items title
jjoin() {
  printf '%s' "$BODY" | node -e '
    const o = JSON.parse(require("fs").readFileSync(0, "utf8"));
    const arr = process.argv[1].split(".").reduce((x, k) => x?.[k], o) ?? [];
    console.log(arr.map((x) => process.argv[2].split(".").reduce((y, k) => y?.[k], x)).join(","));
  ' "$1" "$2"
}
