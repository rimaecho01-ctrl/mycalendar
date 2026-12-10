-- 0001 초기 스키마: docs/7-schema.sql v0.1을 옮겼다. BEGIN/COMMIT은 node-pg-migrate가 트랜잭션으로 감싸므로 뺐다.
-- 다운 마이그레이션 없음(S-12 전진만).
-- Up Migration
-- =============================================================================
-- MyCalendar 데이터베이스 스키마 (DDL)
--   대상      : PostgreSQL 18
--   기준 문서 : docs/7-erd.md v0.1
--   버전      : v0.1 (2026-12-08, Claude) 최초 작성
--   실행      : psql -d mycalendar -v ON_ERROR_STOP=1 -f 7-schema.sql
--               빈 DB에서 한 번 실행한다. 마이그레이션 도구(node-pg-migrate)를 쓰면
--               이 파일을 첫 마이그레이션 내용으로 옮긴다.
--   주의      : 글자 수 상한(BR-10/20/47)은 화면 글자 단위라 앱에서 검증한다(ERD DQ-01).
--               DB는 '공백만 입력 금지'만 검사한다.
-- =============================================================================

-- 세션 시간대 KST: timestamptz 조회 결과를 +09:00으로 돌려준다 (ERD 1.1, S-13 [가정])
DO $$
BEGIN
  EXECUTE format('ALTER DATABASE %I SET timezone TO %L', current_database(), 'Asia/Seoul');
END
$$;


-- -----------------------------------------------------------------------------
-- 2.1 users
-- -----------------------------------------------------------------------------
CREATE TABLE users (
  id                 bigint      GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  email              text        NOT NULL,
  password_hash      text        NOT NULL,
  display_name       text        NOT NULL,
  failed_login_count integer     NOT NULL DEFAULT 0,
  login_locked_until timestamptz,
  last_login_at      timestamptz,
  created_at         timestamptz NOT NULL DEFAULT now(),

  CONSTRAINT users_email_uk               UNIQUE (email),                                -- FR-01
  CONSTRAINT users_email_normalized_ck    CHECK (email = lower(btrim(email)) AND email <> ''), -- AQ-06 [가정]
  CONSTRAINT users_display_name_ck        CHECK (btrim(display_name) <> ''),             -- BR-47
  CONSTRAINT users_failed_login_count_ck  CHECK (failed_login_count >= 0)                -- AQ-05 [가정]
);

COMMENT ON TABLE  users                    IS '사용자';
COMMENT ON COLUMN users.email              IS '로그인 ID. 앞뒤 공백 제거 + 소문자 정규화 값';
COMMENT ON COLUMN users.password_hash      IS 'argon2id(대안 bcrypt) 해시. 평문 저장 금지';
COMMENT ON COLUMN users.display_name       IS '표시 이름 1~30자(앱 검증)';
COMMENT ON COLUMN users.failed_login_count IS '연속 로그인 실패 횟수. 성공 시 0';
COMMENT ON COLUMN users.login_locked_until IS '로그인 차단 해제 시각(5회 실패 시 now()+5분)';
COMMENT ON COLUMN users.last_login_at      IS '마지막 로그인 일시(KPI-03)';

-- -----------------------------------------------------------------------------
-- 2.2 categories
-- -----------------------------------------------------------------------------
CREATE TABLE categories (
  id         bigint      GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  owner_id   bigint      NOT NULL REFERENCES users (id),               -- BR-04
  name       text        NOT NULL,
  is_default boolean     NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),

  CONSTRAINT categories_name_ck     CHECK (name = btrim(name) AND name <> ''),  -- BR-47
  CONSTRAINT categories_id_owner_uk UNIQUE (id, owner_id)                       -- schedules 복합 FK 대상
);

-- 사용자 안 이름 중복 금지, 대소문자 무시 (BR-07)
CREATE UNIQUE INDEX categories_owner_name_uk ON categories (owner_id, lower(name));
-- 사용자당 기본 카테고리 1개 (BR-05)
CREATE UNIQUE INDEX categories_owner_default_uk ON categories (owner_id) WHERE is_default;

COMMENT ON TABLE  categories            IS '카테고리. 가입 시 이름 ''기본''으로 1개 생성';
COMMENT ON COLUMN categories.name       IS '이름 1~20자(앱 검증). 아이콘은 첫 글자로 계산';
COMMENT ON COLUMN categories.is_default IS '기본 카테고리 여부. 이름 변경·삭제 불가(앱 쿼리 조건)';

-- -----------------------------------------------------------------------------
-- 2.3 schedules
-- -----------------------------------------------------------------------------
CREATE TABLE schedules (
  id                   bigint      GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  owner_id             bigint      NOT NULL REFERENCES users (id),
  category_id          bigint      NOT NULL,
  title                text        NOT NULL,
  description          text,
  start_date           date        NOT NULL,
  start_time           time(0),
  end_date             date        NOT NULL,
  end_time             time(0),
  completed            boolean     NOT NULL DEFAULT false,
  recurrence_frequency text,
  recurrence_until     date,
  created_at           timestamptz NOT NULL DEFAULT now(),
  updated_at           timestamptz NOT NULL DEFAULT now(),

  -- 일정은 자기 카테고리에만 속한다. 카테고리 삭제 전 앱이 일정을 기본으로 옮긴다 (BR-04, BR-37)
  CONSTRAINT schedules_category_fk FOREIGN KEY (category_id, owner_id)
    REFERENCES categories (id, owner_id) ON DELETE RESTRICT,

  CONSTRAINT schedules_title_ck       CHECK (btrim(title) <> ''),                          -- BR-10
  CONSTRAINT schedules_time_pair_ck   CHECK ((start_time IS NULL) = (end_time IS NULL)),   -- BR-09 종일/시간 일정
  CONSTRAINT schedules_period_ck      CHECK (                                              -- BR-08 시작 <= 종료
    start_date + coalesce(start_time, '00:00'::time) <= end_date + coalesce(end_time, '00:00'::time)
  ),
  CONSTRAINT schedules_frequency_ck   CHECK (recurrence_frequency IN ('YEARLY', 'MONTHLY', 'WEEKLY', 'DAILY')), -- BR-13
  CONSTRAINT schedules_until_ck       CHECK (                                              -- BR-44
    recurrence_until IS NULL
    OR (recurrence_frequency IS NOT NULL AND recurrence_until >= start_date)
  )
);

-- 내 일정 목록·캘린더 기간 조회, 기본 정렬 (FR-11~14, BR-28)
CREATE INDEX schedules_owner_start_idx ON schedules (owner_id, start_date);
-- 공유된 일정 조회, 카테고리 삭제 시 일정 이동 (FR-23, BR-37)
CREATE INDEX schedules_category_idx ON schedules (category_id);

COMMENT ON TABLE  schedules                      IS '일정. 반복 일정도 1행, 회차는 조회 시 전개';
COMMENT ON COLUMN schedules.description          IS '설명 0~2000자(앱 검증). 비어 있으면 NULL';
COMMENT ON COLUMN schedules.start_date           IS '시작일(KST)';
COMMENT ON COLUMN schedules.start_time           IS '시작시간(KST). start_time/end_time 모두 NULL이면 종일 일정';
COMMENT ON COLUMN schedules.completed            IS '완료 표시. 반복 일정은 시리즈 전체에 1개(BR-34)';
COMMENT ON COLUMN schedules.recurrence_frequency IS '반복 주기. NULL이면 단건';
COMMENT ON COLUMN schedules.recurrence_until     IS '반복 종료일(당일 회차 포함). NULL이면 무기한';

-- -----------------------------------------------------------------------------
-- 2.4 share_requests
-- -----------------------------------------------------------------------------
CREATE TABLE share_requests (
  id           bigint      GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  requester_id bigint      NOT NULL REFERENCES users (id),
  owner_id     bigint      NOT NULL REFERENCES users (id),
  reason       text        NOT NULL,
  status       text        NOT NULL DEFAULT 'REQUESTED',
  requested_at timestamptz NOT NULL DEFAULT now(),
  decided_at   timestamptz,
  ended_at     timestamptz,

  CONSTRAINT share_requests_not_self_ck CHECK (requester_id <> owner_id),   -- BR-21
  CONSTRAINT share_requests_reason_ck   CHECK (btrim(reason) <> ''),        -- BR-20
  CONSTRAINT share_requests_status_ck   CHECK (status IN
    ('REQUESTED', 'APPROVED', 'REJECTED', 'CANCELLED', 'STOPPED', 'UNSUBSCRIBED')),
  -- 상태별 처리·종료 시각 기록 규칙 (도메인 5.2, BR-48)
  CONSTRAINT share_requests_status_time_ck CHECK (
       (status = 'REQUESTED'                              AND decided_at IS NULL     AND ended_at IS NULL)
    OR (status IN ('APPROVED', 'REJECTED', 'CANCELLED')   AND decided_at IS NOT NULL AND ended_at IS NULL)
    OR (status IN ('STOPPED', 'UNSUBSCRIBED')             AND decided_at IS NOT NULL AND ended_at IS NOT NULL)
  )
);

-- 같은 A→B 쌍에 요청됨·승인 상태 요청은 1건 (BR-22). 끝난 요청은 대상 아님 → 재요청 가능
CREATE UNIQUE INDEX share_requests_active_pair_uk
  ON share_requests (requester_id, owner_id)
  WHERE status IN ('REQUESTED', 'APPROVED');
-- 받은 요청 목록, 승인 상태 공유 목록 (FR-19, FR-20)
CREATE INDEX share_requests_owner_requested_idx ON share_requests (owner_id, requested_at);

COMMENT ON TABLE  share_requests              IS '공유 요청. 삭제하지 않고 상태로 끝낸다(BR-27)';
COMMENT ON COLUMN share_requests.requester_id IS '요청자 A(구독자)';
COMMENT ON COLUMN share_requests.owner_id     IS '소유자 B(공유 제공자)';
COMMENT ON COLUMN share_requests.reason       IS '요청 사유 1~200자(앱 검증)';
COMMENT ON COLUMN share_requests.status       IS '상태 전이는 조건부 UPDATE(WHERE status = 현재상태)로만';
COMMENT ON COLUMN share_requests.decided_at   IS '승인·거절·취소 시각';
COMMENT ON COLUMN share_requests.ended_at     IS '승인 상태에서 끝난 시각(중지·구독 해지·자동 중지)';

-- -----------------------------------------------------------------------------
-- 2.5 share_request_categories
-- -----------------------------------------------------------------------------
CREATE TABLE share_request_categories (
  share_request_id bigint      NOT NULL REFERENCES share_requests (id) ON DELETE CASCADE,
  category_id      bigint      NOT NULL REFERENCES categories (id)     ON DELETE CASCADE, -- BR-38
  created_at       timestamptz NOT NULL DEFAULT now(),

  PRIMARY KEY (share_request_id, category_id)
);

-- 카테고리 삭제 시 CASCADE 대상 탐색 (BR-38)
CREATE INDEX share_request_categories_category_idx ON share_request_categories (category_id);

COMMENT ON TABLE share_request_categories IS '공유 요청별 공유 카테고리(N:M). 카테고리는 B 소유여야 함(앱 검증, DQ-05)';

-- -----------------------------------------------------------------------------
-- 2.6 refresh_tokens
-- -----------------------------------------------------------------------------
CREATE TABLE refresh_tokens (
  id          bigint      GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id     bigint      NOT NULL REFERENCES users (id),
  family_id   uuid        NOT NULL,
  token_hash  text        NOT NULL,
  client_type text        NOT NULL,
  expires_at  timestamptz NOT NULL,
  revoked_at  timestamptz,
  created_at  timestamptz NOT NULL DEFAULT now(),

  CONSTRAINT refresh_tokens_token_hash_uk  UNIQUE (token_hash),
  CONSTRAINT refresh_tokens_client_type_ck CHECK (client_type IN ('WEB', 'MOBILE'))
);

-- 재사용 탐지 시 계열 전체 폐기 (PRD 5.1, S-05)
CREATE INDEX refresh_tokens_family_idx ON refresh_tokens (family_id);

COMMENT ON TABLE  refresh_tokens            IS '리프레시 토큰. 원문은 저장하지 않는다';
COMMENT ON COLUMN refresh_tokens.family_id  IS '회전 계열. 로그인마다 앱이 gen_random_uuid()로 새 값';
COMMENT ON COLUMN refresh_tokens.token_hash IS '256비트 무작위 토큰의 SHA-256 해시(16진수 64자) [가정]';
COMMENT ON COLUMN refresh_tokens.expires_at IS '발급 시각 + 웹 7일 / 모바일 30일';
COMMENT ON COLUMN refresh_tokens.revoked_at IS '폐기 시각(회전·로그아웃·계열 폐기). NULL이면 유효 후보';

