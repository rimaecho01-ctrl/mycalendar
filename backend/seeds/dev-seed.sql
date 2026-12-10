-- DB-04 개발 시드 (개발 DB 전용, 테스트 DB에는 넣지 않는다)
-- 실행: npm run seed
-- 테이블을 비우고 다시 넣으므로 몇 번을 실행해도 같은 결과가 된다(id도 1부터 다시 시작).
--
-- 계정(비밀번호는 모두 devpass1234)
--   A a@example.com  사용자 A. 기본 카테고리에 일정 1,000건(성능 확인용). B에게 '업무' 공유 요청 → 승인
--   B b@example.com  사용자 B. 기본·업무·개인 카테고리와 일정
--   C c@example.com  사용자 C. 기본 카테고리만
-- 해시는 argon2id(m=65536, t=3, p=4) PHC 문자열 상수다 [가정 PA-08]. argon2 라이브러리 기본값과 같아 로그인 검증에 쓸 수 있다.

BEGIN;

TRUNCATE share_request_categories, share_requests, refresh_tokens, schedules, categories, users
  RESTART IDENTITY;

INSERT INTO users (email, password_hash, display_name) VALUES
  ('a@example.com', '$argon2id$v=19$m=65536,t=3,p=4$ZP3OrQStSyiYzZ6wQtqFew$9+gUt8+OdTr2eLDiW1LRswWurOGYEcGo40HiY4ITeAw', '사용자A'),
  ('b@example.com', '$argon2id$v=19$m=65536,t=3,p=4$ZP3OrQStSyiYzZ6wQtqFew$9+gUt8+OdTr2eLDiW1LRswWurOGYEcGo40HiY4ITeAw', '사용자B'),
  ('c@example.com', '$argon2id$v=19$m=65536,t=3,p=4$ZP3OrQStSyiYzZ6wQtqFew$9+gUt8+OdTr2eLDiW1LRswWurOGYEcGo40HiY4ITeAw', '사용자C');

-- 가입 시 만들어지는 기본 카테고리(BR-05)
INSERT INTO categories (owner_id, name, is_default)
  SELECT id, '기본', true FROM users ORDER BY id;

INSERT INTO categories (owner_id, name)
  SELECT id, n FROM users, unnest(ARRAY['업무', '개인']) AS n
  WHERE email = 'b@example.com';

-- B의 일정: 업무 3건(시간 일정 2, 주간 반복 1), 개인 2건(종일 1, 여러 날 1)
INSERT INTO schedules (owner_id, category_id, title, description, start_date, start_time, end_date, end_time, recurrence_frequency, recurrence_until)
SELECT c.owner_id, c.id, v.title, v.descr, v.sd::date, v.st::time, v.ed::date, v.et::time, v.freq, v.until::date
FROM categories c
JOIN users u ON u.id = c.owner_id AND u.email = 'b@example.com'
JOIN (VALUES
  ('업무', '주간 회의',      '매주 월요일 팀 회의', '2026-12-07', '10:00', '2026-12-07', '11:00', 'WEEKLY', '2027-03-29'),
  ('업무', '고객사 미팅',    NULL,                   '2026-12-10', '14:00', '2026-12-10', '15:30', NULL,     NULL),
  ('업무', '분기 보고서 마감', NULL,                 '2026-12-18', '09:00', '2026-12-18', '18:00', NULL,     NULL),
  ('개인', '치과 예약',      NULL,                   '2026-12-12', NULL,    '2026-12-12', NULL,    NULL,     NULL),
  ('개인', '제주 여행',      '가족 여행',            '2026-12-24', NULL,    '2026-12-27', NULL,    NULL,     NULL)
) AS v(cat, title, descr, sd, st, ed, et, freq, until) ON v.cat = c.name;

-- A의 일정 1,000건: 2026-01-01부터 하루 3건 남짓, 시간 일정과 종일 일정을 섞는다
INSERT INTO schedules (owner_id, category_id, title, start_date, start_time, end_date, end_time, completed)
SELECT c.owner_id, c.id,
       'A 일정 ' || g,
       DATE '2026-01-01' + (g / 3),
       CASE WHEN g % 3 = 0 THEN NULL ELSE TIME '09:00' + (g % 3) * INTERVAL '2 hours' END,
       DATE '2026-01-01' + (g / 3),
       CASE WHEN g % 3 = 0 THEN NULL ELSE TIME '10:00' + (g % 3) * INTERVAL '2 hours' END,
       g % 7 = 0
FROM categories c
JOIN users u ON u.id = c.owner_id AND u.email = 'a@example.com'
CROSS JOIN generate_series(1, 1000) AS g
WHERE c.is_default;

-- A→B 공유 요청을 B가 승인, 공유 카테고리는 B의 '업무'(BR-23, BR-48)
INSERT INTO share_requests (requester_id, owner_id, reason, status, decided_at)
  SELECT a.id, b.id, '업무 일정을 같이 보고 싶습니다', 'APPROVED', now()
  FROM users a, users b
  WHERE a.email = 'a@example.com' AND b.email = 'b@example.com';

INSERT INTO share_request_categories (share_request_id, category_id)
  SELECT r.id, c.id
  FROM share_requests r
  JOIN categories c ON c.owner_id = r.owner_id AND c.name = '업무';

COMMIT;

-- 실행 계획 확인(DB-04)이 바로 맞도록 통계를 갱신한다
ANALYZE users, categories, schedules, share_requests, share_request_categories, refresh_tokens;
