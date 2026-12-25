import axios from 'axios';
import { API_BASE_URL } from './env';
import { apiGet, getAccessToken } from './client';

export type AnalyticsExportFormat = 'csv' | 'xlsx';

export interface NavigationAnalyticsQuery {
  from?: string;
  to?: string;
  panelId?: string;
  source?: 'PANEL' | 'MOBILE';
}

export interface NavigationAnalyticsSummary {
  from: string | null;
  to: string | null;
  panelClicks: number;
  panelClicksToday: number;
  routesBuilt: number;
  qrScans: number;
  sessionsStarted: number;
  mobileOpened: number;
  uniqueSessions: number;
}

export interface NavigationAnalyticsDailyItem {
  date: string;
  panelClicks: number;
  routesBuilt: number;
  qrScans: number;
  sessions: number;
}

export interface NavigationAnalyticsDailySeries {
  from: string;
  to: string;
  items: NavigationAnalyticsDailyItem[];
}

export interface NavigationAnalyticsHourlyItem {
  hour: number;
  events: number;
}

export interface NavigationAnalyticsHourlySeries {
  from: string;
  to: string;
  items: NavigationAnalyticsHourlyItem[];
}

export interface NavigationAnalyticsStore {
  id: string;
  name: string;
  slug: string;
  floorNumber: number | null;
}

export interface NavigationAnalyticsRoutesByStoreItem {
  storeId: string;
  store: NavigationAnalyticsStore | null;
  routesBuilt: number;
}

export interface NavigationAnalyticsRoutesByStoreResponse {
  from: string | null;
  to: string | null;
  items: NavigationAnalyticsRoutesByStoreItem[];
}

function toSearchParams(query: NavigationAnalyticsQuery): string {
  const params = new URLSearchParams();
  if (query.from) params.set('from', query.from);
  if (query.to) params.set('to', query.to);
  if (query.panelId) params.set('panelId', query.panelId);
  if (query.source) params.set('source', query.source);
  return params.toString();
}

export function fetchNavigationSummary(
  query: NavigationAnalyticsQuery = {},
): Promise<NavigationAnalyticsSummary> {
  const search = toSearchParams(query);
  return apiGet<NavigationAnalyticsSummary>(
    `/admin/analytics/navigation/summary${search ? `?${search}` : ''}`,
  );
}

export function fetchNavigationDaily(
  query: NavigationAnalyticsQuery = {},
): Promise<NavigationAnalyticsDailySeries> {
  const search = toSearchParams(query);
  return apiGet<NavigationAnalyticsDailySeries>(
    `/admin/analytics/navigation/daily${search ? `?${search}` : ''}`,
  );
}

export function fetchNavigationHourly(
  query: NavigationAnalyticsQuery = {},
): Promise<NavigationAnalyticsHourlySeries> {
  const search = toSearchParams(query);
  return apiGet<NavigationAnalyticsHourlySeries>(
    `/admin/analytics/navigation/hourly${search ? `?${search}` : ''}`,
  );
}

export function fetchNavigationRoutesByStore(
  query: NavigationAnalyticsQuery = {},
): Promise<NavigationAnalyticsRoutesByStoreResponse> {
  const search = toSearchParams(query);
  return apiGet<NavigationAnalyticsRoutesByStoreResponse>(
    `/admin/analytics/navigation/routes-by-store${search ? `?${search}` : ''}`,
  );
}

export interface AnalyticsExportQuery extends NavigationAnalyticsQuery {
  format?: AnalyticsExportFormat;
  noResults?: boolean;
  limit?: number;
  groupBy?: AdAnalyticsGroupBy;
}

export async function downloadExportBlob(
  endpoint: string,
  query: AnalyticsExportQuery,
  suggestedFilename: string,
): Promise<void> {
  const params = new URLSearchParams();
  if (query.format) params.set('format', query.format);
  if (query.from) params.set('from', query.from);
  if (query.to) params.set('to', query.to);
  if (query.panelId) params.set('panelId', query.panelId);
  if (query.source) params.set('source', query.source);
  if (query.noResults !== undefined) params.set('noResults', String(query.noResults));
  if (query.limit !== undefined) params.set('limit', String(query.limit));
  if (query.groupBy) params.set('groupBy', query.groupBy);

  const token = getAccessToken();
  const requestUrl = `${API_BASE_URL}/${endpoint.replace(/^\/+/, '')}${params.toString() ? `?${params.toString()}` : ''}`;
  const response = await axios.get<Blob>(requestUrl, {
    responseType: 'blob',
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });

  const disposition = response.headers['content-disposition'];
  let filename = suggestedFilename;
  if (disposition) {
    const encodedMatch = disposition.match(/filename\*=UTF-8''([^;]+)/i);
    if (encodedMatch && encodedMatch[1]) {
      filename = decodeURIComponent(encodedMatch[1]);
    } else {
      const match = disposition.match(/filename="([^"]+)"/);
      if (match && match[1]) {
        filename = match[1];
      }
    }
  }

  const url = URL.createObjectURL(response.data);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export interface NavigationAnalyticsReportsQuery extends NavigationAnalyticsQuery {
  noResults?: boolean;
  limit?: number;
}

export interface NavigationAnalyticsPopularCategory {
  categoryId: string;
  categoryName: string | null;
  categorySlug: string | null;
  categoryIsActive: boolean | null;
  selections: number;
}

export interface NavigationAnalyticsPopularCategoriesResponse {
  from: string | null;
  to: string | null;
  items: NavigationAnalyticsPopularCategory[];
}

export interface NavigationAnalyticsSearchQueryItem {
  query: string;
  count: number;
  noResults: boolean;
}

export interface NavigationAnalyticsSearchQueriesResponse {
  from: string | null;
  to: string | null;
  noResultsFilter: boolean | null;
  items: NavigationAnalyticsSearchQueryItem[];
}

function toReportsSearchParams(query: NavigationAnalyticsReportsQuery): string {
  const params = new URLSearchParams(toSearchParams(query));
  if (query.noResults !== undefined) params.set('noResults', String(query.noResults));
  if (query.limit !== undefined) params.set('limit', String(query.limit));
  return params.toString();
}

export function fetchNavigationPopularCategories(
  query: NavigationAnalyticsQuery = {},
): Promise<NavigationAnalyticsPopularCategoriesResponse> {
  const search = toSearchParams(query);
  return apiGet<NavigationAnalyticsPopularCategoriesResponse>(
    `/admin/analytics/navigation/popular-categories${search ? `?${search}` : ''}`,
  );
}

export function fetchNavigationSearchQueries(
  query: NavigationAnalyticsReportsQuery = {},
): Promise<NavigationAnalyticsSearchQueriesResponse> {
  const search = toReportsSearchParams(query);
  return apiGet<NavigationAnalyticsSearchQueriesResponse>(
    `/admin/analytics/navigation/search-queries${search ? `?${search}` : ''}`,
  );
}

export interface NavigationAnalyticsCardToRouteConversion {
  from: string | null;
  to: string | null;
  cardViews: number;
  routesFromCardSessions: number;
  conversionRate: number;
}

export function fetchNavigationCardToRouteConversion(
  query: NavigationAnalyticsQuery = {},
): Promise<NavigationAnalyticsCardToRouteConversion> {
  const search = toSearchParams(query);
  return apiGet<NavigationAnalyticsCardToRouteConversion>(
    `/admin/analytics/navigation/conversion/card-to-route${search ? `?${search}` : ''}`,
  );
}

export type AdAnalyticsGroupBy = 'campaign' | 'creative' | 'slot' | 'panel';

export interface AdAnalyticsQuery extends NavigationAnalyticsQuery {
  campaignId?: string;
  creativeId?: string;
  adSlotId?: string;
}

export interface AdAnalyticsMetrics {
  impressions: number;
  clicks: number;
  ctr: number;
}

export interface AdAnalyticsSummary extends AdAnalyticsMetrics {}

export interface AdAnalyticsConversion {
  from: string | null;
  to: string | null;
  impressions: number;
  clicks: number;
  conversionRate: number;
}

export interface AdAnalyticsEntity {
  id: string;
  name: string | null;
  code: string | null;
  placement: string | null;
  campaignId: string | null;
}

export interface AdAnalyticsBreakdownItem extends AdAnalyticsMetrics {
  entityId: string;
  entity: AdAnalyticsEntity | null;
}

export interface AdAnalyticsBreakdownResponse {
  groupBy: AdAnalyticsGroupBy;
  items: AdAnalyticsBreakdownItem[];
}

function toAdSearchParams(query: AdAnalyticsQuery): string {
  const params = new URLSearchParams(toSearchParams(query));
  if (query.campaignId) params.set('campaignId', query.campaignId);
  if (query.creativeId) params.set('creativeId', query.creativeId);
  if (query.adSlotId) params.set('adSlotId', query.adSlotId);
  return params.toString();
}

export function fetchAdAnalyticsSummary(
  query: AdAnalyticsQuery = {},
): Promise<AdAnalyticsSummary> {
  const search = toAdSearchParams(query);
  return apiGet<AdAnalyticsSummary>(
    `/admin/analytics/ads/summary${search ? `?${search}` : ''}`,
  );
}

export function fetchAdAnalyticsConversion(
  query: AdAnalyticsQuery = {},
): Promise<AdAnalyticsConversion> {
  const search = toAdSearchParams(query);
  return apiGet<AdAnalyticsConversion>(
    `/admin/analytics/ads/conversion${search ? `?${search}` : ''}`,
  );
}

export function fetchAdAnalyticsBreakdown(
  query: AdAnalyticsQuery & { groupBy: AdAnalyticsGroupBy },
): Promise<AdAnalyticsBreakdownResponse> {
  const params = new URLSearchParams(toAdSearchParams(query));
  params.set('groupBy', query.groupBy);
  return apiGet<AdAnalyticsBreakdownResponse>(
    `/admin/analytics/ads/breakdown?${params.toString()}`,
  );
}
