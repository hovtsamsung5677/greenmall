import { describe, expect, it } from 'vitest';
import { resolveAssetUrl } from './fileAssets';

describe('resolveAssetUrl', () => {
  it('returns an empty string for empty input', () => {
    expect(resolveAssetUrl(null)).toBe('');
    expect(resolveAssetUrl('   ')).toBe('');
  });

  it('keeps relative upload paths relative to the current origin', () => {
    expect(resolveAssetUrl('/uploads/icon.png')).toBe('/uploads/icon.png');
  });

  it('rewrites legacy loopback URLs into relative current-origin paths', () => {
    expect(resolveAssetUrl('http://localhost:3000/uploads/icon.png')).toBe('/uploads/icon.png');
    expect(resolveAssetUrl('http://127.0.0.1:3000/uploads/icon.png')).toBe('/uploads/icon.png');
    expect(resolveAssetUrl('https://0.0.0.0/uploads/icon.png')).toBe('/uploads/icon.png');
  });

  it('keeps non-loopback absolute URLs and data URLs untouched', () => {
    expect(resolveAssetUrl('https://cdn.example.com/icon.png')).toBe(
      'https://cdn.example.com/icon.png',
    );
    expect(resolveAssetUrl('data:image/png;base64,abc')).toBe('data:image/png;base64,abc');
  });
});
