import { type Lang, tr } from '@utils/lang';
import { useRef } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { isUnreachableFromPhone } from '@utils/shareUrl';
import { useFocusTrap } from '@hooks/useFocusTrap';
import styles from '@styles/MallMap.module.css';

export interface ShareQrModalProps {
  lang: Lang;
  shareToken: string | null;
  shareLoading: boolean;
  shareError: string | null;
  shareUrl: string;
  onClose: () => void;
}

export function ShareQrModal({
  lang,
  shareToken,
  shareLoading,
  shareError,
  shareUrl,
  onClose,
}: ShareQrModalProps) {
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);
  const modalRef = useRef<HTMLDivElement | null>(null);
  const isOpen = Boolean(shareToken) || shareLoading || Boolean(shareError);
  useFocusTrap(isOpen, modalRef, onClose);

  if (!shareToken && !shareLoading && !shareError) return null;

  return (
    <div className={styles.qrOverlay} onClick={onClose} role="presentation">
      <div
        ref={modalRef}
        className={styles.qrModal}
        role="dialog"
        aria-modal="true"
        aria-labelledby="share-route-title"
        onClick={(event) => event.stopPropagation()}
      >
        <h3 id="share-route-title" className={styles.qrModalTitle}>
          {tr(lang, 'Отсканируйте, чтобы открыть на телефоне', 'Scan to open on phone', 'Телефонда ачу өчен кодны сканлагыз')}
        </h3>
        {shareLoading ? (
          <p className={styles.qrModalHint}>
            {tr(lang, 'Генерация кода…', 'Generating code…', 'Код төзелә…')}
          </p>
        ) : shareError ? (
          <p className={styles.qrModalError} role="alert">
            {shareError}
          </p>
        ) : shareToken ? (
          <>
            {isUnreachableFromPhone(shareUrl) ? (
              <p className={styles.qrModalError} role="alert">
                {tr(lang, 'QR-код доступен только на этом компьютере. Откройте карту по LAN-адресу и постройте маршрут заново.', 'This link is only available on this computer. Open the map using its LAN address and build the route again.', 'QR-код бу компьютерда гына эшли. Картаны җирле челтәр адресы аша ачып, маршрутны яңадан төзегез.')}
              </p>
            ) : (
              <div className={styles.qrCodeBox}>
                <QRCodeSVG value={shareUrl} size={220} level="M" />
              </div>
            )}
            <p className={styles.qrModalHint}>
              {tr(lang, 'Или введите адрес вручную: ', 'Or enter the address manually: ', 'Яки адресны кулдан кертегез: ')}
              <code>{shareUrl}</code>
            </p>
            <p className={styles.qrModalHint}>
              {tr(lang, 'Откройте камеру и отсканируйте — маршрут откроется в браузере.', 'Open the camera and scan — the route will open in your browser.', 'Камераны ачып кодны сканлагыз. Маршрут браузерда ачылачак.')}
            </p>
          </>
        ) : null}
        <button ref={closeButtonRef} type="button" className={styles.qrModalClose} onClick={onClose}>
          {tr(lang, 'Закрыть', 'Close', 'Ябу')}
        </button>
      </div>
    </div>
  );
}
