#!/usr/bin/env bash
# 시나리오 함수 모음(lib.sh 헬퍼 사용). 날짜는 실행 시각과 무관한 고정값만 쓴다.
#  과거 2000-01-xx = OVERDUE/DONE, 미래 2999-01-xx = NOT_STARTED, 2000~2999 걸친 기간 = IN_PROGRESS.
# 건너뜀(UI 전용): 새로고침 화면 전환, 색상·아이콘·팔레트, 반응형(SC-21 11단계), 드래그 UI·리사이즈, 확인창, 주/일 뷰 표시(SC-12).

V=/api/v1
AUTH="$V/auth"
ORIGIN_H() { echo "Origin: $ORIGIN"; }
# 쿠키로 refresh: refresh_with <쿠키값> [Origin]
refresh_with() { req POST $AUTH/refresh "" "" "Cookie: refresh_token=$1" "Origin: ${2:-$ORIGIN}"; }
logout_with() { req POST $AUTH/logout "" "" "Cookie: refresh_token=$1" "Origin: ${2:-$ORIGIN}"; }
login() { req POST $AUTH/login "{\"email\":\"$1\",\"password\":\"${2:-$PW}\"}"; }

sc_bonus() {
  sc BONUS "health·api-docs"
  req GET $V/health
  expect_status 200 "health 200"
  expect_json checks.database.status up "health database up"
  req GET /api-docs/
  expect_status 200 "api-docs 200"
}

sc01() {
  sc SC-01 "회원가입"
  signup a
  # 위 signup이 201을 보장했으므로 응답 필드를 다시 한 번 확인하려고 새 계정을 만든다
  local em="e2e-${RUN_ID}-s1@example.com"
  req POST $AUTH/signup "{\"email\":\"$em\",\"password\":\"$PW\",\"displayName\":\"  홍길동  \"}"
  expect_status 201 "가입 201"
  expect_json user.email "$em" "user.email"
  expect_ne "$(jget accessToken)" undefined "accessToken 존재"
  expect_json tokenType Bearer "tokenType Bearer"
  expect_json user.displayName "홍길동" "표시 이름 앞뒤 공백 제거"
  local tok; tok=$(jget accessToken)
  req GET $V/categories "" "$tok"
  expect_json items.length 1 "기본 카테고리 정확히 1개"
  expect_json items.0.isDefault true "isDefault true"
  expect_json items.0.name 기본 "이름 '기본'"
  # E1 중복(대문자·앞뒤 공백 변형 포함)
  req POST $AUTH/signup "{\"email\":\"$em\",\"password\":\"$PW\",\"displayName\":\"x\"}"
  expect_err 409 EMAIL_ALREADY_EXISTS "중복 이메일 409"
  req POST $AUTH/signup "{\"email\":\"  E2E-${RUN_ID}-S1@Example.COM \",\"password\":\"$PW\",\"displayName\":\"x\"}"
  expect_err 409 EMAIL_ALREADY_EXISTS "대문자·공백 변형 이메일 409"
  # E2 비밀번호 길이
  req POST $AUTH/signup "{\"email\":\"e2e-${RUN_ID}-p7@example.com\",\"password\":\"1234567\",\"displayName\":\"x\"}"
  expect_400 TOO_SHORT "비밀번호 7자 400"
  req POST $AUTH/signup "{\"email\":\"e2e-${RUN_ID}-p65@example.com\",\"password\":\"$(printf 'a%.0s' $(seq 65))\",\"displayName\":\"x\"}"
  expect_400 TOO_LONG "비밀번호 65자 400"
  req POST $AUTH/signup "{\"email\":\"e2e-${RUN_ID}-p8@example.com\",\"password\":\"12345678\",\"displayName\":\"x\"}"
  expect_status 201 "비밀번호 8자 허용(문자 조합 요구 없음)"
  # E3 표시 이름
  req POST $AUTH/signup "{\"email\":\"e2e-${RUN_ID}-n0@example.com\",\"password\":\"$PW\",\"displayName\":\"   \"}"
  expect_400 BLANK "표시 이름 공백만 400"
  req POST $AUTH/signup "{\"email\":\"e2e-${RUN_ID}-n31@example.com\",\"password\":\"$PW\",\"displayName\":\"$(printf 'a%.0s' $(seq 31))\"}"
  expect_400 TOO_LONG "표시 이름 31자 400"
  req POST $AUTH/signup "{\"email\":\"e2e-${RUN_ID}-n30@example.com\",\"password\":\"$PW\",\"displayName\":\"$(printf 'a%.0s' $(seq 30))\"}"
  expect_status 201 "표시 이름 30자 허용"
}

sc02() {
  sc SC-02 "로그인·유지·로그아웃"
  signup b
  login "${EM[b]}"
  expect_status 200 "로그인 200"
  expect_ne "$(jget accessToken)" undefined "accessToken"
  expect_json expiresIn 900 "expiresIn 900"
  local sc_line; sc_line=$(printf '%s\n' "$HEADERS" | grep -i '^set-cookie: refresh_token=')
  expect_contains "$sc_line" "HttpOnly" "쿠키 HttpOnly"
  expect_contains "$sc_line" "Secure" "쿠키 Secure"
  expect_contains "$sc_line" "SameSite=Strict" "쿠키 SameSite=Strict"
  expect_contains "$sc_line" "Path=/api/v1/auth" "쿠키 Path"
  expect_contains "$sc_line" "Max-Age=604800" "쿠키 Max-Age 7일"
  expect_not_contains "$BODY" refreshToken "WEB 응답 본문에 refreshToken 없음"
  local c0; c0=$(cookie_val)
  T[b]=$(jget accessToken)

  # E1 틀린 비밀번호와 없는 이메일은 응답이 같다(어느 쪽이 틀렸는지 알리지 않음)
  login "${EM[b]}" wrongpass99
  local s1=$STATUS b1=$BODY
  expect_err 401 INVALID_CREDENTIALS "틀린 비밀번호 401"
  login "nobody-${RUN_ID}@example.com" wrongpass99
  expect_err 401 INVALID_CREDENTIALS "없는 이메일 401"
  expect_eq "$s1 $b1" "$STATUS $BODY" "틀린 비밀번호·없는 이메일 응답 동일"
  login "${EM[b]}" "$PW" >/dev/null; c0=$(cookie_val)  # 성공 로그인으로 실패 카운트 초기화

  # E4 보호 경로 무토큰
  req GET $V/categories
  expect_err 401 UNAUTHENTICATED "무토큰 401"
  expect_contains "$(hdr www-authenticate)" Bearer "WWW-Authenticate Bearer"
  req GET $V/categories "" "garbage.token.value"
  expect_err 401 UNAUTHENTICATED "불량 토큰 401"

  # A1 새로고침 복원 + 회전
  refresh_with "$c0"
  expect_status 200 "refresh 200"
  expect_ne "$(jget accessToken)" undefined "refresh accessToken"
  local c1; c1=$(cookie_val)
  expect_ne "$c1" "" "새 쿠키 발급"
  expect_ne "$c1" "$c0" "쿠키 회전(값이 바뀜)"
  expect_contains "$(printf '%s\n' "$HEADERS" | grep -i '^set-cookie: refresh_token=')" "Max-Age=604800" "회전 쿠키 Max-Age"
  req GET $V/categories "" "$(jget accessToken)"
  expect_status 200 "refresh로 받은 토큰으로 보호 경로 200"

  # 잘못된 Origin
  refresh_with "$c1" "http://evil.example.com"
  expect_err 403 ORIGIN_NOT_ALLOWED "잘못된 Origin refresh 403"
  logout_with "$c1" "http://evil.example.com"
  expect_err 403 ORIGIN_NOT_ALLOWED "잘못된 Origin logout 403"
  req POST $AUTH/refresh "" "" "Origin: $ORIGIN"
  expect_err 401 REFRESH_TOKEN_INVALID "쿠키 없는 refresh 401"

  # E3 재사용 감지: c0은 이미 회전됨. 회전 직후(유예 10초 안)는 401만, 새 토큰은 계속 유효.
  refresh_with "$c0"
  expect_err 401 REFRESH_TOKEN_INVALID "회전 직후 옛 토큰 재사용 401"
  refresh_with "$c1"
  expect_status 200 "유예 안 재사용 뒤에도 새 토큰 계속 사용 가능"
  local c2; c2=$(cookie_val)
  # 재사용 유예(REUSE_GRACE_MS=10초, AQ-01)가 지난 뒤의 옛 토큰 재사용은 탈취로 보고 계열 전체를 폐기한다.
  # 유예 경계를 넘기려면 실제로 시간이 흘러야 해서 11초 기다린다.
  sleep 11
  refresh_with "$c0"
  expect_err 401 REFRESH_TOKEN_INVALID "유예 후 옛 토큰 재사용 401"
  refresh_with "$c2"
  expect_err 401 REFRESH_TOKEN_INVALID "계열 전체 폐기: 새 토큰도 401"

  # A3 로그아웃 뒤 refresh 401
  login "${EM[b]}"; local c3; c3=$(cookie_val)
  logout_with "$c3"
  expect_status 204 "로그아웃 204"
  expect_contains "$(printf '%s\n' "$HEADERS" | grep -i '^set-cookie: refresh_token=')" "refresh_token=;" "로그아웃이 쿠키를 지움"
  refresh_with "$c3"
  expect_err 401 REFRESH_TOKEN_INVALID "로그아웃 뒤 refresh 401"
  logout_with ""
  expect_status 204 "쿠키 없는 로그아웃도 204"

  # E2 5회 연속 실패 -> 올바른 비밀번호도 429
  signup lock
  local i
  for i in 1 2 3 4 5; do login "${EM[lock]}" wrongpass99; done
  login "${EM[lock]}" "$PW"
  expect_err 429 LOGIN_LOCKED "5회 실패 뒤 올바른 비밀번호도 429"
  expect_ne "$(hdr retry-after)" "" "Retry-After 헤더"
  expect_ne "$(jget error.details.0.lockedUntil)" undefined "details[0].lockedUntil"
}

sc03() {
  sc SC-03 "카테고리 추가·이름 변경"
  signup c3; signup c3b
  as c3 POST $V/categories '{"name":"업무"}'
  expect_status 201 "추가 201"
  expect_json name 업무 "이름"
  expect_json isDefault false "isDefault false"
  local cid; cid=$(jget id)
  as c3 POST $V/categories '{"name":" 업무 "}'
  expect_err 409 CATEGORY_NAME_DUPLICATE "앞뒤 공백 중복 409"
  as c3 POST $V/categories '{"name":"기본"}'
  expect_err 409 CATEGORY_NAME_DUPLICATE "'기본' 중복 409"
  as c3 POST $V/categories '{"name":"Work"}'; expect_status 201 "Work 추가"
  as c3 POST $V/categories '{"name":"wORK"}'
  expect_err 409 CATEGORY_NAME_DUPLICATE "대소문자 무시 중복 409"
  as c3 POST $V/categories "{\"name\":\"$(printf '가%.0s' $(seq 21))\"}"
  expect_400 TOO_LONG "21자 400"
  as c3 POST $V/categories '{"name":"   "}'
  expect_400 BLANK "공백만 400"
  as c3 POST $V/categories "{\"name\":\"$(printf '😀%.0s' $(seq 20))\"}"
  expect_status 201 "이모지 포함 20자 허용"
  as c3 POST $V/categories '{"name":"업체"}'
  expect_status 201 "첫 글자 같은 이름 허용(A1)"
  as c3b POST $V/categories '{"name":"업무"}'
  expect_status 201 "다른 사용자의 같은 이름 허용(A2)"
  as c3 PATCH $V/categories/$cid '{"name":"회사"}'
  expect_status 200 "이름 변경 200"
  expect_json name 회사 "변경된 이름"
  as c3 PATCH $V/categories/$cid '{"name":"업체"}'
  expect_err 409 CATEGORY_NAME_DUPLICATE "다른 카테고리와 같은 이름으로 변경 409"
  as c3 PATCH $V/categories/$cid '{"name":""}'
  expect_status 400 "빈 이름으로 변경 400"
  local def; def=$(default_cat c3)
  as c3 PATCH $V/categories/$def '{"name":"다른이름"}'
  expect_err 409 DEFAULT_CATEGORY_IMMUTABLE "'기본' 이름 변경 409"
  as c3 PATCH $V/categories/$cid '{"name":"회사"}'
  expect_status 200 "같은 이름으로 다시 변경 200(자기 자신과는 중복 아님)"
}

sc04() {
  sc SC-04 "카테고리 삭제"
  signup d4b; signup d4a; signup d4c
  local cb cp def; cb=$(mkcat d4b 업무); cp=$(mkcat d4b 개인); def=$(default_cat d4b)
  local i; for i in 1 2 3; do mkschedule d4b "{\"title\":\"w$i\",\"startDate\":\"2999-01-0$i\",\"endDate\":\"2999-01-0$i\",\"categoryId\":$cb}" >/dev/null; done
  mkschedule d4b "{\"title\":\"p1\",\"startDate\":\"2999-01-05\",\"endDate\":\"2999-01-05\",\"categoryId\":$cp}" >/dev/null
  mkshare d4a d4b "$cb"; local s1=$SR
  mkshare d4c d4b "$cb,$cp"; local s2=$SR
  as d4a GET $V/schedules; expect_json page.totalCount 3 "삭제 전 A는 B의 일정 3건"
  as d4b GET $V/categories/$cb/deletion-impact
  expect_status 200 "deletion-impact 200"
  expect_json movedScheduleCount 3 "이동될 일정 3건"
  expect_json autoStoppedShareRequests.length 1 "자동 중지 1건"
  expect_json autoStoppedShareRequests.0.shareRequestId "$s1" "자동 중지 대상 S1"
  expect_json narrowedShareRequests.length 1 "범위 축소 1건"
  expect_json narrowedShareRequests.0.shareRequestId "$s2" "범위 축소 대상 S2"
  expect_json newlyExposedShareRequests.length 0 "새로 노출 0건"
  as d4b DELETE $V/categories/$cb
  expect_status 204 "삭제 204"
  as d4b GET "$V/schedules?categoryIds=$def"
  expect_json page.totalCount 3 "일정 3건이 '기본'으로 이동"
  as d4b GET $V/categories
  expect_not_contains "$BODY" "\"id\":$cb," "삭제된 카테고리가 목록에 없음"
  as d4a GET "$V/share-requests?role=requester"
  expect_json items.0.status STOPPED "S1 자동 중지(STOPPED)"
  expect_ne "$(jget items.0.endedAt)" null "S1 endedAt 기록"
  as d4a GET $V/schedules; expect_json page.totalCount 0 "A는 B 일정 0건"
  as d4b GET "$V/share-requests?role=owner"
  expect_eq "$(jitem items $s2 status)" APPROVED "S2 승인 유지"
  expect_eq "$(jitem items $s2 sharedCategoryIds)" "[$cp]" "S2 공유 카테고리 {개인}"
  as d4c GET $V/schedules
  expect_json page.totalCount 1 "C는 '개인' 일정만 1건"
  expect_json items.0.title p1 "C가 보는 일정은 p1"
  # E1 / 권한
  as d4b DELETE $V/categories/$def; expect_err 409 DEFAULT_CATEGORY_IMMUTABLE "'기본' 삭제 409"
  as d4b GET $V/categories/$def/deletion-impact; expect_err 409 DEFAULT_CATEGORY_IMMUTABLE "'기본' deletion-impact 409"
  as d4a DELETE $V/categories/$cp; expect_err 404 CATEGORY_NOT_FOUND "남의 카테고리 삭제 404"
  as d4a GET $V/categories/$cp/deletion-impact; expect_err 404 CATEGORY_NOT_FOUND "남의 카테고리 deletion-impact 404"
  # A2 비어 있고 공유 없는 카테고리
  local ce; ce=$(mkcat d4b 빈것)
  as d4b GET $V/categories/$ce/deletion-impact
  expect_json movedScheduleCount 0 "빈 카테고리 이동 0건"
  as d4b DELETE $V/categories/$ce; expect_status 204 "빈 카테고리 삭제 204"
  as d4b DELETE $V/categories/$ce; expect_err 404 CATEGORY_NOT_FOUND "삭제된 카테고리 재삭제 404"
  # A3 '기본'만 공유 중이면 옮겨진 일정이 구독자에게 새로 보인다
  signup d4e; local c2; c2=$(mkcat d4b 보조)
  mkschedule d4b "{\"title\":\"moved\",\"startDate\":\"2999-02-01\",\"endDate\":\"2999-02-01\",\"categoryId\":$c2}" >/dev/null
  mkshare d4e d4b "$def"; local s3=$SR
  as d4e GET $V/schedules; local before; before=$(jget page.totalCount)
  as d4b GET $V/categories/$c2/deletion-impact
  expect_json newlyExposedShareRequests.length 1 "A3: 새로 노출될 공유 1건"
  expect_json newlyExposedShareRequests.0.shareRequestId "$s3" "A3: 대상 공유"
  as d4b DELETE $V/categories/$c2
  as d4e GET $V/schedules
  expect_eq "$(jget page.totalCount)" "$((before + 1))" "A3: 구독자에게 옮겨진 일정이 새로 보임"
}
