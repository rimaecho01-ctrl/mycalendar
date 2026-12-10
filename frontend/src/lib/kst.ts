import { format } from 'date-fns';
import { tz } from '@date-fns/tz';
import type { LocalDate, LocalTime } from '../api/types.ts';

export const KST_TIME_ZONE = 'Asia/Seoul';

const OFFSET_ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2})$/;
const LOCAL_DATE = /^\d{4}-\d{2}-\d{2}$/;
const LOCAL_TIME = /^\d{2}:\d{2}$/;

// 오프셋 없는 문자열은 호스트 시간대로 해석되므로 거부한다(A12).
function formatKst(iso: string, pattern: string): string {
  if (!OFFSET_ISO.test(iso) || !Number.isFinite(Date.parse(iso))) return '';
  return format(new Date(iso), pattern, { in: tz(KST_TIME_ZONE) });
}

export const formatKstDate = (iso: string): string => formatKst(iso, 'yyyy-MM-dd');
export const formatKstTime = (iso: string): string => formatKst(iso, 'HH:mm');
export const formatKstDateTime = (iso: string): string => formatKst(iso, 'yyyy-MM-dd HH:mm');

// L-09: 서버가 KST 로 판정한 값은 재해석하지 않고 그대로 보여 준다.
export const formatLocalDate = (date: LocalDate): string => (LOCAL_DATE.test(date) ? date : '');
export const formatLocalTime = (time: LocalTime): string => (LOCAL_TIME.test(time) ? time : '');

// 표시 전용(오늘 강조 등). 진행 상태·기한 판정에 쓰지 않는다.
export function kstToday(now: Date = new Date()): LocalDate {
  return formatKstDate(now.toISOString());
}

const DAY_NAMES = '일월화수목금토';

// 요일은 달력 날짜만으로 UTC 산술해 구한다(호스트 시간대와 무관).
export function formatLocalDateWithDay(date: LocalDate): string {
  if (!LOCAL_DATE.test(date)) return '';
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  return `${date}(${DAY_NAMES[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]})`;
}

const LATEST_START_HOUR = 22;
const pad = (n: number) => String(n).padStart(2, '0');

// [가정] 종일을 끈 기본 시간: KST 다음 정각부터 1시간. 같은 날 안에 끝나도록 시작은 22:00 이 상한이다.
export function nextWholeHourRange(now: Date): { startTime: LocalTime; endTime: LocalTime } {
  const hour = Number(formatKstTime(now.toISOString()).slice(0, 2));
  const start = Math.min(hour + 1, LATEST_START_HOUR);
  return { startTime: `${pad(start)}:00`, endTime: `${pad(start + 1)}:00` };
}

// FullCalendar(timeZone 'UTC')용 now: KST 벽시계 값을 UTC 로 가진 Date. 진짜 UTC 시각을 주면 9시간 어긋난다.
export function kstWallClockAsUtc(now: Date = new Date()): Date {
  return new Date(`${format(now, "yyyy-MM-dd'T'HH:mm:ss.SSS", { in: tz(KST_TIME_ZONE) })}Z`);
}

const LAST_START_HOUR_FOR_PLUS_ONE = 22;

// [가정] 빈 시간 칸 클릭: 종료는 시작+1시간, 23:00 이후 시작은 같은 날 안에 끝나도록 23:59.
export function oneHourFrom(startTime: LocalTime): { startTime: LocalTime; endTime: LocalTime } {
  const [h, m] = startTime.split(':').map(Number) as [number, number];
  if (h > LAST_START_HOUR_FOR_PLUS_ONE) return { startTime, endTime: '23:59' };
  return { startTime, endTime: `${pad(h + 1)}:${pad(m)}` };
}
