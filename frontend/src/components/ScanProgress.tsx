import Box from '@mui/material/Box';
import Card from '@mui/material/Card';
import CardContent from '@mui/material/CardContent';
import LinearProgress from '@mui/material/LinearProgress';
import Typography from '@mui/material/Typography';
import { useEffect, useState } from 'react';
import {
  describeProgress,
  formatDuration,
  progressPercent,
  timeLeft,
  type Scan,
} from '../api/scans';

const STEPS = [
  { stage: 'AI review', label: 'AI review: a category and a summary for each issue' },
  {
    stage: 'AI rule drafts',
    label: 'AI drafts: a Suricata rule and an Elastic SIEM rule for each issue',
  },
  {
    stage: 'Writing rules',
    label: 'Checking the drafts and writing both rules for every finding',
  },
];

/** The time now, updated every second, for the running clock. */
function useNow() {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  return now;
}

/** Shown on a scan page while the worker writes its rules. */
export function ScanProgress({ scan }: { scan: Scan }) {
  const now = useNow();
  const percent = progressPercent(scan);
  const current = STEPS.findIndex((step) => step.stage === scan.stage);
  const since = Date.parse(scan.started_at ?? scan.created_at);
  const left = timeLeft(scan, now);
  return (
    <Card>
      <CardContent sx={{ display: 'grid', gap: 2, p: { xs: 2, md: 3 } }}>
        <Box sx={{ display: 'flex', justifyContent: 'space-between', gap: 2, flexWrap: 'wrap' }}>
          <Typography component='h2' variant='h6'>
            Generating the Suricata and Elastic rules
          </Typography>
          <Typography
            component='p'
            aria-label='Time running'
            sx={{ fontWeight: 700, fontSize: 20, fontVariantNumeric: 'tabular-nums' }}
          >
            {formatDuration(now - since)}
          </Typography>
        </Box>
        <Box role='status' aria-live='polite'>
          <Typography variant='body2' sx={{ mb: 1, fontVariantNumeric: 'tabular-nums' }}>
            {describeProgress(scan)}
            {left !== null && ` \u00b7 about ${formatDuration(left)} left in this step`}
          </Typography>
          <LinearProgress
            variant={percent === null ? 'indeterminate' : 'determinate'}
            value={percent ?? undefined}
            aria-label='Progress of the current step'
          />
        </Box>
        <Box component='ol' sx={{ m: 0, pl: 2.5, display: 'grid', gap: 0.5 }}>
          {STEPS.map((step, index) => (
            <Typography
              key={step.stage}
              component='li'
              variant='body2'
              color={index === current ? 'text.primary' : 'text.secondary'}
              sx={{ fontWeight: index === current ? 700 : 400 }}
              aria-current={index === current ? 'step' : undefined}
            >
              {step.label}
              {current > index ? ' (done)' : ''}
            </Typography>
          ))}
        </Box>
        <Typography variant='body2' color='text.secondary'>
          {`${scan.finding_count.toLocaleString()} findings are stored. The AI looks at each distinct issue once, then a Suricata rule and an Elastic rule are written for every finding. You can leave this page: the work goes on in the background, and this page updates by itself.`}
        </Typography>
      </CardContent>
    </Card>
  );
}
