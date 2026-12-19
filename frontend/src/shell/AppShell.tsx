import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Snackbar from '@mui/material/Snackbar';
import { styled } from '@mui/material/styles';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { Link, Outlet, useLocation } from 'react-router-dom';
import { logout } from '../api/auth';
import { ME_KEY, useMe } from '../auth/useMe';
import { UpdateBanner } from '../components/UpdateBanner';
import { Footer } from './Footer';
import { Header } from './Header';
import { NAV, NAV_ID, activeKeyFor } from './nav';
import { Sidebar, type RenderLinkProps } from './Sidebar';

const StyledMain = styled('main')(({ theme }) => ({
  flex: 1,
  width: '100%',
  maxWidth: 1360,
  margin: '0 auto',
  padding: '32px 40px 48px',
  // Focus is moved here after navigation; the page heading is the visible cue, not a ring.
  '&:focus': { outline: 'none' },
  [theme.breakpoints.down('sm')]: { padding: 16 },
  [theme.breakpoints.between('sm', 'md')]: { padding: 24 },
}));

function renderLink({ href, children, onNavigate, current }: RenderLinkProps) {
  return (
    <Box
      component={Link}
      to={href}
      onClick={onNavigate}
      aria-current={current ? 'page' : undefined}
      sx={(t) => ({
        display: 'block',
        textDecoration: 'none',
        color: 'inherit',
        '&:focus-visible': {
          outline: `2px solid ${t.palette.sidebar.textActive}`,
          outlineOffset: -2,
        },
      })}
    >
      {children}
    </Box>
  );
}

export function AppShell() {
  const me = useMe();
  const location = useLocation();
  const queryClient = useQueryClient();
  const [navOpen, setNavOpen] = useState(false);
  const lastPath = useRef(location.pathname);

  const signOut = useMutation({
    mutationFn: logout,
    onSuccess: () => {
      queryClient.removeQueries({ predicate: (query) => query.queryKey[0] !== 'me' });
      queryClient.setQueryData(ME_KEY, null);
    },
  });

  // After a route change, move focus to the main region so keyboard and screen reader
  // users start at the new page instead of the old link.
  useEffect(() => {
    if (lastPath.current === location.pathname) return;
    lastPath.current = location.pathname;
    document.getElementById('main')?.focus({ preventScroll: true });
  }, [location.pathname]);

  const user = me.data;
  if (!user) return null;

  return (
    <>
      <Box
        component='a'
        href='#main'
        sx={(t) => ({
          position: 'fixed',
          left: -9999,
          top: 8,
          zIndex: 2000,
          p: '8px 16px',
          borderRadius: 1,
          color: 'text.primary',
          backgroundColor: 'background.paper',
          '&:focus': {
            left: 8,
            outline: `2px solid ${t.palette.text.primary}`,
            outlineOffset: 2,
          },
        })}
      >
        Skip to content
      </Box>
      <Sidebar
        nav={NAV}
        activeKey={activeKeyFor(location.pathname)}
        open={navOpen}
        onClose={() => setNavOpen(false)}
        renderLink={renderLink}
      />
      <Box
        sx={(t) => ({
          ml: { xs: 0, md: `${t.palette.sidebar.width}px` },
          isolation: 'isolate',
          minWidth: 0,
          minHeight: '100vh',
          '@supports (height: 100dvh)': { minHeight: '100dvh' },
          display: 'flex',
          flexDirection: 'column',
        })}
      >
        <Header
          user={user}
          navId={NAV_ID}
          navOpen={navOpen}
          onMenu={() => setNavOpen(true)}
          onLogout={() => signOut.mutate()}
        />
        <StyledMain id='main' tabIndex={-1}>
          <Outlet />
        </StyledMain>
        <Footer />
        <UpdateBanner />
      </Box>
      <Snackbar
        open={signOut.isError}
        autoHideDuration={8000}
        onClose={(_event, reason) => {
          if (reason !== 'clickaway') signOut.reset();
        }}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
      >
        <Alert severity='error' onClose={() => signOut.reset()}>
          Could not sign out. Check your connection and try again.
        </Alert>
      </Snackbar>
    </>
  );
}
