import { expect, it, vi } from 'vitest';
import { matchesStore } from '@utils/storeSearch';
import { fetchStores } from './categories';
import { publicApiGet } from './client';

vi.mock('./client', () => ({ publicApiGet: vi.fn() }));

it('keeps stable pages through stores without floors and duplicate names', async () => {
  const rows = Array.from({ length: 205 }, (_, i) => ({
    id: String(i),
    name: i === 204 ? 'Bookshop' : 'Store',
    floor: i === 1 ? null : { id: 'floor' },
  }));
  const get = vi.mocked(publicApiGet);
  for (let offset = 0; offset < rows.length; offset += 100) {
    get.mockResolvedValueOnce(rows.slice(offset, offset + 100));
  }
  const stores = await fetchStores();
  expect(stores.map((s) => s.id)).toEqual(rows.filter((s) => s.floor).map((s) => s.id));
  expect(stores.filter((store) => matchesStore(store, 'Bookshop')).map((s) => s.id)).toEqual([
    '204',
  ]);
  expect(get.mock.calls.map(([url]) => url)).toEqual(
    [1, 2, 3].map((page) => `/public/stores?limit=100&page=${page}`),
  );
});
