import type { Lang } from './lang';

/**
 * Пересчёт «условных единиц» маршрута (totalDistance) в понятные посетителю
 * метры и время пешей ходьбы.
 *
 * ВАЖНО: backend отдаёт расстояние в условных единицах, реального масштаба
 * (единица → метр) в данных нет. Поэтому используется настраиваемая константа
 * METERS_PER_UNIT — при появлении реального масштаба её достаточно изменить в
 * одном месте.
 */
const METERS_PER_UNIT = 0.5;
const WALK_SPEED_MPS = 1.2; // средняя скорость пешехода, м/с

export interface RouteDistance {
  meters: number;
  minutes: number;
}

export function toRouteDistance(units: number | null | undefined): RouteDistance {
  const safeUnits = typeof units === 'number' && Number.isFinite(units) ? units : 0;
  const meters = Math.max(1, Math.round(safeUnits * METERS_PER_UNIT));
  const minutes = Math.max(1, Math.round(meters / WALK_SPEED_MPS / 60));
  return { meters, minutes };
}

/** Оценку метров/минут и число шагов показываем только в dev-сборке. */
export function isRouteMetricsEnabled(): boolean {
  return import.meta.env.VITE_MODE === 'dev';
}

/** Готовая строка «≈ 120 м · ~2 мин» / «≈ 120 m · ~2 min». */
export function formatRouteDistance(units: number | null | undefined, lang: Lang): string {
  const { meters, minutes } = toRouteDistance(units);
  if (lang === 'en') return `≈ ${meters} m · ~${minutes} min`;
  return `≈ ${meters} м · ~${minutes} мин`;
}