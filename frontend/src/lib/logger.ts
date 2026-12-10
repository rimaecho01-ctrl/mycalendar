// 토큰·비밀번호·쿠키·요청 본문 전체는 넘기지 않는다.
const PREFIX = '[MyCalendar]';

type Log = (message: string, ...data: unknown[]) => void;

// DEV는 호출 시점에 판정한다(테스트에서 바꿀 수 있게).
const make =
  (method: 'debug' | 'info' | 'warn' | 'error'): Log =>
  (message, ...data) => {
    if (import.meta.env.DEV) console[method](`${PREFIX} ${message}`, ...data);
  };

export const logger = {
  debug: make('debug'),
  info: make('info'),
  warn: make('warn'),
  error: make('error'),
};
