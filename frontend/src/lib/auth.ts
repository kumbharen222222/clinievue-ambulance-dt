import { API_BASE_URL } from './api';

export type UserRole = 'customer' | 'admin';

export interface UserSession {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  hospital_id?: string | null;
  hospital_name?: string | null;
}

export interface DemoAccountInfo {
  label: string;
  email: string;
  password: string;
  role: UserRole;
  hospital_name?: string | null;
}

interface TokenResponse {
  access_token: string;
  token_type: string;
  user: UserSession;
}

const TOKEN_KEY = 'clinivue_auth_token';
const USER_KEY = 'clinivue_auth_user';

export function getStoredToken(): string | null {
  return sessionStorage.getItem(TOKEN_KEY);
}

export function getStoredUser(): UserSession | null {
  const raw = sessionStorage.getItem(USER_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as UserSession;
  } catch {
    return null;
  }
}

function saveAuthSession(data: TokenResponse): UserSession {
  sessionStorage.setItem(TOKEN_KEY, data.access_token);
  sessionStorage.setItem(USER_KEY, JSON.stringify(data.user));
  return data.user;
}

export function clearAuthSession(): void {
  sessionStorage.removeItem(TOKEN_KEY);
  sessionStorage.removeItem(USER_KEY);
}

export function getAuthHeaders(): Record<string, string> {
  const token = getStoredToken();
  return token ? { Authorization: `Bearer ${token}` } : {};
}

export async function loginWithPassword(email: string, password: string): Promise<UserSession> {
  const res = await fetch(`${API_BASE_URL}/api/v1/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.detail || 'Invalid email or password');
  }
  return saveAuthSession(data as TokenResponse);
}

export async function registerAccount(payload: {
  name: string;
  email: string;
  password: string;
  role: UserRole;
  hospital_id?: string | null;
  hospital_name?: string | null;
}): Promise<UserSession> {
  const res = await fetch(`${API_BASE_URL}/api/v1/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.detail || 'Registration failed');
  }
  return saveAuthSession(data as TokenResponse);
}

export async function verifySession(): Promise<UserSession | null> {
  const token = getStoredToken();
  if (!token) return null;
  try {
    const res = await fetch(`${API_BASE_URL}/api/v1/auth/me`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) {
      clearAuthSession();
      return null;
    }
    const user = (await res.json()) as UserSession;
    sessionStorage.setItem(USER_KEY, JSON.stringify(user));
    return user;
  } catch {
    return getStoredUser();
  }
}

export async function fetchDemoAccounts(): Promise<DemoAccountInfo[]> {
  try {
    const res = await fetch(`${API_BASE_URL}/api/v1/auth/demo-accounts`);
    if (!res.ok) return [];
    return (await res.json()) as DemoAccountInfo[];
  } catch {
    return [];
  }
}
