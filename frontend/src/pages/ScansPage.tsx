import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Card from '@mui/material/Card';
import Typography from '@mui/material/Typography';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { describeError, fetchScans, isWorking, uploadScan, type Scan } from '../api/scans';
import { DeleteScanDialog } from '../components/DeleteScanDialog';
import { FilePreviewDialog } from '../components/FilePreviewDialog';
import { FileDrop } from '../components/file-drop';
import { EmptyState } from '../components/EmptyState';
import { FileTextIcon } from '../components/icons';
import { CardsSkeleton, StatCardsSkeleton } from '../components/LoadingSkeleton';
import { ScanCard } from '../components/ScanCard';
import { StatCard } from '../components/StatCard';
import { PageHeader } from '../components/PageHeader';

// Kept under nginx's 64 MB body limit, with room for the JSON wrapper.
const MAX_BYTES = 50_000_000;

const FINDINGS_KEYS = [
  'findings',
  'vulnerabilities',
  'results',
  'issues',
  'data',
  'hosts',
  'items',
  'events',
];

function sum(list: Scan[], key: 'finding_count' | 'rule_count' | 'saved_count'): number {
  return list.reduce((total, scan) => total + scan[key], 0);
}

function extractFindings(data: unknown): unknown[] | null {
  if (Array.isArray(data)) return data;
  if (data && typeof data === 'object') {
    for (const key of FINDINGS_KEYS) {
      const val = (data as Record<string, unknown>)[key];
      if (Array.isArray(val)) return val;
    }
  }
  return null;
}

function countFindings(data: unknown): number | null {
  const list = extractFindings(data);
  return list !== null ? list.length : null;
}

/** A file that passed the browser-side check and waits for Start. */
interface Pending {
  filename: string;
  /** The file exactly as it was read, for View file. */
  text: string;
  data: unknown;
  findings: number;
}

// Browser-side pre-check before the file reaches the server.
// Throws with a user-visible message on any problem.
// progress is called so the drop zone bar moves during the parse.
async function validateFile(file: File, progress: (p: number) => void): Promise<Pending> {
  if (file.size > MAX_BYTES) throw new Error('That file is larger than 50 MB.');
  progress(10);
  const text = await file.text();
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error('That file is not valid JSON.');
  }
  progress(20);
  const findings = countFindings(data);
  if (findings === null) {
    throw new Error(
      'No findings list found. Expected a list or an object with one of these keys: ' +
        FINDINGS_KEYS.map((k) => `"${k}"`).join(', ') +
        '.',
    );
  }
  if (findings === 0) throw new Error('The file contains no findings.');
  return { filename: file.name, text, data, findings };
}

export function ScansPage() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [viewing, setViewing] = useState(false);
  const [pending, setPending] = useState<Pending | null>(null);
  const [starting, setStarting] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [toDelete, setToDelete] = useState<Scan | null>(null);
  const scans = useQuery({
    queryKey: ['scans'],
    queryFn: fetchScans,
    // Keep the cards' progress current while the worker writes rules.
    refetchInterval: (query) => (query.state.data?.some(isWorking) ? 3000 : false),
  });

  // FileDrop's upload prop. It only checks the file in the browser: nothing is
  // sent until Start. A thrown Error is shown in red inside the drop zone.
  const checkFile = async (file: File, progress: (p: number) => void) => {
    setUploadError(null);
    setPending(null);
    const checked = await validateFile(file, progress);
    progress(100);
    setPending(checked);
  };

  // Sends the checked file. The AI review makes this slow (minutes, not seconds).
  const start = async () => {
    if (!pending) return;
    setUploadError(null);
    setStarting(true);
    try {
      const result = await uploadScan(pending.filename, pending.data);
      void queryClient.invalidateQueries({ queryKey: ['scans'] });
      void navigate(`/scans/${result.scan.id}`, {
        state: {
          skipped: result.skipped,
          merged: result.merged_rules,
          already: result.already_scanned,
        },
      });
    } catch (err) {
      setUploadError(describeError(err, 'Could not start with that file. Try again.'));
      setStarting(false);
    }
  };

  const list = scans.data ?? [];

  return (
    <>
      <PageHeader eyebrow='Scans' title='Scans'>
        <Typography color='text.secondary' sx={{ mt: 1 }}>
          Upload a results.json to write a Suricata rule and an Elastic rule for each finding. Both
          rules wait for your review before anything is approved or shipped.
        </Typography>
      </PageHeader>

      {/* FileDrop is the card. It checks the file; Start below sends it. */}
      <Box sx={{ mb: 3 }}>
        <FileDrop
          title='Upload scan results'
          hint='JSON up to 50 MB · 20,000 findings'
          subline='results.json from any scanner · findings, vulnerabilities, issues…'
          accept={['.json', 'application/json']}
          acceptLabel='JSON'
          noun='results.json'
          doneWord='ready'
          maxSize={MAX_BYTES}
          multiple={false}
          disabled={starting}
          chips={[
            { label: 'JSON', bg: 'linear-gradient(135deg, #e0e7ff, #c7d2fe)', dot: '#4338ca' },
            { label: 'Nmap', bg: 'linear-gradient(135deg, #d1fae5, #6ee7b7)', dot: '#065f46' },
            { label: 'CVE', bg: 'linear-gradient(135deg, #fee2e2, #fca5a5)', dot: '#991b1b' },
          ]}
          chipsCaption='Try one, drag it in or tap'
          upload={checkFile}
          onRemove={() => {
            setPending(null);
            setUploadError(null);
          }}
        />

        <Box
          sx={{
            mt: 1.5,
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 1.5,
          }}
        >
          <Typography variant='body2' color='text.secondary'>
            Nothing is approved or shipped on Start. You review both rules of every finding first.
          </Typography>
          {pending && (
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, minWidth: 0 }}>
              <Typography variant='body2' color='text.secondary' noWrap>
                {`${pending.findings} finding${pending.findings === 1 ? '' : 's'} · ${pending.filename}`}
              </Typography>
              <Button variant='outlined' onClick={() => setViewing(true)} disabled={starting}>
                View file
              </Button>
              <Button variant='contained' loading={starting} onClick={() => void start()}>
                Start
              </Button>
            </Box>
          )}
        </Box>

        {starting && (
          <Typography variant='body2' color='text.secondary' role='status' sx={{ mt: 1 }}>
            Uploading the file. The rules are then written in the background.
          </Typography>
        )}

        {uploadError && (
          <Alert severity='error' sx={{ mt: 2 }}>
            {uploadError}
          </Alert>
        )}
      </Box>

      <Box
        sx={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', mb: 1.5 }}
      >
        <Typography component='h2' variant='h6'>
          Previous scans
        </Typography>
        {list.length > 0 && (
          <Typography variant='body2' color='text.secondary'>
            {`${list.length} scan${list.length === 1 ? '' : 's'}`}
          </Typography>
        )}
      </Box>

      {scans.isPending && (
        <>
          <StatCardsSkeleton label='Loading totals' />
          <CardsSkeleton label='Loading scans' count={3} lines={2} />
        </>
      )}
      {scans.isError && (
        <Alert
          severity='error'
          action={
            <Button color='inherit' size='small' onClick={() => void scans.refetch()}>
              Retry
            </Button>
          }
        >
          Could not load the scans. Check your connection and try again.
        </Alert>
      )}
      {scans.isSuccess && list.length === 0 && (
        <Card>
          <EmptyState icon={<FileTextIcon />} title='No scans yet'>
            Upload a results.json above and press Start. Each finding gets a Suricata rule and an
            Elastic rule to review.
          </EmptyState>
        </Card>
      )}
      {list.length > 0 && (
        <>
          <Box
            sx={{
              display: 'grid',
              gap: 2,
              mb: 3,
              gridTemplateColumns: { xs: 'repeat(2, 1fr)', md: 'repeat(4, 1fr)' },
            }}
          >
            <StatCard label='Scans' value={list.length} />
            <StatCard label='Findings' value={sum(list, 'finding_count')} />
            <StatCard label='Rules' tone='warning' value={sum(list, 'rule_count')} />
            <StatCard label='Approved' tone='success' value={sum(list, 'saved_count')} />
          </Box>
          <Box
            sx={{
              display: 'grid',
              gap: 2,
              gridTemplateColumns: { xs: '1fr', md: 'repeat(2, 1fr)', xl: 'repeat(3, 1fr)' },
            }}
          >
            {list.map((scan) => (
              <ScanCard key={scan.id} scan={scan} onDelete={setToDelete} />
            ))}
          </Box>
        </>
      )}
      <DeleteScanDialog scan={toDelete} onClose={() => setToDelete(null)} />
      <FilePreviewDialog
        file={viewing ? pending : null}
        onClose={() => setViewing(false)}
        onStart={() => {
          setViewing(false);
          void start();
        }}
      />
    </>
  );
}
