/**
 * Live mode switch. When VITE_API_URL is set (e.g. "/api" in development, which Vite
 * proxies to the backend), the Repo seam talks to the real TakarKhobor API.
 * Without it the app stays the self-contained demo (used for the static Vercel build).
 */
export const API_BASE = String(import.meta.env.VITE_API_URL || '').replace(/\/$/, '');
export const LIVE = API_BASE !== '';
