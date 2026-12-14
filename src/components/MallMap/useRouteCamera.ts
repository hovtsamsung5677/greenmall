import { useRef, type RefObject } from 'react';
import { MathUtils, type Vector3 } from 'three';

export interface RouteCameraView {
  read: () => { x: number; z: number; distance: number } | null;
  move: (x: number, z: number, distance: number) => void;
  focusDistance: number;
  manualInput: RefObject<number>;
  onFocus?: (distance: number) => void;
}

const FOCUS_SECONDS = 0.65;

export function useRouteCamera(view?: RouteCameraView) {
  const approach = useRef<{
    from: NonNullable<ReturnType<RouteCameraView['read']>>;
    distance: number;
    elapsed: number;
    manualInput: number;
  } | null>(null);

  function focus(start: Vector3, delta: number): boolean {
    if (!view) return true;
    if (!approach.current) {
      const from = view.read();
      if (!from) return false;
      approach.current = {
        from,
        distance: Math.min(from.distance, view.focusDistance),
        elapsed: 0,
        manualInput: view.manualInput.current,
      };
    }

    const motion = approach.current;
    if (motion.manualInput !== view.manualInput.current || motion.elapsed >= FOCUS_SECONDS) {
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

    view.onFocus?.(motion.distance);
    return true;
  }

  function follow(position: Vector3) {
    const motion = approach.current;
    if (!view || !motion || motion.manualInput !== view.manualInput.current) return;
    view.move(position.x, position.z, motion.distance);
  }

  return { focus, follow, approach };
}
