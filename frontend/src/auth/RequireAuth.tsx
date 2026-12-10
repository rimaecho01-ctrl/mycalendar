import { Navigate, Outlet, useLocation } from 'react-router';
import FullScreenSpinner from '../components/FullScreenSpinner.tsx';
import { logger } from '../lib/logger.ts';
import { buildLoginRedirectState } from './return-path.ts';
import { useAuth } from './useAuth.ts';

export default function RequireAuth() {
  const { session } = useAuth();
  const location = useLocation();

  if (session.status === 'restoring') return <FullScreenSpinner />;
  if (session.status === 'unauthenticated') {
    logger.info(`로그인이 필요해 이동합니다: ${location.pathname}`);
    return <Navigate to="/login" replace state={buildLoginRedirectState(location)} />;
  }
  return <Outlet />;
}
