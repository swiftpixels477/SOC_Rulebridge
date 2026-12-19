import Chip from '@mui/material/Chip';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { fetchEnvironment } from '../api/scans';

/** The last Test connection result. Nothing is stored on the server; it lasts for the session. */
export const CONNECTION_KEY = ['connection'];

export type Connection = 'connected' | 'unreachable' | null;

export function useConnection() {
  return useQuery<Connection>({
    queryKey: CONNECTION_KEY,
    queryFn: () => null,
    staleTime: Infinity,
    gcTime: Infinity,
  });
}

// Says whether shipping can work, before anyone presses ship. Links to the Environment page.
export function ServerStatus() {
  const environment = useQuery({ queryKey: ['environment'], queryFn: fetchEnvironment });
  const connection = useConnection();
  const settings = environment.data;
  if (!settings) return null;

  const configured = Boolean(
    settings.server_host && settings.ssh_username && settings.has_password,
  );
  let label = 'not tested';
  let color: 'default' | 'success' | 'error' | 'warning' = 'default';
  if (!configured) {
    label = 'not set up';
    color = 'warning';
  } else if (connection.data === 'connected') {
    label = 'connected';
    color = 'success';
  } else if (connection.data === 'unreachable') {
    label = 'unreachable';
    color = 'error';
  }

  return (
    <Chip
      component={Link}
      to='/environment'
      clickable
      size='small'
      variant='outlined'
      color={color}
      label={`Suricata server: ${label}`}
      sx={{ '@media (pointer: coarse)': { minHeight: 44 } }}
    />
  );
}
