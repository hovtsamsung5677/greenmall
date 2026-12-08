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
        if (!found) setError('Магазин не найден');
        else if (!found.panoramaAsset?.url) setError('Панорама не загружена');
        else setStore(found);
      })
      .catch((err) => {
        if ((err as { name?: string }).name !== 'AbortError') {
          setError('Не удалось загрузить панораму');
        }
      });
    return () => controller.abort();
  }, [storeId]);

  if (error) {
    return (
      <div style={{ position: 'fixed', inset: 0, display: 'grid', placeItems: 'center', background: '#111', color: '#fff', fontFamily: 'sans-serif' }}>
        <div style={{ textAlign: 'center' }}>
          <p>{error}</p>
          <button onClick={onClose} style={{ marginTop: 16, padding: '10px 18px' }}>Назад</button>
        </div>
      </div>
    );
  }

  if (!store?.panoramaAsset?.url) {
    return (
      <div style={{ position: 'fixed', inset: 0, display: 'grid', placeItems: 'center', background: '#111', color: '#fff', fontFamily: 'sans-serif' }}>
        Загрузка панорамы…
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
