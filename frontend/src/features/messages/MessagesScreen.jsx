import { useState, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { PageHeader } from '@/components/Display';
import { Card } from '@/components/Card';
import { Badge, Chip } from '@/components/Badge';
import { Select } from '@/components/Fields';
import { SearchInput } from '@/components/Chrome';
import { AudioPlayer } from '@/components/Media';
import { SampleTag } from '@/components/Labels';
import { Alert } from '@/components/Alert';
import { useMessages, useCentres, useReference } from '@/data/hooks';
import { formatDateTime, toBnDigits } from '@/lib/bn';

const KIND_LABEL = {
  receipt: 'রসিদ',
  reminder: 'রিমাইন্ডার',
  disaster: 'দুর্যোগ বার্তা',
  voice: 'ভয়েস',
  balance_reply: 'ব্যালেন্স উত্তর',
  privacy_reply: 'গোপনীয়তা উত্তর',
  usage_help: 'ব্যবহার নির্দেশনা',
  inbound: 'ইনবাউন্ড SMS',
};
const KIND_TONE = {
  receipt: 'success',
  reminder: 'brand',
  disaster: 'warning',
  balance_reply: 'teal',
  privacy_reply: 'danger',
  usage_help: 'neutral',
  inbound: 'neutral',
};

export function MessagesScreen() {
  const { t } = useTranslation();
  const messages = useMessages();
  const centres = useCentres();
  const reference = useReference();
  const [centre, setCentre] = useState('');
  const [kind, setKind] = useState('');
  const [query, setQuery] = useState('');
  const [openId, setOpenId] = useState(null);

  const filtered = useMemo(() => {
    return [...messages]
      .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))
      .filter((m) => (!centre || m.centreId === centre))
      .filter((m) => (!kind || m.kind === kind))
      .filter((m) => {
        if (!query) return true;
        const b = m.borrowerId ? reference.borrowerById[m.borrowerId] : null;
        const q = query.toLowerCase();
        return (b && (b.nameBn.includes(query) || b.nameEn.toLowerCase().includes(q))) || m.textBn.includes(query);
      });
  }, [messages, centre, kind, query, reference]);

  const opened = filtered.find((m) => m.id === openId) || null;

  return (
    <div>
      <PageHeader title={t('manager.messagesTitle')} tag={<SampleTag />} />
      <Alert tone="info" className="mb-4">{t('common.simulatedSms')}</Alert>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Select value={centre} onChange={(e) => setCentre(e.target.value)} style={{ width: 'auto' }}>
          <option value="">সব কেন্দ্র</option>
          {centres.map((c) => <option key={c.id} value={c.id}>কেন্দ্র {c.numberBn}</option>)}
        </Select>
        <span className="w-56"><SearchInput value={query} onChange={setQuery} placeholder="সদস্য বা বার্তা খুঁজুন" /></span>
        {['', 'receipt', 'reminder', 'disaster', 'balance_reply', 'inbound'].map((k) => (
          <Chip key={k || 'all'} active={kind === k} onClick={() => setKind(k)}>{k ? KIND_LABEL[k] : 'সব'}</Chip>
        ))}
      </div>

      {opened ? (
        <Card className="mb-4 p-4">
          <div className="mb-2 flex items-center justify-between">
            <Badge tone={KIND_TONE[opened.kind] || 'neutral'}>{KIND_LABEL[opened.kind] || opened.kind}</Badge>
            <button type="button" className="btn-link sm" onClick={() => setOpenId(null)}>তালিকায় ফিরুন</button>
          </div>
          <p className="body-lg text-ink">{opened.textBn}</p>
          <p className="xs mt-2 text-muted">
            {opened.borrowerId ? reference.borrowerById[opened.borrowerId]?.nameBn : 'অজ্ঞাত প্রেরক'} · {formatDateTime(opened.createdAt)}
          </p>
          {opened.audio ? <div className="mt-3"><AudioPlayer src={opened.audio} label={t('borrower.audioLabel')} /></div> : null}
        </Card>
      ) : null}

      <Card className="overflow-hidden p-0">
        <table className="tbl">
          <thead>
            <tr><th>ধরন</th><th>সদস্য</th><th>সময়</th><th>বার্তা</th><th>চ্যানেল</th></tr>
          </thead>
          <tbody>
            {filtered.map((m) => {
              const b = m.borrowerId ? reference.borrowerById[m.borrowerId] : null;
              return (
                <tr key={m.id} className="cursor-pointer hover:bg-brand-softer" onClick={() => setOpenId(m.id)}>
                  <td><Badge tone={KIND_TONE[m.kind] || 'neutral'}>{KIND_LABEL[m.kind] || m.kind}</Badge></td>
                  <td className="font-medium text-ink">{b ? b.nameBn : '—'}</td>
                  <td className="whitespace-nowrap text-muted">{formatDateTime(m.createdAt)}</td>
                  <td className="max-w-md truncate text-body">{m.textBn}</td>
                  <td>
                    {m.channel === 'slip' ? <Badge tone="neutral">{t('borrower.noPhone')}</Badge>
                      : m.channel === 'voice' ? <Badge tone="brand">ভয়েস {m.audio ? '▶' : ''}</Badge>
                        : <Badge tone="outline">SMS</Badge>}
                  </td>
                </tr>
              );
            })}
            {!filtered.length ? (
              <tr><td colSpan={5} className="py-8 text-center text-muted">এখনও কোনো বার্তা নেই — সিঙ্ক করলে রসিদ আসবে।</td></tr>
            ) : null}
          </tbody>
        </table>
      </Card>
      <p className="xs mt-2 text-muted">মোট {toBnDigits(filtered.length)}টি বার্তা (সিমুলেটেড)।</p>
    </div>
  );
}
