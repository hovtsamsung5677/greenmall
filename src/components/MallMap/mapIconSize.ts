/** Ниже этого размера иконки на карте превращаются в точки. */
export const DOT_MODE_MAX_PIXELS = 14;

/** Размер иконки в пикселях без ограничения — для определения дальнего плана. */
export function mapIconWorldPixels(project: (x: number, y: number) => { x: number }): number {
  const worldSize = 22;
  return Math.abs(project(450 + worldSize, 300).x - project(450, 300).x);
}

/** Общий диаметр для всего этажа при текущем масштабе камеры. */
export function mapIconSize(project: (x: number, y: number) => { x: number }): number {
  return Math.max(12, Math.min(24, Math.round(mapIconWorldPixels(project))));
}
