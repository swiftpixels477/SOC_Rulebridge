import Box from '@mui/material/Box';
import Card from '@mui/material/Card';
import CardContent from '@mui/material/CardContent';
import Chip from '@mui/material/Chip';
import Typography from '@mui/material/Typography';
import type { FindingDetail } from '../api/scans';
import { SeverityChip } from './Chips';
import { RulePanel } from './RulePanel';

function target(finding: FindingDetail): string {
  const { host, port, protocol } = finding;
  return `${host}${port ? ':' + port : ''} · ${protocol.toUpperCase()}`;
}

/** One finding from the scan, with the Suricata rule that was written for it. */
export function FindingCard({
  finding,
  onChanged,
}: {
  finding: FindingDetail;
  onChanged: () => void;
}) {
  return (
    <Card component='article' aria-label={finding.title}>
      <CardContent sx={{ display: 'grid', gap: 2, p: { xs: 2, md: 3 } }}>
        <Box>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
            <SeverityChip severity={finding.severity} />
            <Typography component='h2' variant='h6'>
              {finding.title}
            </Typography>
          </Box>
          <Typography variant='body2' color='text.secondary' sx={{ mt: 0.5 }}>
            {target(finding)}
            {finding.ref ? ` · ${finding.ref}` : ''}
          </Typography>
        </Box>

        {finding.ai_summary && (
          <Box>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 0.5 }}>
              <Typography variant='overline' color='text.secondary'>
                AI review
              </Typography>
              {finding.category && (
                <Chip size='small' variant='outlined' label={finding.category.replace(/-/g, ' ')} />
              )}
            </Box>
            <Typography>{finding.ai_summary}</Typography>
          </Box>
        )}
        {finding.description && <Typography>{finding.description}</Typography>}
        {finding.cves.length > 0 && (
          <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
            {finding.cves.map((cve) => (
              <Chip key={cve} size='small' variant='outlined' label={cve} />
            ))}
          </Box>
        )}

        {finding.rules.length === 0 && (
          <Typography variant='body2' color='text.secondary'>
            No rule was written for this finding.
          </Typography>
        )}
        {finding.rules.map((rule) => (
          <RulePanel key={rule.id} rule={rule} onChanged={onChanged} />
        ))}
      </CardContent>
    </Card>
  );
}
