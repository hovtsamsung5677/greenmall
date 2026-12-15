/** Общий диаметр для всего этажа при текущем масштабе камеры. */
export function mapIconSize(project: (x: number, y: number) => { x: number }): number {
  const worldSize = 22;
  const pixels = Math.abs(project(450 + worldSize, 300).x - project(450, 300).x);
  return Math.max(16, Math.min(29, Math.round(pixels)));
}
