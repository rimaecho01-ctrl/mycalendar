import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';

const files = [
  'features/auth/AuthLayout.module.css',
  'components/TextField.module.css',
  'components/SubmitButton.module.css',
  'components/FormErrorBanner.module.css',
  'components/Spinner.module.css',
];

test('FE-03 인증 화면 CSS 모듈은 고정 폭을 쓰지 않는다', () => {
  for (const file of files) {
    const css = readFileSync(new URL(`../../${file}`, import.meta.url), 'utf8').replace(
      /\/\*[\s\S]*?\*\//g,
      '',
    );
    expect(css.match(/(?<![\w-])(?:min-)?width\s*:\s*[\d.]+(?:px|rem|em)\b/g), file).toBeNull();
    expect(css.match(/min-width\s*:\s*(?!0\b)\S/g), file).toBeNull();
  }
});
