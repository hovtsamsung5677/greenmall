import React, { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { AdminUser } from '@api/client';
import { getApiErrorMessage } from '@api/client';
import type { ApiFloor } from '@api/types';
import {
  createAdminUser,
  deleteAdminUser,
  fetchAdminRoles,
  fetchAdminUsers,
  roleLabel,
  type AdminRole,
  type AdminUserRecord,
} from '@api/usersAdmin';
import {
  ESCALATOR_SCHEDULE_KEY,
  ISO_WEEKDAYS,
  fetchEscalatorSchedule,
  updateEscalatorSchedule,
  weekdayShortLabel,
  type EscalatorScheduleResponse,
  type IsoWeekday,
} from '@api/escalatorSchedule';
import { routeThemeQuery, updateRouteTheme, type RouteTheme } from '@api/routeTheme';
import { fetchAllRouteNodes } from '@api/routeNodes';
import type { ApiRouteDirection, ApiRouteNode } from '@api/types';
import {
  BACKUP_INFO_KEY,
  STORED_BACKUPS_KEY,
  deleteStoredBackup,
  downloadBackup,
  downloadStoredBackup,
  fetchBackupInfo,
  fetchStoredBackups,
  runBackupNow,
  updateBackupSettings,
  type BackupKind,
  type BackupSettings,
  type StoredBackup,
} from '@api/backups';
import {
  AUDIT_LOGS_KEY,
  fetchAuditLogs,
  type AuditLogItem,
} from '@api/auditLogs';
import DeleteConfirmModal from '@components/admin/DeleteConfirmModal';
import Modal from '@components/admin/Modal';
import ForbiddenState from '@components/admin/ForbiddenState';
import { canAccessSettingsSubTab } from '@utils/adminPermissions';
import styles from '@styles/AdminPage.module.css';

type SettingsSubTab = 'users' | 'theme' | 'escalators' | 'backup' | 'audit';

const SUB_TABS: Array<{ id: SettingsSubTab; label: string }> = [
  { id: 'users', label: 'Пользователи' },
  { id: 'theme', label: 'Тема маршрутов' },
  { id: 'escalators', label: 'Эскалаторы' },
  { id: 'backup', label: 'Резервное копирование' },
  { id: 'audit', label: 'Журнал действий' },
];

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const ROLE_ORDER = ['SUPER_ADMIN', 'MALL_ADMIN', 'CONTENT_MANAGER', 'ADS_MANAGER', 'ANALYTICS_VIEWER'];

const DIRECTION_LABELS: Record<ApiRouteDirection, string> = {
  UP: 'Вверх',
  DOWN: 'Вниз',
  BOTH: 'В обе стороны',
};

function isSuperAdmin(user: AdminUser): boolean {
  return user.role === 'SUPER_ADMIN';
}

function canEditThemeAndEscalators(user: AdminUser): boolean {
  return user.role === 'SUPER_ADMIN' || user.role === 'MALL_ADMIN';
}

function canViewEscalatorNodes(user: AdminUser): boolean {
  return (
    user.role === 'SUPER_ADMIN' ||
    user.role === 'MALL_ADMIN' ||
    user.role === 'CONTENT_MANAGER'
  );
}

function formatDateTime(value: string | null): string {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('ru-RU', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

function sortDays(days: IsoWeekday[]): IsoWeekday[] {
  return [...new Set(days)].sort((a, b) => a - b);
}

function reverseDirection(direction: ApiRouteDirection): ApiRouteDirection {
  if (direction === 'UP') return 'DOWN';
  if (direction === 'DOWN') return 'UP';
  return direction;
}

function roleToneClass(roleName: string): string {
  switch (roleName) {
    case 'SUPER_ADMIN':
      return styles.settingsRoleSuper;
    case 'MALL_ADMIN':
      return styles.settingsRoleMall;
    case 'CONTENT_MANAGER':
      return styles.settingsRoleContent;
    case 'ADS_MANAGER':
      return styles.settingsRoleAds;
    case 'ANALYTICS_VIEWER':
      return styles.settingsRoleAnalytics;
    default:
      return '';
  }
}

function SectionHeader({
  title,
  subtitle,
  action,
}: {
  title: string;
  subtitle?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className={styles.panelHeader}>
      <div className={styles.panelHeaderText}>
        <h2 className={styles.panelTitle}>{title}</h2>
        {subtitle ? <span className={styles.panelSubtitle}>{subtitle}</span> : null}
      </div>
      {action ? <div className={styles.settingsSectionAction}>{action}</div> : null}
    </div>
  );
}

interface UserFormState {
  email: string;
  fullName: string;
  phone: string;
  roleId: string;
  password: string;
}

const EMPTY_USER_FORM: UserFormState = {
  email: '',
  fullName: '',
  phone: '',
  roleId: '',
  password: '',
};

function UsersSection({
  currentUser,
  refreshKey,
}: {
  currentUser: AdminUser;
  refreshKey: number;
}) {
  const superAdmin = isSuperAdmin(currentUser);
  const [users, setUsers] = useState<AdminUserRecord[]>([]);
  const [roles, setRoles] = useState<AdminRole[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [form, setForm] = useState<UserFormState>(EMPTY_USER_FORM);
  const [createOpen, setCreateOpen] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<AdminUserRecord | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [listError, setListError] = useState<string | null>(null);

  const load = React.useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const [usersList, rolesList] = await Promise.all([fetchAdminUsers(), fetchAdminRoles()]);
      setUsers(usersList);
      setRoles(rolesList);
      setForm((prev) => {
        if (prev.roleId && rolesList.some((role) => role.id === prev.roleId)) return prev;
        const sortedRoles = [...rolesList].sort(
          (a, b) => ROLE_ORDER.indexOf(a.name) - ROLE_ORDER.indexOf(b.name),
        );
        return { ...prev, roleId: sortedRoles[0]?.id ?? '' };
      });
    } catch (error) {
      setLoadError(getApiErrorMessage(error, 'Не удалось загрузить пользователей'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!superAdmin) {
      setLoading(false);
      return;
    }
    void load();
  }, [superAdmin, load, refreshKey]);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(null), 3500);
    return () => window.clearTimeout(timer);
  }, [notice]);

  const sortedRoles = useMemo(
    () =>
      [...roles].sort((a, b) => {
        const ai = ROLE_ORDER.indexOf(a.name);
        const bi = ROLE_ORDER.indexOf(b.name);
        return (ai === -1 ? 99 : ai) - (bi === -1 ? 99 : bi);
      }),
    [roles],
  );

  function clearFieldError(field: string) {
    setFieldErrors((prev) => {
      if (!prev[field]) return prev;
      const next = { ...prev };
      delete next[field];
      return next;
    });
  }

  function validateForm(): boolean {
    const errors: Record<string, string> = {};
    const email = form.email.trim();
    const fullName = form.fullName.trim();
    const phone = form.phone.trim();
    const password = form.password;

    if (!email) errors.email = 'Введите email пользователя';
    else if (!EMAIL_REGEX.test(email)) errors.email = 'Укажите корректный email';
    else if (email.length > 190) errors.email = 'Email не должен превышать 190 символов';

    if (!form.roleId) errors.roleId = 'Выберите роль';

    if (!password) errors.password = 'Введите пароль';
    else if (password.length < 8) errors.password = 'Пароль должен быть не короче 8 символов';

    if (fullName.length > 120) errors.fullName = 'Имя не должно превышать 120 символов';
    if (phone.length > 32) errors.phone = 'Телефон не должен превышать 32 символа';

    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  }

  async function handleCreate(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);
    setNotice(null);
    if (!validateForm()) return;

    setSubmitting(true);
    try {
      const created = await createAdminUser({
        email: form.email.trim(),
        password: form.password,
        fullName: form.fullName.trim() || undefined,
        phone: form.phone.trim() || undefined,
        roleId: form.roleId,
        isActive: true,
      });
      setForm((prev) => ({ ...EMPTY_USER_FORM, roleId: prev.roleId }));
      setFieldErrors({});
      setFormError(null);
      setCreateOpen(false);
      setNotice(`Пользователь ${created.email} создан`);
      await load();
    } catch (error) {
      setFormError(getApiErrorMessage(error, 'Не удалось создать пользователя'));
    } finally {
      setSubmitting(false);
    }
  }

  async function handleConfirmDelete() {
    if (!deleteTarget) return;
    setDeleteBusy(true);
    setListError(null);
    try {
      await deleteAdminUser(deleteTarget.id);
      setNotice(`Пользователь ${deleteTarget.email} удалён`);
      setDeleteTarget(null);
      await load();
    } catch (error) {
      setListError(getApiErrorMessage(error, 'Не удалось удалить пользователя'));
      setDeleteTarget(null);
    } finally {
      setDeleteBusy(false);
    }
  }

  function openCreate() {
    setForm({ ...EMPTY_USER_FORM, roleId: sortedRoles[0]?.id ?? '' });
    setFieldErrors({});
    setFormError(null);
    setCreateOpen(true);
  }

  function closeCreate() {
    if (submitting) return;
    setCreateOpen(false);
    setForm(EMPTY_USER_FORM);
    setFieldErrors({});
    setFormError(null);
  }

  if (!superAdmin) {
    return (
      <section className={styles.panel}>
        <SectionHeader
          title="Пользователи"
          subtitle="Управление учётными записями администраторов"
        />
        <p className={styles.hint}>
          Раздел доступен только супер-администратору. Обратитесь к нему для создания или удаления
          учётной записи.
        </p>
      </section>
    );
  }

  return (
    <div className={styles.settingsStack}>
      <section className={styles.panel}>
        <SectionHeader
          title="Пользователи"
          subtitle={`Всего учётных записей: ${users.length}`}
          action={
            <button
              type="button"
              className={styles.primaryBtn}
              onClick={openCreate}
              disabled={loading}
            >
              Добавить пользователя
            </button>
          }
        />
        {notice ? <p className={styles.notice} role="status">{notice}</p> : null}
        {loadError ? <p className={styles.error} role="alert">{loadError}</p> : null}
        {listError ? <p className={styles.error} role="alert">{listError}</p> : null}
        {loading ? (
          <p className={styles.empty}>Загрузка пользователей…</p>
        ) : users.length === 0 ? (
          <p className={styles.empty}>Пользователи ещё не созданы.</p>
        ) : (
          <div className={styles.settingsList}>
            {users.map((item) => {
              const isSelf = item.id === currentUser.id;
              return (
                <div className={styles.settingsListItem} key={item.id}>
                  <div className={styles.settingsListMain}>
                    <div className={styles.settingsListTitleRow}>
                      <strong className={styles.settingsListTitle}>
                        {item.fullName || item.email}
                      </strong>
                      {isSelf ? <span className={styles.settingsSelfTag}>это вы</span> : null}
                      <span
                        className={`${styles.settingsRoleBadge} ${roleToneClass(item.role.name)}`}
                      >
                        {roleLabel(item.role.name)}
                      </span>
                    </div>
                    <span className={styles.settingsListMeta}>
                      {item.email}
                      {item.phone ? ` · ${item.phone}` : ''}
                    </span>
                    <span className={styles.settingsListMeta}>
                      Последний вход: {formatDateTime(item.lastLoginAt)}
                    </span>
                  </div>
                  <div className={styles.settingsListSide}>
                    <span
                      className={`${styles.settingsStatus} ${
                        item.isActive ? styles.settingsStatusActive : styles.settingsStatusMuted
                      }`}
                    >
                      {item.isActive ? 'Активен' : 'Отключён'}
                    </span>
                    <button
                      type="button"
                      className={styles.dangerBtn}
                      onClick={() => setDeleteTarget(item)}
                      disabled={isSelf || deleteBusy}
                      title={
                        isSelf
                          ? 'Нельзя удалить собственную учётную запись'
                          : `Удалить ${item.email}`
                      }
                    >
                      Удалить
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      <Modal
        open={createOpen}
        title="Новый пользователь"
        subtitle="Учётная запись для входа в панель управления"
        onClose={closeCreate}
        labelledBy="user-create-modal-title"
        error={formError}
        footer={
          <>
            <button
              className={styles.ghostBtn}
              type="button"
              onClick={closeCreate}
              disabled={submitting}
            >
              Отмена
            </button>
            <button
              className={styles.primaryBtn}
              type="submit"
              form="create-user-form"
              disabled={submitting || loading}
            >
              {submitting ? 'Создание…' : 'Создать пользователя'}
            </button>
          </>
        }
      >
        <form id="create-user-form" className={styles.form} onSubmit={handleCreate} noValidate>
          <label className={styles.field}>
            <span className={styles.label}>
              Email <span className={styles.requiredMark}>*</span>
            </span>
            <input
              className={styles.input}
              type="email"
              value={form.email}
              onChange={(e) => {
                clearFieldError('email');
                setForm((prev) => ({ ...prev, email: e.target.value }));
              }}
              aria-invalid={Boolean(fieldErrors.email)}
              autoComplete="off"
              placeholder="manager@greenmall.local"
            />
            {fieldErrors.email ? <span className={styles.fieldError}>{fieldErrors.email}</span> : null}
          </label>
          <label className={styles.field}>
            <span className={styles.label}>
              Роль <span className={styles.requiredMark}>*</span>
            </span>
            <select
              className={styles.input}
              value={form.roleId}
              onChange={(e) => {
                clearFieldError('roleId');
                setForm((prev) => ({ ...prev, roleId: e.target.value }));
              }}
              aria-invalid={Boolean(fieldErrors.roleId)}
            >
              {sortedRoles.length === 0 ? <option value="">Загрузка ролей…</option> : null}
              {sortedRoles.map((role) => (
                <option key={role.id} value={role.id}>
                  {roleLabel(role.name)} ({role.name})
                </option>
              ))}
            </select>
            {fieldErrors.roleId ? <span className={styles.fieldError}>{fieldErrors.roleId}</span> : null}
          </label>
          <label className={styles.field}>
            <span className={styles.label}>ФИО</span>
            <input
              className={styles.input}
              type="text"
              value={form.fullName}
              onChange={(e) => {
                clearFieldError('fullName');
                setForm((prev) => ({ ...prev, fullName: e.target.value }));
              }}
              aria-invalid={Boolean(fieldErrors.fullName)}
              maxLength={120}
              autoComplete="off"
              placeholder="Иван Петров"
            />
            {fieldErrors.fullName ? (
              <span className={styles.fieldError}>{fieldErrors.fullName}</span>
            ) : null}
          </label>
          <label className={styles.field}>
            <span className={styles.label}>Телефон</span>
            <input
              className={styles.input}
              type="tel"
              value={form.phone}
              onChange={(e) => {
                clearFieldError('phone');
                setForm((prev) => ({ ...prev, phone: e.target.value }));
              }}
              aria-invalid={Boolean(fieldErrors.phone)}
              maxLength={32}
              autoComplete="off"
              placeholder="+7 999 000-00-00"
            />
            {fieldErrors.phone ? <span className={styles.fieldError}>{fieldErrors.phone}</span> : null}
          </label>
          <label className={styles.field}>
            <span className={styles.label}>
              Пароль <span className={styles.requiredMark}>*</span>
            </span>
            <input
              className={styles.input}
              type="password"
              value={form.password}
              onChange={(e) => {
                clearFieldError('password');
                setForm((prev) => ({ ...prev, password: e.target.value }));
              }}
              aria-invalid={Boolean(fieldErrors.password)}
              autoComplete="new-password"
              placeholder="Не менее 8 символов"
            />
            {fieldErrors.password ? (
              <span className={styles.fieldError}>{fieldErrors.password}</span>
            ) : null}
          </label>
          <p className={`${styles.hint} ${styles.fullWidth}`}>
            Пароль можно передать сотруднику после создания учётной записи.
          </p>
        </form>
      </Modal>

      <DeleteConfirmModal
        open={Boolean(deleteTarget)}
        title="Удалить пользователя?"
        message={
          deleteTarget
            ? `Учётная запись ${deleteTarget.email} будет удалена без возможности восстановления.`
            : ''
        }
        confirmLabel="Удалить пользователя"
        busy={deleteBusy}
        onCancel={() => {
          if (!deleteBusy) setDeleteTarget(null);
        }}
        onConfirm={() => void handleConfirmDelete()}
      />
    </div>
  );
}

function RouteThemeSection({ currentUser }: { currentUser: AdminUser }) {
  const queryClient = useQueryClient();
  const canEdit = canEditThemeAndEscalators(currentUser);
  const [notice, setNotice] = useState<string | null>(null);
  const themeQuery = useQuery(routeThemeQuery);
  const themeMutation = useMutation({
    mutationFn: updateRouteTheme,
    onSuccess: async (theme) => {
      await queryClient.cancelQueries({ queryKey: routeThemeQuery.queryKey });
      queryClient.setQueryData(routeThemeQuery.queryKey, theme);
      setNotice(`Стилистика сохранена: ${theme === 'classic' ? 'Обычная' : 'Новогодняя'}`);
    },
  });

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(null), 3500);
    return () => window.clearTimeout(timer);
  }, [notice]);

  const currentTheme: RouteTheme | '' = themeMutation.isPending
    ? themeMutation.variables
    : themeQuery.data ?? '';

  const options: Array<{ value: RouteTheme; title: string; description: string }> = [
    {
      value: 'classic',
      title: 'Обычная',
      description: 'Стандартное оформление карты и маршрутов для всех устройств.',
    },
    {
      value: 'holiday',
      title: 'Новогодняя',
      description: 'Праздничная стилистика карты и маршрутов для всех устройств.',
    },
  ];

  const currentThemeLabel =
    themeQuery.data === 'classic' ? 'Обычная' : themeQuery.data === 'holiday' ? 'Новогодняя' : null;

  return (
    <section className={`${styles.panel} ${styles.settingsNarrowPanel}`}>
      <SectionHeader
        title="Стилистика маршрутов"
        subtitle="Общая настройка карты и маршрутов для всех устройств"
        action={
          currentThemeLabel ? (
            <span className={styles.settingsStatusActiveBadge}>
              Текущая: {currentThemeLabel}
            </span>
          ) : undefined
        }
      />

      {notice ? <p className={styles.notice} role="status">{notice}</p> : null}
      {!canEdit ? (
        <p className={styles.settingsInfoNote}>
          Изменять стилистику могут супер-администратор и администратор ТЦ.
        </p>
      ) : null}
      {themeQuery.isError ? (
        <div className={styles.actions}>
          <p className={styles.error} role="alert">
            Не удалось загрузить текущую стилистику.
          </p>
          <button
            type="button"
            className={styles.smallBtn}
            onClick={() => void themeQuery.refetch()}
          >
            Повторить загрузку
          </button>
        </div>
      ) : themeQuery.isLoading || themeMutation.isPending ? (
        <p className={styles.hint} role="status">
          {themeMutation.isPending ? 'Сохранение…' : 'Загрузка настроек…'}
        </p>
      ) : (
        <div className={styles.themeOptions} role="radiogroup" aria-label="Стилистика маршрутов">
          {options.map((option) => {
            const checked = currentTheme === option.value;
            const disabled =
              !canEdit || !themeQuery.data || themeMutation.isPending || themeQuery.isError;
            return (
              <button
                key={option.value}
                type="button"
                role="radio"
                aria-checked={checked}
                disabled={disabled}
                className={`${styles.themeButton} ${checked ? styles.themeButtonActive : ''}`}
                onClick={() => themeMutation.mutate(option.value)}
              >
                <span className={styles.themeButtonText}>
                  <strong>{option.title}</strong>
                  <span>{option.description}</span>
                </span>
                <span className={styles.themeButtonState}>
                  {checked ? 'Выбрано' : 'Выбрать'}
                </span>
              </button>
            );
          })}
        </div>
      )}
      <p className={styles.settingsInfoNote}>
        Стилистика применяется к карте и построению маршрутов на всех панелях и в мобильной версии.
      </p>
      {themeMutation.isError ? (
        <p className={styles.error} role="alert">
          Не удалось сохранить стилистику. Повторите выбор.
        </p>
      ) : null}
    </section>
  );
}

function EscalatorsSection({ currentUser, floors }: { currentUser: AdminUser; floors: ApiFloor[] }) {
  const queryClient = useQueryClient();
  const canEdit = canEditThemeAndEscalators(currentUser);
  const canViewNodes = canViewEscalatorNodes(currentUser);
  const [selectedDays, setSelectedDays] = useState<IsoWeekday[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);

  const scheduleQuery = useQuery({
    queryKey: ESCALATOR_SCHEDULE_KEY,
    queryFn: fetchEscalatorSchedule,
    refetchOnWindowFocus: false,
  });
  const nodesQuery = useQuery({
    queryKey: ['admin', 'escalators', 'nodes'],
    queryFn: () => fetchAllRouteNodes(['ESCALATOR']),
    enabled: canViewNodes,
    staleTime: 30_000,
  });

  useEffect(() => {
    if (!scheduleQuery.data) return;
    setSelectedDays(sortDays(scheduleQuery.data.reverseDays as IsoWeekday[]));
  }, [scheduleQuery.data]);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(null), 3500);
    return () => window.clearTimeout(timer);
  }, [notice]);

  const savedDays = useMemo(
    () => sortDays((scheduleQuery.data?.reverseDays ?? []) as IsoWeekday[]),
    [scheduleQuery.data],
  );
  const dirty =
    selectedDays.length !== savedDays.length ||
    selectedDays.some((day, index) => day !== savedDays[index]);

  const mutation = useMutation({
    mutationFn: (days: IsoWeekday[]) => updateEscalatorSchedule(days),
    onSuccess: (data) => {
      queryClient.setQueryData<EscalatorScheduleResponse>(ESCALATOR_SCHEDULE_KEY, data);
      setSaveError(null);
      setNotice(
        data.reverseDays.length === 0
          ? 'Реверс эскалаторов отключён'
          : `Расписание сохранено: ${data.reverseDays
              .map((day) => weekdayShortLabel(day))
              .join(', ')}`,
      );
    },
    onError: (error) => {
      setSaveError(getApiErrorMessage(error, 'Не удалось сохранить расписание эскалаторов'));
    },
  });

  function toggleDay(day: IsoWeekday) {
    if (!canEdit) return;
    setSaveError(null);
    setSelectedDays((prev) =>
      prev.includes(day) ? prev.filter((item) => item !== day) : sortDays([...prev, day]),
    );
  }

  function handleSave() {
    setSaveError(null);
    setNotice(null);
    mutation.mutate(sortDays(selectedDays));
  }

  const floorById = useMemo(() => new Map(floors.map((floor) => [floor.id, floor])), [floors]);
  const escalatorNodes = nodesQuery.data ?? [];
  const reversedToday = scheduleQuery.data?.reversedToday ?? false;
  const todayWeekday = scheduleQuery.data?.todayWeekday;

  return (
    <div className={`${styles.settingsStack} ${styles.escalatorsLayout}`}>
      <section className={styles.panel}>
        <SectionHeader
          title="Реверс эскалаторов по дням недели"
          subtitle="В выбранные дни направление эскалаторов меняется на противоположное"
          action={
            scheduleQuery.data ? (
              <span
                className={
                  reversedToday
                    ? styles.settingsDirBadgeReversed
                    : styles.settingsDirBadge
                }
              >
                {reversedToday ? 'Сегодня реверс' : 'Сегодня обычный режим'}
              </span>
            ) : undefined
          }
        />

        {notice ? <p className={styles.notice} role="status">{notice}</p> : null}
        {saveError ? <p className={styles.error} role="alert">{saveError}</p> : null}
        {scheduleQuery.isError ? (
          <div className={styles.actions}>
            <p className={styles.error} role="alert">
              Не удалось загрузить расписание эскалаторов.
            </p>
            <button
              type="button"
              className={styles.smallBtn}
              onClick={() => void scheduleQuery.refetch()}
            >
              Повторить загрузку
            </button>
          </div>
        ) : scheduleQuery.isLoading ? (
          <p className={styles.hint} role="status">Загрузка расписания…</p>
        ) : (
          <>
            <div className={styles.escalatorOverview}>
              <div className={styles.backupStat}>
                <span className={styles.backupStatLabel}>
                  Сегодня{todayWeekday ? ` (${weekdayShortLabel(todayWeekday)})` : ''}
                </span>
                <strong className={styles.backupStatValue}>
                  {reversedToday
                    ? 'эскалаторы работают в обратном направлении'
                    : 'обычное направление'}
                </strong>
              </div>
              <div className={styles.backupStat}>
                <span className={styles.backupStatLabel}>В расписании</span>
                <strong className={styles.backupStatValue}>
                  {selectedDays.length === 0
                    ? 'Реверс выключен'
                    : `Выбрано дней: ${selectedDays.length}`}
                </strong>
              </div>
            </div>

            <div className={styles.weekdayGrid} role="group" aria-label="Дни недели">
              {ISO_WEEKDAYS.map((day) => {
                const checked = selectedDays.includes(day.value);
                const isToday = todayWeekday === day.value;
                return (
                  <label
                    key={day.value}
                    className={`${styles.weekdayOption} ${
                      checked ? styles.weekdayOptionActive : ''
                    }`}
                    title={day.label}
                  >
                    <input
                      type="checkbox"
                      aria-label={day.short}
                      checked={checked}
                      disabled={!canEdit || mutation.isPending}
                      onChange={() => toggleDay(day.value)}
                    />
                    <span>{day.short}</span>
                    {isToday ? <span className={styles.weekdayTodayTag}>сегодня</span> : null}
                  </label>
                );
              })}
            </div>

            <p className={styles.settingsInfoNote}>
              Отметьте дни, когда эскалаторы с направлением «Вверх» или «Вниз» должны работать
              в обратную сторону. Направление «В обе стороны» не меняется. Настройка применяется
              к маршрутам и иконкам эскалаторов на карте.
            </p>

            {!canEdit ? (
              <p className={styles.hint}>
                Изменять расписание могут супер-администратор и администратор ТЦ.
              </p>
            ) : null}
            <div className={styles.actions}>
              <button
                type="button"
                className={styles.primaryBtn}
                onClick={handleSave}
                disabled={!canEdit || !dirty || mutation.isPending}
              >
                {mutation.isPending ? 'Сохранение…' : 'Сохранить расписание'}
              </button>
              {dirty && canEdit ? (
                <button
                  type="button"
                  className={styles.smallBtn}
                  onClick={() => setSelectedDays(savedDays)}
                  disabled={mutation.isPending}
                >
                  Отменить изменения
                </button>
              ) : null}
              {dirty && canEdit ? (
                <span className={styles.dirtyHint}>Есть несохранённые изменения</span>
              ) : null}
            </div>
          </>
        )}
      </section>

      {canViewNodes ? (
        <section className={styles.panel}>
          <SectionHeader
            title="Эскалаторы в маршрутах"
            subtitle="Базовое направление задаётся в редакторе маршрутов"
            action={
              escalatorNodes.length > 0 ? (
                <span className={styles.settingsRoleBadge}>
                  Узлов: {escalatorNodes.length}
                </span>
              ) : undefined
            }
          />
          {nodesQuery.isLoading ? (
            <p className={styles.empty}>Загрузка эскалаторов…</p>
          ) : nodesQuery.isError ? (
            <p className={styles.error} role="alert">
              Не удалось загрузить список эскалаторов.
            </p>
          ) : escalatorNodes.length === 0 ? (
            <p className={styles.empty}>В маршрутах пока нет узлов-эскалаторов.</p>
          ) : (
            <div className={styles.settingsList}>
              {escalatorNodes.map((node: ApiRouteNode) => {
                const floor = floorById.get(node.floorId);
                const effective = reversedToday
                  ? reverseDirection(node.direction)
                  : node.direction;
                const changed = effective !== node.direction;
                return (
                  <div className={styles.settingsListItem} key={node.id}>
                    <div className={styles.settingsListMain}>
                      <strong className={styles.settingsListTitle}>
                        {node.name || node.code || 'Эскалатор'}
                      </strong>
                      <span className={styles.settingsListMeta}>
                        {floor ? `Этаж ${floor.number} — ${floor.name}` : 'Этаж не указан'}
                        {node.code ? ` · код ${node.code}` : ''}
                        {!node.isActive ? ' · неактивен' : ''}
                      </span>
                      <span className={styles.settingsListMeta}>
                        Базово: {DIRECTION_LABELS[node.direction]}
                      </span>
                    </div>
                    <div className={styles.settingsListSide}>
                      <span
                        className={`${styles.settingsDirBadge} ${
                          changed ? styles.settingsDirBadgeReversed : ''
                        }`}
                      >
                        Сегодня: {DIRECTION_LABELS[effective]}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      ) : null}
    </div>
  );
}

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '—';
  if (bytes < 1024) return `${bytes} Б`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} КБ`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} МБ`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} ГБ`;
}

function BackupSection({ currentUser }: { currentUser: AdminUser }) {
  const queryClient = useQueryClient();
  const superAdmin = isSuperAdmin(currentUser);
  const [downloading, setDownloading] = useState<BackupKind | null>(null);
  const [storedAction, setStoredAction] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<StoredBackup | null>(null);
  const [autoEnabled, setAutoEnabled] = useState(true);
  const [scheduleTime, setScheduleTime] = useState('03:00');
  const [retentionDays, setRetentionDays] = useState('30');

  const infoQuery = useQuery({
    queryKey: BACKUP_INFO_KEY,
    queryFn: fetchBackupInfo,
    enabled: superAdmin,
    refetchOnWindowFocus: false,
  });

  const storedQuery = useQuery({
    queryKey: STORED_BACKUPS_KEY,
    queryFn: fetchStoredBackups,
    enabled: superAdmin,
    refetchOnWindowFocus: false,
  });

  useEffect(() => {
    const settings = infoQuery.data?.settings;
    if (!settings) return;
    setAutoEnabled(settings.autoEnabled);
    setScheduleTime(settings.scheduleTime);
    setRetentionDays(String(settings.retentionDays));
  }, [infoQuery.data?.settings]);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(null), 3500);
    return () => window.clearTimeout(timer);
  }, [notice]);

  const invalidateBackups = () => {
    void queryClient.invalidateQueries({ queryKey: ['admin', 'backups'] });
  };

  const settingsMutation = useMutation({
    mutationFn: (
      input: Partial<Pick<BackupSettings, 'autoEnabled' | 'scheduleTime' | 'retentionDays'>>,
    ) => updateBackupSettings(input),
    onSuccess: (data) => {
      setError(null);
      queryClient.setQueryData(BACKUP_INFO_KEY, data);
      setNotice('Настройки резервного копирования сохранены');
    },
    onError: (err) => {
      setNotice(null);
      setError(getApiErrorMessage(err, 'Не удалось сохранить настройки резервного копирования'));
    },
  });

  const runMutation = useMutation({
    mutationFn: () => runBackupNow('full'),
    onSuccess: (backup) => {
      setError(null);
      setNotice(`Резервная копия ${backup.filename} создана на сервере`);
      invalidateBackups();
    },
    onError: (err) => {
      setNotice(null);
      setError(getApiErrorMessage(err, 'Не удалось создать резервную копию'));
      invalidateBackups();
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (filename: string) => deleteStoredBackup(filename),
    onSuccess: () => {
      setDeleteTarget(null);
      setError(null);
      setNotice('Резервная копия удалена');
      invalidateBackups();
    },
    onError: (err) => {
      setDeleteTarget(null);
      setNotice(null);
      setError(getApiErrorMessage(err, 'Не удалось удалить резервную копию'));
    },
  });

  async function handleDownload(kind: BackupKind) {
    setError(null);
    setNotice(null);
    setDownloading(kind);
    try {
      await downloadBackup(kind);
      setNotice(
        kind === 'database'
          ? 'Резервная копия базы данных скачана'
          : 'Полная резервная копия скачана',
      );
    } catch (err) {
      setError(getApiErrorMessage(err, 'Не удалось создать резервную копию'));
    } finally {
      setDownloading(null);
    }
  }

  async function handleDownloadStored(filename: string) {
    setError(null);
    setNotice(null);
    setStoredAction(`download:${filename}`);
    try {
      await downloadStoredBackup(filename);
      setNotice(`Файл ${filename} скачан`);
    } catch (err) {
      setError(getApiErrorMessage(err, 'Не удалось скачать резервную копию'));
    } finally {
      setStoredAction(null);
    }
  }

  function handleSaveSchedule() {
    setError(null);
    setNotice(null);
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(scheduleTime)) {
      setError('Укажите время в формате ЧЧ:ММ');
      return;
    }
    const days = Number(retentionDays);
    if (!Number.isInteger(days) || days < 1 || days > 3650) {
      setError('Срок хранения должен быть целым числом от 1 до 3650 дней');
      return;
    }
    settingsMutation.mutate({ autoEnabled, scheduleTime, retentionDays: days });
  }

  if (!superAdmin) {
    return (
      <section className={styles.panel}>
        <SectionHeader
          title="Резервное копирование"
          subtitle="База данных и загруженные файлы"
        />
        <p className={styles.hint}>
          Создавать и скачивать резервные копии может только супер-администратор.
        </p>
      </section>
    );
  }

  const info = infoQuery.data;
  const backupUnavailable = info ? !info.databaseBackupAvailable : false;
  const busy =
    downloading !== null ||
    storedAction !== null ||
    runMutation.isPending ||
    deleteMutation.isPending;
  const stored = storedQuery.data ?? [];
  const lastRun = info?.lastRun ?? null;
  const scheduleDirty = info?.settings
    ? info.settings.autoEnabled !== autoEnabled ||
      info.settings.scheduleTime !== scheduleTime ||
      String(info.settings.retentionDays) !== retentionDays
    : true;

  return (
    <div className={styles.settingsStack}>
      {notice ? <p className={styles.notice} role="status">{notice}</p> : null}
      {error ? <p className={styles.error} role="alert">{error}</p> : null}

      <div className={styles.backupTopGrid}>
        <section className={styles.panel}>
          <SectionHeader
            title="Автоматическое резервное копирование"
            subtitle="Полный архив БД и загрузок по расписанию"
            action={
              <span
                className={
                  autoEnabled ? styles.settingsStatusActiveBadge : styles.settingsStatusMutedBadge
                }
              >
                {autoEnabled ? 'Включено' : 'Выключено'}
              </span>
            }
          />

          {infoQuery.isLoading ? (
            <p className={styles.hint} role="status">
              Проверка доступности резервного копирования…
            </p>
          ) : (
            <div className={styles.backupStats}>
              <div className={styles.backupStat}>
                <span className={styles.backupStatLabel}>Следующий запуск</span>
                <strong className={styles.backupStatValue}>
                  {info?.nextRunAt
                    ? formatDateTime(info.nextRunAt)
                    : autoEnabled
                      ? '—'
                      : 'Выключен'}
                </strong>
                <span className={styles.backupStatHint}>
                  {info?.settings.autoEnabled
                    ? `Ежедневно в ${info.settings.scheduleTime} (${info.settings.timezone})`
                    : 'Автозапуск отключён'}
                </span>
              </div>
              <div className={styles.backupStat}>
                <span className={styles.backupStatLabel}>Последний запуск</span>
                <strong
                  className={`${styles.backupStatValue} ${
                    lastRun && !lastRun.success ? styles.backupStatValueError : ''
                  }`}
                >
                  {lastRun ? formatDateTime(lastRun.at) : 'Ещё не выполнялся'}
                </strong>
                <span className={styles.backupStatHint}>
                  {lastRun
                    ? lastRun.success
                      ? `${formatBytes(lastRun.size ?? 0)} · ${lastRun.filename ?? 'архив'}`
                      : `Ошибка: ${lastRun.error ?? 'неизвестная ошибка'}`
                    : 'Запусков пока не было'}
                </span>
              </div>
              <div className={styles.backupStat}>
                <span className={styles.backupStatLabel}>Хранение</span>
                <strong className={styles.backupStatValue}>
                  {info?.settings.retentionDays ?? retentionDays} дн.
                </strong>
                <span className={styles.backupStatHint}>
                  Старые архивы удаляются автоматически
                </span>
              </div>
              <div className={styles.backupStat}>
                <span className={styles.backupStatLabel}>Папка на сервере</span>
                <strong className={styles.backupStatValue}>
                  <code>{info?.backupDir ?? 'backups'}</code>
                </strong>
                <span className={styles.backupStatHint}>Автоматические и ручные копии</span>
              </div>
            </div>
          )}

          <div className={styles.backupForm}>
            <label className={styles.backupToggle}>
              <input
                type="checkbox"
                checked={autoEnabled}
                disabled={settingsMutation.isPending || infoQuery.isLoading}
                onChange={(event) => setAutoEnabled(event.target.checked)}
              />
              <span className={styles.backupToggleText}>
                <strong>Автоматический запуск</strong>
                <span>Создавать полный архив по расписанию без участия администратора</span>
              </span>
            </label>
            <label className={styles.field}>
              <span className={styles.label}>Время запуска</span>
              <input
                type="time"
                className={styles.input}
                value={scheduleTime}
                disabled={settingsMutation.isPending || infoQuery.isLoading}
                onChange={(event) => setScheduleTime(event.target.value)}
              />
            </label>
            <label className={styles.field}>
              <span className={styles.label}>Хранить, дней</span>
              <input
                type="number"
                min={1}
                max={3650}
                className={styles.input}
                value={retentionDays}
                disabled={settingsMutation.isPending || infoQuery.isLoading}
                onChange={(event) => setRetentionDays(event.target.value)}
              />
            </label>
          </div>

          <div className={styles.backupFacts}>
            <span>
              Утилита резервного копирования:{' '}
              <strong>
                {infoQuery.isError
                  ? 'не удалось проверить'
                  : info?.databaseBackupAvailable
                    ? info.pgDumpVersion || 'pg_dump'
                    : 'pg_dump не найдена'}
              </strong>
            </span>
            <span>
              Загруженные файлы:{' '}
              <strong>
                {info?.uploadsIncluded
                  ? 'включаются в полный архив'
                  : 'папка загрузок не найдена'}
              </strong>
            </span>
          </div>

          {infoQuery.isError ? (
            <p className={styles.hint}>
              Не удалось проверить доступность утилиты резервного копирования. Кнопки остаются
              активными — при ошибке сервер вернёт подробное сообщение.
            </p>
          ) : null}
          {backupUnavailable ? (
            <p className={styles.error} role="alert">
              На сервере не найдена утилита pg_dump. Установите postgresql-client, соответствующую
              версии PostgreSQL, и обновите страницу.
            </p>
          ) : null}

          <div className={styles.actions}>
            <button
              type="button"
              className={styles.primaryBtn}
              onClick={handleSaveSchedule}
              disabled={settingsMutation.isPending || infoQuery.isLoading || !scheduleDirty}
            >
              {settingsMutation.isPending ? 'Сохранение…' : 'Сохранить расписание'}
            </button>
            {scheduleDirty && !infoQuery.isLoading ? (
              <span className={styles.dirtyHint}>Есть несохранённые изменения</span>
            ) : null}
          </div>
        </section>

        <section className={styles.panel}>
          <SectionHeader
            title="Ручное скачивание"
            subtitle="Разовый файл в браузер без сохранения на сервере"
          />

          <div className={styles.backupDownloadList}>
            <div className={styles.backupDownloadItem}>
              <div className={styles.settingsListMain}>
                <strong className={styles.backupDownloadTitle}>Только база данных</strong>
                <span className={styles.settingsListMeta}>
                  SQL-дамп (plain), восстанавливается через psql
                </span>
              </div>
              <button
                type="button"
                className={styles.primaryBtn}
                onClick={() => void handleDownload('database')}
                disabled={busy || backupUnavailable}
              >
                {downloading === 'database' ? 'Подготовка копии…' : 'Скачать резервную копию БД'}
              </button>
            </div>
            <div className={styles.backupDownloadItem}>
              <div className={styles.settingsListMain}>
                <strong className={styles.backupDownloadTitle}>База данных и загрузки</strong>
                <span className={styles.settingsListMeta}>
                  tar.gz: database.sql, manifest.json и папка uploads/
                </span>
              </div>
              <button
                type="button"
                className={styles.ghostBtn}
                onClick={() => void handleDownload('full')}
                disabled={busy || backupUnavailable}
              >
                {downloading === 'full' ? 'Подготовка архива…' : 'Скачать БД и загрузки'}
              </button>
            </div>
          </div>

          <p className={styles.backupFootnote}>
            Файлы скачиваются в браузер и не остаются на сервере. Архивы содержат данные базы —
            храните их в защищённом месте.
          </p>
        </section>
      </div>

      <section className={styles.panel}>
        <SectionHeader
          title="Сохранённые копии на сервере"
          subtitle="Автоматические и созданные вручную архивы"
          action={
            <button
              type="button"
              className={styles.primaryBtn}
              onClick={() => runMutation.mutate()}
              disabled={busy || backupUnavailable}
            >
              {runMutation.isPending ? 'Создание копии…' : 'Создать резервную копию сейчас'}
            </button>
          }
        />

        {storedQuery.isLoading ? (
          <p className={styles.hint} role="status">Загрузка списка копий…</p>
        ) : storedQuery.isError ? (
          <p className={styles.error} role="alert">
            Не удалось загрузить список сохранённых копий.
          </p>
        ) : stored.length === 0 ? (
          <p className={`${styles.empty} ${styles.settingsEmpty}`}>
            На сервере пока нет сохранённых резервных копий.
          </p>
        ) : (
          <div className={styles.settingsList}>
            {stored.map((item) => (
              <div className={styles.settingsListItem} key={item.filename}>
                <div className={styles.settingsListMain}>
                  <strong className={styles.settingsListTitle}>{item.filename}</strong>
                  <span className={styles.settingsListMeta}>
                    {item.kind === 'database' ? 'База данных (SQL)' : 'Полный архив (БД + загрузки)'}
                    {' · '}
                    {formatBytes(item.size)}
                    {' · '}
                    {formatDateTime(item.createdAt)}
                  </span>
                </div>
                <div className={styles.settingsListSide}>
                  <button
                    type="button"
                    className={styles.smallBtn}
                    onClick={() => void handleDownloadStored(item.filename)}
                    disabled={busy}
                  >
                    {storedAction === `download:${item.filename}` ? 'Скачивание…' : 'Скачать'}
                  </button>
                  <button
                    type="button"
                    className={styles.dangerBtn}
                    onClick={() => setDeleteTarget(item)}
                    disabled={busy}
                  >
                    Удалить
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <Modal
        open={deleteTarget !== null}
        title="Удалить резервную копию?"
        subtitle={deleteTarget?.filename}
        size="compact"
        onClose={() => setDeleteTarget(null)}
        footer={
          <>
            <button
              type="button"
              className={styles.ghostBtn}
              onClick={() => setDeleteTarget(null)}
              disabled={deleteMutation.isPending}
            >
              Отмена
            </button>
            <button
              type="button"
              className={styles.dangerBtn}
              onClick={() => {
                if (deleteTarget) deleteMutation.mutate(deleteTarget.filename);
              }}
              disabled={deleteMutation.isPending}
            >
              {deleteMutation.isPending ? 'Удаление…' : 'Удалить копию'}
            </button>
          </>
        }
      >
        <p className={styles.hint}>
          Файл будет удалён с сервера без возможности восстановления.
        </p>
      </Modal>
    </div>
  );
}

const AUDIT_ACTION_LABELS: Record<string, string> = {
  LOGIN: 'Вход',
  LOGIN_FAILED: 'Неудачный вход',
  LOGOUT: 'Выход',
  LOGOUT_ALL: 'Выход со всех устройств',
  CREATE: 'Создание',
  UPDATE: 'Изменение',
  DELETE: 'Удаление',
  UPLOAD: 'Загрузка файла',
  EXPORT: 'Экспорт',
  ACCESS_DENIED: 'Доступ запрещён',
  BACKUP_CREATE: 'Ручная резервная копия',
  BACKUP_SCHEDULED: 'Автоматическая резервная копия',
  BACKUP_FAILED: 'Ошибка резервной копии',
  BACKUP_DOWNLOAD: 'Скачивание копии',
  BACKUP_DELETE: 'Удаление копии',
  BLOCK: 'Блокировка маршрутов',
  UNBLOCK: 'Разблокировка маршрутов',
};

const AUDIT_ENTITY_LABELS: Record<string, string> = {
  AUTH: 'Авторизация',
  USER: 'Пользователь',
  ROLE: 'Роль',
  CATEGORY: 'Категория',
  TENANT: 'Арендатор',
  STORE: 'Магазин',
  FLOOR: 'Этаж',
  FLOOR_TEXTURE: 'Текстура этажа',
  FLOOR_ICON: 'Иконка этажа',
  MAP_OBJECT: 'Объект карты',
  PROMOTION: 'Акция',
  HEADER_BANNER: 'Баннер',
  AD_CAMPAIGN: 'Рекламная кампания',
  AD_CREATIVE: 'Креатив',
  AD_SLOT: 'Рекламное место',
  AD_CAMPAIGN_ASSIGNMENT: 'Назначение кампании',
  ROUTE_NODE: 'Узел маршрута',
  ROUTE_EDGE: 'Ребро маршрута',
  ROUTE_MAINTENANCE: 'Обслуживание маршрутов',
  PANEL: 'Панель',
  SYSTEM_SETTING: 'Системная настройка',
  ESCALATOR_SCHEDULE: 'Расписание эскалаторов',
  ROUTE_THEME: 'Тема маршрутов',
  BACKUP: 'Резервная копия',
  FILE_ASSET: 'Файл',
  ANALYTICS: 'Аналитика',
  AUDIT_LOG: 'Журнал действий',
};

const AUDIT_ACTIONS = Object.keys(AUDIT_ACTION_LABELS);
const AUDIT_ENTITIES = Object.keys(AUDIT_ENTITY_LABELS);

function asAuditRecord(value: unknown): Record<string, unknown> | null {
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  return null;
}

function formatAuditValue(value: unknown): string {
  if (value === null || value === undefined) return '—';
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  try {
    const text = JSON.stringify(value);
    return text.length > 240 ? `${text.slice(0, 240)}…` : text;
  } catch {
    return String(value);
  }
}

function AuditSection({ refreshKey }: { refreshKey: number }) {
  const [actorEmail, setActorEmail] = useState('');
  const [action, setAction] = useState('');
  const [entityType, setEntityType] = useState('');
  const [success, setSuccess] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [page, setPage] = useState(1);
  const [applied, setApplied] = useState({
    actorEmail: '',
    action: '',
    entityType: '',
    success: '',
    fromDate: '',
    toDate: '',
  });
  const [selected, setSelected] = useState<AuditLogItem | null>(null);
  const limit = 50;

  const logsQuery = useQuery({
    queryKey: ['admin', 'audit-logs', applied, page, refreshKey],
    queryFn: () =>
      fetchAuditLogs({
        page,
        limit,
        actorEmail: applied.actorEmail || undefined,
        action: applied.action || undefined,
        entityType: applied.entityType || undefined,
        success:
          applied.success === 'true' ? true : applied.success === 'false' ? false : undefined,
        from: applied.fromDate ? `${applied.fromDate}T00:00:00.000Z` : undefined,
        to: applied.toDate ? `${applied.toDate}T23:59:59.999Z` : undefined,
      }),
    refetchOnWindowFocus: false,
  });

  function applyFilters() {
    setPage(1);
    setApplied({ actorEmail, action, entityType, success, fromDate, toDate });
  }

  function resetFilters() {
    setActorEmail('');
    setAction('');
    setEntityType('');
    setSuccess('');
    setFromDate('');
    setToDate('');
    setPage(1);
    setApplied({
      actorEmail: '',
      action: '',
      entityType: '',
      success: '',
      fromDate: '',
      toDate: '',
    });
  }

  const total = logsQuery.data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / limit));
  const items = logsQuery.data?.items ?? [];

  return (
    <section className={styles.panel}>
      <SectionHeader
        title="Журнал действий"
        subtitle="Входы, изменения данных, экспорт, резервные копии и отказы в доступе"
      />

      <div className={styles.auditFilters}>
        <label className={styles.field}>
          <span className={styles.label}>Email администратора</span>
          <input
            type="text"
            className={styles.input}
            value={actorEmail}
            placeholder="admin@greenmall.local"
            onChange={(event) => setActorEmail(event.target.value)}
          />
        </label>
        <label className={styles.field}>
          <span className={styles.label}>Действие</span>
          <select
            className={styles.input}
            value={action}
            onChange={(event) => setAction(event.target.value)}
          >
            <option value="">Все действия</option>
            {AUDIT_ACTIONS.map((item) => (
              <option key={item} value={item}>
                {AUDIT_ACTION_LABELS[item]} ({item})
              </option>
            ))}
          </select>
        </label>
        <label className={styles.field}>
          <span className={styles.label}>Объект</span>
          <select
            className={styles.input}
            value={entityType}
            onChange={(event) => setEntityType(event.target.value)}
          >
            <option value="">Все объекты</option>
            {AUDIT_ENTITIES.map((item) => (
              <option key={item} value={item}>
                {AUDIT_ENTITY_LABELS[item]} ({item})
              </option>
            ))}
          </select>
        </label>
        <label className={styles.field}>
          <span className={styles.label}>Результат</span>
          <select
            className={styles.input}
            value={success}
            onChange={(event) => setSuccess(event.target.value)}
          >
            <option value="">Все</option>
            <option value="true">Успешно</option>
            <option value="false">Ошибка / отказ</option>
          </select>
        </label>
        <label className={styles.field}>
          <span className={styles.label}>С даты</span>
          <input
            type="date"
            className={styles.input}
            value={fromDate}
            onChange={(event) => setFromDate(event.target.value)}
          />
        </label>
        <label className={styles.field}>
          <span className={styles.label}>По дату</span>
          <input
            type="date"
            className={styles.input}
            value={toDate}
            onChange={(event) => setToDate(event.target.value)}
          />
        </label>
      </div>

      <div className={styles.backupActions}>
        <button type="button" className={styles.primaryBtn} onClick={applyFilters}>
          Применить фильтры
        </button>
        <button type="button" className={styles.ghostBtn} onClick={resetFilters}>
          Сбросить
        </button>
      </div>

      {logsQuery.isLoading ? (
        <p className={styles.hint} role="status">Загрузка журнала…</p>
      ) : logsQuery.isError ? (
        <p className={styles.error} role="alert">
          {getApiErrorMessage(logsQuery.error, 'Не удалось загрузить журнал действий')}
        </p>
      ) : items.length === 0 ? (
        <p className={styles.empty}>Записей по выбранным фильтрам нет.</p>
      ) : (
        <div className={styles.auditTableWrap}>
          <table className={styles.auditTable}>
            <thead>
              <tr>
                <th>Время</th>
                <th>Пользователь</th>
                <th>Действие</th>
                <th>Объект</th>
                <th>Запрос</th>
                <th>Статус</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {items.map((item) => (
                <tr key={item.id}>
                  <td className={styles.auditCellNowrap}>{formatDateTime(item.createdAt)}</td>
                  <td>
                    <div className={styles.auditActor}>
                      <strong>{item.actorEmail ?? 'Система'}</strong>
                      {item.actorRole ? <span>{item.actorRole}</span> : null}
                    </div>
                  </td>
                  <td>
                    <span>{AUDIT_ACTION_LABELS[item.action] ?? item.action}</span>
                    {item.summary && item.summary.includes(': ') ? (
                      <span className={styles.auditActionHint}>
                        {item.summary.slice(item.summary.indexOf(': ') + 2)}
                      </span>
                    ) : null}
                  </td>
                  <td>
                    {item.entityType
                      ? (AUDIT_ENTITY_LABELS[item.entityType] ?? item.entityType)
                      : '—'}
                    {item.entityId ? (
                      <span className={styles.auditEntityId}>{item.entityId}</span>
                    ) : null}
                  </td>
                  <td className={styles.auditCellPath}>
                    <code>
                      {item.method} {item.path}
                    </code>
                  </td>
                  <td>
                    <span
                      className={`${styles.auditResultBadge} ${
                        item.success ? styles.auditResultOk : styles.auditResultFail
                      }`}
                    >
                      {item.statusCode ?? '—'}
                    </span>
                  </td>
                  <td>
                    <button
                      type="button"
                      className={styles.smallBtn}
                      onClick={() => setSelected(item)}
                    >
                      Подробнее
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className={styles.pagination}>
        <span className={styles.paginationInfo}>
          Всего: {total} · страница {page} из {totalPages}
        </span>
        <button
          type="button"
          className={styles.smallBtn}
          onClick={() => setPage((current) => Math.max(1, current - 1))}
          disabled={page <= 1}
        >
          Назад
        </button>
        <button
          type="button"
          className={styles.smallBtn}
          onClick={() => setPage((current) => Math.min(totalPages, current + 1))}
          disabled={page >= totalPages}
        >
          Вперёд
        </button>
      </div>

      <Modal
        open={selected !== null}
        title="Детали действия"
        subtitle={selected ? `${selected.method} ${selected.path}` : undefined}
        size="compact"
        onClose={() => setSelected(null)}
        footer={
          <button
            type="button"
            className={styles.ghostBtn}
            onClick={() => setSelected(null)}
          >
            Закрыть
          </button>
        }
      >
        {selected ? (
          <div className={styles.auditDetails}>
            <div><span>Время</span><strong>{formatDateTime(selected.createdAt)}</strong></div>
            <div><span>Пользователь</span><strong>{selected.actorEmail ?? 'Система'}</strong></div>
            <div><span>Роль</span><strong>{selected.actorRole ?? '—'}</strong></div>
            <div><span>Действие</span><strong>{selected.action}</strong></div>
            <div><span>Объект</span><strong>{selected.entityType ?? '—'} {selected.entityId ?? ''}</strong></div>
            <div><span>IP</span><strong>{selected.ip ?? '—'}</strong></div>
            <div><span>Результат</span><strong>{selected.success ? 'Успешно' : 'Ошибка'} ({selected.statusCode ?? '—'})</strong></div>
            <div><span>Описание</span><strong>{selected.summary ?? '—'}</strong></div>
            {selected.userAgent ? (
              <div><span>User-Agent</span><strong>{selected.userAgent}</strong></div>
            ) : null}
            {(() => {
              const metadata = asAuditRecord(selected.metadata);
              const changes = asAuditRecord(metadata?.changes);
              const deleted = asAuditRecord(metadata?.deleted);
              const created = asAuditRecord(metadata?.created);
              return (
                <>
                  {changes && Object.keys(changes).length > 0 ? (
                    <div className={styles.auditChangeBlock}>
                      <span>Изменения</span>
                      <div className={styles.auditChanges}>
                        {Object.entries(changes).map(([field, raw]) => {
                          const pair = asAuditRecord(raw);
                          return (
                            <div className={styles.auditChangeRow} key={field}>
                              <code>{field}</code>
                              <span className={styles.auditChangeFrom}>
                                {formatAuditValue(pair?.from)}
                              </span>
                              <span>→</span>
                              <span className={styles.auditChangeTo}>
                                {formatAuditValue(pair?.to)}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  ) : null}
                  {deleted ? (
                    <div className={styles.auditChangeBlock}>
                      <span>Удалённая запись</span>
                      <div className={styles.auditSnapshot}>
                        {Object.entries(deleted).map(([field, value]) => (
                          <div className={styles.auditSnapshotRow} key={field}>
                            <code>{field}</code>
                            <span>{formatAuditValue(value)}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  ) : null}
                  {created ? (
                    <div className={styles.auditChangeBlock}>
                      <span>Созданная запись</span>
                      <div className={styles.auditSnapshot}>
                        {Object.entries(created).map(([field, value]) => (
                          <div className={styles.auditSnapshotRow} key={field}>
                            <code>{field}</code>
                            <span>{formatAuditValue(value)}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  ) : null}
                  {selected.metadata ? (
                    <pre className={styles.auditMetadata}>
                      {JSON.stringify(selected.metadata, null, 2)}
                    </pre>
                  ) : null}
                </>
              );
            })()}
          </div>
        ) : null}
      </Modal>
    </section>
  );
}

export interface SettingsTabProps {
  currentUser: AdminUser;
  floors: ApiFloor[];
  refreshKey?: number;
}

export default function SettingsTab({ currentUser, floors, refreshKey = 0 }: SettingsTabProps) {
  const queryClient = useQueryClient();
  const lastRefreshKey = React.useRef(refreshKey);

  useEffect(() => {
    if (lastRefreshKey.current === refreshKey) return;
    lastRefreshKey.current = refreshKey;
    void queryClient.invalidateQueries();
  }, [refreshKey, queryClient]);
  const visibleTabs = SUB_TABS.filter((tab) =>
    canAccessSettingsSubTab(currentUser.role, tab.id),
  );
  const [active, setActive] = useState<SettingsSubTab>(() => {
    const preferred: SettingsSubTab = isSuperAdmin(currentUser) ? 'users' : 'theme';
    if (canAccessSettingsSubTab(currentUser.role, preferred)) return preferred;
    return (
      SUB_TABS.find((tab) => canAccessSettingsSubTab(currentUser.role, tab.id))?.id ?? 'theme'
    );
  });

  if (visibleTabs.length === 0) {
    return (
      <ForbiddenState description="Раздел настроек доступен только администраторам торгового центра." />
    );
  }

  if (!visibleTabs.some((tab) => tab.id === active)) {
    return <ForbiddenState description="Этот подраздел настроек недоступен для вашей роли." />;
  }

  return (
    <div className={styles.settingsPage}>
      <div className={styles.settingsSubtabs} role="tablist" aria-label="Разделы настроек">
        {visibleTabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={active === tab.id}
            className={`${styles.settingsSubtab} ${
              active === tab.id ? styles.settingsSubtabActive : ''
            }`}
            onClick={() => setActive(tab.id)}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <div role="tabpanel">
        {active === 'users' ? (
          <UsersSection currentUser={currentUser} refreshKey={refreshKey} />
        ) : null}
        {active === 'theme' ? <RouteThemeSection currentUser={currentUser} /> : null}
        {active === 'escalators' ? (
          <EscalatorsSection currentUser={currentUser} floors={floors} />
        ) : null}
        {active === 'backup' ? <BackupSection currentUser={currentUser} /> : null}
        {active === 'audit' ? <AuditSection refreshKey={refreshKey} /> : null}
      </div>
    </div>
  );
}
