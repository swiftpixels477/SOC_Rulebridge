import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';
import type { ReactNode } from 'react';

/** An empty view: an icon, what is missing in one sentence, and the next step. */
export function EmptyState({
  icon,
  title,
  children,
  action,
}: {
  icon: ReactNode;
  title: string;
  children?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <Box
      sx={{
        display: 'grid',
        justifyItems: 'center',
        textAlign: 'center',
        gap: 1,
        px: 3,
        py: { xs: 4, md: 6 },
      }}
    >
      <Box
        aria-hidden='true'
        sx={(t) => ({
          width: 48,
          height: 48,
          borderRadius: '12px',
          display: 'grid',
          placeItems: 'center',
          mb: 1,
          color: t.palette.primary.main,
          backgroundColor: t.palette.action.hover,
          '& svg': { width: 24, height: 24 },
        })}
      >
        {icon}
      </Box>
      <Typography component='h2' variant='h6'>
        {title}
      </Typography>
      {children && (
        <Typography color='text.secondary' sx={{ maxWidth: 440 }}>
          {children}
        </Typography>
      )}
      {action && <Box sx={{ mt: 1.5 }}>{action}</Box>}
    </Box>
  );
}
