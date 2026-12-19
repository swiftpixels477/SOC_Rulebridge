import Alert from '@mui/material/Alert';
import Button from '@mui/material/Button';
import Snackbar from '@mui/material/Snackbar';
import { useEffect, useState } from 'react';

const CHECK_EVERY_MS = 60_000;
const SCRIPT_RE = /src="(\/assets\/index-[^"]+\.js)"/;

/** The app bundle this tab is running, or null in development and tests. */
function currentBundle(): string | null {
  const script = document.querySelector<HTMLScriptElement>('script[src*="/assets/index-"]');
  return script ? new URL(script.src).pathname : null;
}

/**
 * A tab left open keeps running the old app after the server is updated. This checks the
 * start page now and then (and when the tab comes back into view) and offers a reload when
 * a new version is out.
 */
export function UpdateBanner() {
  const [outdated, setOutdated] = useState(false);
  useEffect(() => {
    const running = currentBundle();
    if (!running) return;
    let stopped = false;
    const check = async () => {
      try {
        const page = await fetch('/', { cache: 'no-store', credentials: 'same-origin' });
        const latest = SCRIPT_RE.exec(await page.text())?.[1];
        if (!stopped && latest && latest !== running) setOutdated(true);
      } catch {
        // Offline or the server is restarting: try again later.
      }
    };
    const timer = window.setInterval(() => void check(), CHECK_EVERY_MS);
    const onVisible = () => {
      if (document.visibilityState === 'visible') void check();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      stopped = true;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);

  return (
    <Snackbar open={outdated} anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}>
      <Alert
        severity='info'
        variant='filled'
        action={
          <Button color='inherit' size='small' onClick={() => window.location.reload()}>
            Reload
          </Button>
        }
      >
        A new version of RuleBridge is available.
      </Alert>
    </Snackbar>
  );
}
