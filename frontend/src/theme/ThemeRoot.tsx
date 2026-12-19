import CssBaseline from '@mui/material/CssBaseline';
import GlobalStyles from '@mui/material/GlobalStyles';
import { ThemeProvider, createTheme } from '@mui/material/styles';
import { useMemo, type ReactNode } from 'react';
import { crystallineThemeOptions } from './index';
import { useThemeMode } from './useThemeMode';

// Both logo images stay in the DOM and CSS chooses (swapping src flashes on load).
const logoStyles = {
  '.logo-dark': { display: 'none' },
  '[data-theme="dark"] .logo-light': { display: 'none' },
  '[data-theme="dark"] .logo-dark': { display: 'block' },
};

// Respect the OS setting: no animated transitions for people who asked for less motion.
const motionStyles = {
  '@media (prefers-reduced-motion: reduce)': {
    '*, *::before, *::after': {
      animationDuration: '0.01ms !important',
      animationIterationCount: '1 !important',
      transitionDuration: '0.01ms !important',
      scrollBehavior: 'auto !important',
    },
  },
};

export function ThemeRoot({ children }: { children: ReactNode }) {
  const mode = useThemeMode();
  const theme = useMemo(() => createTheme(crystallineThemeOptions({ mode })), [mode]);
  return (
    <ThemeProvider theme={theme}>
      <CssBaseline />
      <GlobalStyles styles={{ ...logoStyles, ...motionStyles }} />
      {children}
    </ThemeProvider>
  );
}
