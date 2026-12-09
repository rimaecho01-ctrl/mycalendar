# MyCalendar 기술 아키텍처 다이어그램

| 항목 | 내용 |
|---|---|
| 문서 버전 | v0.1 |
| 상태 | 초안 |
| 최종 수정일 | 2026-12-08 |
| 기준 문서 | [1-domain-definition.md](1-domain-definition.md) v0.4, [2-prd.md](2-prd.md) v0.3, [3-user-scenario.md](3-user-scenario.md) v0.2, [4-wireframes.md](4-wireframes.md) v0.3, [5-project-principle.md](5-project-principle.md) v0.1 |

### 변경 이력

| 버전 | 일자 | 작성자 | 변경 내용 |
|---|---|---|---|
| v0.1 | 2026-12-08 | system-architect (Claude) | 최초 작성. 시스템 구성도, 백엔드 레이어 구조, 시퀀스 다이어그램 4개(로그인·새로고침 복원, 토큰 갱신, 공유 승인 동시성, 캘린더 조회). |

> 표기: **[결정]** 기준 문서에서 확정된 내용 / **[가정]** 기준 문서의 미결 사항(AQ-xx 등)이나 제안을 따른 내용(확인 필요) / **[채택]** 미결 사항 권장안을 채택해 확정한 내용(PQ-xx)
>
> 이 문서는 새 규칙을 만들지 않는다(P-01). 모든 요소는 기준 문서 ID로 추적한다. API 경로 상세·DB 스키마는 각 설계 문서 몫이다(L-12, S-09).

## 1. 시스템 구성도

```mermaid
flowchart LR
    browser["브라우저 (React 19 SPA)"]
    mobile["모바일 앱 (향후)"]

    subgraph appvm["app.도메인 VM"]
        appnginx["Nginx + React 정적 빌드 (Let's Encrypt)"]
    end

    subgraph apivm["api.도메인 VM"]
        apinginx["Nginx 리버스 프록시 (Let's Encrypt, TLS 종료)"]
        node["Node.js 26 / Express (PM2 fork 1프로세스, 127.0.0.1)"]
        db[("PostgreSQL 18 (localhost)")]
    end

    backup[("DB 백업 저장소 (VM 밖, 7일 보관)")]

    browser -->|"HTTPS 정적 파일"| appnginx
    browser -->|"HTTPS /api/v1 (Bearer + refresh 쿠키)"| apinginx
    mobile -.->|"HTTPS /api/v1 (Bearer)"| apinginx
    apinginx --> node --> db
    db -.->|"pg_dump 일 1회 (cron)"| backup
```

- 컨테이너·Kubernetes 없이 VM 2대로 프론트엔드와 API를 따로 배포한다. 두 VM 모두 Nginx가 Let's Encrypt로 HTTPS를 처리한다. [결정 PRD 6장, PQ-01, S-10, NFR-03 (6)]
- 브라우저는 `app.`에서 정적 빌드를 받고 `api.`의 `/api/v1`을 직접 호출한다. CORS는 `app.` 출처 하나만 허용한다. 리프레시 쿠키를 쓰려면 두 VM이 같은 상위 도메인에 있어야 한다. [결정 PRD 5.1, S-06, P-05]
- Node는 127.0.0.1에만 바인딩하고, PostgreSQL은 같은 VM에서 localhost로만 접속한다. PM2가 비정상 종료 시 다시 띄운다. 비밀 값(JWT 키, DB 비밀번호)은 API VM 환경 변수에만 둔다. [결정 S-10, NFR-07, S-02]
- 백업은 cron으로 일 1회 `pg_dump`를 떠서 VM 밖에 7일 보관한다. 모바일 앱(점선)은 이번 범위가 아니고 같은 API 계약을 쓴다. [결정 NFR-07, S-16, NFR-10]

## 2. 백엔드 레이어 구조

```mermaid
flowchart TB
    mw["middleware: CORS, checkOrigin, authenticate (req.userId), requestLog, errorHandler"]
    routes["routes: 스키마 검증, userId 전달, 응답 변환·상태 코드"]
    service["service: 권한 확인, 트랜잭션 (withTransaction), 여러 repo 조합"]
    domain["순수 도메인 함수: progress, recurrence, period, share-status"]
    repo["repo: 파라미터 바인딩 SQL, 행과 객체 변환"]
    db[("PostgreSQL 18")]

    mw --> routes --> service
    service --> domain
    service --> repo --> db
```

- 의존 방향은 routes → service → repo / domain 한쪽뿐이다. 도메인 함수는 Express·pg·환경 변수를 import하지 않고 `now`를 인자로 받는다. 인터페이스나 DI는 두지 않는다. [결정 L-01, L-03, L-06, T-04, P-03]
- 이 레이어를 기능 모듈 4개(`auth`, `categories`, `schedules`, `share-requests`)가 각각 가진다. 모듈 사이 호출은 service → 다른 모듈의 repo(또는 service)만 허용한다. [결정 L-04, 6.3]
- 인증 미들웨어는 `req.userId`만 채운다. 가입·로그인·refresh·logout·health는 예외다. 오류는 errorHandler 한 곳에서 같은 형식으로 낸다. 오류 형식은 [가정 L-11]. [결정 S-03]
- 권한은 repo 쿼리 조건(`owner_id = 요청자`, 공유 일정은 공통 조회 함수 하나)으로 확인한다. [결정 S-04, NFR-03 (4)(5)]

## 3. 주요 흐름 (시퀀스)

비즈니스 로직이 복잡한 흐름만 그린다. 단순 CRUD는 2장 레이어 구조를 그대로 따른다.

### 3.1 로그인과 새로고침 복원

```mermaid
sequenceDiagram
    autonumber
    participant W as 브라우저 (React)
    participant A as API (auth 모듈)
    participant D as PostgreSQL

    W->>A: POST /api/v1/auth/login (이메일, 비밀번호)
    A->>D: 사용자 조회, 로그인 실패 횟수·차단 여부 확인
    alt 차단 중이거나 이메일·비밀번호 불일치
        A->>D: 실패 횟수 기록 (5회 연속이면 5분 차단)
        A-->>W: 실패 응답 (어느 값이 틀렸는지 알리지 않음)
    else 일치
        A->>D: 리프레시 토큰 해시 저장, 마지막 로그인 일시 기록
        A-->>W: 액세스 토큰 (JWT 15분) + Set-Cookie 리프레시 토큰 (HttpOnly, 웹 7일)
        W->>W: 액세스 토큰을 메모리 변수에만 보관
    end

    Note over W: 페이지 새로고침 (메모리의 액세스 토큰 사라짐)
    W->>A: 앱 시작 시 POST /api/v1/auth/refresh (쿠키 자동 전송)
    alt 리프레시 토큰 유효
        A-->>W: 새 액세스 토큰 + 새 쿠키 (3.2 회전)
        W->>W: 로그인 상태 복원, 원래 화면 표시
    else 없음·만료·폐기
        A-->>W: 401
        W->>W: 로그인 화면으로 이동 (FR-03)
    end
```

- 로그인에 성공하면 15분짜리 JWT 액세스 토큰을 메모리에만 두고, 리프레시 토큰은 DB에 해시로만 저장하고 HttpOnly 쿠키로 보낸다. localStorage·sessionStorage는 쓰지 않는다. [결정 FR-02, PRD 5.1, S-05, L-08]
- 새로고침하면 앱이 시작할 때 refresh를 먼저 호출해 로그인 상태를 되살린다. 실패하면 로그인 화면으로 보낸다. [결정 PRD 5.1 웹 새로고침, SC-02 A1, FR-03]
- 마지막 로그인 일시는 KPI 집계를 위해 기록한다. [결정 NFR-08]
- 실패 5회면 '5분간 차단 + 안내'로 하고, 실패 기록은 메모리가 아니라 DB에 둔다. [가정 AQ-05, S-07, NFR-03 (3)]

### 3.2 토큰 갱신 (회전과 재사용 탐지)

```mermaid
sequenceDiagram
    autonumber
    participant W as 브라우저 (api/client)
    participant A as API (auth 모듈)
    participant D as PostgreSQL

    W->>A: 일반 API 호출 (Bearer 액세스 토큰)
    A-->>W: 401 (액세스 토큰 만료)
    Note over W: 동시에 401을 받은 요청은 갱신 Promise 하나를 공유하고, 탭 사이에는 Web Locks로 1회만 갱신
    W->>A: POST /api/v1/auth/refresh (쿠키)
    A->>A: Origin이 app. 출처인지 확인 (아니면 거부)
    A->>D: 토큰 해시로 조회
    alt 유효한 토큰
        A->>D: 트랜잭션: 기존 토큰 폐기 + 새 토큰 해시 저장 (회전)
        A-->>W: 새 액세스 토큰 + 새 쿠키
        W->>A: 원래 요청 1회 재시도
    else 회전 직후 유예 시간 안에 직전 토큰이 다시 옴
        A-->>W: 401 (계열은 폐기하지 않음)
        W->>A: 새 쿠키로 갱신 1회 재시도
    else 폐기된 토큰 재사용 (탈취로 판단)
        A->>D: 해당 토큰 계열 전체 폐기
        A-->>W: 401
        W->>W: 로그인 화면으로 이동
    else 만료되었거나 없음
        A-->>W: 401
        W->>W: 로그인 화면으로 이동
    end
```

- 리프레시 토큰은 쓸 때마다 새로 발급하고 기존 것은 폐기한다(회전). 이미 폐기된 토큰이 다시 오면 탈취로 보고 그 계열을 모두 폐기한 뒤 재로그인을 요구한다. [결정 PRD 5.1 갱신, S-05, SC-02 E3, RK-09]
- 쿠키를 쓰는 refresh는 `Origin` 헤더가 `app.` 출처인지 확인해 CSRF를 막는다. 401 → 갱신 → 재시도는 `api/client` 한 곳에서만 처리한다. [결정 S-06, L-07, T-08]
- 탭을 여러 개 열었거나 요청이 겹칠 때 정상 사용자가 강제 로그아웃되지 않도록 클라이언트 단일 갱신(Promise 공유 + Web Locks)과 서버 유예 시간(예: 10초)을 둔다. 이 두 장치는 PRD 5.1에 아직 반영되지 않았다. [가정 AQ-01, F-01]

### 3.3 공유 요청 승인과 동시 전이 처리

```mermaid
sequenceDiagram
    autonumber
    participant A as 요청자 A 브라우저
    participant B as 소유자 B 브라우저
    participant S as share-requests service
    participant T as share-status (순수 함수)
    participant D as PostgreSQL

    B->>S: 승인 (공유할 B의 카테고리 ID 목록)
    S->>D: 요청 조회 (B가 소유자인 요청만, 아니면 404)
    S->>T: assertTransition(REQUESTED, 승인, 소유자 B)
    T-->>S: 허용
    S->>D: 카테고리가 1개 이상이고 모두 B 소유인지 확인 (BR-23)

    par B의 승인
        S->>D: BEGIN, 조건부 UPDATE status=APPROVED WHERE status=REQUESTED
    and A의 취소 (거의 동시에)
        A->>S: 취소
        S->>D: 조건부 UPDATE status=CANCELLED WHERE status=REQUESTED
    end
    Note over D: 같은 행에 대한 UPDATE는 먼저 반영된 쪽만 영향 행 1, 나중 쪽은 0

    alt 승인의 영향 행 1
        S->>D: 공유 카테고리 저장, COMMIT
        S-->>B: 200 승인 완료
        S-->>A: 409 SHARE_REQUEST_ALREADY_PROCESSED
    else 승인의 영향 행 0 (A의 취소가 먼저 반영)
        S->>D: ROLLBACK
        S-->>B: 409 SHARE_REQUEST_ALREADY_PROCESSED
        S-->>A: 200 취소 완료
    end
```

- B는 자기 카테고리를 1개 이상 골라 승인한다. 전이 규칙과 주체(A: 취소·해지, B: 승인·거절·중지)는 `share-status` 전이 표 한 곳에서 검사한다. [결정 FR-19, BR-23, 도메인 5.2, NFR-03 (5), L-01]
- 상태 반영은 `WHERE status = 현재 상태` 조건부 UPDATE로 하고, 영향 행 수로 성공을 판정한다. 승인 상태 변경과 공유 카테고리 저장은 한 트랜잭션으로 묶는다. [결정 S-09, L-05, NFR-06]
- 나중에 도착한 전이를 409 `SHARE_REQUEST_ALREADY_PROCESSED`로 응답하는 것은 [가정 AQ-03, F-12]이고, 남의 요청에 404로 응답하는 것도 [가정 AQ-04, S-04]이다. 동작별 엔드포인트로 나누는 것은 [가정 L-12]이다.
- 공유 중지(B, APPROVED → STOPPED)와 구독 해지(A, APPROVED → UNSUBSCRIBED)도 같은 패턴(전이 표 검사 + 조건부 UPDATE)이라 따로 그리지 않는다. 권한은 토큰에 넣지 않고 조회할 때마다 DB로 확인하므로, 상태가 바뀌면 A의 다음 조회부터 바로 반영된다. [결정 FR-21, BR-26, BR-27, PRD 5.1]

### 3.4 캘린더 조회 (내 일정 + 공유받은 일정)

```mermaid
sequenceDiagram
    autonumber
    participant W as 브라우저
    participant M as authenticate 미들웨어
    participant S as schedules routes/service
    participant F as 순수 함수 (recurrence, progress)
    participant D as PostgreSQL

    W->>M: GET 캘린더 조회 (보이는 기간 rangeStart~rangeEnd, Bearer)
    M->>M: JWT 검증 후 req.userId 설정 (실패 시 401)
    M->>S: 쿼리 스키마 검증 후 service 호출
    S->>D: 내 일정 조회 (owner_id = userId, 기간 겹침)
    S->>D: 공유받은 일정 공통 조회 함수 (APPROVED + 공유 카테고리 소속, 소유자 표시 이름)
    loop 각 일정
        S->>F: expandOccurrences(schedule, rangeStart, rangeEnd)
        F-->>S: 기간 안 회차 목록 (단건은 1개)
        S->>F: getProgressStatus(schedule, now)
        F-->>S: 진행 상태 (시작 전 / 진행 중 / 기한 초과 미완료 / 완료)
    end
    S-->>W: 200 회차 목록 JSON (진행 상태, 공유 일정은 소유자 표시 이름)
```

- 보이는 일정은 내 일정과, 승인 상태인 공유의 공유 카테고리에 속한 일정뿐이다. 공유받은 일정은 `share-requests` 모듈의 공통 조회 함수 하나로만 가져오고, 권한은 매 조회마다 쿼리 조건으로 확인한다. [결정 BR-03, FR-23, NFR-03 (5), S-04, RK-02]
- 반복 일정은 1건만 저장하고, 서버가 요청 기간만큼 회차를 전개해 돌려준다(목록은 1건). 진행 상태는 저장하지 않고 서버 시각(KST)으로 계산해 응답에 넣는다. 프론트엔드는 받은 값을 표시만 한다. [결정 BR-13, BR-14, BR-11, BR-35, FR-09, FR-10, NFR-04, L-09]
- 공유 일정은 모든 필드를 읽기 전용으로 보여 주고, B가 바꾼 내용은 A의 다음 조회에 반영된다(실시간 푸시 없음). [결정 BR-43, BR-24]
- 반복 전개는 P1(FR-10)이다. MVP에서는 모든 일정이 단건이라 회차가 1개다. 목표 성능은 일정 1,000건 기준 p95 1초 이내이고 캐시는 두지 않는다. 이 성능 목표는 PRD에서 [가정]이다. [NFR-02, S-15, PRD 7장]

## 4. 가정·미결 요약

| ID | 다이어그램 | 내용 | 상태 |
|---|---|---|---|
| AQ-01 | 3.2 | 동시 갱신 대책: 클라이언트 단일 갱신(Promise 공유 + Web Locks) + 서버 유예 시간 | [가정] PRD 5.1 반영 필요 |
| AQ-03 | 3.3 | 상태 전이 경합 시 나중 요청은 409 `SHARE_REQUEST_ALREADY_PROCESSED` | [가정] NFR-06 추가 필요 |
| AQ-04 | 3.3, 3.4 | 남의 리소스 접근은 404로 응답 | [가정] API 설계에서 확정 |
| AQ-05 | 3.1 | 로그인 5회 실패 시 5분 차단, 기록은 DB | [가정] |
| L-11, L-12 | 2, 3.3 | 오류 응답 형식, 동작 단위 상태 전이 엔드포인트 | [가정] 경로 상세는 API 설계 몫 |
