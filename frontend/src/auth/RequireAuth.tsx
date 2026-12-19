import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import CircularProgress from '@mui/material/CircularProgress';
import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useMe } from './useMe';

export function RequireAuth() {
  const me = useMe();
  const location = useLocation();

  if (me.isPending) {
    return (
      <Box sx={{ display: 'grid', placeItems: 'center', minHeight: '100vh' }}>
        <CircularProgress aria-label='Loading' />
      </Box>
    );
  }
  if (me.isError) {
    return (
      <Box sx={{ p: 4 }}>
        <Alert severity='error'>Could not reach the server. Check that the stack is running.</Alert>
      </Box>
    );
  }
  if (!me.data) {
    return <Navigate to='/login' replace state={{ from: location.pathname }} />;
  }
  return <Outlet />;
}
