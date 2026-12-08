import { useRef } from 'react';
import { Html } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import { Vector3 } from 'three';
import { useInfrastructureIcons } from '@api/infrastructureIcons';
import type { ApiStore } from '@api/types';
import InfrastructureGlyph from './InfrastructureGlyph';
import styles from '@styles/InfrastructureLayer.module.css';

// Мировой размер, который должен занимать значок. Пересчитывается в пиксели
// каждый кадр (как у иконок магазинов), поэтому значок масштабируется с зумом.
const MARKER_WORLD_SIZE = 20;
const MIN_ICON_PX = 14;
const MAX_ICON_PX = 26;

export function InfrastructureLayer({ floor, elevation, stores, selectedStoreId, onStoreClick }: { floor: number; elevation: number; stores: ApiStore[]; selectedStoreId?: string; onStoreClick?: (store: ApiStore) => void }) {
  const buttons = useRef(new Map<string, HTMLButtonElement>());

  const { data: points = [] } = useInfrastructureIcons(floor);

  useFrame(({ camera, size }) => {
    const project = (x: number, y: number) => {
      const p = new Vector3(x - 450, elevation, y - 300).project(camera);
      return { x: (p.x + 1) * size.width / 2, y: (1 - p.y) * size.height / 2, z: p.z };
    };
    for (const point of points) {
      const button = buttons.current.get(point.id);
      if (!button) continue;
      const p = project(point.x, point.y);
      const p2 = project(point.x + MARKER_WORLD_SIZE, point.y);
      const rawPx = Math.abs(p2.x - p.x);
      const iconSize = Math.max(MIN_ICON_PX, Math.min(MAX_ICON_PX, Math.round(rawPx)));
      const visible = p.z > -1 && p.z < 1;
      const borderPx = Math.max(0.5, Math.round((iconSize / 24) * 10) / 10);
      button.style.visibility = visible ? 'visible' : 'hidden';
      button.style.setProperty('--infra-icon-size', `${iconSize}px`);
      button.style.setProperty('--infra-border', `${borderPx}px`);
    }
  });

  return <>{points.map(point => {
    const store = stores.find(item => item.id === point.storeId && item.floor?.number === floor && item.isActive && item.isVisible);
    const selected = !!store && store.id === selectedStoreId;
    const number = point.type === 'ELEVATOR' ? /^Лифт (\d+)$/i.exec(point.name)?.[1] : undefined;
    return (
    <Html key={point.id} center position={[point.x - 450, elevation, point.y - 300]} zIndexRange={[31, 0]} style={{ pointerEvents: 'none' }}>
      <button
        ref={element => { if (element) buttons.current.set(point.id, element); else buttons.current.delete(point.id); }}
        className={styles.marker} type="button" aria-label={point.name} title={point.name} aria-pressed={store ? selected : undefined} aria-disabled={!store}
        onPointerDown={event => event.stopPropagation()}
        onClick={event => { event.stopPropagation(); if (store) onStoreClick?.(store); }}
      >
        <InfrastructureGlyph type={point.type} />
        {number && <span className={styles.number} aria-hidden="true">{number}</span>}
        <span className={styles.tooltip} aria-hidden="true">{point.name}</span>
      </button>
    </Html>
  );})}</>;
}
