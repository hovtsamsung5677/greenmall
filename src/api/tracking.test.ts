import { afterEach, describe, expect, it, vi } from 'vitest';
import { resolveTrackSource } from './tracking';

function setNavigator(
  ua: string,
  options: { maxTouchPoints?: number; userAgentData?: { mobile?: boolean } } = {},
): void {
  vi.spyOn(window.navigator, 'userAgent', 'get').mockReturnValue(ua);
  Object.defineProperty(window.navigator, 'maxTouchPoints', {
    value: options.maxTouchPoints ?? 0,
    configurable: true,
  });
  Object.defineProperty(window.navigator, 'userAgentData', {
    value: options.userAgentData,
    configurable: true,
  });
}

const IPHONE_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';
const ANDROID_UA =
  'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36';
const DESKTOP_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';
const MAC_UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15';

describe('resolveTrackSource', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    window.history.replaceState({}, '', '/');
  });

  it('treats desktop user agents as PANEL', () => {
    setNavigator(DESKTOP_UA);
    expect(resolveTrackSource()).toBe('PANEL');
  });

  it('treats iPhone and Android phone user agents as MOBILE', () => {
    setNavigator(IPHONE_UA);
    expect(resolveTrackSource()).toBe('MOBILE');

    setNavigator(ANDROID_UA);
    expect(resolveTrackSource()).toBe('MOBILE');
  });

  it('treats iPadOS (Macintosh UA with touch points) as MOBILE', () => {
    setNavigator(MAC_UA, { maxTouchPoints: 5 });
    expect(resolveTrackSource()).toBe('MOBILE');

    setNavigator(MAC_UA, { maxTouchPoints: 0 });
    expect(resolveTrackSource()).toBe('PANEL');
  });

  it('uses userAgentData.mobile when available', () => {
    setNavigator(DESKTOP_UA, { userAgentData: { mobile: true } });
    expect(resolveTrackSource()).toBe('MOBILE');

    setNavigator(IPHONE_UA, { userAgentData: { mobile: false } });
    expect(resolveTrackSource()).toBe('PANEL');
  });

  it('treats the QR route page as MOBILE regardless of user agent', () => {
    setNavigator(DESKTOP_UA);
    window.history.replaceState({}, '', '/#/route/abc123');
    expect(resolveTrackSource()).toBe('MOBILE');
  });

  it('lets the explicit kiosk URL flag override a mobile user agent', () => {
    setNavigator(IPHONE_UA);
    window.history.replaceState({}, '', '/?mode=kiosk');
    expect(resolveTrackSource()).toBe('PANEL');
  });
});
