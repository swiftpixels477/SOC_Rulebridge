import Box from '@mui/material/Box';
import Card from '@mui/material/Card';
import CardActionArea from '@mui/material/CardActionArea';
import CardContent from '@mui/material/CardContent';
import Typography from '@mui/material/Typography';

type Tone = 'neutral' | 'warning' | 'info' | 'success';

// The dot beside the label; the label and number still say everything in words.
const TONE_TOKEN: Record<Tone, string> = {
  neutral: 'color-text-faint',
  warning: 'color-warning-text',
  info: 'color-brand-indigo',
  success: 'color-success-icon',
};

// With onSelect the card is a toggle button, used as a filter.
export function StatCard({
  label,
  value,
  hint,
  tone = 'neutral',
  selected = false,
  onSelect,
}: {
  label: string;
  value: number | string;
  hint?: string;
  tone?: Tone;
  selected?: boolean;
  onSelect?: () => void;
}) {
  const content = (
    <CardContent sx={{ p: '16px 20px', '&:last-child': { pb: '16px' } }}>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
        <Box
          aria-hidden='true'
          sx={(t) => ({
            width: 8,
            height: 8,
            borderRadius: '50%',
            backgroundColor: t.palette.crystalline[TONE_TOKEN[tone]],
          })}
        />
        <Typography variant='body2' sx={{ fontWeight: 600 }}>
          {label}
        </Typography>
      </Box>
      <Typography
        component='p'
        variant='h4'
        sx={{ mt: 1, fontSize: 30, fontWeight: 800, fontVariantNumeric: 'tabular-nums' }}
      >
        {value}
      </Typography>
      {hint && (
        <Typography variant='body2' color='text.secondary'>
          {hint}
        </Typography>
      )}
    </CardContent>
  );
  return (
    <Card
      sx={(t) => ({
        outline: selected ? `2px solid ${t.palette.primary.main}` : 'none',
        outlineOffset: -2,
        transition: 'box-shadow .15s ease, transform .15s ease',
        ...(onSelect && { '&:hover': { transform: 'translateY(-1px)' } }),
      })}
    >
      {onSelect ? (
        <CardActionArea onClick={onSelect} aria-pressed={selected} sx={{ height: '100%' }}>
          {content}
        </CardActionArea>
      ) : (
        content
      )}
    </Card>
  );
}
