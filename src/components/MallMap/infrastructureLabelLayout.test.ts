import { describe, expect, it } from 'vitest';
import { placeInfrastructureLabels } from './infrastructureLabelLayout';

describe('placeInfrastructureLabels', () => {
  it('keeps labels below their icons when there is no collision', () => {
    const result = placeInfrastructureLabels(
      [
        { id: 'a', x: 100, y: 100, width: 60, height: 14 },
        { id: 'b', x: 400, y: 100, width: 60, height: 14 },
      ],
      24,
    );
    expect(result.get('a')).toEqual({ dx: 0, dy: 0 });
    expect(result.get('b')).toEqual({ dx: 0, dy: 0 });
  });

  it('moves a colliding label above or to the side', () => {
    const result = placeInfrastructureLabels(
      [
        { id: 'a', x: 100, y: 100, width: 80, height: 14 },
        { id: 'b', x: 110, y: 100, width: 80, height: 14 },
      ],
      24,
    );
    const b = result.get('b')!;
    expect(b.dx === 0 && b.dy === 0).toBe(false);
  });

  it('avoids covering a neighbouring icon', () => {
    const result = placeInfrastructureLabels(
      [
        { id: 'a', x: 100, y: 100, width: 80, height: 14 },
        { id: 'b', x: 100, y: 140, width: 40, height: 14 },
      ],
      24,
    );
    const a = result.get('a')!;
    // Подпись "a" по умолчанию легла бы на иконку "b" снизу — её должны сдвинуть.
    expect(a.dy).not.toBe(0);
  });

  it('gives the best position to the higher-priority label', () => {
    const result = placeInfrastructureLabels(
      [
        { id: 'low', x: 100, y: 100, width: 60, height: 14, priority: 1 },
        { id: 'high', x: 100, y: 100, width: 60, height: 14, priority: 10 },
      ],
      24,
    );
    expect(result.get('high')).toEqual({ dx: 0, dy: 0 });
    expect(result.get('low')).not.toEqual({ dx: 0, dy: 0 });
  });
});
