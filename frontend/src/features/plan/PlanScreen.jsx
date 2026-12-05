import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowUp, ArrowDown, X, Plus, Check, RefreshCw } from 'lucide-react';
import { Card } from '@/components/Card';
import { Button } from '@/components/Button';
import { Badge } from '@/components/Badge';
import { Alert } from '@/components/Alert';
import { Select } from '@/components/Fields';
import { PageHeader, Avatar } from '@/components/Display';
import { SampleTag, DemoLabel } from '@/components/Labels';
import {
  useRepo, usePlan, useDisasterCentreIds, useEffectiveNetwork, useCentres,
  useBorrowers, useDemoNow, useLang,
} from '@/data/hooks';
import { dateISO, formatTime, formatNumber } from '@/lib/bn';

const STEPS = ['তথ্য সংগ্রহ', 'পরিকল্পনা তৈরি', 'যাচাই', 'আপনার অনুমোদনের অপেক্ষায়'];

/** Visit Plan (/officer/plan) — plan 5.5. Pre-written variants, real editing, approval gate. */
export function PlanScreen() {
  const { t } = useTranslation();
  const lang = useLang();
  const repo = useRepo();
  const plan = usePlan();
  const disasterIds = useDisasterCentreIds();
  const net = useEffectiveNetwork();
  const centres = useCentres();
  const variants = repo.planVariants();
  const now = useDemoNow();
  const today = dateISO(new Date(now).toISOString());

  const [genStep, setGenStep] = useState(-1);
  const [addCentre, setAddCentre] = useState('c-01');
  const [addBorrower, setAddBorrower] = useState('');
  const timers = useRef([]);
  const alive = useRef(true);

  const offline = net.effective === 'offline';
  const addOptions = useBorrowers(addCentre);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      timers.current.forEach(clearTimeout);
    };
  }, []);

  // Disaster rule enforced on the draft itself: only welfare in a disaster centre.
  useEffect(() => {
    if (!plan || plan.status !== 'draft') return;
    const bad = plan.items.some((it) => disasterIds.includes(it.centreId) && it.action !== 'welfare');
    if (bad) {
      repo.editPlan({
        items: plan.items.map((it) => (disasterIds.includes(it.centreId)
          ? { ...it, action: 'welfare', reasonBn: 'বন্যায় খোঁজখবর নিন' }
          : it)),
      });
    }
  }, [plan, disasterIds, repo]);

  const generate = async (regenerate = false) => {
    if (offline || genStep >= 0) return;
    setGenStep(0);
    timers.current.forEach(clearTimeout);
    timers.current = [
      setTimeout(() => { if (alive.current) setGenStep(1); }, 650),
      setTimeout(() => { if (alive.current) setGenStep(2); }, 1300),
      setTimeout(() => { if (alive.current) setGenStep(3); }, 1950),
    ];
    await repo.generatePlan({ regenerate });
    timers.current.forEach(clearTimeout);
    if (alive.current) setGenStep(-1);
  };

  const items = plan?.items || [];
  const isDraft = plan?.status === 'draft';

  const setItems = (next) => repo.editPlan({ items: next.map((it, i) => ({ ...it, order: i })) });
  const move = (i, dir) => {
    const j = i + dir;
    if (j < 0 || j >= items.length) return;
    const next = [...items];
    [next[i], next[j]] = [next[j], next[i]];
    setItems(next);
  };
  const changeAction = (i, action) => setItems(items.map((it, j) => (j === i ? { ...it, action } : it)));
  const removeItem = (i) => setItems(items.filter((_, j) => j !== i));
  const addItem = () => {
    if (!addBorrower) return;
    const b = repo.borrower(addBorrower);
    const action = disasterIds.includes(b.centreId) ? 'welfare' : 'collect';
    setItems([...items, {
      id: `pi-add-${addBorrower}`,
      borrowerId: addBorrower,
      centreId: b.centreId,
      action,
      reasonBn: 'নিজে যোগ করা হয়েছে',
      order: items.length,
    }]);
    setAddBorrower('');
  };

  const generating = genStep >= 0;

  return (
    <div>
      <PageHeader title={t('nav.plan')} tag={<SampleTag />} />

      {generating ? (
        <Card className="mb-4 p-4">
          <h2 className="h6 mb-2">পরিকল্পনা তৈরি হচ্ছে…</h2>
          <ul className="space-y-2">
            {STEPS.map((s, i) => (
              <li key={s} className="sm flex items-center gap-2">
                {i < genStep ? (
                  <Check size={16} className="text-success-strong" />
                ) : i === genStep ? (
                  <RefreshCw size={16} className="animate-spin text-teal" />
                ) : (
                  <span className="inline-block h-3 w-3 rounded-full border border-hairline" aria-hidden="true" />
                )}
                <span className={i <= genStep ? 'text-ink' : 'text-muted'}>{s}</span>
              </li>
            ))}
          </ul>
        </Card>
      ) : null}

      {!plan && !generating ? (
        <Card className="p-6 text-center">
          <h2 className="h5">{t('officer.makePlan')}</h2>
          <p className="sm mx-auto mt-1 max-w-sm text-muted">
            AI সহায়ক আজকের সফরের পরিকল্পনা দেবে — আপনি সম্পাদনা ও অনুমোদন করলে তবেই ব্যবহার হবে।
          </p>
          {offline ? (
            <Alert tone="info" className="mt-3 text-left">
              আজকের পরিকল্পনা তৈরিতে ইন্টারনেট লাগবে। সংগ্রহ গ্রিড অফলাইনেও চলবে।
            </Alert>
          ) : null}
          <div className="mt-4">
            <Button disabled={offline} onClick={() => generate(false)}>{t('officer.makePlan')}</Button>
          </div>
        </Card>
      ) : null}

      {plan ? (
        <div className="space-y-4">
          <Card className="p-4">
            <div className="flex flex-wrap items-center gap-2">
              <DemoLabel text={t('officer.planLabel')} />
              {plan.status === 'approved' ? (
                <Badge tone="success">{t('common.approved')}, {formatTime(plan.approvedAt, lang)}</Badge>
              ) : (
                <Badge tone="neutral">খসড়া — অনুমোদনের অপেক্ষায়</Badge>
              )}
            </div>
            <p className="body-lg mt-2 text-ink">{plan.summaryBn}</p>
          </Card>

          <section>
            <h2 className="h6 mb-2">কেন্দ্রের ক্রম</h2>
            <div className="space-y-2">
              {plan.centreOrder.map((cid, i) => {
                const c = centres.find((x) => x.id === cid);
                if (!c) return null;
                const inDisaster = disasterIds.includes(cid);
                return (
                  <Card key={cid} className="flex items-center justify-between gap-3 p-3">
                    <div className="flex items-center gap-3">
                      <span className="xs text-muted">{formatNumber(i + 1, lang)}</span>
                      <div>
                        <p className="sm font-medium text-ink">{c.nameBn}</p>
                        <p className="xs text-muted">{formatTime(`${today}T${c.meetingTime}:00+06:00`, lang)}</p>
                      </div>
                    </div>
                    {inDisaster ? <Badge tone="danger">সিমুলেটেড সতর্কতা</Badge> : null}
                  </Card>
                );
              })}
            </div>
          </section>

          <section>
            <h2 className="h6 mb-2">অগ্রাধিকার সদস্য</h2>
            <div className="space-y-2">
              {items.map((it, i) => {
                const b = repo.borrower(it.borrowerId);
                if (!b) return null;
                const restricted = disasterIds.includes(it.centreId);
                const options = restricted ? ['welfare'] : variants.actions;
                return (
                  <Card key={it.id} className="p-3">
                    <div className="flex items-start gap-3">
                      <span className="xs mt-1 text-muted">{formatNumber(i + 1, lang)}</span>
                      <Avatar name={b.nameBn} size={32} />
                      <div className="min-w-0 flex-1">
                        <p className="sm font-medium text-ink">{b.nameBn}</p>
                        <p className="xs text-muted">{it.reasonBn}</p>
                        <div className="mt-2 flex flex-wrap items-center gap-2">
                          {isDraft ? (
                            <Select
                              className="w-auto"
                              style={{ height: 34 }}
                              value={it.action}
                              aria-label={`${b.nameBn} — কাজ`}
                              onChange={(e) => changeAction(i, e.target.value)}
                            >
                              {options.map((a) => (
                                <option key={a} value={a}>{variants.actionLabelsBn[a]}</option>
                              ))}
                            </Select>
                          ) : (
                            <Badge tone="brand">{variants.actionLabelsBn[it.action]}</Badge>
                          )}
                          {restricted ? <span className="xs text-warning-strong">{t('officer.welfareOnly')}</span> : null}
                        </div>
                      </div>
                      {isDraft ? (
                        <div className="flex shrink-0 flex-col gap-1">
                          <button type="button" className="icon-btn" style={{ width: 30, height: 30 }} aria-label="উপরে নিন" disabled={i === 0} onClick={() => move(i, -1)}>
                            <ArrowUp size={15} />
                          </button>
                          <button type="button" className="icon-btn" style={{ width: 30, height: 30 }} aria-label="নিচে নিন" disabled={i === items.length - 1} onClick={() => move(i, 1)}>
                            <ArrowDown size={15} />
                          </button>
                          <button type="button" className="icon-btn" style={{ width: 30, height: 30 }} aria-label="বাদ দিন" onClick={() => removeItem(i)}>
                            <X size={15} />
                          </button>
                        </div>
                      ) : null}
                    </div>
                  </Card>
                );
              })}
            </div>

            {isDraft ? (
              <Card className="mt-2 p-3">
                <p className="sm mb-2 font-medium text-ink">সদস্য যোগ করুন</p>
                <div className="flex flex-wrap items-center gap-2">
                  <Select className="w-auto" style={{ height: 34 }} value={addCentre} aria-label="কেন্দ্র" onChange={(e) => { setAddCentre(e.target.value); setAddBorrower(''); }}>
                    {plan.centreOrder.map((cid) => {
                      const c = centres.find((x) => x.id === cid);
                      return c ? <option key={cid} value={cid}>{c.nameBn}</option> : null;
                    })}
                  </Select>
                  <Select className="w-auto" style={{ height: 34 }} value={addBorrower} aria-label="সদস্য" onChange={(e) => setAddBorrower(e.target.value)}>
                    <option value="">সদস্য বেছে নিন</option>
                    {addOptions
                      .filter((b) => !items.some((it) => it.borrowerId === b.id))
                      .map((b) => (
                        <option key={b.id} value={b.id}>{b.nameBn} (#{b.memberNo})</option>
                      ))}
                  </Select>
                  <Button size="sm" variant="secondary" disabled={!addBorrower} onClick={addItem}>
                    <Plus size={14} /> যোগ করুন
                  </Button>
                </div>
              </Card>
            ) : null}
          </section>

          <div className="flex flex-wrap gap-2">
            {isDraft ? (
              <>
                <Button onClick={() => repo.approvePlan()}>{t('officer.approve')}</Button>
                <Button variant="secondary" disabled={offline || generating} onClick={() => generate(true)}>
                  {t('officer.regenerate')}
                </Button>
                <Button variant="outline" onClick={() => repo.rejectPlan()}>{t('officer.reject')}</Button>
              </>
            ) : (
              <Button variant="secondary" disabled={offline || generating} onClick={() => generate(true)}>
                {t('officer.regenerate')}
              </Button>
            )}
          </div>
          {offline && isDraft ? (
            <p className="xs text-muted">অফলাইনে পরিকল্পনা দেখা ও অনুমোদন করা যায়; নতুন করে তৈরিতে ইন্টারনেট লাগবে।</p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}