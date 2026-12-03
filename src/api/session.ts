/** The personal invite (API address + token) saved on this device. */

export interface Session {
  apiUrl: string;
  token: string;
}

const KEY = 'shovarim.session.v1';

export function getSession(): Session | null {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) || 'null');
    return s && typeof s.apiUrl === 'string' && typeof s.token === 'string' ? s : null;
  } catch {
    return null;
  }
}

export function setSession(s: Session) {
  localStorage.setItem(KEY, JSON.stringify(s));
}

export function clearSession() {
  localStorage.removeItem(KEY);
}

/**
 * Only Google Apps Script web apps (or a same-origin path, used by the local dev server)
 * are accepted as the API, so a tampered link cannot point the app at a foreign server.
 */
export function isAllowedApiUrl(url: string) {
  return /^https:\/\/script\.google\.com\/[^\s]+\/exec$/.test(url) || /^\/(?!\/)[\w\-/]+$/.test(url);
}

/**
 * Reads an invite from a full link (…/#/join?api=…&t=…) or from the query part alone.
 * Returns null when it is not a valid invite.
 */
export function parseInvite(input: string): Session | null {
  const text = input.trim();
  const query = text.includes('?') ? text.slice(text.indexOf('?') + 1) : text;
  const params = new URLSearchParams(query);
  const apiUrl = params.get('api') || '';
  const token = params.get('t') || '';
  if (!apiUrl || token.length < 32 || !isAllowedApiUrl(apiUrl)) return null;
  return { apiUrl, token };
}

/**
 * The personal join link for a token: <app>#/join?api=<web app url>&t=<token> (the inverse of
 * parseInvite). Built on the device from this app's address and the session's API URL.
 */
export function buildInviteLink(apiUrl: string, token: string) {
  return `${location.origin}${location.pathname}#/join?api=${encodeURIComponent(apiUrl)}&t=${encodeURIComponent(token)}`;
}
