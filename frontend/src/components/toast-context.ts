import { createContext } from 'react';

export const TOAST_DURATION_MS = 3000;
export const TOAST_MAX_VISIBLE = 3;

export interface ToastApi {
  show(message: string): void;
}

export const ToastContext = createContext<ToastApi | null>(null);
