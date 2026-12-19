import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';
import type { ReactNode } from 'react';
import { usePageTitle } from './usePageTitle';

export function PageHeader({
  eyebrow,
  title,
  children,
}: {
  eyebrow?: string;
  title: string;
  children?: ReactNode;
}) {
  usePageTitle(title);
  return (
    <Box sx={{ mb: 4 }}>
      {eyebrow && <Typography variant='eyebrow'>{eyebrow}</Typography>}
      <Typography
        component='h1'
        variant='h4'
        sx={{ fontSize: { xs: 24, md: 28 }, fontWeight: 800 }}
      >
        {title}
      </Typography>
      {children}
    </Box>
  );
}
