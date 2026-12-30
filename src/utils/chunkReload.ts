const CHUNK_RELOAD_STORAGE_KEY = 'greenmall_chunk_reload_at';
const CHUNK_RELOAD_COOLDOWN_MS = 10_000;

interface ChunkReloadOptions {
  target?: Window;
  now?: () => number;
  reload?: () => void;
}

// Киоск может оставаться открытым сутками. После деплоя старый index.html
// ссылается на уже удалённые хешированные чанки, и ленивый маршрут падает
// с 404. При ошибке предзагрузки Vite один раз перезагружаем страницу,
// чтобы получить свежий index.html; cooldown защищает от бесконечного цикла.
export function installChunkReloadHandler(options: ChunkReloadOptions = {}): () => void {
  const target = options.target ?? window;
  const now = options.now ?? Date.now;
  const reload = options.reload ?? (() => window.location.reload());
  let reloadedThisPage = false;

  const handler = (event: Event) => {
    if (reloadedThisPage) return;

    try {
      const lastReload = Number(target.sessionStorage.getItem(CHUNK_RELOAD_STORAGE_KEY) ?? 0);
      if (Number.isFinite(lastReload) && now() - lastReload < CHUNK_RELOAD_COOLDOWN_MS) {
        return;
      }
      target.sessionStorage.setItem(CHUNK_RELOAD_STORAGE_KEY, String(now()));
    } catch {
      // sessionStorage может быть недоступен — локальный флаг всё равно
      // не даст перезагрузить страницу несколько раз подряд.
    }

    event.preventDefault();
    reloadedThisPage = true;
    reload();
  };

  target.addEventListener('vite:preloadError', handler);
  return () => target.removeEventListener('vite:preloadError', handler);
}
