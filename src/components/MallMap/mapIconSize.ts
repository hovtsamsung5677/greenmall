export const CAMERA_HEIGHT_DEFAULT = 900;
export const CAMERA_HEIGHT_GROUND = 120000;

/** При зуме не выше этого значения иконки на карте превращаются в точки. */
export const DOT_MODE_MAX_ZOOM = 1.4;

/** Размер иконки в пикселях без ограничения — для определения дальнего плана. */
export function mapIconWorldPixels(project: (x: number, y: number) => { x: number }): number {
  const worldSize = 22;
  return Math.abs(project(450 + worldSize, 300).x - project(450, 300).x);
}

/** Текущий зум по пиксельному размеру иконки (fov камеры = 50°). */
export function mapZoomFromWorldPixels(rawPixels: number, viewportHeight: number, floor: number): number {
  const baseHeight = floor === 0 ? CAMERA_HEIGHT_GROUND : CAMERA_HEIGHT_DEFAULT;
  const tanHalfFov = Math.tan((50 * Math.PI / 180) / 2);
  if (viewportHeight <= 0) return Number.POSITIVE_INFINITY;
  return (rawPixels * 4 * baseHeight * tanHalfFov) / (22 * viewportHeight);
}

/** Включать ли режим точек: у границы минимального зума допускаем погрешность расчёта. */
export function isDotMode(rawPixels: number, viewportHeight: number, floor: number): boolean {
  return mapZoomFromWorldPixels(rawPixels, viewportHeight, floor) <= DOT_MODE_MAX_ZOOM + 0.03;
}

/** Общий диаметр для всего этажа при текущем масштабе камеры. */
export function mapIconSize(project: (x: number, y: number) => { x: number }): number {
  return Math.max(14, Math.min(26, Math.round(mapIconWorldPixels(project)) + 2));
}
