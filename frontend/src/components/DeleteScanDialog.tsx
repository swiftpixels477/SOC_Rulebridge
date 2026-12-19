import Alert from '@mui/material/Alert';
import Button from '@mui/material/Button';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogContentText from '@mui/material/DialogContentText';
import DialogTitle from '@mui/material/DialogTitle';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { deleteScan, describeError, type Scan } from '../api/scans';

/** Asks before a scan is deleted, and says what happens to rules already on the server. */
export function DeleteScanDialog({
  scan,
  onClose,
  onDeleted,
}: {
  scan: Scan | null;
  onClose: () => void;
  /** Called after the scan is gone, for example to leave its page. */
  onDeleted?: () => void;
}) {
  const queryClient = useQueryClient();
  const remove = useMutation({
    mutationFn: (id: number) => deleteScan(id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['scans'] });
      void queryClient.invalidateQueries({ queryKey: ['rules'] });
      onClose();
      onDeleted?.();
      queryClient.removeQueries({ queryKey: ['scan', String(scan?.id)] });
    },
  });
  const close = () => {
    if (remove.isPending) return;
    remove.reset();
    onClose();
  };
  return (
    <Dialog open={scan !== null} onClose={close} aria-labelledby='delete-scan-title'>
      <DialogTitle id='delete-scan-title'>Delete this scan?</DialogTitle>
      <DialogContent>
        <DialogContentText>
          {scan &&
            `${scan.filename} (scan ${scan.id}) and its ${scan.finding_count} finding${scan.finding_count === 1 ? '' : 's'} and ${scan.rule_count} rule${scan.rule_count === 1 ? '' : 's'} will be removed from RuleBridge. This cannot be undone.`}
        </DialogContentText>
        {scan && scan.saved_count > 0 && (
          <Alert severity='warning' sx={{ mt: 2 }}>
            {`${scan.saved_count} of its rules are shipped. They stay on the Suricata server until the next time any rule is shipped, which rewrites the server's rule file without them.`}
          </Alert>
        )}
        {remove.isError && (
          <Alert severity='error' sx={{ mt: 2 }}>
            {describeError(remove.error, 'Could not delete the scan. Try again.')}
          </Alert>
        )}
      </DialogContent>
      <DialogActions>
        <Button onClick={close} disabled={remove.isPending}>
          Cancel
        </Button>
        <Button
          color='error'
          variant='contained'
          loading={remove.isPending}
          onClick={() => scan && remove.mutate(scan.id)}
        >
          Delete scan
        </Button>
      </DialogActions>
    </Dialog>
  );
}
