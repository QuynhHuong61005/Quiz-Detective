export const API_BASE = '';

export function getStoredToken(): string | null {
  try {
    return localStorage.getItem('ptt_auth_token');
  } catch {
    return null;
  }
}

export function setStoredToken(token: string | null) {
  try {
    if (token) localStorage.setItem('ptt_auth_token', token);
    else localStorage.removeItem('ptt_auth_token');
  } catch {}
}

export async function apiFetch<T = any>(path: string, options: RequestInit = {}): Promise<T> {
  const token = getStoredToken();
  const headers: Record<string, string> = {
    ...((options.headers as Record<string, string>) || {}),
  };
  if (!(options.body instanceof FormData) && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers,
    credentials: 'include',
  });

  const text = await res.text();
  let data: any = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = { error: text };
  }

  if (!res.ok) {
    const err: any = new Error(data?.error || `Lỗi kết nối (${res.status})`);
    err.status = res.status;
    err.code = data?.code;
    err.fallback = data?.fallback;
    err.issues = data?.issues;
    throw err;
  }
  return data as T;
}
