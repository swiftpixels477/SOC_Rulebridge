import Typography from '@mui/material/Typography';
import { Link } from 'react-router-dom';
import { PageHeader } from '../components/PageHeader';

export function NotFoundPage() {
  return (
    <>
      <PageHeader eyebrow='Error 404' title='Page not found' />
      <Typography>
        That page does not exist. <Link to='/'>Back to scans</Link>
      </Typography>
    </>
  );
}
