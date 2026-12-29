import { createProjectionCheck, FloorStageGroup, isFloorLayerVisible } from './mapPerformance';
import { isDotMode, mapIconSize, mapIconWorldPixels } from './mapIconSize';
import { markIconAssetFailed, storeIconUrl } from '@utils/storeIcons';
import { useMemo, useContext, useLayoutEffect, useRef, useState } from 'react';
import { Html } from '@react-three/drei';
import { useFrame, useThree } from '@react-three/fiber';
import { Vector3 } from 'three';
import type { ApiStore } from '@api/types';
import { boxesOverlap, labelCenter, type LabelBox } from './firstFloorStoreLabels';
import { STORE_LABELS_BY_FLOOR } from './storeLabelPlacements';
import { useInfrastructureIcons } from '@api/infrastructureIcons';
import styles from '@styles/StoreLabelLayer.module.css';

function firstLetter(name: string): string {
  const trimmed = name.trim();
  return trimmed ? Array.from(trimmed)[0].toUpperCase() : '?';
}

const SELECTED_SCALE = 1.4;

export function StoreLabelLayer({ stores, floor, elevation, onStoreClick, selectedStoreId, interactive = true, hidden = false }: {
  stores: ApiStore[];
  floor: number;
  elevation: number;
  onStoreClick?: (store: ApiStore) => void;
  selectedStoreId?: string;
  interactive?: boolean;
  hidden?: boolean;
}) {
  const stage = useContext(FloorStageGroup);
  const invalidate = useThree(state => state.invalidate);
  const worldPosition = useRef(new Vector3());
  const wasVisible = useRef(false);
  const buttons = useRef(new Map<string, HTMLButtonElement>());
  const [, setIconRevision] = useState(0);
  const { data: infrastructureIcons = [] } = useInfrastructureIcons(floor);
  const entries = useMemo(() => {
    const placements = STORE_LABELS_BY_FLOOR[floor] ?? [];
    const bySlug = new Map<string, (typeof placements)[number]>();
    for (const p of placements) bySlug.set(p.slug, p);
    const result: { store: ApiStore; center: { x: number; y: number }; compact: boolean; fixed: boolean }[] = [];
    // 1) Магазины из хардкод-карты комнат (fallback-позиция).
    for (const placement of placements) {
      const store = stores.find(item => item.slug === placement.slug && item.floor?.number === floor && item.isActive && item.isVisible);
      if (!store) continue;
      const hasCoords = store.mapX != null && store.mapY != null;
      const center = hasCoords ? { x: store.mapX!, y: store.mapY! } : labelCenter(placement);
      result.push({ store, center, compact: placement.compact, fixed: hasCoords });
    }
    // 2) Магазины с координатами из админки, которых нет в хардкоде.
    for (const store of stores) {
      if (store.floor?.number !== floor || !store.isActive || !store.isVisible) continue;
      if (store.mapX == null || store.mapY == null) continue;
      if (bySlug.has(store.slug)) continue;
      const x = store.mapX;
      const y = store.mapY;
      result.push({ store, center: { x, y }, compact: true, fixed: true });
    }
    return result.sort((a, b) => Number(b.store.id === selectedStoreId) - Number(a.store.id === selectedStoreId) ||
      Number(a.compact) - Number(b.compact));
  }, [stores, floor, selectedStoreId]);

  // Скрываем слой на время перехода и запрашиваем кадр, когда его снова
  // можно показать: DOM-маркеры при этом сохраняются и не пересоздаются.
  useLayoutEffect(() => {
    if (!hidden) {
      invalidate();
      return;
    }
    wasVisible.current = false;
  }, [hidden, invalidate]);

  // Recheck after React updates, then skip stationary frames.
  const projectionChanged = createProjectionCheck();
  useFrame(({ camera, size }) => {
    if (hidden) {
      wasVisible.current = false;
      return;
    }
    const group = stage?.current;
    if (group && !isFloorLayerVisible(group)) {
      for (const button of buttons.current.values()) button.style.visibility = 'hidden';
      wasVisible.current = false;
      return;
    }
    const offsetY = group?.getWorldPosition(worldPosition.current).y ?? 0;
    const changed = projectionChanged(camera, size, offsetY);
    if (wasVisible.current && !changed) return;
    wasVisible.current = true;
    const accepted: LabelBox[] = [];
    const project = (x: number, y: number) => {
      const p = new Vector3(x - 450, elevation + offsetY, y - 300).project(camera);
      return { x: (p.x + 1) * size.width / 2, y: (1 - p.y) * size.height / 2, z: p.z };
    };
    const iconSize = mapIconSize(project);
    const rawIconSize = mapIconWorldPixels(project);
    const dotMode = isDotMode(rawIconSize, size.height, floor);
    const visibleIcons: LabelBox[] = infrastructureIcons.map(point => {
      const p = project(point.x, point.y);
      return { x: p.x, y: p.y, width: iconSize + 2, height: iconSize + 2 };
    });
    const projected = entries.map(entry => {
      const { center, fixed } = entry;
      const p = project(center.x, center.y);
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
      const showText = visible && (selected || (!dotMode && iconSize >= 14 &&
        !visibleIcons.some(box => boxesOverlap(box, textBox)) &&
        !accepted.some(box => boxesOverlap(box, textBox))));
      button.style.visibility = visible ? 'visible' : 'hidden';
      button.style.setProperty('--store-icon-size', `${iconSize}px`);
      button.style.setProperty('--store-label-width', `${textWidth}px`);
      button.dataset.label = showText ? 'true' : 'false';
      button.dataset.dot = dotMode ? 'true' : 'false';
      if (showText) accepted.push(textBox);
    }
  });

  return <>{entries.map(({ store, center }) => {
    const iconUrl = storeIconUrl(store);
    return <Html
      key={store.id} center position={[center.x - 450, elevation, center.y - 300]}
      zIndexRange={[40, 20]} wrapperClass={styles.wrapper} style={{ pointerEvents: 'none' }}
    >
      <button
        ref={element => { if (element) buttons.current.set(store.id, element); else buttons.current.delete(store.id); }}
        className={styles.marker} type="button" disabled={!interactive} aria-label={store.name} title={store.name}
        data-store-marker="true"
        data-hidden={hidden ? 'true' : undefined}
        aria-pressed={store.id === selectedStoreId}
        onPointerDown={event => event.stopPropagation()}
        onClick={event => { event.stopPropagation(); onStoreClick?.(store); }}
      >
        {iconUrl
          ? <img src={iconUrl} alt="" draggable={false} decoding="async"
              onError={() => {
                markIconAssetFailed(iconUrl);
                setIconRevision((revision) => revision + 1);
              }}
            />
          : <span className={styles.neutral} aria-hidden="true">{firstLetter(store.name)}</span>}
        <span className={styles.name}>{store.name}</span>
      </button>
    </Html>;
  })}</>;
}
