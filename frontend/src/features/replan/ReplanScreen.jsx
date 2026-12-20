import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { PageHeader, ProgressBar } from '@/components/Display';
import { Card } from '@/components/Card';
import { Button } from '@/components/Button';
import { Badge } from '@/components/Badge';
import { Modal } from '@/components/Overlays';
import { Alert } from '@/components/Alert';
import { SampleTag, DemoLabel } from '@/components/Labels';
import { Field, Textarea } from '@/components/Fields';
import { useProposals, useRepo, useLang, useReplanCeiling } from '@/data/hooks';
import { dueForWeek } from '@/domain/schedule';
import { CLASS_LABEL_BN } from '@/domain/replan';
import { formatMoney, formatNumber, toAsciiDigits } from '@/lib/bn';

const CLASS_TONE = { temporary_shock: 'teal', uncertain: 'warning', chronic_overload: 'danger', anomaly_review: 'danger' };
const STATUS_TONE = { proposed: 'brand', queued_over_budget: 'warning', field_verified: 'teal', approved: 'success', rejected: 'neutral', expired: 'neutral', anomaly_review: 'danger' };

export function ReplanScreen() {
  const { t } = useTranslation();
  const lang = useLang();
  const repo = useRepo();
  const proposals = useProposals();
  const ceiling = useReplanCeiling();
  const [openId, setOpenId] = useState(null);
  const [confirmOver, setConfirmOver] = useState(null);
  const [rejectId, setRejectId] = useState(null);
  const [rejectNote, setRejectNote] = useState('');
  const budget = repo.replanBudget();
  const llp = repo.llpPreview();
  const open = proposals.find((p) => p.id === openId) || null;
  const sorted = [...proposals].sort((a, b) => b.priority - a.priority);

  const doApprove = (p) => {
    const over = p.status === 'queued_over_budget';
    if (over) setConfirmOver(p);
    else repo.approveProposal(p.id);
  };

  return (
    <div>
      <PageHeader
        title={t('replan.title')}
        sub={t('replan.sub')}
        tag={<><SampleTag /><DemoLabel text={repo.live ? t('live.replanLabel') : t('replan.aiLabel')} /></>}
        actions={<Button onClick={() => repo.generateProposals()}>{t('replan.generate')}</Button>}
      />

      <div className="mb-4 grid gap-4 lg:grid-cols-2">
        <Card className="p-4">
          <p className="h6">{t('replan.budgetCardTitle')}</p>
          {budget.weeks.map((w) => (
            <div key={w.off} className="mt-2">
              <div className="xs flex justify-between text-muted">
                <span>{t('replan.week')} {formatNumber(w.off + 1, lang)}</span>
                <span>{formatMoney(w.deferred, lang)} / {formatMoney(w.expected, lang)} ({formatNumber(w.pct.toFixed(1), lang)}%)</span>
              </div>
              <ProgressBar value={w.pct} max={Math.max(ceiling, w.pct)} tone={w.over ? 'warning' : 'teal'} />
            </div>
          ))}
          <p className="xs mt-2 text-muted">{t('replan.activeReplans')}: {formatNumber(budget.activeReplans, lang)} · {t('replan.ceiling')}: {formatNumber(ceiling, lang)}</p>
        </Card>
        <Card className="p-4">
          <p className="h6">{t('replan.provisionCardTitle')} <Badge tone="warning">{t('replan.estimateLabel')}</Badge></p>
          <p className="sm mt-2 text-body">
            {formatMoney(llp.current, lang)} → {formatMoney(llp.without, lang)} (without) / {formatMoney(llp.withPlan, lang)} (with)
          </p>
          <p className="xs mt-1 text-muted">{t('replan.totalUnchanged')} · {t('replan.arrearsStay')}</p>
        </Card>
      </div>

      {!sorted.length ? (
        <Card className="p-6 text-center"><p className="sm text-muted">{t('replan.noProposals')}</p></Card>
      ) : (
        <Card className="overflow-x-auto p-0">
          <table className="tbl">
            <thead>
              <tr>
                <th>{t('replan.colName')}</th><th>{t('replan.colCentre')}</th><th>{t('replan.colClass')}</th>
                <th>{t('replan.colArrears')}</th><th>{t('replan.colDays')}</th><th>{t('replan.colLoanClass')}</th>
                <th>{t('replan.colOption')}</th><th>{t('replan.colStatus')}</th><th></th>
              </tr>
            </thead>
            <tbody>
              {sorted.map((p) => {
                const b = repo.borrower(p.borrowerId);
                return (
                  <tr key={p.id}>
                    <td className="font-medium text-ink">{lang === 'bn' ? b.nameBn : b.nameEn}</td>
                    <td>{lang === 'bn' ? repo.reference().centreById[b.centreId].numberBn : toAsciiDigits(repo.reference().centreById[b.centreId].numberBn)}</td>
                    <td><Badge tone={CLASS_TONE[p.class]}>{t(`replan.class_${p.class}`)}</Badge></td>
                    <td>{formatMoney(p.arrears, lang)}</td>
                    <td>{formatNumber(p.days, lang)}</td>
                    <td>{lang === 'bn' ? CLASS_LABEL_BN[p.loanClass] : p.loanClass}</td>
                    <td>{p.option ? t(`replan.opt_${p.option.type}`) : '—'}</td>
                    <td><Badge tone={STATUS_TONE[p.status]}>{t(`replan.status_${p.status}`)}</Badge></td>
                    <td>
                      {p.class === 'anomaly_review'
                        ? <Link className="link sm" to="/manager/guard">{t('replan.anomalyLink')}</Link>
                        : <Button size="sm" variant="secondary" onClick={() => setOpenId(p.id)}>{t('replan.detail')}</Button>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </Card>
      )}

      {open ? (
        <Card className="mt-4 p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="h5">{lang === 'bn' ? repo.borrower(open.borrowerId).nameBn : repo.borrower(open.borrowerId).nameEn} · {t(`replan.class_${open.class}`)}</p>
            <Badge tone={STATUS_TONE[open.status]}>{t(`replan.status_${open.status}`)}</Badge>
          </div>
          <p className="sm mt-1 text-muted">{(lang === 'bn' ? open.reasonsBn : open.reasonsEn).join(' · ')}</p>
          <p className="h6 mt-4">{t('replan.beforeAfter')}</p>
          <table className="tbl mt-2">
            <thead><tr><th>{t('replan.week')}</th><th>{t('replan.before')}</th><th>{t('replan.after')}</th></tr></thead>
            <tbody>
              {repo.live && open.previewAfter?.length ? open.previewAfter.slice(0, 8).map((a) => {
                // live: the server's own before/after preview for this proposal
                const before = open.previewBefore.find((x) => x.week_no === a.week_no);
                return (
                  <tr key={a.week_no}>
                    <td>{formatNumber(a.week_no, lang)}</td>
                    <td>{formatMoney(before ? before.amount_bdt : dueForWeek(repo.schedule(open.borrowerId), a.week_no), lang)}</td>
                    <td>{formatMoney(a.amount_bdt, lang)}</td>
                  </tr>
                );
              }) : Array.from({ length: 8 }, (_, i) => {
                const w = open.option ? (open.option.startWeek ?? open.option.weeks?.[0] ?? repo.currentWeek(open.borrowerId)) : repo.currentWeek(open.borrowerId);
                const wk = w + i;
                const orig = repo.schedule(open.borrowerId);
                const eff = repo.effectiveSchedule(open.borrowerId);
                return (
                  <tr key={wk}>
                    <td>{formatNumber(wk, lang)}</td>
                    <td>{formatMoney(dueForWeek(orig, wk), lang)}</td>
                    <td>{formatMoney(dueForWeek(eff, wk), lang)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <p className="sm mt-3 text-body">{t('replan.cashCost')}: {formatMoney(open.cashCost, lang)} · {t('replan.provision')}: {formatNumber(open.provision, lang)}% <Badge tone="warning">{t('replan.estimateLabel')}</Badge></p>
          {open.fieldNote ? <p className="sm mt-1 text-muted">{t('replan.fieldNote')}: {open.fieldNote}</p> : null}
          <div className="mt-4 flex flex-wrap gap-2">
            {open.status !== 'approved' && open.status !== 'rejected' && open.status !== 'expired' && open.option ? (
              <>
                <Button onClick={() => doApprove(open)}>{t('replan.approve')}</Button>
                {open.option.type === 'step_down' ? (
                  <Button variant="secondary" onClick={() => repo.changeTemplate(open.id, { ...open.option, recovery: open.option.recovery === 'spread' ? 'tail' : 'spread' })}>
                    {t('replan.change')}: {open.option.recovery === 'spread' ? t('replan.recoveryTail') : t('replan.recoverySpread')}
                  </Button>
                ) : null}
                <Button variant="danger" onClick={() => { setRejectId(open.id); setRejectNote(''); }}>{t('replan.reject')}</Button>
              </>
            ) : null}
            {open.status === 'approved' && open.amendmentId ? (
              <Button variant="secondary" onClick={() => repo.revokeAmendment(open.amendmentId)}>{t('replan.revoke')}</Button>
            ) : null}
            <Button variant="ghost" onClick={() => setOpenId(null)}>{t('common.close')}</Button>
          </div>
        </Card>
      ) : null}

      <Modal open={Boolean(confirmOver)} onClose={() => setConfirmOver(null)} title={t('replan.overBudgetTitle')}
        footer={<>
          <Button variant="secondary" onClick={() => setConfirmOver(null)}>{t('common.cancel')}</Button>
          <Button variant="warning" onClick={() => { repo.approveProposal(confirmOver.id); setConfirmOver(null); }}>{t('replan.approve')}</Button>
        </>}>
        <Alert tone="warning">{t('replan.overBudgetBody')}</Alert>
      </Modal>

      <Modal open={Boolean(rejectId)} onClose={() => setRejectId(null)} title={t('replan.reject')}
        footer={<>
          <Button variant="secondary" onClick={() => setRejectId(null)}>{t('common.cancel')}</Button>
          <Button variant="danger" disabled={!rejectNote.trim()} onClick={() => { repo.rejectProposal(rejectId, rejectNote); setRejectId(null); }}>{t('replan.reject')}</Button>
        </>}>
        <Field label={t('replan.fieldNote')}><Textarea value={rejectNote} onChange={(e) => setRejectNote(e.target.value)} /></Field>
      </Modal>
    </div>
  );
}
