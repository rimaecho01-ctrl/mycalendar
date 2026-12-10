import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { closePool, pool, query, withTransaction } from '../../src/db.ts';
import { truncateAll } from '../helpers/db.ts';

const insertUser = `INSERT INTO users (email, password_hash, display_name) VALUES ('tx@example.com', 'x', 'tx')`;
const countUsers = async () =>
  Number((await query<{ c: number }>('SELECT count(*) AS c FROM users')).rows[0].c);

beforeEach(truncateAll);
afterAll(closePool);

describe('db', () => {
  it('L-05 withTransaction 안에서 예외가 나면 롤백하고 원래 예외를 다시 던진다', async () => {
    const original = new Error('fail inside tx');
    const thrown = await withTransaction(async (client) => {
      await client.query(insertUser);
      throw original;
    }).catch((e: unknown) => e);
    expect(thrown).toBe(original);
    expect(await countUsers()).toBe(0);
  });

  it('L-05 정상 종료하면 커밋하고 fn 반환값을 돌려준다', async () => {
    const result = await withTransaction(async (client) => {
      await client.query(insertUser);
      return 'done';
    });
    expect(result).toBe('done');
    expect(await countUsers()).toBe(1);
  });

  it('L-05 예외 뒤에도 클라이언트를 반납한다', async () => {
    await expect(
      withTransaction(async (client) => {
        await client.query(insertUser);
        throw new Error('x');
      }),
    ).rejects.toThrow('x');
    expect(pool.totalCount).toBe(pool.idleCount);
    expect(pool.waitingCount).toBe(0);
  });

  it('L-05 SQL 오류(pg 오류)도 원래 예외로 다시 던지고 롤백한다', async () => {
    await expect(
      withTransaction(async (client) => {
        await client.query(insertUser);
        await client.query('SELECT * FROM no_such_table');
      }),
    ).rejects.toMatchObject({ code: '42P01' });
    expect(await countUsers()).toBe(0);
  });

  it('S-13 DB 세션 시간대는 Asia/Seoul이다', async () => {
    const r = await query<{ TimeZone: string }>('SHOW timezone');
    expect(r.rows[0].TimeZone).toBe('Asia/Seoul');
    const inTx = await withTransaction((c) => c.query<{ TimeZone: string }>('SHOW timezone'));
    expect(inTx.rows[0].TimeZone).toBe('Asia/Seoul');
  });

  it('P-06 date·time 컬럼은 문자열로 받는다', async () => {
    const r = await query<{ d: unknown; t: unknown }>(
      `SELECT '2026-12-09'::date AS d, '09:00'::time AS t`,
    );
    expect(r.rows[0].d).toBe('2026-12-09');
    expect(r.rows[0].t).toBe('09:00:00');
  });

  it('APQ-20 bigint는 number로 받는다', async () => {
    const r = await query<{ n: unknown }>('SELECT 1::bigint AS n');
    expect(r.rows[0].n).toBe(1);
  });
});
