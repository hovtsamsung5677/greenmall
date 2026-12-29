import { describe, expect, it } from 'vitest';
import { mapIconSize } from './mapIconSize';

function projectWithScreenWidth(worldPixels: number) {
  return (x: number) => ({ x: (x - 450) * (worldPixels / 22) });
}

describe('mapIconSize', () => {
  it('adds two pixels to the projected icon size', () => {
    expect(mapIconSize(projectWithScreenWidth(10))).toBe(14);
    expect(mapIconSize(projectWithScreenWidth(18))).toBe(20);
    expect(mapIconSize(projectWithScreenWidth(22))).toBe(24);
  });

  it('keeps the minimum and maximum within the updated bounds', () => {
    expect(mapIconSize(projectWithScreenWidth(2))).toBe(14);
    expect(mapIconSize(projectWithScreenWidth(60))).toBe(26);
  });
});
