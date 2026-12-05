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
import { useMessages, useCentres, useReference, useLang } from '@/data/hooks';
import { formatDateTime, formatNumber, toAsciiDigits } from '@/lib/bn';

// Message kinds; labels live in the manager dictionary.
const KIND_KEY = {
  receipt: 'kindReceipt',
  reminder: 'kindReminder',
  disaster: 'kindDisaster',
  voice: 'kindVoice',
  replan: 'kindReplan',
  balance_reply: 'kindBalanceReply',
  privacy_reply: 'kindPrivacyReply',
  usage_help: 'kindUsageHelp',
  inbound: 'kindInbound',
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
  const lang = useLang();
  const bn = lang === 'bn';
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
  const openedBorrower = opened && opened.borrowerId ? reference.borrowerById[opened.borrowerId] : null;
  const openedName = openedBorrower ? (bn ? openedBorrower.nameBn : openedBorrower.nameEn) : t('manager.unknownSender');

  return (
    <div>
      <PageHeader title={t('manager.messagesTitle')} tag={<SampleTag />} />
      <Alert tone="info" className="mb-4">{t('common.simulatedSms')}</Alert>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Select value={centre} onChange={(e) => setCentre(e.target.value)} style={{ width: 'auto' }}>
          <option value="">{t('manager.allCentres')}</option>
          {centres.map((c) => <option key={c.id} value={c.id}>{t('common.centre')} {bn ? c.numberBn : toAsciiDigits(c.numberBn)}</option>)}
        </Select>
        <span className="w-56"><SearchInput value={query} onChange={setQuery} placeholder={t('manager.searchMessages')} /></span>
        {['', 'receipt', 'reminder', 'disaster', 'balance_reply', 'inbound'].map((k) => (
          <Chip key={k || 'all'} active={kind === k} onClick={() => setKind(k)}>{k ? t(`manager.${KIND_KEY[k]}`) : t('manager.all')}</Chip>
        ))}
      </div>

      {opened ? (
        <Card className="mb-4 p-4">
          <div className="mb-2 flex items-center justify-between">
            <Badge tone={KIND_TONE[opened.kind] || 'neutral'}>{KIND_KEY[opened.kind] ? t(`manager.${KIND_KEY[opened.kind]}`) : opened.kind}</Badge>
            <button type="button" className="btn-link sm" onClick={() => setOpenId(null)}>{t('manager.backToList')}</button>
          </div>
          <p className="body-lg text-ink">{opened.textBn}</p>
          <p className="xs mt-2 text-muted">
            {openedName} · {formatDateTime(opened.createdAt, lang)}
          </p>
          {opened.audio ? <div className="mt-3"><AudioPlayer src={opened.audio} label={t('borrower.audioLabel')} /></div> : null}
        </Card>
      ) : null}

      <Card className="overflow-hidden p-0">
        <table className="tbl">
          <thead>
            <tr><th>{t('manager.colKind')}</th><th>{t('common.borrower')}</th><th>{t('manager.colTime')}</th><th>{t('manager.colMessage')}</th><th>{t('manager.colChannel')}</th></tr>
          </thead>
          <tbody>
            {filtered.map((m) => {
              const b = m.borrowerId ? reference.borrowerById[m.borrowerId] : null;
              return (
                <tr key={m.id} className="cursor-pointer hover:bg-brand-softer" onClick={() => setOpenId(m.id)}>
                  <td><Badge tone={KIND_TONE[m.kind] || 'neutral'}>{KIND_KEY[m.kind] ? t(`manager.${KIND_KEY[m.kind]}`) : m.kind}</Badge></td>
                  <td className="font-medium text-ink">{b ? (bn ? b.nameBn : b.nameEn) : '—'}</td>
                  <td className="whitespace-nowrap text-muted">{formatDateTime(m.createdAt, lang)}</td>
                  <td className="max-w-md truncate text-body">{m.textBn}</td>
                  <td>
                    {m.channel === 'slip' ? <Badge tone="neutral">{t('borrower.noPhone')}</Badge>
                      : m.channel === 'voice' ? <Badge tone="brand">{t('manager.kindVoice')} {m.audio ? '▶' : ''}</Badge>
                        : <Badge tone="outline">SMS</Badge>}
                  </td>
                </tr>
              );
            })}
            {!filtered.length ? (
              <tr><td colSpan={5} className="py-8 text-center text-muted">{t('manager.messagesEmpty')}</td></tr>
            ) : null}
          </tbody>
        </table>
      </Card>
      <p className="xs mt-2 text-muted">{t('manager.messageCount', { count: formatNumber(filtered.length, lang) })}</p>
    </div>
  );
}
