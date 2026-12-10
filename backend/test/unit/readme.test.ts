import { readFileSync } from 'node:fs';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { closePool } from '../../src/db.ts';
import { ERRORS } from '../../src/lib/errors.ts';
import { createTestApp } from '../helpers/app.ts';
import { truncateAll } from '../helpers/db.ts';
import { createUser } from '../helpers/users.ts';

// README <-> swagger <-> 실제 라우트 일치 검증(BE-18 계획 5.2). README가 없으면 실패한다.
const read = (rel: string) => readFileSync(new URL(rel, import.meta.url), 'utf8');
const readme = read('../../README.md');
const norm = (p: string) => p.replace(/\{[^}]+\}|:[A-Za-z]+/g, ':param');

const readmeEndpoints = [
  ...new Set(
    [...readme.matchAll(/`(GET|POST|PUT|PATCH|DELETE) (\/api\/v1\/[^`\s]+)`/g)].map(
      (m) => `${m[1]} ${norm(m[2]!)}`,
    ),
  ),
];

// 의존성 없이 줄 기반으로 paths를 읽는다(yaml 패키지 없음).
function swaggerEndpoints(): string[] {
  const out: string[] = [];
  let path: string | null = null;
  for (const line of read('../../swagger.yaml').split(/\r?\n/)) {
    const p = line.match(/^ {2}(\/api\/v1\S*):\s*$/);
    if (p) path = p[1]!;
    else if (/^\S/.test(line)) path = null;
    const m = line.match(/^ {4}(get|post|put|patch|delete):\s*$/);
    if (m && path) out.push(`${m[1]!.toUpperCase()} ${norm(path)}`);
  }
  return out;
}

/** "오류 코드" 제목 아래 첫 표의 첫 열에서 백틱 UPPER_SNAKE를 모은다. */
function readmeErrorCodes(): string[] {
  const lines = readme.split(/\r?\n/);
  const start = lines.findIndex((l) => /^#+ .*오류 코드/.test(l));
  expect(start, 'README에 "오류 코드" 제목이 없다').toBeGreaterThanOrEqual(0);
  const codes: string[] = [];
  let inTable = false;
  for (const l of lines.slice(start + 1)) {
    if (/^\s*\|/.test(l)) {
      inTable = true;
      const m = l.match(/^\s*\|\s*`([A-Z][A-Z0-9_]+)`/);
      if (m) codes.push(m[1]!);
    } else if (inTable) break;
    else if (/^#{1,2} /.test(l)) break;
  }
  return codes;
}

describe('README', () => {
  beforeAll(truncateAll);
  afterAll(closePool);

  it('README 엔드포인트는 25개다', () => {
    expect(readmeEndpoints).toHaveLength(25);
  });

  it('README 엔드포인트 집합은 swagger paths와 같다', () => {
    const sw = swaggerEndpoints();
    expect(sw).toHaveLength(25);
    expect([...readmeEndpoints].sort()).toEqual([...sw].sort());
  });

  // Express 5 라우터 스택은 마운트 경로가 정규식이라 읽기 어렵다. 대신 실제로 호출해
  // notFoundHandler의 RESOURCE_NOT_FOUND가 아니면 라우트가 있는 것으로 본다.
  it('README의 모든 엔드포인트는 실제 라우트로 존재한다', async () => {
    const app = createTestApp();
    const u = await createUser();
    for (const e of readmeEndpoints) {
      const [method, path] = e.split(' ') as [string, string];
      const res = await (request(app) as unknown as Record<string, (p: string) => request.Test>)[
        method.toLowerCase()
      ]!(path.replace(/:param/g, '999999'))
        .set('Authorization', `Bearer ${u.accessToken}`)
        .send({});
      expect(res.body?.error?.code, e).not.toBe('RESOURCE_NOT_FOUND');
      expect(res.status, e).not.toBe(405);
    }
  });

  it('README 오류 코드는 ERRORS 19개와 같다', () => {
    const codes = readmeErrorCodes();
    expect(Object.keys(ERRORS)).toHaveLength(19);
    expect(codes).toEqual(Object.keys(ERRORS));
  });
});
