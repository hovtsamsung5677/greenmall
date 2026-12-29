import { publicApiGet, publicApiPost } from './client';
import type { PublicAd } from './types';
import { getDeviceData, getSessionId } from './tracking';

export interface TrackAdEventInput {
  campaignId: string;
  slotCode: string;
  eventType: 'AD_IMPRESSION' | 'AD_CLICK';
  creativeId: string;
  impressionReservationId?: string;
  source?: 'PANEL' | 'MOBILE';
  sessionId?: string;
  panelId?: string;
  deviceData?: Record<string, unknown> | null;
}

function createClientEventId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return crypto.randomUUID();
  }
  return `client-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
}

/** Получить объявление для слота (публичный эндпоинт). */
export function fetchPublicAd(slotCode: string): Promise<PublicAd> {
  return publicApiGet<PublicAd>(`/public/ads/slots/${encodeURIComponent(slotCode)}`);
}

/** Отправить трекинг события показа/клика по рекламе. */
export function trackAdEvent(input: TrackAdEventInput): void {
  const source = input.source ?? 'MOBILE';
  const deviceData = input.deviceData === undefined ? getDeviceData() : input.deviceData;

  void publicApiPost<unknown>('/public/ads/events', {
    clientEventId: createClientEventId(),
    type: input.eventType,
    slotCode: input.slotCode,
    campaignId: input.campaignId,
    creativeId: input.creativeId,
    ...(input.impressionReservationId ? { impressionReservationId: input.impressionReservationId } : {}),
    source,
    sessionId: input.sessionId ?? getSessionId(),
    ...(source === 'PANEL' && input.panelId ? { panelId: input.panelId } : {}),
    ...(deviceData ? { deviceData } : {}),
  }).catch(() => {
    // Аналитика рекламы не должна ломать интерфейс.
  });
}
