import crypto from 'node:crypto';

/** Fixed namespace for deterministic seed ids (UUID v5 over natural keys, blueprint 5.1). */
export const TK_NAMESPACE = '6f1c2b8e-4d3a-5e7f-9a0b-1c2d3e4f5a6b';

function uuidToBytes(uuid) {
  return Buffer.from(uuid.replace(/-/g, ''), 'hex');
}

function bytesToUuid(b) {
  const h = b.toString('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20, 32)}`;
}

/** RFC 4122 UUID version 5 (SHA-1, name-based). Same input → same id. */
export function uuidv5(name, namespace = TK_NAMESPACE) {
  const hash = crypto.createHash('sha1').update(Buffer.concat([uuidToBytes(namespace), Buffer.from(name, 'utf8')])).digest();
  const b = Buffer.from(hash.subarray(0, 16));
  b[6] = (b[6] & 0x0f) | 0x50;
  b[8] = (b[8] & 0x3f) | 0x80;
  return bytesToUuid(b);
}

export function uuid() {
  return crypto.randomUUID();
}

const B32 = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no I, O, 0, 1 — easy to read aloud

/** 16 random base32 characters (passbook QR token). `rand` lets the seed be deterministic. */
export function randomToken(length = 16, rand = null) {
  let out = '';
  if (rand) {
    for (let i = 0; i < length; i += 1) out += B32[Math.floor(rand() * 32)];
    return out;
  }
  const bytes = crypto.randomBytes(length);
  for (let i = 0; i < length; i += 1) out += B32[bytes[i] % 32];
  return out;
}

export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
