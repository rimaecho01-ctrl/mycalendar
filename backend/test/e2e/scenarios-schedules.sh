#!/usr/bin/env bash
# 일정 시나리오 SC-05~13. (lib.sh, scenarios.sh의 변수·헬퍼 사용)

sc05_07() {
  sc SC-05 "일정 등록"
  signup p; signup q
  local cw def; cw=$(mkcat p 업무); def=$(default_cat p)
  as p POST $V/schedules "{\"title\":\"회의\",\"startDate\":\"2000-01-10\",\"endDate\":\"2000-01-10\",\"startTime\":\"09:00\",\"endTime\":\"18:00\",\"categoryId\":$cw}"
  expect_status 201 "카테고리 지정 등록 201"
  expect_json categoryId "$cw" "categoryId"
  expect_json categoryName 업무 "categoryName"
  expect_json completed false "completed false"
  expect_json progressStatus OVERDUE "과거 일정 OVERDUE(A4)"
  expect_json description null "설명 생략 시 null"
  expect_json isReadOnly false "isReadOnly false"
  expect_json recurrence null "단건 recurrence null"
  expect_contains "$(hdr location)" "/schedules/$(jget id)" "Location 헤더"
  local s1; s1=$(jget id)
  as p POST $V/schedules '{"title":"종일","startDate":"2000-01-11","endDate":"2000-01-11"}'
  expect_status 201 "카테고리 미지정·종일 등록 201"
  expect_json categoryId "$def" "미지정 -> '기본'(A1)"
  expect_json startTime null "종일 startTime null(A2)"
  expect_json endTime null "종일 endTime null"
  as p POST $V/schedules "{\"title\":\"겹침\",\"startDate\":\"2000-01-10\",\"endDate\":\"2000-01-10\",\"startTime\":\"10:00\",\"endTime\":\"11:00\",\"categoryId\":$cw}"
  expect_status 201 "기간이 겹치는 일정 허용(A3)"
  as p POST $V/schedules '{"title":"빈설명","description":"","startDate":"2000-01-12","endDate":"2000-01-12"}'
  expect_status 201 "빈 설명 등록"
  expect_json description null "빈 설명은 null"
  as p POST $V/schedules "{\"title\":\"$(rep 가 100)\",\"description\":\"$(rep d 2000)\",\"startDate\":\"2000-01-12\",\"endDate\":\"2000-01-12\"}"
  expect_status 201 "제목 100자·설명 2000자 허용"
  # E1~E4
  as p POST $V/schedules '{"title":"   ","startDate":"2000-01-12","endDate":"2000-01-12"}'
  expect_400 BLANK "제목 공백만 400"
  as p POST $V/schedules "{\"title\":\"$(rep 가 101)\",\"startDate\":\"2000-01-12\",\"endDate\":\"2000-01-12\"}"
  expect_400 TOO_LONG "제목 101자 400"
  as p POST $V/schedules "{\"title\":\"x\",\"description\":\"$(rep d 2001)\",\"startDate\":\"2000-01-12\",\"endDate\":\"2000-01-12\"}"
  expect_400 TOO_LONG "설명 2001자 400"
  as p POST $V/schedules '{"title":"x","endDate":"2000-01-12"}'
  expect_400 REQUIRED "시작일 없음 400"
  as p POST $V/schedules '{"title":"x","startDate":"2000-01-12","endDate":"2000-01-12","startTime":"09:00"}'
  expect_400 TIME_PAIR_REQUIRED "시작시간만 400"
  as p POST $V/schedules '{"title":"x","startDate":"2000-01-12","endDate":"2000-01-12","endTime":"09:00"}'
  expect_400 TIME_PAIR_REQUIRED "종료시간만 400"
  as p POST $V/schedules '{"title":"x","startDate":"2000-01-13","endDate":"2000-01-12"}'
  expect_400 PERIOD_END_BEFORE_START "시작일>종료일 400"
  as p POST $V/schedules '{"title":"x","startDate":"2000-01-12","endDate":"2000-01-12","startTime":"10:00","endTime":"09:00"}'
  expect_400 PERIOD_END_BEFORE_START "같은 날 시작시간>종료시간 400"
  as p POST $V/schedules '{"title":"x","startDate":"2000-02-30","endDate":"2000-02-30"}'
  expect_status 400 "존재하지 않는 날짜 400"
  as p POST $V/schedules '{"title":"x","startDate":"2000-01-12","endDate":"2000-01-12","unknown":1}'
  expect_400 UNKNOWN_FIELD "알 수 없는 필드 400"
  as q GET $V/categories; local qcat; qcat=$(jitem items "$(jget items.0.id)" id)
  as p POST $V/schedules "{\"title\":\"x\",\"startDate\":\"2000-01-12\",\"endDate\":\"2000-01-12\",\"categoryId\":$qcat}"
  expect_err 404 CATEGORY_NOT_FOUND "남의 카테고리 지정 404"

  sc SC-06 "일정 수정·삭제"
  as p PATCH $V/schedules/$s1 '{"title":"주간 회의"}'
  expect_status 200 "제목 수정 200"
  expect_json title "주간 회의" "수정된 제목"
  expect_json startTime 09:00 "안 보낸 필드는 유지"
  as p PATCH $V/schedules/$s1 '{"startTime":"13:00","endTime":"14:00"}'
  expect_status 200 "시간 수정 200"
  expect_json startTime 13:00 "수정된 시작시간"
  as p PATCH $V/schedules/$s1 '{"startTime":"20:00"}'
  expect_400 PERIOD_END_BEFORE_START "합친 결과 검증: 시작시간>종료시간 400"
  as p GET $V/schedules/$s1
  expect_json startTime 13:00 "실패한 수정은 저장되지 않음"
  local cp; cp=$(mkcat p 개인)
  as p PATCH $V/schedules/$s1 "{\"categoryId\":$cp}"
  expect_status 200 "카테고리 이동 200"
  expect_json categoryName 개인 "이동된 카테고리 이름"
  as p PATCH $V/schedules/$s1 "{\"categoryId\":$qcat}"
  expect_err 404 CATEGORY_NOT_FOUND "남의 카테고리로 이동 404"
  as p PATCH $V/schedules/$s1 '{}'
  expect_400 INVALID_VALUE "빈 수정 본문 400"
  as p PATCH $V/schedules/$s1 '{"title":"   "}'
  expect_400 BLANK "수정 제목 공백 400"
  as p PATCH $V/schedules/$s1 '{"description":""}'
  expect_json description null "설명 비우면 null"
  as p DELETE $V/schedules/$s1
  expect_status 204 "삭제 204"
  as p GET $V/schedules/$s1
  expect_err 404 SCHEDULE_NOT_FOUND "삭제 뒤 조회 404"
  as p DELETE $V/schedules/$s1
  expect_err 404 SCHEDULE_NOT_FOUND "삭제 뒤 재삭제 404"
  as p PATCH $V/schedules/$s1 '{"title":"x"}'
  expect_err 404 SCHEDULE_NOT_FOUND "삭제 뒤 수정 404"
  as p GET $V/schedules/abc
  expect_err 404 SCHEDULE_NOT_FOUND "숫자가 아닌 id는 404"

  sc SC-07 "완료 표시·해제와 진행 상태"
  local fut past prog
  fut=$(mkschedule p '{"title":"미래","startDate":"2999-01-01","endDate":"2999-01-02","startTime":"09:00","endTime":"18:00"}')
  past=$(mkschedule p '{"title":"과거","startDate":"2000-01-01","endDate":"2000-01-02"}')
  prog=$(mkschedule p '{"title":"진행","startDate":"2000-01-01","endDate":"2999-12-31"}')
  as p GET $V/schedules/$fut; expect_json progressStatus NOT_STARTED "미래 NOT_STARTED"
  as p GET $V/schedules/$prog; expect_json progressStatus IN_PROGRESS "걸친 기간 IN_PROGRESS"
  as p GET $V/schedules/$past; expect_json progressStatus OVERDUE "과거 미완료 OVERDUE"
  local i
  for i in 1 2; do
    as p PATCH $V/schedules/$past '{"completed":true}'
    expect_json progressStatus DONE "완료 표시 -> DONE (${i}회차)"
    expect_json completed true "completed true (${i}회차)"
    expect_json title 과거 "완료 표시는 다른 필드를 안 바꿈 (${i}회차)"
    as p PATCH $V/schedules/$past '{"completed":false}'
    expect_json progressStatus OVERDUE "완료 해제 -> 다시 계산 OVERDUE (${i}회차)"
  done
  as p PATCH $V/schedules/$fut '{"completed":true}'; expect_json progressStatus DONE "미래 일정 완료 DONE"
  as p PATCH $V/schedules/$fut '{"completed":false}'; expect_json progressStatus NOT_STARTED "미래 일정 해제 NOT_STARTED"
  as p PATCH $V/schedules/$prog '{"completed":true}'; expect_json progressStatus DONE "진행 중 일정 완료 DONE"
  as p PATCH $V/schedules/$past '{"completed":"yes"}'
  expect_status 400 "completed 비불리언 400"
  # 남의 일정 완료 표시는 404(E1)
  as q PATCH $V/schedules/$past '{"completed":true}'
  expect_err 404 SCHEDULE_NOT_FOUND "남의 일정 완료 표시 404"
}

sc08_09() {
  sc SC-08 "반복 일정 등록과 조회"
  signup r; signup r2; signup r3
  as r POST $V/schedules '{"title":"매일","startDate":"2000-01-01","endDate":"2000-01-01","recurrence":{"frequency":"DAILY","until":null}}'
  expect_status 201 "매일 반복(종료일 없음) 등록 201"
  expect_json recurrence.frequency DAILY "frequency DAILY"
  expect_json recurrence.until null "until null"
  expect_json progressStatus IN_PROGRESS "종료일 없으면 IN_PROGRESS(A2)"
  local sid; sid=$(jget id)
  as r GET $V/schedules
  expect_json page.totalCount 1 "목록에는 1건"
  as r GET "$V/occurrences?rangeStart=2999-12-01&rangeEnd=2999-12-31"
  expect_status 200 "12월 캘린더 200"
  expect_json items.length 31 "12월 범위 31회차"
  expect_json items.0.startDate 2999-12-01 "첫 회차 12-01"
  expect_json items.30.startDate 2999-12-31 "마지막 회차 12-31"
  as r GET "$V/schedules?rangeStart=2999-12-01&rangeEnd=2999-12-31"
  expect_json page.totalCount 1 "기간 필터: 한 회차라도 겹치면 포함(A3), 1건"
  as r POST $V/schedules '{"title":"주간","startDate":"2000-01-03","endDate":"2000-01-10","recurrence":{"frequency":"WEEKLY","until":null}}'
  expect_400 RECURRENCE_PERIOD_EXCEEDS_FREQUENCY "매주 반복 기간 8일 400(E1)"
  as r2 POST $V/schedules '{"title":"주간","startDate":"2000-01-03","endDate":"2000-01-09","recurrence":{"frequency":"WEEKLY","until":null}}'
  expect_status 201 "매주 반복 기간 7일 허용"
  as r POST $V/schedules '{"title":"종료","startDate":"2000-01-03","endDate":"2000-01-03","recurrence":{"frequency":"DAILY","until":"2000-01-02"}}'
  expect_400 RECURRENCE_UNTIL_BEFORE_START "반복 종료일<시작일 400(E2)"
  as r POST $V/schedules '{"title":"횟수","startDate":"2000-01-03","endDate":"2000-01-03","recurrence":{"frequency":"DAILY","until":null,"count":3}}'
  expect_status 400 "반복 횟수 지정 불가 400(E3)"
  as r POST $V/schedules '{"title":"매일2일","startDate":"2000-01-03","endDate":"2000-01-04","recurrence":{"frequency":"DAILY","until":null}}'
  expect_400 RECURRENCE_PERIOD_EXCEEDS_FREQUENCY "매일 반복 기간 2일 400"
  as r3 POST $V/schedules '{"title":"말일","startDate":"2000-01-31","endDate":"2000-01-31","recurrence":{"frequency":"MONTHLY","until":null}}'
  expect_status 201 "매월 31일 시작 등록(A1)"
  as r3 GET "$V/occurrences?rangeStart=2000-02-01&rangeEnd=2000-02-29"
  expect_json items.length 1 "2월에는 말일(2000-02-29)로 1회차"
  expect_json items.0.startDate 2000-02-29 "없는 31일은 말일로 대체(BR-16)"

  sc SC-09 "반복 일정 전체 수정·삭제·완료"
  as r PATCH $V/schedules/$sid '{"completed":true}'
  expect_json progressStatus DONE "시리즈 완료 DONE"
  as r GET "$V/occurrences?rangeStart=2999-12-01&rangeEnd=2999-12-03"
  expect_json items.0.schedule.completed true "모든 회차가 완료로 보임(회차 1)"
  expect_json items.2.schedule.completed true "모든 회차가 완료로 보임(회차 3)"
  as r PATCH $V/schedules/$sid '{"title":"매일(수정)"}'
  as r GET "$V/occurrences?rangeStart=2999-12-01&rangeEnd=2999-12-03"
  expect_json items.2.schedule.title "매일(수정)" "수정이 모든 회차에 반영"
  as r PATCH $V/schedules/$sid '{"endDate":"2000-01-05"}'
  expect_400 RECURRENCE_PERIOD_EXCEEDS_FREQUENCY "수정 결과가 주기 상한 위반이면 400(E1)"
  as r PATCH $V/schedules/$sid '{"recurrence":null}'
  expect_status 200 "반복을 없음으로 변경 200(A1)"
  expect_json recurrence null "단건으로 전환"
  expect_json startDate 2000-01-01 "첫 회차 기간 유지"
  as r GET "$V/occurrences?rangeStart=2999-12-01&rangeEnd=2999-12-31"
  expect_json items.length 0 "전환 뒤 12월 회차 없음"
  as r PATCH $V/schedules/$sid '{"recurrence":{"frequency":"DAILY","until":null}}'
  expect_status 200 "단건에 반복 추가 200"
  expect_json recurrence.frequency DAILY "반복 추가됨"
  as r DELETE $V/schedules/$sid
  expect_status 204 "시리즈 삭제 204"
  as r GET "$V/occurrences?rangeStart=2999-12-01&rangeEnd=2999-12-31"
  expect_json items.length 0 "삭제 뒤 회차 0"
  as r GET $V/schedules/$sid
  expect_err 404 SCHEDULE_NOT_FOUND "삭제된 시리즈 조회 404"
}

sc10_11() {
  sc SC-10 "일정 목록 조회·필터·정렬·페이징"
  signup l
  local cw cp def; cw=$(mkcat l 업무); cp=$(mkcat l 개인); def=$(default_cat l)
  mkschedule l "{\"title\":\"a\",\"startDate\":\"2000-01-10\",\"endDate\":\"2000-01-10\",\"startTime\":\"09:00\",\"endTime\":\"18:00\",\"categoryId\":$cw,\"completed\":true}" >/dev/null
  mkschedule l "{\"title\":\"b\",\"startDate\":\"2000-02-10\",\"endDate\":\"2000-02-11\",\"categoryId\":$cw}" >/dev/null
  mkschedule l "{\"title\":\"c\",\"startDate\":\"2999-01-10\",\"endDate\":\"2999-01-10\",\"categoryId\":$cp}" >/dev/null
  mkschedule l "{\"title\":\"d\",\"startDate\":\"2000-01-01\",\"endDate\":\"2999-12-31\",\"categoryId\":$cp}" >/dev/null
  mkschedule l '{"title":"e","startDate":"2000-03-01","endDate":"2000-03-01"}' >/dev/null
  local q=$V/schedules
  # 기본: 시작 오름차순
  as l GET $q
  expect_json page.totalCount 5 "전체 5건"
  expect_eq "$(jjoin items title)" "d,a,b,e,c" "기본 정렬 = 시작 오름차순"
  expect_json page.limit 50 "기본 limit 50"
  as l GET "$q?categoryIds=$cw"; expect_eq "$(jjoin items title)" "a,b" "카테고리 필터(업무)"
  as l GET "$q?categoryIds=$cw&categoryIds=$cp"; expect_json page.totalCount 4 "카테고리 다중 선택은 OR"
  as l GET "$q?progressStatuses=DONE"; expect_eq "$(jjoin items title)" "a" "진행 상태 DONE"
  as l GET "$q?progressStatuses=OVERDUE&progressStatuses=IN_PROGRESS"; expect_eq "$(jjoin items title)" "d,b,e" "진행 상태 다중(OR)"
  as l GET "$q?categoryIds=$cw&progressStatuses=OVERDUE"; expect_eq "$(jjoin items title)" "b" "카테고리 AND 진행 상태"
  as l GET "$q?rangeStart=2000-01-01&rangeEnd=2000-01-31"; expect_eq "$(jjoin items title)" "d,a" "기간 필터(걸친 일정 포함)"
  as l GET "$q?rangeStart=2000-02-11&rangeEnd=2000-02-11"; expect_eq "$(jjoin items title)" "d,b" "기간 필터 날짜 단위 겹침"
  as l GET "$q?rangeStart=2001-01-01&rangeEnd=2001-01-02&progressStatuses=DONE"; expect_json items.length 0 "결과 0건은 빈 목록(A5)"
  as l GET "$q?ownerIds=${UID_[l]}"; expect_json page.totalCount 5 "ownerIds=나"
  as l GET "$q?sort=start&direction=asc"; expect_eq "$(jjoin items title)" "d,a,b,e,c" "정렬 start asc"
  as l GET "$q?sort=start&direction=desc"; expect_eq "$(jjoin items title)" "c,e,b,a,d" "정렬 start desc"
  as l GET "$q?sort=end&direction=asc"; expect_eq "$(jjoin items title)" "a,b,e,c,d" "정렬 end asc"
  as l GET "$q?sort=end&direction=desc"; expect_eq "$(jjoin items title)" "d,c,e,b,a" "정렬 end desc"
  # 페이징: 겹침·누락 없음
  local all=""
  as l GET "$q?limit=2&offset=0"; expect_json page.totalCount 5 "limit=2 totalCount 5"; all+="$(jjoin items title),"
  expect_json items.length 2 "첫 페이지 2건"
  as l GET "$q?limit=2&offset=2"; all+="$(jjoin items title),"
  as l GET "$q?limit=2&offset=4"; all+="$(jjoin items title)"
  expect_json items.length 1 "마지막 페이지 1건"
  expect_eq "$all" "d,a,b,e,c" "페이지 이어 붙이면 전체와 같음(겹침·누락 없음)"
  as l GET "$q?limit=2&offset=10"; expect_json items.length 0 "범위 밖 offset은 빈 목록"
  # 쿼리 오류
  as l GET "$q?limit=0"; expect_status 400 "limit=0 400"
  as l GET "$q?limit=101"; expect_status 400 "limit=101 400"
  as l GET "$q?offset=-1"; expect_status 400 "offset=-1 400"
  as l GET "$q?sort=title"; expect_status 400 "sort 불가 값 400"
  as l GET "$q?direction=up"; expect_status 400 "direction 불가 값 400"
  as l GET "$q?progressStatuses=NOPE"; expect_status 400 "진행 상태 불가 값 400"
  as l GET "$q?foo=1"; expect_400 UNKNOWN_FIELD "알 수 없는 쿼리 400"
  as l GET "$q?rangeStart=2000-01-01"; expect_400 RANGE_INCOMPLETE "기간 한쪽만 400"
  as l GET "$q?rangeStart=2000-02-01&rangeEnd=2000-01-01"; expect_400 RANGE_END_BEFORE_START "rangeEnd<rangeStart 400"
  as l GET "$q?rangeStart=2000-1-1&rangeEnd=2000-01-01"; expect_400 INVALID_FORMAT "날짜 형식 오류 400"

  sc SC-11 "캘린더(occurrences)"
  local o=$V/occurrences
  as l GET "$o?rangeStart=2000-01-01&rangeEnd=2000-01-31"
  expect_status 200 "캘린더 200"
  expect_eq "$(jjoin items schedule.title)" "d,a" "1월 회차(d,a)"
  as l GET "$o?rangeStart=2000-01-01&rangeEnd=2000-01-31&categoryIds=$cw"
  expect_eq "$(jjoin items schedule.title)" "a" "카테고리 필터"
  as l GET "$o?rangeStart=2000-01-01&rangeEnd=2000-03-02"; expect_status 200 "범위 62일(경계) 200"
  as l GET "$o?rangeStart=2000-01-01&rangeEnd=2000-03-03"; expect_400 RANGE_TOO_LARGE "범위 63일 400"
  as l GET "$o?rangeStart=2000-01-01"; expect_status 400 "rangeEnd 없음 400"
  as l GET "$o"; expect_400 REQUIRED "범위 없음 400"
  as l GET "$o?rangeStart=2000-02-01&rangeEnd=2000-01-01"; expect_400 RANGE_END_BEFORE_START "rangeEnd<rangeStart 400"
  as l GET "$o?rangeStart=2000-01-01&rangeEnd=2000-01-31&bogus=1"; expect_400 UNKNOWN_FIELD "알 수 없는 쿼리 400"
}

sc13() {
  sc SC-13 "일정 이동(move)"
  signup m; signup n
  local t; t=$(mkschedule m '{"title":"월뷰","startDate":"2000-12-08","endDate":"2000-12-10","startTime":"10:00","endTime":"11:00"}')
  # 월 뷰: 날짜만 이동, 기간 길이·시간 유지
  as m POST $V/schedules/$t/move '{"occurrenceStartDate":"2000-12-08","targetStartDate":"2000-12-15"}'
  expect_status 200 "월 뷰 이동 200"
  expect_json startDate 2000-12-15 "시작일 12-15"
  expect_json endDate 2000-12-17 "종료일 12-17(길이 유지)"
  expect_json startTime 10:00 "시작시간 유지"
  expect_json endTime 11:00 "종료시간 유지"
  # 주/일 뷰: 날짜+시작시간, 길이 유지
  local w; w=$(mkschedule m '{"title":"주뷰","startDate":"2000-12-08","endDate":"2000-12-08","startTime":"10:00","endTime":"11:30"}')
  as m POST $V/schedules/$w/move '{"occurrenceStartDate":"2000-12-08","targetStartDate":"2000-12-09","targetStartTime":"14:00"}'
  expect_status 200 "주 뷰 이동 200"
  expect_json startDate 2000-12-09 "12-09"
  expect_json startTime 14:00 "14:00"
  expect_json endTime 15:30 "15:30(길이 1시간 30분 유지)"
  # 종일 -> 시간 전환 불가
  local ad; ad=$(mkschedule m '{"title":"종일","startDate":"2000-12-08","endDate":"2000-12-08"}')
  as m POST $V/schedules/$ad/move '{"occurrenceStartDate":"2000-12-08","targetStartDate":"2000-12-09","targetStartTime":"09:00"}'
  expect_400 ALL_DAY_CONVERSION_NOT_ALLOWED "종일->시간 전환 400"
  as m POST $V/schedules/$ad/move '{"occurrenceStartDate":"2000-12-08","targetStartDate":"2000-12-09"}'
  expect_json startDate 2000-12-09 "종일 일정 날짜만 이동"
  as m POST $V/schedules/$w/move '{"occurrenceStartDate":"2000-11-01","targetStartDate":"2000-12-09"}'
  expect_400 OCCURRENCE_NOT_FOUND "없는 회차 지정 400"
  as m POST $V/schedules/$w/move '{"targetStartDate":"2000-12-09"}'
  expect_400 REQUIRED "occurrenceStartDate 없음 400"
  # 반복: 시리즈 전체가 이동한 차이만큼 이동
  local r; r=$(mkschedule m '{"title":"주간","startDate":"2000-01-03","endDate":"2000-01-03","recurrence":{"frequency":"WEEKLY","until":null}}')
  as m POST $V/schedules/$r/move '{"occurrenceStartDate":"2000-01-10","targetStartDate":"2000-01-12"}'
  expect_status 200 "반복 회차 이동 200"
  expect_json startDate 2000-01-05 "시리즈 기준일이 +2일(APQ-18)"
  # 남의 일정
  as n POST $V/schedules/$t/move '{"occurrenceStartDate":"2000-12-15","targetStartDate":"2000-12-20"}'
  expect_err 404 SCHEDULE_NOT_FOUND "남의 일정 이동 404"
  # 공유 일정 이동도 404
  local cs; cs=$(mkcat m 공유용)
  local sh; sh=$(mkschedule m "{\"title\":\"공유됨\",\"startDate\":\"2999-01-01\",\"endDate\":\"2999-01-01\",\"categoryId\":$cs}")
  mkshare n m "$cs"
  as n GET $V/schedules/$sh; expect_json isReadOnly true "구독자에게 일정이 읽기 전용으로 보임"
  as n POST $V/schedules/$sh/move '{"occurrenceStartDate":"2999-01-01","targetStartDate":"2999-01-05"}'
  expect_err 404 SCHEDULE_NOT_FOUND "공유 일정 이동 404"
}
