import { PerspectiveCamera } from 'three';
import { expect, it } from 'vitest';
import { createProjectionCheck, mapPixelRatio } from './mapPerformance';

it('caps the drawing buffer at Full HD even with Windows display scaling', () => {
  expect(mapPixelRatio(3840, 2160, 1)).toBe(0.5);
  expect(mapPixelRatio(2560, 1440, 1.5)).toBe(0.75);
  expect(mapPixelRatio(1920, 1080, 2)).toBe(1);
  expect(mapPixelRatio(390, 844, 3)).toBe(1.5);
});

it('skips stationary projections but notices movement, zoom and resize', () => {
  const camera = new PerspectiveCamera();
  const changed = createProjectionCheck();
  const size = { width: 1920, height: 1080 };
  expect(changed(camera, size)).toBe(true);
  expect(changed(camera, size)).toBe(false);
  camera.position.x = 5;
  expect(changed(camera, size)).toBe(true);
  camera.zoom = 2;
  camera.updateProjectionMatrix();
  expect(changed(camera, size)).toBe(true);
  expect(changed(camera, { ...size, width: 1280 })).toBe(true);
});
