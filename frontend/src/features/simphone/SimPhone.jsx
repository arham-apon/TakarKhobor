import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Play, ChevronLeft, Send } from 'lucide-react';
import { useBorrowers, useMessages, useRepo, useReference } from '@/data/hooks';
import { formatDateTime, formatTime, toBnDigits } from '@/lib/bn';
import { Card } from '@/components/Card';
import { Button } from '@/components/Button';
import { Field, Input, Select } from '@/components/Fields';
import { SampleTag } from '@/components/Labels';
import { EmptyState } from '@/components/Display';
import { AudioPlayer } from '@/components/Media';

/** Bangla kind labels for the inbox (plan 6.3). */
const KIND_LABEL = {
  receipt: 'রসিদ',
  reminder: 'রিমাইন্ডার',
  disaster: 'দুর্যোগ বার্তা',
  balance_reply: 'ব্যালেন্স উত্তর',
  privacy_reply: 'গোপনীয়তা উত্তর',
  usage_help: 'ব্যবহার নির্দেশনা',
  inbound: 'পাঠানো SMS',
};

/**
 * Feature-phone simulation (plan 6.3): receipts, reminders, disaster and balance
 * replies for one borrower, plus an SMS balance-check box. Always Bangla, all
 * digits Bangla. Delivery is simulated and labelled.
 */
export function SimPhone() {
  const { t } = useTranslation();
  const repo = useRepo();
  const borrowers = useBorrowers();
  const reference = useReference();
  const messages = useMessages();
  const [borrowerId, setBorrowerId] = useState('b-01-03');
  const [openId, setOpenId] = useState(null);
  const [sender, setSender] = useState('b-01-03');
  const [text, setText] = useState('');

  const borrower = reference.borrowerById[borrowerId];
  const inbox = messages.filter((m) => m.borrowerId === borrowerId || m.borrowerId == null).reverse();
  const openMsg = openId ? messages.find((m) => m.id === openId) : null;

  const chooseBorrower = (id) => { setBorrowerId(id); setSender(id); setOpenId(null); };
  const send = () => {
    if (!text.trim()) return;
    repo.sendBalanceSms({ senderBorrowerId: sender || null, text });
    setText('');
  };

  return (
    <div className="body-lg mx-auto max-w-sm px-4 py-6">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <p className="h5">সিমুলেটেড ফোন</p>
        <SampleTag />
      </div>

      <Field label="সদস্য বাছাই করুন">
        <Select value={borrowerId} onChange={(e) => chooseBorrower(e.target.value)}>
          {borrowers.map((b) => (
            <option key={b.id} value={b.id}>
              {b.nameBn} — কেন্দ্র {reference.centreById[b.centreId].numberBn}, সদস্য {toBnDigits(b.memberNo)}
            </option>
          ))}
        </Select>
      </Field>

      {/* Feature-phone frame: small rounded screen + decorative keypad dots. */}
      <div className="mt-4 rounded-xxl border border-hairline bg-card p-3">
        <div className="mx-auto mb-2 h-1.5 w-16 rounded-full bg-control" aria-hidden="true" />
        <div className="rounded-xl border border-hairline bg-page p-3" style={{ minHeight: 320, maxHeight: 440, overflowY: 'auto' }}>
          {openMsg ? (
            <div>
              <button type="button" onClick={() => setOpenId(null)} className="mb-2 inline-flex items-center gap-1 sm text-brand-strong">
                <ChevronLeft size={16} /> ইনবক্সে ফিরুন
              </button>
              <div className="rounded-md border border-hairline bg-card p-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="badge badge-neutral">{KIND_LABEL[openMsg.kind] || 'বার্তা'}</span>
                  <span className="xs text-muted">{formatDateTime(openMsg.createdAt)}</span>
                </div>
                <p className="body-lg mt-2 text-ink">{openMsg.textBn}</p>
                {openMsg.channel === 'voice' ? (
                  openMsg.audio ? (
                    <div className="mt-3"><AudioPlayer src={openMsg.audio} label={t('borrower.audioLabel')} /></div>
                  ) : (
                    <p className="xs mt-2 text-muted">{t('borrower.audioOnlyTwo')}</p>
                  )
                ) : null}
                <p className="xs mt-3 text-muted">{t('common.simulatedSms')}</p>
              </div>
            </div>
          ) : (
            <div>
              <div className="mb-2 flex items-center justify-between">
                <p className="h6">ইনবক্স</p>
                <span className="xs text-muted">{toBnDigits(inbox.length)}টি বার্তা</span>
              </div>
              {inbox.length === 0 ? (
                <EmptyState title="কোনো বার্তা নেই" body="এই সদস্যের ইনবক্স এখন খালি।" />
              ) : (
                <ul className="space-y-2">
                  {inbox.map((m) => (
                    <li key={m.id}>
                      <button type="button" onClick={() => setOpenId(m.id)} className="w-full rounded-md border border-hairline bg-card p-2 text-left hover:bg-control">
                        <div className="flex items-center justify-between gap-2">
                          <span className="badge badge-neutral">{KIND_LABEL[m.kind] || 'বার্তা'}</span>
                          <span className="xs text-muted">{formatTime(m.createdAt)}</span>
                        </div>
                        <p className="sm mt-1 line-clamp-2 text-body">{m.textBn}</p>
                        {m.channel === 'voice' ? (
                          <span className="xs mt-1 inline-flex items-center gap-1 text-brand-strong"><Play size={12} /> ভয়েস বার্তা</span>
                        ) : null}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>
        <div className="mt-3 grid grid-cols-3 gap-2 px-8" aria-hidden="true">
          {Array.from({ length: 12 }).map((_, i) => (
            <span key={i} className="mx-auto h-3 w-3 rounded-full bg-control" />
          ))}
        </div>
      </div>

      <p className="xs mt-2 text-center text-muted">{t('common.simulatedSms')}</p>

      {/* SMS balance check (plan 6.3 step 6). */}
      <Card className="mt-4 p-4">
        <p className="h6 mb-2">ব্যালেন্স চেক</p>
        <Field label="প্রেরকের নম্বর">
          <Select value={sender} onChange={(e) => setSender(e.target.value)}>
            <option value={borrowerId}>{toBnDigits(borrower.phoneMasked)}</option>
            <option value="">অচেনা নম্বর</option>
          </Select>
        </Field>
        <Field label="বার্তা" className="mt-2">
          <Input value={text} onChange={(e) => setText(e.target.value)} placeholder="TK ৪৮২১" />
        </Field>
        <Button className="mt-3" block onClick={send}><Send size={16} /> পাঠান</Button>
        <p className="xs mt-2 text-muted">কোড না দিলে ব্যবহার নির্দেশনা আসবে।</p>
      </Card>
    </div>
  );
}
