import { expect, test } from 'vitest';
import { parseScheduleModal } from './schedule-modal-route';

const parse = (qs: string) => parseScheduleModal(new URLSearchParams(qs));

test('FE-06 parseScheduleModal: schedule 파라미터가 없으면 모달 없음', () => {
  expect(parse('')).toBeNull();
  expect(parse('mode=edit')).toBeNull();
  expect(parse('x=1')).toBeNull();
});

test('FE-06 parseScheduleModal: new 는 등록, date 가 올바르면 함께', () => {
  expect(parse('schedule=new')).toEqual({ kind: 'create', date: null });
  expect(parse('schedule=new&date=2026-12-10')).toEqual({ kind: 'create', date: '2026-12-10' });
});

test('FE-06 parseScheduleModal: 잘못된 date 는 무시하고 등록은 유지', () => {
  expect(parse('schedule=new&date=abc')).toEqual({ kind: 'create', date: null });
  expect(parse('schedule=new&date=2026-13-40')).toEqual({ kind: 'create', date: null });
  expect(parse('schedule=new&date=')).toEqual({ kind: 'create', date: null });
});

test('FE-07 parseScheduleModal: 숫자 id 는 상세', () => {
  expect(parse('schedule=12')).toEqual({ kind: 'detail', id: 12 });
});

test('FE-06 parseScheduleModal: 숫자 id + mode=edit 는 수정, 다른 mode 는 상세', () => {
  expect(parse('schedule=12&mode=edit')).toEqual({ kind: 'edit', id: 12 });
  expect(parse('schedule=12&mode=view')).toEqual({ kind: 'detail', id: 12 });
});

test('FE-06 parseScheduleModal: 잘못된 값(abc·0·음수·소수·빈 값)은 모달 없음', () => {
  for (const v of ['abc', '0', '-3', '1.5', '', '12abc', 'NEW']) {
    expect(parse(`schedule=${v}`), v).toBeNull();
  }
  expect(parse('schedule=abc&mode=edit')).toBeNull();
});

test('FE-14 FR-15 parseScheduleModal: date 와 올바른 time 이 있으면 time 을 함께 돌려준다', () => {
  expect(parse('schedule=new&date=2026-12-09&time=08:30')).toEqual({
    kind: 'create',
    date: '2026-12-09',
    time: '08:30',
  });
  expect(parse('schedule=new&date=2026-12-09&time=00:00')).toMatchObject({ time: '00:00' });
  expect(parse('schedule=new&date=2026-12-09&time=23:59')).toMatchObject({ time: '23:59' });
});

test('FE-14 FR-15 parseScheduleModal: 잘못된 time·date 없는 time 은 time 키 없음', () => {
  for (const qs of [
    'schedule=new&date=2026-12-09&time=25:00',
    'schedule=new&date=2026-12-09&time=8:3',
    'schedule=new&date=2026-12-09&time=abc',
    'schedule=new&date=2026-12-09&time=',
    'schedule=new&date=2026-12-09&time=10:60',
    'schedule=new&time=08:30',
    'schedule=new&date=abc&time=08:30',
  ]) {
    expect(parse(qs), qs).not.toHaveProperty('time');
    expect(parse(qs), qs).toMatchObject({ kind: 'create' });
  }
});
