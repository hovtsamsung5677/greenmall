import { useRef, type RefObject } from 'react';
import { MathUtils, type Vector3 } from 'three';

export interface RouteCameraView {
  read: () => { x: number; z: number; distance: number } | null;
  move: (x: number, z: number, distance: number) => void;
  focusDistance: number;
  overviewDistance: number;
  manualInput: RefObject<number>;
  zoomInput?: RefObject<number>;
  onDistanceChange?: (distance: number) => void;
}

const FOCUS_SECONDS = 0.65;
const ARRIVAL_HOLD_SECONDS = 1.6;
const OVERVIEW_RETURN_SECONDS = 0.8;

export function useRouteCamera(view?: RouteCameraView) {
  const approach = useRef<{
    from: NonNullable<ReturnType<RouteCameraView['read']>>;
    distance: number;
    elapsed: number;
    arrivalElapsed: number;
    manualInput: number;
    zoomInput?: number;
  } | null>(null);

  function focus(start: Vector3, delta: number): boolean {
    if (!view) return true;
    if (!approach.current) {
      const from = view.read();
      if (!from) return false;
      approach.current = {
        from,
        distance: view.focusDistance,
        elapsed: 0,
        arrivalElapsed: 0,
        manualInput: view.manualInput.current,
        zoomInput: view.zoomInput?.current,
      };
    }

    const motion = approach.current;
    if (motion.manualInput !== view.manualInput.current
      || motion.zoomInput !== view.zoomInput?.current || motion.elapsed >= FOCUS_SECONDS) {
      return true;
    }

    motion.elapsed = Math.min(FOCUS_SECONDS, motion.elapsed + Math.min(delta, 0.05));
    const progress = MathUtils.smoothstep(motion.elapsed, 0, FOCUS_SECONDS);
    view.move(
      MathUtils.lerp(motion.from.x, start.x, progress),
      MathUtils.lerp(motion.from.z, start.z, progress),
      MathUtils.lerp(motion.from.distance, motion.distance, progress),
    );
    if (motion.elapsed < FOCUS_SECONDS) return false;

    view.onDistanceChange?.(motion.distance);
    return true;
  }

  function follow(position: Vector3) {
    const motion = approach.current;
    if (!view || !motion || motion.manualInput !== view.manualInput.current) return;
    const distance = motion.zoomInput === view.zoomInput?.current
      ? motion.distance
      : view.read()?.distance ?? motion.distance;
    view.move(position.x, position.z, distance);
  }

  function returnToOverview(destination: Vector3, delta: number) {
    const motion = approach.current;
    if (!view || !motion || motion.manualInput !== view.manualInput.current
      || motion.zoomInput !== view.zoomInput?.current) return;

    const end = ARRIVAL_HOLD_SECONDS + OVERVIEW_RETURN_SECONDS;
    if (motion.arrivalElapsed >= end) return;
    motion.arrivalElapsed = Math.min(end, motion.arrivalElapsed + delta);
    if (motion.arrivalElapsed <= ARRIVAL_HOLD_SECONDS) return;

    const progress = MathUtils.smoothstep(motion.arrivalElapsed, ARRIVAL_HOLD_SECONDS, end);
    view.move(
      MathUtils.lerp(destination.x, 0, progress),
      MathUtils.lerp(destination.z, 0, progress),
      MathUtils.lerp(motion.distance, view.overviewDistance, progress),
    );
    if (motion.arrivalElapsed >= end) view.onDistanceChange?.(view.overviewDistance);
  }

  return { focus, follow, returnToOverview, approach };
}
