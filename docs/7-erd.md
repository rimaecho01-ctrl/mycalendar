# MyCalendar ERD (데이터 모델)

| 항목 | 내용 |
|---|---|
| 문서 버전 | v0.1 |
| 상태 | 초안 |
| 최종 수정일 | 2026-12-08 |
| 기준 문서 | [1-domain-definition.md](1-domain-definition.md) v0.4, [2-prd.md](2-prd.md) v0.3, [3-user-scenario.md](3-user-scenario.md) v0.2, [4-wireframes.md](4-wireframes.md) v0.3, [5-project-principle.md](5-project-principle.md) v0.1, [6-arch-diagram.md](6-arch-diagram.md) v0.1 |

### 변경 이력

| 버전 | 일자 | 작성자 | 변경 내용 |
|---|---|---|---|
| v0.1 | 2026-12-08 | database-expert (Claude) | 최초 작성. 테이블 6개 ERD, 테이블별 명세, 제약·인덱스·삭제 정책, 저장하지 않는 값, 미결·확인 사항 DQ-01~10. |

> 표기: **[결정]** 기준 문서에서 확정된 내용 / **[가정]** 기준 문서의 미결 사항(AQ-xx, F-xx 등)이나 이 문서의 제안을 따른 내용(확인 필요) / **[채택]** 미결 사항 권장안을 채택해 확정한 내용(PQ-xx)
>
> 이 문서는 새 규칙을 만들지 않는다(P-01). 모든 컬럼과 제약은 기준 문서 ID로 추적한다. BR·UC·Q는 도메인 정의서, FR·NFR·PQ는 PRD, F는 사용자 시나리오, W는 와이어프레임, P·L·N·S·AQ는 프로젝트 원칙 ID다. 이 문서의 미결 사항은 **DQ-xx**로 쓴다.
>
> 전제: PostgreSQL 18, 1인 2일 MVP [결정 PRD 6·7장]. 최소 테이블·단순 설계(P-03). ORM 없이 pg + node-pg-migrate(SQL 파일) [가정 5-project-principle 5장]. 테이블·컬럼은 `snake_case`, 테이블은 복수형 [결정 N-02]. 상태 값은 도메인 대문자 이름 그대로 [결정 N-01].

## 0. 설계 요약

| 항목 | 결정 |
|---|---|
| 테이블 | `users`, `categories`, `schedules`, `share_requests`, `share_request_categories`, `refresh_tokens` (6개) |
| 값 객체 | Period, RecurrenceRule은 별도 테이블 없이 `schedules` 컬럼으로 둔다(도메인 3장: Schedule에 합성, 반복 규칙 0..1개). |
| 식별자 | 모든 PK는 `bigint GENERATED ALWAYS AS IDENTITY` [가정]. 리프레시 토큰 계열만 `uuid`(아래 2.6). |
| 시간 | 일정 기간은 KST 로컬 `date` + `time`, 시각 기록은 `timestamptz`, DB 세션 시간대 `Asia/Seoul` [가정 S-13]. 근거는 1.1. |
| 삭제 | 일정·카테고리는 물리 삭제. 공유 요청은 삭제하지 않고 상태로 끝낸다(BR-27). 사용자는 탈퇴가 범위 밖이라 삭제하지 않는다(Q-14). 소프트 삭제 컬럼은 두지 않는다. |
| 감사 컬럼 | 모든 테이블 `created_at`, 수정되는 `categories`·`schedules`만 `updated_at`. 작성자·수정자 컬럼은 두지 않는다(소유자 컬럼으로 충분). |

## 1. 전체 ERD

```mermaid
erDiagram
    users ||--|{ categories : "소유(기본 1개 포함)"
    users ||--o{ schedules : "소유"
    categories ||--o{ schedules : "분류"
    users ||--o{ share_requests : "요청자 A"
    users ||--o{ share_requests : "소유자 B"
    share_requests ||--o{ share_request_categories : "공유 범위"
    categories ||--o{ share_request_categories : "공유 대상"
    users ||--o{ refresh_tokens : "발급"

    users {
        bigint id PK
        text email UK "로그인 ID, 공백 제거+소문자 정규화"
        text password_hash "argon2id 또는 bcrypt 해시"
        text display_name "표시 이름 1~30자"
        int failed_login_count "연속 로그인 실패 횟수"
        timestamptz login_locked_until "로그인 차단 해제 시각"
        timestamptz last_login_at "마지막 로그인 일시"
        timestamptz created_at "가입 일시"
    }
    categories {
        bigint id PK
        bigint owner_id FK "users.id"
        text name "1~20자, 소유자 안에서 대소문자 무시 유일"
        boolean is_default "기본 카테고리 여부, 사용자당 1개"
        timestamptz created_at
        timestamptz updated_at
    }
    schedules {
        bigint id PK
        bigint owner_id FK "users.id, 카테고리 소유자와 같아야 함"
        bigint category_id FK "categories.id"
        text title "제목 1~100자"
        text description "설명 0~2000자, 없으면 NULL"
        date start_date "시작일 KST"
        time start_time "시작시간, 종일이면 NULL"
        date end_date "종료일 KST"
        time end_time "종료시간, 종일이면 NULL"
        boolean completed "완료 표시, 반복은 시리즈 1개"
        text recurrence_frequency "YEARLY MONTHLY WEEKLY DAILY, 단건이면 NULL"
        date recurrence_until "반복 종료일, 무기한이면 NULL"
        timestamptz created_at
        timestamptz updated_at
    }
    share_requests {
        bigint id PK
        bigint requester_id FK "요청자 A, users.id"
        bigint owner_id FK "소유자 B, users.id"
        text reason "요청 사유 1~200자"
        text status "REQUESTED APPROVED REJECTED CANCELLED STOPPED UNSUBSCRIBED"
        timestamptz requested_at "요청 시각"
        timestamptz decided_at "승인 거절 취소 시각"
        timestamptz ended_at "승인 상태에서 끝난 시각"
    }
    share_request_categories {
        bigint share_request_id PK, FK "share_requests.id"
        bigint category_id PK, FK "categories.id, B 소유"
        timestamptz created_at
    }
    refresh_tokens {
        bigint id PK
        bigint user_id FK "users.id"
        uuid family_id "회전 계열, 로그인 1회마다 새 값"
        text token_hash UK "SHA-256 해시, 원문 저장 안 함"
        text client_type "WEB 또는 MOBILE"
        timestamptz expires_at "웹 7일 모바일 30일"
        timestamptz revoked_at "폐기 시각, 유효하면 NULL"
        timestamptz created_at "발급 시각"
    }
```

> `schedules`의 카테고리 FK는 `(category_id, owner_id) → categories(id, owner_id)` 복합 FK다(BR-04, 3.1). erDiagram 문법은 복합 FK를 따로 표시하지 못해 두 컬럼에 FK로만 표시했다.

### 1.1 날짜·시간 타입 선택 근거

| 대상 | 타입 | 근거 |
|---|---|---|
| 일정 기간(`start_date`, `start_time`, `end_date`, `end_time`) | `date` + `time`(분 단위, 시간대 없음) | (1) 도메인 Period가 시작일·시작시간(선택)·종료일·종료시간(선택)으로 정의되어 있다(도메인 3장). 컬럼을 그대로 대응시킨다. (2) **종일 일정은 시간이 없다**(BR-09). `time` 두 개를 NULL로 두면 종일, 둘 다 있으면 시간 일정이다. `timestamptz` 하나로 저장하면 종일과 '00:00 시작 일정'을 구분할 별도 플래그가 필요하다. (3) 모든 판정이 KST 단일 시간대다(BR-11, NFR-04). KST는 일광 절약 시간이 없어 로컬 날짜·시간이 언제나 같은 절대 시각을 뜻하므로 시간대 정보를 저장할 필요가 없다. (4) 기간 필터는 **날짜 단위**로 겹침을 판정하고(BR-28), 반복 전개는 달력 날짜로 계산하며 말일 대체가 있다(BR-16). 날짜 컬럼이 있으면 변환 없이 비교한다. (5) API 형식도 `startDate: "YYYY-MM-DD"`, `startTime: "HH:mm" | null`이다(N-04). [가정 S-13] |
| 종일 일정의 종료 시점 | 저장하지 않음 | 종일 일정은 '시작일 00:00 ~ 종료일 다음 날 00:00 직전'으로 본다(도메인 2장 종일 일정). 진행 상태·정렬 계산 때 `end_date + 1일 00:00`으로 해석한다. |
| 반복 종료일(`recurrence_until`) | `date` | 종료 조건은 '종료일'이며 당일 시작 회차를 포함한다(BR-44). 시각이 아니라 날짜다. |
| 시각 기록(`created_at`, `requested_at`, `decided_at`, `ended_at`, `last_login_at`, `login_locked_until`, `expires_at`, `revoked_at`) | `timestamptz` | 사건이 일어난 절대 시각이다. `now()`와 바로 비교한다(로그인 차단·토큰 만료). DB 세션 시간대를 `Asia/Seoul`로 두어 조회 결과가 `+09:00`으로 나오고, API는 오프셋을 붙인 ISO 8601로 내보낸다(S-13, N-04). |

- 진행 상태 계산 시 시작일시 = `start_date + coalesce(start_time, '00:00')`, 종료일시 = 시간 일정이면 `end_date + end_time`, 종일이면 `end_date + 1일`이다(BR-11, 5.1). 계산은 서버 도메인 함수가 KST 현재 시각(`now` 인자)으로 한다(T-04).
- `time`은 초 이하를 쓰지 않는다. 입력이 `HH:mm`이므로 앱 검증으로 보장하고 타입은 `time(0)`을 쓴다 [가정].

## 2. 테이블별 명세

NULL 열: N = NOT NULL, Y = NULL 허용. 글자 수 제한은 '화면에 보이는 글자' 단위라 DB로 정확히 셀 수 없다(3.4, DQ-01).

### 2.1 users

| 컬럼 | 타입 | NULL | 제약 | 설명 | 근거 |
|---|---|---|---|---|---|
| id | bigint | N | PK, identity | 사용자 식별자. JWT `sub`에 들어간다. | 도메인 3장, PRD 5.1 |
| email | text | N | UNIQUE, CHECK `email = lower(btrim(email))` | 로그인 ID. 앞뒤 공백 제거 + 소문자로 정규화한 값만 저장한다. 공유 요청 대상도 이 값으로 정확히 찾는다. | FR-01, BR-41, [가정 AQ-06, F-08] |
| password_hash | text | N | | 적응형 해시(argon2id 우선, bcrypt 대안). 평문 저장 금지. | NFR-03 (2), S-07 |
| display_name | text | N | CHECK `btrim(display_name) <> ''` | 표시 이름 1~30자. 중복 허용. | BR-47, FR-01, W 공통 규칙(F-12) |
| failed_login_count | integer | N | DEFAULT 0, CHECK `>= 0` | 연속 로그인 실패 횟수. 성공하면 0으로 되돌린다. | NFR-03 (3), [가정 S-07, AQ-05] |
| login_locked_until | timestamptz | Y | | 5회 연속 실패 시 `now() + 5분`. 이 시각 전에는 로그인을 거부한다. | NFR-03 (3), [가정 AQ-05] |
| last_login_at | timestamptz | Y | | 마지막 로그인 일시. 가입 후 로그인 전이면 NULL. KPI-03 집계용. | NFR-08, KPI-03 |
| created_at | timestamptz | N | DEFAULT now() | 가입 일시. KPI-01 집계용. | NFR-08, KPI-01 |

- 로그인 제한을 별도 테이블로 두지 않고 `users`에 둔 이유: 제한 기준이 '같은 이메일'(NFR-03 (3))이고 가입된 이메일만 계정이 있으므로 사용자 행에 두면 조회 1회로 끝난다. 미가입 이메일 실패는 기록하지 않는다 [가정, DQ-02].

### 2.2 categories

| 컬럼 | 타입 | NULL | 제약 | 설명 | 근거 |
|---|---|---|---|---|---|
| id | bigint | N | PK, identity | 카테고리 식별자 | 도메인 3장 |
| owner_id | bigint | N | FK → users.id | 소유자. 다른 사용자의 카테고리는 쓸 수 없다. | BR-04 |
| name | text | N | CHECK `name = btrim(name) AND name <> ''`, UNIQUE `(owner_id, lower(name))` | 이름 1~20자. 앞뒤 공백을 제거해 저장하고 대소문자를 무시해 중복을 막는다. 아이콘은 첫 글자로 계산하며 저장하지 않는다. | BR-07, BR-47, BR-19 |
| is_default | boolean | N | DEFAULT false, 부분 UNIQUE `(owner_id) WHERE is_default` | '기본' 카테고리 여부. 사용자당 정확히 1개. 가입 트랜잭션에서 `name = '기본'`으로 함께 만든다. | BR-05, BR-06, FR-01, UC-01 |
| created_at | timestamptz | N | DEFAULT now() | | |
| updated_at | timestamptz | N | DEFAULT now() | 이름 변경 시 앱이 갱신한다. | |

- 추가 제약: UNIQUE `(id, owner_id)`. `schedules`의 복합 FK 대상이다(3.1).
- '기본' 이름 예약: 기본 카테고리가 `'기본'`을 이미 쓰므로 위 이름 UNIQUE로 같은 이름의 새 카테고리가 막힌다(BR-07).

### 2.3 schedules

| 컬럼 | 타입 | NULL | 제약 | 설명 | 근거 |
|---|---|---|---|---|---|
| id | bigint | N | PK, identity | 일정 식별자. 반복 일정도 1행이다. | BR-13, REQ-22 |
| owner_id | bigint | N | FK → users.id | 소유자. 수정·삭제·완료 표시는 소유자만. 모든 쿼리에 `owner_id = 요청자` 조건(S-04). | BR-02, FR-07 |
| category_id | bigint | N | 복합 FK `(category_id, owner_id)` → categories(id, owner_id) | 소속 카테고리. 미지정 입력은 앱이 기본 카테고리 id로 채운다. 자기 카테고리만 가리킬 수 있다. | BR-04, BR-06, FR-06 |
| title | text | N | CHECK `btrim(title) <> ''` | 제목 1~100자 | BR-10 |
| description | text | Y | | 설명 0~2,000자. 비어 있으면 NULL로 저장한다 [가정]. | BR-47 |
| start_date | date | N | | 시작일(KST) | BR-08, REQ-05 |
| start_time | time(0) | Y | CHECK `(start_time IS NULL) = (end_time IS NULL)` | 시작시간. 두 시간이 모두 NULL이면 종일 일정. 한쪽만 입력 금지. | BR-09 |
| end_date | date | N | CHECK 기간 순서(아래) | 종료일(KST) | BR-08 |
| end_time | time(0) | Y | 위 CHECK | 종료시간 | BR-09 |
| completed | boolean | N | DEFAULT false | 완료 표시. 언제든 켜고 끈다. 반복 일정은 시리즈 전체에 1개. | BR-12, BR-34, FR-08 |
| recurrence_frequency | text | Y | CHECK `IN ('YEARLY','MONTHLY','WEEKLY','DAILY')` | 반복 주기. NULL이면 단건 일정. | BR-13, REQ-21 |
| recurrence_until | date | Y | CHECK `recurrence_until IS NULL OR (recurrence_frequency IS NOT NULL AND recurrence_until >= start_date)` | 반복 종료일(당일 시작 회차 포함). NULL이면 무기한. 반복 횟수는 지원하지 않는다. | BR-44 |
| created_at | timestamptz | N | DEFAULT now() | | |
| updated_at | timestamptz | N | DEFAULT now() | 수정·드래그·완료 표시 때 앱이 갱신한다. | |

- 기간 순서 CHECK(BR-08): `start_date + coalesce(start_time, '00:00') <= end_date + coalesce(end_time, '00:00')`. `date + time`은 시간대 없는 timestamp라 KST 로컬 값끼리 비교한다. 종일 일정이면 `start_date <= end_date`와 같다. 시작=종료는 허용한다("늦을 수 없다").
- 반복 기간 상한(BR-46: 매일 1일·매주 7일·매월 28일·매년 365일)은 앱에서 검증한다. CHECK로 쓸 수는 있으나 종일/시간 일정의 길이 계산이 달라 식이 길어지고 2단계(P1) 기능이라 앱 도메인 함수와 테스트로 둔다(DQ-04).
- 회차는 저장하지 않는다. 조회 시 보이는 기간에 맞춰 앱이 전개한다(BR-13, BR-14, BR-16, 4장).

### 2.4 share_requests

| 컬럼 | 타입 | NULL | 제약 | 설명 | 근거 |
|---|---|---|---|---|---|
| id | bigint | N | PK, identity | 공유 요청 식별자 | 도메인 3장 |
| requester_id | bigint | N | FK → users.id, CHECK `requester_id <> owner_id` | 요청자(A, 구독자). 자기 자신에게 요청 금지. | BR-21, UC-10 |
| owner_id | bigint | N | FK → users.id | 소유자(B, 공유 제공자) | 도메인 2장 |
| reason | text | N | CHECK `btrim(reason) <> ''` | 요청 사유 1~200자(공백·줄바꿈 포함, 화면 글자 단위). 공백만 금지. 모델명 reason(message 금지). | BR-20, N-01 |
| status | text | N | DEFAULT 'REQUESTED', CHECK `IN ('REQUESTED','APPROVED','REJECTED','CANCELLED','STOPPED','UNSUBSCRIBED')` | 저장 상태. 전이는 조건부 UPDATE(`WHERE status = 현재상태`)로만 바꾼다. | 도메인 5.2, L-04 표, S-09, AQ-03 |
| requested_at | timestamptz | N | DEFAULT now() | 요청 시각 | 도메인 3장, FR-20 |
| decided_at | timestamptz | Y | 상태-시각 CHECK(아래) | 처리 시각 = 승인·거절·취소 시각. 중지·해지 때 바꾸지 않는다. | BR-48 |
| ended_at | timestamptz | Y | 상태-시각 CHECK(아래) | 종료 시각 = 승인 상태에서 끝난 시각(중지·구독 해지·자동 중지). | BR-48, BR-38 |

- 상태-시각 CHECK(도메인 5.2 전이와 BR-48을 DB로 고정):

| status | decided_at | ended_at |
|---|---|---|
| REQUESTED | NULL | NULL |
| APPROVED, REJECTED, CANCELLED | NOT NULL | NULL |
| STOPPED, UNSUBSCRIBED | NOT NULL(승인 시각) | NOT NULL |

- 공유 카테고리 집합(`sharedCategoryIds`)은 `share_request_categories`로 정규화한다(도메인 3장 N:M 관계).

### 2.5 share_request_categories

| 컬럼 | 타입 | NULL | 제약 | 설명 | 근거 |
|---|---|---|---|---|---|
| share_request_id | bigint | N | PK(복합), FK → share_requests.id ON DELETE CASCADE | 공유 요청 | 도메인 3장 |
| category_id | bigint | N | PK(복합), FK → categories.id ON DELETE CASCADE | 공유 카테고리. B 소유여야 한다(앱 검증, DQ-05). | BR-23, BR-38 |
| created_at | timestamptz | N | DEFAULT now() | 공유 범위에 넣은 시각(승인 또는 카테고리 변경) | BR-40 |

- 행은 승인(FR-19)과 공유 카테고리 변경(FR-22) 때만 만든다. 승인 상태에서 1개 이상(BR-23, BR-40)은 행 수 조건이라 앱이 같은 트랜잭션에서 검사한다(3.4).
- 공유가 끝나도 행을 지우지 않는다. 공유된 일정 조회는 항상 `status = 'APPROVED'`를 조건으로 하므로(BR-03) 남은 행은 노출되지 않는다 [가정, DQ-08].

### 2.6 refresh_tokens

| 컬럼 | 타입 | NULL | 제약 | 설명 | 근거 |
|---|---|---|---|---|---|
| id | bigint | N | PK, identity | 토큰 행 식별자 | |
| user_id | bigint | N | FK → users.id | 토큰 주인 | PRD 5.1(사용자 ID) |
| family_id | uuid | N | DEFAULT 앱에서 지정(로그인 시 `gen_random_uuid()`) | 회전 계열. 로그인 1회 = 새 계열, 회전으로 만든 토큰은 같은 계열을 잇는다. 재사용 탐지 시 이 값으로 계열 전체를 폐기한다. | PRD 5.1 갱신, S-05, F-01 |
| token_hash | text | N | UNIQUE | 256비트 무작위 토큰의 SHA-256 해시(16진수 64자) [가정]. 원문은 저장하지 않는다. 토큰이 고엔트로피라 느린 해시가 필요 없고, UNIQUE 인덱스로 바로 찾는다. | PRD 5.1 형식, S-05 |
| client_type | text | N | CHECK `IN ('WEB','MOBILE')` | 클라이언트 종류. 만료 기간을 정한다. | PRD 5.1(클라이언트 종류), NFR-10 |
| expires_at | timestamptz | N | | 발급 시각 + 웹 7일 / 모바일 30일. 회전 때마다 새로 계산되어 사실상 유휴 만료다. | PRD 5.1 유효 기간 |
| revoked_at | timestamptz | Y | | 폐기 시각(회전·로그아웃·계열 폐기). NULL이면 유효 후보. | PRD 5.1(폐기 여부), FR-02 |
| created_at | timestamptz | N | DEFAULT now() | 발급 시각 | |

- 유효 판정: `token_hash = 해시(입력) AND revoked_at IS NULL AND expires_at > now()`.
- 회전: 한 트랜잭션에서 기존 행 `revoked_at = now()` + 같은 `family_id`로 새 행 INSERT(6-arch 3.2). 기존 행 UPDATE에 `WHERE revoked_at IS NULL`을 걸어 동시 회전 중 하나만 성공하게 한다.
- 재사용 탐지: 찾은 행의 `revoked_at`이 NULL이 아니면 탈취로 보고 `UPDATE ... SET revoked_at = now() WHERE family_id = ? AND revoked_at IS NULL`. 회전 직후 유예 시간(예: 10초) 판정은 `revoked_at`으로 한다 [가정 AQ-01].
- 액세스 토큰(JWT)은 저장하지 않는다(4장).

## 3. 주요 제약·인덱스, 삭제 정책

### 3.1 유니크·FK·CHECK 제약

| 대상 | 제약 | 지키는 규칙 | 근거 |
|---|---|---|---|
| users | UNIQUE `(email)` + CHECK 정규화 | 같은 이메일 중복 가입 금지. 정규화된 값에만 UNIQUE가 걸려 대소문자·공백 차이로 우회할 수 없다. | FR-01, [가정 AQ-06] |
| categories | UNIQUE INDEX `(owner_id, lower(name))` | 사용자 안 이름 중복 금지(대소문자 무시). 공백 제거는 CHECK `name = btrim(name)`. 동시 추가에서도 DB가 최종 보장. | BR-07, S-09, NFR-06 |
| categories | 부분 UNIQUE INDEX `(owner_id) WHERE is_default` | 사용자당 기본 카테고리 최대 1개(최소 1개는 가입 트랜잭션이 보장) | BR-05 |
| categories | UNIQUE `(id, owner_id)` | 복합 FK 대상 | BR-04 |
| schedules | FK `(category_id, owner_id)` → categories(id, owner_id) | 일정은 자기 카테고리에만 속한다. 앱 버그로 남의 카테고리를 넣어도 DB가 거부한다. | BR-04 |
| schedules | CHECK 시간 짝, 기간 순서, 반복 주기 값, 반복 종료일 | 한쪽 시간만 입력 금지, 시작 ≤ 종료, 반복 종료일 ≥ 시작일, 종료일만 있고 주기가 없는 상태 금지 | BR-08, BR-09, BR-44 |
| share_requests | CHECK `requester_id <> owner_id` | 자기 자신에게 요청 금지 | BR-21 |
| share_requests | 부분 UNIQUE INDEX `(requester_id, owner_id) WHERE status IN ('REQUESTED','APPROVED')` | 같은 A→B 쌍에 '요청됨'·'승인' 요청은 1건. 끝난 요청은 대상이 아니므로 재요청 가능. 반대 방향(B→A)은 다른 쌍이라 허용. | BR-22, BR-27, BR-25, NFR-06 |
| share_requests | CHECK 상태 값, 상태-시각 조합(2.4) | 정의된 6개 상태만, 처리·종료 시각 기록 규칙 | 도메인 5.2, BR-48 |
| share_request_categories | PK `(share_request_id, category_id)` | 같은 카테고리 중복 공유 금지 | 도메인 3장 |
| refresh_tokens | UNIQUE `(token_hash)` | 해시로 단건 조회 | PRD 5.1 |

### 3.2 인덱스와 대상 쿼리

PK·UNIQUE가 만드는 인덱스 외에 추가 인덱스는 아래 5개만 둔다. 규모는 가입자 1,000명, 사용자당 볼 수 있는 일정 1,000건 기준(NFR-02)이라 이 이상은 쓰기 비용만 늘린다. 실행 계획(EXPLAIN) 검증은 DB 구축 후 시드 데이터로 한다(S-15) [가정].

| 인덱스 | 대상 쿼리 | 근거 |
|---|---|---|
| `schedules (owner_id, start_date)` | 내 일정 목록·캘린더 기간 조회: `owner_id = :me AND start_date <= :to AND (end_date >= :from OR recurrence_frequency IS NOT NULL)`. 반복 일정은 후보로 가져와 앱이 전개·판정한다. 기본 정렬(시작일시 오름차순)에도 쓴다. | FR-11~14, BR-28, BR-29 |
| `schedules (category_id)` | 공유된 일정 조회(공유 카테고리 소속 일정), 카테고리 삭제 시 일정 이동 UPDATE, 복합 FK 검사 | FR-23, FR-05, BR-37 |
| `share_request_categories (category_id)` | 카테고리 삭제 시 CASCADE 삭제 대상 탐색 | BR-38 |
| `share_requests (owner_id, requested_at)` | 받은 요청 목록(B), 승인 상태 공유 목록 | FR-19, FR-20 |
| (추가 없음) 보낸 요청 목록 | `share_requests (requester_id, ...)`는 BR-22 부분 UNIQUE 인덱스가 활성 요청만 담는다. 끝난 요청까지 보는 보낸 목록은 사용자당 요청 수가 적어 별도 인덱스 없이 시작한다. 느리면 `(requester_id, requested_at)`을 추가한다 [가정]. | FR-20, S-15 |
| `refresh_tokens (family_id)` | 재사용 탐지 시 계열 전체 폐기 | PRD 5.1, S-05 |

공유된 일정 조회 조건(공통 조회 함수 하나, S-04)의 형태:

```sql
SELECT s.*, u.display_name AS owner_name
FROM share_requests r
JOIN share_request_categories src ON src.share_request_id = r.id
JOIN schedules s ON s.category_id = src.category_id AND s.owner_id = r.owner_id
JOIN users u ON u.id = r.owner_id
WHERE r.requester_id = :me AND r.status = 'APPROVED';
```

- `r.requester_id = :me AND r.status = 'APPROVED'`는 BR-22 부분 UNIQUE 인덱스를 탄다. `s.owner_id = r.owner_id`는 공유 카테고리가 B 소유라는 앱 검증(DQ-05)이 뚫려도 남의 일정이 섞이지 않게 하는 방어 조건이다(RK-02).

### 3.3 삭제 정책(ON DELETE)

| FK | ON DELETE | 이유 | 근거 |
|---|---|---|---|
| schedules `(category_id, owner_id)` → categories | RESTRICT | 카테고리 삭제로 일정이 사라지면 안 된다. 앱이 먼저 일정을 기본 카테고리로 옮긴 뒤 삭제한다. 옮기지 않고 지우려는 버그는 DB가 거부한다. | BR-37, Q-04 |
| share_request_categories.category_id → categories | CASCADE | 삭제된 카테고리는 모든 공유의 공유 카테고리에서 빠진다. | BR-38 |
| share_request_categories.share_request_id → share_requests | CASCADE | 공유 요청은 삭제하지 않으므로 실제로 동작하지 않는다. 운영 정리용으로만 둔다. | BR-27 |
| schedules.owner_id, categories.owner_id, share_requests.requester_id/owner_id, refresh_tokens.user_id → users | RESTRICT(기본) | 회원 탈퇴는 범위 밖이라 사용자 삭제가 없다. | Q-14 |

카테고리 삭제(FR-05)는 한 트랜잭션으로 처리한다(NFR-06).

1. 기본 카테고리는 삭제 거부(앱 검사, BR-05). 삭제 SQL에도 `AND is_default = false`를 건다.
2. `UPDATE schedules SET category_id = <기본 카테고리 id> WHERE owner_id = :me AND category_id = :id` (BR-37)
3. `DELETE FROM categories WHERE id = :id AND owner_id = :me AND is_default = false` → `share_request_categories` 행 CASCADE 삭제 (BR-38)
4. `UPDATE share_requests SET status = 'STOPPED', ended_at = now() WHERE owner_id = :me AND status = 'APPROVED' AND NOT EXISTS (SELECT 1 FROM share_request_categories WHERE share_request_id = share_requests.id)` (BR-38 자동 중지, BR-48)

- 같은 카테고리로 승인이 동시에 들어오면 승인의 `share_request_categories` INSERT가 FK 검사로 막히거나(삭제가 먼저 커밋) 삭제 트랜잭션의 CASCADE에 포함된다(승인이 먼저 커밋). 어느 쪽이든 '0개인 승인 공유'가 남지 않도록 승인 트랜잭션도 INSERT 후 행 수를 확인한다.

일정 삭제는 물리 삭제다. 반복 일정은 1행이므로 삭제하면 시리즈 전체가 사라진다(BR-15). KPI-02는 존재하는 일정만 세므로 소프트 삭제가 필요 없다.

### 3.4 DB로 지킬 수 없어 앱이 책임지는 규칙

| 규칙 | 앱 처리 | 이유 |
|---|---|---|
| 글자 수 제한(BR-10 제목 100, BR-20 사유 200, BR-47 이름 20·설명 2,000·표시 이름 30) | 서버 검증 스키마(zod)에서 앞뒤 공백 제거 후 화면 글자(grapheme) 단위로 센다. | PostgreSQL `char_length`는 코드 포인트 단위라 이모지·결합 문자를 여러 자로 센다. CHECK로 상한을 걸면 규칙상 허용되는 입력을 거부할 수 있다(DQ-01). DB는 '공백만 금지'만 검사한다. |
| 비밀번호 8~64자(NFR-03 (2)) | 해시 전에 검증 | DB에는 해시만 있다. |
| 기본 카테고리 이름 변경·삭제 금지(BR-05) | 수정·삭제 SQL에 `is_default = false` 조건 | 트리거 없이 쿼리 조건으로 충분하다(P-03). |
| 승인 시 공유 카테고리 1개 이상, 변경 후에도 1개 이상(BR-23, BR-40) | 같은 트랜잭션에서 행 수 확인 | 자식 행 수 조건은 CHECK로 표현할 수 없다. |
| 공유 카테고리는 B 소유(BR-23) | 승인·변경 시 `categories.owner_id = share_requests.owner_id` 확인, 조회는 3.2 방어 조건 | DQ-05 |
| 반복 기간 상한(BR-46), 말일 대체(BR-16), 시리즈 진행 상태(BR-35) | 도메인 함수 | 2.3 |
| 상태 전이 주체와 허용 전이(도메인 5.2) | 전이 표 + 조건부 UPDATE, 영향 행 수 0이면 409 | L-04 표, S-09, AQ-03 |
| 로그인 5회 실패 시 5분 차단(NFR-03 (3)) | 실패 시 `failed_login_count + 1`, 5 도달 시 `login_locked_until = now() + 5분`, 성공 시 0·NULL로 초기화 | [가정 AQ-05] |
| 미인증 접근 차단, 소유자 확인(BR-01~03) | 인증 미들웨어 + 모든 SQL에 `owner_id` 조건 | S-03, S-04 |

## 4. 저장하지 않는 값

| 값 | 저장하지 않는 이유 | 대신 하는 것 | 근거 |
|---|---|---|---|
| 일정 진행 상태(시작 전/진행 중/완료/기한 초과 미완료) | 시간이 지나면 저장 없이 바뀌는 파생값이다. 저장하면 매 순간 갱신해야 하고 틀린 값이 남는다. | `completed`와 KST 현재 시각으로 조회 때 계산(도메인 5.1 순서). 진행 상태 필터도 계산 후 적용. | BR-11, FR-09, 도메인 5.1 |
| 반복 일정의 발생 회차 | 회차를 저장하면 '목록 1건', '전체 수정·삭제'와 충돌하고 무기한 반복은 끝이 없다. | 일정 1행 + 반복 규칙 컬럼으로 저장하고 보이는 기간에만 전개한다. | BR-13, BR-14, BR-15, REQ-22 |
| 회차별 완료 | 완료는 시리즈 전체에 1개다. | `schedules.completed` 하나 | BR-34, Q-01 |
| 반복 일정의 시리즈 시작·종료일시 | `start_date/time`, 기간 길이, `recurrence_until`에서 계산된다. | 진행 상태·정렬 계산 때 도메인 함수가 구한다. | BR-35, BR-29 |
| 액세스 토큰(JWT) | 서명으로 자체 검증되는 15분짜리 토큰이다. 저장하지 않는 대신 권한은 매 요청 DB로 확인한다. | 클라이언트 메모리에만 존재 | PRD 5.1, S-03, RK-09 |
| 리프레시 토큰 원문 | DB가 유출돼도 토큰을 쓸 수 없게 한다. | `token_hash`만 저장 | PRD 5.1, S-05 |
| 카테고리 아이콘 | 이름의 첫 글자로 계산된다. | 화면에서 계산 | 도메인 3장, BR-19 |
| 공유 소유자 색 | 고정 8색 팔레트에서 자동 배정, 사용자 변경 불가, 같은 소유자는 항상 같은 색이어야 한다. 소유자 ID처럼 변하지 않는 값에서 결정적으로 계산하면 저장 없이 지켜진다 [가정]. | 예: 소유자 `users.id` 기반으로 팔레트 인덱스 계산 | PQ-11, PQ-12, BR-19 |
| 활성 사용자 여부 | `last_login_at`으로 계산된다. | 최근 30일 로그인 여부로 집계 | KPI-03, PQ-04 |
| 공유 카테고리 변경 이력 | 기준 문서에 요구가 없다. 현재 집합만 둔다. | `share_request_categories` 현재 행 | BR-40 |

## 5. 미결·확인 사항

| ID | 내용 | 관련 | 권장안 | 상태 |
|---|---|---|---|---|
| DQ-01 | 글자 수 제한을 DB CHECK로 걸지 않았다. 화면 글자 단위와 DB 코드 포인트 단위가 달라 정확히 맞출 수 없다. | BR-10, BR-20, BR-47 | 앱 검증만 신뢰한다. 방어선이 더 필요하면 규칙의 몇 배 수준의 느슨한 상한(예: `char_length(reason) <= 1000`)을 CHECK로 추가한다. 상한 값은 확인 필요 [가정]. | 확인 필요 |
| DQ-02 | 미가입 이메일의 로그인 실패는 기록하지 않는다. 이 때문에 미가입 이메일은 5회 실패해도 차단 안내가 나오지 않아 가입 여부가 드러날 수 있다. | NFR-03 (3), AQ-05, PQ-08 | 그대로 둔다. 가입 여부는 회원가입 중복 안내와 공유 요청 안내로 이미 드러난다(PQ-08). 막아야 하면 `login_attempts(email, failed_count, locked_until)` 테이블로 옮긴다. | 확인 필요 |
| DQ-03 | 만료·폐기된 `refresh_tokens` 행이 계속 쌓인다. 정리 방식이 기준 문서에 없다. | PRD 5.1, S-16 | 백업 cron(S-16)에 `DELETE FROM refresh_tokens WHERE expires_at < now() - interval '1 day'`를 추가한다. 1,000명 규모라 급하지 않다 [가정]. | 확인 필요 |
| DQ-04 | BR-46 반복 기간 상한, BR-23·40 공유 카테고리 1개 이상, BR-05 기본 카테고리 보호를 트리거 없이 앱으로 지킨다. | P-03, S-09 | 트리거를 쓰지 않는다. 각 규칙을 4.1 검증 예시 기반 통합 테스트로 고정한다(T-05). | 확인 필요 |
| DQ-05 | 공유 카테고리가 B 소유인지를 FK로 강제하지 않았다. 강제하려면 `share_request_categories`에 `owner_id`를 중복 저장하고 복합 FK 두 개가 필요하다. | BR-23, BR-04 | 앱 검증 + 조회 방어 조건(3.2 `s.owner_id = r.owner_id`)으로 둔다. 일정 쪽(`schedules`)만 복합 FK로 강제한다. | 확인 필요 |
| DQ-06 | 식별자를 순차 `bigint`로 해 URL에서 다른 리소스 ID를 짐작할 수 있다. | S-04, AQ-04 | 그대로 둔다. 모든 쿼리가 소유자·공유 조건을 걸고 남의 리소스는 404로 응답하므로 ID를 알아도 접근할 수 없다. | 확인 필요 |
| DQ-07 | `description`의 빈 값 표현(NULL / 빈 문자열)이 정해지지 않았다. | BR-47 | 공백 제거 후 비면 NULL로 저장하고, API는 `null`로 내보낸다. | 확인 필요 |
| DQ-08 | 공유가 끝난 뒤 `share_request_categories` 행을 남긴다. 끝난 요청의 공유 범위를 화면에 보일지는 정해지지 않았다(W-09, F-12). | BR-27, FR-20, W-09 | 행을 남긴다(이력·디버깅용, 비용 작음). 노출 여부는 API 설계에서 정한다. | 확인 필요 |
| DQ-09 | 리프레시 토큰 유예 시간(AQ-01)은 PRD 5.1에 아직 없다. `revoked_at`만으로 '회전으로 폐기'와 '로그아웃으로 폐기'를 구분하지 않는다. | AQ-01, F-01, 6-arch 3.2 | 구분하지 않는다. 로그아웃 직후 10초 안에 같은 토큰이 다시 와도 401만 내고 계열을 폐기하지 않으므로 해가 없다. PRD 5.1에 유예 규칙이 반영되면 그대로 따른다. | 확인 필요 |
| DQ-10 | `updated_at`은 트리거 없이 앱이 갱신한다. 빠뜨리면 값이 틀린다. | P-03 | repo의 UPDATE 문에 `updated_at = now()`를 항상 넣는다. 이 값을 쓰는 규칙은 아직 없어 틀려도 기능 영향은 없다. | 확인 필요 |
