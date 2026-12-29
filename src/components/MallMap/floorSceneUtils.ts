export interface PlanMetrics {
  width: number;
  height: number;
}

/** Перевод координат плана этажа в мировые координаты сцены. */
export function makePlanToScene(metrics: PlanMetrics | null) {
  return (p: { x: number; y: number; z?: number | null }): [number, number, number] => {
    const w = metrics?.width ?? 1;
    const h = metrics?.height ?? 1;
    return [p.x - w / 2, p.z ?? 0, p.y - h / 2];
  };
}
