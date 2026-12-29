import { publicApiPost } from './client';
import { API_BASE_URL } from './env';

/**
 * Публичная аналитика: панель и мобильная QR-страница отправляют события
 * в `POST /public/analytics/events`. Отправка fire-and-forget — посетитель
 * не должен ждать ответа, а ошибки аналитики не ломают интерфейс.
 */

export type TrackableEventType =
  | 'SESSION_STARTED'
  | 'SESSION_ENDED'
  | 'SESSION_RESET'
  | 'SEARCH_QUERY'
  | 'CATEGORY_SELECTED'
  | 'STORE_SELECTED'
  | 'STORE_CARD_VIEWED'
  | 'ROUTE_BUILT'
  | 'QR_SCANNED'
  | 'PROMOTION_VIEWED'
  | 'MOBILE_OPENED'
  | 'PANEL_USED'
  | 'DATA_LOAD_ERROR';

export type TrackableSource = 'PANEL' | 'MOBILE';

export interface TrackEventInput {
  type: TrackableEventType;
  source: TrackableSource;
  sessionId?: string;
  panelId?: string;
  storeId?: string | null;
  categoryId?: string;
  promotionId?: string;
  qrToken?: string;
  query?: string;
  payload?: Record<string, unknown>;
  deviceData?: Record<string, unknown> | null;
}

const SESSION_STORAGE_KEY = 'greenmall_analytics_session';

function createClientEventId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return crypto.randomUUID();
  }
  return `client-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
}

/** Идентификатор сессии посетителя: один на загрузку страницы. */
export function getSessionId(): string {
  try {
    const existing = sessionStorage.getItem(SESSION_STORAGE_KEY);
    if (existing) return existing;
    const created = createClientEventId();
    sessionStorage.setItem(SESSION_STORAGE_KEY, created);
    return created;
  } catch {
    return createClientEventId();
  }
}

/** Обезличенные технические данные устройства для события аналитики. */
export function getDeviceData(): Record<string, unknown> | undefined {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return undefined;
  }
  try {
    return {
      userAgent: navigator.userAgent,
      language: navigator.language,
      viewport: { width: window.innerWidth, height: window.innerHeight },
      touch: typeof navigator.maxTouchPoints === 'number' ? navigator.maxTouchPoints > 0 : false,
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    };
  } catch {
    return undefined;
  }
}

/**
 * Определяем мобильное устройство по userAgent.
 * Нужен как запасной признак для основной карты, открытой с телефона:
 * QR-страница и так всегда считается MOBILE.
 */
function isMobileUserAgent(): boolean {
  if (typeof navigator === 'undefined') return false;

  const uaData = (navigator as Navigator & { userAgentData?: { mobile?: boolean } }).userAgentData;
  if (typeof uaData?.mobile === 'boolean') {
    return uaData.mobile;
  }

  const ua = navigator.userAgent || '';
  if (/Android|iPhone|iPod|Mobile|Windows Phone|Opera Mini|IEMobile/i.test(ua)) {
    return true;
  }
  // iPadOS 13+ представляется как Macintosh, но имеет сенсорный экран.
  if (/Macintosh/i.test(ua) && (navigator.maxTouchPoints ?? 0) > 1) {
    return true;
  }
  return false;
}

/** Явный признак киоска в URL — приоритетнее userAgent (тач-киоски). */
export function isKioskMode(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const params = new URLSearchParams(window.location.search);
    return params.get('mode') === 'kiosk' || params.get('kiosk') === '1';
  } catch {
    return false;
  }
}

/**
 * Источник события:
 * 1) QR-страница маршрута (#/route/<token>) — всегда MOBILE;
 * 2) явный признак киоска в URL — PANEL;
 * 3) мобильный userAgent — MOBILE;
 * 4) иначе — PANEL.
 */
export function resolveTrackSource(): TrackableSource {
  if (typeof window !== 'undefined' && /^#\/route\//.test(window.location.hash)) {
    return 'MOBILE';
  }
  if (isKioskMode()) return 'PANEL';
  return isMobileUserAgent() ? 'MOBILE' : 'PANEL';
}

/** Привязываем panelId только к событиям панели. */
function panelIdFor(source: TrackableSource, panelId?: string | null): string | null {
  return source === 'PANEL' && panelId ? panelId : null;
}

function buildEventBody(event: TrackEventInput): Record<string, unknown> {
  const deviceData = event.deviceData === undefined ? getDeviceData() : event.deviceData;
  return {
    clientEventId: createClientEventId(),
    ...event,
    ...(deviceData ? { deviceData } : {}),
  };
}

/** Отправляет событие аналитики без ожидания результата. */
export function trackEvent(
  event: TrackEventInput,
  options: { keepalive?: boolean } = {},
): void {
  const body = buildEventBody(event);

  if (options.keepalive && typeof fetch === 'function') {
    // keepalive позволяет донести событие при закрытии/уходе со страницы.
    void fetch(`${API_BASE_URL}/public/analytics/events`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      keepalive: true,
    }).catch(() => {
      // Аналитика не должна ломать пользовательский сценарий.
    });
    return;
  }

  void publicApiPost<unknown>('/public/analytics/events', body).catch(() => {
    // Аналитика не должна ломать пользовательский сценарий.
  });
}

/** Начало сессии посетителя (панель или мобильная карта). */
export function trackPanelSessionStarted(panelId: string): void {
  const source = resolveTrackSource();
  const resolvedPanelId = panelIdFor(source, panelId);
  trackEvent({
    type: 'SESSION_STARTED',
    source,
    sessionId: getSessionId(),
    ...(resolvedPanelId ? { panelId: resolvedPanelId } : {}),
  });
}

/** Панель: использование стойки (построен маршрут). Только для PANEL. */
export function trackPanelUsed(panelId: string): void {
  if (resolveTrackSource() !== 'PANEL') return;
  trackEvent({
    type: 'PANEL_USED',
    source: 'PANEL',
    sessionId: getSessionId(),
    panelId,
  });
}

/** Завершение сессии при уходе со страницы. */
export function trackSessionEnded(source: TrackableSource = resolveTrackSource()): void {
  trackEvent(
    {
      type: 'SESSION_ENDED',
      source,
      sessionId: getSessionId(),
    },
    { keepalive: true },
  );
}

/** Автоматический сброс сессии по бездействию на панели. Только для PANEL. */
export function trackSessionReset(panelId?: string | null): void {
  if (resolveTrackSource() !== 'PANEL') return;
  trackEvent({
    type: 'SESSION_RESET',
    source: 'PANEL',
    sessionId: getSessionId(),
    ...(panelId ? { panelId } : {}),
  });
}

export function trackCategorySelected(
  categoryId: string,
  categoryName?: string,
  panelId?: string | null,
): void {
  const source = resolveTrackSource();
  const resolvedPanelId = panelIdFor(source, panelId);
  trackEvent({
    type: 'CATEGORY_SELECTED',
    source,
    sessionId: getSessionId(),
    ...(resolvedPanelId ? { panelId: resolvedPanelId } : {}),
    categoryId,
    payload: { categoryName },
  });
}

export function trackStoreSelected(
  storeId: string,
  storeName?: string,
  panelId?: string | null,
): void {
  const source = resolveTrackSource();
  const resolvedPanelId = panelIdFor(source, panelId);
  trackEvent({
    type: 'STORE_SELECTED',
    source,
    sessionId: getSessionId(),
    ...(resolvedPanelId ? { panelId: resolvedPanelId } : {}),
    storeId,
    payload: { storeName },
  });
}

export function trackStoreCardViewed(
  storeId: string,
  panelId?: string | null,
): void {
  const source = resolveTrackSource();
  const resolvedPanelId = panelIdFor(source, panelId);
  trackEvent({
    type: 'STORE_CARD_VIEWED',
    source,
    sessionId: getSessionId(),
    ...(resolvedPanelId ? { panelId: resolvedPanelId } : {}),
    storeId,
  });
}

export function trackSearchQuery(
  query: string,
  resultCount?: number,
  panelId?: string | null,
): void {
  const source = resolveTrackSource();
  const resolvedPanelId = panelIdFor(source, panelId);
  trackEvent({
    type: 'SEARCH_QUERY',
    source,
    sessionId: getSessionId(),
    ...(resolvedPanelId ? { panelId: resolvedPanelId } : {}),
    query,
    ...(resultCount !== undefined ? { payload: { resultCount } } : {}),
  });
}

export function trackPromotionViewed(
  promotionId: string,
  storeId?: string | null,
  panelId?: string | null,
): void {
  const source = resolveTrackSource();
  const resolvedPanelId = panelIdFor(source, panelId);
  trackEvent({
    type: 'PROMOTION_VIEWED',
    source,
    sessionId: getSessionId(),
    ...(resolvedPanelId ? { panelId: resolvedPanelId } : {}),
    ...(storeId ? { storeId } : {}),
    promotionId,
  });
}

export function trackDataLoadError(
  scope: string,
  message?: string,
  panelId?: string | null,
): void {
  const source = resolveTrackSource();
  const resolvedPanelId = panelIdFor(source, panelId);
  trackEvent({
    type: 'DATA_LOAD_ERROR',
    source,
    sessionId: getSessionId(),
    ...(resolvedPanelId ? { panelId: resolvedPanelId } : {}),
    payload: { scope, ...(message ? { message } : {}) },
  });
}

export function trackMobileOpenedSource(): void {
  trackEvent({
    type: 'MOBILE_OPENED',
    source: 'MOBILE',
    sessionId: getSessionId(),
  });
}

/** Маршрут до магазина построен (панель или мобильная карта). */
export function trackRouteBuilt(
  panelId: string | null,
  storeId: string | null,
  payload?: Record<string, unknown>,
): void {
  const source = resolveTrackSource();
  const resolvedPanelId = panelIdFor(source, panelId);
  trackEvent({
    type: 'ROUTE_BUILT',
    source,
    sessionId: getSessionId(),
    ...(resolvedPanelId ? { panelId: resolvedPanelId } : {}),
    ...(storeId ? { storeId } : {}),
    ...(payload ? { payload } : {}),
  });
}

/** Мобильное веб-приложение: QR-код отсканирован, страница маршрута открыта. */
export function trackQrScanned(qrToken: string, storeId: string | null): void {
  trackEvent({
    type: 'QR_SCANNED',
    source: 'MOBILE',
    sessionId: getSessionId(),
    qrToken,
    storeId,
  });
}

/** Мобильное веб-приложение: открытие без QR (по ссылке). */
export function trackMobileOpened(): void {
  trackEvent({
    type: 'MOBILE_OPENED',
    source: 'MOBILE',
    sessionId: getSessionId(),
  });
}
