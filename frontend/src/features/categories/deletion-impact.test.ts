import { expect, test } from 'vitest';
import type { CategoryDeletionImpact, ShareImpact } from '../../api/types';
import { NO_IMPACT_MESSAGE, SHARE_IMPACT_HEADING, buildDeletionImpact } from './deletion-impact';

const who = (id: number, displayName: string, email = `u${id}@example.com`) => ({
  id,
  email,
  displayName,
});
const si = (shareRequestId: number, requester: ReturnType<typeof who>): ShareImpact => ({
  shareRequestId,
  requesterId: requester.id,
  requester,
});
const impact = (p: Partial<CategoryDeletionImpact> = {}): CategoryDeletionImpact => ({
  categoryId: 2,
  movedScheduleCount: 0,
  autoStoppedShareRequests: [],
  narrowedShareRequests: [],
  newlyExposedShareRequests: [],
  ...p,
});

const lee = who(10, '이영희');
const park = who(11, '박민수');
const choi = who(12, '최철수');
const MOVED12 = "이 카테고리의 일정 12건은 삭제되지 않고 '기본' 카테고리로 옮겨집니다.";

test('D-04 문구 상수는 원문과 일치한다', () => {
  expect(NO_IMPACT_MESSAGE).toBe('이 카테고리를 삭제합니다.');
  expect(SHARE_IMPACT_HEADING).toBe('공유에 미치는 영향');
});

test('D-04 영향이 전혀 없으면 isEmpty (완료 4)', () => {
  expect(buildDeletionImpact(impact(), '업무')).toEqual({
    moved: null,
    sharing: [],
    isEmpty: true,
  });
});

test('D-04 이동 일정만 있으면 moved 문구만 나온다', () => {
  const v = buildDeletionImpact(impact({ movedScheduleCount: 12 }), '업무');
  expect(v.moved).toBe(MOVED12);
  expect(v.sharing).toEqual([]);
  expect(v.isEmpty).toBe(false);
});

test('D-04 전체 영향은 BE-13 응답과 일치하고 순서는 auto, narrow, exposed (완료 3)', () => {
  const v = buildDeletionImpact(
    impact({
      movedScheduleCount: 12,
      autoStoppedShareRequests: [si(5, lee)],
      narrowedShareRequests: [si(6, park)],
      newlyExposedShareRequests: [si(7, choi)],
    }),
    '업무',
  );
  expect(v.moved).toBe(MOVED12);
  expect(v.isEmpty).toBe(false);
  expect(v.sharing.map((l) => l.text)).toEqual([
    '이영희: 마지막 공유 카테고리여서 공유가 자동으로 중지됩니다.',
    "박민수: 공유 범위에서 '업무'가 빠집니다.",
    "최철수: '기본'을 공유 중이어서 옮겨진 일정 12건이 최철수에게 새로 보입니다.",
  ]);
  expect(v.sharing.map((l) => l.tone)).toEqual(['normal', 'normal', 'warning']);
  expect(v.sharing.map((l) => l.key)).toEqual(['auto-5', 'narrow-6', 'exposed-7']);
  for (const l of [v.moved ?? '', ...v.sharing.map((s) => s.text)]) {
    expect(l.startsWith('- ')).toBe(false);
    expect(l.startsWith('! ')).toBe(false);
  }
});

test('D-04 비어 있는 배열은 해당 줄만 생략한다', () => {
  const a = buildDeletionImpact(impact({ autoStoppedShareRequests: [si(1, lee)] }), '업무');
  expect(a.sharing.map((l) => l.key)).toEqual(['auto-1']);
  const n = buildDeletionImpact(impact({ narrowedShareRequests: [si(2, park)] }), '업무');
  expect(n.sharing.map((l) => l.key)).toEqual(['narrow-2']);
  const e = buildDeletionImpact(
    impact({ movedScheduleCount: 3, newlyExposedShareRequests: [si(3, choi)] }),
    '업무',
  );
  expect(e.sharing.map((l) => l.key)).toEqual(['exposed-3']);
});

test('D-04 이동 0건이면 이동 줄이 없고 공유 줄은 남는다', () => {
  const v = buildDeletionImpact(impact({ narrowedShareRequests: [si(2, park)] }), '업무');
  expect(v.moved).toBeNull();
  expect(v.sharing.length).toBe(1);
  expect(v.isEmpty).toBe(false);
});

test('D-04 이동 0건이면 newlyExposed 줄은 만들지 않는다', () => {
  const v = buildDeletionImpact(impact({ newlyExposedShareRequests: [si(3, choi)] }), '업무');
  expect(v).toEqual({ moved: null, sharing: [], isEmpty: true });
});

test('D-04 음수·NaN 이동 건수는 moved null', () => {
  expect(buildDeletionImpact(impact({ movedScheduleCount: -1 }), '업무').moved).toBeNull();
  expect(buildDeletionImpact(impact({ movedScheduleCount: Number.NaN }), '업무').moved).toBeNull();
});

test('D-04 같은 사람이 narrowed 와 newlyExposed 양쪽이면 줄이 따로 나온다', () => {
  const v = buildDeletionImpact(
    impact({
      movedScheduleCount: 2,
      narrowedShareRequests: [si(5, park)],
      newlyExposedShareRequests: [si(5, park)],
    }),
    '업무',
  );
  expect(v.sharing.map((l) => l.key)).toEqual(['narrow-5', 'exposed-5']);
  expect(v.sharing.map((l) => l.text)).toEqual([
    "박민수: 공유 범위에서 '업무'가 빠집니다.",
    "박민수: '기본'을 공유 중이어서 옮겨진 일정 2건이 박민수에게 새로 보입니다.",
  ]);
});

test('D-04 여러 명이면 줄이 하나씩이고 서버 순서를 유지한다', () => {
  const v = buildDeletionImpact(
    impact({ narrowedShareRequests: [si(9, choi), si(8, lee), si(7, park)] }),
    '업무',
  );
  expect(v.sharing.map((l) => l.text.split(':')[0])).toEqual(['최철수', '이영희', '박민수']);
});

test('D-04 동명이인이면 이메일 앞부분을 병기하고 유일하면 병기하지 않는다', () => {
  const kim1 = who(20, '김철수', 'kim@example.com');
  const kim2 = who(21, '김철수', 'park@example.com');
  const v = buildDeletionImpact(
    impact({
      movedScheduleCount: 1,
      autoStoppedShareRequests: [si(1, kim1), si(2, lee)],
      newlyExposedShareRequests: [si(3, kim2)],
    }),
    '업무',
  );
  const texts = v.sharing.map((l) => l.text);
  expect(texts[0].startsWith('김철수 (kim@…): ')).toBe(true);
  expect(texts[1].startsWith('이영희: ')).toBe(true);
  expect(texts[2].startsWith('김철수 (park@…): ')).toBe(true);
});

test('D-04 같은 requesterId 가 여러 줄에 나와도 동명이인으로 세지 않는다', () => {
  const v = buildDeletionImpact(
    impact({
      movedScheduleCount: 1,
      narrowedShareRequests: [si(1, park)],
      newlyExposedShareRequests: [si(1, park)],
    }),
    '업무',
  );
  expect(v.sharing.every((l) => l.text.startsWith('박민수: '))).toBe(true);
});

test('D-04 순수 함수다: 같은 입력은 같은 결과이고 입력은 바뀌지 않는다', () => {
  const input = impact({
    movedScheduleCount: 4,
    autoStoppedShareRequests: [si(1, lee)],
    newlyExposedShareRequests: [si(3, choi)],
  });
  const snapshot = structuredClone(input);
  const a = buildDeletionImpact(input, '업무');
  const b = buildDeletionImpact(input, '업무');
  expect(a).toEqual(b);
  expect(input).toEqual(snapshot);
});
