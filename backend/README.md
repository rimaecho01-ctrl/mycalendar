# MyCalendar Backend

일정 관리·공유 웹앱의 REST API 서버(Express 5 + PostgreSQL). 규칙의 원천은 `docs/`이고, 이 문서는 프론트엔드가 쓸 계약을 구현 결과 기준으로 요약한다. 전체 명세는 [swagger.yaml](swagger.yaml)(OpenAPI 3.0.3).

- 요구 사항: Node.js 26 이상(TypeScript를 타입 제거 방식으로 직접 실행), PostgreSQL 18
- 모든 경로는 `/api/v1` 아래. 서버는 `127.0.0.1`에서 listen한다.

## 설치·실행

```bash
npm i
cp .env.example .env      # 값 채우기(아래 환경 변수)
npm run migrate           # 개발 DB 스키마
npm run seed              # 개발 시드(선택). a/b/c@example.com, 비밀번호 devpass1234
npm run dev               # node --watch, 기본 포트 3000
```

`psql`이 PATH에 있어야 `seed`·`test:db`가 동작한다(Windows는 PostgreSQL `bin` 폴더 추가).

서버를 띄우면 `http://127.0.0.1:3000/api-docs`에서 Swagger UI로 `swagger.yaml`을 볼 수 있다(인증 없음, 'Try it out'은 현재 서버로 요청). 운영에서 공개하지 않으려면 `src/app.ts`의 `/api-docs` 마운트를 빼거나 Nginx에서 막는다. [가정]

## 스크립트

| 스크립트 | 설명 |
|---|---|
| `npm run dev` | `.env`를 읽어 서버 실행(파일 변경 시 재시작) |
| `npm run lint` | ESLint + Prettier 검사 |
| `npm run format` | Prettier 적용(`src`, `test`) |
| `npm run typecheck` | `tsc --noEmit` |
| `npm test` | Vitest 전체. 시간대 UTC 고정, 실제 테스트 DB 사용, 파일 순차 실행 |
| `npm run test:e2e` | curl 시나리오 E2E(`test/e2e/`, SC-01~21). 서버를 테스트 DB로 포트 3100에 직접 띄운다. 이미 떠 있는 서버를 쓰려면 `BASE_URL=http://127.0.0.1:3000 npm run test:e2e`(서버·DB는 건드리지 않고 계정은 매번 새로 만듦). 약 2.5분(재사용 유예 확인에 11초 대기 포함) |
| `npm run test:db` | 테스트 DB 제약 SQL(`test/db/constraints.sql`) 실행 |
| `npm run test:tz-ny` | 시간대 America/New_York에서 기간·진행 상태·반복 단위 테스트 |
| `npm run migrate` | 개발 DB 마이그레이션 |
| `npm run migrate:test` | 테스트 DB 마이그레이션 |
| `npm run seed` | 개발 DB를 비우고 시드 입력(A 일정 1,000건 포함) |
| `npm run perf` | 성능 측정(S-15). 먼저 `npm run seed`. 서버를 자식 프로세스로 띄워 요청 로그 ms의 p95를 계산, 기준 초과 시 exit 1 |

## 환경 변수

`.env.example`을 복사해 쓴다. `.env`는 커밋하지 않는다. 설정은 `src/config.ts`만 읽는다.

| 키 | 필수 | 용도 |
|---|---|---|
| `DATABASE_URL` | 예 | 개발·운영 DB 접속 문자열 |
| `TEST_DATABASE_URL` | 테스트 시 | 테스트 DB. `DATABASE_URL`과 달라야 한다 |
| `JWT_SECRET` | 예 | 액세스 토큰 서명 키(32자 이상). 운영은 별도 값 |
| `APP_ORIGIN` | 예 | 프론트엔드 출처(스킴+호스트+포트). CORS·Origin 검사 기준 |
| `PORT` | 아니오 | 기본 3000 |
| `LOG_LEVEL` | 아니오 | `fatal`~`trace`, `silent`. 기본 `info` |
| `ACCESS_TOKEN_TTL_SECONDS` | 아니오 | 액세스 토큰 유효기간(초, 양의 정수). 기본 900 |
| `REFRESH_TOKEN_TTL_WEB_DAYS` | 아니오 | 웹 리프레시 토큰·쿠키 유효기간(일). 기본 7 |
| `REFRESH_TOKEN_TTL_MOBILE_DAYS` | 아니오 | 모바일 리프레시 토큰 유효기간(일). 기본 30 |
| `HEALTH_CHECK_URLS` | 아니오 | health가 점검할 외부 API. 쉼표 구분 `이름=URL`(이름 영문·숫자·`-`·`_`, `database` 불가·중복 불가, URL http/https). 기본 없음. 형식이 틀리면 기동 실패 |
| `HEALTH_CHECK_TIMEOUT_MS` | 아니오 | 외부 점검 타임아웃(ms, 양의 정수). 기본 3000 |

재사용 유예 `REUSE_GRACE_MS`(10초)는 문서 결정(AQ-01)이라 환경 변수가 아니다. 아래 "인증 흐름"의 15분·7일·30일은 기본값이다.

### 헬스 체크 응답

`GET /api/v1/health`(공개)는 `database`(`SELECT 1`)와 `HEALTH_CHECK_URLS`의 각 외부 API(`GET`, 2xx면 정상, 타임아웃·연결 실패·비 2xx·리다이렉트는 비정상, 병렬 점검)를 점검한다. 응답에는 이름·`status`·`latencyMs`만 있고 URL·오류 내용은 없다(원인은 서버 로그에 이름과 오류만 남는다).

| 상황 | HTTP | 본문 |
|---|---|---|
| 모두 정상 | 200 | `{"status":"ok","checks":{"database":{"status":"up","latencyMs":3},"payment":{"status":"up","latencyMs":120}}}` |
| DB 정상, 외부 API만 비정상 | 200 | `{"status":"degraded","checks":{"database":{"status":"up","latencyMs":3},"payment":{"status":"down"}}}` |
| DB 비정상 | 503 | `{"error":{"code":"SERVICE_UNAVAILABLE","message":"...","details":[]},"status":"down","checks":{"database":{"status":"down"}}}` |

[가정] 외부 API 장애로 인스턴스가 로드밸런서에서 빠지지 않도록 degraded는 200으로 응답한다. 503은 DB가 내려갔을 때만이다.

## 테스트 방법

1. 테스트 DB 생성 후 `npm run migrate:test`(`.env`의 `TEST_DATABASE_URL`).
2. `npm test` (UTC), `npm run test:tz-ny`, `npm run test:db`.
3. 커버리지: `npx vitest run --coverage`.

## 인증 흐름

- 액세스 토큰: JWT, 15분(`expiresIn` 900초). 가입·로그인·refresh 응답 본문의 `accessToken`을 `Authorization: Bearer <token>`으로 보낸다. 가입·로그인·refresh 응답에는 `user`와 `tokenType: "Bearer"`도 있다(별도 `/me` 없음).
- 리프레시 토큰(WEB, 기본): HttpOnly·Secure·SameSite=Strict 쿠키 `refresh_token`(경로 `/api/v1/auth`, 7일). 본문에는 없다. `POST /api/v1/auth/refresh` 호출마다 회전하고, 이미 쓴 토큰의 재사용은 401 `REFRESH_TOKEN_INVALID`(회전 직후 짧은 유예가 지난 재사용이면 해당 토큰 계열 전체 폐기). 클라이언트는 새 쿠키로 1회 재시도한다. 로그아웃은 토큰을 폐기하고 쿠키를 지운다(없어도 204).
- 리프레시 토큰(MOBILE): 가입·로그인 본문 `clientType: "MOBILE"`이면 응답 본문 `refreshToken`으로 받고(30일), refresh·logout 본문 `{ "refreshToken": "..." }`으로 보낸다.
- Origin 검사: refresh·logout은 `Origin`이 `APP_ORIGIN`과 다르면 403 `ORIGIN_NOT_ALLOWED`. `Origin` 없음은 쿠키도 없을 때만 통과(모바일).
- CORS: `APP_ORIGIN`만 허용하고 자격 증명을 포함한다. 모든 응답은 `Cache-Control: no-store`.
- 로그인 실패 제한: 같은 이메일 5회 연속 실패 시 5분간 429 `LOGIN_LOCKED`(`Retry-After` 헤더, `details[0].lockedUntil`).
- 보호 경로(`categories`, `schedules`, `occurrences`, `share-requests`): 토큰이 없거나 틀리면 401 `UNAUTHENTICATED`(`WWW-Authenticate: Bearer`). 남의 리소스는 존재를 숨기려고 403이 아니라 404를 준다.

## 엔드포인트 (25개)

기호: 보호 = Bearer 필요, 공개 = 인증 없음, 쿠키 = 리프레시 쿠키(또는 MOBILE 본문 토큰). 모든 오류는 아래 "오류 코드"의 공통 형식이며, 보호 경로는 공통으로 401 `UNAUTHENTICATED`가 가능하다(표에서 생략). 목록 응답은 `{ "items": [...] }`.

| 엔드포인트 | 인증 | 요청 | 성공 | 오류 코드 |
|---|---|---|---|---|
| `GET /api/v1/health` | 공개 | - | 200 `{status, checks}` | `SERVICE_UNAVAILABLE` |
| `POST /api/v1/auth/signup` | 공개 | 본문 `email`, `password`(8~64자), `displayName`(1~30자), `clientType?` | 201 세션 | `VALIDATION_FAILED`, `EMAIL_ALREADY_EXISTS` |
| `POST /api/v1/auth/login` | 공개 | 본문 `email`, `password`, `clientType?` | 200 세션 | `VALIDATION_FAILED`, `INVALID_CREDENTIALS`, `LOGIN_LOCKED` |
| `POST /api/v1/auth/refresh` | 쿠키 | 본문 `refreshToken?`(MOBILE) | 200 세션 | `VALIDATION_FAILED`, `REFRESH_TOKEN_INVALID`, `ORIGIN_NOT_ALLOWED` |
| `POST /api/v1/auth/logout` | 쿠키 | 본문 `refreshToken?`(MOBILE) | 204 | `VALIDATION_FAILED`, `ORIGIN_NOT_ALLOWED` |
| `GET /api/v1/categories` | 보호 | - | 200 `{items: Category[]}` | - |
| `POST /api/v1/categories` | 보호 | 본문 `name`(1~20자) | 201 Category | `VALIDATION_FAILED`, `CATEGORY_NAME_DUPLICATE` |
| `PATCH /api/v1/categories/{categoryId}` | 보호 | 본문 `name` | 200 Category | `VALIDATION_FAILED`, `CATEGORY_NOT_FOUND`, `CATEGORY_NAME_DUPLICATE`, `DEFAULT_CATEGORY_IMMUTABLE` |
| `DELETE /api/v1/categories/{categoryId}` | 보호 | - | 204(일정은 '기본'으로 이동, 공유 자동 조정) | `CATEGORY_NOT_FOUND`, `DEFAULT_CATEGORY_IMMUTABLE` |
| `GET /api/v1/categories/{categoryId}/deletion-impact` | 보호 | - | 200 `{categoryId, movedScheduleCount, autoStoppedShareRequests, narrowedShareRequests, newlyExposedShareRequests}` | `CATEGORY_NOT_FOUND`, `DEFAULT_CATEGORY_IMMUTABLE` |
| `GET /api/v1/schedules` | 보호 | 쿼리 `ownerIds*`, `categoryIds*`, `progressStatuses*`, `rangeStart`+`rangeEnd`, `sort`(start/end), `direction`, `limit`(1~100, 기본 50), `offset` | 200 `{items: Schedule[], page:{limit,offset,totalCount}}` | `VALIDATION_FAILED` |
| `POST /api/v1/schedules` | 보호 | 본문 `title`, `startDate`, `endDate`, `startTime?`, `endTime?`, `description?`, `categoryId?`, `completed?`, `recurrence?{frequency,until}` | 201 Schedule(+`Location`) | `VALIDATION_FAILED`, `CATEGORY_NOT_FOUND` |
| `GET /api/v1/schedules/{scheduleId}` | 보호 | - | 200 Schedule | `SCHEDULE_NOT_FOUND` |
| `PATCH /api/v1/schedules/{scheduleId}` | 보호 | 본문: 바꿀 필드만(완료 표시는 `completed`) | 200 Schedule | `VALIDATION_FAILED`, `SCHEDULE_NOT_FOUND`, `CATEGORY_NOT_FOUND` |
| `DELETE /api/v1/schedules/{scheduleId}` | 보호 | - | 204 | `SCHEDULE_NOT_FOUND` |
| `POST /api/v1/schedules/{scheduleId}/move` | 보호 | 본문 `occurrenceStartDate`, `targetStartDate`, `targetStartTime?` | 200 Schedule(시리즈 전체 이동) | `VALIDATION_FAILED`, `SCHEDULE_NOT_FOUND` |
| `GET /api/v1/occurrences` | 보호 | 쿼리 `rangeStart`, `rangeEnd`(필수, 최대 62일), `ownerIds*`, `categoryIds*` | 200 `{items: [{startDate,startTime,endDate,endTime,schedule}]}` | `VALIDATION_FAILED` |
| `GET /api/v1/share-requests` | 보호 | 쿼리 `role`(requester/owner, 필수), `status*` | 200 `{items: ShareRequest[]}` | `VALIDATION_FAILED` |
| `POST /api/v1/share-requests` | 보호 | 본문 `ownerEmail`, `reason`(1~200자) | 201 ShareRequest(+`Location`) | `VALIDATION_FAILED`, `SHARE_REQUEST_SELF`, `USER_NOT_FOUND`, `SHARE_REQUEST_DUPLICATE` |
| `POST /api/v1/share-requests/{shareRequestId}/approve` | 보호(소유자) | 본문 `sharedCategoryIds`(1개 이상) | 200 ShareRequest | `VALIDATION_FAILED`, `SHARE_REQUEST_NOT_FOUND`, `CATEGORY_NOT_FOUND`, `SHARE_REQUEST_ALREADY_PROCESSED` |
| `POST /api/v1/share-requests/{shareRequestId}/reject` | 보호(소유자) | 본문 없음 | 200 ShareRequest | `SHARE_REQUEST_NOT_FOUND`, `SHARE_REQUEST_ALREADY_PROCESSED` |
| `POST /api/v1/share-requests/{shareRequestId}/cancel` | 보호(요청자) | 본문 없음 | 200 ShareRequest | `SHARE_REQUEST_NOT_FOUND`, `SHARE_REQUEST_ALREADY_PROCESSED` |
| `POST /api/v1/share-requests/{shareRequestId}/stop` | 보호(소유자) | 본문 없음 | 200 ShareRequest | `SHARE_REQUEST_NOT_FOUND`, `SHARE_REQUEST_ALREADY_PROCESSED` |
| `POST /api/v1/share-requests/{shareRequestId}/unsubscribe` | 보호(요청자) | 본문 없음 | 200 ShareRequest | `SHARE_REQUEST_NOT_FOUND`, `SHARE_REQUEST_ALREADY_PROCESSED` |
| `PUT /api/v1/share-requests/{shareRequestId}/shared-categories` | 보호(소유자) | 본문 `sharedCategoryIds`(1개 이상) | 200 ShareRequest | `VALIDATION_FAILED`, `SHARE_REQUEST_NOT_FOUND`, `CATEGORY_NOT_FOUND`, `SHARE_REQUEST_ALREADY_PROCESSED` |

- `*` 표시는 같은 키를 반복해 여러 값을 보낸다(`ownerIds=1&ownerIds=2`). 생략하면 전부.
- 세션: `{accessToken, expiresIn, tokenType, user}`. MOBILE이면 `refreshToken`도 본문에 있다.
- 일정 `progressStatus`: `NOT_STARTED`, `IN_PROGRESS`, `OVERDUE`(기한 초과 미완료), `DONE`. 공유 일정은 `isReadOnly: true`이고 `categoryId`가 `null`이다.
- 공유 상태: `REQUESTED`, `APPROVED`, `REJECTED`, `CANCELLED`, `STOPPED`, `UNSUBSCRIBED`. `sharedCategoryIds`는 소유자에게만 보인다.
- 시각은 KST(`+09:00`) ISO 8601, 날짜·시간은 KST 로컬 문자열(`YYYY-MM-DD`, `HH:mm`).
- 모르는 경로는 404 `RESOURCE_NOT_FOUND`(인증 전).

## 오류 코드

본문 형식: `{ "error": { "code": "...", "message": "...", "details": [ { "field": "...", "reason": "..." } ] } }`. `details`는 없으면 빈 배열.

| 코드 | HTTP | 의미 |
|---|---|---|
| `VALIDATION_FAILED` | 400 | 입력 검증 실패(`details`에 필드별 `reason`) |
| `SHARE_REQUEST_SELF` | 400 | 자기 자신에게 공유 요청 |
| `UNAUTHENTICATED` | 401 | 액세스 토큰 없음·만료·불량 |
| `INVALID_CREDENTIALS` | 401 | 이메일 또는 비밀번호 불일치 |
| `REFRESH_TOKEN_INVALID` | 401 | 리프레시 토큰 없음·만료·폐기·재사용 |
| `ORIGIN_NOT_ALLOWED` | 403 | 쿠키 요청의 Origin이 `APP_ORIGIN`과 다름 |
| `RESOURCE_NOT_FOUND` | 404 | 존재하지 않는 경로 |
| `SCHEDULE_NOT_FOUND` | 404 | 일정 없음 또는 접근 불가(남의 것) |
| `CATEGORY_NOT_FOUND` | 404 | 카테고리 없음 또는 남의 것 |
| `SHARE_REQUEST_NOT_FOUND` | 404 | 공유 요청 없음, 당사자·주체 아님 |
| `USER_NOT_FOUND` | 404 | 공유 요청 대상 이메일의 사용자 없음 |
| `EMAIL_ALREADY_EXISTS` | 409 | 이미 가입된 이메일 |
| `CATEGORY_NAME_DUPLICATE` | 409 | 같은 이름의 카테고리 존재 |
| `DEFAULT_CATEGORY_IMMUTABLE` | 409 | '기본' 카테고리 수정·삭제 |
| `SHARE_REQUEST_DUPLICATE` | 409 | 같은 상대에게 대기·승인 중인 요청 존재 |
| `SHARE_REQUEST_ALREADY_PROCESSED` | 409 | 이미 처리돼 허용되지 않는 상태 전이 |
| `LOGIN_LOCKED` | 429 | 로그인 연속 실패로 5분 차단 |
| `INTERNAL_ERROR` | 500 | 서버 오류(상세는 로그에만) |
| `SERVICE_UNAVAILABLE` | 503 | 데이터베이스 연결 불가(health) |

### `details[].reason` 값 (`VALIDATION_FAILED`)

| reason | 뜻 |
|---|---|
| `UNKNOWN_FIELD` | 정의되지 않은 필드(본문·쿼리 모두 엄격) |
| `REQUIRED` | 필수 값 누락 |
| `INVALID_FORMAT` | 형식 오류(날짜, 시간, id 등) |
| `INVALID_VALUE` | 허용되지 않은 값·중복·빈 수정 본문 |
| `BLANK` | 공백뿐인 문자열 |
| `TOO_SHORT`, `TOO_LONG` | 길이 한도 위반 |
| `TIME_PAIR_REQUIRED` | 시작·종료 시간은 둘 다 있거나 둘 다 없어야 함 |
| `PERIOD_END_BEFORE_START` | 종료가 시작보다 빠름 |
| `RECURRENCE_UNTIL_BEFORE_START` | 반복 종료일이 시작일보다 빠름 |
| `RECURRENCE_PERIOD_EXCEEDS_FREQUENCY` | 일정 기간이 반복 주기보다 김(매일 1일, 매주 7일 등) |
| `RANGE_INCOMPLETE` | `rangeStart`·`rangeEnd` 중 하나만 보냄(목록) |
| `RANGE_END_BEFORE_START` | `rangeEnd`가 `rangeStart`보다 빠름 |
| `RANGE_TOO_LARGE` | 캘린더 조회 범위 62일 초과 |
| `OCCURRENCE_NOT_FOUND` | move의 `occurrenceStartDate`가 실제 회차가 아님 |
| `ALL_DAY_CONVERSION_NOT_ALLOWED` | 종일 일정에 `targetStartTime`을 보냄 |
| `SHARED_CATEGORY_REQUIRED` | 승인·범위 변경 시 공유 카테고리가 0개 |

## 알려진 [가정] 요약

- 시간대는 KST 고정. DB 세션 timezone `Asia/Seoul`, 시각 비교는 KST 로컬 값끼리 하고 서버 OS 시간대에 의존하지 않는다.
- APQ-02: 공유 요청 동작과 `shared-categories`에서 당사자가 아니거나 주체가 아니면(A·제3자) 403이 아니라 404 `SHARE_REQUEST_NOT_FOUND`.
- APQ-17: 일정 완료 표시·해제 전용 경로는 없고 `PATCH /schedules/{id}`의 `completed`로 한다. 수정은 보낸 필드만 바꾸고 합친 결과 전체를 검증한다.
- APQ-18: 드래그 이동은 `move`로 시리즈의 기준 기간 전체를 날짜 차이만큼 옮긴다(반복 일정은 시리즈 기준 +N일).
- APQ-11·`isReadOnly`: 공유받은 일정은 읽기 전용이고 카테고리를 숨긴다(`categoryId: null`). 수정·삭제·이동은 404.
- APQ-14: 페이징은 일정 목록만 `limit`/`offset`. 기본 50, 최대 100, 정렬은 서버가 한다.
- APQ-16: 캘린더 조회 범위는 양끝 포함 최대 62일, 회차는 날짜 단위 겹침으로 판정.
- APQ-23: `Idempotency-Key` 없음. `POST /schedules` 재시도는 중복 생성될 수 있다.
- 성능(NFR-02): 캐시 없이 목록·캘린더 p95 1초, 그 밖 500ms 이내를 `npm run perf`로 확인한다(일정 1,000건 + 반복 일정 30건).
- 알려진 차이: 25개 엔드포인트는 swagger.yaml과 실제 라우트가 같다. 응답 필드 단위의 차이는 확인되지 않았다.
