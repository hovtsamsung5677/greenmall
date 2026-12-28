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

const failedIconAssets = new Set<string>();

function assetKey(url: string): string {
  return resolveAssetUrl(url) || url;
}

/** Запоминает недоступную картинку, чтобы не запрашивать её повторно. */
export function markIconAssetFailed(url: string | null | undefined): void {
  const normalized = normalizeIconAssetUrl(url);
  if (normalized) failedIconAssets.add(assetKey(normalized));
}

export function isIconAssetFailed(url: string | null | undefined): boolean {
  const normalized = normalizeIconAssetUrl(url);
  return normalized ? failedIconAssets.has(assetKey(normalized)) : false;
}

/** Только для тестов: сбрасывает список недоступных иконок. */
export function resetFailedIconAssets(): void {
  failedIconAssets.clear();
}

/** URL иконки магазина: загруженный файл или значок категории. */
export function storeIconUrl(store: ApiStore): string | null {
  const fromCategory = normalizeIconAssetUrl(store.category?.icon);
  if (fromCategory && !isIconAssetFailed(fromCategory)) return fromCategory;
  const fromLogo = normalizeIconAssetUrl(store.logoAsset?.url);
  if (fromLogo && !isIconAssetFailed(fromLogo)) return fromLogo;
  const categoryKey = store.category?.icon?.trim();
  const bundled =
    (categoryKey ? CATEGORY_ICONS[categoryKey] : undefined) ??
    CATEGORY_ICONS[store.category?.slug ?? ''] ??
    null;
  return bundled && !isIconAssetFailed(bundled) ? bundled : null;
}
