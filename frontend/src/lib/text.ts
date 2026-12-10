const segmenter =
  typeof Intl !== 'undefined' && typeof Intl.Segmenter === 'function'
    ? new Intl.Segmenter('ko', { granularity: 'grapheme' })
    : null;

export function countGraphemes(s: string): number {
  if (segmenter === null) return Array.from(s).length;
  return [...segmenter.segment(s)].length;
}

export function firstGrapheme(s: string): string {
  if (segmenter === null) return Array.from(s)[0] ?? '';
  for (const seg of segmenter.segment(s)) return seg.segment;
  return '';
}
