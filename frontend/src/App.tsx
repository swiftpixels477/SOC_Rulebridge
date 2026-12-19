import LinearProgress from '@mui/material/LinearProgress';
import { lazy, Suspense, type ReactNode } from 'react';
import { Route, Routes } from 'react-router-dom';
import { RequireAuth } from './auth/RequireAuth';
import { NotFoundPage } from './pages/NotFoundPage';
import { AppShell } from './shell/AppShell';

// Each page is its own chunk, loaded when it is first opened, so the first load stays small.
const LoginPage = lazy(() => import('./pages/LoginPage').then((m) => ({ default: m.LoginPage })));
const ScansPage = lazy(() => import('./pages/ScansPage').then((m) => ({ default: m.ScansPage })));
const ScanPage = lazy(() => import('./pages/ScanPage').then((m) => ({ default: m.ScanPage })));
const RulesPage = lazy(() => import('./pages/RulesPage').then((m) => ({ default: m.RulesPage })));
const EnvironmentPage = lazy(() =>
  import('./pages/EnvironmentPage').then((m) => ({ default: m.EnvironmentPage })),
);
const AboutPage = lazy(() => import('./pages/AboutPage').then((m) => ({ default: m.AboutPage })));

function Page({ children }: { children: ReactNode }) {
  return <Suspense fallback={<LinearProgress aria-label='Loading page' />}>{children}</Suspense>;
}

export function App() {
  return (
    <Routes>
      <Route
        path='/login'
        element={
          <Page>
            <LoginPage />
          </Page>
        }
      />
      <Route element={<RequireAuth />}>
        <Route element={<AppShell />}>
          <Route
            index
            element={
              <Page>
                <ScansPage />
              </Page>
            }
          />
          <Route
            path='scans/:id'
            element={
              <Page>
                <ScanPage />
              </Page>
            }
          />
          <Route
            path='rules'
            element={
              <Page>
                <RulesPage />
              </Page>
            }
          />
          <Route
            path='environment'
            element={
              <Page>
                <EnvironmentPage />
              </Page>
            }
          />
          <Route
            path='about'
            element={
              <Page>
                <AboutPage />
              </Page>
            }
          />
          <Route path='*' element={<NotFoundPage />} />
        </Route>
      </Route>
    </Routes>
  );
}
