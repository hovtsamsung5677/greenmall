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

/** Панель: начало сессии на стойке. */
export function trackPanelSessionStarted(panelId: string): void {
  trackEvent({
    type: 'SESSION_STARTED',
    source: 'PANEL',
    sessionId: getSessionId(),
    panelId,
  });
}

/** Панель: использование стойки (построен маршрут). */
export function trackPanelUsed(panelId: string): void {
  trackEvent({
    type: 'PANEL_USED',
    source: 'PANEL',
    sessionId: getSessionId(),
    panelId,
  });
}

/** Завершение сессии при уходе со страницы. */
export function trackSessionEnded(source: TrackableSource = 'PANEL'): void {
  trackEvent(
    {
      type: 'SESSION_ENDED',
      source,
      sessionId: getSessionId(),
    },
    { keepalive: true },
  );
}

/** Автоматический сброс сессии по бездействию на панели. */
export function trackSessionReset(panelId?: string | null): void {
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
  trackEvent({
    type: 'CATEGORY_SELECTED',
    source: 'PANEL',
    sessionId: getSessionId(),
    ...(panelId ? { panelId } : {}),
    categoryId,
    payload: { categoryName },
  });
}

export function trackStoreSelected(
  storeId: string,
  storeName?: string,
  panelId?: string | null,
): void {
  trackEvent({
    type: 'STORE_SELECTED',
    source: 'PANEL',
    sessionId: getSessionId(),
    ...(panelId ? { panelId } : {}),
    storeId,
    payload: { storeName },
  });
}

export function trackStoreCardViewed(
  storeId: string,
  panelId?: string | null,
): void {
  trackEvent({
    type: 'STORE_CARD_VIEWED',
    source: 'PANEL',
    sessionId: getSessionId(),
    ...(panelId ? { panelId } : {}),
    storeId,
  });
}

export function trackSearchQuery(
  query: string,
  resultCount?: number,
  panelId?: string | null,
): void {
  trackEvent({
    type: 'SEARCH_QUERY',
    source: 'PANEL',
    sessionId: getSessionId(),
    ...(panelId ? { panelId } : {}),
    query,
    ...(resultCount !== undefined ? { payload: { resultCount } } : {}),
  });
}

export function trackPromotionViewed(
  promotionId: string,
  storeId?: string | null,
  panelId?: string | null,
): void {
  trackEvent({
    type: 'PROMOTION_VIEWED',
    source: 'PANEL',
    sessionId: getSessionId(),
    ...(panelId ? { panelId } : {}),
    ...(storeId ? { storeId } : {}),
    promotionId,
  });
}

export function trackDataLoadError(
  scope: string,
  message?: string,
  panelId?: string | null,
): void {
  trackEvent({
    type: 'DATA_LOAD_ERROR',
    source: 'PANEL',
    sessionId: getSessionId(),
    ...(panelId ? { panelId } : {}),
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

/** Панель/киоск: маршрут до магазина построен. */
export function trackRouteBuilt(
  panelId: string | null,
  storeId: string | null,
  payload?: Record<string, unknown>,
): void {
  trackEvent({
    type: 'ROUTE_BUILT',
    source: 'PANEL',
    sessionId: getSessionId(),
    ...(panelId ? { panelId } : {}),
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
