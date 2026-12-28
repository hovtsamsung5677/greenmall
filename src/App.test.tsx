import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from './App';

vi.mock('@pages/LoadingScreen', () => ({
  default: ({ onOpenAdmin }: { onOpenAdmin: () => void }) => (
    <button onClick={onOpenAdmin}>Open admin</button>
  ),
}));

vi.mock('@pages/AdminPage', () => ({
  default: ({ onClose }: { onClose: () => void }) => (
    <button onClick={onClose}>Close admin</button>
  ),
}));

function renderApp() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <App />
    </QueryClientProvider>,
  );
}

describe('App navigation', () => {
  beforeEach(() => {
    window.history.replaceState({}, '', '/');
    vi.stubEnv('VITE_MODE', 'dev');
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('closes a directly opened admin page without navigating away from the app', async () => {
    window.history.replaceState({}, '', '/admin');
    renderApp();

    fireEvent.click(await screen.findByRole('button', { name: 'Close admin' }));

    await waitFor(() => expect(window.location.pathname).toBe('/'));
    expect(screen.getByRole('button', { name: 'Open admin' })).toBeVisible();
  });

  it('opens admin with an application history entry', async () => {
    renderApp();
    fireEvent.click(screen.getByRole('button', { name: 'Open admin' }));

    await waitFor(() => expect(window.location.pathname).toBe('/admin/shop'));
    expect(await screen.findByRole('button', { name: 'Close admin' })).toBeVisible();
  });
});
