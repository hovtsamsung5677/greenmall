import { CAMERA_HEIGHT_DEFAULT, CAMERA_HEIGHT_GROUND } from './mapIconSize';

export const DEFAULT_MAP_ZOOM = 2.3;
/** Минимальный зум = максимальное отдаление (maxDistance = baseHeight * 2 / 1.2). */
export const MIN_MAP_ZOOM = 1.2;
/** Максимальный зум = максимальное приближение. */
export const MAX_MAP_ZOOM = 6;

export interface CameraConfig {
  position: [number, number, number];
  fov: number;
  near: number;
  far: number;
}

export function makeCameraConfig(activeFloor: number): CameraConfig {
  const y = activeFloor === 0 ? CAMERA_HEIGHT_GROUND : CAMERA_HEIGHT_DEFAULT;
  return {
    position: [0, y * 2 / DEFAULT_MAP_ZOOM, 0.001],
    fov: 50,
    // Preserve depth precision at the shallow viewing angle during floor transfers.
    near: 16,
    far: 200000,
  };
}
