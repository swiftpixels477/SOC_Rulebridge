import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Card from '@mui/material/Card';
import Chip from '@mui/material/Chip';
import Button from '@mui/material/Button';
import Typography from '@mui/material/Typography';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useSearchParams } from 'react-router-dom';
import {
  describeError,
  describeShip,
  fetchRules,
  shipAllRules,
  shipRule,
  type Rule,
  type ShipResult,
} from '../api/scans';
import { EmptyState } from '../components/EmptyState';
import { ClipboardTextIcon, FilterIcon } from '../components/icons';
import { TableSkeleton } from '../components/LoadingSkeleton';
import { PageHeader } from '../components/PageHeader';
import { RulesTable } from '../components/RulesTable';
import { StatCard } from '../components/StatCard';

// One shared empty list, so the table does not see "new data" on every render.
const NO_RULES: Rule[] = [];

// Ships the chosen rules one after the other; stops at the first one the server refuses.
async function shipChosen(ids: number[]): Promise<ShipResult> {
  let shipped = 0;
  let approved = 0;
  for (const id of ids) {
    const result = await shipRule(id);
    if (!result.ok) return { ok: false, shipped, approved, output: result.output };
    shipped += result.shipped;
    approved += result.approved;
  }
  return { ok: true, shipped, approved, output: '' };
}

export function RulesPage() {
  const [params, setParams] = useSearchParams();
  const scan = params.get('scan') ?? '';
  const status = params.get('status') ?? '';
  const kind = params.get('kind') ?? '';
  const queryClient = useQueryClient();
  const rules = useQuery({
    queryKey: ['rules', scan, status, kind],
    queryFn: () => fetchRules({ scan, status, kind }),
  });

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ['rules'] });
    void queryClient.invalidateQueries({ queryKey: ['scans'] });
    void queryClient.invalidateQueries({ queryKey: ['scan'] });
  };

  const ship = useMutation({
    mutationFn: (ids: number[] | null) => (ids ? shipChosen(ids) : shipAllRules()),
    onSuccess: refresh,
  });

  const update = (key: string, value: string) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    setParams(next, { replace: true });
  };

  const counts = rules.data?.counts;
  const list = rules.data?.results ?? NO_RULES;
  const select = (value: string) => () => update('status', value);

  return (
    <>
      <PageHeader eyebrow='Rules' title='Rules'>
        <Typography color='text.secondary' sx={{ mt: 1 }}>
          Every rule written from your findings: a Suricata rule to detect the attack, and an
          Elastic rule to find its alerts in the SIEM. Pick a card to filter, open a row to edit a
          rule, or tick rows to approve them together. Suricata rules ship when approved.
        </Typography>
      </PageHeader>

      <Box
        role='group'
        aria-label='Rule kind'
        sx={{ display: 'flex', gap: 1, flexWrap: 'wrap', mb: 2 }}
      >
        {[
          ['', 'All kinds'],
          ['suricata', 'Suricata'],
          ['elastic', 'Elastic SIEM'],
        ].map(([value, label]) => (
          <Chip
            key={value}
            label={label}
            color={kind === value ? 'primary' : 'default'}
            variant={kind === value ? 'filled' : 'outlined'}
            aria-pressed={kind === value}
            onClick={() => update('kind', value)}
          />
        ))}
        {scan && <Chip label={`Scan #${scan}`} onDelete={() => update('scan', '')} />}
      </Box>

      <Box
        sx={{
          display: 'grid',
          gap: 2,
          mb: 3,
          gridTemplateColumns: { xs: 'repeat(2, 1fr)', md: 'repeat(5, 1fr)' },
        }}
      >
        <StatCard
          label='Total rules'
          value={counts?.total ?? 0}
          selected={status === ''}
          onSelect={select('')}
        />
        <StatCard
          label='To review'
          tone='warning'
          value={counts?.draft ?? 0}
          selected={status === 'draft'}
          onSelect={select('draft')}
        />
        <StatCard
          label='Approved'
          tone='info'
          value={counts?.saved ?? 0}
          selected={status === 'saved'}
          onSelect={select('saved')}
        />
        <StatCard label='Shipped' tone='success' value={counts?.deployed ?? 0} />
        <StatCard
          label='Already exist'
          value={counts?.duplicate ?? 0}
          selected={status === 'duplicate'}
          onSelect={select('duplicate')}
        />
      </Box>

      {ship.isError && (
        <Alert severity='error' sx={{ mb: 2 }}>
          {describeError(ship.error, 'Could not ship the rules. Try again.')}
        </Alert>
      )}
      {ship.data && (
        <Alert severity={ship.data.ok ? 'success' : 'error'} sx={{ mb: 2 }}>
          {ship.data.ok ? describeShip(ship.data) : 'The Suricata server did not accept the rules.'}
          {ship.data.output && (
            <Box component='span' sx={{ display: 'block', whiteSpace: 'pre-wrap', mt: 0.5 }}>
              {ship.data.output}
            </Box>
          )}
        </Alert>
      )}

      <Card>
        {rules.isPending && <TableSkeleton label='Loading rules' />}
        {rules.isError && (
          <Alert
            severity='error'
            action={
              <Button color='inherit' size='small' onClick={() => void rules.refetch()}>
                Retry
              </Button>
            }
          >
            Could not load the rules. Check your connection and try again.
          </Alert>
        )}
        {rules.isSuccess &&
          list.length === 0 &&
          (counts && counts.total > 0 ? (
            <EmptyState
              icon={<FilterIcon />}
              title='No rules match this filter'
              action={
                <Button
                  variant='outlined'
                  onClick={() => setParams(new URLSearchParams(), { replace: true })}
                >
                  Clear filters
                </Button>
              }
            >
              Pick another card or kind above, or clear the filters to see every rule.
            </EmptyState>
          ) : (
            <EmptyState
              icon={<ClipboardTextIcon />}
              title='No rules yet'
              action={
                <Button variant='contained' component={Link} to='/'>
                  Go to Scans
                </Button>
              }
            >
              Upload a results.json on the Scans page and press Start. Each finding gets two rules.
            </EmptyState>
          ))}
        {list.length > 0 && (
          <RulesTable
            rules={list}
            waitingTotal={counts?.draft ?? 0}
            shipping={ship.isPending}
            onShip={(ids) => ship.mutateAsync(ids)}
            onChanged={refresh}
          />
        )}
      </Card>
    </>
  );
}
