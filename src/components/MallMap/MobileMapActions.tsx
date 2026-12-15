import { type Lang, tr } from '@utils/lang';
import { Route, QrCode } from 'lucide-react';
import styles from '@styles/MallMap.module.css';

type Language = Lang;

export interface MobileMapActionsProps {
  lang: Language;
  onOpenRouteBuilder: () => void;
  onShare?: () => void;
  canShare?: boolean;
  shareLoading?: boolean;
}

export function MobileMapActions({
  lang,
  onOpenRouteBuilder,
  onShare,
  canShare = false,
  shareLoading = false,
}: MobileMapActionsProps) {


  return (
    <div className={styles.mobileActions}>
      <div className={styles.mobileActionsQuickRow}>
        <button type="button" className={styles.mobileActionsRoute} onClick={onOpenRouteBuilder}>
          <Route size={20} strokeWidth={2.4} aria-hidden="true" />
          <span>{tr(lang, 'Маршрут', 'Route', 'Маршрут')}</span>
        </button>

        {canShare && onShare ? (
          <button
            type="button"
            className={styles.mobileActionsShare}
            onClick={onShare}
            disabled={shareLoading}
            aria-label={
              shareLoading
                ? tr(lang, 'Готовим ссылку…', 'Preparing link…', 'Сылтама әзерләнә…')
                : tr(lang, 'Поделиться маршрутом', 'Share this route', 'Маршрут белән уртаклашу')
            }
          >
            <QrCode size={20} strokeWidth={2.4} aria-hidden="true" />
          </button>
        ) : null}
      </div>
    </div>
  );
}
