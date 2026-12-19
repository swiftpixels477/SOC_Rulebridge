import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ENVIRONMENT } from '../test/fixtures';
import { CSRF, USER, mockFetch, renderApp } from '../test/utils';

const ME = { 'GET /accounts/api/me/': () => ({ status: 200, body: USER }) };
const LOAD = { 'GET /scans/api/environment/': () => ({ status: 200, body: ENVIRONMENT }) };

afterEach(() => vi.unstubAllGlobals());

describe('EnvironmentPage', () => {
  it('is in the left menu and shows the target and the Suricata server', async () => {
    mockFetch({ ...ME, ...LOAD });
    renderApp('/environment');
    expect(await screen.findByLabelText('Suricata server IP address')).toHaveValue('192.168.56.10');
    expect(screen.getByLabelText('Target IP address')).toHaveValue('192.168.56.20');
    expect(screen.getByLabelText('SSH username')).toHaveValue('analyst');
    expect(screen.getByRole('link', { name: 'Environment' })).toHaveAttribute(
      'aria-current',
      'page',
    );
  });

  it('has no SIEM login fields', async () => {
    mockFetch({ ...ME, ...LOAD });
    renderApp('/environment');
    await screen.findByLabelText('Suricata server IP address');
    expect(document.body.textContent).not.toMatch(/SIEM/i);
  });

  it('never shows the saved SSH password and does not send it when left empty', async () => {
    const { calls } = mockFetch({
      ...ME,
      ...LOAD,
      ...CSRF,
      'PUT /scans/api/environment/': () => ({ status: 200, body: ENVIRONMENT }),
    });
    renderApp('/environment');
    const field = await screen.findByLabelText('SSH password');
    expect(field).toHaveValue('');
    expect(field).toHaveAttribute('type', 'password');
    expect(screen.getByText(/A password is saved/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Save settings' }));
    const put = calls.find((call) => call.key === 'PUT /scans/api/environment/');
    const body = JSON.parse(String(put?.init?.body));
    expect(body.server_host).toBe('192.168.56.10');
    expect(body.ssh_port).toBe(22);
    expect(body).not.toHaveProperty('ssh_password');
  });

  it('shows the field message when the server refuses a value', async () => {
    mockFetch({
      ...ME,
      ...LOAD,
      ...CSRF,
      'PUT /scans/api/environment/': () => ({
        status: 400,
        body: {
          server_host: [
            'The Suricata server address must be an IP address, for example 192.168.56.10.',
          ],
        },
      }),
    });
    renderApp('/environment');
    await userEvent.click(await screen.findByRole('button', { name: 'Save settings' }));
    expect(await screen.findByText(/must be an IP address/)).toBeInTheDocument();
  });

  it('reports the result of Test connection', async () => {
    mockFetch({
      ...ME,
      ...LOAD,
      ...CSRF,
      'POST /scans/api/environment/check/': () => ({
        status: 200,
        body: {
          user: 'analyst',
          sudo: true,
          suricata: 'This is Suricata version 7.0.0',
          host_key: '',
        },
      }),
    });
    renderApp('/environment');
    await userEvent.click(await screen.findByRole('button', { name: 'Test connection' }));
    expect(await screen.findByText(/Connected as analyst/)).toBeInTheDocument();
  });

  it('checks the fields before saving and explains the problem next to the field', async () => {
    const { calls } = mockFetch({
      ...ME,
      ...LOAD,
      ...CSRF,
      'PUT /scans/api/environment/': () => ({ status: 200, body: ENVIRONMENT }),
    });
    renderApp('/environment');
    const port = await screen.findByLabelText('SSH port');
    await userEvent.clear(port);
    await userEvent.type(port, '99999');
    await userEvent.tab();
    expect(await screen.findByText('Enter a port from 1 to 65535.')).toBeInTheDocument();
    expect(port).toHaveAttribute('aria-invalid', 'true');
    await userEvent.click(screen.getByRole('button', { name: 'Save settings' }));
    expect(calls.some((call) => call.key === 'PUT /scans/api/environment/')).toBe(false);
    expect(port).toHaveFocus();
  });

  it('shows the Suricata server state in the header', async () => {
    mockFetch({
      ...ME,
      ...LOAD,
      ...CSRF,
      'POST /scans/api/environment/check/': () => ({
        status: 200,
        body: { user: 'analyst', sudo: true, suricata: 'Suricata 7.0.0', host_key: '' },
      }),
    });
    renderApp('/environment');
    expect(
      await screen.findByRole('link', { name: 'Suricata server: not tested' }),
    ).toHaveAttribute('href', '/environment');
    await userEvent.click(screen.getByRole('button', { name: 'Test connection' }));
    expect(
      await screen.findByRole('link', { name: 'Suricata server: connected' }),
    ).toBeInTheDocument();
  });

  it('shows and hides the typed password', async () => {
    mockFetch({ ...ME, ...LOAD });
    renderApp('/environment');
    const user = userEvent.setup();
    const box = await screen.findByLabelText('SSH password');
    expect(box).toHaveAttribute('type', 'password');
    await user.click(screen.getByRole('button', { name: 'Show password' }));
    expect(box).toHaveAttribute('type', 'text');
    await user.click(screen.getByRole('button', { name: 'Hide password' }));
    expect(box).toHaveAttribute('type', 'password');
  });
});
