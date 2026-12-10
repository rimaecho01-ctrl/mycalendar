import pg from 'pg';
import { config } from './config.ts';
import { logger, safeErr } from './lib/logger.ts';

pg.types.setTypeParser(1082, (v) => v); // date
pg.types.setTypeParser(1083, (v) => v); // time
// int8 -> number. 이 앱의 id·count는 안전 정수 범위 안이라 BigInt 없이 number로 충분하다. [가정 APQ-20]
pg.types.setTypeParser(20, (v) => {
  const n = Number(v);
  if (!Number.isSafeInteger(n)) throw new RangeError(`int8 out of safe integer range: ${v}`);
  return n;
});

export const pool = new pg.Pool({
  connectionString: config.databaseUrl,
  options: '-c timezone=Asia/Seoul',
  connectionTimeoutMillis: 5000,
});

pool.on('error', (err) => {
  logger.error({ err: safeErr(err) }, 'idle db client error');
});

export type Queryable = pg.Pool | pg.PoolClient;

export function query<R extends pg.QueryResultRow = pg.QueryResultRow>(
  text: string,
  params?: unknown[],
): Promise<pg.QueryResult<R>> {
  return pool.query<R>(text, params);
}

export async function withTransaction<T>(fn: (client: pg.PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    logger.warn({ err: safeErr(err) }, 'transaction rolled back');
    throw err;
  } finally {
    client.release();
  }
}

export function closePool(): Promise<void> {
  return pool.end();
}
