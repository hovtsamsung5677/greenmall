import type { Lang } from '@utils/lang';
import { useState } from 'react';
import { isBannerVideo, type HeaderBanner } from '@api/headerBanners';
import { resolveAssetUrl } from '@api/fileAssets';
import fallback from '@assets/greenmall-banner-wide.webp';
import styles from '@styles/HeaderAdvertisement.module.css';

export default function HeaderAdvertisement({ banner, lang = 'ru' }: { lang?: Lang; banner: HeaderBanner | null }) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const url = banner?.asset?.url ? resolveAssetUrl(banner.asset.url) : null;
  const useCampaign = Boolean(url && url !== failedUrl);
  const [demoFailed, setDemoFailed] = useState(false);
  const videoUrl = useCampaign && banner?.asset
    ? isBannerVideo(banner.asset) ? url : null
    : demoFailed ? null : '/greenmall-banner.mp4';
  const image = videoUrl ? (
    <video key={videoUrl} src={videoUrl} muted autoPlay loop playsInline disablePictureInPicture
      aria-hidden="true" onError={() => useCampaign ? setFailedUrl(videoUrl) : setDemoFailed(true)} />
  ) : useCampaign ? <img src={url!} alt="" draggable={false}
    onError={() => setFailedUrl(url)} /> : lang === 'tt' ? (
    <svg viewBox="0 0 640 48" width="100%" height="100%" aria-hidden="true">
      <text x="305" y="34" textAnchor="end" fill="#fffbea" fontFamily="Georgia, serif" fontSize="30">GREENMALL</text>
      <text x="325" y="30" fill="#fffbea" fontSize="15">Сәүдә. Ял. Тәэсирләр.</text>
    </svg>
  ) : (
    // The generated canvas includes white presentation margins. The viewport
    // selects the complete green creative, without clipping text or objects.
    <svg viewBox="0 250 2172 234" preserveAspectRatio="xMidYMid meet" width="100%" height="100%" aria-hidden="true">
      <image href={fallback} width="2172" height="724" />
    </svg>
  );
  return useCampaign && banner?.linkUrl ? (
    <a className={styles.banner} href={banner.linkUrl} target="_blank" rel="noopener noreferrer" aria-label={banner.title}>{image}</a>
  ) : <div className={styles.banner} role="img" aria-label={useCampaign ? banner?.title : videoUrl ? 'GreenMall' : lang === 'tt' ? 'GreenMall — сәүдә, ял, тәэсирләр' : 'GreenMall — покупки, отдых, впечатления'}>{image}</div>;
}
