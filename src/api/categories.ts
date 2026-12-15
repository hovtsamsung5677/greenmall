import { publicApiGet } from './client';
import type { ApiCategory, ApiStore } from './types';

const BACKEND_MAX_PAGE_SIZE = 100;

export async function fetchCategories(signal?: AbortSignal): Promise<ApiCategory[]> {
  const categories: ApiCategory[] = [];
  for (let page = 1; ; page++) {
    const batch = await publicApiGet<ApiCategory[]>(
      `/public/categories?limit=${BACKEND_MAX_PAGE_SIZE}&page=${page}`,
      signal,
    );
    categories.push(...batch);
    if (batch.length < BACKEND_MAX_PAGE_SIZE) return categories;
  }
}

export const MAX_STORES = 200;

export async function fetchStores(
  targetLimit = MAX_STORES,
  signal?: AbortSignal,
): Promise<ApiStore[]> {
  const effectiveMax = Math.min(Math.max(targetLimit, 1), MAX_STORES);
  const collected: ApiStore[] = [];
  let page = 1;

  while (collected.length < effectiveMax) {
    const take = Math.min(BACKEND_MAX_PAGE_SIZE, effectiveMax - collected.length);
    const chunk = await publicApiGet<ApiStore[]>(
      `/public/stores?limit=${take}&page=${page}`,
      signal,
    );
    collected.push(
      ...chunk
        .filter((store) => store.floor?.id)
        .map((store) => ({ ...store, floorId: store.floorId ?? store.floor!.id })),
    );
    if (chunk.length < take) break;
    page += 1;
  }

  return collected;
}
