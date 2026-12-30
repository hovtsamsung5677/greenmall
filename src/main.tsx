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

interface FatalErrorDetails {
  kind: 'error' | 'unhandledrejection';
  source?: string;
}

function describeError(value: unknown): { message: string; stack?: string } {
  if (value instanceof Error) {
    let cause = '';
    if (value.cause !== undefined) {
      const describedCause = describeError(value.cause);
      cause = `\n\nПричина: ${describedCause.stack ?? describedCause.message}`;
    }
    return { message: value.message || value.name, stack: `${value.stack ?? ''}${cause}` };
  }
  if (typeof value === 'object' && value !== null) {
    const record = value as { message?: unknown; stack?: unknown };
    return {
      message: typeof record.message === 'string' ? record.message : String(value),
      stack: typeof record.stack === 'string' ? record.stack : undefined,
    };
  }
  return { message: String(value) };
}

function showFatalError(message: string, stack?: string, details?: FatalErrorDetails) {
  const existing = document.getElementById('fatal-error-banner');
  if (existing) return;

  const banner = document.createElement('div');
  banner.id = 'fatal-error-banner';
  banner.style.cssText =
    'position:fixed;inset:0;z-index:99999;background:#1f2937;color:#f9fafb;padding:24px;font-family:system-ui,sans-serif;overflow:auto;display:flex;align-items:flex-start;justify-content:center;';
  banner.setAttribute('role', 'alert');

  const card = document.createElement('div');
  card.style.cssText =
    'width:100%;max-width:900px;background:#111827;border:1px solid #374151;border-radius:12px;padding:24px;box-shadow:0 20px 50px rgba(0,0,0,0.45);';

  const title = document.createElement('h1');
  title.textContent = 'Критическая ошибка';
  title.style.cssText = 'margin:0 0 12px;font-size:22px;color:#fca5a5;';

  const messageBlock = document.createElement('div');
  messageBlock.textContent = message || 'Неизвестная ошибка';
  messageBlock.style.cssText =
    'margin:0 0 16px;padding:12px;background:#7f1d1d33;border:1px solid #7f1d1d;border-radius:8px;color:#fecaca;font-family:ui-monospace,monospace;font-size:14px;white-space:pre-wrap;word-break:break-word;';

  const infoLines = [
    `Тип: ${details?.kind === 'unhandledrejection' ? 'необработанный Promise' : 'ошибка window'}`,
    details?.source ? `Источник: ${details.source}` : null,
    `Время: ${new Date().toLocaleString('ru-RU')}`,
    `Страница: ${window.location.href}`,
  ].filter((line): line is string => Boolean(line));

  const info = document.createElement('div');
  info.textContent = infoLines.join('\n');
  info.style.cssText =
    'margin:0 0 16px;color:#9ca3af;font-family:ui-monospace,monospace;font-size:12px;white-space:pre-wrap;word-break:break-word;';

  const pre = document.createElement('pre');
  pre.textContent = stack?.trim() || 'Стек вызовов недоступен';
  pre.style.cssText =
    'margin:0 0 20px;padding:12px;background:#030712;border:1px solid #374151;border-radius:8px;color:#d1d5db;font-family:ui-monospace,monospace;font-size:12px;line-height:1.5;white-space:pre-wrap;word-break:break-word;max-height:50vh;overflow:auto;';

  const actions = document.createElement('div');
  actions.style.cssText = 'display:flex;gap:12px;flex-wrap:wrap;';

  const homeButton = document.createElement('button');
  homeButton.type = 'button';
  homeButton.textContent = 'На главную';
  homeButton.style.cssText =
    'padding:10px 18px;border:0;border-radius:8px;background:#7A8F14;color:#fff;font-size:14px;font-weight:600;cursor:pointer;';
  homeButton.addEventListener('click', () => {
    window.location.assign('/');
  });

  const reloadButton = document.createElement('button');
  reloadButton.type = 'button';
  reloadButton.textContent = 'Обновить страницу';
  reloadButton.style.cssText =
    'padding:10px 18px;border:1px solid #4b5563;border-radius:8px;background:transparent;color:#e5e7eb;font-size:14px;cursor:pointer;';
  reloadButton.addEventListener('click', () => {
    window.location.reload();
  });

  actions.append(homeButton, reloadButton);
  card.append(title, messageBlock, info, pre, actions);
  banner.appendChild(card);
  (document.body ?? document.documentElement).appendChild(banner);
}

window.addEventListener('error', (e) => {
  const described = describeError(e.error);
  showFatalError(e.message || described.message, described.stack, {
    kind: 'error',
    source: e.filename ? `${e.filename}:${e.lineno}:${e.colno}` : undefined,
  });
});
window.addEventListener('unhandledrejection', (e) => {
  const described = describeError(e.reason);
  showFatalError(described.message, described.stack, {
    kind: 'unhandledrejection',
  });
});

createRoot(document.getElementById('root')!).render(
  <QueryClientProvider client={queryClient}>
    <App />
  </QueryClientProvider>,
);
