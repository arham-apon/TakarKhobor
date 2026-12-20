/**
 * The demo clock (plan 3.4): the ONLY place in the app that reads the device clock.
 * "Today" is Monday 21 December 2026, 7:30 AM Asia/Dhaka; time advances with real
 * elapsed time so live entries get realistic stamps (7:31, 7:32…).
 */
import { dateISO } from '@/lib/bn';

export const DEMO_START_ISO = '2026-12-21T07:30:00+06:00';
const BASE = Date.parse(DEMO_START_ISO);

let loadedAt = Date.now();
let offsetMs = 0;
const listeners = new Set();
let ticker = null;
// Cached snapshot for useSyncExternalStore: it MUST stay stable between
// notifications, otherwise React loops forever. It advances once per tick.
let snapshot = BASE;

function emit() {
  snapshot = now();
  listeners.forEach((fn) => fn());
}

function ensureTicker() {
  if (ticker || typeof window === 'undefined') return;
  ticker = window.setInterval(emit, 1000);
}

export function now() {
  return BASE + (Date.now() - loadedAt) + offsetMs;
}

export function nowISO() {
  return new Date(now()).toISOString();
}

export function todayISO() {
  return dateISO(nowISO());
}

/** Director: jump to a wall-clock time today (or +dayDelta days), Asia/Dhaka. */
export function jumpTo(hour, minute, dayDelta = 0) {
  const day = dateISO(new Date(BASE + (Date.now() - loadedAt) + offsetMs + dayDelta * 86400000).toISOString());
  const target = Date.parse(`${day}T${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}:00+06:00`);
  offsetMs = target - (BASE + (Date.now() - loadedAt));
  emit();
}

export function resetClock() {
  loadedAt = Date.now();
  offsetMs = 0;
  emit();
}

/** Raw device time (live mode: session expiry, retry timers). */
export function realNow() {
  return Date.now();
}

/**
 * Live mode: follow the real clock, shifted so the business date matches the
 * server's (the backend can pin a demo date with DEMO_TODAY; time of day stays real).
 */
export function alignToServer(serverTimeISO, businessDate) {
  const serverMs = Date.parse(serverTimeISO);
  if (!Number.isFinite(serverMs)) return;
  const serverDay = dateISO(new Date(serverMs).toISOString());
  let target = serverMs;
  if (businessDate && serverDay !== businessDate) {
    target += Date.parse(`${businessDate}T00:00:00+06:00`) - Date.parse(`${serverDay}T00:00:00+06:00`);
  }
  offsetMs = target - BASE - (Date.now() - loadedAt);
  emit();
}

export function subscribe(fn) {
  listeners.add(fn);
  ensureTicker();
  return () => listeners.delete(fn);
}

export function getSnapshot() {
  return snapshot;
}
