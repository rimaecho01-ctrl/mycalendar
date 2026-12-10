import { Navigate, Route, Routes } from 'react-router';
import RequireAuth from './auth/RequireAuth.tsx';
import AppShell from './components/AppShell.tsx';
import CalendarPage from './features/calendar/CalendarPage.tsx';
import CategoriesPage from './features/categories/CategoriesPage.tsx';
import LoginPage from './features/auth/LoginPage.tsx';
import SignUpPage from './features/auth/SignUpPage.tsx';
import SchedulesPage from './features/schedules/SchedulesPage.tsx';
import ManageSharesPage from './features/shares/ManageSharesPage.tsx';
import ReceivedRequestsPage from './features/shares/ReceivedRequestsPage.tsx';
import SentRequestsPage from './features/shares/SentRequestsPage.tsx';
import SharesPage from './features/shares/SharesPage.tsx';
import { ROUTES, START_REDIRECT } from './routes.ts';

export default function App() {
  return (
    <Routes>
      <Route path={ROUTES.login} element={<LoginPage />} />
      <Route path={ROUTES.signUp} element={<SignUpPage />} />
      <Route element={<RequireAuth />}>
        <Route element={<AppShell />}>
          <Route index element={<Navigate to={START_REDIRECT} replace />} />
          <Route path={ROUTES.calendar} element={<CalendarPage />} />
          <Route path={ROUTES.schedules} element={<SchedulesPage />} />
          <Route path={ROUTES.categories} element={<CategoriesPage />} />
          <Route path={ROUTES.shares} element={<SharesPage />}>
            <Route index element={<Navigate to={ROUTES.sharesReceived} replace />} />
            <Route path="received" element={<ReceivedRequestsPage />} />
            <Route path="sent" element={<SentRequestsPage />} />
            <Route path="manage" element={<ManageSharesPage />} />
          </Route>
        </Route>
      </Route>
      <Route path="*" element={<Navigate to={ROUTES.start} replace />} />
    </Routes>
  );
}
