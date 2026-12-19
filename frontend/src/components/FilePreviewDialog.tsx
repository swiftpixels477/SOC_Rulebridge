import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import Typography from '@mui/material/Typography';
import { useState } from 'react';

// Very large files are cut for display only; the whole file is still sent on Start.
const MAX_SHOWN = 200_000;

/** The chosen results file as plain text, before it is scanned. */
export function FilePreviewDialog({
  file,
  onClose,
  onStart,
}: {
  file: { filename: string; text: string; findings: number } | null;
  onClose: () => void;
  onStart: () => void;
}) {
  const [pretty, setPretty] = useState(false);
  let text = file?.text ?? '';
  if (pretty) {
    try {
      text = JSON.stringify(JSON.parse(text), null, 2);
    } catch {
      // Already checked as JSON before this dialog opens; show it as it is.
    }
  }
  const cut = text.length > MAX_SHOWN;
  return (
    <Dialog
      open={file !== null}
      onClose={onClose}
      fullWidth
      maxWidth='md'
      aria-labelledby='file-preview-title'
    >
      <DialogTitle id='file-preview-title'>{file ? file.filename : 'File'}</DialogTitle>
      <DialogContent dividers>
        <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', mb: 1 }}>
          <Typography variant='body2' color='text.secondary'>
            {file &&
              `${file.findings} finding${file.findings === 1 ? '' : 's'} · ${file.text.length.toLocaleString()} characters · not scanned yet`}
          </Typography>
          <Button size='small' onClick={() => setPretty((value) => !value)} aria-pressed={pretty}>
            {pretty ? 'Show as uploaded' : 'Format JSON'}
          </Button>
        </Box>
        <Box
          component='pre'
          tabIndex={0}
          aria-label={`Contents of ${file?.filename ?? 'the file'}`}
          sx={(t) => ({
            m: 0,
            p: 1.5,
            maxHeight: '60vh',
            overflow: 'auto',
            whiteSpace: 'pre-wrap',
            wordBreak: 'break-word',
            fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
            fontSize: 13,
            lineHeight: 1.5,
            borderRadius: 1,
            border: `1px solid ${t.palette.divider}`,
            bgcolor: t.palette.action.hover,
          })}
        >
          {cut ? text.slice(0, MAX_SHOWN) : text}
        </Box>
        {cut && (
          <Typography variant='body2' color='text.secondary' sx={{ mt: 1 }}>
            Only the first 200,000 characters are shown. The whole file is scanned.
          </Typography>
        )}
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Close</Button>
        <Button variant='contained' onClick={onStart}>
          Start
        </Button>
      </DialogActions>
    </Dialog>
  );
}
