import { Route, QrCode } from 'lucide-react';
import styles from '@styles/MallMap.module.css';

type Language = 'ru' | 'en';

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
  const isEnglish = lang === 'en';

  return (
    <div className={styles.mobileActions}>
      <div className={styles.mobileActionsQuickRow}>
        <button type="button" className={styles.mobileActionsRoute} onClick={onOpenRouteBuilder}>
          <Route size={20} strokeWidth={2.4} aria-hidden="true" />
          <span>{isEnglish ? 'Route' : 'Маршрут'}</span>
        </button>

        {canShare && onShare ? (
          <button
            type="button"
            className={styles.mobileActionsShare}
            onClick={onShare}
            disabled={shareLoading}
            aria-label={
              shareLoading
                ? isEnglish
                  ? 'Preparing link…'
                  : 'Готовим ссылку…'
                : isEnglish
                  ? 'Share this route'
                  : 'Поделиться маршрутом'
            }
          >
            <QrCode size={20} strokeWidth={2.4} aria-hidden="true" />
          </button>
        ) : null}
      </div>
    </div>
  );
}
