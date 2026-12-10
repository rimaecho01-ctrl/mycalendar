import { Navigate, useLocation } from 'react-router';
import SessionExpiredBanner from '../../components/SessionExpiredBanner.tsx';
import { getReturnPath } from '../../auth/return-path.ts';
import { useAuth } from '../../auth/useAuth.ts';
import AuthLayout from './AuthLayout.tsx';
import LoginForm from './LoginForm.tsx';

export default function LoginPage() {
  const { session } = useAuth();
  const location = useLocation();

  if (session.status === 'authenticated') {
    return <Navigate to={getReturnPath(location.state)} replace />;
  }
  return (
    <AuthLayout title="로그인">
      {session.expired && <SessionExpiredBanner />}
      <LoginForm />
    </AuthLayout>
  );
}
