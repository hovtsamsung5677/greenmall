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

export async function fetchStores(signal?: AbortSignal): Promise<ApiStore[]> {
  const stores: ApiStore[] = [];
  for (let page = 1; ; page++) {
    const batch = await publicApiGet<ApiStore[]>(
      `/public/stores?limit=${BACKEND_MAX_PAGE_SIZE}&page=${page}`,
      signal,
    );
    for (const store of batch) {
      if (store.floor?.id) stores.push({ ...store, floorId: store.floorId ?? store.floor.id });
    }
    if (batch.length < BACKEND_MAX_PAGE_SIZE) return stores;
  }
}
