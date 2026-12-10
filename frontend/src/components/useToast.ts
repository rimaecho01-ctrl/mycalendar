import { useContext } from 'react';
import { ToastContext } from './toast-context.ts';
import type { ToastApi } from './toast-context.ts';

export function useToast(): ToastApi {
  const value = useContext(ToastContext);
  if (!value) throw new Error('ToastProvider 안에서만 쓸 수 있습니다.');
  return value;
}
