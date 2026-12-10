export const ROUTES = {
  login: '/login',
  signUp: '/signup',
  start: '/',
  calendar: '/calendar',
  schedules: '/schedules',
  categories: '/categories',
  shares: '/shares',
  sharesReceived: '/shares/received',
  sharesSent: '/shares/sent',
  sharesManage: '/shares/manage',
} as const;

// W-06: 시작 화면은 캘린더다.
export const START_REDIRECT = ROUTES.calendar;
