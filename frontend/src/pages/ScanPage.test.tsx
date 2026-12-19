import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ELASTIC, FINDING, SCAN, SURICATA, scanDetail } from '../test/fixtures';
import { CSRF, USER, mockFetch, renderApp } from '../test/utils';

const ME = { 'GET /accounts/api/me/': () => ({ status: 200, body: USER }) };

function scanRoute(findings: object[], scan = SCAN) {
  return { 'GET /scans/api/scans/3/': () => ({ status: 200, body: scanDetail(scan, findings) }) };
}

afterEach(() => vi.unstubAllGlobals());

describe('ScanPage', () => {
  it('shows the finding with its ready-made rule and the AI review', async () => {
    mockFetch({ ...ME, ...scanRoute([{ ...FINDING, rules: [SURICATA] }]) });
    renderApp('/scans/3');
    expect(await screen.findByText('Open RDP')).toBeInTheDocument();
    expect(screen.getByText(/exposed to brute force/)).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Suricata rule 1000001' })).toBeInTheDocument();
    expect(screen.getByLabelText('Text of Suricata rule 1000001')).toHaveTextContent(
      'msg:"RuleBridge Open RDP"',
    );
    expect(screen.queryByRole('button', { name: /create rules/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /test/i })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Edit rule 1000001' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Approve and ship rule 1000001' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Export JSON' })).toBeDisabled();
  });

  it('approves and ships one rule', async () => {
    const { calls } = mockFetch({
      ...ME,
      ...CSRF,
      ...scanRoute([{ ...FINDING, rules: [SURICATA] }]),
      'POST /scans/api/rules/1/ship/': () => ({
        status: 200,
        body: { ok: true, output: '', shipped: 1, approved: 0 },
      }),
    });
    renderApp('/scans/3');
    await userEvent.click(
      await screen.findByRole('button', { name: 'Approve and ship rule 1000001' }),
    );
    expect(calls.some((call) => call.key === 'POST /scans/api/rules/1/ship/')).toBe(true);
  });

  it('approves and ships every rule waiting for review', async () => {
    const { calls } = mockFetch({
      ...ME,
      ...CSRF,
      ...scanRoute([{ ...FINDING, rules: [SURICATA] }]),
      'POST /scans/api/scans/3/ship/': () => ({
        status: 200,
        body: { ok: true, output: '', shipped: 1, approved: 0 },
      }),
    });
    renderApp('/scans/3');
    await userEvent.click(await screen.findByRole('button', { name: 'Approve all (1)' }));
    expect(calls.some((call) => call.key === 'POST /scans/api/scans/3/ship/')).toBe(true);
    expect(
      await screen.findByText(/Shipped 1 Suricata rule to the Suricata server/),
    ).toBeInTheDocument();
  });

  it('shows why shipping was refused', async () => {
    mockFetch({
      ...ME,
      ...CSRF,
      ...scanRoute([{ ...FINDING, rules: [SURICATA] }]),
      'POST /scans/api/rules/1/ship/': () => ({
        status: 400,
        body: { detail: 'Set the Suricata server on the Environment page first.' },
      }),
    });
    renderApp('/scans/3');
    await userEvent.click(
      await screen.findByRole('button', { name: 'Approve and ship rule 1000001' }),
    );
    expect(
      await screen.findByText('Set the Suricata server on the Environment page first.'),
    ).toBeInTheDocument();
  });

  it('turns the ship buttons off once everything is shipped', async () => {
    const shipped = {
      ...SURICATA,
      status: 'saved',
      deploy_status: 'deployed',
      saved_by: 'analyst@example.com',
      saved_at: '2026-12-17T11:00:00Z',
    };
    mockFetch({
      ...ME,
      ...scanRoute([{ ...FINDING, rules: [shipped] }], { ...SCAN, saved_count: 1 }),
    });
    renderApp('/scans/3');
    expect(
      await screen.findByRole('button', { name: 'Approve and ship rule 1000001' }),
    ).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Approve all (0)' })).toBeDisabled();
    expect(screen.getByText(/Approved by analyst@example.com/)).toBeInTheDocument();
  });

  it('says when a rule was changed after it was shipped', async () => {
    const changed = { ...SURICATA, edited: true, changed_since_shipped: true };
    mockFetch({ ...ME, ...scanRoute([{ ...FINDING, rules: [changed] }]) });
    renderApp('/scans/3');
    expect(await screen.findByText(/changed after it was shipped/)).toBeInTheDocument();
  });

  it('sends the edited text when a rule is updated', async () => {
    const { calls } = mockFetch({
      ...ME,
      ...CSRF,
      ...scanRoute([{ ...FINDING, rules: [SURICATA] }]),
      'PATCH /scans/api/rules/1/': () => ({ status: 200, body: { ...SURICATA, edited: true } }),
    });
    renderApp('/scans/3');
    await userEvent.click(await screen.findByRole('button', { name: 'Edit rule 1000001' }));
    const box = screen.getByRole('textbox', { name: /Suricata rule text/ });
    await userEvent.clear(box);
    await userEvent.type(box, 'alert tcp any any -> 10.0.0.5 80 (sid:1000001;)');
    await userEvent.click(screen.getByRole('button', { name: 'Update rule' }));
    const patch = calls.find((call) => call.key === 'PATCH /scans/api/rules/1/');
    expect(JSON.parse(String(patch?.init?.body))).toEqual({
      text: 'alert tcp any any -> 10.0.0.5 80 (sid:1000001;)',
    });
  });

  it('shows why a rule edit was refused', async () => {
    mockFetch({
      ...ME,
      ...CSRF,
      ...scanRoute([{ ...FINDING, rules: [SURICATA] }]),
      'PATCH /scans/api/rules/1/': () => ({
        status: 400,
        body: { detail: 'Only alert rules are allowed.' },
      }),
    });
    renderApp('/scans/3');
    await userEvent.click(await screen.findByRole('button', { name: 'Edit rule 1000001' }));
    const box = screen.getByRole('textbox', { name: /Suricata rule text/ });
    await userEvent.clear(box);
    await userEvent.type(box, 'alert tcp any any -> 10.0.0.5 80 (sid:1000001;)');
    await userEvent.click(screen.getByRole('button', { name: 'Update rule' }));
    expect(await screen.findByText('Only alert rules are allowed.')).toBeInTheDocument();
  });

  it('checks the edit while typing, lists the changes, and cancels with Escape', async () => {
    const { calls } = mockFetch({
      ...ME,
      ...scanRoute([{ ...FINDING, rules: [SURICATA] }]),
    });
    renderApp('/scans/3');
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Edit rule 1000001' }));
    const box = screen.getByRole('textbox', { name: /Suricata rule text/ });
    await user.clear(box);
    await user.type(box, 'drop tcp any any -> 10.0.0.5 80 (sid:1000001;)');
    expect(screen.getByText(/Only alert rules are allowed/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Update rule' })).toBeDisabled();
    await user.clear(box);
    await user.type(box, 'alert tcp any any -> 10.0.0.5 3389 (msg:"x"; sid:1000001; rev:2;)');
    expect(screen.getByRole('button', { name: 'Update rule' })).toBeEnabled();
    const changes = screen.getByRole('group', { name: 'Changes' });
    expect(changes).toHaveTextContent('+ added: rev:2');
    expect(changes).toHaveTextContent('removed: rev:1');
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('textbox', { name: /Suricata rule text/ })).not.toBeInTheDocument();
    expect(calls.some((call) => call.key.startsWith('PATCH'))).toBe(false);
  });

  it('turns Export JSON on once a rule is shipped and downloads the file', async () => {
    const exported = { scan: { id: 3 }, findings: [] };
    const { calls } = mockFetch({
      ...ME,
      ...scanRoute([{ ...FINDING, rules: [{ ...SURICATA, status: 'saved' }] }], {
        ...SCAN,
        saved_count: 1,
      }),
      'GET /scans/api/scans/3/export/': () => ({ status: 200, body: exported }),
    });
    URL.createObjectURL = vi.fn(() => 'blob:x');
    URL.revokeObjectURL = vi.fn();
    renderApp('/scans/3');
    const button = await screen.findByRole('button', { name: 'Export JSON' });
    expect(button).toBeEnabled();
    await userEvent.click(button);
    expect(calls.some((call) => call.key === 'GET /scans/api/scans/3/export/')).toBe(true);
  });

  it('shows not found for a scan id that is not a number', async () => {
    mockFetch({ ...ME });
    renderApp('/scans/abc');
    expect(await screen.findByRole('heading', { name: 'Page not found' })).toBeInTheDocument();
  });

  it('crosses out a rule that already exists and does not offer to ship it', async () => {
    const copy = {
      ...SURICATA,
      id: 9,
      sid: null,
      status: 'duplicate',
      duplicate_of: { id: 1, sid: 1000001, scan_id: 2, scan_filename: 'first.json' },
    };
    mockFetch({
      ...ME,
      ...scanRoute([{ ...FINDING, rules: [copy] }], { ...SCAN, rule_count: 0, duplicate_count: 1 }),
    });
    renderApp('/scans/3');
    const panel = await screen.findByRole('region', { name: 'Suricata rule that already exists' });
    expect(panel).toHaveTextContent('already exists as SID 1000001 in first.json');
    expect(screen.getByRole('link', { name: 'first.json' })).toHaveAttribute('href', '/scans/2');
    expect(screen.getByLabelText('Text of the suricata rule that already exists')).toHaveStyle({
      textDecoration: 'line-through',
    });
    expect(screen.queryByRole('button', { name: /Approve and ship rule/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Edit rule/ })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Approve all (0)' })).toBeDisabled();
  });

  it('shows the Elastic rule next to the Suricata rule and approves it without shipping', async () => {
    const { calls } = mockFetch({
      ...ME,
      ...CSRF,
      ...scanRoute([{ ...FINDING, rules: [SURICATA, ELASTIC] }], { ...SCAN, rule_count: 2 }),
      'POST /scans/api/rules/2/ship/': () => ({
        status: 200,
        body: { ok: true, output: '', shipped: 0, approved: 1 },
      }),
    });
    renderApp('/scans/3');
    const panel = await screen.findByRole('region', { name: 'Elastic rule 1000001' });
    expect(panel).toHaveTextContent('rulebridge-1000001');
    expect(panel).toHaveTextContent('Elastic SIEM');
    expect(screen.getByRole('button', { name: 'Edit Elastic rule 1000001' })).toBeEnabled();
    await userEvent.click(screen.getByRole('button', { name: 'Approve Elastic rule 1000001' }));
    await vi.waitFor(() =>
      expect(calls.some((call) => call.key === 'POST /scans/api/rules/2/ship/')).toBe(true),
    );
    expect(screen.getByRole('button', { name: 'Elastic rules (0)' })).toBeDisabled();
  });

  it('offers to write the rules an older scan is missing', async () => {
    const { calls } = mockFetch({
      ...ME,
      ...CSRF,
      ...scanRoute([{ ...FINDING, rules: [SURICATA] }]),
      'POST /scans/api/scans/3/rules/': () => ({
        status: 200,
        body: { new_rules: 0, merged_rules: 0 },
      }),
    });
    renderApp('/scans/3');
    expect(await screen.findByText(/1 finding is missing a rule/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Write them' }));
    await vi.waitFor(() =>
      expect(calls.some((call) => call.key === 'POST /scans/api/scans/3/rules/')).toBe(true),
    );
  });

  it('shows the progress while the worker writes the rules, then the rules', async () => {
    let calls = 0;
    const working = {
      ...SCAN,
      finding_count: 10000,
      rule_count: 0,
      state: 'processing' as const,
      stage: 'AI review',
      progress_done: 40,
      progress_total: 300,
    };
    mockFetch({
      ...ME,
      'GET /scans/api/scans/3/': () => {
        calls += 1;
        return calls === 1
          ? { status: 200, body: scanDetail(working, []) }
          : {
              status: 200,
              body: scanDetail(SCAN, [{ ...FINDING, rules: [SURICATA, ELASTIC] }]),
            };
      },
    });
    renderApp('/scans/3');
    expect(
      await screen.findByRole('heading', { name: 'Generating the Suricata and Elastic rules' }),
    ).toBeInTheDocument();
    expect(screen.getAllByRole('status')[0]).toHaveTextContent('AI review: 40 of 300 issues');
    expect(screen.getByLabelText('Time running')).toHaveTextContent(/\d+ (s|min|h)/);
    expect(
      screen.getByRole('progressbar', { name: 'Progress of the current step' }),
    ).toHaveAttribute('aria-valuenow', '13');
    expect(screen.queryByRole('button', { name: /Approve all/ })).not.toBeInTheDocument();
    expect(
      await screen.findByRole('region', { name: 'Suricata rule 1000001' }, { timeout: 6000 }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('heading', { name: 'Generating the Suricata and Elastic rules' }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByText(/1 Suricata and 1 Elastic rule are waiting for your review/),
    ).toBeInTheDocument();
  }, 15000);

  it('says when writing the rules failed and can try again', async () => {
    const failed = {
      ...SCAN,
      rule_count: 0,
      state: 'failed' as const,
      notice: 'Writing the rules stopped with an error. Press Try again.',
    };
    const { calls } = mockFetch({
      ...ME,
      ...CSRF,
      ...scanRoute([], failed),
      'POST /scans/api/scans/3/retry/': () => ({
        status: 200,
        body: { ...failed, state: 'queued' },
      }),
    });
    renderApp('/scans/3');
    const user = userEvent.setup();
    expect(await screen.findByText(/stopped with an error/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(calls.some((call) => call.key === 'POST /scans/api/scans/3/retry/')).toBe(true);
  });

  it('shows the notice when the AI was unreachable', async () => {
    mockFetch({
      ...ME,
      ...scanRoute([{ ...FINDING, rules: [SURICATA, ELASTIC] }], {
        ...SCAN,
        notice: 'The AI step is unavailable. Template rules were written instead.',
      }),
    });
    renderApp('/scans/3');
    expect(await screen.findByText(/Template rules were written instead/)).toBeInTheDocument();
  });

  it('pages through a big scan and filters its findings', async () => {
    const big = { ...SCAN, finding_count: 120, rule_count: 240 };
    const page = (n: number, findings: object[]) => ({
      ...scanDetail(big, findings),
      summary: { waiting: 240, approved_elastic: 0, missing: 0, severities: { high: 120 } },
      page: n,
      pages: 3,
      total: 120,
    });
    const second = { ...FINDING, id: 52, title: 'Second page finding', rules: [SURICATA] };
    const { calls } = mockFetch({
      ...ME,
      'GET /scans/api/scans/3/': () => ({
        status: 200,
        body: page(1, [{ ...FINDING, rules: [SURICATA] }]),
      }),
      'GET /scans/api/scans/3/?page=2': () => ({ status: 200, body: page(2, [second]) }),
      'GET /scans/api/scans/3/?severity=critical': () => ({
        status: 200,
        body: { ...page(1, []), pages: 1, total: 0 },
      }),
    });
    renderApp('/scans/3');
    const user = userEvent.setup();
    expect(await screen.findByText('Showing 1\u201350 of 120 findings')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Approve all (240)' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Go to page 2' }));
    expect(await screen.findByText('Second page finding')).toBeInTheDocument();
    expect(screen.getByText('Showing 51\u2013100 of 120 findings')).toBeInTheDocument();
    await user.click(screen.getByRole('combobox', { name: 'Severity' }));
    await user.click(await screen.findByRole('option', { name: 'critical' }));
    expect(await screen.findByText('No findings match')).toBeInTheDocument();
    expect(calls.some((call) => call.key === 'GET /scans/api/scans/3/?severity=critical')).toBe(
      true,
    );
    await user.click(screen.getByRole('button', { name: 'Clear filters' }));
    expect(await screen.findByText('Showing 1\u201350 of 120 findings')).toBeInTheDocument();
  }, 15000);
});
