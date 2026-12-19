import { ApiError, apiGet, apiPost } from './client';

export interface User {
  id: number;
  email: string;
  full_name: string;
}

/** Returns null when nobody is signed in (the API answers 401 or 403). */
export async function fetchMe(): Promise<User | null> {
  try {
    return await apiGet<User>('/accounts/api/me/');
  } catch (error) {
    if (error instanceof ApiError && (error.status === 401 || error.status === 403)) return null;
    throw error;
  }
}

export const login = (email: string, password: string) =>
  apiPost<User>('/accounts/api/login/', { email, password });

export const logout = () => apiPost<void>('/accounts/api/logout/');
