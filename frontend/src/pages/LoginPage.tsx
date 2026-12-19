import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Navigate, useLocation } from 'react-router-dom';
import { ApiError } from '../api/client';
import { login } from '../api/auth';
import { ME_KEY, useMe } from '../auth/useMe';
import { AuthCard, type AuthDetails } from '../components/AuthCard';
import { StandalonePage } from '../components/StandalonePage';
import { usePageTitle } from '../components/usePageTitle';

// Server text is shown as plain text only; unknown shapes fall back to a fixed message.
export function loginErrorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.status === 429) return 'Too many attempts. Wait a minute and try again.';
    if (error.status === 400) return 'Invalid email or password.';
  }
  return 'Could not sign in. Check that the server is running and try again.';
}

// Only same-site paths are accepted as a redirect target.
function safeTarget(state: unknown): string {
  const from = (state as { from?: unknown } | null)?.from;
  return typeof from === 'string' && from.startsWith('/') && !from.startsWith('//') ? from : '/';
}

export function LoginPage() {
  usePageTitle('Sign in');
  const me = useMe();
  const location = useLocation();
  const queryClient = useQueryClient();

  const mutation = useMutation({
    mutationFn: ({ email, password }: AuthDetails) => login(email, password),
    onSuccess: (user) => {
      queryClient.setQueryData(ME_KEY, user);
    },
  });

  if (me.data) return <Navigate to={safeTarget(location.state)} replace />;

  const authState = mutation.isPending
    ? 'loading'
    : mutation.isSuccess
      ? 'success'
      : mutation.isError
        ? 'error'
        : 'idle';

  return (
    <StandalonePage maxWidth={400}>
      <AuthCard
        onSubmit={(details) => mutation.mutate(details)}
        state={authState}
        errorMessage={mutation.isError ? loginErrorMessage(mutation.error) : undefined}
      />
    </StandalonePage>
  );
}
