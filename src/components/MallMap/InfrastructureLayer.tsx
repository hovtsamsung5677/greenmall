import { createProjectionCheck } from './mapPerformance';
import { isDotMode, mapIconSize, mapIconWorldPixels } from './mapIconSize';
import { placeInfrastructureLabels } from './infrastructureLabelLayout';
import { useRef } from 'react';
import { Html } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import { Vector3 } from 'three';
import { useInfrastructureIcons } from '@api/infrastructureIcons';
import type { ApiStore } from '@api/types';
import InfrastructureGlyph from './InfrastructureGlyph';
import styles from '@styles/InfrastructureLayer.module.css';


export function InfrastructureLayer({ floor, elevation }: { floor: number; elevation: number; stores?: ApiStore[]; selectedStoreId?: string; onStoreClick?: (store: ApiStore) => void }) {
  const buttons = useRef(new Map<string, HTMLButtonElement>());
  const labelSizes = useRef(new Map<string, { width: number; height: number; text: string; viewportWidth: number }>());

  const { data: points = [] } = useInfrastructureIcons(floor);

  // Поднимаем обёртку маркера поверх соседних, чтобы подсказка не перекрывалась
  // другими иконками (у каждой Html-обёртки свой stacking context и z-index).
  const setMarkerRaised = (id: string, raised: boolean) => {
    const wrapper = buttons.current.get(id)?.parentElement;
    if (!wrapper) return;
    if (raised) {
      if (wrapper.dataset.baseZIndex === undefined) {
        wrapper.dataset.baseZIndex = wrapper.style.zIndex;
      }
      wrapper.style.zIndex = '1000';
    } else if (wrapper.dataset.baseZIndex !== undefined) {
      wrapper.style.zIndex = wrapper.dataset.baseZIndex;
      delete wrapper.dataset.baseZIndex;
    }
  };

  // Recheck after React updates, then skip stationary frames.
  const projectionChanged = createProjectionCheck();
  useFrame(({ camera, size }) => {
    if (!projectionChanged(camera, size)) return;
    const project = (x: number, y: number) => {
      const p = new Vector3(x - 450, elevation, y - 300).project(camera);
      return { x: (p.x + 1) * size.width / 2, y: (1 - p.y) * size.height / 2, z: p.z };
    };
    const iconSize = mapIconSize(project);
    const rawIconSize = mapIconWorldPixels(project);
    const dotMode = isDotMode(rawIconSize, size.height, floor);
    const viewportWidth = Math.round(size.width);
    const layoutItems = [];
    for (const point of points) {
      const button = buttons.current.get(point.id);
      if (!button) continue;
      const p = project(point.x, point.y);
      const visible = p.z > -1 && p.z < 1;
      const borderPx = Math.max(0.5, Math.round((iconSize / 24) * 10) / 10);
      button.style.visibility = visible ? 'visible' : 'hidden';
      button.style.setProperty('--infra-icon-size', `${iconSize}px`);
      button.style.setProperty('--infra-border', `${borderPx}px`);
      button.dataset.dot = dotMode ? 'true' : 'false';
      if (!visible) continue;
      const label = button.querySelector<HTMLElement>('[data-infra-label]');
      if (!label) continue;
      let measured = labelSizes.current.get(point.id);
      if (!measured || measured.text !== point.name || measured.viewportWidth !== viewportWidth) {
        measured = {
          width: label.offsetWidth || Math.min(120, point.name.length * 6 + 12),
          height: label.offsetHeight || 15,
          text: point.name,
          viewportWidth,
        };
        labelSizes.current.set(point.id, measured);
      }
      layoutItems.push({
        id: point.id,
        x: p.x,
        y: p.y,
        width: measured.width,
        height: measured.height,
      });
    }
    const placements = placeInfrastructureLabels(layoutItems, iconSize);
    for (const item of layoutItems) {
      const label = buttons.current.get(item.id)?.querySelector<HTMLElement>('[data-infra-label]');
      if (!label) continue;
      const offset = placements.get(item.id) ?? { dx: 0, dy: 0 };
      label.style.setProperty('--infra-label-dx', `${offset.dx}px`);
      label.style.setProperty('--infra-label-dy', `${offset.dy}px`);
    }
  });

  return <>{points.map(point => {
    const number = point.type === 'ELEVATOR' ? /^Лифт (\d+)$/i.exec(point.name)?.[1] : undefined;
    return (
    <Html key={point.id} center position={[point.x - 450, elevation, point.y - 300]} zIndexRange={[31, 0]} style={{ pointerEvents: 'none' }}>
      <button
        ref={element => { if (element) buttons.current.set(point.id, element); else buttons.current.delete(point.id); }}
        className={styles.marker} type="button" aria-label={point.name} title={point.name}
        onPointerDown={event => event.stopPropagation()}
        onClick={event => event.stopPropagation()}
        onMouseEnter={() => setMarkerRaised(point.id, true)}
        onMouseLeave={() => setMarkerRaised(point.id, false)}
        onFocus={() => setMarkerRaised(point.id, true)}
        onBlur={() => setMarkerRaised(point.id, false)}
      >
        <InfrastructureGlyph type={point.type} direction={point.direction} />
        {number && <span className={styles.number} aria-hidden="true">{number}</span>}
        <span className={styles.tooltip} data-infra-label aria-hidden="true">{point.name}</span>
      </button>
    </Html>
  );})}</>;
}
