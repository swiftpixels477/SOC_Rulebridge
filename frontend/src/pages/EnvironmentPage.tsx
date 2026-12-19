import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Card from '@mui/material/Card';
import CardContent from '@mui/material/CardContent';
import Checkbox from '@mui/material/Checkbox';
import FormControlLabel from '@mui/material/FormControlLabel';
import IconButton from '@mui/material/IconButton';
import InputAdornment from '@mui/material/InputAdornment';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  checkEnvironment,
  describeError,
  fetchEnvironment,
  saveEnvironment,
  type Environment,
} from '../api/scans';
import { EyeIcon, EyeOffIcon } from '../components/icons';
import { CardsSkeleton } from '../components/LoadingSkeleton';
import { PageHeader } from '../components/PageHeader';
import { RuleCode } from '../components/RuleCode';
import { CONNECTION_KEY } from '../components/ServerStatus';

interface Form {
  target_host: string;
  server_host: string;
  ssh_port: string;
  ssh_username: string;
  ssh_password: string;
  rules_path: string;
}

type FieldKey = 'target_host' | 'server_host' | 'ssh_port' | 'ssh_username' | 'rules_path';
type Errors = Partial<Record<FieldKey, string>>;

// A quick check in the browser for a clear message next to the field. The server checks again.
function isIp(value: string): boolean {
  const v4 = value.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (v4) return v4.slice(1).every((part) => Number(part) <= 255);
  return value.includes(':') && /^[0-9a-f:.]+$/i.test(value);
}

function validate(form: Form): Errors {
  const errors: Errors = {};
  const target = form.target_host.trim();
  const server = form.server_host.trim();
  const port = form.ssh_port.trim();
  const user = form.ssh_username.trim();
  const path = form.rules_path.trim();
  if (target && !isIp(target))
    errors.target_host = 'Enter an IP address, for example 192.168.56.20.';
  if (server && !isIp(server))
    errors.server_host = 'Enter an IP address, for example 192.168.56.10.';
  if (!/^\d+$/.test(port) || Number(port) < 1 || Number(port) > 65535) {
    errors.ssh_port = 'Enter a port from 1 to 65535.';
  }
  if (user && !/^[A-Za-z0-9_][A-Za-z0-9_.-]{0,31}$/.test(user)) {
    errors.ssh_username = 'Use letters, digits, dots, dashes and underscores, up to 32 characters.';
  }
  if (path && (!path.startsWith('/') || !path.endsWith('.rules'))) {
    errors.rules_path =
      'Enter the full path to a .rules file, for example /etc/suricata/rules/rulebridge.rules.';
  }
  return errors;
}

function EnvironmentForm({ initial }: { initial: Environment }) {
  const queryClient = useQueryClient();
  const formRef = useRef<HTMLFormElement>(null);
  const [form, setForm] = useState<Form>({
    target_host: initial.target_host,
    server_host: initial.server_host,
    ssh_port: String(initial.ssh_port),
    ssh_username: initial.ssh_username,
    ssh_password: '',
    rules_path: initial.rules_path,
  });
  const [forgetKey, setForgetKey] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [clearPassword, setClearPassword] = useState(false);
  const [touched, setTouched] = useState<Partial<Record<FieldKey, boolean>>>({});
  const [attempt, setAttempt] = useState(0);
  const errors = validate(form);

  const save = useMutation({
    mutationFn: () =>
      saveEnvironment({
        target_host: form.target_host.trim(),
        server_host: form.server_host.trim(),
        ssh_port: Number(form.ssh_port),
        ssh_username: form.ssh_username.trim(),
        // Only sent when typed: leaving it empty keeps the saved password.
        ...(form.ssh_password ? { ssh_password: form.ssh_password } : {}),
        rules_path: form.rules_path.trim(),
        forget_host_key: forgetKey,
        clear_password: clearPassword,
      }),
    onSuccess: (data) => {
      queryClient.setQueryData(['environment'], data);
      // New settings have not been tested yet.
      queryClient.setQueryData(CONNECTION_KEY, null);
      setForm((current) => ({ ...current, ssh_password: '' }));
      setForgetKey(false);
      setClearPassword(false);
    },
  });
  const check = useMutation({
    mutationFn: checkEnvironment,
    onSuccess: () => {
      queryClient.setQueryData(CONNECTION_KEY, 'connected');
      void queryClient.invalidateQueries({ queryKey: ['environment'] });
    },
    onError: () => queryClient.setQueryData(CONNECTION_KEY, 'unreachable'),
  });

  // After a refused save, move focus to the first field with a problem.
  useEffect(() => {
    if (attempt === 0) return;
    formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [attempt]);

  const change = (key: keyof Form) => (event: { target: { value: string } }) =>
    setForm((current) => ({ ...current, [key]: event.target.value }));
  const serverMoved = form.server_host !== initial.server_host;

  const shown = (key: FieldKey) => (touched[key] ? errors[key] : undefined);
  const field = (key: FieldKey, hint?: string) => ({
    value: form[key],
    onChange: change(key),
    onBlur: () => setTouched((current) => ({ ...current, [key]: true })),
    error: Boolean(shown(key)),
    helperText: shown(key) ?? hint,
  });

  const submit = (event: FormEvent) => {
    event.preventDefault();
    check.reset();
    if (Object.keys(errors).length > 0) {
      setTouched({
        target_host: true,
        server_host: true,
        ssh_port: true,
        ssh_username: true,
        rules_path: true,
      });
      setAttempt((count) => count + 1);
      return;
    }
    save.mutate();
  };

  return (
    <Box
      component='form'
      ref={formRef}
      onSubmit={submit}
      noValidate
      sx={{ display: 'grid', gap: 3, maxWidth: 640 }}
    >
      <Card>
        <CardContent sx={{ display: 'grid', gap: 2, p: { xs: 2, md: 3 } }}>
          <Typography component='h2' variant='h6'>
            Target
          </Typography>
          <TextField
            label='Target IP address'
            {...field('target_host', 'The machine that was scanned. Shown in the export.')}
          />
        </CardContent>
      </Card>

      <Card>
        <CardContent sx={{ display: 'grid', gap: 2, p: { xs: 2, md: 3 } }}>
          <Typography component='h2' variant='h6'>
            Suricata server
          </Typography>
          <Typography variant='body2' color='text.secondary'>
            Rules are copied to this server over SSH and checked by Suricata before they are loaded.
          </Typography>
          <TextField label='Suricata server IP address' {...field('server_host')} />
          <TextField
            label='SSH port'
            {...field('ssh_port')}
            slotProps={{ htmlInput: { inputMode: 'numeric', pattern: '[0-9]*' } }}
          />
          <TextField label='SSH username' autoComplete='off' {...field('ssh_username')} />
          <TextField
            label='SSH password'
            type={showPassword ? 'text' : 'password'}
            slotProps={{
              input: {
                endAdornment: (
                  <InputAdornment position='end'>
                    <IconButton
                      edge='end'
                      size='small'
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      aria-pressed={showPassword}
                      onClick={() => setShowPassword((value) => !value)}
                      sx={{
                        '& svg': { width: 18, height: 18 },
                        '@media (pointer: coarse)': { minHeight: 44, minWidth: 44 },
                      }}
                    >
                      {showPassword ? <EyeOffIcon /> : <EyeIcon />}
                    </IconButton>
                  </InputAdornment>
                ),
              },
            }}
            value={form.ssh_password}
            onChange={change('ssh_password')}
            autoComplete='new-password'
            helperText={
              serverMoved
                ? 'Changing the server address removes the saved password. Enter it again.'
                : initial.has_password
                  ? 'A password is saved. Leave this empty to keep it.'
                  : 'No password is saved yet.'
            }
          />
          {initial.has_password && (
            <FormControlLabel
              control={
                <Checkbox
                  checked={clearPassword}
                  onChange={(event) => setClearPassword(event.target.checked)}
                />
              }
              label='Remove the saved password'
            />
          )}
          <TextField label='Suricata rules file on the server' {...field('rules_path')} />
          {initial.host_key && (
            <>
              <Box>
                <Typography variant='body2' color='text.secondary'>
                  Server host key (trusted on first connection)
                </Typography>
                <RuleCode text={initial.host_key} kind='suricata' label='Server host key' plain />
              </Box>
              <FormControlLabel
                control={
                  <Checkbox
                    checked={forgetKey}
                    onChange={(event) => setForgetKey(event.target.checked)}
                  />
                }
                label='Forget the host key (after reinstalling the server)'
              />
            </>
          )}

          <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
            <Button type='submit' variant='contained' color='primary' disabled={save.isPending}>
              {save.isPending ? 'Saving...' : 'Save settings'}
            </Button>
            <Button
              variant='outlined'
              disabled={check.isPending || save.isPending}
              onClick={() => check.mutate()}
            >
              {check.isPending ? 'Connecting...' : 'Test connection'}
            </Button>
          </Box>
          <Typography variant='body2' color='text.secondary'>
            Test connection uses the saved settings, so save first.
          </Typography>

          {save.isSuccess && (
            <Alert severity='success'>Settings saved. Press Test connection to check them.</Alert>
          )}
          {save.isError && (
            <Alert severity='error'>
              {describeError(save.error, 'Could not save the settings. Try again.')}
            </Alert>
          )}
          {check.isError && (
            <Alert severity='error'>
              {describeError(check.error, 'Could not connect to the Suricata server.')}
            </Alert>
          )}
          {check.data && (
            <Alert severity={check.data.suricata ? 'success' : 'warning'}>
              {`Connected as ${check.data.user}. `}
              {check.data.sudo ? 'sudo works. ' : 'sudo did not work with this password. '}
              {check.data.suricata
                ? check.data.suricata
                : 'Suricata was not found, so rules cannot be checked or shipped there yet.'}
            </Alert>
          )}
        </CardContent>
      </Card>
    </Box>
  );
}

export function EnvironmentPage() {
  const environment = useQuery({ queryKey: ['environment'], queryFn: fetchEnvironment });
  const data = environment.data;

  return (
    <>
      <PageHeader eyebrow='Environment' title='Environment'>
        <Typography color='text.secondary' sx={{ mt: 1 }}>
          Connection details for the scanned target and the Suricata server that receives the rules.
        </Typography>
      </PageHeader>

      {environment.isPending && <CardsSkeleton label='Loading environment' count={2} lines={4} />}
      {environment.isError && (
        <Alert
          severity='error'
          action={
            <Button color='inherit' size='small' onClick={() => void environment.refetch()}>
              Retry
            </Button>
          }
        >
          Could not load the settings. Check your connection and try again.
        </Alert>
      )}
      {data && <EnvironmentForm initial={data} />}
    </>
  );
}
