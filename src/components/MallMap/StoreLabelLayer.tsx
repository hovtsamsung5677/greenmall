import { CATEGORY_ICONS } from '@utils/categoryIcons';
import { useMemo, useRef } from 'react';
import { Html } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import { Vector3 } from 'three';
import type { ApiStore } from '@api/types';
import { boxesOverlap, labelCenter, projectedClearance, type LabelBox } from './firstFloorStoreLabels';
import { STORE_LABELS_BY_FLOOR } from './storeLabelPlacements';
import { useInfrastructureIcons } from '@api/infrastructureIcons';
import styles from '@styles/StoreLabelLayer.module.css';

/** URL иконки магазина: загруженный файл или значок категории. */
function storeIconUrl(store: ApiStore): string | null {
  const fromCategory = store.category?.icon?.trim();
  if (fromCategory && /^(https?:|data:|\/)/.test(fromCategory)) return fromCategory;
  const fromLogo = store.logoAsset?.url?.trim();
  if (fromLogo) return fromLogo;
  return CATEGORY_ICONS[fromCategory || ''] ?? CATEGORY_ICONS[store.category?.slug ?? ''] ?? null;
}

function firstLetter(name: string): string {
  const trimmed = name.trim();
  return trimmed ? Array.from(trimmed)[0].toUpperCase() : '?';
}

// Мировой размер, который должен занимать значок. Пересчитывается в пиксели
// каждый кадр (как у иконок инфраструктуры), поэтому значок масштабируется с зумом.
const MARKER_WORLD_SIZE = 20;
const MIN_ICON_PX = 14;
const MAX_ICON_PX = 26;
const SELECTED_SCALE = 1.4;

export function StoreLabelLayer({ stores, floor, elevation, onStoreClick, selectedStoreId }: {
  stores: ApiStore[];
  floor: number;
  elevation: number;
  onStoreClick?: (store: ApiStore) => void;
  selectedStoreId?: string;
}) {
  const buttons = useRef(new Map<string, HTMLButtonElement>());
  const { data: infrastructureIcons = [] } = useInfrastructureIcons(floor);
  const entries = useMemo(() => {
    const placements = STORE_LABELS_BY_FLOOR[floor] ?? [];
    const bySlug = new Map<string, (typeof placements)[number]>();
    for (const p of placements) bySlug.set(p.slug, p);
    const result: { store: ApiStore; center: { x: number; y: number }; interior: readonly [number, number, number, number]; compact: boolean; fixed: boolean }[] = [];
    // 1) Магазины из хардкод-карты комнат (fallback-позиция).
    for (const placement of placements) {
      const store = stores.find(item => item.slug === placement.slug && item.floor?.number === floor && item.isActive && item.isVisible);
      if (!store) continue;
      const hasCoords = store.mapX != null && store.mapY != null;
      const center = hasCoords ? { x: store.mapX!, y: store.mapY! } : labelCenter(placement);
      result.push({ store, center, interior: placement.interior, compact: placement.compact, fixed: hasCoords });
    }
    // 2) Магазины с координатами из админки, которых нет в хардкоде.
    for (const store of stores) {
      if (store.floor?.number !== floor || !store.isActive || !store.isVisible) continue;
      if (store.mapX == null || store.mapY == null) continue;
      if (bySlug.has(store.slug)) continue;
      const x = store.mapX;
      const y = store.mapY;
      result.push({ store, center: { x, y }, interior: [x - 18, y - 18, x + 18, y + 18], compact: true, fixed: true });
    }
    return result.sort((a, b) => Number(b.store.id === selectedStoreId) - Number(a.store.id === selectedStoreId) ||
      Number(a.compact) - Number(b.compact));
  }, [stores, floor, selectedStoreId]);

  useFrame(({ camera, size }) => {
    const accepted: LabelBox[] = [];
    const project = (x: number, y: number) => {
      const p = new Vector3(x - 450, elevation, y - 300).project(camera);
      return { x: (p.x + 1) * size.width / 2, y: (1 - p.y) * size.height / 2, z: p.z };
    };
    const visibleIcons: LabelBox[] = infrastructureIcons.map(point => {
      const p = project(point.x, point.y);
      return { x: p.x, y: p.y, width: 28, height: 28 };
    });
    const projected = entries.map(entry => {
      const { center, interior, compact, fixed } = entry;
      const p = project(center.x, center.y);
      const [l, t, r, b] = interior;
      const radius = projectedClearance(p, [project(l, t), project(r, t), project(r, b), project(l, b)]);

      // Вычисляем размер иконки в пикселях через проекцию мирового размера
      // (как в InfrastructureLayer), чтобы иконки масштабировались при зуме.
      const p2 = project(center.x + MARKER_WORLD_SIZE, center.y);
      const rawPx = Math.abs(p2.x - p.x);
      let iconSize = Math.max(MIN_ICON_PX, Math.min(MAX_ICON_PX, Math.round(rawPx)));

      // Для компактных иконок немного уменьшаем
      if (!fixed && compact) {
        iconSize = Math.max(MIN_ICON_PX, Math.round(iconSize * 0.85));
      }

      const selected = entry.store.id === selectedStoreId;
      const footprint = iconSize * (selected ? SELECTED_SCALE : 1);
      const box = { x: p.x, y: p.y, width: footprint, height: footprint };
      const inBounds = p.z > -1 && p.z < 1 && p.x >= 0 && p.x <= size.width && p.y >= 0 && p.y <= size.height;
      const visible = fixed
        ? inBounds
        : iconSize >= 9 && inBounds && !visibleIcons.some(other => boxesOverlap(other, box));
      if (visible) visibleIcons.push(box);
      return { ...entry, p, iconSize, visible, box, selected, footprint };
    });
    for (const { store, p, iconSize, visible, selected, footprint } of projected) {
      const button = buttons.current.get(store.id);
      if (!button) continue;
      const textWidth = Math.min(160, Math.max(64, store.name.length * 9 + 12));
      // Reserve two lines: uppercase Cyrillic and wide glyphs must not collide
      // with the next marker even when browser font metrics differ.
      const textHeight = 32;
      const textBox = { x: p.x, y: p.y + footprint / 2 + 5 + textHeight / 2, width: textWidth, height: textHeight };
      const showText = visible && (selected || iconSize >= 14 &&
        !visibleIcons.some(box => boxesOverlap(box, textBox)) &&
        !accepted.some(box => boxesOverlap(box, textBox)));
      button.style.visibility = visible ? 'visible' : 'hidden';
      button.style.setProperty('--store-icon-size', `${iconSize}px`);
      button.style.setProperty('--store-label-width', `${textWidth}px`);
      button.dataset.label = showText ? 'true' : 'false';
      if (showText) accepted.push(textBox);
    }
  });

  return <>{entries.map(({ store, center }) => <Html
    key={store.id} center position={[center.x - 450, elevation, center.y - 300]}
    zIndexRange={[30, 0]} style={{ pointerEvents: 'none' }}
  >
    <button
      ref={element => { if (element) buttons.current.set(store.id, element); else buttons.current.delete(store.id); }}
      className={styles.marker} type="button" aria-label={store.name} title={store.name}
      data-store-marker="true"
      aria-pressed={store.id === selectedStoreId}
      onPointerDown={event => event.stopPropagation()}
      onClick={event => { event.stopPropagation(); onStoreClick?.(store); }}
    >
      {storeIconUrl(store)
        ? <img src={storeIconUrl(store)!} alt="" draggable={false}
            onError={({ currentTarget }) => {
              const fallback = CATEGORY_ICONS[store.category?.slug ?? ''];
              if (fallback && currentTarget.getAttribute('src') !== fallback) currentTarget.src = fallback;
            }}
          />
        : <span className={styles.neutral} aria-hidden="true">{firstLetter(store.name)}</span>}
      <span className={styles.name}>{store.name}</span>
    </button>
  </Html>)}</>;
}
