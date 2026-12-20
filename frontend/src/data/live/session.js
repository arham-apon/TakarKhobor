/**
 * Signed-in session (JWT + user) for live mode, kept in localStorage so a reload or a
 * dropped connection does not log the officer out mid-collection. Expiry is checked
 * against the real clock; the token itself is verified by the server on every call.
 */
import { useSyncExternalStore } from 'react';
import { realNow } from '@/lib/clock/demoClock';

const KEY = 'tk.session.v1';
const listeners = new Set();

function read() {
  try {
    const raw = globalThis.localStorage?.getItem(KEY);
    if (!raw) return null;
    const s = JSON.parse(raw);
    if (!s?.token || !s?.user || Date.parse(s.expiresAt) <= realNow()) return null;
    return s;
  } catch {
    return null;
  }
}

let session = read();

export function getSession() {
  return session;
}

export function setSession(next) {
  session = next;
  try {
    if (next) globalThis.localStorage?.setItem(KEY, JSON.stringify(next));
    else globalThis.localStorage?.removeItem(KEY);
  } catch {
    /* storage full or blocked: the session still lives in memory */
  }
  listeners.forEach((fn) => fn());
}

export function subscribeSession(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function useSession() {
  return useSyncExternalStore(subscribeSession, getSession, getSession);
}

/** Small persisted key/value helpers for the offline outbox and cached pack. */
export function saveLocal(key, value) {
  try {
    globalThis.localStorage?.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

export function loadLocal(key) {
  try {
    const raw = globalThis.localStorage?.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function removeLocal(key) {
  try {
    globalThis.localStorage?.removeItem(key);
  } catch {
    /* ignore */
  }
}
