import type { Response } from 'supertest';
import { signUp } from '../../src/modules/auth/auth.service.ts';
import { issueAccessToken } from '../../src/modules/auth/tokens.ts';

export const TEST_PASSWORD = 'testpass1234';

export type TestUser = {
  id: number;
  email: string;
  password: string;
  displayName: string;
  accessToken: string;
};

let seq = 0;

export async function createUser(
  opts: { email?: string; password?: string; displayName?: string } = {},
): Promise<TestUser> {
  const email = opts.email ?? `user${++seq}@example.com`;
  const password = opts.password ?? TEST_PASSWORD;
  const displayName = opts.displayName ?? 'Tester';
  const session = await signUp({ email, password, displayName, clientType: 'WEB' });
  return { id: session.user.id, email, password, displayName, accessToken: session.accessToken };
}

export async function createUsersABC(): Promise<{ A: TestUser; B: TestUser; C: TestUser }> {
  const A = await createUser({ email: 'a@example.com', displayName: 'A' });
  const B = await createUser({ email: 'b@example.com', displayName: 'B' });
  const C = await createUser({ email: 'c@example.com', displayName: 'C' });
  return { A, B, C };
}

export function accessTokenFor(userId: number, now?: Date): Promise<string> {
  return issueAccessToken(userId, now);
}

export function setCookies(res: Response): string[] {
  const raw = res.headers['set-cookie'] as unknown;
  return Array.isArray(raw) ? (raw as string[]) : raw ? [String(raw)] : [];
}

/** Set-Cookie에서 refresh_token 줄을 찾는다(없으면 undefined). */
export function refreshCookieLine(res: Response): string | undefined {
  return setCookies(res).find((c) => c.startsWith('refresh_token='));
}

/** Set-Cookie의 refresh_token 값(없으면 undefined). */
export function refreshCookieValue(res: Response): string | undefined {
  return refreshCookieLine(res)?.match(/^refresh_token=([^;]*)/)?.[1];
}
