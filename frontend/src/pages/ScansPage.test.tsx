import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { FINDING, SCAN, scanDetail } from '../test/fixtures';
import { CSRF, USER, mockFetch, renderApp } from '../test/utils';

const ME = { 'GET /accounts/api/me/': () => ({ status: 200, body: USER }) };
const NONE = { 'GET /scans/api/scans/': () => ({ status: 200, body: [] }) };

function jsonFile(content: string, name = 'results.json') {
  return new File([content], name, { type: 'application/json' });
}

afterEach(() => vi.unstubAllGlobals());

describe('ScansPage', () => {
  it('shows an empty state and the upload area', async () => {
    mockFetch({ ...ME, ...NONE });
    renderApp('/');
    expect(await screen.findByText(/No scans yet/i)).toBeInTheDocument();
    expect(screen.getByText('Drop results.json here or browse')).toBeInTheDocument();
  });

  it('shows a Start button after a file is chosen, then opens the scan', async () => {
    const { calls } = mockFetch({
      ...ME,
      ...NONE,
      ...CSRF,
      'POST /scans/api/scans/': () => ({
        status: 201,
        body: { scan: SCAN, skipped: [{ index: 2, reason: 'missing host' }] },
      }),
      'GET /scans/api/scans/3/': () => ({
        status: 200,
        body: scanDetail(SCAN, [FINDING]),
      }),
    });
    renderApp('/');
    const data = { findings: [{ title: 'Open RDP', host: '10.0.0.5', port: 3389 }] };
    await userEvent.upload(await screen.findByTestId('file-input'), jsonFile(JSON.stringify(data)));
    expect(screen.getByText(/^1 finding · /)).toBeInTheDocument();
    await userEvent.click(await screen.findByRole('button', { name: 'Start' }));
    expect(await screen.findByRole('heading', { name: 'results.json' })).toBeInTheDocument();
    expect(screen.getByText('Finding 2: missing host')).toBeInTheDocument();
    const post = calls.find((call) => call.key === 'POST /scans/api/scans/');
    expect(JSON.parse(String(post?.init?.body))).toMatchObject({ filename: 'results.json' });
  });

  it('has no option to ship on Start and never asks for it', async () => {
    const { calls } = mockFetch({
      ...ME,
      ...NONE,
      ...CSRF,
      'POST /scans/api/scans/': () => ({ status: 201, body: { scan: SCAN, skipped: [] } }),
      'GET /scans/api/scans/3/': () => ({
        status: 200,
        body: scanDetail(SCAN, [FINDING]),
      }),
    });
    renderApp('/');
    const data = [{ title: 'Open RDP', host: '10.0.0.5', port: 3389 }];
    await userEvent.upload(await screen.findByTestId('file-input'), jsonFile(JSON.stringify(data)));
    expect(screen.queryByRole('checkbox', { name: /ship/i })).not.toBeInTheDocument();
    expect(screen.getByText(/Nothing is approved or shipped on Start/)).toBeInTheDocument();
    await userEvent.click(await screen.findByRole('button', { name: 'Start' }));
    await screen.findByRole('heading', { name: 'results.json' });
    const post = calls.find((call) => call.key === 'POST /scans/api/scans/');
    expect(JSON.parse(String(post?.init?.body))).not.toHaveProperty('auto_ship');
  });

  it('shows the chosen file as plain text before it is scanned', async () => {
    const { calls } = mockFetch({ ...ME, ...NONE, ...CSRF });
    renderApp('/');
    const user = userEvent.setup();
    const raw = '[{"title":"Open RDP","host":"10.0.0.5","port":3389}]';
    await user.upload(await screen.findByTestId('file-input'), jsonFile(raw, 'mine.json'));
    await user.click(await screen.findByRole('button', { name: 'View file' }));
    const dialog = await screen.findByRole('dialog', { name: 'mine.json' });
    expect(screen.getByLabelText('Contents of mine.json')).toHaveTextContent(raw);
    expect(dialog).toHaveTextContent('1 finding');
    await user.click(screen.getByRole('button', { name: 'Format JSON' }));
    expect(screen.getByLabelText('Contents of mine.json').textContent).toContain(
      '\n  {\n    "title": "Open RDP"',
    );
    await user.click(screen.getByRole('button', { name: 'Close' }));
    expect(calls.some((call) => call.key === 'POST /scans/api/scans/')).toBe(false);
  });

  it('scans a repeat, then says on the scan page that it was already scanned', async () => {
    const copy = { ...SCAN, id: 9, filename: 'copy.json', rule_count: 0, duplicate_count: 2 };
    const { calls } = mockFetch({
      ...ME,
      ...CSRF,
      'GET /scans/api/scans/': () => ({ status: 200, body: [SCAN] }),
      'POST /scans/api/scans/': () => ({
        status: 201,
        body: {
          scan: copy,
          skipped: [],
          new_rules: 0,
          merged_rules: 1,
          already_scanned: {
            id: 3,
            filename: 'results.json',
            created_at: SCAN.created_at,
            finding_count: 1,
          },
        },
      }),
      'GET /scans/api/scans/9/': () => ({ status: 200, body: scanDetail(copy, []) }),
      'DELETE /scans/api/scans/9/': () => ({ status: 204 }),
    });
    renderApp('/');
    const user = userEvent.setup();
    const data = [{ title: 'Open RDP', host: '10.0.0.5', port: 3389 }];
    await user.upload(
      await screen.findByTestId('file-input'),
      jsonFile(JSON.stringify(data), 'copy.json'),
    );
    await user.click(await screen.findByRole('button', { name: 'Start' }));
    expect(await screen.findByText(/Already scanned\./)).toBeInTheDocument();
    expect(screen.getByText(/already scanned in results.json \(scan 3\)/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Open scan 3' })).toHaveAttribute('href', '/scans/3');
    await user.click(screen.getByRole('button', { name: 'Delete this copy' }));
    await user.click(await screen.findByRole('button', { name: 'Delete scan' }));
    await waitFor(() =>
      expect(calls.some((call) => call.key === 'DELETE /scans/api/scans/9/')).toBe(true),
    );
    expect(await screen.findByText('Upload scan results')).toBeInTheDocument();
  }, 20000);

  it('shows the server message when the AI review fails', async () => {
    mockFetch({
      ...ME,
      ...NONE,
      ...CSRF,
      'POST /scans/api/scans/': () => ({
        status: 502,
        body: { detail: 'The AI review step is unavailable. Nothing was uploaded.' },
      }),
    });
    renderApp('/');
    const data = [{ title: 'Open RDP', host: '10.0.0.5' }];
    await userEvent.upload(await screen.findByTestId('file-input'), jsonFile(JSON.stringify(data)));
    await userEvent.click(await screen.findByRole('button', { name: 'Start' }));
    expect(await screen.findByText(/Nothing was uploaded/)).toBeInTheDocument();
  });

  it('rejects a file that is not JSON', async () => {
    mockFetch({ ...ME, ...NONE });
    renderApp('/');
    await userEvent.upload(await screen.findByTestId('file-input'), jsonFile('not json'));
    expect(await screen.findByText(/not valid JSON/i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Start' })).not.toBeInTheDocument();
  });

  it('rejects JSON that has no findings list', async () => {
    mockFetch({ ...ME, ...NONE });
    renderApp('/');
    await userEvent.upload(await screen.findByTestId('file-input'), jsonFile('{"a": 1}'));
    expect(await screen.findByText(/no findings list/i)).toBeInTheDocument();
  });

  it('deletes a previous scan after confirming', async () => {
    let list = [SCAN, { ...SCAN, id: 4, filename: 'second.json', saved_count: 1 }];
    const { calls } = mockFetch({
      ...ME,
      ...CSRF,
      'GET /scans/api/scans/': () => ({ status: 200, body: list }),
      'DELETE /scans/api/scans/4/': () => {
        list = [SCAN];
        return { status: 204 };
      },
    });
    renderApp('/');
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Delete second.json, scan 4' }));
    expect(screen.getByRole('dialog', { name: 'Delete this scan?' })).toBeInTheDocument();
    expect(screen.getByText(/1 of its rules are shipped/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Delete scan' }));
    await vi.waitFor(() => expect(screen.queryByText('second.json')).not.toBeInTheDocument());
    expect(calls.some((call) => call.key === 'DELETE /scans/api/scans/4/')).toBe(true);
    expect(screen.getByText('results.json')).toBeInTheDocument();
  });

  it('keeps the scan when the delete is cancelled', async () => {
    const { calls } = mockFetch({
      ...ME,
      'GET /scans/api/scans/': () => ({ status: 200, body: [SCAN] }),
    });
    renderApp('/');
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Delete results.json, scan 3' }));
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    await vi.waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(calls.some((call) => call.key.startsWith('DELETE'))).toBe(false);
    expect(screen.getByText('results.json')).toBeInTheDocument();
  });
});
