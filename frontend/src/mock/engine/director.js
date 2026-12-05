/**
 * Demo Director scripted events (plan 4.4): second officer's phone, flood feed,
 * reminders, clock jumps, rehearsal helpers and full reset.
 */
import { useStore } from '@/store';
import { nowISO, todayISO, jumpTo, resetClock } from '@/lib/clock/demoClock';
import { addDaysISO, weekdayOfISO } from '@/lib/bn';
import { resetIdCounter } from '@/domain/corrections';
import { expectedCash, breakdownFor } from '@/domain/cash';
import { renderTemplate } from '@/domain/messages';
import { resetEngine } from '@/mock/engine/syncSimulator';
import disasterFeed from '@/mock/scripts/disaster-feed.json';

export function activeDisasterCentreIds(st = useStore.getState()) {
  return st.serverSide.disasterEvents.filter((d) => !d.endedAt).map((d) => d.centreId);
}

export function triggerFlood() {
  const st = useStore.getState();
  if (activeDisasterCentreIds(st).includes(disasterFeed.centreId)) {
    st.pushToast({ kind: 'info', textBn: 'আগেই চালু' });
    return false;
  }
  const n = st.seq.disaster + 1;
  st.addDisaster({
    id: `d-${n}`, centreId: disasterFeed.centreId, kind: 'flood',
    feedTextBn: `${disasterFeed.riverBn}, ${disasterFeed.readingBn}`,
    labelBn: disasterFeed.labelBn, startedAt: nowISO(), endedAt: null,
  });
  st.markScript('flood');
  st.pushToast({ kind: 'warning', textBn: st.ui.lang === 'en' ? 'Simulated flood warning: Centre 02' : `সিমুলেটেড বন্যা সতর্কতা: কেন্দ্র ০২` });
  return true;
}

export function endFlood(centreId = disasterFeed.centreId) {
  useStore.getState().endDisaster(centreId, nowISO());
  useStore.getState().pushToast({ kind: 'info', textBn: 'দুর্যোগ মোড বন্ধ' });
}

/** Path 2 conflict: শাপলা's phone syncs an entry for a borrower রিনা already synced. */
export function shaplaSyncPath2() {
  const st = useStore.getState();
  const rinaSynced = st.phones.rina.queue.find((q) => q.state === 'synced' && q.event.type !== 'savings_deposit');
  if (!rinaSynced) {
    st.pushToast({ kind: 'info', textBn: 'আগে রিনার একটি এন্ট্রি সিঙ্ক করুন' });
    return false;
  }
  const target = rinaSynced.event;
  const already = st.serverSide.conflicts.some((c) => c.borrowerId === target.borrowerId && c.week === target.week && c.status === 'open');
  if (already) {
    st.pushToast({ kind: 'info', textBn: 'আগেই চালু' });
    return false;
  }
  const shaplaEvent = {
    ...target,
    id: `e-sh-${st.seq.event + 1}`,
    clientTxId: `shapla-${target.borrowerId}-${target.week}`,
    officerId: 'u-shapla',
    recordedAt: nowISO(),
    receivedAt: null,
    source: 'director',
    note: 'শাপলার ফোন থেকে (ডিরেক্টর)',
  };
  const n = st.seq.conflict + 1;
  st.addConflict({
    id: `cf-${n}`, borrowerId: target.borrowerId, loanId: target.loanId, week: target.week,
    committedEventId: target.id, committedEvent: target,
    incomingQueueItemId: `q-sh-${n}`, incomingPhoneId: 'shapla', incomingEvent: shaplaEvent,
    committedOfficerId: 'u-rina', incomingOfficerId: 'u-shapla',
    status: 'open', decision: null, note: '', createdAt: nowISO(), resolvedAt: null,
  });
  st.phoneQueueAdd('shapla', { id: `q-sh-${n}`, clientTxId: shaplaEvent.clientTxId, event: shaplaEvent, state: 'conflict', createdAt: nowISO(), resultNote: 'ম্যানেজার দেখবেন' });
  st.markScript('conflict');
  st.pushToast({ kind: 'warning', textBn: 'শাপলার ফোন সিঙ্ক হয়েছে — দ্বন্দ্ব তৈরি' });
  return true;
}

export function revealNightBurst() {
  const st = useStore.getState();
  if (st.serverSide.nightBurstRevealed) {
    st.pushToast({ kind: 'info', textBn: 'আগেই চালু' });
    return false;
  }
  st.revealNightBurst();
  st.pushToast({ kind: 'info', textBn: 'রাতের এন্ট্রি ফ্ল্যাগ দেখানো হচ্ছে' });
  return true;
}

/** Tomorrow's reminders; disaster centres get support/pause templates. Dedup per borrower+template+date. */
export function createReminders() {
  const st = useStore.getState();
  const tomorrow = addDaysISO(todayISO(), 1);
  const weekday = weekdayOfISO(tomorrow);
  const disaster = activeDisasterCentreIds(st);
  let created = 0;
  for (const centre of st.reference.centres) {
    for (const b of st.reference.borrowers.filter((x) => x.centreId === centre.id)) {
      const inDisaster = disaster.includes(centre.id);
      // Disaster centres get support/pause messages; other centres only if they meet tomorrow.
      if (!inDisaster && centre.weekday !== weekday) continue;
      const pause = st.serverSide.amendments.find((a) => a.type === 'disaster_hold' && a.borrowerId === b.id && a.status === 'approved');
      const template = inDisaster ? (pause ? 'DISASTER_PAUSE' : 'DISASTER_SUPPORT') : 'REMIND_DUE';
      const dup = st.serverSide.messages.some((m) => m.borrowerId === b.id && m.template === template && m.targetDateISO === tomorrow);
      if (dup) continue;
      const schedule = st.reference.schedules[b.id];
      const slots = inDisaster
        ? (pause
          ? { name: b.nameBn, weeks: pause.weeks.length, date: 'পরের সপ্তাহে', amount: schedule.weeklyInstalment }
          : { name: b.nameBn })
        : { name: b.nameBn, amount: schedule.weeklyInstalment, date: tomorrow };
      const channel = inDisaster && (b.messagePref === 'voice' || b.messagePref === 'both') ? 'voice' : 'sms';
      const audio = channel === 'voice' && (b.id === 'b-01-04' || b.id === 'b-02-01')
        ? (b.id === 'b-01-04' ? '/audio/reminder-amena.wav' : '/audio/flood-johora.wav')
        : null;
      const n = useStore.getState().seq.message + 1;
      useStore.getState().addMessage({
        id: `m-${n}`, kind: inDisaster ? 'disaster' : 'reminder', template, borrowerId: b.id, centreId: centre.id,
        channel, textBn: renderTemplate(template, slots), relatedEventId: null, audio,
        createdAt: nowISO(), targetDateISO: tomorrow, simulated: true,
      });
      created += 1;
    }
  }
  st.markScript('reminders');
  st.pushToast({ kind: 'success', textBn: `${created}টি রিমাইন্ডার তৈরি (সিমুলেটেড)` });
  return created;
}

export function approvePauses(borrowerIds) {
  const st = useStore.getState();
  const pauses = borrowerIds.map((id, i) => {
    const cw = st.reference.currentWeeks[id];
    // Pause length uses the ORIGINAL band (support → 4 weeks), not the disaster-adjusted one.
    const band = st.reference.risk[id]?.band || 'regular';
    const count = band === 'support' ? 4 : 2;
    return {
      id: `pp-${st.seq.pause + i + 1}`, borrowerId: id, centreId: st.reference.borrowerById[id].centreId,
      weeks: Array.from({ length: count }, (_, k) => cw + k), weeksCount: count, approvedAt: nowISO(), note: 'বন্যার কারণে বিরতি',
    };
  });
  // Feature #21: disaster pauses live on the same append-only amendment mechanism.
  for (const p of pauses) {
    st.addAmendment({ id: `am-${st.serverSide.amendments.length + 1}`, type: 'disaster_hold', borrowerId: p.borrowerId, weeks: p.weeks, status: 'approved', approvedAt: p.approvedAt, note: p.note, proposalId: null });
  }
  st.markScript('pauses');
  st.pushToast({ kind: 'success', textBn: st.ui.lang === 'en' ? `Instalment pause approved for ${pauses.length}` : `${pauses.length} জনের কিস্তি বিরতি অনুমোদিত` });
  return pauses;
}

export function riskBandFor(st, borrowerId) {
  const disaster = activeDisasterCentreIds(st);
  const b = st.reference.borrowerById[borrowerId];
  if (disaster.includes(b.centreId)) {
    const adj = st.reference.disasterRisk?.[borrowerId];
    if (adj) return adj.band;
  }
  return st.reference.risk?.[borrowerId]?.band || 'regular';
}

export function jumpEvening() {
  jumpTo(18, 0, 0);
  useStore.getState().pushToast({ kind: 'info', textBn: 'সন্ধ্যা ৬:০০ — ক্যাশ মিল ও রিমাইন্ডারের সময়' });
}

export function jumpNextMorning() {
  jumpTo(7, 30, 1);
  useStore.getState().pushToast({ kind: 'info', textBn: 'পরের দিন সকাল ৭:৩০' });
}

export function resetClockOnly() {
  resetClock();
  useStore.getState().pushToast({ kind: 'info', textBn: 'ঘড়ি রিসেট: সকাল ৭:৩০' });
}

export function fillCashCounts() {
  const st = useStore.getState();
  const expected = expectedCash(phoneViewEvents(st, 'rina'), 'u-rina', todayISO());
  return breakdownFor(expected);
}

export function phoneViewEvents(st, phoneId) {
  const phone = st.phones[phoneId];
  const seen = new Set(phone.snapshot.map((e) => e.clientTxId));
  const queueEvents = phone.queue
    .filter((q) => q.state !== 'discarded' && !seen.has(q.event.clientTxId))
    .map((q) => q.event);
  return [...phone.snapshot, ...queueEvents];
}

export function resetEverything() {
  resetEngine();
  resetIdCounter();
  resetClock();
  useStore.getState().resetAll();
  useStore.getState().pushToast({ kind: 'success', textBn: 'সব রিসেট হয়েছে' });
}
