// 성능 측정(S-15, NFR-02): 서버를 자식 프로세스로 띄우고 순차 호출한 뒤, 서버 로그 'request' 줄의 ms로 p95를 계산한다.
// 사용: npm run seed && npm run perf   (시드가 개발 DB를 TRUNCATE하므로 시드는 자동 실행하지 않는다)
// 환경 변수: PERF_N(기본 200), PERF_PORT(기본 3999), PERF_REPORT(리포트 경로, 기본 .vitest/perf-report.md). 인자 --no-recurring.
// shortcut: 동시성 1 순차 호출만 측정한다(NFR-02는 단건 응답 p95 기준), 동시 부하가 필요하면 그때 추가.
import { spawn } from 'node:child_process';
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

const N = Number(process.env.PERF_N ?? 200);
const WARMUP = 20;
const PORT = Number(process.env.PERF_PORT ?? 3999);
const OUT = process.env.PERF_REPORT ?? '.vitest/perf-report.md';
const BASE = `http://127.0.0.1:${PORT}/api/v1`;
const RECURRING = !process.argv.includes('--no-recurring');

// nearest-rank
export const p95 = (xs) => [...xs].sort((a, b) => a - b)[Math.ceil(0.95 * xs.length) - 1];
const pct = (xs, p) => [...xs].sort((a, b) => a - b)[Math.ceil(p * xs.length) - 1];
assert.equal(p95(Array.from({ length: 100 }, (_, i) => i + 1)), 95);

// ---- 서버 기동 ----
const logs = []; // { key: 'METHOD /path/:id', ms }
const server = spawn(process.execPath, ['--env-file=.env', 'src/server.ts'], {
  env: { ...process.env, PORT: String(PORT), LOG_LEVEL: 'info' },
  stdio: ['ignore', 'pipe', 'inherit'],
});
let buf = '';
let ready;
const started = new Promise((r) => (ready = r));
server.stdout.on('data', (d) => {
  buf += d;
  let i;
  while ((i = buf.indexOf('\n')) >= 0) {
    const line = buf.slice(0, i);
    buf = buf.slice(i + 1);
    try {
      const j = JSON.parse(line);
      if (j.msg === 'server started') ready();
      if (j.msg === 'request') {
        logs.push({
          key: `${j.method} ${j.path.replace('/api/v1', '').replace(/\/\d+/g, '/:id')}`,
          ms: j.ms,
        });
      }
    } catch {
      /* JSON이 아닌 줄은 무시 */
    }
  }
});
server.on('exit', (code) => {
  if (!stopping) {
    console.error(`서버가 먼저 종료됨 (code ${code})`);
    process.exit(1);
  }
});
let stopping = false;
async function stop() {
  stopping = true;
  server.kill('SIGTERM');
  await new Promise((r) => (server.exitCode !== null ? r() : server.once('exit', r)));
}

// ---- HTTP ----
let token = '';
async function call(method, path, body) {
  const t0 = performance.now();
  const res = await fetch(BASE + path, {
    method,
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  return { status: res.status, ms: performance.now() - t0, json: text ? JSON.parse(text) : null };
}
async function ok(method, path, body, expected = 200) {
  const r = await call(method, path, body);
  if (r.status !== expected)
    throw new Error(`${method} ${path} -> ${r.status} ${JSON.stringify(r.json)}`);
  return r;
}

// ---- 시나리오 실행 ----
const rows = [];
const norm = (path) => path.split('?')[0].replace(/\/\d+/g, '/:id');
async function scenario(phase, label, limit, method, pathOf, bodyOf, expected = 200, onResult) {
  const key = `${method} ${norm(pathOf(0))}`;
  const before = logs.length;
  const client = [];
  for (let i = 0; i < N; i++) {
    const r = await ok(method, pathOf(i), bodyOf?.(i), expected);
    client.push(r.ms);
    onResult?.(r, i);
  }
  // 'finish' 로그가 응답보다 늦게 올 수 있어 잠시 기다린다
  for (let w = 0; w < 50 && logs.slice(before).filter((l) => l.key === key).length < N; w++) {
    await new Promise((r) => setTimeout(r, 20));
  }
  const server_ms = logs
    .slice(before)
    .filter((l) => l.key === key)
    .map((l) => l.ms)
    .slice(WARMUP);
  const c = client.slice(WARMUP);
  assert.ok(server_ms.length > 0, `${label}: 서버 로그 줄 없음`);
  rows.push({
    phase,
    label,
    n: server_ms.length,
    p50: pct(server_ms, 0.5),
    p95: p95(server_ms),
    max: Math.max(...server_ms),
    cp95: p95(c),
    limit,
  });
}

try {
  await started;
  const login = await ok('POST', '/auth/login', {
    email: 'a@example.com',
    password: 'devpass1234',
  });
  token = login.json.accessToken;
  const aId = login.json.user.id;
  const cats = (await ok('GET', '/categories')).json;
  const defCat = (cats.items ?? cats).find((c) => c.isDefault).id;
  const shares = (await ok('GET', '/share-requests?role=requester&status=APPROVED')).json;
  const bId = (shares.items ?? shares)[0].ownerId;
  const total = (await ok('GET', '/schedules?limit=1')).json.page.totalCount;
  const owners = `ownerIds=${aId}&ownerIds=${bId}`;
  const listAndCalendar = (phase) => [
    () => scenario(phase, 'GET /schedules?limit=50', 1000, 'GET', () => '/schedules?limit=50'),
    () =>
      scenario(
        phase,
        'GET /schedules (IN_PROGRESS, end desc, limit=100)',
        1000,
        'GET',
        () => '/schedules?progressStatuses=IN_PROGRESS&sort=end&direction=desc&limit=100',
      ),
    () =>
      scenario(
        phase,
        'GET /schedules (owners A,B + range)',
        1000,
        'GET',
        () => `/schedules?${owners}&rangeStart=2026-11-01&rangeEnd=2026-12-31`,
      ),
    () =>
      scenario(
        phase,
        'GET /schedules (category, offset=500)',
        1000,
        'GET',
        () => `/schedules?categoryIds=${defCat}&offset=500&limit=100`,
      ),
    () =>
      scenario(
        phase,
        'GET /occurrences (2026-11 month)',
        1000,
        'GET',
        () => '/occurrences?rangeStart=2026-11-01&rangeEnd=2026-11-30',
      ),
    () =>
      scenario(
        phase,
        'GET /occurrences (2026-12 month, owners A,B)',
        1000,
        'GET',
        () => `/occurrences?${owners}&rangeStart=2026-12-01&rangeEnd=2026-12-31`,
      ),
  ];

  // baseline
  for (const run of listAndCalendar('baseline')) await run();
  await scenario('baseline', 'GET /health', 500, 'GET', () => '/health');
  await scenario('baseline', 'GET /categories', 500, 'GET', () => '/categories');
  await scenario(
    'baseline',
    'GET /share-requests',
    500,
    'GET',
    () => '/share-requests?role=requester',
  );
  const mk = (i) => ({
    title: `perf ${i}`,
    startDate: '2026-12-08',
    startTime: '10:00',
    endDate: '2026-12-08',
    endTime: '11:00',
    categoryId: defCat,
  });
  const created = [];
  await scenario(
    'baseline',
    'POST /schedules',
    500,
    'POST',
    () => '/schedules',
    mk,
    201,
    (r) => created.push(r.json.id),
  );
  await scenario('baseline', 'GET /schedules/:id', 500, 'GET', (i) => `/schedules/${created[i]}`);
  // 12-08 <-> 12-09 왕복(단건 이동은 시작일이 바뀌므로 매번 현재 시작일을 보낸다)
  await scenario(
    'baseline',
    'POST /schedules/:id/move',
    500,
    'POST',
    () => `/schedules/${created[0]}/move`,
    (i) => ({
      occurrenceStartDate: i % 2 ? '2026-12-09' : '2026-12-08',
      targetStartDate: i % 2 ? '2026-12-08' : '2026-12-09',
    }),
  );
  await scenario(
    'baseline',
    'DELETE /schedules/:id',
    500,
    'DELETE',
    (i) => `/schedules/${created[i]}`,
    undefined,
    204,
  );

  // 반복 일정 30건 추가(DAILY 10, WEEKLY 10, MONTHLY 10, until 없음)
  if (RECURRING) {
    const recIds = [];
    for (let i = 0; i < 30; i++) {
      const frequency = ['DAILY', 'WEEKLY', 'MONTHLY'][i % 3];
      const r = await ok(
        'POST',
        '/schedules',
        {
          title: `perf rec ${i}`,
          startDate: '2026-01-01',
          startTime: '09:00',
          endDate: '2026-01-01',
          endTime: '10:00',
          categoryId: defCat,
          recurrence: { frequency, until: null },
        },
        201,
      );
      recIds.push(r.json.id);
    }
    try {
      for (const run of listAndCalendar('with-recurring')) await run();
    } finally {
      for (const id of recIds) await call('DELETE', `/schedules/${id}`);
    }
  }

  // ---- 리포트 ----
  const fail = rows.filter((r) => r.p95 > r.limit);
  const lines = [
    '# 성능 측정 결과 (NFR-02, S-15)',
    '',
    `- 실행: ${new Date().toISOString()} / Node ${process.version} / ${process.platform} ${process.arch}`,
    `- 방식: 서버 로그 request 줄의 ms(정본), 순차 호출 n=${N}(앞 ${WARMUP}회 워밍업 제외), 일정 수(A가 보는 totalCount)=${total}`,
    `- 반복 일정 30건 추가 케이스: ${RECURRING ? '포함' : '생략'}`,
    '',
    '| 구간 | 시나리오 | n | p50(ms) | p95(ms) | max(ms) | 클라이언트 p95(ms) | 기준(ms) | 판정 |',
    '|---|---|---|---|---|---|---|---|---|',
    ...rows.map(
      (r) =>
        `| ${r.phase} | ${r.label} | ${r.n} | ${r.p50} | ${r.p95} | ${r.max} | ${r.cp95.toFixed(1)} | ${r.limit} | ${r.p95 <= r.limit ? 'PASS' : 'FAIL'} |`,
    ),
    '',
    `결과: ${fail.length === 0 ? '전체 PASS' : `FAIL ${fail.length}건`}`,
  ];
  const text = lines.join('\n') + '\n';
  console.log(text);
  mkdirSync(dirname(OUT), { recursive: true });
  writeFileSync(OUT, text);
  process.exitCode = fail.length ? 1 : 0;
} catch (err) {
  console.error(err);
  process.exitCode = 1;
} finally {
  await stop();
}
