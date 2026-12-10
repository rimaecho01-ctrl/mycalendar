export type Config = {
  databaseUrl: string;
  jwtSecret: string;
  appOrigin: string;
  port: number;
  logLevel: string;
  accessTokenTtlSeconds: number;
  refreshTokenTtlWebDays: number;
  refreshTokenTtlMobileDays: number;
  healthCheckUrls: { name: string; url: string }[];
  healthCheckTimeoutMs: number;
};

export class ConfigError extends Error {
  readonly keys: string[];
  constructor(keys: string[]) {
    super(`필수 환경 변수가 없거나 잘못되었습니다: ${keys.join(', ')}`);
    this.name = 'ConfigError';
    this.keys = keys;
  }
}

const LOG_LEVELS = ['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'];

function isOrigin(v: string): boolean {
  try {
    return new URL(v).origin === v;
  } catch {
    return false;
  }
}

const POSITIVE_INT = /^[1-9]\d*$/;
const HEALTH_NAME = /^[A-Za-z0-9_-]+$/;

function isHttpUrl(v: string): boolean {
  try {
    return ['http:', 'https:'].includes(new URL(v).protocol);
  } catch {
    return false;
  }
}

// `이름=URL,이름=URL`. 형식이 틀리면 null
function parseHealthUrls(text: string | undefined): { name: string; url: string }[] | null {
  if (!text) return [];
  const out: { name: string; url: string }[] = [];
  for (const part of text.split(',')) {
    const i = part.indexOf('=');
    const name = part.slice(0, i).trim();
    const url = part.slice(i + 1).trim();
    if (i < 0 || !HEALTH_NAME.test(name) || name === 'database' || !isHttpUrl(url)) return null;
    if (out.some((t) => t.name === name)) return null;
    out.push({ name, url });
  }
  return out;
}

// 값은 오류에 담지 않고 키 이름만 모은다(비밀 노출 방지)
export function parseConfig(env: Record<string, string | undefined>): Config {
  const get = (k: string) => env[k]?.trim() || undefined;
  const bad: string[] = [];

  const databaseUrl = get('DATABASE_URL');
  if (!databaseUrl) bad.push('DATABASE_URL');
  const jwtSecret = get('JWT_SECRET');
  if (!jwtSecret || jwtSecret.length < 32) bad.push('JWT_SECRET');
  const appOrigin = get('APP_ORIGIN');
  if (!appOrigin || !isOrigin(appOrigin)) bad.push('APP_ORIGIN');
  const portText = get('PORT');
  const port = portText && /^\d+$/.test(portText) ? Number(portText) : NaN;
  if (!(port >= 0 && port <= 65535)) bad.push('PORT');
  const logLevel = get('LOG_LEVEL') ?? 'info';
  if (!LOG_LEVELS.includes(logLevel)) bad.push('LOG_LEVEL');

  const posInt = (key: string, def: number): number => {
    const t = get(key);
    if (t === undefined) return def;
    if (POSITIVE_INT.test(t) && Number.isSafeInteger(Number(t))) return Number(t);
    bad.push(key);
    return def;
  };
  const accessTokenTtlSeconds = posInt('ACCESS_TOKEN_TTL_SECONDS', 900);
  const refreshTokenTtlWebDays = posInt('REFRESH_TOKEN_TTL_WEB_DAYS', 7);
  const refreshTokenTtlMobileDays = posInt('REFRESH_TOKEN_TTL_MOBILE_DAYS', 30);
  const healthCheckTimeoutMs = posInt('HEALTH_CHECK_TIMEOUT_MS', 3000);
  const healthCheckUrls = parseHealthUrls(get('HEALTH_CHECK_URLS'));
  if (!healthCheckUrls) bad.push('HEALTH_CHECK_URLS');

  if (bad.length > 0) throw new ConfigError(bad);
  return {
    databaseUrl: databaseUrl!,
    jwtSecret: jwtSecret!,
    appOrigin: appOrigin!,
    port,
    logLevel,
    accessTokenTtlSeconds,
    refreshTokenTtlWebDays,
    refreshTokenTtlMobileDays,
    healthCheckUrls: healthCheckUrls!,
    healthCheckTimeoutMs,
  };
}

export function loadConfig(env: Record<string, string | undefined> = process.env): Config {
  try {
    return parseConfig(env);
  } catch (err) {
    if (err instanceof ConfigError) {
      console.error(err.message);
      process.exit(1);
    }
    throw err;
  }
}

export const config: Config = loadConfig();
