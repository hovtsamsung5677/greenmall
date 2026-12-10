import { describe, expect, it, vi } from 'vitest';
import {
  isRouteAnimationStyle,
  loadRouteAnimationStyle,
  saveRouteAnimationStyle,
} from './routeAnimationStyle';

describe('routeAnimationStyle', () => {
  it('accepts only supported styles', () => {
    expect(isRouteAnimationStyle('snowfall')).toBe(true);
    expect(isRouteAnimationStyle('arrows')).toBe(false);
  });

  it('persists a selected style', () => {
    const getItem = vi.spyOn(Storage.prototype, 'getItem');
    const setItem = vi.spyOn(Storage.prototype, 'setItem');

    saveRouteAnimationStyle('sleigh-trail');
    expect(setItem).toHaveBeenCalledWith('greenmall-route-animation-style', 'sleigh-trail');

    getItem.mockReturnValueOnce('sleigh-trail');
    expect(loadRouteAnimationStyle()).toBe('sleigh-trail');

    getItem.mockRestore();
    setItem.mockRestore();
  });
});
