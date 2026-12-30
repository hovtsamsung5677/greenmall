import { createRoot } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import App from '@/App';
import { hydrateQueryCache, startQueryCachePersistence } from '@api/queryCache';
import { installChunkReloadHandler } from '@utils/chunkReload';
import '@styles/global.css';

// Должен быть зарегистрирован до рендера и до обработчика unhandledrejection:
// ошибка загрузки устаревшего lazy-чанка не должна показывать критическую ошибку.
installChunkReloadHandler();

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      // Снимок публичных данных карты живёт между перезагрузками до суток.
      gcTime: 24 * 60 * 60 * 1000,
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});

// Сначала синхронно поднимаем прошлый снимок (данные и иконки доступны
// в первом же рендере), затем включаем сохранение обновлений.
hydrateQueryCache(queryClient);
startQueryCachePersistence(queryClient);

function showFatalError(message: string, stack?: string) {
  const existing = document.getElementById('fatal-error-banner');
  if (existing) return;
  const banner = document.createElement('div');
  banner.id = 'fatal-error-banner';
  banner.style.cssText =
    'position:fixed;inset:0;z-index:99999;background:#1f2937;color:#fca5a5;padding:24px;font-family:monospace;font-size:13px;white-space:pre-wrap;overflow:auto;';
  banner.textContent = import.meta.env.DEV
    ? `Критическая ошибка:\n${message}\n\n${stack ?? ''}`
    : 'Произошла критическая ошибка. Обновите страницу или обратитесь к администратору.';
  document.body.appendChild(banner);
}

window.addEventListener('error', (e) => {
  showFatalError(e.message, e.error?.stack);
});
window.addEventListener('unhandledrejection', (e) => {
  const reason = e.reason as { message?: string; stack?: string } | undefined;
  showFatalError(reason?.message ?? String(e.reason), reason?.stack);
});

createRoot(document.getElementById('root')!).render(
  <QueryClientProvider client={queryClient}>
    <App />
  </QueryClientProvider>,
);
