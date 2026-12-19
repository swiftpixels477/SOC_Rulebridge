import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Card from '@mui/material/Card';
import Typography from '@mui/material/Typography';
import Pagination from '@mui/material/Pagination';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { downloadFile, downloadJson } from '../api/download';
import {
  createMissingRules,
  describeError,
  describeShip,
  fetchExport,
  fetchScan,
  formatDuration,
  isWorking,
  retryScan,
  shipScan,
  type ExistingScan,
  type FindingQuery,
  type SkippedFinding,
} from '../api/scans';
import { DeleteScanDialog } from '../components/DeleteScanDialog';
import { FindingCard } from '../components/FindingCard';
import { FindingsToolbar, ShowingLine } from '../components/FindingsToolbar';
import { EmptyState } from '../components/EmptyState';
import { DownloadIcon, FileTextIcon } from '../components/icons';
import { CardsSkeleton, StatCardsSkeleton } from '../components/LoadingSkeleton';
import { PageHeader } from '../components/PageHeader';
import { ScanProgress } from '../components/ScanProgress';
import { SeverityBar } from '../components/SeverityBar';
import { StatCard } from '../components/StatCard';
import { NotFoundPage } from './NotFoundPage';

export function ScanPage() {
  const { id = '' } = useParams();
  const valid = /^\d+$/.test(id);
  const location = useLocation();
  const skipped = (location.state as { skipped?: SkippedFinding[] } | null)?.skipped ?? [];
  const mergedOnStart = (location.state as { merged?: number } | null)?.merged ?? 0;
  const already = (location.state as { already?: ExistingScan | null } | null)?.already ?? null;
  const navigate = useNavigate();
  const [deleting, setDeleting] = useState(false);
  const queryClient = useQueryClient();
  const [query, setQuery] = useState<FindingQuery>({ page: 1 });
  const changeQuery = useCallback((next: FindingQuery) => setQuery(next), []);
  const scan = useQuery({
    queryKey: ['scan', id, query],
    queryFn: () => fetchScan(id, query),
    // Keep the current page on screen while the next one loads.
    placeholderData: keepPreviousData,
    enabled: valid,
    // While the worker writes the rules, check every 2 seconds.
    refetchInterval: (query) =>
      query.state.data && isWorking(query.state.data.scan) ? 2000 : false,
  });
  const working = scan.data ? isWorking(scan.data.scan) : false;
  // Seen working on this visit, so the moment it finishes gets a "done" message.
  const [watched, setWatched] = useState(false);
  if (working && !watched) setWatched(true);
  const retry = useMutation({ mutationFn: () => retryScan(id), onSuccess: () => refreshAll() });
  const exporter = useMutation({
    mutationFn: () => fetchExport(id),
    onSuccess: (data) =>
      downloadJson(`rulebridge-scan-${id}-${new Date().toISOString().slice(0, 10)}.json`, data),
  });

  function refreshAll() {
    void queryClient.invalidateQueries({ queryKey: ['scan', id] });
    void queryClient.invalidateQueries({ queryKey: ['scans'] });
  }
  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ['scan', id] });
    void queryClient.invalidateQueries({ queryKey: ['scans'] });
    void queryClient.invalidateQueries({ queryKey: ['rules'] });
  };
  const shipAll = useMutation({ mutationFn: () => shipScan(id), onSuccess: refresh });
  const writeMissing = useMutation({
    mutationFn: () => createMissingRules(id),
    onSuccess: refresh,
  });
  const elasticDownload = useMutation({
    mutationFn: () =>
      downloadFile(`/scans/api/scans/${id}/elastic/`, `rulebridge-scan-${id}-elastic.ndjson`),
  });

  if (!valid) return <NotFoundPage />;

  const data = scan.data;
  const merged = data?.scan.merged_count || mergedOnStart;
  // Totals for the whole scan, not only the page on screen.
  const waiting = data?.summary.waiting ?? 0;
  const approvedElastic = data?.summary.approved_elastic ?? 0;
  // Older scans were made before Elastic rules existed: offer to write what is missing.
  const missing = data?.summary.missing ?? 0;
  const filtered = Boolean(query.q?.trim() || query.severity || query.show);
  return (
    <>
      <PageHeader eyebrow={`Scan #${id}`} title={data?.scan.filename ?? 'Scan'}>
        {data && (
          <Typography variant='body2' color='text.secondary' sx={{ mt: 0.5 }}>
            {[
              `Uploaded ${new Date(data.scan.created_at).toLocaleString()}`,
              `${data.scan.finding_count} finding${data.scan.finding_count === 1 ? '' : 's'}`,
              ...(data.scan.skipped_count ? [`${data.scan.skipped_count} skipped`] : []),
              ...(data.scan.started_at && data.scan.finished_at
                ? [
                    `rules written in ${formatDuration(Date.parse(data.scan.finished_at) - Date.parse(data.scan.started_at))}`,
                  ]
                : []),
            ].join(' \u00b7 ')}
          </Typography>
        )}
        <Typography color='text.secondary' sx={{ mt: 1 }}>
          Two rules per finding: a Suricata rule that detects the attack, and an Elastic rule that
          finds its alerts in the SIEM. Approving a Suricata rule ships it to your Suricata server;
          approved Elastic rules are downloaded for Kibana.
        </Typography>
      </PageHeader>

      {scan.isPending && (
        <>
          <StatCardsSkeleton label='Loading scan totals' />
          <CardsSkeleton label='Loading findings' count={3} lines={4} />
        </>
      )}
      {scan.isError && (
        <Alert
          severity='error'
          action={
            <Button color='inherit' size='small' onClick={() => void scan.refetch()}>
              Retry
            </Button>
          }
        >
          Could not load this scan. Check your connection and try again.
        </Alert>
      )}

      {data && working && <ScanProgress scan={data.scan} />}
      {data && data.scan.state === 'failed' && (
        <Alert
          severity='error'
          sx={{ mb: 2 }}
          action={
            <Button
              color='inherit'
              size='small'
              loading={retry.isPending}
              onClick={() => retry.mutate()}
            >
              Try again
            </Button>
          }
        >
          {data.scan.notice || 'Writing the rules failed.'}
          {retry.isError && ` ${describeError(retry.error, 'Could not try again.')}`}
        </Alert>
      )}
      {data && watched && data.scan.state === 'ready' && (
        <Alert severity='success' sx={{ mb: 2 }} role='status'>
          {`Done${
            data.scan.started_at && data.scan.finished_at
              ? ` in ${formatDuration(Date.parse(data.scan.finished_at) - Date.parse(data.scan.started_at))}`
              : ''
          }: ${data.scan.new_count.toLocaleString()} Suricata and ${data.scan.new_count.toLocaleString()} Elastic rule${data.scan.new_count === 1 ? '' : 's'} are waiting for your review.`}
        </Alert>
      )}
      {data && !working && data.scan.state !== 'failed' && data.scan.notice && (
        <Alert severity='info' sx={{ mb: 2 }}>
          {data.scan.notice}
        </Alert>
      )}

      {data && !working && (
        <>
          <Box
            sx={{
              display: 'grid',
              gap: 2,
              mb: 3,
              gridTemplateColumns: { xs: 'repeat(2, 1fr)', md: 'repeat(4, 1fr)' },
            }}
          >
            <StatCard label='Findings' value={data.scan.finding_count} />
            <StatCard label='Rules to review' tone='warning' value={waiting} />
            <StatCard label='Rules approved' tone='success' value={data.scan.saved_count} />
            <StatCard label='Already exist' value={data.scan.duplicate_count} />
          </Box>
          <SeverityBar counts={data.summary.severities} />

          <Box sx={{ display: 'flex', alignItems: 'center', gap: 2, flexWrap: 'wrap', mb: 2 }}>
            <Button component={Link} to='/'>
              All scans
            </Button>
            <Box sx={{ flex: 1 }} />
            <Button
              variant='contained'
              color='primary'
              disabled={waiting === 0 || shipAll.isPending}
              onClick={() => shipAll.mutate()}
            >
              {shipAll.isPending ? 'Working...' : `Approve all (${waiting})`}
            </Button>
            <Button
              variant='outlined'
              startIcon={<DownloadIcon width={16} height={16} />}
              disabled={data.scan.saved_count === 0 || exporter.isPending}
              onClick={() => exporter.mutate()}
            >
              Export JSON
            </Button>
            <Button
              variant='outlined'
              startIcon={<DownloadIcon width={16} height={16} />}
              disabled={approvedElastic === 0 || elasticDownload.isPending}
              onClick={() => elasticDownload.mutate()}
            >
              {`Elastic rules (${approvedElastic})`}
            </Button>
          </Box>
          {data.scan.saved_count === 0 && (
            <Typography variant='body2' color='text.secondary' sx={{ mb: 2 }}>
              Export is available once a rule is approved. Suricata rules need the Suricata server
              set up on the Environment page first.
            </Typography>
          )}
          {shipAll.isError && (
            <Alert severity='error' sx={{ mb: 2 }}>
              {describeError(shipAll.error, 'Could not ship the rules. Try again.')}
            </Alert>
          )}
          {shipAll.data && (
            <Alert severity={shipAll.data.ok ? 'success' : 'error'} sx={{ mb: 2 }}>
              {shipAll.data.ok
                ? describeShip(shipAll.data)
                : 'The Suricata server did not accept the rules. Nothing was installed.'}
              {shipAll.data.output && (
                <Box component='span' sx={{ display: 'block', whiteSpace: 'pre-wrap', mt: 0.5 }}>
                  {shipAll.data.output}
                </Box>
              )}
            </Alert>
          )}
          {missing > 0 && (
            <Alert
              severity='info'
              sx={{ mb: 2 }}
              action={
                <Button
                  color='inherit'
                  size='small'
                  loading={writeMissing.isPending}
                  onClick={() => writeMissing.mutate()}
                >
                  Write them
                </Button>
              }
            >
              {`${missing} finding${missing === 1 ? ' is' : 's are'} missing a rule, for example because the scan is older than Elastic rules.`}
            </Alert>
          )}
          {(writeMissing.isError || elasticDownload.isError) && (
            <Alert severity='error' sx={{ mb: 2 }}>
              {describeError(
                writeMissing.error ?? elasticDownload.error,
                'That did not work. Try again.',
              )}
            </Alert>
          )}
          {exporter.isError && (
            <Alert severity='error' sx={{ mb: 2 }}>
              {describeError(exporter.error, 'Could not export. Try again.')}
            </Alert>
          )}
          {already && already.id !== data.scan.id && (
            <Alert
              severity='warning'
              sx={{ mb: 2 }}
              action={
                <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
                  <Button color='inherit' size='small' component={Link} to={`/scans/${already.id}`}>
                    {`Open scan ${already.id}`}
                  </Button>
                  <Button color='inherit' size='small' onClick={() => setDeleting(true)}>
                    Delete this copy
                  </Button>
                </Box>
              }
            >
              <strong>Already scanned.</strong>
              {` Every finding in this file was already scanned in ${already.filename} (scan ${already.id}). All its rules already exist, so they were merged and crossed out below, and nothing new will be shipped. Delete this copy to keep one scan on the dashboard.`}
            </Alert>
          )}
          <DeleteScanDialog
            scan={deleting ? data.scan : null}
            onClose={() => setDeleting(false)}
            onDeleted={() => void navigate('/')}
          />
          {merged > 0 && !(already && already.id !== data.scan.id) && (
            <Alert severity='info' sx={{ mb: 2 }}>
              {`${merged} finding${merged === 1 ? '' : 's'} already had rules from an earlier scan. ${merged === 1 ? 'Its rules were' : 'Their rules were'} merged with the originals, crossed out below, and will not be shipped again.`}
            </Alert>
          )}
          {skipped.length > 0 && (
            <Alert severity='info' sx={{ mb: 2 }}>
              Some findings in the file were skipped.
              <Box component='ul' sx={{ m: 0, mt: 1, pl: 2.5 }}>
                {skipped.map((item) => (
                  <li key={item.index}>{`Finding ${item.index}: ${item.reason}`}</li>
                ))}
              </Box>
            </Alert>
          )}

          {/* On phones the main action stays on screen while the findings scroll. */}
          {waiting > 0 && (
            <>
              <Box aria-hidden='true' sx={{ display: { xs: 'block', md: 'none' }, height: 72 }} />
              <Box
                sx={(t) => ({
                  display: { xs: 'flex', md: 'none' },
                  position: 'fixed',
                  left: 0,
                  right: 0,
                  bottom: 0,
                  zIndex: 80,
                  px: 2,
                  py: 1.5,
                  backgroundColor: t.palette.background.paper,
                  borderTop: `1px solid ${t.palette.divider}`,
                })}
              >
                <Button
                  fullWidth
                  variant='contained'
                  color='primary'
                  disabled={shipAll.isPending}
                  onClick={() => shipAll.mutate()}
                  aria-label={`Approve all ${waiting} waiting rules`}
                  sx={{ minHeight: 44 }}
                >
                  {shipAll.isPending ? 'Working...' : `Approve all (${waiting})`}
                </Button>
              </Box>
            </>
          )}
          {data.scan.finding_count > 0 && (
            <>
              <FindingsToolbar query={query} onChange={changeQuery} />
              <ShowingLine page={data.page} pageSize={data.page_size} total={data.total} />
            </>
          )}
          {data.findings.length === 0 && !filtered ? (
            <Card>
              <EmptyState icon={<FileTextIcon />} title='No findings in this scan'>
                Every finding in the file was skipped. The notice above says why.
              </EmptyState>
            </Card>
          ) : data.findings.length === 0 ? (
            <Card>
              <EmptyState
                icon={<FileTextIcon />}
                title='No findings match'
                action={
                  <Button variant='outlined' onClick={() => setQuery({ page: 1 })}>
                    Clear filters
                  </Button>
                }
              >
                Try another search, severity or filter.
              </EmptyState>
            </Card>
          ) : (
            <Box sx={{ display: 'grid', gap: 2, opacity: scan.isPlaceholderData ? 0.6 : 1 }}>
              {data.findings.map((finding) => (
                <FindingCard key={finding.id} finding={finding} onChanged={refresh} />
              ))}
            </Box>
          )}
          {data.pages > 1 && (
            <Box sx={{ display: 'flex', justifyContent: 'center', mt: 3 }}>
              <Pagination
                count={data.pages}
                page={data.page}
                onChange={(_, page) => {
                  setQuery((current) => ({ ...current, page }));
                  window.scrollTo({ top: 0 });
                }}
                color='primary'
                aria-label='Pages of findings'
              />
            </Box>
          )}
        </>
      )}
    </>
  );
}
