import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { CSRF, USER, mockFetch, renderApp } from '../test/utils';

// The Scans page loads its list on mount, so the shell tests mock it too.
const AUTH = {
  'GET /accounts/api/me/': () => ({ status: 200, body: USER }),
  'GET /scans/api/scans/': () => ({ status: 200, body: [] }),
};

describe('AppShell', () => {
  it('shows the brand, navigation, user and footer', async () => {
    mockFetch({ ...CSRF, ...AUTH });
    renderApp('/');
    expect(await screen.findByRole('heading', { name: 'Scans' })).toBeInTheDocument();
    expect(screen.getByText('RuleBridge')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Scans' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByText(USER.email)).toBeInTheDocument();
    expect(screen.getByText(/Bureau Veritas \d{4}/)).toBeInTheDocument();
  });

  it('keeps both logos in the DOM so CSS can swap them', async () => {
    mockFetch({ ...CSRF, ...AUTH });
    renderApp('/');
    await screen.findByRole('heading', { name: 'Scans' });
    expect(document.querySelector('img.logo-light')).not.toBeNull();
    expect(document.querySelector('img.logo-dark')).not.toBeNull();
  });

  it('toggles the theme, persists the cookie and flips the label', async () => {
    mockFetch({ ...CSRF, ...AUTH });
    renderApp('/');
    const user = userEvent.setup();
    const toggle = await screen.findByRole('button', { name: 'Dark theme' });
    expect(toggle).toHaveAttribute('aria-pressed', 'false');
    await user.click(toggle);
    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(document.cookie).toContain('rulebridge_theme=dark');
    expect(
      await screen.findByRole('button', { name: 'Dark theme', pressed: true }),
    ).toBeInTheDocument();
  });

  it('shows a not found page inside the shell', async () => {
    mockFetch({ ...CSRF, ...AUTH });
    renderApp('/nowhere');
    expect(await screen.findByRole('heading', { name: 'Page not found' })).toBeInTheDocument();
  });

  it('signs out with a CSRF header and returns to the login page', async () => {
    let signedIn = true;
    const { calls } = mockFetch({
      ...CSRF,
      'GET /accounts/api/me/': () =>
        signedIn ? { status: 200, body: USER } : { status: 403, body: {} },
      'POST /accounts/api/logout/': () => {
        signedIn = false;
        return { status: 204 };
      },
    });
    renderApp('/');
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: /^account menu for/i }));
    await user.click(screen.getByRole('menuitem', { name: 'Sign out' }));
    await waitFor(() =>
      expect(screen.getByRole('heading', { name: 'Sign in to RuleBridge' })).toBeInTheDocument(),
    );
    const post = calls.find((call) => call.key === 'POST /accounts/api/logout/');
    expect((post?.init?.headers as Record<string, string>)['X-CSRFToken']).toBe('tok123');
  });

  it('says so when sign out fails', async () => {
    mockFetch({
      ...CSRF,
      ...AUTH,
      'POST /accounts/api/logout/': () => ({ status: 500, body: {} }),
    });
    renderApp('/');
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: /^account menu for/i }));
    await user.click(screen.getByRole('menuitem', { name: 'Sign out' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/could not sign out/i);
  });

  it('names the account on the account menu and the page in the tab title', async () => {
    mockFetch({ ...CSRF, ...AUTH });
    renderApp('/');
    expect(
      await screen.findByRole('button', { name: `Account menu for ${USER.email}` }),
    ).toBeInTheDocument();
    expect(document.title).toBe('Scans · RuleBridge');
  });

  it('wires the menu button to the navigation', async () => {
    mockFetch({ ...CSRF, ...AUTH });
    renderApp('/');
    const user = userEvent.setup();
    // jsdom does not evaluate the md breakpoint, so it treats this button as display:none.
    await screen.findByRole('heading', { name: 'Scans' });
    // jsdom hides this button (display:none below the md breakpoint) and the accessible name of a
    // hidden element is empty, so a role+name query cannot find it. The label attribute still can.
    const menu = screen.getByLabelText('Open navigation');
    expect(menu).toHaveAttribute('aria-controls', 'primary-nav');
    expect(menu).toHaveAttribute('aria-expanded', 'false');
    await user.click(menu);
    expect(menu).toHaveAttribute('aria-expanded', 'true');
  });
});
