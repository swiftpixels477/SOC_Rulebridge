import { useEffect, useState } from 'react';
import { readThemeCookie, resolveInitialMode, type Mode } from './index';

function currentMode(): Mode {
  const attr = document.documentElement.dataset.theme;
  if (attr === 'dark' || attr === 'light') return attr;
  return resolveInitialMode();
}

/** The data-theme attribute on <html> is the source of truth; React only observes it. */
export function useThemeMode(): Mode {
  const [mode, setMode] = useState<Mode>(currentMode);

  useEffect(() => {
    const observer = new MutationObserver(() => setMode(currentMode()));
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-theme'],
    });
    return () => observer.disconnect();
  }, []);

  // Follow the OS preference only until the user has chosen (cookie present).
  useEffect(() => {
    if (readThemeCookie() || typeof window.matchMedia !== 'function') return undefined;
    const query = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = (event: MediaQueryListEvent) => {
      document.documentElement.dataset.theme = event.matches ? 'dark' : 'light';
    };
    query.addEventListener('change', onChange);
    return () => query.removeEventListener('change', onChange);
  }, []);

  return mode;
}
