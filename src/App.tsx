import { loadLang, tr } from '@utils/lang';
import { useState, useEffect, useRef, useCallback, Suspense, lazy } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import LoadingScreen from '@pages/LoadingScreen';
import { invalidatePublicQueries } from '@api/queryCache';
import { isAdminPath } from '@hooks/useAdminRoute';
import {
  getSessionId,
  isKioskMode,
  resolveTrackSource,
  trackSessionEnded,
  trackSessionReset,
} from '@api/tracking';

const MallMap = lazy(() => import('@pages/MallMap'));
const AdminPage = lazy(() => import('@pages/AdminPage'));
const RouteShareView = lazy(() => import('@pages/RouteShareView'));
const PanoramaRoute = lazy(() => import('@pages/PanoramaRoute'));

const IDLE_TIMEOUT = 180000;
const IDLE_WARNING_LEAD = 15000;

function getRouteTokenFromHash(): string | null {
  const hash = window.location.hash.replace(/^#/, '');
  const match = /^\/route\/([A-Za-z0-9]+)$/.exec(hash);
  return match ? match[1] : null;
}

function getPanoramaStoreIdFromLocation(): string | null {
  const params = new URLSearchParams(window.location.search);
  const direct = params.get('panorama');
  if (direct) return direct;
  const mode = params.get('mode');
  if (!mode) return null;
  if (mode.startsWith('panorama=')) return mode.slice('panorama='.length) || null;
  if (mode === 'panorama') return params.get('id');
  return null;
}

function RouteLoadingSplash() {
  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        background: '#f3f4d7',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        fontFamily: 'inherit',
      }}
    >
      <div
        style={{
          width: 48,
          height: 48,
          border: '4px solid rgba(122, 143, 20, 0.2)',
          borderTopColor: '#7A8F14',
          borderRadius: '50%',
          animation: 'spin 0.9s linear infinite',
        }}
      />
      <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
    </div>
  );
}

function App() {
  // Кнопка Admin доступна только в dev-сборке (VITE_MODE=dev).
  const isDev = import.meta.env.VITE_MODE === 'dev';
  const queryClient = useQueryClient();
  const [showMap, setShowMap] = useState(false);
  const [widgetRefreshKey, setWidgetRefreshKey] = useState(0);
  const [shareToken, setShareToken] = useState<string | null>(
    () => getRouteTokenFromHash(),
  );
  const [panoramaStoreId, setPanoramaStoreId] = useState<string | null>(
    () => getPanoramaStoreIdFromLocation(),
  );
  const [isAdmin, setIsAdmin] = useState(() => isAdminPath(window.location.pathname));
  const [justOpened, setJustOpened] = useState(false);
  const [showIdleWarning, setShowIdleWarning] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const warningRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearTimers = useCallback(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    if (warningRef.current) {
      clearTimeout(warningRef.current);
      warningRef.current = null;
    }
  }, []);

  function resetFloorUrl() {
    const url = new URL(window.location.href);
    url.searchParams.set('floor', '1');
    window.history.replaceState({}, '', url);
  }

  const resetTimer = useCallback(() => {
    clearTimers();
    setShowIdleWarning(false);
    if (!showMap || isAdmin || shareToken || panoramaStoreId || !isKioskMode()) return;
    warningRef.current = setTimeout(() => {
      setShowIdleWarning(true);
    }, IDLE_TIMEOUT - IDLE_WARNING_LEAD);
    timerRef.current = setTimeout(() => {
      setShowIdleWarning(false);
      if (
        !isAdminPath(window.location.pathname) &&
        !getRouteTokenFromHash() &&
        resolveTrackSource() === 'PANEL'
      ) {
        trackSessionReset();
        // Новая сессия посетителя после автоматического сброса на панели.
        try {
          sessionStorage.removeItem('greenmall_analytics_session');
        } catch {
          // sessionStorage может быть недоступен.
        }
        void getSessionId();
      }
      // Возвращаемся на экран ожидания киоска и сбрасываем этаж на 1-й.
      resetFloorUrl();
      setShowMap(false);
      setJustOpened(false);
    }, IDLE_TIMEOUT);
  }, [clearTimers, showMap, isAdmin, shareToken, panoramaStoreId]);

  useEffect(() => {
    resetTimer();

    const onHashChange = () => {
      setShareToken(getRouteTokenFromHash());
    };

    const onPopState = () => {
      const nextIsAdmin = isAdminPath(window.location.pathname);
      // Возврат из админки кнопкой браузера тоже должен сразу обновить карту.
      if (!nextIsAdmin) {
        void invalidatePublicQueries(queryClient);
        setWidgetRefreshKey((prev) => prev + 1);
      }
      setIsAdmin(nextIsAdmin);
      setPanoramaStoreId(getPanoramaStoreIdFromLocation());
    };

    const onPageHide = () => {
      if (isAdminPath(window.location.pathname)) return;
      trackSessionEnded(resolveTrackSource());
    };

    const events = ['mousedown', 'mousemove', 'keydown', 'touchstart', 'scroll'];
    events.forEach((event) => {
      document.addEventListener(event, resetTimer);
    });
    window.addEventListener('hashchange', onHashChange);
    window.addEventListener('popstate', onPopState);
    window.addEventListener('pagehide', onPageHide);

    return () => {
      clearTimers();
      events.forEach((event) => {
        document.removeEventListener(event, resetTimer);
      });
      window.removeEventListener('hashchange', onHashChange);
      window.removeEventListener('popstate', onPopState);
      window.removeEventListener('pagehide', onPageHide);
    };
  }, [resetTimer, clearTimers, queryClient]);

  // Prefetch: пока пользователь читает LoadingScreen, браузер в фоне
  // скачивает MallMap + three.js (311 kB gzip). К моменту тапа чанки
  // уже в кеше, и Suspense разрешается мгновенно — без видимой задержки.
  useEffect(() => {
    void import('./pages/MallMap');
  }, []);

  // На экране ожидания/после F5 всегда сбрасываем этаж на 1-й (киоск).
  useEffect(() => {
    if (!showMap && !isAdmin && !shareToken && !panoramaStoreId) {
      resetFloorUrl();
    }
  }, [showMap, isAdmin, shareToken, panoramaStoreId]);

  function openAdmin() {
    window.history.pushState({}, '', '/admin/shop');
    setIsAdmin(true);
  }

  function openMap() {
    if (document.pointerLockElement) {
      document.exitPointerLock();
    }
    // Киоск всегда открывается с 1-го этажа.
    resetFloorUrl();
    setShowMap(true);
    setJustOpened(true);
  }

  function closeAdmin() {
    window.history.replaceState({}, '', '/');
    // Правки из админки могли затронуть магазины, иконки, этажи и баннеры:
    // помечаем публичный кеш устаревшим и обновляем его сразу, не дожидаясь 5 с.
    void invalidatePublicQueries(queryClient);
    setIsAdmin(false);
    setWidgetRefreshKey((prev) => prev + 1);
  }

  function closePanorama() {
    const params = new URLSearchParams(window.location.search);
    const floor = params.get('floor');
    const next = floor ? `/?floor=${encodeURIComponent(floor)}` : '/';
    window.history.pushState({}, '', next);
    setPanoramaStoreId(null);
    setShowMap(true);
  }

  if (shareToken) {
    return (
      <Suspense fallback={<RouteLoadingSplash />}>
        <RouteShareView token={shareToken} />
      </Suspense>
    );
  }

  if (panoramaStoreId) {
    return (
      <Suspense fallback={<RouteLoadingSplash />}>
        <PanoramaRoute storeId={panoramaStoreId} onClose={closePanorama} />
      </Suspense>
    );
  }

  if (isAdmin) {
    return (
      <Suspense fallback={<RouteLoadingSplash />}>
        <AdminPage onClose={closeAdmin} />
      </Suspense>
    );
  }

  return showMap ? (
    <>
      <Suspense fallback={<RouteLoadingSplash />}>
        <MallMap
          onOpenAdmin={isDev ? openAdmin : undefined}
          widgetRefreshKey={widgetRefreshKey}
          justOpened={justOpened}
        />
      </Suspense>
      {showIdleWarning ? (
        <button
          type="button"
          onClick={resetTimer}
          style={{
            position: 'fixed',
            left: '50%',
            bottom: 24,
            transform: 'translateX(-50%)',
            zIndex: 9999,
            border: 'none',
            borderRadius: 999,
            padding: '14px 28px',
            background: '#2f3a18',
            color: '#fff',
            font: '700 16px Inter, system-ui, sans-serif',
            cursor: 'pointer',
            boxShadow: '0 12px 34px rgba(0,0,0,0.28)',
          }}
        >
          {tr(loadLang(), 'Вы ещё здесь? Коснитесь, чтобы продолжить', 'Still here? Tap to continue', 'Сез әле мондамы? Дәвам итү өчен экранга кагылыгыз')}
        </button>
      ) : null}
    </>
  ) : (
    <LoadingScreen onContinue={openMap} onOpenAdmin={isDev ? openAdmin : undefined} />
  );
}

export default App;
