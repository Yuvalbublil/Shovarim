import { getSession, type Session } from './session.ts';

export class ApiError extends Error {
  code: string;
  details: Record<string, unknown> | null;

  constructor(code: string, message: string, details: Record<string, unknown> | null = null) {
    super(message);
    this.code = code;
    this.details = details;
  }
}

/**
 * Calls the Apps Script web app. The body is sent as text/plain so the browser does not
 * need a CORS preflight (Apps Script cannot answer OPTIONS requests).
 */
export async function callWith<T>(session: Session, action: string, payload: object = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(session.apiUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ token: session.token, action, payload }),
      redirect: 'follow',
      cache: 'no-store',
    });
  } catch {
    throw new ApiError(navigator.onLine === false ? 'offline' : 'network', 'Network error');
  }
  if (!res.ok) throw new ApiError('network', `HTTP ${res.status}`);
  let json: { ok: boolean; data?: T; error?: { code?: string; message?: string; details?: Record<string, unknown> } };
  try {
    json = await res.json();
  } catch {
    // Apps Script answers with an HTML page when the deployment is missing or not public.
    throw new ApiError('server', 'Unexpected response from the server');
  }
  if (!json.ok) {
    const e = json.error || {};
    throw new ApiError(e.code || 'server', e.message || 'Server error', e.details || null);
  }
  return json.data as T;
}

export function call<T>(action: string, payload: object = {}): Promise<T> {
  const session = getSession();
  if (!session) return Promise.reject(new ApiError('unauthorized', 'Not signed in'));
  return callWith<T>(session, action, payload);
}
