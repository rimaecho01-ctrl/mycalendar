import { expect, test } from 'vitest';
import { findDuplicateNames, ownerLabel } from './owner-label';

const kim = { displayName: '김철수', email: 'kim@example.com' };

test('F-12 동명이 아니면 이름만 보여 준다', () => {
  expect(ownerLabel(kim, false)).toBe('김철수');
});

test('F-12 동명이면 이메일 앞부분을 병기한다', () => {
  expect(ownerLabel(kim, true)).toBe('김철수 (kim@…)');
});

test('F-12 이메일에 @ 가 없으면 전체를 앞부분으로 쓴다', () => {
  expect(ownerLabel({ displayName: '김철수', email: 'kim' }, true)).toBe('김철수 (kim@…)');
});

test('F-12 findDuplicateNames 는 정확히 같은 이름이 2명 이상일 때만 모은다', () => {
  expect(findDuplicateNames([])).toEqual(new Set());
  expect(findDuplicateNames([{ displayName: 'A' }, { displayName: 'B' }]).size).toBe(0);
  const two = findDuplicateNames([
    { displayName: 'A' },
    { displayName: 'A' },
    { displayName: 'B' },
  ]);
  expect(two instanceof Set).toBe(true);
  expect([...two]).toEqual(['A']);
  const three = findDuplicateNames([
    { displayName: 'A' },
    { displayName: 'A' },
    { displayName: 'A' },
  ]);
  expect([...three]).toEqual(['A']);
  expect(findDuplicateNames([{ displayName: 'a' }, { displayName: 'A' }]).size).toBe(0);
});
