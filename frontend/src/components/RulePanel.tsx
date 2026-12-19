import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import Snackbar from '@mui/material/Snackbar';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { describeError, editRule, ruleLabel, shipRule, type RuleCore } from '../api/scans';
import { DeployChip, KindChip, StatusChip } from './Chips';
import { RuleCode } from './RuleCode';
import { changes, checkDraft } from './ruleDraft';

/** A rule that an earlier scan already has: crossed out, linked to the original, not shipped. */
function DuplicatePanel({ rule }: { rule: RuleCore }) {
  const original = rule.duplicate_of;
  return (
    <Box
      component='section'
      aria-label={`${rule.kind === 'elastic' ? 'Elastic' : 'Suricata'} rule that already exists`}
      sx={(t) => ({
        display: 'grid',
        gap: 1.5,
        p: 2,
        borderRadius: 1,
        border: `1px dashed ${t.palette.divider}`,
      })}
    >
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
        <Typography
          component='h3'
          variant='subtitle1'
          sx={{ fontWeight: 600, textDecoration: 'line-through', color: 'text.secondary' }}
        >
          {rule.kind === 'elastic' ? 'Elastic rule' : 'Suricata rule'}
        </Typography>
        <KindChip kind={rule.kind} />
        <StatusChip status='duplicate' />
      </Box>
      <RuleCode
        text={rule.text}
        kind={rule.kind}
        label={`Text of the ${rule.kind} rule that already exists`}
        struck
      />
      <Typography variant='body2' color='text.secondary'>
        {original ? (
          <>
            {`This rule already exists as SID ${original.sid ?? '?'} in `}
            <Link to={`/scans/${original.scan_id}`}>{original.scan_filename}</Link>
            {` (scan ${original.scan_id}). It was merged with that rule and is not shipped again.`}
          </>
        ) : (
          'This rule already existed in an earlier scan and is not shipped again.'
        )}
      </Typography>
    </Box>
  );
}

/** One rule: review it, optionally edit it, then approve it. Approving a Suricata rule ships
 * it to the server; approving an Elastic rule marks it ready for the SIEM export. */
export function RulePanel({ rule, onChanged }: { rule: RuleCore; onChanged: () => void }) {
  if (rule.status === 'duplicate') return <DuplicatePanel rule={rule} />;
  return <EditableRulePanel rule={rule} onChanged={onChanged} />;
}

function EditableRulePanel({ rule, onChanged }: { rule: RuleCore; onChanged: () => void }) {
  const elastic = rule.kind === 'elastic';
  const label = ruleLabel(rule);
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(rule.text);
  const [toast, setToast] = useState('');
  const ship = useMutation({
    mutationFn: () => shipRule(rule.id),
    onSuccess: (result) => {
      if (result.ok)
        setToast(elastic ? `Approved ${label}.` : `Shipped ${label} to the Suricata server.`);
      onChanged();
    },
  });
  const edit = useMutation({
    mutationFn: () => editRule(rule.id, text),
    onSuccess: () => {
      setEditing(false);
      setToast(`Updated ${label}. It needs a new review.`);
      onChanged();
    },
  });
  const problem = editing ? checkDraft(rule, text) : '';
  const diff = editing ? changes(rule.text, text, rule.kind) : { added: [], removed: [] };
  const save = () => {
    if (!problem && text.trim() !== rule.text) edit.mutate();
  };
  const busy = ship.isPending || edit.isPending;
  const name = elastic ? label : `Suricata rule ${rule.sid}`;
  const approved = rule.status === 'saved';
  const approveText = elastic ? 'Approve' : 'Approve and ship';

  const startEdit = () => {
    setText(rule.text);
    ship.reset();
    edit.reset();
    setEditing(true);
  };

  return (
    <Box
      component='section'
      aria-label={name}
      sx={(t) => ({
        display: 'grid',
        gap: 1.5,
        p: 2,
        borderRadius: 1,
        border: `1px solid ${t.palette.divider}`,
      })}
    >
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
        <Typography component='h3' variant='subtitle1' sx={{ fontWeight: 600 }}>
          {name}
        </Typography>
        <KindChip kind={rule.kind} />
        <StatusChip status={rule.status} />
        {!elastic && <DeployChip status={rule.deploy_status} />}
        {rule.source === 'ai' && <Chip size='small' variant='outlined' label='AI draft' />}
        {rule.edited && <Chip size='small' variant='outlined' label='Edited' />}
      </Box>

      {editing ? (
        <>
          <TextField
            label={elastic ? 'Elastic rule (JSON)' : 'Suricata rule text'}
            value={text}
            onChange={(event) => setText(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
                event.preventDefault();
                save();
              } else if (event.key === 'Escape') {
                event.preventDefault();
                setEditing(false);
              }
            }}
            error={Boolean(problem)}
            helperText={problem || 'Ctrl+Enter to update, Escape to cancel.'}
            autoFocus
            multiline
            minRows={elastic ? 12 : 4}
            fullWidth
            spellCheck={false}
            slotProps={{
              input: { sx: { fontFamily: 'ui-monospace, Menlo, Consolas, monospace' } },
            }}
          />
          <Box sx={{ display: 'flex', gap: 1 }}>
            <Button
              variant='contained'
              color='primary'
              disabled={busy || Boolean(problem) || text.trim() === rule.text}
              onClick={save}
            >
              {edit.isPending ? 'Updating...' : 'Update rule'}
            </Button>
            <Button disabled={busy} onClick={() => setEditing(false)}>
              Cancel
            </Button>
          </Box>
          {(diff.added.length > 0 || diff.removed.length > 0) && (
            <Box
              aria-label='Changes'
              role='group'
              sx={(t) => ({
                p: 1.5,
                borderRadius: 1,
                border: `1px solid ${t.palette.divider}`,
                fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
                fontSize: 13,
                display: 'grid',
                gap: 0.5,
              })}
            >
              {diff.removed.map((part, index) => (
                <Box
                  key={`r${index}`}
                  sx={(t) => ({
                    color: t.palette.crystalline['color-error-text'],
                    backgroundColor: t.palette.crystalline['color-error-bg'],
                    px: 1,
                    borderRadius: 0.5,
                  })}
                >
                  {`\u2212 removed: ${part}`}
                </Box>
              ))}
              {diff.added.map((part, index) => (
                <Box
                  key={`a${index}`}
                  sx={(t) => ({
                    color: t.palette.crystalline['color-success-text'],
                    backgroundColor: t.palette.crystalline['color-success-bg'],
                    px: 1,
                    borderRadius: 0.5,
                  })}
                >
                  {`+ added: ${part}`}
                </Box>
              ))}
            </Box>
          )}
        </>
      ) : (
        <>
          <RuleCode text={rule.text} kind={rule.kind} label={`Text of ${name}`} />
          {rule.changed_since_shipped && !approved && (
            <Typography variant='body2' color='text.secondary'>
              This rule was changed after it was shipped. The server keeps running the approved
              version until you approve this one.
            </Typography>
          )}
          {elastic && !approved && (
            <Typography variant='body2' color='text.secondary'>
              Finds this Suricata rule&apos;s alerts in Elastic. Approve it, then download it from
              the scan page and import it in Kibana (Security, Rules, Import).
            </Typography>
          )}
          {approved && (
            <Typography variant='body2' color='text.secondary'>
              Approved{rule.saved_by ? ` by ${rule.saved_by}` : ''}
              {rule.saved_at ? ` on ${new Date(rule.saved_at).toLocaleString()}` : ''}
              {elastic ? ' for the SIEM export.' : ' and shipped to the Suricata server.'}
            </Typography>
          )}
          <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
            <Button
              size='small'
              disabled={busy}
              aria-label={`Edit ${label}`}
              sx={{ '@media (pointer: coarse)': { minHeight: 44, minWidth: 44 } }}
              onClick={startEdit}
            >
              Edit
            </Button>
            <Button
              size='small'
              variant='contained'
              color='primary'
              disabled={busy || approved}
              aria-label={`${approveText} ${label}`}
              sx={{ '@media (pointer: coarse)': { minHeight: 44, minWidth: 44 } }}
              onClick={() => ship.mutate()}
            >
              {ship.isPending
                ? elastic
                  ? 'Approving...'
                  : 'Shipping...'
                : approved
                  ? elastic
                    ? 'Approved'
                    : 'Shipped'
                  : approveText}
            </Button>
          </Box>
        </>
      )}

      {(ship.isError || edit.isError) && (
        <Alert severity='error'>
          {describeError(ship.error ?? edit.error, 'That did not work. Try again.')}
        </Alert>
      )}
      {rule.deploy_output && (
        <Alert severity={rule.deploy_status === 'failed' ? 'error' : 'info'}>
          <Box component='span' sx={{ whiteSpace: 'pre-wrap' }}>
            {rule.deploy_output}
          </Box>
        </Alert>
      )}

      <Snackbar
        open={Boolean(toast)}
        autoHideDuration={5000}
        onClose={() => setToast('')}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
      >
        <Alert severity='success' onClose={() => setToast('')}>
          {toast}
        </Alert>
      </Snackbar>
      {rule.events.length > 0 && (
        <Box component='details'>
          <Box component='summary' sx={{ cursor: 'pointer', typography: 'body2' }}>
            History ({rule.events.length})
          </Box>
          <Box component='ul' sx={{ m: 0, mt: 1, pl: 2.5 }}>
            {rule.events.map((event, index) => (
              <li key={index}>
                <Typography variant='body2'>
                  {new Date(event.created_at).toLocaleString()} · {event.action}
                  {event.ok ? '' : ' (failed)'}
                  {event.user ? ` · ${event.user}` : ''}
                </Typography>
              </li>
            ))}
          </Box>
        </Box>
      )}
    </Box>
  );
}
