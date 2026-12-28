import { beforeEach, describe, expect, it } from 'vitest';
import type { ApiStore } from '@api/types';
import { CATEGORY_ICONS } from '@utils/categoryIcons';
import { markIconAssetFailed, resetFailedIconAssets, storeIconUrl } from './storeIcons';

function store(overrides: Partial<ApiStore>): ApiStore {
  return { ...overrides } as ApiStore;
}

describe('storeIconUrl', () => {
  beforeEach(() => {
    resetFailedIconAssets();
  });

  it('prefers a category icon URL over the store logo', () => {
    const result = storeIconUrl(
      store({
        category: { id: 'c1', name: 'Bank', slug: 'bank', icon: '/uploads/bank.svg' },
        logoAsset: { url: '/uploads/logo.png' },
      }),
    );
    expect(result).toBe('/uploads/bank.svg');
  });

  it('falls back to the store logo', () => {
    const result = storeIconUrl(
      store({
        category: { id: 'c1', name: 'Bank', slug: 'bank', icon: 'bank' },
        logoAsset: { url: '/uploads/logo.png' },
      }),
    );
    expect(result).toBe('/uploads/logo.png');
  });

  it('uses the bundled icon for a category key or slug', () => {
    expect(
      storeIconUrl(
        store({
          category: { id: 'c1', name: 'Bank', slug: 'bank', icon: 'bank' },
        }),
      ),
    ).toBe(CATEGORY_ICONS.bank);
    expect(
      storeIconUrl(
        store({
          category: { id: 'c1', name: 'Bank', slug: 'bank', icon: null },
        }),
      ),
    ).toBe(CATEGORY_ICONS.bank);
  });

  it('normalizes legacy absolute localhost icon URLs to the current origin path', () => {
    expect(
      storeIconUrl(
        store({
          category: {
            id: 'c1',
            name: 'Bank',
            slug: 'bank',
            icon: 'http://localhost:3000/uploads/bank.jpg',
          },
        }),
      ),
    ).toBe('/uploads/bank.jpg');
    expect(
      storeIconUrl(
        store({
          logoAsset: { url: 'http://127.0.0.1:3000/uploads/logo.png' },
        }),
      ),
    ).toBe('/uploads/logo.png');
  });

  it('falls back to the logo and then the bundled icon after upload failures', () => {
    const value = store({
      category: { id: 'c1', name: 'Bank', slug: 'bank', icon: '/uploads/missing.jpg' },
      logoAsset: { url: '/uploads/logo.png' },
    });
    expect(storeIconUrl(value)).toBe('/uploads/missing.jpg');

    markIconAssetFailed('/uploads/missing.jpg');
    expect(storeIconUrl(value)).toBe('/uploads/logo.png');

    markIconAssetFailed('/uploads/logo.png');
    expect(storeIconUrl(value)).toBe(CATEGORY_ICONS.bank);

    markIconAssetFailed(CATEGORY_ICONS.bank);
    expect(storeIconUrl(value)).toBeNull();
  });

  it('returns null when nothing is available', () => {
    expect(storeIconUrl(store({}))).toBeNull();
  });
});
