import { logger, safeErr } from '../../lib/logger.ts';

export type CheckResult = { status: 'up' | 'down'; latencyMs?: number };
export type HealthReport = {
  status: 'ok' | 'degraded' | 'down';
  checks: Record<string, CheckResult>;
};
export type HealthDeps = {
  pingDb: () => Promise<unknown>;
  targets: { name: string; url: string }[];
  timeoutMs: number;
  fetchFn?: typeof fetch;
  nowMs?: () => number;
};

// 응답에는 이름·status·latencyMs만 담는다(공개 경로라 URL·오류 내용 금지). 실패 원인은 로그로만.
export async function runHealthChecks(deps: HealthDeps): Promise<HealthReport> {
  const {
    pingDb,
    targets,
    timeoutMs,
    fetchFn = fetch,
    nowMs = performance.now.bind(performance),
  } = deps;

  const timed = async (name: string, probe: () => Promise<void>): Promise<CheckResult> => {
    const start = nowMs();
    try {
      await probe();
      return { status: 'up', latencyMs: Math.round(nowMs() - start) };
    } catch (err) {
      logger.warn({ check: name, err: safeErr(err) }, 'health check failed');
      return { status: 'down' };
    }
  };

  const external = (url: string) => async () => {
    // 리다이렉트는 따라가지 않는다(3xx는 비정상)
    const res = await fetchFn(url, { signal: AbortSignal.timeout(timeoutMs), redirect: 'manual' });
    void res.body?.cancel().catch(() => {});
    if (res.status < 200 || res.status >= 300) throw new Error(`status ${res.status}`);
  };

  const [database, ...rest] = await Promise.all([
    timed('database', async () => void (await pingDb())),
    ...targets.map((t) => timed(t.name, external(t.url))),
  ]);
  const checks: Record<string, CheckResult> = { database };
  targets.forEach((t, i) => (checks[t.name] = rest[i]));

  const status =
    database.status === 'down' ? 'down' : rest.some((r) => r.status === 'down') ? 'degraded' : 'ok';
  return { status, checks };
}
