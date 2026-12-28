import { resolveAssetUrl } from '@api/fileAssets';
import type { ApiStore } from '@api/types';
import { CATEGORY_ICONS } from '@utils/categoryIcons';

/** URL загруженной иконки или null, если значение является ключом встроенной иконки. */
export function normalizeIconAssetUrl(value: string | null | undefined): string | null {
  const trimmed = value?.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('data:') || trimmed.startsWith('blob:')) return trimmed;
  if (/^(https?:|\/)/.test(trimmed)) return resolveAssetUrl(trimmed) || null;
  return null;
}

/** URL иконки магазина: загруженный файл или значок категории. */
export function storeIconUrl(store: ApiStore): string | null {
  const fromCategory = normalizeIconAssetUrl(store.category?.icon);
  if (fromCategory) return fromCategory;
  const fromLogo = normalizeIconAssetUrl(store.logoAsset?.url);
  if (fromLogo) return fromLogo;
  const categoryKey = store.category?.icon?.trim();
  return (
    (categoryKey ? CATEGORY_ICONS[categoryKey] : undefined) ??
    CATEGORY_ICONS[store.category?.slug ?? ''] ??
    null
  );
}
