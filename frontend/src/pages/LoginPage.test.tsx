import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { axe } from 'vitest-axe';
import { describe, expect, it } from 'vitest';
import { CSRF, USER, mockFetch, renderApp } from '../test/utils';

const UNAUTH = { 'GET /accounts/api/me/': () => ({ status: 403, body: { detail: 'no' } }) };

async function fillAndSubmit(email: string, password: string) {
  const user = userEvent.setup();
  await user.type(await screen.findByLabelText(/email/i), email);
  await user.type(screen.getByLabelText(/^password/i), password);
  await user.click(screen.getByRole('button', { name: /sign in/i }));
}

describe('LoginPage', () => {
  it('redirects an unauthenticated visitor to the login page', async () => {
    mockFetch({ ...CSRF, ...UNAUTH });
    renderApp('/');
    expect(
      await screen.findByRole('heading', { name: 'Sign in to RuleBridge' }),
    ).toBeInTheDocument();
  });

  it('signs in with a CSRF header and lands in the shell', async () => {
    const { calls } = mockFetch({
      ...CSRF,
      ...UNAUTH,
      'POST /accounts/api/login/': () => ({ status: 200, body: USER }),
    });
    renderApp('/login');
    await fillAndSubmit('analyst@example.com', 'a-test-value');
    expect(await screen.findByRole('heading', { name: 'Scans' })).toBeInTheDocument();
    const post = calls.find((call) => call.key === 'POST /accounts/api/login/');
    expect((post?.init?.headers as Record<string, string>)['X-CSRFToken']).toBe('tok123');
    expect(JSON.parse(String(post?.init?.body))).toEqual({
      email: 'analyst@example.com',
      password: 'a-test-value',
    });
  });

  it('shows one generic message for a failed sign in', async () => {
    mockFetch({
      ...CSRF,
      ...UNAUTH,
      'POST /accounts/api/login/': () => ({
        status: 400,
        body: { non_field_errors: ['<img src=x onerror=alert(1)>'] },
      }),
    });
    renderApp('/login');
    await fillAndSubmit('analyst@example.com', 'wrong-value');
    expect(await screen.findByRole('alert')).toHaveTextContent('Invalid email or password.');
    expect(document.querySelector('img[src="x"]')).toBeNull();
  });

  it('explains a throttled sign in', async () => {
    mockFetch({
      ...CSRF,
      ...UNAUTH,
      'POST /accounts/api/login/': () => ({ status: 429, body: { detail: 'throttled' } }),
    });
    renderApp('/login');
    await fillAndSubmit('analyst@example.com', 'some-value');
    expect(await screen.findByRole('alert')).toHaveTextContent(/too many attempts/i);
  });

  it('explains missing fields instead of disabling the button', async () => {
    const { calls } = mockFetch({ ...CSRF, ...UNAUTH });
    renderApp('/login');
    const user = userEvent.setup();
    const button = await screen.findByRole('button', { name: /sign in/i });
    expect(button).toBeEnabled();
    await user.click(button);
    expect(await screen.findByText('Enter your email address.')).toBeInTheDocument();
    expect(screen.getByText('Enter your password.')).toBeInTheDocument();
    expect(calls.some((call) => call.key === 'POST /accounts/api/login/')).toBe(false);
  });

  it('can show and hide the password', async () => {
    mockFetch({ ...CSRF, ...UNAUTH });
    renderApp('/login');
    const user = userEvent.setup();
    const field = await screen.findByLabelText(/^password/i);
    expect(field).toHaveAttribute('type', 'password');
    await user.click(screen.getByRole('button', { name: 'Show password' }));
    expect(field).toHaveAttribute('type', 'text');
    await user.click(screen.getByRole('button', { name: 'Hide password' }));
    expect(field).toHaveAttribute('type', 'password');
  });

  it('names the page in the tab title', async () => {
    mockFetch({ ...CSRF, ...UNAUTH });
    renderApp('/login');
    await screen.findByLabelText(/email/i);
    expect(document.title).toBe('Sign in · RuleBridge');
  });

  it.each(['light', 'dark'])('has no accessibility violations (%s)', async (theme) => {
    document.documentElement.dataset.theme = theme;
    mockFetch({ ...CSRF, ...UNAUTH });
    const { container } = renderApp('/login');
    await screen.findByLabelText(/email/i);
    await waitFor(async () => {
      const results = await axe(container);
      expect(results.violations).toEqual([]);
    });
  });
});
