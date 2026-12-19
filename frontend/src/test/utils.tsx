import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { vi } from 'vitest';
import { App } from '../App';
import { ThemeRoot } from '../theme/ThemeRoot';

export const USER = { id: 1, email: 'analyst@example.com', full_name: '' };

type Reply = { status: number; body?: unknown };
export type Routes = Record<string, (init?: RequestInit) => Reply>;
export interface Call {
  key: string;
  init?: RequestInit;
}

/** Stubs fetch. Keys look like 'GET /accounts/api/me/'. Unmocked calls fail loudly. */
export function mockFetch(routes: Routes) {
  const calls: Call[] = [];
  const stub = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const key = (init?.method ?? 'GET') + ' ' + String(input);
    calls.push({ key, init });
    const handler = routes[key];
    if (!handler)
      return new Response(JSON.stringify({ detail: 'unmocked ' + key }), { status: 500 });
    const reply = handler(init);
    return new Response(reply.body === undefined ? null : JSON.stringify(reply.body), {
      status: reply.status,
      headers: { 'Content-Type': 'application/json' },
    });
  });
  vi.stubGlobal('fetch', stub);
  return { calls };
}

export const CSRF: Routes = {
  'GET /accounts/api/csrf/': () => ({ status: 200, body: { csrfToken: 'tok123' } }),
};

export function renderApp(route = '/') {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[route]}>
        <ThemeRoot>
          <App />
        </ThemeRoot>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}
