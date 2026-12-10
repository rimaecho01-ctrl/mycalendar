import pino from 'pino';
import { config } from '../config.ts';

export const logger = pino({ level: config.logLevel, timestamp: pino.stdTimeFunctions.isoTime });

// pino 기본 err 직렬화는 pg 오류의 detail(값 포함)까지 남기므로 필드를 골라 쓴다
export function safeErr(err: unknown): { name?: string; message?: string; code?: unknown } {
  const e = err as { name?: string; message?: string; code?: unknown } | null;
  return { name: e?.name, message: e?.message, code: e?.code };
}
