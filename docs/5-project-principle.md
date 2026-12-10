# MyCalendar 프로젝트 구조 설계 원칙

| 항목 | 내용 |
|---|---|
| 문서 버전 | v0.3 |
| 상태 | 초안 |
| 최종 수정일 | 2026-12-09 |
| 기준 문서 | [1-domain-definition.md](1-domain-definition.md) v0.4, [2-prd.md](2-prd.md) v0.3, [3-user-scenario.md](3-user-scenario.md) v0.2, [4-wireframes.md](4-wireframes.md) v0.3 |

### 변경 이력

| 버전 | 일자 | 작성자 | 변경 내용 |
|---|---|---|---|
| v0.3 | 2026-12-09 | Claude | 6.2 프론트 구조에 `routes.ts`(경로 상수)와 FE-04의 `components/`(앱 셸·모달·확인 다이얼로그·토스트 등)·`lib/`(KST 표시, 소유자 색) 반영. 규칙 변경 없음. |
| v0.2 | 2026-12-09 | Claude | 6.2 프론트 구조에 `api/http.ts`·`api-error.ts`·`types.ts`와 `auth/` 세부 파일 반영(FE-02에서 client↔auth 순환 의존을 피하려 분리). 규칙 변경 없음. |
| v0.1 | 2026-12-08 | system-architect (Claude) | 최초 작성. 공통·레이어·네이밍·테스트·설정/보안/운영 원칙, 프론트엔드·백엔드 디렉토리 구조, 미결·확인 사항 AQ-01~06. |

> 표기: **[결정]** 기준 문서에서 확정된 내용 / **[가정]** 이 문서가 제안하는 내용(확인 필요). BR·UC·REQ는 도메인 정의서, FR·NFR·PQ·RK는 PRD, SC·F는 사용자 시나리오, SCR·W는 와이어프레임 ID다.
>
> ID 원칙: P(공통), L(레이어), N(네이밍), T(테스트), S(설정/보안/운영), AQ(미결) ID는 폐기해도 재사용하지 않는다(폐기 시 '폐기'로 표시하고 행을 남긴다).
>
> 전제: 1인 개발, MVP 2일 [결정 PRD 6·7장]. 이 문서의 모든 원칙은 "지금 필요한 최소 구조"를 기준으로 하고, 복잡도를 늘리는 조건은 P-08에만 적는다.

## 1. 공통 최상위 원칙

| ID | 원칙 |
|---|---|
| P-01 | **문서가 규칙의 원천이다.** 코드는 BR·FR을 구현할 뿐 새 규칙을 만들지 않는다. 문서와 다르게 구현해야 하면 먼저 문서의 미결 사항에 올린다. |
| P-02 | **서버가 진실의 원천이다.** 모든 도메인 규칙·권한·검증은 백엔드에서 판정한다(NFR-03). 프론트엔드 검증은 입력 편의용이며 서버 검증을 대신하지 않는다. |
| P-03 | **가장 단순한 구조로 시작한다.** 레이어·추상화·패키지는 아래 원칙에 적힌 것만 둔다. 인터페이스, DI 컨테이너, 헥사고날, CQRS, 이벤트 소싱, 마이크로서비스는 쓰지 않는다. |
| P-04 | **유비쿼터스 언어를 코드에 그대로 쓴다.** 모델명은 도메인 정의서 2장(Schedule, Category, ShareRequest, Period, RecurrenceRule, reason 등)을 따른다(N-01). |
| P-05 | **두 앱은 독립 배포 단위다.** 프론트엔드와 백엔드는 런타임 코드를 공유하지 않고 HTTP API 계약(`/api/v1`)으로만 연결한다 [결정 PRD 6장, NFR-10]. 향후 모바일 앱도 같은 계약을 쓴다. |
| P-06 | **시간대는 KST 하나다.** 모든 일시는 Asia/Seoul로 저장·판정·표시하고, 서버·브라우저의 OS 시간대에 의존하지 않는다 [결정 BR-11, NFR-04]. |
| P-07 | **배포 경로를 먼저 연다.** Day 1 첫 작업은 두 VM에 빈 앱을 배포해 HTTPS로 통신하는 것이다(RK-05). 기능은 그 위에 쌓는다. |
| P-08 | **확장은 필요가 입증될 때만.** 아래 신호가 생기면 그때 구조를 바꾼다. (1) 서비스 파일 한 개가 300줄을 넘거나 한 모듈에 유스케이스가 섞이면 → 모듈 안에서 파일 분리. (2) 모바일 앱 개발 시작으로 타입 공유가 필요하면 → OpenAPI 명세 또는 공유 패키지(워크스페이스) 검토. (3) API 프로세스를 2개 이상 띄워야 하면 → 메모리 상태 제거(S-07)와 부하 분산 검토. (4) 알림 등 비동기 작업이 생기면 → 작업 큐 검토. |

## 2. 의존성/레이어 원칙

### 2.1 백엔드

| ID | 원칙 |
|---|---|
| L-01 | **3개 레이어 + 순수 도메인 함수.** `routes`(HTTP) → `service`(유스케이스) → `repo`(SQL). 도메인 규칙 계산은 I/O 없는 순수 함수 파일로 둔다. 레이어를 더 늘리지 않는다. |
| L-02 | **레이어 책임.** routes: 요청 스키마 검증, `userId` 꺼내기, service 호출, 응답 변환·상태 코드. service: 권한 확인, 트랜잭션, 도메인 함수 호출, 여러 repo 조합. repo: 파라미터 바인딩 SQL과 행↔객체 변환만. |
| L-03 | **의존 방향은 한 방향이다.** routes → service → repo / domain. 도메인 함수는 Express·pg·환경 변수를 import하지 않는다. repo는 HTTP(req·res)를 모른다. |
| L-04 | **기능 모듈로 묶는다.** `auth`, `categories`, `schedules`, `share-requests` 4개 모듈. 모듈 간 호출은 service → 다른 모듈의 repo(또는 service)만 허용하고 순환을 만들지 않는다. 예: 카테고리 삭제(FR-05)는 `categories.service`가 한 트랜잭션 안에서 `schedules.repo`, `share-requests.repo`를 호출한다. |
| L-05 | **트랜잭션은 service가 연다.** 여러 행을 함께 바꾸는 처리(FR-05, 승인, 공유 중지 등)는 `withTransaction(fn)` 하나로 감싼다(NFR-06). repo는 트랜잭션 클라이언트를 인자로 받는다. |
| L-06 | **추상화 대신 직접 import.** 인터페이스·DI 없이 모듈을 직접 import한다. 테스트 가능성은 실제 DB(T-05)와 `now` 인자(T-04)로 확보한다. |

### 2.2 도메인 규칙의 위치

| 규칙 | 위치 | 원칙 |
|---|---|---|
| 진행 상태(BR-11, BR-35, 도메인 5.1) | `schedules/progress` 순수 함수 `getProgressStatus(schedule, now)` | 저장하지 않는다. service가 응답을 만들 때 서버 시각으로 계산해 응답에 넣는다. 프론트엔드는 받은 값을 표시만 한다(NFR-04). |
| 반복 전개(BR-13~16, BR-44, BR-46) | `schedules/recurrence` 순수 함수 `expandOccurrences(schedule, rangeStart, rangeEnd)` | 일정 1건만 저장한다. 캘린더 조회 시 service가 요청 기간만큼 서버에서 전개해 회차를 반환한다. 목록은 1건으로 반환한다(BR-14). 기간 필터 판정(BR-28)도 같은 함수를 쓴다. |
| 공유 요청 상태 머신(도메인 5.2) | `share-requests/share-status` 전이 표 `assertTransition(status, action, actorRole)` | 허용 전이와 주체(A/B/시스템)를 한 곳의 표로 둔다. service는 이 표로 검사한 뒤 repo의 조건부 UPDATE(`WHERE status = 현재상태`)로 반영해 동시 전이를 막는다(F-12, S-09). |
| 기간·입력 형식(BR-08~10, BR-20, BR-47) | 각 모듈 `*.schema` + `schedules/period` | 형식·길이는 스키마, 시작≤종료·한쪽 시간 금지는 `period` 순수 함수. |
| 여러 행에 걸친 규칙(BR-07, BR-22, BR-37, BR-38) | service + DB 제약 | service가 검사하고, 동시 요청은 DB 고유 제약·트랜잭션이 최종 보장한다(NFR-06). |
| 접근 권한(BR-02~04, NFR-03 (4)(5)) | repo 쿼리 조건 | S-04. |

### 2.3 프론트엔드

| ID | 원칙 |
|---|---|
| L-07 | **페이지 → 기능 컴포넌트 → api 모듈.** 컴포넌트는 `fetch`를 직접 부르지 않고 `api/` 함수만 쓴다. 인증 헤더·토큰 갱신은 `api/client` 한 곳에서만 처리한다. |
| L-08 | **서버 상태와 UI 상태를 나눈다.** 서버 데이터는 쿼리 캐시 라이브러리로 관리하고, 전역 상태 라이브러리는 두지 않는다. 액세스 토큰은 인증 모듈의 메모리 변수에만 둔다 [결정 PRD 5.1]. |
| L-09 | **도메인 규칙을 복제하지 않는다.** 진행 상태·반복 전개·권한·상태 전이 판정은 서버 응답을 따른다. 화면은 응답의 상태값으로 버튼 노출만 정한다(FR-20). |

### 2.4 API 계약

| ID | 원칙 |
|---|---|
| L-10 | **화면 독립 JSON.** 모든 경로는 `/api/v1`로 시작하고, 응답은 DB 행이 아니라 응답 객체로 변환해 반환한다. 하위 호환을 깨는 변경은 새 버전 경로로 낸다 [결정 NFR-10]. |
| L-11 | **오류 형식 하나.** 오류는 `{ "error": { "code": "CATEGORY_NAME_DUPLICATE", "message": "...", "details": [...] } }` 형태와 HTTP 상태 코드로 반환한다 [가정]. 클라이언트는 `code`로 분기한다(모바일 대비). 오류 처리는 Express 오류 미들웨어 한 곳에서 한다. |
| L-12 | **상태 전이는 명시적 동작으로.** 공유 요청 상태 변경은 상태 값을 직접 쓰는 범용 수정이 아니라 동작 단위 엔드포인트(승인, 거절, 취소, 중지, 해지)로 노출한다 [가정]. 경로 상세는 API 설계 문서 몫이다. |

## 3. 코드/네이밍 원칙

| ID | 원칙 |
|---|---|
| N-01 | **도메인 용어 고정.** Schedule(Event·Task 금지), Category, ShareRequest, reason(message 금지), ownerId, requesterId, completed, sharedCategoryIds, Occurrence. 상태 값은 도메인 정의서의 대문자 이름(REQUESTED, APPROVED, REJECTED, CANCELLED, STOPPED, UNSUBSCRIBED)을 그대로 쓴다. |
| N-02 | **표기 규칙.** DB 테이블·컬럼 `snake_case`(테이블은 복수형), JS/TS 변수·함수·JSON 필드 `camelCase`, React 컴포넌트·타입 `PascalCase`, 상수 `UPPER_SNAKE_CASE`. DB↔JS 이름 변환은 repo에서만 한다. |
| N-03 | **파일 이름.** 백엔드 `<모듈>.<역할>.ts`(예: `schedules.service.ts`), 순수 함수 파일은 kebab-case(`share-status.ts`). 프론트엔드 컴포넌트 `PascalCase.tsx`, 훅 `useXxx.ts`, 그 밖은 kebab-case. |
| N-04 | **API 표기.** URL은 kebab-case 복수 명사(`/api/v1/share-requests`). 일정 기간은 도메인 Period 그대로 `startDate: "YYYY-MM-DD"`, `startTime: "HH:mm" \| null` 형식, 시각 기록(요청·처리·종료 시각)은 `+09:00` 오프셋을 붙인 ISO 8601 문자열 [가정]. |
| N-05 | **오류 코드.** `UPPER_SNAKE_CASE`, 한 번 정하면 바꾸지 않는다(모바일 호환). |
| N-06 | **함수 이름은 동사, 불리언은 is/has/can.** 예: `approveShareRequest`, `canEdit`. |
| N-07 | **스타일은 도구에 맡긴다.** ESLint + Prettier 기본 설정을 쓰고 규칙 논쟁을 하지 않는다 [가정]. |
| N-08 | **ID 추적.** 규칙을 구현한 코드에는 이유가 코드만으로 안 보일 때만 `// BR-38` 주석을 단다. 테스트 이름은 ID로 시작한다(T-02). 커밋 메시지에는 관련 FR ID를 적는다(예: `FR-05 카테고리 삭제 트랜잭션`) [가정]. |
| N-09 | **언어 선택.** 프론트엔드·백엔드 모두 TypeScript를 쓴다 [가정, AQ-02]. `any` 금지, 외부 입력 타입은 검증 스키마에서 추론한다. |

## 4. 테스트/품질 원칙

| ID | 원칙 |
|---|---|
| T-01 | **테스트 우선순위.** (1) 도메인 순수 함수 단위 테스트 (2) API 통합 테스트(권한·트랜잭션·동시성) (3) E2E는 MVP에서 SC-20, SC-21 수동 체크리스트로 대신한다 [가정]. UI 컴포넌트 단위 테스트는 두지 않는다(T-08 제외). |
| T-02 | **4.1 검증 예시 = 테스트 케이스.** 도메인 정의서 4.1의 모든 행을 그대로 테스트로 만든다. 테스트 이름은 ID로 시작한다. 예: `BR-11 미완료 종일 일정은 다음 날 00:00에 기한 초과`, `FR-17 사유 201자 거부`. |
| T-03 | **권한은 세 계정으로 검증한다.** 일정·카테고리·공유 요청 엔드포인트마다 A(구독자)·B(소유자)·C(제3자) 교차 접근 테스트를 둔다(RK-02, SC-17 E2, SC-21). |
| T-04 | **시간은 주입한다.** 도메인 함수는 `now`를 인자로 받고 내부에서 현재 시각을 읽지 않는다. 테스트 실행 시 프로세스 시간대를 UTC로 두어 OS 시간대 의존 버그를 잡는다(RK-03). |
| T-05 | **DB는 모의하지 않는다.** 통합 테스트는 실제 PostgreSQL 테스트 DB에 마이그레이션을 적용해 실행하고, 테스트 파일마다 테이블을 비운다. |
| T-06 | **동시성 테스트 최소 2개.** 같은 A→B 공유 요청 동시 2건 → 1건만 생성(BR-22), 승인과 취소 동시 → 하나만 성공(F-12). |
| T-07 | **품질 관문.** `npm run lint`와 `npm test`가 통과해야 배포한다. CI 서버는 두지 않고 배포 스크립트가 먼저 실행한다 [가정]. 커버리지 수치 목표는 두지 않는다. 기준은 "4.1 예시 전부 + FR 인수 기준마다 테스트 또는 체크리스트 항목 1개 이상"이다. |
| T-08 | **프론트엔드는 토큰 갱신만 단위 테스트한다.** `api/client`의 401 → 갱신 → 재시도, 동시 요청 시 갱신 1회(AQ-01)만 테스트한다. |

## 5. 설정/보안/운영 원칙

### 5.1 설정

| ID | 원칙 |
|---|---|
| S-01 | **설정은 환경 변수로.** `.env`는 커밋하지 않고 `.env.example`만 커밋한다. 백엔드 `config` 모듈이 시작 시 필수 값을 검증하고 없으면 즉시 종료한다. 코드 곳곳에서 `process.env`를 직접 읽지 않는다. |
| S-02 | **비밀은 API VM에만.** JWT 서명 키, DB 비밀번호는 API 서버 환경 변수에만 둔다(RK-09). 프론트엔드 빌드에는 공개 값(API 기준 URL)만 넣는다. |

### 5.2 보안

| ID | 원칙 |
|---|---|
| S-03 | **인증 미들웨어 하나.** `/api/v1` 전체에 Bearer JWT 검증을 적용하고, 예외(가입·로그인·refresh·logout·health)만 명시한다. 미들웨어는 `req.userId`만 채운다. 토큰에 권한을 넣지 않는다 [결정 PRD 5.1]. |
| S-04 | **권한은 쿼리 조건으로.** 일정·카테고리 조회·변경 SQL은 항상 `owner_id = 요청자` 조건을 포함한다. 공유된 일정 조회는 "승인 상태 + 공유 카테고리 소속" 조건을 담은 **공통 조회 함수 하나**로만 한다(NFR-03 (4)(5)). 남의 리소스 접근은 존재를 드러내지 않도록 404로 응답한다 [가정]. |
| S-05 | **리프레시 토큰.** 256비트 무작위 값, DB에는 해시만 저장, 사용 시 회전, 폐기된 토큰 재사용 시 해당 계열 전체 폐기. 웹 쿠키는 `HttpOnly; Secure; SameSite=Strict; Path=/api/v1/auth` [결정 PRD 5.1]. 모바일은 같은 엔드포인트에 본문으로 전달한다. 동시 갱신 처리는 AQ-01. |
| S-06 | **교차 출처.** CORS는 `app.` 출처 하나만 허용하고 `credentials`를 켠다(와일드카드 금지). 쿠키를 쓰는 `/auth/refresh`, `/auth/logout`은 `Origin`이 `app.` 출처인지 확인한다 [결정 PRD 5.1]. 기본 보안 헤더는 미들웨어로 일괄 적용한다 [가정]. |
| S-07 | **비밀번호·로그인 제한.** 적응형 해시(argon2id 우선, 설치 문제 시 bcrypt [가정])로만 저장한다. 5회 실패 시 5분 제한(NFR-03 (3))은 메모리가 아니라 DB에 기록해 재시작·다중 프로세스에도 유지한다 [가정, F-11은 AQ-05]. |
| S-08 | **입력은 경계에서 검증한다.** 모든 body·query·params는 routes에서 스키마로 검증하고 정의되지 않은 필드는 거부한다. SQL은 파라미터 바인딩만 쓴다. 출력은 React 기본 이스케이프에 맡기고 `dangerouslySetInnerHTML`을 쓰지 않는다(NFR-03 (7)). |
| S-09 | **DB 제약이 최종 방어선이다.** 카테고리 이름 중복(BR-07), 진행 중 요청 1건(BR-22), 외래 키는 DB 제약으로도 보장하고, 상태 전이는 조건부 UPDATE의 영향 행 수로 성공을 판정한다. 제약 상세는 DB 설계 몫이다. |

### 5.3 운영

| ID | 원칙 |
|---|---|
| S-10 | **배포 형태.** 컨테이너·Kubernetes 없이 VM 2대 [결정 PRD 6장]. API: PM2 fork 모드 1프로세스(부팅 시 자동 시작), Node는 `127.0.0.1`에만 바인딩, Nginx가 TLS 종료 후 프록시. PostgreSQL은 같은 VM의 localhost에서만 접속. 프론트엔드: Nginx가 빌드 정적 파일 제공, 없는 경로는 `index.html`로 돌린다(SPA 라우팅). 두 서버 모두 Let's Encrypt. |
| S-11 | **배포는 스크립트 하나.** API: `git pull → npm ci → lint/test → migrate → build → pm2 reload`. 프론트엔드: 빌드 산출물을 Nginx 루트로 복사. 수작업 단계를 문서에 남기지 않고 스크립트에 넣는다. |
| S-12 | **마이그레이션은 전진만.** 번호 붙은 마이그레이션 파일로만 스키마를 바꾸고, 배포 시 앱 재시작 전에 실행한다. 운영 DB 직접 수정 금지. |
| S-13 | **시간대 고정.** DB 세션 시간대를 `Asia/Seoul`로 설정하고, 코드는 날짜 처리 시 시간대를 명시한다. 일정 기간은 KST 로컬 날짜·시간 값으로, 시각 기록은 `timestamptz`로 저장한다 [가정]. 상세 스키마는 DB 설계 몫이다. |
| S-14 | **관측은 로그로.** 요청마다 JSON 한 줄(요청 ID, 메서드, 경로, 상태, 처리 ms, userId)을 stdout으로 남기고 PM2 로그 회전을 쓴다. 비밀번호·토큰·쿠키·Authorization 헤더·요청 본문(제목·설명·사유)은 기록하지 않는다. `GET /api/v1/health`는 DB 연결까지 확인한다. |
| S-15 | **성능은 측정으로.** NFR-02(목록·캘린더 p95 1초, 그 밖 p95 500ms)는 로그의 처리 ms로 확인한다. 캐시는 두지 않고, 느리면 인덱스부터 본다. |
| S-16 | **백업.** cron으로 일 1회 `pg_dump`, VM 밖 저장소에 7일 보관, 정식 공개 전 복구를 1회 시험한다 [결정 NFR-07, RK-08]. |

## 6. 디렉토리 구조

**저장소 결정 [가정]:** 단일 Git 저장소에 `frontend/`, `backend/`를 독립 폴더로 둔다(각자 `package.json`, 워크스페이스 도구 없음). 근거: 1인이 문서·두 앱을 함께 바꾸므로 저장소 하나가 가장 단순하고, 배포는 폴더 단위로 따로 하므로 분리 배포(P-05)와 충돌하지 않는다. 공유 패키지는 두지 않는다(P-08 (2)).

### 6.1 저장소 최상위

```text
mycalendar/
├── docs/            # 기준 문서(도메인·PRD·시나리오·와이어프레임·이 문서)
├── frontend/        # React 웹앱. app. 서버에 정적 파일로 배포
├── backend/         # Express API. api. 서버에 PM2로 배포
├── deploy/          # VM 운영 파일(컨테이너·k8s 파일 없음)
│   ├── nginx/       # app.conf, api.conf: TLS·프록시·SPA 설정
│   └── scripts/     # deploy-api.sh, deploy-app.sh, backup-db.sh(cron)
├── .gitignore       # .env, node_modules, dist 제외
└── README.md        # 로컬 실행·배포 방법
```

### 6.2 프론트엔드

```text
frontend/
├── index.html
├── package.json
├── vite.config.ts
├── .env.example            # VITE_API_BASE_URL 같은 공개 값만
└── src/
    ├── main.tsx            # 진입점: 라우터·쿼리 클라이언트·인증 Provider 연결
    ├── App.tsx             # 라우트 정의, 보호 라우트(FR-03)
    ├── routes.ts           # 경로 상수와 시작 화면(START_REDIRECT)
    ├── api/                # 서버 호출 전용(L-07)
    │   ├── http.ts         # fetch 1회: URL·쿼리 조립, 오류 형식 변환, 로깅(토큰·갱신을 모름)
    │   ├── client.ts       # 인증 요청 래퍼: Bearer 주입, 401 시 갱신 1회 후 재시도
    │   ├── api-error.ts    # ApiError(status, code, message, details)
    │   ├── types.ts        # 요청·응답 타입(swagger 기준)
    │   ├── auth.ts         # 가입·로그인·refresh·logout
    │   ├── categories.ts
    │   ├── schedules.ts
    │   └── share-requests.ts
    ├── auth/               # token-store(메모리 토큰·세션 상태), refresh-session(갱신 직렬화), 시작 시 복원, AuthProvider, RequireAuth
    ├── features/           # 기능별 화면과 그 화면 전용 컴포넌트·훅
    │   ├── auth/           # SCR-01 로그인, SCR-02 회원가입
    │   ├── calendar/       # SCR-05 월 뷰, SCR-06 주/일 뷰(P1), 드래그(P2)
    │   ├── schedules/      # SCR-04 목록, SCR-07 등록·수정, SCR-08 상세
    │   ├── categories/     # SCR-11 카테고리 관리
    │   └── shares/         # SCR-12~15 요청 보내기·받은 요청·보낸 요청·공유 관리
    ├── components/         # 두 기능 이상이 쓰는 공통 UI(앱 셸, 필터 패널, 상태 배지, 소유자 칩, 확인 다이얼로그, 모달)
    ├── lib/                # KST 날짜 포맷 등 UI 보조 함수(도메인 판정 금지, L-09)
    └── styles/             # 전역 CSS 변수, 브레이크포인트(NFR-01)
```

- 테스트 파일은 대상 옆에 `*.test.ts`로 둔다.
- 기능 폴더 안 구조는 필요할 때만 나눈다(처음엔 파일 몇 개로 시작).

### 6.3 백엔드

```text
backend/
├── package.json
├── ecosystem.config.cjs    # PM2 설정(fork 1프로세스, 환경 변수 파일 경로)
├── .env.example            # DATABASE_URL, JWT_SECRET, APP_ORIGIN, PORT 등 키 목록
├── migrations/             # 번호 붙은 스키마 마이그레이션(S-12)
├── src/
│   ├── server.ts           # 프로세스 시작: config 검증 후 listen(127.0.0.1)
│   ├── app.ts              # Express 조립: 미들웨어·라우터·오류 처리. 테스트는 listen 없이 이 앱을 쓴다
│   ├── config.ts           # 환경 변수 읽기·검증(S-01)
│   ├── db.ts               # 커넥션 풀, withTransaction(L-05), 세션 시간대 설정
│   ├── middleware/         # authenticate(Bearer), checkOrigin, CORS, requestLog, errorHandler
│   ├── lib/                # 공통 오류 클래스·코드(L-11), KST 시간 유틸
│   └── modules/
│       ├── auth/           # auth.routes/service/repo/schema, tokens.ts(JWT·리프레시 회전)
│       ├── categories/     # categories.routes/service/repo/schema. 삭제 트랜잭션(FR-05)
│       ├── schedules/      # schedules.routes/service/repo/schema
│       │   ├── period.ts       # 기간 규칙(BR-08, BR-09, BR-46) 순수 함수
│       │   ├── progress.ts     # 진행 상태 계산(BR-11, BR-35) 순수 함수
│       │   └── recurrence.ts   # 회차 전개·기간 겹침 판정(BR-14, BR-16, BR-28, BR-44) 순수 함수
│       └── share-requests/ # share-requests.routes/service/repo/schema, 공유 일정 조회 조건(S-04)
│           └── share-status.ts # 상태 전이 표와 주체 검사(도메인 5.2)
└── test/
    ├── helpers/            # 테스트 DB 초기화, 계정 A·B·C 생성, 토큰 발급
    └── api/                # 엔드포인트 통합 테스트(T-03, T-05, T-06)
```

- 순수 함수 단위 테스트는 대상 옆에 `*.test.ts`로 둔다(예: `progress.test.ts`).
- 사용자 정보 조회는 auth 모듈에 둔다. 별도 `users` 모듈은 기능이 늘 때 만든다.

### 6.4 라이브러리 제안 [가정]

설치 전 Node.js 26·React 19 호환 여부를 확인한다. 2일 일정에 맞춰 검증된 것만 최소로 고른다(PRD 6장 [가정]).

| 용도 | 제안 | 비고 |
|---|---|---|
| 빌드(프론트) | Vite | React 템플릿, CSS Modules 기본 지원 |
| 라우팅 | React Router | |
| 서버 상태 | TanStack Query | L-08. 다시 조회 시 공유 반영(BR-24)과 맞음 |
| 캘린더 UI | FullCalendar | 월/주/일 뷰, 드래그(P2). 서버가 전개한 회차를 그대로 넘긴다 |
| 날짜·시간대 | date-fns + date-fns 시간대 확장 | 프론트·백엔드 같은 라이브러리 |
| 입력 검증(백엔드) | zod | 스키마에서 TS 타입 추론(N-09) |
| DB 접근 | pg(node-postgres) | ORM 없이 SQL 직접 작성 |
| 마이그레이션 | node-pg-migrate | SQL 파일 기반 |
| JWT | jose 또는 jsonwebtoken | 하나만 선택 |
| 비밀번호 해시 | argon2(대안 bcrypt) | S-07 |
| HTTP 보조 | cors, cookie-parser, helmet | S-06 |
| 로그 | pino + pm2-logrotate | S-14 |
| 테스트 | Vitest(프론트·백엔드 공통) + supertest | T-01 |
| 코드 스타일 | ESLint + Prettier | N-07 |

## 7. 미결·확인 사항

| ID | 내용 | 근거 | 권장안 |
|---|---|---|---|
| AQ-01 | 리프레시 토큰 동시 갱신 시 정상 사용자가 '재사용'으로 판정돼 강제 로그아웃될 수 있다. | F-01, PRD 5.1, SC-02 | 클라이언트와 서버 양쪽으로 막는다. (1) 클라이언트: 탭 안에서는 갱신 요청을 하나의 Promise로 공유하고, 탭 사이에는 브라우저 Web Locks API로 한 번만 갱신한다. (2) 서버: 회전 직후 짧은 유예 시간(예: 10초) 안에 직전 토큰이 다시 오면 탈취로 보지 않고 계열을 폐기하지 않은 채 401로 거절한다. 클라이언트는 새 쿠키로 갱신을 한 번 더 시도한다. PRD 5.1에 유예 규칙 반영이 필요하다. |
| AQ-02 | 구현 언어(TypeScript / JavaScript)가 기준 문서에 없다. | PRD 6장 | TypeScript(N-09). 검증 스키마에서 타입을 추론해 입력 오류를 줄인다. 백엔드 실행 방식(빌드 후 실행 / Node 자체 타입 제거 기능)은 Node.js 26에서 확인 후 정한다. 2일 일정이 빠듯하면 JavaScript + JSDoc도 가능하다. |
| AQ-03 | 공유 요청 상태 전이 동시성(승인과 취소 동시)이 NFR-06 대상에 없다. | F-12, 도메인 5.2 | 조건부 UPDATE로 먼저 처리된 것만 유효, 나중 요청은 `SHARE_REQUEST_ALREADY_PROCESSED`(409)로 안내(L-12, S-09, T-06). NFR-06에 추가 필요. |
| AQ-04 | 남의 리소스 접근 시 403과 404 중 무엇을 반환할지 정해지지 않았다. | NFR-03 (4)(5), BR-03 | 404로 통일(S-04). 리소스 존재 여부가 드러나지 않는다. API 설계 문서에서 확정. |
| AQ-05 | 로그인 시도 제한이 차단인지 응답 지연인지 모호하다. | F-11, NFR-03 (3) | '5분간 로그인 차단 + 안내'로 하고, 실패 횟수·차단 해제 시각은 DB에 기록한다(S-07). |
| AQ-06 | 이메일 대소문자·공백 정규화 규칙이 없다. 가입 중복 판정과 공유 요청 대상 지정(BR-41)에 같은 규칙이 필요하다. | F-08 | 앞뒤 공백 제거 + 소문자로 정규화해 저장·비교하고, DB 고유 제약도 정규화된 값에 건다. |
