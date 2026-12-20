/**
 * Thin client for the TakarKhobor API. Every response uses the envelope
 * { data, sample, meta } and every error { error: { code, message_en, message_bn } }.
 */
import { API_BASE } from '@/data/live/config';
import { getSession, setSession } from '@/data/live/session';

export class ApiError extends Error {
  constructor(status, body) {
    const e = body?.error || {};
    super(e.message_en || `Request failed (${status})`);
    this.status = status;
    this.code = e.code || (status === 0 ? 'NETWORK' : 'HTTP_ERROR');
    this.messageBn = e.message_bn || (status === 0 ? 'সার্ভারে পৌঁছানো যাচ্ছে না' : 'কিছু একটা সমস্যা হয়েছে');
    this.messageEn = e.message_en || (status === 0 ? 'Cannot reach the server' : 'Something went wrong');
    this.details = e.details || null;
  }

  get isNetwork() {
    return this.status === 0 || this.status >= 502;
  }
}

async function safeJson(res) {
  try {
    return await res.json();
  } catch {
    return null;
  }
}

export async function request(method, path, { body, form, auth = true, raw = false, timeoutMs = 45000 } = {}) {
  const headers = { accept: 'application/json' };
  const s = getSession();
  if (auth && s?.token) headers.authorization = `Bearer ${s.token}`;
  let payload;
  if (form) payload = form;
  else if (body !== undefined) {
    headers['content-type'] = 'application/json';
    payload = JSON.stringify(body);
  }
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  let res;
  try {
    res = await fetch(`${API_BASE}${path}`, { method, headers, body: payload, signal: ctrl.signal });
  } catch {
    throw new ApiError(0, null);
  } finally {
    clearTimeout(timer);
  }
  if (res.status === 401 && auth && s) setSession(null); // expired or revoked token
  if (raw) {
    if (!res.ok) throw new ApiError(res.status, await safeJson(res));
    return res;
  }
  const json = await safeJson(res);
  if (!res.ok) throw new ApiError(res.status, json);
  return json;
}

export const api = {
  get: (path, opts) => request('GET', path, opts),
  post: (path, body = {}, opts) => request('POST', path, { ...opts, body }),
  upload: (path, form, opts) => request('POST', path, { ...opts, form }),
  raw: (path, opts) => request('GET', path, { ...opts, raw: true }),
};

/** Error text for the current language. */
export function errorText(err, lang = 'bn') {
  if (err instanceof ApiError) return lang === 'bn' ? err.messageBn : err.messageEn;
  return lang === 'bn' ? 'কিছু একটা সমস্যা হয়েছে' : 'Something went wrong';
}
