import Box from '@mui/material/Box';
import Card from '@mui/material/Card';
import CardActionArea from '@mui/material/CardActionArea';
import IconButton from '@mui/material/IconButton';
import Typography from '@mui/material/Typography';
import { Link } from 'react-router-dom';
import { describeProgress, isWorking, type Scan } from '../api/scans';
import { TrashIcon } from './icons';

function plural(count: number, word: string) {
  return `${count} ${word}${count === 1 ? '' : 's'}`;
}

/** Where a scan stands, in words: what still needs an analyst, or that it is done. */
function progress(scan: Scan): { text: string; tone: 'warning' | 'success' | 'slate' | 'error' } {
  if (isWorking(scan)) return { text: describeProgress(scan), tone: 'slate' };
  if (scan.state === 'failed') return { text: 'Writing the rules failed', tone: 'error' };
  const waiting = scan.rule_count - scan.saved_count;
  if (scan.rule_count === 0) {
    return scan.duplicate_count > 0
      ? { text: 'All rules already exist', tone: 'slate' }
      : { text: 'No rules', tone: 'slate' };
  }
  if (waiting > 0) return { text: `${plural(waiting, 'rule')} to review`, tone: 'warning' };
  return { text: 'All rules approved', tone: 'success' };
}

const TONE: Record<'warning' | 'success' | 'slate' | 'error', string> = {
  error: 'error',
  warning: 'warning',
  success: 'success',
  slate: 'badge-slate',
};

function Count({ label, value }: { label: string; value: number }) {
  return (
    <Box>
      <Typography
        component='span'
        sx={{ display: 'block', fontSize: 20, fontWeight: 800, fontVariantNumeric: 'tabular-nums' }}
      >
        {value}
      </Typography>
      <Typography component='span' variant='caption' color='text.secondary'>
        {label}
      </Typography>
    </Box>
  );
}

/** One previous scan. The whole card opens it; the bin button beside it deletes it. */
export function ScanCard({ scan, onDelete }: { scan: Scan; onDelete: (scan: Scan) => void }) {
  const state = progress(scan);
  return (
    <Card
      component='article'
      aria-label={`${scan.filename}, scan ${scan.id}`}
      sx={(t) => ({
        position: 'relative',
        height: '100%',
        transition: 'transform .15s ease, border-color .15s ease',
        border: `1px solid ${t.palette.divider}`,
        '&:hover': { transform: 'translateY(-1px)', borderColor: t.palette.primary.main },
        '&:focus-within': { borderColor: t.palette.primary.main },
      })}
    >
      <CardActionArea
        component={Link}
        to={`/scans/${scan.id}`}
        aria-label={`Open ${scan.filename}, scan ${scan.id}`}
        sx={{ height: '100%', p: 2.5, pr: 7, display: 'grid', alignContent: 'start', gap: 2 }}
      >
        <Box sx={{ minWidth: 0 }}>
          <Typography component='h3' sx={{ fontWeight: 700, fontSize: 16 }} noWrap>
            {scan.filename}
          </Typography>
          <Typography variant='body2' color='text.secondary'>
            {`Scan ${scan.id} \u00b7 ${new Date(scan.created_at).toLocaleString()}`}
          </Typography>
        </Box>
        <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 1 }}>
          <Count label='findings' value={scan.finding_count} />
          <Count label='rules' value={scan.rule_count} />
          <Count label='approved' value={scan.saved_count} />
          <Count label='already exist' value={scan.duplicate_count} />
        </Box>
        <Box
          component='span'
          sx={(t) => ({
            justifySelf: 'start',
            px: 1.25,
            py: 0.25,
            borderRadius: '999px',
            fontSize: 12,
            fontWeight: 600,
            backgroundColor: t.palette.crystalline[`color-${TONE[state.tone]}-bg`],
            color: t.palette.crystalline[`color-${TONE[state.tone]}-text`],
          })}
        >
          {state.text}
        </Box>
      </CardActionArea>
      <IconButton
        size='small'
        color='error'
        onClick={() => onDelete(scan)}
        aria-label={`Delete ${scan.filename}, scan ${scan.id}`}
        title='Delete scan'
        sx={{
          position: 'absolute',
          top: 12,
          right: 12,
          '& svg': { width: 18, height: 18 },
          '@media (pointer: coarse)': { minHeight: 44, minWidth: 44 },
        }}
      >
        <TrashIcon />
      </IconButton>
    </Card>
  );
}
