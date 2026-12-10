import { Navigate, useLocation } from 'react-router';
import { getReturnPath } from '../../auth/return-path.ts';
import { useAuth } from '../../auth/useAuth.ts';
import AuthLayout from './AuthLayout.tsx';
import SignUpForm from './SignUpForm.tsx';

export default function SignUpPage() {
  const { session } = useAuth();
  const location = useLocation();

  if (session.status === 'authenticated') {
    return <Navigate to={getReturnPath(location.state)} replace />;
  }
  return (
    <AuthLayout title="회원가입">
      <SignUpForm />
    </AuthLayout>
  );
}
