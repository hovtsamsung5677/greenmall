import { Matrix4, type Camera } from 'three';

// Limit only the WebGL buffer. DOM labels and controls retain native resolution.
export function mapPixelRatio(width: number, height: number, deviceRatio: number) {
  const budget = Math.sqrt((1920 * 1080) / Math.max(1, width * height));
  return Math.min(Math.max(1, deviceRatio), 1.5, budget);
}

export function createProjectionCheck() {
  const previous = new Matrix4();
  const current = new Matrix4();
  let width = 0;
  let height = 0;
  return (camera: Camera, size: { width: number; height: number }) => {
    camera.updateWorldMatrix(true, false);
    current.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    if (width === size.width && height === size.height && previous.equals(current)) return false;
    previous.copy(current);
    width = size.width;
    height = size.height;
    return true;
  };
}
