import {
  INFRASTRUCTURE_ICON_LABELS,
  type InfrastructureIcon,
} from '@api/infrastructureIcons';

export interface LabelLayoutItem {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  /** Чем больше значение, тем важнее подпись при нехватке места. */
  priority?: number;
}

export interface LabelOffset {
  dx: number;
  dy: number;
}

/** Короткая подпись для дальнего плана: номер лифта сохраняем, длинные пояснения убираем. */
export function shortInfrastructureName({ type, name }: Pick<InfrastructureIcon, 'type' | 'name'>): string {
  const trimmed = name.trim();
  const withoutNotes = trimmed
    .replace(/\s*\([^)]*\)\s*/g, ' ')
    .replace(/\s*\[[^\]]*\]\s*/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (withoutNotes && withoutNotes.length <= 14) return withoutNotes;
  return INFRASTRUCTURE_ICON_LABELS[type] ?? trimmed;
}

interface Rect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

const LABEL_GAP = 4;
const COLLISION_PADDING = 2;

function overlaps(a: Rect, b: Rect, padding: number) {
  return !(
    a.right + padding <= b.left ||
    b.right + padding <= a.left ||
    a.bottom + padding <= b.top ||
    b.bottom + padding <= a.top
  );
}

function overlapArea(a: Rect, b: Rect) {
  const width = Math.min(a.right, b.right) - Math.max(a.left, b.left);
  const height = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
  return width > 0 && height > 0 ? width * height : 0;
}

/**
 * Подбирает смещение подписи относительно её обычной позиции под иконкой,
 * чтобы плашки не перекрывали соседние иконки и уже размещённые подписи.
 * Приоритетные подписи занимают лучшие места первыми.
 */
export function placeInfrastructureLabels(
  items: LabelLayoutItem[],
  iconSize: number,
): Map<string, LabelOffset> {
  const result = new Map<string, LabelOffset>();
  const ordered = items
    .map((item, index) => ({ item, index }))
    .sort((a, b) =>
      (b.item.priority ?? 0) - (a.item.priority ?? 0) || a.index - b.index)
    .map(({ item }) => item);
  const iconRects: Rect[] = ordered.map((item) => ({
    left: item.x - iconSize / 2,
    top: item.y - iconSize / 2,
    right: item.x + iconSize / 2,
    bottom: item.y + iconSize / 2,
  }));
  const placedLabelRects: Rect[] = [];

  for (const item of ordered) {
    const halfW = item.width / 2;
    const halfH = item.height / 2;
    const defaultY = iconSize / 2 + LABEL_GAP + halfH;
    const sideX = iconSize / 2 + LABEL_GAP + halfW;

    // Только ближайшие позиции вплотную к иконке: лучше небольшое пересечение,
    // чем подпись, уехавшая далеко от своего объекта.
    const candidates: Array<[number, number]> = [
      [0, defaultY],
      [0, -defaultY],
      [sideX, 0],
      [-sideX, 0],
    ];

    let bestCandidate = candidates[0];
    let bestOverlap = Number.POSITIVE_INFINITY;
    let bestRect: Rect | null = null;

    for (const [cx, cy] of candidates) {
      const rect: Rect = {
        left: item.x + cx - halfW,
        top: item.y + cy - halfH,
        right: item.x + cx + halfW,
        bottom: item.y + cy + halfH,
      };
      let overlap = 0;
      for (const iconRect of iconRects) {
        if (overlaps(rect, iconRect, COLLISION_PADDING)) overlap += 1;
      }
      for (const placedRect of placedLabelRects) {
        if (overlaps(rect, placedRect, COLLISION_PADDING)) {
          overlap += 1 + overlapArea(rect, placedRect) / 1000;
        }
      }
      if (overlap === 0) {
        bestCandidate = [cx, cy];
        bestRect = rect;
        break;
      }
      if (overlap < bestOverlap) {
        bestOverlap = overlap;
        bestCandidate = [cx, cy];
        bestRect = rect;
      }
    }

    const [cx, cy] = bestCandidate;
    result.set(item.id, { dx: cx, dy: cy - defaultY });
    if (bestRect) placedLabelRects.push(bestRect);
  }

  return result;
}
