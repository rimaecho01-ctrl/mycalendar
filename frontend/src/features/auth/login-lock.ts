export const LOGIN_MAX_FAILURES = 5;
export const LOGIN_LOCK_MS = 5 * 60_000;

// 서버 값이 미래이면 5분 상한으로 따르고, 없거나 파싱 실패·과거면 now + 5분.
export function lockedUntilFrom(
  error: { details: readonly { lockedUntil?: string }[] },
  now: number,
): number {
  const raw = error.details[0]?.lockedUntil;
  const parsed = raw === undefined ? NaN : Date.parse(raw);
  if (Number.isFinite(parsed) && parsed > now) return Math.min(parsed, now + LOGIN_LOCK_MS);
  return now + LOGIN_LOCK_MS;
}
