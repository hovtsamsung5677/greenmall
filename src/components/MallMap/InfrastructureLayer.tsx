import { createProjectionCheck, FloorStageGroup, isFloorLayerVisible } from './mapPerformance';
import { isDotMode, mapIconSize, mapIconWorldPixels } from './mapIconSize';
import {
  placeInfrastructureLabels,
  shortInfrastructureName,
  type LabelLayoutItem,
} from './infrastructureLabelLayout';
import { useContext, useEffect, useLayoutEffect, useRef, type MouseEvent } from 'react';
import { Html } from '@react-three/drei';
import { useFrame, useThree } from '@react-three/fiber';
import { Vector3 } from 'three';
import {
  useInfrastructureIcons,
  type InfrastructureIconType,
} from '@api/infrastructureIcons';
import type { ApiStore } from '@api/types';
import InfrastructureGlyph from './InfrastructureGlyph';
import styles from '@styles/InfrastructureLayer.module.css';

const INFRASTRUCTURE_LABEL_PRIORITY: Record<InfrastructureIconType, number> = {
  ELEVATOR: 100,
  STAIRS: 90,
  ESCALATOR: 85,
  TOILET: 80,
  TOILET_MEN: 80,
  TOILET_WOMEN: 80,
  TOILET_FAMILY: 80,
  TOILET_ACCESSIBLE: 80,
  SECURITY: 60,
  ADMINISTRATOR: 60,
};

export function InfrastructureLayer({ floor, elevation, interactive = true, hidden = false }: { floor: number; elevation: number; interactive?: boolean; hidden?: boolean; stores?: ApiStore[]; selectedStoreId?: string; onStoreClick?: (store: ApiStore) => void }) {
  const stage = useContext(FloorStageGroup);
  const invalidate = useThree(state => state.invalidate);
  const worldPosition = useRef(new Vector3());
  const wasVisible = useRef(false);
  const buttons = useRef(new Map<string, HTMLButtonElement>());
  const labelSizes = useRef(new Map<string, {
    width: number;
    height: number;
    text: string;
    viewportWidth: number;
    dotMode: boolean;
  }>());
  const activeMarker = useRef<string | null>(null);

  const { data: points = [] } = useInfrastructureIcons(floor);

  useEffect(() => {
    activeMarker.current = null;
  }, [floor]);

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

  const handleMarkerClick = (event: MouseEvent<HTMLButtonElement>, id: string) => {
    event.stopPropagation();
    const button = event.currentTarget;
    const previous = activeMarker.current;
    if (previous && previous !== id) {
      const previousButton = buttons.current.get(previous);
      if (previousButton) delete previousButton.dataset.active;
      setMarkerRaised(previous, false);
    }
    if (activeMarker.current === id) {
      delete button.dataset.active;
      activeMarker.current = null;
    } else {
      button.dataset.active = 'true';
      activeMarker.current = id;
      setMarkerRaised(id, true);
    }
  };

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
    const project = (x: number, y: number) => {
      const p = new Vector3(x - 450, elevation + offsetY, y - 300).project(camera);
      return { x: (p.x + 1) * size.width / 2, y: (1 - p.y) * size.height / 2, z: p.z };
    };
    const iconSize = mapIconSize(project);
    const rawIconSize = mapIconWorldPixels(project);
    const dotMode = isDotMode(rawIconSize, size.height, floor);
    const viewportWidth = Math.round(size.width);
    const layoutItems: LabelLayoutItem[] = [];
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
      const displayedName = dotMode ? shortInfrastructureName(point) : point.name;
      let measured = labelSizes.current.get(point.id);
      if (
        !measured ||
        measured.text !== displayedName ||
        measured.viewportWidth !== viewportWidth ||
        measured.dotMode !== dotMode
      ) {
        measured = {
          width: label.offsetWidth || Math.min(120, displayedName.length * 6 + 12),
          height: label.offsetHeight || 15,
          text: displayedName,
          viewportWidth,
          dotMode,
        };
        labelSizes.current.set(point.id, measured);
      }
      layoutItems.push({
        id: point.id,
        x: p.x,
        y: p.y,
        width: measured.width,
        height: measured.height,
        priority: INFRASTRUCTURE_LABEL_PRIORITY[point.type] ?? 0,
      });
    }
    // На дальнем плане карта должна оставаться чистой: все подписи скрыты,
    // а нужная появляется при наведении, фокусе или тапе по точке.
    const placements = dotMode ? null : placeInfrastructureLabels(layoutItems, iconSize);
    for (const item of layoutItems) {
      const button = buttons.current.get(item.id);
      const label = button?.querySelector<HTMLElement>('[data-infra-label]');
      const placement = placements?.get(item.id) ?? { dx: 0, dy: 0 };
      if (button) button.dataset.label = dotMode ? 'false' : 'true';
      if (!label) continue;
      label.style.setProperty('--infra-label-dx', `${placement.dx}px`);
      label.style.setProperty('--infra-label-dy', `${placement.dy}px`);
    }
  });

  return <>{points.map(point => {
    const number = point.type === 'ELEVATOR' ? /^Лифт (\d+)$/i.exec(point.name)?.[1] : undefined;
    return (
    <Html key={point.id} center position={[point.x - 450, elevation, point.y - 300]} zIndexRange={[31, 0]} style={{ pointerEvents: 'none' }}>
      <button
        ref={element => { if (element) buttons.current.set(point.id, element); else buttons.current.delete(point.id); }}
        className={styles.marker} type="button" disabled={!interactive} aria-label={point.name} title={point.name}
        data-hidden={hidden ? 'true' : undefined}
        onPointerDown={event => event.stopPropagation()}
        onClick={event => handleMarkerClick(event, point.id)}
        onMouseEnter={() => setMarkerRaised(point.id, true)}
        onMouseLeave={() => { if (activeMarker.current !== point.id) setMarkerRaised(point.id, false); }}
        onFocus={() => setMarkerRaised(point.id, true)}
        onBlur={() => { if (activeMarker.current !== point.id) setMarkerRaised(point.id, false); }}
      >
        <InfrastructureGlyph type={point.type} direction={point.direction} />
        {number && <span className={styles.number} aria-hidden="true">{number}</span>}
        <span className={styles.tooltip} data-infra-label aria-hidden="true">
          <span className={styles.labelFull}>{point.name}</span>
          <span className={styles.labelShort}>{shortInfrastructureName(point)}</span>
        </span>
      </button>
    </Html>
  );})}</>;
}
