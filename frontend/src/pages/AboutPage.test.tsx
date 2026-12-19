import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { CSRF, USER, mockFetch, renderApp } from '../test/utils';

const AUTH = {
  'GET /accounts/api/me/': () => ({ status: 200, body: USER }),
  'GET /scans/api/scans/': () => ({ status: 200, body: [] }),
};

describe('AboutPage', () => {
  it('explains the goal, the flow and the tutorials', async () => {
    mockFetch({ ...CSRF, ...AUTH });
    renderApp('/about');
    expect(await screen.findByRole('heading', { name: 'About RuleBridge' })).toBeInTheDocument();
    for (const name of ['Goal', 'How it works', 'Tutorials', 'Safety']) {
      expect(screen.getByRole('heading', { name })).toBeInTheDocument();
    }
    expect(screen.getByRole('heading', { name: '2. Upload a scan' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'About' })).toHaveAttribute('aria-current', 'page');
    expect(document.title).toBe('About RuleBridge · RuleBridge');
  });

  it('is reachable from the sidebar', async () => {
    mockFetch({ ...CSRF, ...AUTH });
    renderApp('/');
    await screen.findByRole('heading', { name: 'Scans' });
    await userEvent.setup().click(screen.getByRole('link', { name: 'About' }));
    expect(await screen.findByRole('heading', { name: 'About RuleBridge' })).toBeInTheDocument();
  });
});
