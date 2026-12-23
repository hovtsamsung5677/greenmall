import { useState } from 'react';
import { isBannerVideo, type HeaderBanner } from '@api/headerBanners';
import { resolveAssetUrl } from '@api/fileAssets';
import styles from '@styles/HeaderAdvertisement.module.css';

export default function HeaderAdvertisement({ banner }: { banner: HeaderBanner | null }) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const url = banner?.asset?.url ? resolveAssetUrl(banner.asset.url) : null;

  // Без активного баннера (или если его медиа не загрузилось) шапка остаётся
  // без рекламного блока — демо-заглушки не показываем.
  if (!banner || !banner.asset || !url || url === failedUrl) {
    return null;
  }

  const media = isBannerVideo(banner.asset) ? (
    <video
      key={url}
      src={url}
      muted
      autoPlay
      loop
      playsInline
      disablePictureInPicture
      aria-hidden="true"
      onError={() => setFailedUrl(url)}
    />
  ) : (
    <img key={url} src={url} alt="" draggable={false} onError={() => setFailedUrl(url)} />
  );

  return banner.linkUrl ? (
    <a
      data-header-ad="" className={styles.banner}
      href={banner.linkUrl}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={banner.title}
    >
      {media}
    </a>
  ) : (
    <div data-header-ad="" className={styles.banner} role="img" aria-label={banner.title}>
      {media}
    </div>
  );
}
