import React from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import {
  fetchAdAnalyticsBreakdown,
  fetchAdAnalyticsConversion,
  fetchAdAnalyticsSummary,
  fetchNavigationCardToRouteConversion,
  fetchNavigationDaily,
  fetchNavigationHourly,
  fetchNavigationPopularCategories,
  fetchNavigationRoutesByStore,
  fetchNavigationSearchQueries,
  fetchNavigationSummary,
  downloadExportBlob,
  type AdAnalyticsBreakdownItem,
  type AnalyticsExportFormat,
  type AnalyticsExportQuery,
  type NavigationAnalyticsDailyItem,
  type NavigationAnalyticsHourlyItem,
  type NavigationAnalyticsQuery,
} from '@api/analytics';
import styles from '@styles/AdminPage.module.css';
import AdminPagination, { ADMIN_PAGE_SIZE } from '@components/admin/AdminPagination';
import { useAnalyticsSocket } from '@hooks/useAnalyticsSocket';

type PeriodDays = 7 | 30 | 90;
type SourceFilter = '' | 'PANEL' | 'MOBILE';

const PERIOD_OPTIONS: { value: PeriodDays; label: string }[] = [
  { value: 7, label: '7 дней' },
  { value: 30, label: '30 дней' },
  { value: 90, label: '90 дней' },
];

const SOURCE_OPTIONS: { value: SourceFilter; label: string }[] = [
  { value: '', label: 'Все' },
  { value: 'PANEL', label: 'Панель' },
  { value: 'MOBILE', label: 'Мобильные' },
];

function isoDaysAgo(days: number): string {
  return new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();
}

function formatDelta(current: number, previous: number): string {
  if (previous === 0) {
    return current > 0 ? '+100%' : '—';
  }
  const pct = ((current - previous) / previous) * 100;
  const rounded = Math.round(pct);
  return (pct > 0 ? '+' : '') + `${rounded}%`;
}

function formatDeltaColor(current: number, previous: number): string {
  const diff = current - previous;
  if (diff > 0) return '#7c8f3e';
  if (diff < 0) return '#d04545';
  return '#6d7058';
}

function formatDayLabel(iso: string): string {
  return iso.slice(8, 10) + '.' + iso.slice(5, 7);
}

function formatHourLabel(hour: number): string {
  return String(hour).padStart(2, '0') + ':00';
}

function formatNumber(value: number): string {
  return value.toLocaleString('ru-RU');
}

function formatPercent(rate: number, base: number): string {
  if (base === 0 || !Number.isFinite(rate)) return '—';
  return `${(rate * 100).toFixed(1)}%`;
}
const DAILY_SERIES: {
  key: keyof Omit<NavigationAnalyticsDailyItem, 'date'>;
  label: string;
  color: string;
}[] = [
  { key: 'panelClicks', label: 'Клики по панели', color: '#C2C353' },
  { key: 'routesBuilt', label: 'Маршруты', color: '#7c8f3e' },
  { key: 'qrScans', label: 'QR-сканы', color: '#4b5563' },
];

const COMPARE_SERIES_COLOR = '#cbd5e1';

function DailyActivityChart({
  items,
  compareItems,
}: {
  items: NavigationAnalyticsDailyItem[];
  compareItems?: NavigationAnalyticsDailyItem[];
}) {
  const data = items.map((item, index) => {
    const compare = compareItems?.[index];
    const row: Record<string, number | string> = {
      label: formatDayLabel(item.date),
    };
    for (const series of DAILY_SERIES) {
      row[series.key] = item[series.key] as number;
      if (compare) {
        row[`compare_${series.key}`] = compare[series.key] as number;
      }
    }
    return row;
  });

  const hasCompare = Boolean(compareItems && compareItems.length > 0);

  return (
    <div className={styles.chartBox}>
      <ResponsiveContainer width="100%" height={260}>
        <BarChart data={data} margin={{ top: 8, right: 8, left: -12, bottom: 0 }} barCategoryGap="22%">
          <CartesianGrid strokeDasharray="3 3" stroke="#e7e4d9" vertical={false} />
          <XAxis
            dataKey="label"
            tick={{ fontSize: 10, fill: '#6d7058' }}
            interval="preserveStartEnd"
            minTickGap={16}
            tickLine={false}
            axisLine={{ stroke: '#e7e4d9' }}
          />
          <YAxis
            tick={{ fontSize: 10, fill: '#6d7058' }}
            allowDecimals={false}
            tickLine={false}
            axisLine={false}
            width={40}
          />
          <Tooltip
            contentStyle={{
              borderRadius: 10,
              border: '1px solid #e5e8e5',
              fontSize: 12,
              boxShadow: '0 8px 24px rgba(20,28,23,0.08)',
            }}
            labelStyle={{ fontWeight: 650, color: '#171a17' }}
          />
          <Legend wrapperStyle={{ fontSize: 11 }} iconType="circle" iconSize={8} />
          {hasCompare
            ? DAILY_SERIES.map((series) => (
                <Bar
                  key={`compare-${series.key}`}
                  dataKey={`compare_${series.key}`}
                  name={`${series.label} (пред.)`}
                  fill={COMPARE_SERIES_COLOR}
                  radius={[3, 3, 0, 0]}
                  isAnimationActive={false}
                />
              ))
            : null}
          {DAILY_SERIES.map((series) => (
            <Bar
              key={series.key}
              dataKey={series.key}
              name={series.label}
              fill={series.color}
              radius={[3, 3, 0, 0]}
              isAnimationActive={false}
            />
          ))}
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

function HourlyActivityChart({
  items,
  compareItems,
}: {
  items: NavigationAnalyticsHourlyItem[];
  compareItems?: NavigationAnalyticsHourlyItem[];
}) {
  const peakHour = items.reduce(
    (peak, item) => (item.events > peak.events ? item : peak),
    items[0] ?? { hour: 0, events: 0 },
  );

  const hasCompare = Boolean(compareItems && compareItems.length > 0);

  const data = items.map((item) => {
    const compare = compareItems?.find((c) => c.hour === item.hour);
    const row: Record<string, number | string> = {
      label: formatHourLabel(item.hour),
      events: item.events,
      fill: item.hour === peakHour.hour && item.events > 0 ? '#9FA044' : '#C2C353',
    };
    if (compare) {
      row.compare_events = compare.events;
    }
    return row;
  });

  return (
    <div className={styles.chartBox}>
      <ResponsiveContainer width="100%" height={260}>
        <BarChart data={data} margin={{ top: 8, right: 8, left: -12, bottom: 0 }} barCategoryGap="18%">
          <CartesianGrid strokeDasharray="3 3" stroke="#e7e4d9" vertical={false} />
          <XAxis
            dataKey="label"
            tick={{ fontSize: 10, fill: '#6d7058' }}
            interval={0}
            tickLine={false}
            axisLine={{ stroke: '#e7e4d9' }}
          />
          <YAxis
            tick={{ fontSize: 10, fill: '#6d7058' }}
            allowDecimals={false}
            tickLine={false}
            axisLine={false}
            width={40}
          />
          <Tooltip
            contentStyle={{
              borderRadius: 10,
              border: '1px solid #e5e8e5',
              fontSize: 12,
              boxShadow: '0 8px 24px rgba(20,28,23,0.08)',
            }}
            labelStyle={{ fontWeight: 650, color: '#171a17' }}
            formatter={(value: number) => [`${formatNumber(value)} событий`, 'События']}
          />
          {hasCompare ? (
            <Bar
              dataKey="compare_events"
              name="Предыдущий период"
              fill={COMPARE_SERIES_COLOR}
              radius={[3, 3, 0, 0]}
              isAnimationActive={false}
            />
          ) : null}
          <Bar
            dataKey="events"
            name="События"
            radius={[3, 3, 0, 0]}
            isAnimationActive={false}
          >
            {data.map((entry, index) => (
              <Cell key={`cell-${index}`} fill={entry.fill as string} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
export type StatisticsTabProps = {
  onRefreshKey?: number;
  canExport?: boolean;
};

export default function StatisticsTab({ onRefreshKey = 0, canExport = true }: StatisticsTabProps) {
  const [periodDays, setPeriodDays] = React.useState<PeriodDays>(30);
  const [compareEnabled, setCompareEnabled] = React.useState(false);
  const [onlyNoResults, setOnlyNoResults] = React.useState(false);
  const [source, setSource] = React.useState<SourceFilter>('');

  const [exporting, setExporting] = React.useState<string | null>(null);

  const query = React.useMemo<NavigationAnalyticsQuery>(
    () => ({
      from: isoDaysAgo(periodDays),
      ...(source === 'PANEL' || source === 'MOBILE' ? { source } : {}),
    }),
    [periodDays, source],
  );

  const compareQuery = React.useMemo<NavigationAnalyticsQuery>(
    () => ({
      from: isoDaysAgo(periodDays * 2),
      to: isoDaysAgo(periodDays),
      ...(source === 'PANEL' || source === 'MOBILE' ? { source } : {}),
    }),
    [periodDays, source],
  );

  async function exportReport(
    endpoint: string,
    suggestedFilename: string,
    format: AnalyticsExportFormat,
    key: string,
    extraQuery: Partial<AnalyticsExportQuery> = {},
  ): Promise<void> {
    setExporting(key);
    try {
      await downloadExportBlob(
        endpoint,
        { ...query, ...extraQuery, format },
        suggestedFilename,
      );
    } finally {
      setExporting(null);
    }
  }

  const summaryQuery = useQuery({
    queryKey: ['admin', 'navigation-analytics', 'summary', query],
    queryFn: () => fetchNavigationSummary(query),
  });

  const dailyQuery = useQuery({
    queryKey: ['admin', 'navigation-analytics', 'daily', query],
    queryFn: () => fetchNavigationDaily(query),
  });

  const hourlyQuery = useQuery({
    queryKey: ['admin', 'navigation-analytics', 'hourly', query],
    queryFn: () => fetchNavigationHourly(query),
  });

  const routesByStoreQuery = useQuery({
    queryKey: ['admin', 'navigation-analytics', 'routes-by-store', query],
    queryFn: () => fetchNavigationRoutesByStore(query),
    enabled: true,
  });

  const popularCategoriesQuery = useQuery({
    queryKey: ['admin', 'navigation-analytics', 'popular-categories', query],
    queryFn: () => fetchNavigationPopularCategories(query),
  });

  const searchQueriesQuery = useQuery({
    queryKey: ['admin', 'navigation-analytics', 'search-queries', query, onlyNoResults],
    queryFn: () =>
      fetchNavigationSearchQueries({
        ...query,
        ...(onlyNoResults ? { noResults: true } : {}),
      }),
  });

  const conversionQuery = useQuery({
    queryKey: ['admin', 'navigation-analytics', 'conversion', query],
    queryFn: () => fetchNavigationCardToRouteConversion(query),
  });

  const adSummaryQuery = useQuery({
    queryKey: ['admin', 'ad-analytics', 'summary', query],
    queryFn: () => fetchAdAnalyticsSummary(query),
  });

  const adConversionQuery = useQuery({
    queryKey: ['admin', 'ad-analytics', 'conversion', query],
    queryFn: () => fetchAdAnalyticsConversion(query),
  });

  const adBreakdownQuery = useQuery({
    queryKey: ['admin', 'ad-analytics', 'breakdown', 'campaign', query],
    queryFn: () => fetchAdAnalyticsBreakdown({ ...query, groupBy: 'campaign' }),
  });

  const compareSummaryQuery = useQuery({
    queryKey: ['admin', 'navigation-analytics', 'summary', 'compare', compareQuery],
    queryFn: () => fetchNavigationSummary(compareQuery),
    enabled: compareEnabled,
  });

  const compareDailyQuery = useQuery({
    queryKey: ['admin', 'navigation-analytics', 'daily', 'compare', compareQuery],
    queryFn: () => fetchNavigationDaily(compareQuery),
    enabled: compareEnabled,
  });

  const compareHourlyQuery = useQuery({
    queryKey: ['admin', 'navigation-analytics', 'hourly', 'compare', compareQuery],
    queryFn: () => fetchNavigationHourly(compareQuery),
    enabled: compareEnabled,
  });

  React.useEffect(() => {
    if (onRefreshKey > 0) {
      void summaryQuery.refetch();
      void dailyQuery.refetch();
      void hourlyQuery.refetch();
      void routesByStoreQuery.refetch();
      void popularCategoriesQuery.refetch();
      void searchQueriesQuery.refetch();
      void conversionQuery.refetch();
      void adSummaryQuery.refetch();
      void adConversionQuery.refetch();
      void adBreakdownQuery.refetch();
      if (compareEnabled) {
        void compareSummaryQuery.refetch();
        void compareDailyQuery.refetch();
        void compareHourlyQuery.refetch();
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [onRefreshKey]);

  // Real-time: refetch all stats whenever the backend broadcasts a
  // statsUpdate event (fired on every new analytics event write).
  useAnalyticsSocket(() => {
    void summaryQuery.refetch();
    void dailyQuery.refetch();
    void hourlyQuery.refetch();
    void routesByStoreQuery.refetch();
    void popularCategoriesQuery.refetch();
    void searchQueriesQuery.refetch();
    void conversionQuery.refetch();
    void adSummaryQuery.refetch();
    void adConversionQuery.refetch();
    void adBreakdownQuery.refetch();
    if (compareEnabled) {
      void compareSummaryQuery.refetch();
      void compareDailyQuery.refetch();
      void compareHourlyQuery.refetch();
    }
  });

  const loading =
    summaryQuery.isLoading ||
    dailyQuery.isLoading ||
    hourlyQuery.isLoading ||
    routesByStoreQuery.isLoading ||
    popularCategoriesQuery.isLoading ||
    searchQueriesQuery.isLoading ||
    conversionQuery.isLoading ||
    adSummaryQuery.isLoading ||
    adConversionQuery.isLoading ||
    adBreakdownQuery.isLoading ||
    (compareEnabled &&
      (compareSummaryQuery.isLoading ||
        compareDailyQuery.isLoading ||
        compareHourlyQuery.isLoading));

  const errorMessage =
    summaryQuery.error instanceof Error
      ? summaryQuery.error.message
      : dailyQuery.error instanceof Error
        ? dailyQuery.error.message
        : hourlyQuery.error instanceof Error
          ? hourlyQuery.error.message
          : routesByStoreQuery.error instanceof Error
            ? routesByStoreQuery.error.message
            : popularCategoriesQuery.error instanceof Error
              ? popularCategoriesQuery.error.message
              : searchQueriesQuery.error instanceof Error
                ? searchQueriesQuery.error.message
                : conversionQuery.error instanceof Error
                  ? conversionQuery.error.message
                  : adSummaryQuery.error instanceof Error
                    ? adSummaryQuery.error.message
                    : adConversionQuery.error instanceof Error
                      ? adConversionQuery.error.message
                      : adBreakdownQuery.error instanceof Error
                        ? adBreakdownQuery.error.message
                        : compareSummaryQuery.error instanceof Error
              ? compareSummaryQuery.error.message
              : compareDailyQuery.error instanceof Error
                ? compareDailyQuery.error.message
                : compareHourlyQuery.error instanceof Error
                  ? compareHourlyQuery.error.message
                  : null;

  const summary = summaryQuery.data;
  const dailyItems = dailyQuery.data?.items ?? [];
  const hourlyItems = hourlyQuery.data?.items ?? [];
  const routeItems = routesByStoreQuery.data?.items ?? [];
  const popularCategoryItems = popularCategoriesQuery.data?.items ?? [];
  const searchQueryItems = searchQueriesQuery.data?.items ?? [];
  const conversion = conversionQuery.data;
  const adSummary = adSummaryQuery.data;
  const adConversion = adConversionQuery.data;
  const adBreakdownItems = adBreakdownQuery.data?.items ?? [];
  const [routePage, setRoutePage] = React.useState(1);
  const [popularCategoryPage, setPopularCategoryPage] = React.useState(1);
  const [searchQueryPage, setSearchQueryPage] = React.useState(1);
  const [adPage, setAdPage] = React.useState(1);
  React.useEffect(() => {
    setRoutePage(1);
    setPopularCategoryPage(1);
    setSearchQueryPage(1);
    setAdPage(1);
  }, [periodDays, compareEnabled, source]);
  React.useEffect(() => {
    setSearchQueryPage(1);
  }, [onlyNoResults]);
  const routeTotalPages = Math.max(1, Math.ceil(routeItems.length / ADMIN_PAGE_SIZE));
  const routeCurrentPage = Math.min(routePage, routeTotalPages);
  const pagedRouteItems = routeItems.slice(
    (routeCurrentPage - 1) * ADMIN_PAGE_SIZE,
    routeCurrentPage * ADMIN_PAGE_SIZE,
  );
  const popularCategoryTotalPages = Math.max(
    1,
    Math.ceil(popularCategoryItems.length / ADMIN_PAGE_SIZE),
  );
  const popularCategoryCurrentPage = Math.min(
    popularCategoryPage,
    popularCategoryTotalPages,
  );
  const pagedPopularCategoryItems = popularCategoryItems.slice(
    (popularCategoryCurrentPage - 1) * ADMIN_PAGE_SIZE,
    popularCategoryCurrentPage * ADMIN_PAGE_SIZE,
  );
  const searchQueryTotalPages = Math.max(
    1,
    Math.ceil(searchQueryItems.length / ADMIN_PAGE_SIZE),
  );
  const searchQueryCurrentPage = Math.min(searchQueryPage, searchQueryTotalPages);
  const pagedSearchQueryItems = searchQueryItems.slice(
    (searchQueryCurrentPage - 1) * ADMIN_PAGE_SIZE,
    searchQueryCurrentPage * ADMIN_PAGE_SIZE,
  );
  const adTotalPages = Math.max(1, Math.ceil(adBreakdownItems.length / ADMIN_PAGE_SIZE));
  const adCurrentPage = Math.min(adPage, adTotalPages);
  const pagedAdBreakdownItems = adBreakdownItems.slice(
    (adCurrentPage - 1) * ADMIN_PAGE_SIZE,
    adCurrentPage * ADMIN_PAGE_SIZE,
  );
  const routesTotal = routeItems.reduce((total, item) => total + item.routesBuilt, 0);
  const peakHour = hourlyItems.reduce(
    (peak, item) => (item.events > peak.events ? item : peak),
    hourlyItems[0] ?? { hour: 0, events: 0 },
  );

  const compareSummary = compareEnabled ? compareSummaryQuery.data : undefined;
  const compareDailyItems = compareEnabled ? compareDailyQuery.data?.items ?? [] : [];
  const compareHourlyItems = compareEnabled ? compareHourlyQuery.data?.items ?? [] : [];

  const renderExportButtons = (
    endpoint: string,
    filenameBase: string,
    keyBase: string,
    extraQuery?: Partial<AnalyticsExportQuery>,
  ) =>
    canExport ? (
    <div className={styles.exportButtons}>
      {(['xlsx', 'csv'] as AnalyticsExportFormat[]).map((fmt) => {
        const key = `${keyBase}-${fmt}`;
        return (
          <button
            key={fmt}
            type="button"
            className={styles.smallBtn}
            disabled={exporting !== null}
            onClick={() =>
              exportReport(endpoint, `${filenameBase}_${periodDays}d`, fmt, key, extraQuery)
            }
          >
            {exporting === key ? 'Экспорт…' : fmt.toUpperCase()}
          </button>
        );
      })}
    </div>
    ) : null;

  return (
    <>
      <div className={styles.periodSelector}>
        <span className={styles.label}>Период</span>
        <div className={styles.periodButtons}>
          {PERIOD_OPTIONS.map((option) => (
            <button
              key={option.value}
              type="button"
              className={`${styles.periodBtn} ${
                periodDays === option.value ? styles.periodBtnActive : ''
              }`}
              onClick={() => setPeriodDays(option.value)}
            >
              {option.label}
            </button>
          ))}
        </div>
        <span className={styles.label}>Источник</span>
        <div className={styles.periodButtons}>
          {SOURCE_OPTIONS.map((option) => (
            <button
              key={option.value || 'all'}
              type="button"
              className={`${styles.periodBtn} ${
                source === option.value ? styles.periodBtnActive : ''
              }`}
              onClick={() => setSource(option.value)}
            >
              {option.label}
            </button>
          ))}
        </div>
        <label className={styles.checkboxField}>
          <input
            type="checkbox"
            checked={compareEnabled}
            onChange={(e) => setCompareEnabled(e.target.checked)}
          />
          Сравнивать с предыдущим периодом
        </label>
      </div>

      {errorMessage ? <p className={styles.error}>{errorMessage}</p> : null}

      {loading && !summary ? (
        <p className={styles.empty}>Загрузка статистики…</p>
      ) : (
        <div className={styles.statsGrid}>
          <div className={styles.statCard}>
            <span className={styles.statLabel}>Клики по панели за день</span>
            <span className={styles.statValue}>
              {formatNumber(summary?.panelClicksToday ?? 0)}
            </span>
            <span className={styles.statHint}>
              за период: {formatNumber(summary?.panelClicks ?? 0)}
              {compareSummary && compareEnabled ? (
                <span
                  style={{
                    color: formatDeltaColor(
                      summary?.panelClicks ?? 0,
                      compareSummary.panelClicks ?? 0,
                    ),
                  }}
                >
                  {' ' + formatDelta(summary?.panelClicks ?? 0, compareSummary.panelClicks ?? 0)}
                </span>
              ) : null}
            </span>
          </div>
          <div className={styles.statCard}>
            <span className={styles.statLabel}>Маршрутов построено</span>
            <span className={styles.statValue}>
              {formatNumber(summary?.routesBuilt ?? 0)}
            </span>
            <span className={styles.statHint}>
              до магазинов: {formatNumber(routesTotal)}
              {compareSummary && compareEnabled ? (
                <span
                  style={{
                    color: formatDeltaColor(
                      summary?.routesBuilt ?? 0,
                      compareSummary.routesBuilt ?? 0,
                    ),
                  }}
                >
                  {' ' + formatDelta(summary?.routesBuilt ?? 0, compareSummary.routesBuilt ?? 0)}
                </span>
              ) : null}
            </span>
          </div>
          <div className={styles.statCard}>
            <span className={styles.statLabel}>Сканирований QR</span>
            <span className={styles.statValue}>
              {formatNumber(summary?.qrScans ?? 0)}
            </span>
            <span className={styles.statHint}>
              переходов в онлайн-карту
              {compareSummary && compareEnabled ? (
                <span
                  style={{
                    color: formatDeltaColor(
                      summary?.qrScans ?? 0,
                      compareSummary.qrScans ?? 0,
                    ),
                  }}
                >
                  {' ' + formatDelta(summary?.qrScans ?? 0, compareSummary.qrScans ?? 0)}
                </span>
              ) : null}
            </span>
          </div>
          <div className={styles.statCard}>
            <span className={styles.statLabel}>Уникальных сессий</span>
            <span className={styles.statValue}>
              {formatNumber(summary?.uniqueSessions ?? 0)}
            </span>
            <span className={styles.statHint}>
              сессий начато: {formatNumber(summary?.sessionsStarted ?? 0)}
            </span>
          </div>
          <div className={styles.statCard}>
            <span className={styles.statLabel}>Пиковый час</span>
            <span className={styles.statValue}>
              {peakHour.events > 0 ? formatHourLabel(peakHour.hour) : '—'}
            </span>
            <span className={styles.statHint}>
              {peakHour.events > 0
                ? `${formatNumber(peakHour.events)} событий`
                : 'нет данных за период'}
            </span>
          </div>
        </div>
      )}

      <div className={styles.analyticsGrid}>
        <section className={styles.panel}>
          <div className={styles.panelHeader}>
            <div className={styles.panelHeaderText}>
              <h2 className={styles.panelTitle}>Конверсия «карточка → маршрут»</h2>
              <span className={styles.panelSubtitle}>
                {formatNumber(conversion?.cardViews ?? 0)} просмотров карточек ·{' '}
                {formatNumber(conversion?.routesFromCardSessions ?? 0)} маршрутов
              </span>
            </div>
            {conversionQuery.data
              ? renderExportButtons(
                  'admin/analytics/export/navigation/conversion/card-to-route',
                  'конверсия-карточка-в-маршрут',
                  'conversion',
                )
              : null}
          </div>
          <div className={styles.statsGrid}>
            <div className={styles.statCard}>
              <span className={styles.statLabel}>Просмотры карточек</span>
              <span className={styles.statValue}>
                {formatNumber(conversion?.cardViews ?? 0)}
              </span>
              <span className={styles.statHint}>первый шаг воронки</span>
            </div>
            <div className={styles.statCard}>
              <span className={styles.statLabel}>Маршруты из карточки</span>
              <span className={styles.statValue}>
                {formatNumber(conversion?.routesFromCardSessions ?? 0)}
              </span>
              <span className={styles.statHint}>в сессиях с просмотром карточки</span>
            </div>
            <div className={styles.statCard}>
              <span className={styles.statLabel}>Конверсия</span>
              <span className={styles.statValue}>
                {formatPercent(
                  conversion?.conversionRate ?? 0,
                  conversion?.cardViews ?? 0,
                )}
              </span>
              <span className={styles.statHint}>маршрут / просмотр карточки</span>
            </div>
          </div>
        </section>

        <section className={styles.panel}>
          <div className={styles.panelHeader}>
            <div className={styles.panelHeaderText}>
              <h2 className={styles.panelTitle}>Рекламная аналитика</h2>
              <span className={styles.panelSubtitle}>Показы, клики и CTR за период</span>
            </div>
          </div>
          <div className={styles.statsGrid}>
            <div className={styles.statCard}>
              <span className={styles.statLabel}>Показы</span>
              <span className={styles.statValue}>
                {formatNumber(adSummary?.impressions ?? 0)}
              </span>
              <span className={styles.statHint}>показов рекламы за период</span>
            </div>
            <div className={styles.statCard}>
              <span className={styles.statLabel}>Клики</span>
              <span className={styles.statValue}>
                {formatNumber(adSummary?.clicks ?? 0)}
              </span>
              <span className={styles.statHint}>кликов по рекламе за период</span>
            </div>
            <div className={styles.statCard}>
              <span className={styles.statLabel}>CTR</span>
              <span className={styles.statValue}>
                {formatPercent(
                  adSummary?.ctr ?? 0,
                  adSummary?.impressions ?? 0,
                )}
              </span>
              <span className={styles.statHint}>клики / показы</span>
            </div>
            <div className={styles.statCard}>
              <span className={styles.statLabel}>Конверсия показ → клик</span>
              <span className={styles.statValue}>
                {formatPercent(
                  adConversion?.conversionRate ?? 0,
                  adConversion?.impressions ?? 0,
                )}
              </span>
              <span className={styles.statHint}>
                {formatNumber(adConversion?.clicks ?? 0)} из{' '}
                {formatNumber(adConversion?.impressions ?? 0)}
              </span>
            </div>
          </div>
        </section>
      </div>

      <section className={`${styles.panel} ${styles.fullWidth}`}>
        <div className={styles.panelHeader}>
          <div className={styles.panelHeaderText}>
            <h2 className={styles.panelTitle}>Рекламные кампании</h2>
            {adBreakdownItems.length > 0 ? (
              <span className={styles.panelSubtitle}>
                Показано {pagedAdBreakdownItems.length} из {adBreakdownItems.length}
              </span>
            ) : null}
          </div>
          <div className={styles.panelHeaderRight}>
            {adBreakdownItems.length > 0
              ? renderExportButtons(
                  'admin/analytics/export/ads/breakdown',
                  'реклама-кампании',
                  'ads-campaigns',
                  { groupBy: 'campaign' },
                )
              : null}
          </div>
        </div>
        {adBreakdownItems.length === 0 ? (
          <p className={styles.empty}>Рекламных событий за выбранный период нет</p>
        ) : (
          <>
            <div className={styles.list}>
              {pagedAdBreakdownItems.map((item: AdAnalyticsBreakdownItem) => (
                <div key={item.entityId} className={styles.item}>
                  <div>
                    <div className={styles.itemTitle}>
                      {item.entity?.name ?? `Кампания ${item.entityId}`}
                    </div>
                    <div className={styles.itemMeta}>
                      показы: {formatNumber(item.impressions)} · клики:{' '}
                      {formatNumber(item.clicks)} · CTR:{' '}
                      {formatPercent(item.ctr, item.impressions)}
                    </div>
                  </div>
                  <div className={styles.routeCount}>
                    <span className={styles.routeCountValue}>
                      {formatPercent(item.ctr, item.impressions)}
                    </span>
                    <span className={styles.routeCountLabel}>CTR</span>
                  </div>
                </div>
              ))}
            </div>
            <AdminPagination
              page={adCurrentPage}
              totalPages={adTotalPages}
              onChange={setAdPage}
            />
          </>
        )}
      </section>

      <div className={styles.analyticsGrid}>
        <section className={styles.panel}>
          <div className={styles.panelHeader}>
            <h2 className={styles.panelTitle}>Активность по дням</h2>
            {dailyItems.length > 0
              ? renderExportButtons(
                  'admin/analytics/export/navigation/daily',
                  'активность-по-дням',
                  'daily',
                )
              : null}
          </div>
          {dailyItems.length > 0 ? (
            <DailyActivityChart items={dailyItems} compareItems={compareEnabled ? compareDailyItems : undefined} />
          ) : (
            <p className={styles.empty}>Нет данных за выбранный период</p>
          )}
        </section>

        <section className={styles.panel}>
          <div className={styles.panelHeader}>
            <h2 className={styles.panelTitle}>Активность по времени суток</h2>
            {hourlyItems.length > 0
              ? renderExportButtons(
                  'admin/analytics/export/navigation/hourly',
                  'активность-по-времени-суток',
                  'hourly',
                )
              : null}
          </div>

          {hourlyItems.length > 0 ? (
            <HourlyActivityChart items={hourlyItems} compareItems={compareEnabled ? compareHourlyItems : undefined} />
          ) : (
            <p className={styles.empty}>Нет данных за выбранный период</p>
          )}
        </section>
      </div>

      <div className={styles.analyticsGrid}>
        <section className={styles.panel}>
          <div className={styles.panelHeader}>
            <div className={styles.panelHeaderText}>
              <h2 className={styles.panelTitle}>Популярные категории</h2>
              {popularCategoryItems.length > 0 ? (
                <span className={styles.panelSubtitle}>
                  Показано {pagedPopularCategoryItems.length} из {popularCategoryItems.length}
                </span>
              ) : null}
            </div>
            {popularCategoryItems.length > 0
              ? renderExportButtons(
                  'admin/analytics/export/navigation/popular-categories',
                  'популярные-категории',
                  'popular-categories',
                )
              : null}
          </div>
          {popularCategoryItems.length === 0 ? (
            <p className={styles.empty}>Выборов категорий за выбранный период нет</p>
          ) : (
            <>
              <div className={styles.list}>
                {pagedPopularCategoryItems.map((item) => (
                  <div key={item.categoryId} className={styles.item}>
                    <div>
                      <div className={styles.itemTitle}>
                        {item.categoryName ?? `Категория ${item.categoryId}`}
                      </div>
                      <div className={styles.itemMeta}>
                        {item.categorySlug ?? 'категория удалена'}
                        {item.categoryIsActive === false ? ' · неактивна' : ''}
                      </div>
                    </div>
                    <div className={styles.routeCount}>
                      <span className={styles.routeCountValue}>
                        {formatNumber(item.selections)}
                      </span>
                      <span className={styles.routeCountLabel}>выборов</span>
                    </div>
                  </div>
                ))}
              </div>
              <AdminPagination
                page={popularCategoryCurrentPage}
                totalPages={popularCategoryTotalPages}
                onChange={setPopularCategoryPage}
              />
            </>
          )}
        </section>

        <section className={styles.panel}>
          <div className={styles.panelHeader}>
            <div className={styles.panelHeaderText}>
              <h2 className={styles.panelTitle}>Поисковые запросы</h2>
              {searchQueryItems.length > 0 ? (
                <span className={styles.panelSubtitle}>
                  Показано {pagedSearchQueryItems.length} из {searchQueryItems.length}
                </span>
              ) : null}
            </div>
            {searchQueryItems.length > 0
              ? renderExportButtons(
                  'admin/analytics/export/navigation/search-queries',
                  'поисковые-запросы',
                  'search-queries',
                  onlyNoResults ? { noResults: true } : undefined,
                )
              : null}
          </div>
          <label className={styles.checkboxField}>
            <input
              type="checkbox"
              checked={onlyNoResults}
              onChange={(e) => setOnlyNoResults(e.target.checked)}
            />
            Только запросы без результатов
          </label>
          {searchQueryItems.length === 0 ? (
            <p className={styles.empty}>Поисковых запросов за выбранный период нет</p>
          ) : (
            <>
              <div className={styles.list}>
                {pagedSearchQueryItems.map((item) => (
                  <div key={item.query} className={styles.item}>
                    <div>
                      <div className={styles.itemTitle}>{item.query}</div>
                      {item.noResults ? (
                        <div className={styles.itemMeta}>без результатов</div>
                      ) : null}
                    </div>
                    <div className={styles.routeCount}>
                      <span className={styles.routeCountValue}>
                        {formatNumber(item.count)}
                      </span>
                      <span className={styles.routeCountLabel}>запросов</span>
                    </div>
                  </div>
                ))}
              </div>
              <AdminPagination
                page={searchQueryCurrentPage}
                totalPages={searchQueryTotalPages}
                onChange={setSearchQueryPage}
              />
            </>
          )}
        </section>
      </div>

      <section className={`${styles.panel} ${styles.fullWidth}`}>
        <div className={styles.panelHeader}>
          <div className={styles.panelHeaderText}>
            <h2 className={styles.panelTitle}>Маршруты до магазинов</h2>
            <span className={styles.panelSubtitle}>
              Показано {pagedRouteItems.length} из {routeItems.length}
            </span>
          </div>
          <div className={styles.panelHeaderRight}>
            {routeItems.length > 0
              ? renderExportButtons(
                  'admin/analytics/export/navigation/routes-by-store',
                  'маршруты-до-магазинов',
                  'routes',
                )
              : null}
          </div>
        </div>
        {routeItems.length === 0 ? (
          <p className={styles.empty}>Маршруты за выбранный период не построены</p>
        ) : (
          <div className={styles.list}>
            {pagedRouteItems.map((item) => (
              <div key={item.storeId} className={styles.item}>
                <div>
                  <div className={styles.itemTitle}>
                    {item.store?.name ?? `Магазин ${item.storeId}`}
                  </div>
                  <div className={styles.itemMeta}>
                    {item.store
                      ? `${item.store.slug}${
                          item.store.floorNumber != null
                            ? ` · Этаж ${item.store.floorNumber}`
                            : ''
                        }`
                      : 'магазин удалён'}
                  </div>
                </div>
                <div className={styles.routeCount}>
                  <span className={styles.routeCountValue}>
                    {formatNumber(item.routesBuilt)}
                  </span>
                  <span className={styles.routeCountLabel}>маршрутов</span>
                </div>
              </div>
            ))}
          </div>
          )}
          <AdminPagination
            page={routeCurrentPage}
            totalPages={routeTotalPages}
            onChange={setRoutePage}
          />
        </section>
    </>
  );
}
