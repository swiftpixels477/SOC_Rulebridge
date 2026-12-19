import { describe, expect, it } from 'vitest';
import initScript from '../../public/theme-init.js?raw';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  THEME_CHANGE_EVENT,
  THEME_COOKIE,
  applyThemeMode,
  crystallineTokens,
  readThemeCookie,
} from './index';

// Read from disk: with css:false Vitest turns CSS ?raw imports into empty strings.
const tokensCss = readFileSync(resolve(process.cwd(), 'src/theme/tokens.reference.css'), 'utf8');

// Anchor on the real selector line: the header comment also mentions [data-theme="dark"].
const rootAt = tokensCss.indexOf('\n:root {');
const darkAt = tokensCss.indexOf('\n[data-theme="dark"] {');
const blocks = {
  light: tokensCss.slice(rootAt, darkAt),
  dark: tokensCss.slice(darkAt),
} as const;

// Value of the first literal `--key: value;` in a block, or null when it is a var() alias.
function cssValue(block: string, key: string): string | null {
  const start = block.indexOf('--' + key + ':');
  if (start < 0) return null;
  const value = block.slice(start + key.length + 3, block.indexOf(';', start)).trim();
  return value.startsWith('var(') ? null : value.toLowerCase();
}

describe('theme tokens', () => {
  it('finds both token blocks in tokens.css', () => {
    expect(rootAt).toBeGreaterThan(-1);
    expect(darkAt).toBeGreaterThan(rootAt);
  });

  it('has the same colour keys in light and dark', () => {
    expect(Object.keys(crystallineTokens.dark).sort()).toEqual(
      Object.keys(crystallineTokens.light).sort(),
    );
  });

  it('keeps the canonical page and brand colours', () => {
    expect(crystallineTokens.light['color-bg']).toBe('#fcf9f8');
    expect(crystallineTokens.dark['color-bg']).toBe('#111118');
    expect(crystallineTokens.light['color-brand']).toBe('#000261');
  });

  it.each(['light', 'dark'] as const)('matches tokens.css for every hex token (%s)', (mode) => {
    let checked = 0;
    for (const [key, value] of Object.entries(crystallineTokens[mode])) {
      if (!value.startsWith('#')) continue;
      const fromCss = cssValue(blocks[mode], key);
      if (fromCss === null) continue;
      expect({ key, value: value.toLowerCase() }).toEqual({ key, value: fromCss });
      checked += 1;
    }
    expect(checked).toBeGreaterThan(20);
  });
});

describe('dark mode primitives', () => {
  it('uses the RuleBridge cookie and event names', () => {
    expect(THEME_COOKIE).toBe('rulebridge_theme');
    expect(THEME_CHANGE_EVENT).toBe('rulebridge:themechange');
  });

  it('has a blocking init script that reads the same cookie', () => {
    expect(initScript).toContain(THEME_COOKIE);
  });

  it('sets the attribute and the cookie and announces the change', () => {
    let detail: unknown = null;
    const listener = (event: Event) => {
      detail = (event as CustomEvent).detail;
    };
    document.addEventListener(THEME_CHANGE_EVENT, listener);
    applyThemeMode('dark');
    document.removeEventListener(THEME_CHANGE_EVENT, listener);
    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(readThemeCookie()).toBe('dark');
    expect(detail).toEqual({ theme: 'dark' });
  });

  it('treats anything other than dark as light', () => {
    expect(applyThemeMode('nonsense' as 'light')).toBe('light');
    expect(document.documentElement.dataset.theme).toBe('light');
  });
});
