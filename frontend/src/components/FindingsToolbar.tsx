import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import MenuItem from '@mui/material/MenuItem';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import { useEffect, useState } from 'react';
import type { FindingQuery, FindingShow, Severity } from '../api/scans';

const SHOW: { value: FindingShow | ''; label: string }[] = [
  { value: '', label: 'All' },
  { value: 'waiting', label: 'To review' },
  { value: 'approved', label: 'Approved' },
  { value: 'duplicate', label: 'Already exist' },
];
const SEVERITIES: Severity[] = ['critical', 'high', 'medium', 'low', 'info'];

/** Search and filters for a scan's findings. Typing waits a moment before it searches. */
export function FindingsToolbar({
  query,
  onChange,
}: {
  query: FindingQuery;
  onChange: (next: FindingQuery) => void;
}) {
  const [text, setText] = useState(query.q ?? '');
  useEffect(() => {
    if (text === (query.q ?? '')) return;
    const timer = window.setTimeout(() => onChange({ ...query, q: text, page: 1 }), 300);
    return () => window.clearTimeout(timer);
  }, [text, query, onChange]);

  return (
    <Box
      sx={{ display: 'flex', flexWrap: 'wrap', gap: 1.5, alignItems: 'center', mb: 2 }}
      role='search'
      aria-label='Find findings'
    >
      <TextField
        size='small'
        label='Search title, host or CVE'
        value={text}
        onChange={(event) => setText(event.target.value)}
        sx={{ minWidth: { xs: '100%', sm: 260 } }}
      />
      <TextField
        select
        size='small'
        label='Severity'
        value={query.severity ?? ''}
        onChange={(event) =>
          onChange({ ...query, severity: event.target.value as Severity | '', page: 1 })
        }
        sx={{ minWidth: 140 }}
      >
        <MenuItem value=''>All severities</MenuItem>
        {SEVERITIES.map((severity) => (
          <MenuItem key={severity} value={severity} sx={{ textTransform: 'capitalize' }}>
            {severity}
          </MenuItem>
        ))}
      </TextField>
      <Box
        role='group'
        aria-label='Show findings'
        sx={{ display: 'flex', gap: 0.5, flexWrap: 'wrap' }}
      >
        {SHOW.map((item) => {
          const active = (query.show ?? '') === item.value;
          return (
            <Button
              key={item.label}
              size='small'
              variant={active ? 'contained' : 'outlined'}
              aria-pressed={active}
              onClick={() => onChange({ ...query, show: item.value, page: 1 })}
            >
              {item.label}
            </Button>
          );
        })}
      </Box>
    </Box>
  );
}

/** "Showing 51-100 of 300 findings", for the line above the list. */
export function ShowingLine({
  page,
  pageSize,
  total,
}: {
  page: number;
  pageSize: number;
  total: number;
}) {
  const first = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const last = Math.min(total, page * pageSize);
  return (
    <Typography variant='body2' color='text.secondary' role='status' sx={{ mb: 1.5 }}>
      {total === 0
        ? 'No findings match.'
        : `Showing ${first.toLocaleString()}\u2013${last.toLocaleString()} of ${total.toLocaleString()} finding${total === 1 ? '' : 's'}`}
    </Typography>
  );
}
