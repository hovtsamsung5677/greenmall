import { loadLang, tr } from '@utils/lang';
import { useEffect, useState } from 'react';
import { fetchStores } from '@api/categories';
import { resolveAssetUrl } from '@api/fileAssets';
import StorePanoramaModal from '@components/mall-widget/StorePanoramaModal';
import type { ApiStore } from '@api/types';

interface PanoramaRouteProps {
  storeId: string;
  onClose: () => void;
}

export default function PanoramaRoute({ storeId, onClose }: PanoramaRouteProps) {
  const [store, setStore] = useState<ApiStore | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    fetchStores(200, controller.signal)
      .then((stores) => {
        const found = stores.find((s) => s.id === storeId) ?? null;
        if (!found) setError(tr(loadLang(), 'Магазин не найден', 'Store not found', 'Кибет табылмады'));
        else if (!found.panoramaAsset?.url) setError(tr(loadLang(), 'Панорама не загружена', 'Panorama unavailable', 'Панорама йөкләнмәгән'));
        else setStore(found);
      })
      .catch((err) => {
        if ((err as { name?: string }).name !== 'AbortError') {
          setError(tr(loadLang(), 'Не удалось загрузить панораму', 'Failed to load panorama', 'Панораманы йөкләп булмады'));
        }
      });
    return () => controller.abort();
  }, [storeId]);

  if (error) {
    return (
      <div style={{ position: 'fixed', inset: 0, display: 'grid', placeItems: 'center', background: '#111', color: '#fff', fontFamily: 'sans-serif' }}>
        <div style={{ textAlign: 'center' }}>
          <p>{error}</p>
          <button onClick={onClose} style={{ marginTop: 16, padding: '10px 18px' }}>{tr(loadLang(), 'Назад', 'Back', 'Артка')}</button>
        </div>
      </div>
    );
  }

  if (!store?.panoramaAsset?.url) {
    return (
      <div style={{ position: 'fixed', inset: 0, display: 'grid', placeItems: 'center', background: '#111', color: '#fff', fontFamily: 'sans-serif' }}>
        {tr(loadLang(), 'Загрузка панорамы…', 'Loading panorama…', 'Панорама йөкләнә…')}
      </div>
    );
  }

  return (
    <StorePanoramaModal
      open
      title={store.name}
      imageUrl={resolveAssetUrl(store.panoramaAsset.url)}
      onClose={onClose}
    />
  );
}
