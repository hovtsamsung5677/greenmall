import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import React from 'react';
import type { AdminUser } from '@api/client';
import SettingsTab from './SettingsTab';
import {
  createAdminUser,
  deleteAdminUser,
  fetchAdminRoles,
  fetchAdminUsers,
  type AdminRole,
  type AdminUserRecord,
} from '@api/usersAdmin';
import {
  fetchEscalatorSchedule,
  updateEscalatorSchedule,
} from '@api/escalatorSchedule';
import { fetchAllRouteNodes } from '@api/routeNodes';
import {
  deleteStoredBackup,
  downloadBackup,
  downloadStoredBackup,
  fetchBackupInfo,
  fetchStoredBackups,
  runBackupNow,
  updateBackupSettings,
} from '@api/backups';
import { fetchAuditLogs } from '@api/auditLogs';

vi.mock('@api/usersAdmin', () => ({
  fetchAdminUsers: vi.fn(),
  fetchAdminRoles: vi.fn(),
  createAdminUser: vi.fn(),
  deleteAdminUser: vi.fn(),
  roleLabel: (name: string) => name,
}));

vi.mock('@api/escalatorSchedule', () => ({
  ESCALATOR_SCHEDULE_KEY: ['admin', 'escalator-schedule'],
  ISO_WEEKDAYS: [
    { value: 1, short: 'Пн', label: 'Понедельник' },
    { value: 2, short: 'Вт', label: 'Вторник' },
    { value: 3, short: 'Ср', label: 'Среда' },
    { value: 4, short: 'Чт', label: 'Четверг' },
    { value: 5, short: 'Пт', label: 'Пятница' },
    { value: 6, short: 'Сб', label: 'Суббота' },
    { value: 7, short: 'Вс', label: 'Воскресенье' },
  ],
  fetchEscalatorSchedule: vi.fn(),
  updateEscalatorSchedule: vi.fn(),
  weekdayShortLabel: (day: number) =>
    ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'][day - 1] ?? '',
}));

vi.mock('@api/routeTheme', () => ({
  routeThemeQuery: {
    queryKey: ['route-theme'],
    queryFn: async () => 'classic',
  },
  updateRouteTheme: vi.fn(),
}));

vi.mock('@api/routeNodes', () => ({
  fetchAllRouteNodes: vi.fn(),
}));

vi.mock('@api/backups', () => ({
  BACKUP_INFO_KEY: ['admin', 'backups', 'info'],
  STORED_BACKUPS_KEY: ['admin', 'backups', 'stored'],
  fetchBackupInfo: vi.fn(),
  fetchStoredBackups: vi.fn(),
  updateBackupSettings: vi.fn(),
  runBackupNow: vi.fn(),
  deleteStoredBackup: vi.fn(),
  downloadBackup: vi.fn(),
  downloadStoredBackup: vi.fn(),
}));

vi.mock('@api/auditLogs', () => ({
  AUDIT_LOGS_KEY: ['admin', 'audit-logs'],
  fetchAuditLogs: vi.fn(),
}));

const superAdmin: AdminUser = {
  id: 'u-self',
  email: 'admin@greenmall.local',
  fullName: 'Главный администратор',
  role: 'SUPER_ADMIN',
};

const mallAdmin: AdminUser = {
  id: 'u-mall',
  email: 'mall@greenmall.local',
  fullName: 'Администратор ТЦ',
  role: 'MALL_ADMIN',
};

const roles: AdminRole[] = [
  {
    id: 'r1',
    name: 'MALL_ADMIN',
    description: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'r2',
    name: 'CONTENT_MANAGER',
    description: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
];

const users: AdminUserRecord[] = [
  {
    id: 'u-self',
    email: 'admin@greenmall.local',
    fullName: 'Главный администратор',
    phone: null,
    isActive: true,
    role: { id: 'r0', name: 'SUPER_ADMIN', description: null },
    lastLoginAt: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'u-1',
    email: 'manager@greenmall.local',
    fullName: 'Иван Петров',
    phone: '+79990000000',
    isActive: true,
    role: { id: 'r1', name: 'MALL_ADMIN', description: null },
    lastLoginAt: '2026-12-28T09:00:00.000Z',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
];

function renderTab(user: AdminUser = superAdmin) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <SettingsTab currentUser={user} floors={[]} />
    </QueryClientProvider>,
  );
}

afterEach(cleanup);

describe('SettingsTab', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(fetchAdminUsers).mockResolvedValue(users);
    vi.mocked(fetchAdminRoles).mockResolvedValue(roles);
    vi.mocked(createAdminUser).mockResolvedValue(users[1]);
    vi.mocked(deleteAdminUser).mockResolvedValue(users[1]);
    vi.mocked(fetchEscalatorSchedule).mockResolvedValue({
      reverseDays: [1],
      timezone: 'Europe/Moscow',
      todayWeekday: 1,
      reversedToday: true,
    });
    vi.mocked(updateEscalatorSchedule).mockResolvedValue({
      reverseDays: [1, 2],
      timezone: 'Europe/Moscow',
      todayWeekday: 1,
      reversedToday: true,
    });
    vi.mocked(fetchAllRouteNodes).mockResolvedValue([
      {
        id: 'n1',
        floorId: 'f1',
        type: 'ESCALATOR',
        name: 'Эскалатор 1',
        code: 'esc-1',
        direction: 'UP',
        x: 0,
        y: 0,
        z: null,
        rotationX: null,
        rotationY: null,
        rotationZ: null,
        scaleX: null,
        scaleY: null,
        scaleZ: null,
        mapObjectId: null,
        metadata: null,
        sortOrder: 0,
        isActive: true,
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
      },
    ]);
    vi.mocked(fetchBackupInfo).mockResolvedValue({
      databaseBackupAvailable: true,
      pgDumpVersion: 'pg_dump (PostgreSQL) 17.5',
      uploadsIncluded: true,
      backupDir: '/app/backups',
      settings: {
        autoEnabled: true,
        scheduleTime: '03:00',
        timezone: 'Europe/Moscow',
        retentionDays: 30,
      },
      lastRun: null,
      nextRunAt: '2026-12-29T00:00:00.000Z',
    });
    vi.mocked(fetchStoredBackups).mockResolvedValue([
      {
        filename: 'greenmall_backup_20261228_000000.tar.gz',
        size: 2048,
        createdAt: '2026-12-28T00:00:00.000Z',
        kind: 'full',
      },
    ]);
    vi.mocked(updateBackupSettings).mockResolvedValue({
      databaseBackupAvailable: true,
      pgDumpVersion: 'pg_dump (PostgreSQL) 17.5',
      uploadsIncluded: true,
      backupDir: '/app/backups',
      settings: {
        autoEnabled: true,
        scheduleTime: '04:30',
        timezone: 'Europe/Moscow',
        retentionDays: 14,
      },
      lastRun: null,
      nextRunAt: '2026-12-29T01:30:00.000Z',
    });
    vi.mocked(runBackupNow).mockResolvedValue({
      filename: 'greenmall_backup_20261228_010000.tar.gz',
      size: 4096,
      createdAt: '2026-12-28T01:00:00.000Z',
      kind: 'full',
    });
    vi.mocked(deleteStoredBackup).mockResolvedValue({ success: true });
    vi.mocked(downloadBackup).mockResolvedValue(undefined);
    vi.mocked(downloadStoredBackup).mockResolvedValue(undefined);
    vi.mocked(fetchAuditLogs).mockResolvedValue({
      items: [
        {
          id: 'a1',
          createdAt: '2026-12-28T10:00:00.000Z',
          actorId: 'u-1',
          actorEmail: 'admin@greenmall.local',
          actorRole: 'SUPER_ADMIN',
          action: 'UPDATE',
          entityType: 'STORE',
          entityId: 'store-1',
          method: 'PATCH',
          path: '/api/admin/stores/store-1',
          statusCode: 200,
          success: true,
          ip: '127.0.0.1',
          userAgent: 'vitest',
          summary: 'UPDATE STORE #store-1',
          metadata: { body: { name: 'Новое имя' } },
        },
      ],
      total: 1,
      page: 1,
      limit: 50,
    });
  });

  it('hides super-admin-only settings tabs for mall admin', async () => {
    renderTab(mallAdmin);
    expect(screen.queryByRole('tab', { name: 'Пользователи' })).not.toBeInTheDocument();
    expect(
      screen.queryByRole('tab', { name: 'Резервное копирование' }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Тема маршрутов' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Эскалаторы' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Журнал действий' })).toBeInTheDocument();
    expect(vi.mocked(fetchAdminUsers)).not.toHaveBeenCalled();
  });

  it('shows a 403 state for roles without settings access', () => {
    renderTab({
      id: 'u-content',
      email: 'content@greenmall.local',
      fullName: 'Контент-менеджер',
      role: 'CONTENT_MANAGER',
    });
    expect(screen.getByText('403')).toBeInTheDocument();
    expect(screen.getByText('Недостаточно прав')).toBeInTheDocument();
    expect(screen.queryByRole('tab')).not.toBeInTheDocument();
  });

  it('lists users, creates a user and deletes another user', async () => {
    renderTab(superAdmin);
    expect(await screen.findByText(/manager@greenmall\.local/)).toBeInTheDocument();
    expect(screen.getByText(/Главный администратор/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Добавить пользователя' }));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByText('Новый пользователь')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/Email/), {
      target: { value: 'new@greenmall.local' },
    });
    fireEvent.change(screen.getByLabelText(/Роль/), {
      target: { value: 'r2' },
    });
    fireEvent.change(screen.getByLabelText(/Пароль/), {
      target: { value: 'StrongPass123' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Создать пользователя' }));

    await waitFor(() => {
      expect(vi.mocked(createAdminUser)).toHaveBeenCalledWith({
        email: 'new@greenmall.local',
        password: 'StrongPass123',
        fullName: undefined,
        phone: undefined,
        roleId: 'r2',
        isActive: true,
      });
    });
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    const deleteButtons = screen.getAllByRole('button', { name: 'Удалить' });
    expect(deleteButtons[0]).toBeDisabled();
    fireEvent.click(deleteButtons[1]);
    expect(await screen.findByText('Удалить пользователя?')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Удалить пользователя' }));

    await waitFor(() => {
      expect(vi.mocked(deleteAdminUser)).toHaveBeenCalledWith('u-1');
    });
  });

  it('saves escalator reverse weekdays and shows today status', async () => {
    renderTab(superAdmin);
    fireEvent.click(screen.getByRole('tab', { name: 'Эскалаторы' }));

    expect(
      await screen.findByText(/эскалаторы работают в обратном направлении/),
    ).toBeInTheDocument();
    expect(await screen.findByText('Эскалатор 1')).toBeInTheDocument();
    expect(screen.getByText(/Сегодня: Вниз/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('checkbox', { name: 'Вт' }));
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить расписание' }));

    await waitFor(() => {
      expect(vi.mocked(updateEscalatorSchedule)).toHaveBeenCalledWith([1, 2]);
    });
  });

  it('downloads database and full backups for super admin', async () => {
    renderTab(superAdmin);
    fireEvent.click(screen.getByRole('tab', { name: 'Резервное копирование' }));

    expect(await screen.findByText(/pg_dump \(PostgreSQL\)/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Скачать резервную копию БД' }));
    await waitFor(() => {
      expect(vi.mocked(downloadBackup)).toHaveBeenCalledWith('database');
    });

    fireEvent.click(screen.getByRole('button', { name: 'Скачать БД и загрузки' }));
    await waitFor(() => {
      expect(vi.mocked(downloadBackup)).toHaveBeenCalledWith('full');
    });
  });

  it('configures automatic backups, runs a backup and lists stored copies', async () => {
    renderTab(superAdmin);
    fireEvent.click(screen.getByRole('tab', { name: 'Резервное копирование' }));

    expect(
      await screen.findByText('greenmall_backup_20261228_000000.tar.gz'),
    ).toBeInTheDocument();
    expect(screen.getByLabelText('Время запуска')).toHaveValue('03:00');

    fireEvent.change(screen.getByLabelText('Время запуска'), { target: { value: '04:30' } });
    fireEvent.change(screen.getByLabelText('Хранить, дней'), { target: { value: '14' } });
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить расписание' }));

    await waitFor(() => {
      expect(vi.mocked(updateBackupSettings)).toHaveBeenCalledWith({
        autoEnabled: true,
        scheduleTime: '04:30',
        retentionDays: 14,
      });
    });

    fireEvent.click(screen.getByRole('button', { name: 'Создать резервную копию сейчас' }));
    await waitFor(() => {
      expect(vi.mocked(runBackupNow)).toHaveBeenCalledWith('full');
    });

    const downloadButtons = screen.getAllByRole('button', { name: 'Скачать' });
    fireEvent.click(downloadButtons[0]);
    await waitFor(() => {
      expect(vi.mocked(downloadStoredBackup)).toHaveBeenCalledWith(
        'greenmall_backup_20261228_000000.tar.gz',
      );
    });

    fireEvent.click(screen.getByRole('button', { name: 'Удалить' }));
    expect(await screen.findByText('Удалить резервную копию?')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Удалить копию' }));
    await waitFor(() => {
      expect(vi.mocked(deleteStoredBackup)).toHaveBeenCalledWith(
        'greenmall_backup_20261228_000000.tar.gz',
      );
    });
  });

  it('shows administrator action journal with filters and details', async () => {
    renderTab(mallAdmin);
    fireEvent.click(screen.getByRole('tab', { name: 'Журнал действий' }));

    expect(await screen.findByText('admin@greenmall.local')).toBeInTheDocument();
    expect(
      screen.getByText((_content, element) =>
        element?.tagName === 'CODE' && element.textContent === 'PATCH /api/admin/stores/store-1',
      ),
    ).toBeInTheDocument();
    expect(screen.getByText('Изменение')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Подробнее' }));
    expect(await screen.findByText('Детали действия')).toBeInTheDocument();
    expect(screen.getByText(/Новое имя/)).toBeInTheDocument();
  });
});
