import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Modal } from '@/components/Overlays';
import { Button } from '@/components/Button';
import { Badge } from '@/components/Badge';
import { Alert } from '@/components/Alert';
import { Avatar } from '@/components/Display';
import { DemoLabel } from '@/components/Labels';
import { SearchInput } from '@/components/Chrome';
import { Field, Input } from '@/components/Fields';
import { useRepo, useBorrowers, useQueue, useDemoNow, useLang } from '@/data/hooks';
import { matchCandidates } from '@/domain/normalize';
import { classifyAmount } from '@/domain/ledger';
import { dateISO, formatMoney, formatNumber, toBnDigits, toAsciiDigits } from '@/lib/bn';

const KIND_TONE = {
  missed: 'danger',
  short: 'warning',
  full: 'success',
  catchup: 'success',
  advance: 'brand',
  blocked: 'danger',
};

/**
 * Voice/text confirmation modal (plan 5.2 steps 6–9). Real frontend logic:
 * name candidates inside the CURRENT centre, amount classification and the
 * stated-remaining check. Nothing enters the queue until Save is pressed.
 */
export function VoiceConfirmation({ clip, centreId, source = 'voice' }) {
  const { t } = useTranslation();
  const lang = useLang();
  const bn = lang === 'bn';
  const repo = useRepo();
  const borrowers = useBorrowers(centreId);
  const queue = useQueue('rina');
  const now = useDemoNow();
  const today = dateISO(new Date(now).toISOString());

  const [resolutions, setResolutions] = useState(() => clip.drafts.map((d) => {
    const cands = matchCandidates(d.borrower_query, borrowers);
    return {
      borrowerId: (d.borrowerId && borrowers.some((b) => b.id === d.borrowerId) ? d.borrowerId : null) || (cands.length === 1 ? cands[0].id : null),
      amountOverride: null,
      savingsOverride: null,
    };
  }));
  const [pickerFor, setPickerFor] = useState(null);
  const [search, setSearch] = useState('');

  const candidatesFor = (i) => {
    const server = (clip.drafts[i].candidates || []).map((c) => borrowers.find((b) => b.id === c.borrowerId)).filter(Boolean);
    return server.length ? server : matchCandidates(clip.drafts[i].borrower_query, borrowers);
  };
  const patch = (i, p) => setResolutions((rs) => rs.map((r, j) => (j === i ? { ...r, ...p } : r)));

  const sq = search.trim();
  const sqa = toAsciiDigits(sq).toLowerCase();
  const searchHits = sq
    ? borrowers.filter((b) => b.nameBn.includes(sq) || b.nameEn.toLowerCase().includes(sqa) || String(b.memberNo).includes(sqa) || toBnDigits(b.memberNo).includes(sq))
    : borrowers;

  const resolved = resolutions.map((r, i) => {
    const d = clip.drafts[i];
    const b = r.borrowerId ? repo.borrower(r.borrowerId) : null;
    let due = 0;
    let arrears = 0;
    let weekly = 0;
    if (b) {
      const acc = repo.account(b.id, 'phone');
      const row = acc.weeks[repo.currentWeek(b.id) - 1];
      due = row ? row.due : 0;
      arrears = acc.arrears;
      weekly = repo.schedule(b.id).weeklyInstalment;
    }
    const baseAmount = d.paid_amount_bdt != null ? d.paid_amount_bdt : (d.status === 'paid_full' ? due : 0);
    const amount = r.amountOverride != null ? r.amountOverride : baseAmount;
    const savings = r.savingsOverride != null ? r.savingsOverride : (d.savings_amount_bdt || 0);
    const cls = b ? classifyAmount(amount, due, arrears, weekly) : null;
    const already = Boolean(b) && queue.some((x) => x.event.borrowerId === b.id && x.state !== 'discarded' && dateISO(x.event.recordedAt) === today);
    const confirmable = Boolean(b) && Boolean(cls) && !cls.blocked;
    return { d, b, due, arrears, amount, savings, cls, already, confirmable };
  });

  const allOk = resolved.every((x) => x.confirmable);

  const save = () => {
    repo.confirmVoice(clip.id, resolved.map((x) => ({
      borrowerId: x.b.id,
      amount: x.amount,
      savings: x.savings,
      source,
      transcript: clip.transcript,
    })));
  };

  const pick = (i, borrowerId) => {
    patch(i, { borrowerId });
    setPickerFor(null);
    setSearch('');
  };

  const pickerCandidates = pickerFor != null ? candidatesFor(pickerFor) : [];

  return (
    <>
      <Modal
        open
        onClose={() => repo.discardVoice(clip.id)}
        title={t('officer.confirmTitle')}
        wide
        footer={(
          <>
            <Button variant="outline" onClick={() => repo.discardVoice(clip.id)}>{t('common.cancel')}</Button>
            <Button disabled={!allOk} onClick={save}>{t('common.save')}</Button>
          </>
        )}
      >
        <p className="xs mb-3 text-muted">{t('officer.confirmIntro')}</p>
        <div className="space-y-3">
          {resolved.map((x, i) => (
            <div key={clip.drafts[i].borrower_query + String(i)} className="card p-4">
              <p className="sm text-ink">“{clip.transcript}”</p>
              <DemoLabel text={clip.live ? `${t('live.voiceHeard')}${clip.parser ? ` · ${t('live.voiceParser', { parser: clip.model || clip.parser })}` : ''}` : t('officer.scriptedTranscript')} className="mt-1" />
              {clip.live && clip.drafts.length > 1 ? <p className="xs mt-1 font-medium text-body">“{clip.drafts[i].borrower_query}”</p> : null}

              <div className="mt-3">
                {x.b ? (
                  <div className="flex items-center gap-2">
                    <Avatar name={bn ? x.b.nameBn : x.b.nameEn} size={32} />
                    <div className="min-w-0 flex-1">
                      <p className="sm font-medium text-ink">{bn ? x.b.nameBn : x.b.nameEn}</p>
                      <p className="xs text-muted">{t('common.guardian')}: {bn ? x.b.guardianBn : x.b.guardianEn} · #{formatNumber(x.b.memberNo, lang)}</p>
                    </div>
                    <Button size="sm" variant="ghost" onClick={() => { setPickerFor(i); setSearch(''); }}>{t('officer.change')}</Button>
                  </div>
                ) : candidatesFor(i).length > 1 ? (
                  <Alert tone="warning">
                    <span className="sm">{t('officer.pickName')}</span>
                    <Button size="sm" variant="secondary" className="ml-2" onClick={() => { setPickerFor(i); setSearch(''); }}>{t('officer.choose')}</Button>
                  </Alert>
                ) : (
                  <div>
                    <Alert tone="warning">{t('officer.nameNotFound')} — “{clip.drafts[i].borrower_query}”</Alert>
                    <div className="mt-2">
                      <SearchInput value={search} onChange={setSearch} />
                    </div>
                    <ul className="mt-2 space-y-1.5">
                      {searchHits.slice(0, 6).map((b) => (
                        <li key={b.id}>
                          <button type="button" className="card flex w-full items-center gap-2 p-2 text-left hover:bg-brand-softer" onClick={() => pick(i, b.id)}>
                            <Avatar name={bn ? b.nameBn : b.nameEn} size={26} />
                            <span className="sm text-ink">{bn ? b.nameBn : b.nameEn}</span>
                            <span className="xs text-muted">#{formatNumber(b.memberNo, lang)} · {bn ? b.guardianBn : b.guardianEn}</span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>

              {x.b ? (
                <>
                  <p className="xs mt-2 text-muted">
                    {t('common.due')}: {formatMoney(x.due, lang)} · {t('common.arrears')}: {formatMoney(x.arrears, lang)}
                  </p>
                  <div className="mt-2 grid grid-cols-2 gap-2">
                    <Field label={t('common.amount')}>
                      <Input
                        inputMode="numeric"
                        value={String(x.amount)}
                        onChange={(e) => patch(i, { amountOverride: Number(toAsciiDigits(e.target.value).replace(/\D/g, '')) || 0 })}
                      />
                    </Field>
                    <Field label={t('common.savings')}>
                      <Input
                        inputMode="numeric"
                        value={String(x.savings)}
                        onChange={(e) => patch(i, { savingsOverride: Number(toAsciiDigits(e.target.value).replace(/\D/g, '')) || 0 })}
                      />
                    </Field>
                  </div>
                  <div className="mt-2 flex flex-wrap items-center gap-1.5">
                    {x.cls ? <Badge tone={KIND_TONE[x.cls.kind] || 'neutral'}>{t(`officer.class_${x.cls.kind}`)}</Badge> : null}
                    {x.cls && x.cls.confirmNeeded && !x.cls.blocked ? (
                      <span className="xs text-muted">{x.cls.kind === 'missed' ? t('officer.willMarkMissed') : t('officer.advanceConfirmHint')}</span>
                    ) : null}
                  </div>
                  <div className="mt-2 space-y-1.5">
                    {x.cls && x.cls.blocked ? <Alert tone="danger">{t('officer.blockAdvance')}</Alert> : null}
                    {x.d.status === 'paid_full' && x.amount < x.due ? (
                      <Alert tone="warning">{t('officer.fullStatedShort', { due: formatMoney(x.due, lang) })}</Alert>
                    ) : null}
                    {x.d.stated_remaining_bdt != null ? (
                      x.amount + x.d.stated_remaining_bdt === x.due ? (
                        <p className="sm text-success-strong">{t('officer.remainingMatched', { amount: formatNumber(x.d.stated_remaining_bdt, lang) })}</p>
                      ) : (
                        <Alert tone="warning">
                          {t('officer.remainingMismatch', {
                            stated: formatNumber(x.d.stated_remaining_bdt, lang),
                            actual: formatNumber(Math.max(0, x.due - x.amount), lang),
                          })}
                        </Alert>
                      )
                    ) : null}
                    {x.already ? <Alert tone="warning">{t('officer.alreadyRecorded')}</Alert> : null}
                  </div>
                </>
              ) : null}
            </div>
          ))}
        </div>
      </Modal>

      <Modal open={pickerFor != null} onClose={() => setPickerFor(null)} title={t('officer.pickName')}>
        {pickerCandidates.length > 0 ? (
          <ul className="space-y-2">
            {pickerCandidates.map((b) => (
              <li key={b.id}>
                <button type="button" className="card flex w-full items-center gap-3 p-3 text-left hover:bg-brand-softer" onClick={() => pick(pickerFor, b.id)}>
                  <Avatar name={bn ? b.nameBn : b.nameEn} size={32} />
                  <span className="min-w-0">
                    <span className="sm block font-medium text-ink">{bn ? b.nameBn : b.nameEn}</span>
                    <span className="xs block text-muted">{t('common.guardian')}: {bn ? b.guardianBn : b.guardianEn} · {t('common.memberNo')} {formatNumber(b.memberNo, lang)}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <div>
            <div className="mb-2"><SearchInput value={search} onChange={setSearch} /></div>
            <ul className="space-y-1.5">
              {searchHits.slice(0, 8).map((b) => (
                <li key={b.id}>
                  <button type="button" className="card flex w-full items-center gap-2 p-2 text-left hover:bg-brand-softer" onClick={() => pick(pickerFor, b.id)}>
                    <Avatar name={bn ? b.nameBn : b.nameEn} size={26} />
                    <span className="sm text-ink">{bn ? b.nameBn : b.nameEn}</span>
                    <span className="xs text-muted">#{formatNumber(b.memberNo, lang)} · {bn ? b.guardianBn : b.guardianEn}</span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </Modal>
    </>
  );
}