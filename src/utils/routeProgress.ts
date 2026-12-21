interface RouteSegmentLike {
  floorNumber: number;
}

interface SegmentedRouteLike {
  segments?: RouteSegmentLike[] | null;
}

export function getRouteSegment<T extends RouteSegmentLike>(
  route: { segments?: T[] | null } | null,
  segmentIndex: number,
): T | null {
  return route?.segments?.[segmentIndex] ?? null;
}

export function getNextRouteFloor(
  route: SegmentedRouteLike | null,
  segmentIndex: number,
): number | null {
  return route?.segments?.[segmentIndex + 1]?.floorNumber ?? null;
}

interface RoutePointLike {
  nodeId: string;
}

interface FloorSegmentLike {
  points: RoutePointLike[];
}

interface EvacuationRouteLike {
  fromNode?: { id: string } | null;
  segments?: FloorSegmentLike[] | null;
}

/**
 * Узел, в котором посетитель находится сейчас: начало текущего этажного
 * сегмента, пока анимация идёт, или его конец, если сегмент уже дорисован.
 */
export function getCurrentRouteNodeId(
  route: EvacuationRouteLike | null,
  segmentIndex: number,
  segmentCompleted: boolean,
): string | null {
  const segment = route?.segments?.[segmentIndex];
  if (!segment?.points.length) return route?.fromNode?.id ?? null;
  return segmentCompleted
    ? segment.points[segment.points.length - 1].nodeId
    : segment.points[0].nodeId;
}
