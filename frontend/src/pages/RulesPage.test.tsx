import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { FINDING, SURICATA } from '../test/fixtures';
import { USER, mockFetch, renderApp } from '../test/utils';

const RULE = {
  ...SURICATA,
  scan_id: 3,
  scan_filename: 'results.json',
  finding: { ...FINDING, rules: undefined },
};

const RULE2 = {
  ...RULE,
  id: RULE.id + 1,
  sid: 1000002,
  anchor_sid: 1000002,
  finding: { ...RULE.finding, id: 99, title: 'Weak TLS' },
};

const ME = { 'GET /accounts/api/me/': () => ({ status: 200, body: USER }) };
const LIST = {
  'GET /scans/api/rules/': () => ({
    status: 200,
    body: { counts: { total: 1, draft: 1, saved: 0, deployed: 0 }, results: [RULE] },
  }),
};

afterEach(() => vi.unstubAllGlobals());

describe('RulesPage', () => {
  it('lists the rules with the overview counts', async () => {
    mockFetch({ ...ME, ...LIST });
    renderApp('/rules');
    expect(await screen.findByText('Open RDP')).toBeInTheDocument();
    expect(screen.getByText('Total rules')).toBeInTheDocument();
    expect(screen.getByText('Shipped')).toBeInTheDocument();
    expect(screen.getByText('1000001')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Open scan' })).toHaveAttribute('href', '/scans/3');
  });

  it('shows the rule and its buttons when a row is opened', async () => {
    mockFetch({ ...ME, ...LIST });
    renderApp('/rules');
    await userEvent.click(await screen.findByRole('button', { name: 'Show rule 1000001' }));
    expect(await screen.findByLabelText('Text of Suricata rule 1000001')).toHaveTextContent(
      'msg:"RuleBridge Open RDP"',
    );
    expect(screen.getByRole('button', { name: 'Edit rule 1000001' })).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Approve and ship rule 1000001' }),
    ).toBeInTheDocument();
  });

  it('filters the table by finding title', async () => {
    mockFetch({
      ...ME,
      'GET /scans/api/rules/': () => ({
        status: 200,
        body: { counts: { total: 2, draft: 2, saved: 0, deployed: 0 }, results: [RULE, RULE2] },
      }),
    });
    renderApp('/rules');
    expect(await screen.findByText('Weak TLS')).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText('Filter findings'), 'rdp');
    expect(await screen.findByText('Open RDP')).toBeInTheDocument();
    expect(screen.queryByText('Weak TLS')).not.toBeInTheDocument();
    await userEvent.clear(screen.getByLabelText('Filter findings'));
    await userEvent.type(screen.getByLabelText('Filter findings'), 'nothing matches');
    expect(await screen.findByText('No results.')).toBeInTheDocument();
  });

  it('sorts by SID when the column header is pressed', async () => {
    mockFetch({
      ...ME,
      'GET /scans/api/rules/': () => ({
        status: 200,
        body: { counts: { total: 2, draft: 2, saved: 0, deployed: 0 }, results: [RULE, RULE2] },
      }),
    });
    renderApp('/rules');
    await screen.findByText('Weak TLS');
    await userEvent.click(screen.getByRole('button', { name: 'SID' }));
    await userEvent.click(screen.getByRole('button', { name: 'SID' }));
    const sids = screen.getAllByText(/^100000[12]$/).map((cell) => cell.textContent);
    expect(sids).toEqual(['1000002', '1000001']);
  });

  it('ships only the ticked rules', async () => {
    const { calls } = mockFetch({
      ...ME,
      'GET /scans/api/rules/': () => ({
        status: 200,
        body: { counts: { total: 2, draft: 2, saved: 0, deployed: 0 }, results: [RULE, RULE2] },
      }),
      'GET /accounts/api/csrf/': () => ({ status: 200, body: { csrfToken: 'tok123' } }),
      [`POST /scans/api/rules/${RULE.id}/ship/`]: () => ({
        status: 200,
        body: { ok: true, output: '', shipped: 1, approved: 0 },
      }),
    });
    renderApp('/rules');
    await userEvent.click(await screen.findByRole('checkbox', { name: 'Select rule 1000001' }));
    expect(screen.getByText('1 of 2 selected')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Approve selected (1)' }));
    expect(
      await screen.findByText(/Shipped 1 Suricata rule to the Suricata server/),
    ).toBeInTheDocument();
    expect(calls.some((call) => call.key === `POST /scans/api/rules/${RULE.id}/ship/`)).toBe(true);
    expect(calls.some((call) => call.key === `POST /scans/api/rules/${RULE2.id}/ship/`)).toBe(
      false,
    );
  });

  it('approves and ships every waiting rule with one button', async () => {
    const { calls } = mockFetch({
      ...ME,
      ...LIST,
      'GET /accounts/api/csrf/': () => ({ status: 200, body: { csrfToken: 'tok123' } }),
      'POST /scans/api/rules/ship/': () => ({
        status: 200,
        body: { ok: true, output: '', shipped: 1, approved: 0 },
      }),
    });
    renderApp('/rules');
    await userEvent.click(await screen.findByRole('button', { name: 'Approve all (1)' }));
    expect(
      await screen.findByText(/Shipped 1 Suricata rule to the Suricata server/),
    ).toBeInTheDocument();
    expect(calls.some((call) => call.key === 'POST /scans/api/rules/ship/')).toBe(true);
  });

  it('asks the server for the rules that need review', async () => {
    const { calls } = mockFetch({
      ...ME,
      ...LIST,
      'GET /scans/api/rules/?status=draft': () => ({
        status: 200,
        body: { counts: { total: 1, draft: 1, saved: 0, deployed: 0 }, results: [RULE] },
      }),
    });
    renderApp('/rules');
    await userEvent.click(await screen.findByRole('button', { name: /To review/ }));
    expect(await screen.findByText('Open RDP')).toBeInTheDocument();
    expect(calls.some((call) => call.key === 'GET /scans/api/rules/?status=draft')).toBe(true);
  });

  it('filters by kind', async () => {
    const { calls } = mockFetch({
      ...ME,
      ...LIST,
      'GET /scans/api/rules/?kind=elastic': () => ({
        status: 200,
        body: { counts: { total: 0, draft: 0, saved: 0, duplicate: 0, deployed: 0 }, results: [] },
      }),
    });
    renderApp('/rules');
    await userEvent.click(await screen.findByRole('button', { name: 'Elastic SIEM' }));
    await vi.waitFor(() =>
      expect(calls.some((call) => call.key === 'GET /scans/api/rules/?kind=elastic')).toBe(true),
    );
    expect(screen.getByRole('button', { name: 'Elastic SIEM' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });
});
