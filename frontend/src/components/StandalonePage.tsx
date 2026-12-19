import Box from '@mui/material/Box';
import type { ReactNode } from 'react';

// Login, errors, confirmations: a centred card on the page background, outside the shell.
export function StandalonePage({
  children,
  maxWidth = 420,
}: {
  children: ReactNode;
  maxWidth?: number;
}) {
  return (
    <Box
      component='main'
      sx={(theme) => ({
        minHeight: '100vh',
        '@supports (height: 100dvh)': { minHeight: '100dvh' },
        display: 'grid',
        placeItems: 'center',
        p: 2,
        backgroundColor: theme.palette.background.default,
      })}
    >
      <Box sx={{ width: '100%', maxWidth }}>{children}</Box>
    </Box>
  );
}
