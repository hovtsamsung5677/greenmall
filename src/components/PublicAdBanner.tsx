import { useEffect, useRef, useState } from 'react';
import { resolveAssetUrl } from '@api/fileAssets';
import { fetchPublicAd, trackAdEvent } from '@api/publicAds';
import { useQuery } from '@tanstack/react-query';
import { publicApiGet } from '@api/client';
import { fetchPublicPromotion } from '@api/promotions';
import { loadLang, tr } from '@utils/lang';
import type { ApiStore, PublicAd } from '@api/types';
import styles from '@styles/MallMap.module.css';

interface PublicAdBannerProps {
  slotCode: string;
  onAdClick?: (ad: PublicAd['ad']) => void;
}

export default function PublicAdBanner({
  slotCode,
  onAdClick,
}: PublicAdBannerProps) {
  const [delivery, setDelivery] = useState<{ slotCode: string; response: PublicAd } | null>(null);
  const ad = delivery?.slotCode === slotCode ? delivery.response : null;
  const pendingRequest = useRef<{ slotCode: string; result: Promise<PublicAd> } | null>(null);
  const trackedAd = useRef<PublicAd | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function loadAd() {
      setLoading(true);
      setError(null);
      try {
        if (pendingRequest.current?.slotCode !== slotCode) {
          pendingRequest.current = { slotCode, result: fetchPublicAd(slotCode) };
        }
        const data = await pendingRequest.current.result;
        if (cancelled) return;
        const reservation = data.ad?.impressionReservation;
        if (!reservation || Date.parse(reservation.expiresAt) > Date.now()) {
          setDelivery({ slotCode, response: data });
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Не удалось загрузить рекламу');
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    loadAd();
    return () => {
      cancelled = true;
    };
  }, [slotCode]);

  useEffect(() => {
    if (!ad?.ad || trackedAd.current === ad) return;
    trackedAd.current = ad;

    trackAdEvent({
      campaignId: ad.ad.campaignId,
      slotCode,
      eventType: 'AD_IMPRESSION',
      impressionReservationId: ad.ad.impressionReservation?.id,
      source: 'MOBILE',
      creativeId: ad.ad.creative.id,
    });
  }, [ad, slotCode]);

  const dialog = useRef<HTMLDialogElement>(null);
  const [detailOpen, setDetailOpen] = useState(false);
  const target = ad?.ad?.target;
  const detail = useQuery({
    queryKey: ['ad-target', target?.store?.id, target?.promotion?.slug],
    enabled: detailOpen && Boolean(target?.store || target?.promotion),
    queryFn: async () => {
      if (target?.store) {
        const store = await publicApiGet<ApiStore>(`/public/stores/${encodeURIComponent(target.store.id)}`);
        return { title: store.name, text: store.description, extra: store.roomNumber };
      }
      const promotion = await fetchPublicPromotion(target!.promotion!.slug);
      return { title: promotion.title, text: promotion.description, extra: promotion.terms };
    },
  });
  if (!ad || loading || error) return null;
  if (!ad.ad) return null;

  const selectedAd = ad.ad;
  const creative = selectedAd.creative;
  const imageUrl = creative.asset.url
    ? resolveAssetUrl(creative.asset.url)
    : null;

  const actionable = Boolean(target?.url || target?.store || target?.promotion);
  const handleClick = () => {
    if (!actionable) return;
    trackAdEvent({
      campaignId: selectedAd.campaignId,
      slotCode,
      eventType: 'AD_CLICK',
      source: 'MOBILE',
      creativeId: creative.id,
    });
    if (selectedAd.target.url) {
      window.open(selectedAd.target.url, '_blank', 'noopener,noreferrer');
    }
    if (target?.store || target?.promotion) {
      setDetailOpen(true);
      dialog.current?.showModal();
    }
    if (onAdClick) {
      onAdClick(selectedAd);
    }
  };

  return (
    <>
    <div
      className={styles.mobileAdBanner}
      onClick={handleClick}
      role={actionable ? "button" : undefined}
      tabIndex={actionable ? 0 : undefined}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          handleClick();
        }
      }}
    >
      {imageUrl ? (
        <img
          src={imageUrl}
          alt={creative.title || 'Объявление'}
          className={styles.mobileAdBannerImage}
        />
      ) : (
        <div className={styles.mobileAdBannerPlaceholder}>
          {creative.title || 'Объявление'}
          {creative.ctaText ? ` — ${creative.ctaText}` : ''}
        </div>
      )}
    </div>
    <dialog ref={dialog} onClose={() => setDetailOpen(false)} aria-labelledby="ad-detail-title">
      <h2 id="ad-detail-title">{detail.data?.title ?? target?.store?.name ?? target?.promotion?.title}</h2>
      {detail.isError && <p>{tr(loadLang(), 'Не удалось загрузить данные', 'Could not load details', 'Мәгълүматны йөкләп булмады')}</p>}
      <p>{detail.data?.text}</p>
      <p>{detail.data?.extra}</p>
      <button onClick={() => dialog.current?.close()}>{tr(loadLang(), 'Закрыть', 'Close', 'Ябу')}</button>
    </dialog>
    </>
  );
}
