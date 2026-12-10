import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, expect, test, vi } from 'vitest';
import SubmitButton from './SubmitButton';

afterEach(cleanup);

function renderInForm(ui: ReactNode, onSubmit = vi.fn()) {
  render(
    <form
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit();
      }}
    >
      {ui}
    </form>,
  );
  return onSubmit;
}

test('FE-03 pending=false 이면 활성이고 이름은 children 이다', () => {
  renderInForm(<SubmitButton pending={false}>로그인</SubmitButton>);
  const button = screen.getByRole('button', { name: '로그인' }) as HTMLButtonElement;
  expect(button.disabled).toBe(false);
  expect(button.getAttribute('aria-busy')).not.toBe('true');
});

test('FE-03 pending=true 이면 비활성·aria-busy 이고 이름은 그대로이며 스피너는 숨긴다', () => {
  renderInForm(<SubmitButton pending>로그인</SubmitButton>);
  const button = screen.getByRole('button', { name: '로그인' }) as HTMLButtonElement;
  expect(button.disabled).toBe(true);
  expect(button.getAttribute('aria-busy')).toBe('true');
  const spinner = button.querySelector('[aria-hidden="true"]');
  expect(spinner).toBeTruthy();
});

test('FE-03 disabled 만 true 여도 비활성이다', () => {
  renderInForm(
    <SubmitButton pending={false} disabled>
      로그인
    </SubmitButton>,
  );
  const button = screen.getByRole('button', { name: '로그인' }) as HTMLButtonElement;
  expect(button.disabled).toBe(true);
  expect(button.getAttribute('aria-busy')).not.toBe('true');
});

test('FE-03 활성 버튼 클릭은 폼 submit 을 1회 일으킨다', () => {
  const onSubmit = renderInForm(<SubmitButton pending={false}>로그인</SubmitButton>);
  fireEvent.click(screen.getByRole('button', { name: '로그인' }));
  expect(onSubmit).toHaveBeenCalledTimes(1);
});

test('FE-03 pending 중 클릭은 폼 submit 을 일으키지 않는다', () => {
  const onSubmit = renderInForm(<SubmitButton pending>로그인</SubmitButton>);
  fireEvent.click(screen.getByRole('button', { name: '로그인' }));
  expect(onSubmit).toHaveBeenCalledTimes(0);
});
