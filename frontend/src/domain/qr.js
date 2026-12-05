/**
 * QR passbook snapshot (plan 6.1): the URL hash carries live events added since
 * the fixtures, so a judge's phone rebuilds the same passbook with no server.
 * Format: v1.<borrowerId>.<HHMM>.<week><letter><amount>[.…]
 * Letters: P full · S short · M missed · C catch-up · A advance · R reversal · D savings.
 */
export const SNAPSHOT_VERSION = 'v1';

export const TYPE_LETTER = {
  instalment_payment: 'P',
  short_payment: 'S',
  missed_marker: 'M',
  advance_payment: 'A',
  correction_offset: 'R',
  savings_deposit: 'D',
};

export function encodeSnapshot({ borrowerId, hhmm, items }) {
  const tail = items.map((i) => `${i.week}${i.letter}${i.amount}`).join('.');
  return tail ? `${SNAPSHOT_VERSION}.${borrowerId}.${hhmm}.${tail}` : `${SNAPSHOT_VERSION}.${borrowerId}.${hhmm}`;
}

export function decodeSnapshot(hash) {
  if (!hash) return null;
  const raw = hash.startsWith('#') ? hash.slice(1) : hash;
  const params = new URLSearchParams(raw);
  const s = params.get('s');
  if (!s) return null;
  const parts = s.split('.');
  if (parts.length < 3 || parts[0] !== SNAPSHOT_VERSION) return null;
  const items = [];
  for (const part of parts.slice(3)) {
    const m = /^(\d+)([PSMCARD])(-?\d+)$/.exec(part);
    if (!m) return null;
    items.push({ week: Number(m[1]), letter: m[2], amount: Number(m[3]) });
  }
  return { version: parts[0], borrowerId: parts[1], hhmm: parts[2], items };
}

export function snapshotItemsFromEvents(events, schedule, currentWeek) {
  return events.map((e) => {
    let letter = TYPE_LETTER[e.type] || 'P';
    if (e.type === 'instalment_payment' && e.week < currentWeek && e.amount > schedule.weeklyInstalment) letter = 'C';
    if (e.type === 'savings_deposit') return { week: 0, letter: 'D', amount: e.amount };
    return { week: e.week, letter, amount: e.amount };
  });
}

const LETTER_TYPE = {
  P: 'instalment_payment',
  S: 'short_payment',
  M: 'missed_marker',
  C: 'instalment_payment',
  A: 'advance_payment',
  R: 'correction_offset',
  D: 'savings_deposit',
};

/** Rebuild live events on top of fixture history on another device. */
export function applySnapshot(decoded, ctx) {
  const { borrower, loan, centre, officerId, dayISO } = ctx;
  const [hh, mm] = [decoded.hhmm.slice(0, 2), decoded.hhmm.slice(2, 4)];
  const recordedAt = `${dayISO}T${hh}:${mm}:00+06:00`;
  return decoded.items.map((item, i) => ({
    id: `snap-${i + 1}`,
    clientTxId: `snap-${borrower.id}-${i + 1}`,
    type: LETTER_TYPE[item.letter],
    borrowerId: borrower.id,
    loanId: loan.id,
    centreId: centre.id,
    officerId,
    week: item.week,
    amount: item.amount,
    recordedAt,
    receivedAt: recordedAt,
    source: 'snapshot',
    note: 'QR snapshot',
    parentId: item.letter === 'R' ? `snap-${i}` : null,
    reversed: false,
  }));
}
