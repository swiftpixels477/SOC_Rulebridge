import Box from '@mui/material/Box';
import Card from '@mui/material/Card';
import CardContent from '@mui/material/CardContent';
import Skeleton from '@mui/material/Skeleton';
import type { ReactNode } from 'react';

// Placeholders shaped like the content that is loading, so nothing jumps when it arrives.
// Each group is one labelled status region; the shapes inside are hidden from screen readers.

function Region({ label, children }: { label: string; children: ReactNode }) {
  return (
    <Box role='status' aria-label={label} aria-busy='true'>
      <Box aria-hidden='true'>{children}</Box>
    </Box>
  );
}

export function StatCardsSkeleton({ count = 4, label }: { count?: number; label: string }) {
  return (
    <Region label={label}>
      <Box
        sx={{
          display: 'grid',
          gap: 2,
          mb: 3,
          gridTemplateColumns: { xs: 'repeat(2, 1fr)', md: `repeat(${count}, 1fr)` },
        }}
      >
        {Array.from({ length: count }, (_, i) => (
          <Card key={i}>
            <CardContent sx={{ p: '16px 20px', '&:last-child': { pb: '16px' } }}>
              <Skeleton width='60%' />
              <Skeleton width={56} height={44} />
            </CardContent>
          </Card>
        ))}
      </Box>
    </Region>
  );
}

export function CardsSkeleton({
  count = 3,
  label,
  lines = 3,
}: {
  count?: number;
  label: string;
  lines?: number;
}) {
  return (
    <Region label={label}>
      <Box sx={{ display: 'grid', gap: 2 }}>
        {Array.from({ length: count }, (_, i) => (
          <Card key={i}>
            <CardContent sx={{ display: 'grid', gap: 1 }}>
              <Box sx={{ display: 'flex', gap: 1, alignItems: 'center' }}>
                <Skeleton variant='rounded' width={64} height={22} />
                <Skeleton width='40%' height={28} />
              </Box>
              {Array.from({ length: lines }, (_, j) => (
                <Skeleton key={j} width={`${90 - j * 15}%`} />
              ))}
            </CardContent>
          </Card>
        ))}
      </Box>
    </Region>
  );
}

export function TableSkeleton({ rows = 5, label }: { rows?: number; label: string }) {
  return (
    <Region label={label}>
      <Box sx={{ p: 2, display: 'grid', gap: 1.5 }}>
        <Skeleton width={320} height={40} />
        {Array.from({ length: rows }, (_, i) => (
          <Box key={i} sx={{ display: 'flex', gap: 2, alignItems: 'center' }}>
            <Skeleton variant='rounded' width={20} height={20} />
            <Skeleton width={72} />
            <Skeleton sx={{ flex: 1 }} />
            <Skeleton width={120} />
            <Skeleton variant='rounded' width={90} height={22} />
          </Box>
        ))}
      </Box>
    </Region>
  );
}
