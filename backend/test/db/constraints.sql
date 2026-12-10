-- DB-03 DB 제약 검증 테스트 (7-erd 3.1·3.3, S-09, NFR-06)
-- 실행: npm run test:db (테스트 DB, psql -v ON_ERROR_STOP=1)
-- 전체를 한 트랜잭션으로 돌리고 마지막에 ROLLBACK해 테스트 DB에 행을 남기지 않는다.
-- 위반 케이스는 CALL pg_temp.expect_violation()이 기대 제약 이름으로 실패하는지 확인하고,
-- 기대와 다르거나 성공해 버리면 RAISE EXCEPTION으로 스크립트 전체를 실패시킨다.
-- 허용 케이스는 그냥 실행한다(실패하면 ON_ERROR_STOP으로 멈춘다).

BEGIN;

-- 앞선 실행(npm test, seed)이 남긴 행과 섞이지 않게 비운다. 같은 트랜잭션이라 ROLLBACK 때 원래 데이터가 복구된다.
TRUNCATE users RESTART IDENTITY CASCADE;

CREATE PROCEDURE pg_temp.expect_violation(label text, stmt text, expected_constraint text)
LANGUAGE plpgsql AS $$
DECLARE
  got_constraint text;
  got_state      text;
BEGIN
  BEGIN
    EXECUTE stmt;
  EXCEPTION WHEN integrity_constraint_violation THEN  -- 23xxx 전체
    GET STACKED DIAGNOSTICS got_constraint = CONSTRAINT_NAME, got_state = RETURNED_SQLSTATE;
    IF got_constraint IS DISTINCT FROM expected_constraint THEN
      RAISE EXCEPTION 'FAIL %: 기대 제약 %, 실제 % (SQLSTATE %)', label, expected_constraint, got_constraint, got_state;
    END IF;
    RAISE NOTICE 'ok   %  -> % (%)', label, got_constraint, got_state;
    RETURN;
  END;
  RAISE EXCEPTION 'FAIL %: 기대 제약 % 위반이 나야 하는데 성공했다', label, expected_constraint;
END
$$;

CREATE FUNCTION pg_temp.uid(e text) RETURNS bigint LANGUAGE sql AS
  $$ SELECT id FROM users WHERE email = e $$;
CREATE FUNCTION pg_temp.cid(e text, n text) RETURNS bigint LANGUAGE sql AS
  $$ SELECT c.id FROM categories c JOIN users u ON u.id = c.owner_id WHERE u.email = e AND c.name = n $$;

-- 픽스처: 사용자 A·B·C와 각자 기본 카테고리, B의 '업무'
INSERT INTO users (email, password_hash, display_name) VALUES
  ('a@test.local', 'x', 'A'), ('b@test.local', 'x', 'B'), ('c@test.local', 'x', 'C');
INSERT INTO categories (owner_id, name, is_default)
  SELECT id, '기본', true FROM users;
INSERT INTO categories (owner_id, name) VALUES (pg_temp.uid('b@test.local'), '업무');

-- ---------------------------------------------------------------------------
-- users
-- ---------------------------------------------------------------------------
CALL pg_temp.expect_violation('U1 이메일 대문자 저장 금지',
  $q$INSERT INTO users (email, password_hash, display_name) VALUES ('Upper@test.local', 'x', 'U')$q$,
  'users_email_normalized_ck');
CALL pg_temp.expect_violation('U2 이메일 앞뒤 공백 저장 금지',
  $q$INSERT INTO users (email, password_hash, display_name) VALUES (' d@test.local', 'x', 'D')$q$,
  'users_email_normalized_ck');
CALL pg_temp.expect_violation('U3 이메일 중복',
  $q$INSERT INTO users (email, password_hash, display_name) VALUES ('a@test.local', 'x', 'A2')$q$,
  'users_email_uk');

-- ---------------------------------------------------------------------------
-- categories
-- ---------------------------------------------------------------------------
INSERT INTO categories (owner_id, name) VALUES (pg_temp.uid('a@test.local'), 'Work');
CALL pg_temp.expect_violation('C1 이름 대소문자 무시 중복',
  $q$INSERT INTO categories (owner_id, name) VALUES (pg_temp.uid('a@test.local'), 'WORK')$q$,
  'categories_owner_name_uk');
-- 다른 사용자는 같은 이름 허용
INSERT INTO categories (owner_id, name) VALUES (pg_temp.uid('c@test.local'), 'work');
CALL pg_temp.expect_violation('C2 사용자당 기본 카테고리 2개',
  $q$INSERT INTO categories (owner_id, name, is_default) VALUES (pg_temp.uid('a@test.local'), '기본2', true)$q$,
  'categories_owner_default_uk');

-- ---------------------------------------------------------------------------
-- schedules
-- ---------------------------------------------------------------------------
CALL pg_temp.expect_violation('S1 남의 카테고리를 가리키는 일정(복합 FK)',
  $q$INSERT INTO schedules (owner_id, category_id, title, start_date, end_date)
     VALUES (pg_temp.uid('a@test.local'), pg_temp.cid('b@test.local', '업무'), 't', '2026-12-01', '2026-12-01')$q$,
  'schedules_category_fk');
CALL pg_temp.expect_violation('S2 시작시간만 입력',
  $q$INSERT INTO schedules (owner_id, category_id, title, start_date, start_time, end_date)
     VALUES (pg_temp.uid('b@test.local'), pg_temp.cid('b@test.local', '업무'), 't', '2026-12-01', '09:00', '2026-12-02')$q$,
  'schedules_time_pair_ck');
CALL pg_temp.expect_violation('S3 시작 > 종료',
  $q$INSERT INTO schedules (owner_id, category_id, title, start_date, start_time, end_date, end_time)
     VALUES (pg_temp.uid('b@test.local'), pg_temp.cid('b@test.local', '업무'), 't', '2026-12-01', '10:00', '2026-12-01', '09:59')$q$,
  'schedules_period_ck');
CALL pg_temp.expect_violation('S4 반복 종료일 < 시작일',
  $q$INSERT INTO schedules (owner_id, category_id, title, start_date, end_date, recurrence_frequency, recurrence_until)
     VALUES (pg_temp.uid('b@test.local'), pg_temp.cid('b@test.local', '업무'), 't', '2026-12-10', '2026-12-10', 'DAILY', '2026-12-09')$q$,
  'schedules_until_ck');
CALL pg_temp.expect_violation('S5 주기 없는 반복 종료일',
  $q$INSERT INTO schedules (owner_id, category_id, title, start_date, end_date, recurrence_until)
     VALUES (pg_temp.uid('b@test.local'), pg_temp.cid('b@test.local', '업무'), 't', '2026-12-10', '2026-12-10', '2026-12-31')$q$,
  'schedules_until_ck');
-- 허용: 시작 = 종료(시간 일정), 반복 종료일 = 시작일
INSERT INTO schedules (owner_id, category_id, title, start_date, start_time, end_date, end_time, recurrence_frequency, recurrence_until)
  VALUES (pg_temp.uid('b@test.local'), pg_temp.cid('b@test.local', '업무'), '허용', '2026-12-01', '09:00', '2026-12-01', '09:00', 'WEEKLY', '2026-12-01');

-- ---------------------------------------------------------------------------
-- share_requests
-- ---------------------------------------------------------------------------
CALL pg_temp.expect_violation('R1 자기 자신 공유 요청',
  $q$INSERT INTO share_requests (requester_id, owner_id, reason) VALUES (pg_temp.uid('a@test.local'), pg_temp.uid('a@test.local'), 'r')$q$,
  'share_requests_not_self_ck');
INSERT INTO share_requests (requester_id, owner_id, reason) VALUES (pg_temp.uid('a@test.local'), pg_temp.uid('b@test.local'), '첫 요청');
CALL pg_temp.expect_violation('R2 같은 A→B 진행 중 요청 2건',
  $q$INSERT INTO share_requests (requester_id, owner_id, reason) VALUES (pg_temp.uid('a@test.local'), pg_temp.uid('b@test.local'), 'r')$q$,
  'share_requests_active_pair_uk');
-- 허용: 반대 방향 B→A
INSERT INTO share_requests (requester_id, owner_id, reason) VALUES (pg_temp.uid('b@test.local'), pg_temp.uid('a@test.local'), '반대 방향');
CALL pg_temp.expect_violation('R3 상태-시각 조합 위반(승인인데 decided_at 없음)',
  $q$UPDATE share_requests SET status = 'APPROVED' WHERE requester_id = pg_temp.uid('a@test.local') AND status = 'REQUESTED'$q$,
  'share_requests_status_time_ck');
CALL pg_temp.expect_violation('R4 상태-시각 조합 위반(중지인데 ended_at 없음)',
  $q$UPDATE share_requests SET status = 'STOPPED', decided_at = now() WHERE requester_id = pg_temp.uid('a@test.local') AND status = 'REQUESTED'$q$,
  'share_requests_status_time_ck');
CALL pg_temp.expect_violation('R5 정의되지 않은 상태 값',
  $q$UPDATE share_requests SET status = 'DONE' WHERE requester_id = pg_temp.uid('a@test.local') AND status = 'REQUESTED'$q$,
  'share_requests_status_ck');
-- 허용: 첫 요청을 거절로 끝낸 뒤 같은 A→B 재요청
UPDATE share_requests SET status = 'REJECTED', decided_at = now()
  WHERE requester_id = pg_temp.uid('a@test.local') AND status = 'REQUESTED';
INSERT INTO share_requests (requester_id, owner_id, reason) VALUES (pg_temp.uid('a@test.local'), pg_temp.uid('b@test.local'), '재요청');

-- ---------------------------------------------------------------------------
-- 삭제 정책(3.3)
-- ---------------------------------------------------------------------------
-- 재요청을 승인하고 B의 '업무'를 공유 카테고리로 건다
UPDATE share_requests SET status = 'APPROVED', decided_at = now()
  WHERE requester_id = pg_temp.uid('a@test.local') AND status = 'REQUESTED';
INSERT INTO share_request_categories (share_request_id, category_id)
  SELECT id, pg_temp.cid('b@test.local', '업무') FROM share_requests
  WHERE requester_id = pg_temp.uid('a@test.local') AND status = 'APPROVED';

CALL pg_temp.expect_violation('D1 일정이 남은 카테고리 삭제 거부(RESTRICT)',
  $q$DELETE FROM categories WHERE id = pg_temp.cid('b@test.local', '업무')$q$,
  'schedules_category_fk');

-- 앱 순서대로 일정을 기본 카테고리로 옮긴 뒤 삭제하면 share_request_categories가 CASCADE로 지워진다
UPDATE schedules SET category_id = pg_temp.cid('b@test.local', '기본')
  WHERE owner_id = pg_temp.uid('b@test.local') AND category_id = pg_temp.cid('b@test.local', '업무');
DO $$
DECLARE
  cat bigint := pg_temp.cid('b@test.local', '업무');
BEGIN
  DELETE FROM categories WHERE id = cat AND is_default = false;
  IF EXISTS (SELECT 1 FROM share_request_categories WHERE category_id = cat) THEN
    RAISE EXCEPTION 'FAIL D2: 카테고리 삭제 후 share_request_categories 행이 남았다';
  END IF;
  RAISE NOTICE 'ok   D2 카테고리 삭제 시 share_request_categories CASCADE';
END
$$;

-- ---------------------------------------------------------------------------
-- refresh_tokens
-- ---------------------------------------------------------------------------
INSERT INTO refresh_tokens (user_id, family_id, token_hash, client_type, expires_at)
  VALUES (pg_temp.uid('a@test.local'), gen_random_uuid(), repeat('a', 64), 'WEB', now() + interval '7 days');
CALL pg_temp.expect_violation('T1 토큰 해시 중복',
  $q$INSERT INTO refresh_tokens (user_id, family_id, token_hash, client_type, expires_at)
     VALUES (pg_temp.uid('b@test.local'), gen_random_uuid(), repeat('a', 64), 'MOBILE', now() + interval '30 days')$q$,
  'refresh_tokens_token_hash_uk');
CALL pg_temp.expect_violation('T2 client_type 값',
  $q$INSERT INTO refresh_tokens (user_id, family_id, token_hash, client_type, expires_at)
     VALUES (pg_temp.uid('a@test.local'), gen_random_uuid(), repeat('b', 64), 'DESKTOP', now() + interval '7 days')$q$,
  'refresh_tokens_client_type_ck');

\echo 'DB 제약 검증 통과'
ROLLBACK;
