import '@testing-library/jest-dom/vitest';
import { configure } from '@testing-library/react';
import { afterEach, beforeEach, vi } from 'vitest';

// The first render of a page is slow when every test file runs in parallel; 1s was flaky.
configure({ asyncUtilTimeout: 5000 });

// jsdom has no matchMedia: report a desktop viewport and no OS dark preference.
beforeEach(() => {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    configurable: true,
    value: (query: string) => ({
      matches: !query.includes('prefers-color-scheme'),
      media: query,
      onchange: null,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      addListener: () => undefined,
      removeListener: () => undefined,
      dispatchEvent: () => false,
    }),
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
  document.cookie = 'rulebridge_theme=; max-age=0; path=/';
  document.documentElement.dataset.theme = 'light';
});
