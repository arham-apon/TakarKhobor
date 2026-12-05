import { Wifi, WifiOff, AlertTriangle } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useEffectiveNetwork } from '@/data/hooks';

export function NetworkChip({ onClick }) {
  const { t } = useTranslation();
  const net = useEffectiveNetwork();
  const map = {
    online: { label: t('common.online'), Icon: Wifi, cls: 'badge-success' },
    offline: { label: t('common.offline'), Icon: WifiOff, cls: 'badge-neutral' },
    flaky: { label: t('common.flaky'), Icon: AlertTriangle, cls: 'badge-warning' },
  };
  const { label, Icon, cls } = map[net.effective] || map.online;
  return (
    <button type="button" className={`badge ${cls}`} onClick={onClick} title={label}>
      <Icon size={12} /> {label}
    </button>
  );
}
