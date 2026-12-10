#!/usr/bin/env bash
# 공유 시나리오 SC-14~19, 권한 교차(T-03), E2E SC-20·21.

SRQ=$V/share-requests
# 상태 변경 호출: act 이름 요청id 동작
# approve는 본문 검증이 먼저라 소유자의 카테고리(ACTCAT)를 함께 보낸다
act() { if [ "$3" = approve ]; then as "$1" POST "$SRQ/$2/$3" "{\"sharedCategoryIds\":[$ACTCAT]}"; else as "$1" POST "$SRQ/$2/$3"; fi; }
# 이름의 요청 목록에서 id의 상태: sr_status 이름 role id
sr_status() { as "$1" GET "$SRQ?role=$2"; jitem items "$3" status; }

sc14_19() {
  sc SC-14 "공유 요청"
  signup sa; signup sb; signup scx; signup sd
  local cw cp; cw=$(mkcat sb 업무); cp=$(mkcat sb 개인)
  local w1 p1
  w1=$(mkschedule sb "{\"title\":\"w1\",\"startDate\":\"2999-03-01\",\"endDate\":\"2999-03-01\",\"categoryId\":$cw}")
  p1=$(mkschedule sb "{\"title\":\"p1\",\"startDate\":\"2999-03-02\",\"endDate\":\"2999-03-02\",\"categoryId\":$cp}")
  ACTCAT=$cw
  # D의 요청이 B의 받은 목록에서 가장 오래된 '요청됨'으로 남는다(SC-16 정렬 확인용)
  as sd POST $SRQ "{\"ownerEmail\":\"${EM[sb]}\",\"reason\":\"D의 요청\"}"
  local sr_d; sr_d=$(jget id)
  expect_status 201 "D의 요청 201"
  # E1~E4
  as sa POST $SRQ "{\"ownerEmail\":\"nobody-${RUN_ID}@example.com\",\"reason\":\"hi\"}"
  expect_err 404 USER_NOT_FOUND "미가입 이메일 404(E1)"
  as sa POST $SRQ "{\"ownerEmail\":\"${EM[sa]}\",\"reason\":\"hi\"}"
  expect_err 400 SHARE_REQUEST_SELF "자기 자신 400(E2)"
  as sa POST $SRQ "{\"ownerEmail\":\" ${EM[sa]^^} \",\"reason\":\"hi\"}"
  expect_err 400 SHARE_REQUEST_SELF "대소문자·공백 섞은 자기 이메일도 400"
  as sa POST $SRQ "{\"ownerEmail\":\"${EM[sb]}\",\"reason\":\"   \"}"
  expect_400 BLANK "사유 공백만 400(E4)"
  as sa POST $SRQ "{\"ownerEmail\":\"${EM[sb]}\",\"reason\":\"$(rep 가 201)\"}"
  expect_400 TOO_LONG "사유 201자 400"
  as sa POST $SRQ "{\"ownerEmail\":\"${EM[sb]}\"}"
  expect_400 REQUIRED "사유 없음 400"
  as sa POST $SRQ "{\"ownerEmail\":\"not-an-email\",\"reason\":\"hi\"}"
  expect_status 400 "이메일 형식 오류 400"
  as sa POST $SRQ "{\"ownerEmail\":\"  ${EM[sb]^^}  \",\"reason\":\"$(rep 가 200)\"}"
  expect_status 201 "대소문자·공백 섞인 이메일·사유 200자 허용"
  expect_json status REQUESTED "상태 REQUESTED"
  expect_json requester.email "${EM[sa]}" "요청자 A"
  expect_json owner.email "${EM[sb]}" "소유자 B(정규화된 이메일)"
  expect_json sharedCategoryIds null "승인 전 sharedCategoryIds null"
  expect_json decidedAt null "decidedAt null"
  expect_json endedAt null "endedAt null"
  expect_contains "$(hdr location)" "$SRQ/$(jget id)" "Location 헤더"
  local sr1; sr1=$(jget id)
  as sa POST $SRQ "{\"ownerEmail\":\"${EM[sb]}\",\"reason\":\"again\"}"
  expect_err 409 SHARE_REQUEST_DUPLICATE "요청됨 중복 409(E3)"
  # A2: B->A는 별개
  as sb POST $SRQ "{\"ownerEmail\":\"${EM[sa]}\",\"reason\":\"반대 방향\"}"
  expect_status 201 "B->A 요청은 별개로 허용(A2)"
  local sr_ba; sr_ba=$(jget id)
  as sa GET "$SRQ?role=requester"; expect_eq "$(jitem items $sr1 status)" REQUESTED "A의 보낸 목록에 보임"
  as sb GET "$SRQ?role=owner"; expect_eq "$(jitem items $sr1 status)" REQUESTED "B의 받은 목록에 보임"
  expect_eq "$(jitem items $sr1 reason)" "$(rep 가 200)" "받은 목록에서 사유 확인"

  sc SC-15 "공유 요청 취소"
  as sb POST $SRQ/$sr1/cancel
  expect_err 404 SHARE_REQUEST_NOT_FOUND "소유자는 취소 불가 404"
  act sa $sr1 cancel
  expect_status 200 "취소 200"
  expect_json status CANCELLED "상태 CANCELLED"
  expect_ne "$(jget decidedAt)" null "처리 시각 기록"
  expect_eq "$(sr_status sb owner $sr1)" CANCELLED "B의 받은 목록에도 CANCELLED"
  act sb $sr1 approve; expect_err 409 SHARE_REQUEST_ALREADY_PROCESSED "취소 뒤 승인 409"
  as sb POST $SRQ/$sr1/approve "{\"sharedCategoryIds\":[$cw]}"; expect_err 409 SHARE_REQUEST_ALREADY_PROCESSED "취소 뒤 카테고리 지정 승인도 409"
  act sb $sr1 reject; expect_err 409 SHARE_REQUEST_ALREADY_PROCESSED "취소 뒤 거절 409"
  act sa $sr1 cancel; expect_err 409 SHARE_REQUEST_ALREADY_PROCESSED "취소 뒤 재취소 409"

  sc SC-16 "받은 요청 승인·거절·목록"
  as sa POST $SRQ "{\"ownerEmail\":\"${EM[sb]}\",\"reason\":\"취소 뒤 재요청\"}"
  expect_status 201 "취소 뒤 재요청 허용(SC-14 A1)"
  local sr2; sr2=$(jget id)
  as sb GET "$SRQ?role=owner"
  expect_eq "$(jget items.0.status)" REQUESTED "받은 목록 '요청됨' 우선"
  as sb GET "$SRQ?role=owner&status=REQUESTED"
  expect_eq "$(jjoin items id | tr ',' '\n' | sort | tr '\n' ',')" "$(printf '%s\n' $sr_d $sr2 | sort | tr '\n' ',')" "status=REQUESTED 필터"
  as sb GET "$SRQ?role=owner&status=CANCELLED&status=REQUESTED"; expect_json items.length 3 "status 다중 필터"
  act sb $sr2 reject
  expect_status 200 "거절 200(A1)"
  expect_json status REJECTED "상태 REJECTED"
  expect_eq "$(sr_status sa requester $sr2)" REJECTED "A의 보낸 목록에 REJECTED"
  act sb $sr2 approve; expect_err 409 SHARE_REQUEST_ALREADY_PROCESSED "거절 뒤 승인 409"
  act sa $sr2 cancel; expect_err 409 SHARE_REQUEST_ALREADY_PROCESSED "거절 뒤 취소 409"
  as sa POST $SRQ "{\"ownerEmail\":\"${EM[sb]}\",\"reason\":\"거절 뒤 재요청\"}"
  expect_status 201 "거절 뒤 재요청 허용"
  local sr3; sr3=$(jget id)
  as sb POST $SRQ/$sr3/approve "{\"sharedCategoryIds\":[]}"
  expect_400 SHARED_CATEGORY_REQUIRED "카테고리 0개 승인 400(E1)"
  as sb POST $SRQ/$sr3/approve '{}'
  expect_status 400 "sharedCategoryIds 없음 400"
  local acat; acat=$(default_cat sa)
  as sb POST $SRQ/$sr3/approve "{\"sharedCategoryIds\":[$acat]}"
  expect_err 404 CATEGORY_NOT_FOUND "남의 카테고리 지정 승인 404(E2)"
  as sa POST $SRQ/$sr3/approve "{\"sharedCategoryIds\":[$acat]}"
  expect_err 404 SHARE_REQUEST_NOT_FOUND "요청자가 승인 시도 404"
  as scx POST $SRQ/$sr3/approve "{\"sharedCategoryIds\":[$cw]}"
  expect_err 404 SHARE_REQUEST_NOT_FOUND "제3자가 승인 시도 404"
  expect_eq "$(sr_status sb owner $sr3)" REQUESTED "실패한 승인은 상태를 바꾸지 않음"
  as sb POST $SRQ/$sr3/approve "{\"sharedCategoryIds\":[$cw]}"
  expect_status 200 "승인 200"
  expect_json status APPROVED "상태 APPROVED"
  expect_json sharedCategoryIds "[$cw]" "소유자에게는 sharedCategoryIds 보임"
  expect_ne "$(jget decidedAt)" null "decidedAt 기록"
  as sa GET "$SRQ?role=requester"
  expect_eq "$(jitem items $sr3 sharedCategoryIds)" null "요청자에게는 sharedCategoryIds null"
  as sa GET "$SRQ"; expect_400 REQUIRED "role 없음 400"
  as sa GET "$SRQ?role=foo"; expect_status 400 "role 불가 값 400"
  as sa GET "$SRQ?role=owner&status=NOPE"; expect_status 400 "status 불가 값 400"
  as scx GET "$SRQ?role=owner"; expect_json items.length 0 "제3자 받은 목록 비어 있음"
  act sa $sr3 approve; expect_err 404 SHARE_REQUEST_NOT_FOUND "요청자 동작 approve 404"
  act sb 999999999 approve; expect_err 404 SHARE_REQUEST_NOT_FOUND "없는 요청 404"

  sc SC-17 "공유된 일정 조회"
  local a1; a1=$(mkschedule sa '{"title":"a1","startDate":"2999-03-03","endDate":"2999-03-03"}')
  as sa GET $V/schedules
  expect_json page.totalCount 2 "내 일정 1 + 공유 w1"
  expect_eq "$(jjoin items title)" "w1,a1" "개인 p1은 안 보임"
  expect_eq "$(jitem items $w1 isReadOnly)" true "공유 일정 isReadOnly true"
  expect_eq "$(jitem items $w1 categoryId)" null "공유 일정 categoryId null"
  expect_eq "$(jitem items $w1 categoryName)" null "공유 일정 categoryName null"
  expect_eq "$(jitem items $w1 owner.displayName)" "User sb" "소유자 표시 이름"
  expect_eq "$(jitem items $a1 isReadOnly)" false "내 일정은 isReadOnly false"
  as sa GET "$V/schedules?ownerIds=${UID_[sb]}"; expect_eq "$(jjoin items title)" "w1" "소유자 필터 B"
  as sa GET "$V/schedules?ownerIds=${UID_[sa]}"; expect_eq "$(jjoin items title)" "a1" "소유자 필터 나"
  as sa GET "$V/schedules?categoryIds=$acat"; expect_eq "$(jjoin items title)" "w1,a1" "카테고리 필터는 내 일정에만 적용(BR-32)"
  as sa GET "$V/occurrences?rangeStart=2999-03-01&rangeEnd=2999-03-31"
  expect_eq "$(jjoin items schedule.title)" "w1,a1" "캘린더에도 업무·내 일정만"
  as sa GET $V/schedules/$w1
  expect_status 200 "공유 일정 단건 조회 200"
  expect_json isReadOnly true "단건도 읽기 전용"
  as sa GET $V/schedules/$p1; expect_err 404 SCHEDULE_NOT_FOUND "공유 안 된 카테고리 일정 직접 조회 404(E2)"
  as sa PATCH $V/schedules/$w1 '{"title":"해킹"}'; expect_err 404 SCHEDULE_NOT_FOUND "공유 일정 수정 404(E1)"
  as sa PATCH $V/schedules/$w1 '{"completed":true}'; expect_err 404 SCHEDULE_NOT_FOUND "공유 일정 완료 표시 404"
  as sa DELETE $V/schedules/$w1; expect_err 404 SCHEDULE_NOT_FOUND "공유 일정 삭제 404"
  as sb GET $V/schedules/$w1; expect_json title w1 "시도 뒤에도 원본 유지"
  # A1: B가 추가·이동
  local w2; w2=$(mkschedule sb "{\"title\":\"w2\",\"startDate\":\"2999-03-05\",\"endDate\":\"2999-03-05\",\"categoryId\":$cw}")
  as sa GET "$V/schedules?ownerIds=${UID_[sb]}"; expect_eq "$(jjoin items title)" "w1,w2" "B가 업무에 추가한 일정이 보임(A1)"
  as sb PATCH $V/schedules/$w2 "{\"categoryId\":$cp}"
  as sa GET "$V/schedules?ownerIds=${UID_[sb]}"; expect_eq "$(jjoin items title)" "w1" "업무 밖으로 옮기면 안 보임(A2)"
  as sb PATCH $V/schedules/$w2 "{\"title\":\"p2\"}"
  as sb DELETE $V/schedules/$w1
  as sa GET "$V/schedules?ownerIds=${UID_[sb]}"; expect_json items.length 0 "B가 삭제한 일정은 사라짐"
  w1=$(mkschedule sb "{\"title\":\"w1\",\"startDate\":\"2999-03-01\",\"endDate\":\"2999-03-01\",\"categoryId\":$cw}")
  as sa GET "$V/schedules?ownerIds=${UID_[sb]}"; expect_eq "$(jjoin items title)" "w1" "새 업무 일정 w1 다시 등록"

  sc SC-18 "공유 카테고리 변경"
  as sb PUT $SRQ/$sr3/shared-categories '{"sharedCategoryIds":[]}'
  expect_400 SHARED_CATEGORY_REQUIRED "0개로 저장 400(E1)"
  as sb PUT $SRQ/$sr3/shared-categories "{\"sharedCategoryIds\":[$acat]}"
  expect_err 404 CATEGORY_NOT_FOUND "남의 카테고리로 변경 404"
  as sa PUT $SRQ/$sr3/shared-categories "{\"sharedCategoryIds\":[$cw]}"
  expect_err 404 SHARE_REQUEST_NOT_FOUND "요청자가 변경 시도 404"
  as sa GET "$V/schedules?ownerIds=${UID_[sb]}"; expect_json page.totalCount 1 "실패한 변경 뒤 범위 그대로(업무만)"
  as sb PUT $SRQ/$sr3/shared-categories "{\"sharedCategoryIds\":[$cw,$cp]}"
  expect_status 200 "{업무, 개인}으로 변경 200"
  expect_json status APPROVED "상태는 APPROVED 그대로"
  expect_json sharedCategoryIds.length 2 "공유 카테고리 2개"
  as sa GET "$V/schedules?ownerIds=${UID_[sb]}"; expect_eq "$(jjoin items title)" "w1,p1,p2" "'개인' 일정도 보임"
  as sb PUT $SRQ/$sr3/shared-categories "{\"sharedCategoryIds\":[$cw]}"
  as sa GET "$V/schedules?ownerIds=${UID_[sb]}"; expect_json page.totalCount 1 "업무로 좁히면 다시 1건"
  as sb PUT $SRQ/$sr1/shared-categories "{\"sharedCategoryIds\":[$cw]}"
  expect_err 409 SHARE_REQUEST_ALREADY_PROCESSED "승인 아닌 요청의 범위 변경 409"

  sc SC-19 "공유 중지·구독 해지"
  act sa $sr3 stop; expect_err 404 SHARE_REQUEST_NOT_FOUND "요청자가 중지 시도 404"
  act sb $sr3 unsubscribe; expect_err 404 SHARE_REQUEST_NOT_FOUND "소유자가 구독 해지 시도 404"
  act scx $sr3 stop; expect_err 404 SHARE_REQUEST_NOT_FOUND "제3자 중지 시도 404"
  act sb $sr2 stop; expect_err 409 SHARE_REQUEST_ALREADY_PROCESSED "승인 아닌 요청 중지 409"
  act sa $sr1 unsubscribe; expect_err 409 SHARE_REQUEST_ALREADY_PROCESSED "승인 아닌 요청 구독 해지 409"
  act sb $sr3 stop
  expect_status 200 "공유 중지 200"
  expect_json status STOPPED "상태 STOPPED"
  expect_ne "$(jget endedAt)" null "endedAt 기록"
  as sa GET $V/schedules; expect_eq "$(jjoin items title)" "a1" "중지 뒤 A는 B 일정 0건(내 일정만)"
  as sa GET $V/schedules/$w1; expect_err 404 SCHEDULE_NOT_FOUND "중지 뒤 직접 조회 404(액세스 토큰 그대로)"
  act sb $sr3 stop; expect_err 409 SHARE_REQUEST_ALREADY_PROCESSED "중지 뒤 재중지 409"
  act sb $sr3 approve; expect_err 409 SHARE_REQUEST_ALREADY_PROCESSED "끝난 공유 재승인 409(E1)"
  as sb PUT $SRQ/$sr3/shared-categories "{\"sharedCategoryIds\":[$cw]}"; expect_err 409 SHARE_REQUEST_ALREADY_PROCESSED "끝난 공유 범위 변경 409"
  act sa $sr3 unsubscribe; expect_err 409 SHARE_REQUEST_ALREADY_PROCESSED "중지 뒤 구독 해지 409"
  # A1 재요청 -> 승인 -> 구독 해지
  mkshare sa sb "$cw"; local sr4=$SR
  expect_status 200 "중지 뒤 새 요청·승인 허용(A3)"
  as sa GET "$V/schedules?ownerIds=${UID_[sb]}"; expect_json page.totalCount 1 "다시 공유되어 1건"
  act sa $sr4 unsubscribe
  expect_status 200 "구독 해지 200(A1)"
  expect_json status UNSUBSCRIBED "상태 UNSUBSCRIBED"
  expect_ne "$(jget endedAt)" null "구독 해지 endedAt 기록"
  expect_eq "$(sr_status sb owner $sr4)" UNSUBSCRIBED "B의 목록에도 UNSUBSCRIBED"
  as sa GET "$V/schedules?ownerIds=${UID_[sb]}"; expect_json items.length 0 "구독 해지 뒤 0건"
  act sa $sr4 unsubscribe; expect_err 409 SHARE_REQUEST_ALREADY_PROCESSED "재해지 409"
  act sb $sr4 stop; expect_err 409 SHARE_REQUEST_ALREADY_PROCESSED "해지된 공유 중지 409"
  # D의 요청은 끝까지 처리하지 않음 -> 만료 없이 REQUESTED(SC-16 A2)
  expect_eq "$(sr_status sb owner $sr_d)" REQUESTED "처리하지 않은 요청은 REQUESTED로 남음"
}

sc_access() {
  sc ACCESS "권한 교차: 남의 리소스는 404(T-03)"
  signup xo; signup xy; signup xz
  local k k2 s s2
  k=$(mkcat xo 공유됨); ACTCAT=$k; k2=$(mkcat xo 비공개)
  s=$(mkschedule xo "{\"title\":\"s\",\"startDate\":\"2999-04-01\",\"endDate\":\"2999-04-01\",\"categoryId\":$k}")
  s2=$(mkschedule xo "{\"title\":\"s2\",\"startDate\":\"2999-04-02\",\"endDate\":\"2999-04-02\",\"categoryId\":$k2}")
  mkshare xy xo "$k"; local sr=$SR
  local who
  for who in xz xy; do
    as $who PATCH $V/schedules/$s '{"title":"x"}'; expect_err 404 SCHEDULE_NOT_FOUND "$who 남의 일정 PATCH 404"
    as $who DELETE $V/schedules/$s; expect_err 404 SCHEDULE_NOT_FOUND "$who 남의 일정 DELETE 404"
    as $who POST $V/schedules/$s/move '{"occurrenceStartDate":"2999-04-01","targetStartDate":"2999-04-03"}'; expect_err 404 SCHEDULE_NOT_FOUND "$who 남의 일정 move 404"
    as $who PATCH $V/categories/$k '{"name":"x"}'; expect_err 404 CATEGORY_NOT_FOUND "$who 남의 카테고리 PATCH 404"
    as $who DELETE $V/categories/$k; expect_err 404 CATEGORY_NOT_FOUND "$who 남의 카테고리 DELETE 404"
    as $who GET $V/categories/$k/deletion-impact; expect_err 404 CATEGORY_NOT_FOUND "$who 남의 카테고리 deletion-impact 404"
    as $who POST $V/schedules "{\"title\":\"x\",\"startDate\":\"2999-04-01\",\"endDate\":\"2999-04-01\",\"categoryId\":$k}"; expect_err 404 CATEGORY_NOT_FOUND "$who 남의 카테고리에 일정 등록 404"
    act $who $sr approve; expect_err 404 SHARE_REQUEST_NOT_FOUND "$who approve 404"
    act $who $sr reject; expect_err 404 SHARE_REQUEST_NOT_FOUND "$who reject 404"
    act $who $sr stop; expect_err 404 SHARE_REQUEST_NOT_FOUND "$who stop 404"
    as $who PUT $SRQ/$sr/shared-categories "{\"sharedCategoryIds\":[$k]}"; expect_err 404 SHARE_REQUEST_NOT_FOUND "$who shared-categories 404"
  done
  as xz GET $V/schedules/$s; expect_err 404 SCHEDULE_NOT_FOUND "제3자 단건 조회 404"
  as xz GET "$V/schedules"; expect_json page.totalCount 0 "제3자 목록 0건"
  as xz GET "$V/schedules?ownerIds=${UID_[xo]}"; expect_json page.totalCount 0 "제3자가 소유자 필터로 시도해도 0건"
  as xz GET "$V/occurrences?rangeStart=2999-04-01&rangeEnd=2999-04-30&ownerIds=${UID_[xo]}"; expect_json items.length 0 "제3자 캘린더 0건"
  act xz $sr cancel; expect_err 404 SHARE_REQUEST_NOT_FOUND "제3자 cancel 404"
  act xz $sr unsubscribe; expect_err 404 SHARE_REQUEST_NOT_FOUND "제3자 unsubscribe 404"
  act xo $sr cancel; expect_err 404 SHARE_REQUEST_NOT_FOUND "소유자가 cancel 404"
  act xo $sr unsubscribe; expect_err 404 SHARE_REQUEST_NOT_FOUND "소유자가 unsubscribe 404"
  as xy GET $V/schedules/$s2; expect_err 404 SCHEDULE_NOT_FOUND "구독자가 공유 안 된 카테고리 일정 조회 404"
  as xy GET $V/schedules/$s; expect_status 200 "구독자가 공유된 일정 조회 200"
  as xo GET $V/schedules/$s; expect_json title s "소유자 데이터는 변하지 않음"
  # 무토큰 401: 보호 경로 전반
  local p
  for p in "GET $V/categories" "POST $V/categories" "GET $V/schedules" "POST $V/schedules" "GET $V/schedules/$s" "PATCH $V/schedules/$s" "DELETE $V/schedules/$s" \
    "POST $V/schedules/$s/move" "GET $V/occurrences" "GET $SRQ" "POST $SRQ" "POST $SRQ/$sr/approve" "PUT $SRQ/$sr/shared-categories" "GET $V/categories/$k/deletion-impact"; do
    req ${p%% *} "${p#* }"
    expect_err 401 UNAUTHENTICATED "무토큰 401: $p"
  done
  req GET $V/nope; expect_err 404 RESOURCE_NOT_FOUND "모르는 경로 404 RESOURCE_NOT_FOUND"
}

sc20() {
  sc SC-20 "[E2E] 개인 일정 관리 전 과정"
  local em="e2e-${RUN_ID}-e20@example.com"
  req POST $AUTH/signup "{\"email\":\"$em\",\"password\":\"$PW\",\"displayName\":\"사용자 A\"}"
  expect_status 201 "1. 가입 201"
  local tok ck; tok=$(jget accessToken); ck=$(cookie_val)
  req GET $V/categories "" "$tok"
  expect_eq "$(jjoin items name)" "기본" "1. '기본' 카테고리 생성"
  local def; def=$(jget items.0.id)
  req POST $V/categories '{"name":"업무"}' "$tok"
  expect_status 201 "2. '업무' 추가"
  local cw; cw=$(jget id)
  req POST $V/schedules "{\"title\":\"기획 회의\",\"startDate\":\"2000-12-08\",\"endDate\":\"2000-12-08\",\"startTime\":\"09:00\",\"endTime\":\"18:00\",\"categoryId\":$cw}" "$tok"
  expect_status 201 "3. 업무 일정 등록"
  local s1; s1=$(jget id)
  req POST $V/schedules '{"title":"휴가","startDate":"2000-12-09","endDate":"2000-12-09"}' "$tok"
  expect_status 201 "3. 카테고리 미지정 종일 일정 등록"
  expect_json categoryId "$def" "3. 후자는 '기본'"
  req PATCH $V/schedules/$s1 '{"title":"기획 회의(수정)"}' "$tok"
  expect_json title "기획 회의(수정)" "4. 제목 수정"
  req PATCH $V/schedules/$s1 '{"completed":true}' "$tok"
  expect_json progressStatus DONE "5. 완료 표시 -> DONE"
  req GET "$V/schedules?categoryIds=$cw&progressStatuses=DONE&sort=end&direction=desc" "" "$tok"
  expect_eq "$(jjoin items title)" "기획 회의(수정)" "6. '업무'·'완료' 필터 결과"
  req GET "$V/schedules?sort=end&direction=desc" "" "$tok"
  expect_eq "$(jjoin items title)" "휴가,기획 회의(수정)" "6. 종료일시 내림차순"
  refresh_with "$ck"
  expect_status 200 "7. 새로고침(refresh)으로 복원"
  local ck2; ck2=$(cookie_val)
  logout_with "$ck2"
  expect_status 204 "8. 로그아웃 204"
  refresh_with "$ck2"
  expect_err 401 REFRESH_TOKEN_INVALID "8. 로그아웃 뒤 새로고침해도 복원 안 됨"
  login "$em"
  expect_status 200 "재로그인 뒤 데이터가 남아 있음(로그인)"
  req GET $V/schedules "" "$(jget accessToken)"
  expect_json page.totalCount 2 "A의 일정 2건 남음"
}

sc21() {
  sc SC-21 "[E2E] 두 계정(A·B·C)의 공유 전 과정"
  signup ea; signup eb; signup ec
  local cw cp; cw=$(mkcat eb 업무); cp=$(mkcat eb 개인)
  ACTCAT=$cw
  local w p
  w=$(mkschedule eb "{\"title\":\"업무1\",\"startDate\":\"2999-05-01\",\"endDate\":\"2999-05-01\",\"categoryId\":$cw}")
  p=$(mkschedule eb "{\"title\":\"개인1\",\"startDate\":\"2999-05-02\",\"endDate\":\"2999-05-02\",\"categoryId\":$cp}")
  as ea POST $SRQ "{\"ownerEmail\":\"${EM[eb]}\",\"reason\":\"일정 공유 부탁드립니다\"}"
  expect_status 201 "1. A가 요청 -> 201"; expect_json status REQUESTED "1. 상태 REQUESTED"
  local sr; sr=$(jget id)
  as eb GET "$SRQ?role=owner&status=REQUESTED"
  expect_eq "$(jitem items $sr reason)" "일정 공유 부탁드립니다" "2. B가 받은 목록에서 사유 확인"
  as eb POST $SRQ/$sr/approve "{\"sharedCategoryIds\":[$cw]}"
  expect_json status APPROVED "2. '업무'만 골라 승인"
  as ea GET $V/schedules; expect_eq "$(jjoin items title)" "업무1" "3. A의 목록에 B의 업무 일정만"
  expect_eq "$(jget items.0.owner.displayName)" "User eb" "3. 소유자 표시 이름"
  as ea GET "$V/occurrences?rangeStart=2999-05-01&rangeEnd=2999-05-31"; expect_eq "$(jjoin items schedule.title)" "업무1" "3. A의 월 뷰에 업무만(개인 안 보임)"
  as ea PATCH $V/schedules/$w '{"title":"x"}'; expect_err 404 SCHEDULE_NOT_FOUND "4. A가 B 일정 수정 404"
  as ea DELETE $V/schedules/$w; expect_err 404 SCHEDULE_NOT_FOUND "4. A가 B 일정 삭제 404"
  as ea POST $V/schedules/$w/move '{"occurrenceStartDate":"2999-05-01","targetStartDate":"2999-05-09"}'; expect_err 404 SCHEDULE_NOT_FOUND "4. A가 B 일정 이동 404"
  as ea GET $V/schedules/$p; expect_err 404 SCHEDULE_NOT_FOUND "4. A가 B의 개인 일정 조회 404"
  as ec GET $V/schedules/$w; expect_err 404 SCHEDULE_NOT_FOUND "5. C가 B 일정 단건 조회 404"
  as ec GET $V/schedules; expect_json page.totalCount 0 "5. C의 목록에 B 일정 안 보임"
  as ec GET "$V/occurrences?rangeStart=2999-05-01&rangeEnd=2999-05-31&ownerIds=${UID_[eb]}"; expect_json items.length 0 "5. C의 캘린더에 안 보임"
  as ec PATCH $V/schedules/$w '{"title":"x"}'; expect_err 404 SCHEDULE_NOT_FOUND "5. C가 B 일정 수정 404"
  as eb GET $V/schedules/$w; expect_json title 업무1 "5. B의 일정은 그대로"
  local w2; w2=$(mkschedule eb "{\"title\":\"업무2\",\"startDate\":\"2999-05-03\",\"endDate\":\"2999-05-03\",\"categoryId\":$cw}")
  as ea GET $V/schedules; expect_eq "$(jjoin items title)" "업무1,업무2" "6. B가 추가한 업무 일정이 A에게 보임"
  as ea POST $SRQ "{\"ownerEmail\":\"${EM[eb]}\",\"reason\":\"또\"}"; expect_err 409 SHARE_REQUEST_DUPLICATE "7. 승인 중 재요청 409"
  as eb PUT $SRQ/$sr/shared-categories "{\"sharedCategoryIds\":[$cw,$cp]}"; expect_status 200 "8. 공유 카테고리에 '개인' 추가"
  as ea GET $V/schedules; expect_eq "$(jjoin items title)" "업무1,개인1,업무2" "8. A에게 '개인'도 보임"
  act eb $sr stop; expect_json status STOPPED "9. B가 공유 중지"
  as ea GET $V/schedules; expect_json page.totalCount 0 "9. A의 B 일정 0건"
  as ea GET "$V/occurrences?rangeStart=2999-05-01&rangeEnd=2999-05-31"; expect_json items.length 0 "9. 캘린더도 0건"
  mkshare ea eb "$cw"; local sr2=$SR
  expect_json status APPROVED "10. 재요청 -> B 승인"
  act ea $sr2 unsubscribe; expect_json status UNSUBSCRIBED "10. A가 구독 해지"
  as ea GET $V/schedules; expect_json page.totalCount 0 "10. 결과는 9와 같음"
  as ea GET "$SRQ?role=requester"
  expect_eq "$(jitem items $sr status),$(jitem items $sr2 status)" "STOPPED,UNSUBSCRIBED" "공유 이력이 STOPPED와 UNSUBSCRIBED로 남음"
  # (11. 데스크톱·모바일 너비 반복은 UI 전용이라 건너뜀)
  # A1 거절
  as ea POST $SRQ "{\"ownerEmail\":\"${EM[eb]}\",\"reason\":\"다시\"}"; local sr3; sr3=$(jget id)
  act eb $sr3 reject
  expect_eq "$(sr_status ea requester $sr3)" REJECTED "A1. 거절 -> A는 REJECTED를 봄"
  act ea $sr3 cancel; expect_err 409 SHARE_REQUEST_ALREADY_PROCESSED "A1. 거절된 요청은 더 못 건드림"
  # A2 취소
  as ea POST $SRQ "{\"ownerEmail\":\"${EM[eb]}\",\"reason\":\"또다시\"}"; local sr4; sr4=$(jget id)
  act ea $sr4 cancel
  expect_eq "$(sr_status eb owner $sr4)" CANCELLED "A2. 취소 -> B의 목록에서 CANCELLED"
  act eb $sr4 approve; expect_err 409 SHARE_REQUEST_ALREADY_PROCESSED "A2. 취소된 요청 승인 409"
  # A3 카테고리 삭제 -> 자동 중지
  mkshare ea eb "$cw"; local sr5=$SR
  as ea GET $V/schedules; expect_json page.totalCount 2 "A3. 승인 후 업무 일정 2건 보임"
  as eb DELETE $V/categories/$cw; expect_status 204 "A3. B가 '업무' 삭제 204"
  expect_eq "$(sr_status ea requester $sr5)" STOPPED "A3. 자동 중지(STOPPED)"
  as ea GET $V/schedules; expect_json page.totalCount 0 "A3. A의 B 일정 0건"
}
