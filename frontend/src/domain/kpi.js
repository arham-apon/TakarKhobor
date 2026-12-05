/**
 * Manager KPIs (plan 7.1) — all derived live from the server view.
 * `accounts` is a map borrowerId -> deriveAccount() result, memoised by the Repo.
 */
import { addDaysISO, formatShortDate } from '@/lib/bn';

export function branchKpis({ accounts, reference, riskList, conflicts, flags, cashGaps, disasterCentreIds }) {
  const { borrowers, centres } = reference;
  let weekDue = 0;
  let weekCollected = 0;
  let paidToDate = 0;
  let dueToDate = 0;
  let arrears = 0;
  let arrearsCount = 0;
  const byCentre = centres.map((c) => ({ centreId: c.id, numberBn: c.numberBn, due: 0, collected: 0, arrears: 0, disaster: disasterCentreIds.includes(c.id) }));
  const centreIndex = Object.fromEntries(byCentre.map((c, i) => [c.centreId, i]));

  for (const b of borrowers) {
    const acc = accounts[b.id];
    if (!acc) continue;
    const cw = reference.currentWeeks[b.id];
    const row = acc.weeks[cw - 1];
    const ci = centreIndex[b.centreId];
    if (row) {
      weekDue += row.due;
      weekCollected += row.paid;
      byCentre[ci].due += row.due;
      byCentre[ci].collected += row.paid;
    }
    paidToDate += acc.totalPaid;
    dueToDate += acc.totalDueToDate;
    arrears += acc.arrears;
    byCentre[ci].arrears += acc.arrears;
    if (acc.arrears > 0) arrearsCount += 1;
  }

  const support = riskList.filter((r) => r.band === 'support').length;
  const watch = riskList.filter((r) => r.band === 'watch').length;
  const openConflicts = conflicts.filter((c) => c.status === 'open').length;
  const openFlags = flags.filter((f) => f.status === 'open').length;

  return {
    weekDue,
    weekCollected,
    weekPct: weekDue ? Math.round((weekCollected / weekDue) * 100) : 0,
    cumulativePct: dueToDate ? Math.round((paidToDate / dueToDate) * 100) : 0,
    paidToDate,
    dueToDate,
    arrears,
    arrearsCount,
    support,
    watch,
    openConflicts,
    openFlags,
    openCashGaps: cashGaps.length,
    openItems: openConflicts + openFlags + cashGaps.length,
    disasterCentres: disasterCentreIds,
    byCentre,
  };
}

/** Collection rate for the last 12 completed weeks + the live current week. */
export function weeklySeries({ accounts, reference, todayISO }) {
  const out = [];
  for (let offset = 12; offset >= 0; offset -= 1) {
    let due = 0;
    let paid = 0;
    for (const b of reference.borrowers) {
      const acc = accounts[b.id];
      if (!acc) continue;
      const w = reference.currentWeeks[b.id] - offset;
      if (w < 1) continue;
      const row = acc.weeks[w - 1];
      if (!row) continue;
      due += row.due;
      paid += row.paid;
    }
    out.push({
      offset,
      label: formatShortDate(addDaysISO(todayISO, -offset * 7), 'bn'),
      pct: due ? Math.round((paid / due) * 100) : 0,
      due,
      paid,
      live: offset === 0,
    });
  }
  return out;
}
