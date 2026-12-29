import { loadLang, placeName, tr } from '@utils/lang';
import { useEffect, useRef } from 'react';
import { useQuery } from '@tanstack/react-query';
import { getSharedRoute } from '@api/sharedRoutes';
import { trackMobileOpened, trackQrScanned } from '@api/tracking';
import { queryKeys } from '@api/queryKeys';
import { formatRouteDistance, isRouteMetricsEnabled } from '@utils/routeDistance';
import SharedRouteScene, { type SharedRouteSceneProps } from '@components/SharedRouteScene';
import logoGreenMall from '@assets/icons/logo2.webp';
import styles from '@styles/MallMap.module.css';
import type { ApiRouteToStoreResponse } from '@api/types';

export default function RouteShareView({ token }: { token: string }) {
  const lang = loadLang();
  const { data: route, isLoading, error } = useQuery<ApiRouteToStoreResponse>({
    queryKey: queryKeys.sharedRoute(token),
    queryFn: () => getSharedRoute<ApiRouteToStoreResponse>(token),
    enabled: !!token,
  });

  // Открытие мобильной страницы по QR фиксируем один раз на загрузку.
  const mobileOpenedRef = useRef(false);
  useEffect(() => {
    if (mobileOpenedRef.current) return;
    mobileOpenedRef.current = true;
    trackMobileOpened();
  }, []);

  // QR-код отсканирован: фиксируем переход в онлайн-карту одним событием
  // на открытие страницы. clientEventId делает повторную отправку идемпотентной.
  const qrTrackedRef = useRef<string | null>(null);
  useEffect(() => {
    if (!route || qrTrackedRef.current === token) return;
    qrTrackedRef.current = token;
    trackQrScanned(token, route?.targetStore?.id ?? null);
  }, [token, route]);

  const routeError = error instanceof Error ? error.message : error ? String(error) : null;

  if (isLoading && !routeError) {
    return (
      <div className={styles.page}>
        <div className={styles.modelPlaceholder} style={{ backgroundColor: '#9BA0AB' }}>
          <span className={styles.modelPlaceholderLabel}>{tr(lang, 'Загрузка маршрута…', 'Loading route…', 'Маршрут йөкләнә…')}</span>
        </div>
      </div>
    );
  }

  if (routeError) {
    return (
      <div className={styles.page}>
        <div className={styles.modelPlaceholder} style={{ backgroundColor: '#ffcccc' }}>
          <span className={styles.modelPlaceholderLabel}>{lang === 'tt' ? 'Маршрутны йөкләп булмады' : routeError}</span>
        </div>
      </div>
    );
  }

  const showRouteMetrics = isRouteMetricsEnabled();
  const routeStatusContent = route?.totalDistance != null ? (
    <div className={styles.routeStatus}>
      <span>
        {route?.targetStore?.name
          ? lang === "tt" ? `«${placeName(route.targetStore.name, lang)}» — маршрут` : `Маршрут до «${route.targetStore.name}»`
          : tr(lang, 'Маршрут', 'Route', 'Маршрут')}
        {showRouteMetrics ? (
          <>
            {': '}
            {formatRouteDistance(route?.totalDistance, lang)} · {route?.instructions.length}{' '}
            {tr(lang, "шагов", "steps", "адым")}
          </>
        ) : null}
      </span>
    </div>
  ) : null;

  const sharedProps: SharedRouteSceneProps = {
    route: route ?? null,
    phoneFrame: false,
    headerContent: (
      <header className={styles.header}>
        <div className={styles.sharedHeaderLogo}>
          <img src={logoGreenMall} alt="GreenMall" className={styles.logo} draggable={false} />
        </div>
      </header>
    ),
    routeStatusContent,
  };

  return <SharedRouteScene {...sharedProps} />;
}
