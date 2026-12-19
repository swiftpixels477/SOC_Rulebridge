// Same-origin JSON client. Every write fetches a fresh CSRF token first.
export class ApiError extends Error {
  readonly status: number;
  readonly body: unknown;

  constructor(status: number, body: unknown) {
    super('Request failed with status ' + status);
    this.name = 'ApiError';
    this.status = status;
    this.body = body;
  }
}

async function parseBody(response: Response): Promise<unknown> {
  if (response.status === 204) return undefined;
  try {
    return await response.json();
  } catch {
    return undefined;
  }
}

async function fetchCsrfToken(): Promise<string> {
  const response = await fetch('/accounts/api/csrf/', {
    credentials: 'same-origin',
    cache: 'no-store',
  });
  const body = (await parseBody(response)) as { csrfToken?: unknown } | undefined;
  if (!response.ok || typeof body?.csrfToken !== 'string') {
    throw new ApiError(response.status, body);
  }
  return body.csrfToken;
}

export async function apiGet<T>(path: string): Promise<T> {
  const response = await fetch(path, { credentials: 'same-origin', cache: 'no-store' });
  const body = await parseBody(response);
  if (!response.ok) throw new ApiError(response.status, body);
  return body as T;
}

async function send<T>(method: string, path: string, payload?: unknown): Promise<T> {
  const token = await fetchCsrfToken();
  const response = await fetch(path, {
    method,
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json', 'X-CSRFToken': token },
    body: payload === undefined ? undefined : JSON.stringify(payload),
  });
  const body = await parseBody(response);
  if (!response.ok) throw new ApiError(response.status, body);
  return body as T;
}

export const apiPost = <T>(path: string, payload?: unknown) => send<T>('POST', path, payload);
export const apiPut = <T>(path: string, payload?: unknown) => send<T>('PUT', path, payload);
export const apiPatch = <T>(path: string, payload?: unknown) => send<T>('PATCH', path, payload);
export const apiDelete = <T>(path: string) => send<T>('DELETE', path);
