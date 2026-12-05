/**
 * Append-only corrections and conflict resolutions (plan 7.3, feature #18).
 * Every fix is a NEW reversing event plus an optional replacement; the original
 * stays in the ledger forever, struck through on screen.
 */

let counter = 0;
export function nextId(prefix) {
  counter += 1;
  return `${prefix}-${String(counter).padStart(4, '0')}`;
}
export function resetIdCounter() {
  counter = 0;
}

function baseEvent(meta) {
  return {
    id: nextId('e'),
    clientTxId: meta.clientTxId,
    borrowerId: meta.borrowerId,
    loanId: meta.loanId,
    centreId: meta.centreId,
    officerId: meta.officerId,
    week: meta.week,
    recordedAt: meta.nowISO,
    receivedAt: meta.nowISO,
    source: meta.source || 'correction',
    note: meta.note || '',
    parentId: null,
    reversed: false,
  };
}

/** Full reversal of a wrong entry + a new correct entry. */
export function buildCorrection(original, newAmount, meta) {
  const reversal = {
    ...baseEvent(meta),
    type: 'correction_offset',
    amount: -original.amount,
    parentId: original.id,
    source: 'correction',
    note: meta.note || `সংশোধন: ${original.amount} → ${newAmount}`,
  };
  const replacement = {
    ...baseEvent(meta),
    type: newAmount >= (meta.due || 0) ? 'instalment_payment' : 'short_payment',
    amount: newAmount,
    parentId: original.id,
    source: 'correction',
    note: meta.note || `সংশোধন: ${original.amount} → ${newAmount}`,
  };
  return { reversal, replacement };
}

/**
 * Conflict decision → events to append + the incoming queue item's final state.
 * keep_committed appends nothing; accept_incoming reverses the committed entry;
 * keep_both appends the incoming payment as an additional payment.
 */
export function resolutionEvents(conflict, decision, meta) {
  const incoming = { ...conflict.incomingEvent, id: nextId('e'), receivedAt: meta.nowISO, source: 'conflict', note: meta.note || '' };
  if (decision === 'keep_committed') {
    return { events: [], queueState: 'discarded', receipt: null };
  }
  if (decision === 'accept_incoming') {
    const reversal = {
      ...baseEvent(meta),
      type: 'correction_offset',
      amount: -conflict.committedEvent.amount,
      parentId: conflict.committedEvent.id,
      week: conflict.week,
      source: 'conflict',
      note: meta.note || 'দ্বন্দ্ব নিষ্পত্তি: আগেরটি বাতিল',
    };
    return { events: [reversal, incoming], queueState: 'synced', receipt: 'RCPT_CORRECTED' };
  }
  return { events: [incoming], queueState: 'synced', receipt: incoming.type === 'short_payment' ? 'RCPT_PARTIAL' : 'RCPT_FULL' };
}
