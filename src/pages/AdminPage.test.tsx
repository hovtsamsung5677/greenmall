import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { AdminUser } from '@api/client';

const sessionState = vi.hoisted(() => ({
  user: {
    id: 'u-ads',
    email: 'ads@greenmall.local',
    fullName: 'Менеджер рекламы',
    role: 'ADS_MANAGER',
  } as AdminUser,
}));

vi.mock('@hooks/useAdminSession', () => ({
  useAdminSession: () => ({
    user: sessionState.user,
    loading: false,
    setLoading: vi.fn(),
    email: '',
    setEmail: vi.fn(),
    password: '',
    setPassword: vi.fn(),
    error: null,
    loginLoading: false,
    handleLogin: vi.fn(),
    logout: vi.fn(),
  }),
}));

import AdminPage from './AdminPage';

function renderAdminPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <AdminPage />
    </QueryClientProvider>,
  );
}

describe('AdminPage role visibility', () => {
  beforeEach(() => {
    sessionState.user = {
      id: 'u-ads',
      email: 'ads@greenmall.local',
      fullName: 'Менеджер рекламы',
      role: 'ADS_MANAGER',
    };
  });

  afterEach(() => {
    cleanup();
    window.history.replaceState({}, '', '/');
  });

  it('hides inaccessible tabs and shows a large 403 on direct access', () => {
    window.history.replaceState({}, '', '/admin/shop');
    renderAdminPage();

    expect(screen.getByRole('button', { name: /Баннеры/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Акции/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Аналитика/ })).toBeInTheDocument();

    expect(screen.queryByRole('button', { name: /Магазины/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Категории/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Арендаторы/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Маршруты/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Иконки на карте/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Настройки/ })).not.toBeInTheDocument();

    expect(screen.getByText('403')).toBeInTheDocument();
    expect(screen.getByText('Недостаточно прав')).toBeInTheDocument();
  });

  it('hides catalog and settings tabs from analytics viewer', () => {
    sessionState.user = {
      id: 'u-viewer',
      email: 'viewer@greenmall.local',
      fullName: 'Аналитик',
      role: 'ANALYTICS_VIEWER',
    };
    window.history.replaceState({}, '', '/admin/promotions');
    renderAdminPage();

    expect(screen.getByRole('button', { name: /Аналитика/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Акции/ })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Баннеры/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Настройки/ })).not.toBeInTheDocument();
  });
});
