import { describe, expect, it } from 'vitest';
import { countGraphemes } from '../../src/lib/text.ts';

describe('text', () => {
  it('BR-20 영문·한글 한 글자는 1자', () => {
    expect(countGraphemes('a')).toBe(1);
    expect(countGraphemes('가')).toBe(1);
  });

  it('BR-20 이모지는 1자', () => {
    for (const e of ['👍', '👍🏽', '👨‍👩‍👧‍👦', '🇰🇷']) expect(countGraphemes(e)).toBe(1);
  });

  it('BR-20 결합 문자는 1자', () => {
    expect(countGraphemes('é')).toBe(1);
    expect(countGraphemes('가')).toBe(1); // 첫가끝 ㄱ+ㅏ
  });

  it('BR-20 공백·줄바꿈도 센다', () => {
    expect(countGraphemes('가 나\n')).toBe(4);
  });

  it('BR-20 빈 문자열은 0', () => {
    expect(countGraphemes('')).toBe(0);
  });

  it('BR-20 trim하지 않는다', () => {
    expect(countGraphemes(' a ')).toBe(3);
  });
});
