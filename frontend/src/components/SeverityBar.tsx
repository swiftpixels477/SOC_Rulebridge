import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';
import type { Severity } from '../api/scans';

const ORDER: Severity[] = ['critical', 'high', 'medium', 'low', 'info'];
const TOKEN: Record<Severity, string> = {
  critical: 'critical',
  high: 'high',
  medium: 'medium',
  low: 'low',
  info: 'minimal',
};

/** How the findings split by severity: one stacked bar, and a legend that says it in words. */
export function SeverityBar({ counts: bySeverity }: { counts: Partial<Record<Severity, number>> }) {
  const total = ORDER.reduce((sum, severity) => sum + (bySeverity[severity] ?? 0), 0);
  if (total === 0) return null;
  const counts = ORDER.map((severity) => ({
    severity,
    count: bySeverity[severity] ?? 0,
  })).filter((item) => item.count > 0);
  const summary = counts.map((item) => `${item.count} ${item.severity}`).join(', ');
  return (
    <Box component='figure' sx={{ m: 0, mb: 3 }}>
      <Box
        role='img'
        aria-label={`Findings by severity: ${summary}`}
        sx={(t) => ({
          display: 'flex',
          height: 10,
          borderRadius: '999px',
          overflow: 'hidden',
          gap: '2px',
          backgroundColor: t.palette.action.hover,
        })}
      >
        {counts.map((item) => (
          <Box
            key={item.severity}
            sx={(t) => ({
              flexGrow: item.count,
              flexBasis: 0,
              backgroundColor: t.palette.crystalline[`color-sev-${TOKEN[item.severity]}-text`],
            })}
          />
        ))}
      </Box>
      <Box
        component='figcaption'
        aria-hidden='true'
        sx={{ display: 'flex', flexWrap: 'wrap', gap: 2, mt: 1 }}
      >
        {counts.map((item) => (
          <Box key={item.severity} sx={{ display: 'flex', alignItems: 'center', gap: 0.75 }}>
            <Box
              sx={(t) => ({
                width: 10,
                height: 10,
                borderRadius: '3px',
                backgroundColor: t.palette.crystalline[`color-sev-${TOKEN[item.severity]}-text`],
              })}
            />
            <Typography variant='body2' color='text.secondary'>
              {`${item.count} ${item.severity}`}
            </Typography>
          </Box>
        ))}
      </Box>
    </Box>
  );
}
