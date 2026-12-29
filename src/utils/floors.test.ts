import { describe, expect, it } from 'vitest';
import {
  floorTransferTitle,
  getLocalFloorModelUrl,
  resolveFloorModelUrl,
  resolveModelUrl,
} from './floors';

describe('floor model URL helpers', () => {
  it('maps basement floors to the shared zero-floor model', () => {
    expect(getLocalFloorModelUrl(-1)).toBe('/floors/0_floor.glb');
    expect(resolveModelUrl(-1, null)).toBe('/floors/0_floor.glb');
  });

  it('returns a local model when no asset URL is configured', () => {
    expect(resolveModelUrl(2, null)).toBe('/floors/2_floor.glb');
  });

  it('prefers an explicitly configured absolute asset URL', () => {
    expect(resolveModelUrl(2, 'https://cdn.example.test/floor.glb')).toBe(
      'https://cdn.example.test/floor.glb',
    );
  });

  it('waits for the configured model URL before trying the bundled model', () => {
    const floor = { number: 2, modelAssetId: 'uploaded' };
    expect(resolveFloorModelUrl(floor)).toBeNull();
    expect(
      resolveFloorModelUrl(floor, { floor: { modelAsset: { url: '/uploads/floor.glb' } } }),
    ).toBe('/uploads/floor.glb');
    expect(resolveFloorModelUrl(floor, { floor: { modelAsset: null } })).toBe(
      '/floors/2_floor.glb',
    );
    expect(resolveFloorModelUrl({ number: 2 })).toBe('/floors/2_floor.glb');
  });

  it('rejects non-integer floor numbers', () => {
    expect(getLocalFloorModelUrl(1.5)).toBeNull();
  });
});

describe('floor transfer title', () => {
  it('uses the direction of the current leg and the public floor number', () => {
    expect(floorTransferTitle(2, 1, 'ru')).toBe('Спуск на 1-й этаж');
    expect(floorTransferTitle(1, 2, 'ru')).toBe('Подъём на 2-й этаж');
    expect(floorTransferTitle(1, -1, 'ru')).toBe('Спуск на 0-й этаж');
    expect(floorTransferTitle(-1, 1, 'ru')).toBe('Подъём на 1-й этаж');
    expect(floorTransferTitle(1, -1, 'en')).toBe('Going down to floor 0');
    expect(floorTransferTitle(1, -1, 'tt')).toBe('↓ Аска · 0 кат');
  });
});
