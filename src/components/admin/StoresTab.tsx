import type React from 'react';
import { useEffect, useState } from 'react';
import type { ApiStore, ApiCategory, ApiTenant, ApiFloor, ApiFileAsset } from '@api/types';
import type { UpdateStoreInput, CreateStoreInput } from '@api/admin';
import { resolveAssetUrl } from '@api/fileAssets';
import Modal from '@components/admin/Modal';
import UnsavedChangesModal from '@components/admin/UnsavedChangesModal';
import DeleteConfirmModal from '@components/admin/DeleteConfirmModal';
import FilterableSelect from '@components/admin/FilterableSelect';
import StorePositionPicker from '@components/admin/StorePositionPicker';
import { PlanIconMarker, PlanStoreMarker } from './PlanMarkers';
import { useInfrastructureIcons } from '@api/infrastructureIcons';
import { slugify, type FieldErrors } from '@utils/adminValidation';
import styles from '@styles/AdminPage.module.css';

export type DayKey = 'mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat' | 'sun';
export type DayHours = { open: boolean; from: string; to: string };
export type WorkingHoursForm = Record<DayKey, DayHours>;

export const WEEK_DAYS: { key: DayKey; label: string }[] = [
  { key: 'mon', label: 'Понедельник' },
  { key: 'tue', label: 'Вторник' },
  { key: 'wed', label: 'Среда' },
  { key: 'thu', label: 'Четверг' },
  { key: 'fri', label: 'Пятница' },
  { key: 'sat', label: 'Суббота' },
  { key: 'sun', label: 'Воскресенье' },
];

export type AdminStoreForm = {
  name: string;
  slug: string;
  tenantId: string;
  categoryId: string;
  floorId: string;
  description: string;
  roomNumber: string;
  phone: string;
  email: string;
  website: string;
  workingHours: WorkingHoursForm;
  searchKeywords: string;
  logoAssetId: string;
  coverAssetId: string;
  panoramaAssetId: string;
  mapX: string;
  mapY: string;
  isActive: boolean;
  isVisible: boolean;
};

export function emptyWorkingHours(): WorkingHoursForm {
  return {
    mon: { open: true, from: '10:00', to: '22:00' },
    tue: { open: true, from: '10:00', to: '22:00' },
    wed: { open: true, from: '10:00', to: '22:00' },
    thu: { open: true, from: '10:00', to: '22:00' },
    fri: { open: true, from: '10:00', to: '22:00' },
    sat: { open: true, from: '10:00', to: '22:00' },
    sun: { open: true, from: '10:00', to: '22:00' },
  };
}

export function parseWorkingHours(value: unknown): WorkingHoursForm {
  let raw: unknown = value;
  if (typeof raw === 'string') {
    try {
      raw = JSON.parse(raw);
    } catch {
      raw = null;
    }
  }

  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    const obj = raw as Record<string, unknown>;
    const hasAnyDay = WEEK_DAYS.some((day) => day.key in obj);

    if (hasAnyDay) {
      const defaults = emptyWorkingHours();
      const result = {} as WorkingHoursForm;
      for (const day of WEEK_DAYS) {
        const fallback = defaults[day.key];
        const entry = obj[day.key];
        if (entry !== null && typeof entry === 'object' && !Array.isArray(entry)) {
          const e = entry as Record<string, unknown>;
          const from = typeof e.from === 'string' ? e.from : typeof e.start === 'string' ? e.start : '';
          const to = typeof e.to === 'string' ? e.to : typeof e.end === 'string' ? e.end : '';
          result[day.key] =
            from && to
              ? { open: true, from, to }
              : { open: false, from: fallback.from, to: fallback.to };
        } else {
          result[day.key] = { open: false, from: fallback.from, to: fallback.to };
        }
      }
      return result;
    }
  }

  return emptyWorkingHours();
}

export function serializeWorkingHours(form: WorkingHoursForm): Record<string, { start: string; end: string }> | undefined {
  const out: Record<string, { start: string; end: string }> = {};
  for (const day of WEEK_DAYS) {
    const d = form[day.key];
    if (d.open && d.from && d.to) {
      out[day.key] = { start: d.from, end: d.to };
    }
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

export function formatWorkingHoursFromForm(form: WorkingHoursForm): string {
  const openDays = WEEK_DAYS.filter((d) => form[d.key].open && form[d.key].from && form[d.key].to);
  if (openDays.length === 0) return '';
  const first = openDays[0];
  const last = openDays[openDays.length - 1];
  const short: Record<DayKey, string> = {
    mon: 'Пн', tue: 'Вт', wed: 'Ср', thu: 'Чт', fri: 'Пт', sat: 'Сб', sun: 'Вс',
  };
  const range = first.key === last.key ? short[first.key] : `${short[first.key]}-${short[last.key]}`;
  return `${range}: ${form[first.key].from}-${form[first.key].to}`;
}

export function storeToForm(store: ApiStore): AdminStoreForm {
  return {
    name: store.name,
    slug: store.slug,
    tenantId: store.tenant?.id ?? '',
    categoryId: store.category?.id ?? '',
    floorId: store.floorId ?? '',
    description: store.description ?? '',
    roomNumber: store.roomNumber ?? '',
    phone: store.phone ?? '',
    email: store.email ?? '',
    website: store.website ?? '',
    workingHours: parseWorkingHours(store.workingHours),
    searchKeywords: store.searchKeywords ?? '',
    logoAssetId: store.logoAsset?.id ?? '',
    coverAssetId: store.coverAsset?.id ?? '',
    panoramaAssetId: store.panoramaAsset?.id ?? '',
    mapX: store.mapX != null ? String(store.mapX) : '',
    mapY: store.mapY != null ? String(store.mapY) : '',
    isActive: store.isActive,
    isVisible: store.isVisible,
  };
}

export function createEmptyStoreForm(): AdminStoreForm {
  return {
    name: '',
    slug: '',
    tenantId: '',
    categoryId: '',
    floorId: '',
    description: '',
    roomNumber: '',
    phone: '',
    email: '',
    website: '',
    workingHours: emptyWorkingHours(),
    searchKeywords: '',
    logoAssetId: '',
    coverAssetId: '',
    panoramaAssetId: '',
    mapX: '',
    mapY: '',
    isActive: true,
    isVisible: true,
  };
}

export type StoresTabProps = {
  stores: ApiStore[];
  filteredStores: ApiStore[];
  storeForm: AdminStoreForm;
  setStoreForm: React.Dispatch<React.SetStateAction<AdminStoreForm>>;
  editingStoreId: string | null;
  setEditingStoreId: (id: string | null) => void;
  actionLoading: string | null;
  categories: ApiCategory[];
  tenants: ApiTenant[];
  floors: ApiFloor[];
  fileAssets: ApiFileAsset[];
  categoryOptions: ApiCategory[];
  error: string | null;
  setError: (error: string | null) => void;
  fieldErrors: FieldErrors;
  onBlurField: (field: string) => void;
  onClearFieldError: (field: string) => void;
  isDirty: boolean;
  canAssignTenant: boolean;
  onSubmit: () => Promise<void>;
  onRemove: (id: string) => Promise<void>;
  onAddNew: () => void;
  onCoverUpload: (e: React.ChangeEvent<HTMLInputElement>) => Promise<void>;
  onLogoUpload: (e: React.ChangeEvent<HTMLInputElement>) => Promise<void>;
  onPanoramaUpload: (e: React.ChangeEvent<HTMLInputElement>) => Promise<void>;
  uploadingCover: boolean;
  coverFileInputRef: React.RefObject<HTMLInputElement | null>;
  logoFileInputRef: React.RefObject<HTMLInputElement | null>;
  panoramaFileInputRef: React.RefObject<HTMLInputElement | null>;
};

export default function StoresTab({
  stores,
  filteredStores,
  storeForm,
  setStoreForm,
  editingStoreId,
  setEditingStoreId,
  actionLoading,
  tenants,
  floors,
  fileAssets,
  categoryOptions,
  error,
  setError,
  fieldErrors,
  onBlurField,
  onClearFieldError,
  isDirty,
  canAssignTenant,
  onSubmit,
  onRemove,
  onAddNew,
  onCoverUpload,
  onLogoUpload,
  onPanoramaUpload,
  uploadingCover,
  coverFileInputRef,
  logoFileInputRef,
  panoramaFileInputRef,
}: StoresTabProps) {
  const isOpen = editingStoreId !== null;
  const isCreate = !editingStoreId || editingStoreId === 'new';
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<{ id: string; name: string } | null>(null);
  const [slugTouched, setSlugTouched] = useState(false);
  const [confirmCloseOpen, setConfirmCloseOpen] = useState(false);

  // Фильтр по этажу: '' — все этажи.
  const [floorFilter, setFloorFilter] = useState<string>('');
  // Показывать скрытые магазины (неактивные или невидимые); по умолчанию скрыты.
  const [showHidden, setShowHidden] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);

  useEffect(() => {
    setSlugTouched(Boolean(editingStoreId && editingStoreId !== 'new'));
  }, [editingStoreId]);

  const isStoreHidden = (store: ApiStore) => !store.isActive || !store.isVisible;

  const shownStores = (() => {
    let list = showHidden ? filteredStores : filteredStores.filter((s) => !isStoreHidden(s));
    if (floorFilter) {
      list = list.filter(
        (s) => (s.floorId ?? (s.floor ? (s.floor as { id?: string }).id : '')) === floorFilter,
      );
    }
    // Видимые — сверху, скрытые — в конец.
    return [...list].sort(
      (a, b) => Number(isStoreHidden(a)) - Number(isStoreHidden(b)),
    );
  })();

  // Пагинация по 10 элементов.
  const PAGE_SIZE = 10;
  const [page, setPage] = useState(1);
  useEffect(() => {
    setPage(1);
  }, [floorFilter, showHidden, filteredStores]);
  const totalPages = Math.max(1, Math.ceil(shownStores.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const pagedStores = shownStores.slice(
    (currentPage - 1) * PAGE_SIZE,
    currentPage * PAGE_SIZE,
  );

  const pickerFloor = floors.find((floor) => floor.id === storeForm.floorId);
  const pickerIcons = useInfrastructureIcons(pickerFloor?.number ?? 0, {
    enabled: pickerOpen && Boolean(pickerFloor),
  });
  const pickerReferenceMarkers = (() => {
    if (!storeForm.floorId) return [];
    const storesOnFloor = stores
      .filter((store) => {
        if (store.id === editingStoreId) return false;
        const floorId = store.floorId ?? store.floor?.id ?? null;
        return floorId === storeForm.floorId && store.mapX != null && store.mapY != null;
      })
      .map((store) => ({
        id: `store-${store.id}`,
        x: store.mapX as number,
        y: store.mapY as number,
        content: <PlanStoreMarker name={store.name} />,
      }));
    const iconsOnFloor = (pickerIcons.data ?? []).map((icon) => ({
      id: `icon-${icon.id}`,
      x: icon.x,
      y: icon.y,
      content: <PlanIconMarker type={icon.type} direction={icon.direction} name={icon.name} />,
    }));
    return [...storesOnFloor, ...iconsOnFloor];
  })();

  const imageAssets = fileAssets.filter((asset) => asset.mimeType?.startsWith('image/'));
  const coverUrl = storeForm.coverAssetId
    ? resolveAssetUrl(fileAssets.find((a) => a.id === storeForm.coverAssetId)?.url) ?? ''
    : '';
  const logoUrl = storeForm.logoAssetId
    ? resolveAssetUrl(fileAssets.find((a) => a.id === storeForm.logoAssetId)?.url) ?? ''
    : '';

  const tenantOptions = [...tenants]
    .sort((a, b) => Number(b.isActive) - Number(a.isActive))
    .map((tenant) => ({
      value: tenant.id,
      label: tenant.isActive ? tenant.name : `${tenant.name} (неактивен)`,
    }));
  const categorySelectOptions = categoryOptions.map((category) => ({
    value: category.id,
    label: category.isActive ? category.name : `${category.name} (неактивна)`,
  }));
  const floorOptions = floors.map((floor) => ({
    value: floor.id,
    label: `${floor.number} — ${floor.name}`,
  }));

  function closeForm() {
    setError(null);
    onAddNew();
  }

  function requestClose() {
    if (isDirty) {
      setConfirmCloseOpen(true);
      return;
    }
    closeForm();
  }

  function handleNameChange(value: string) {
    onClearFieldError('name');
    setStoreForm((prev) => ({
      ...prev,
      name: value,
      slug: slugTouched ? prev.slug : slugify(value),
    }));
    if (!slugTouched) onClearFieldError('slug');
  }

  function updateWorkingHours(dayKey: DayKey, patch: Partial<DayHours>) {
    onClearFieldError('workingHours');
    setStoreForm((prev) => ({
      ...prev,
      workingHours: {
        ...prev.workingHours,
        [dayKey]: { ...prev.workingHours[dayKey], ...patch },
      },
    }));
  }

  return (
    <>
      {error && !isOpen ? <p className={styles.error} role="alert">{error}</p> : null}

      <section className={styles.panel}>
        <div className={styles.panelHeader}>
          <div>
            <h2 className={styles.panelTitle}>Магазины</h2>
            <span className={styles.panelSubtitle}>
              Показано {pagedStores.length} из {shownStores.length}
            </span>
          </div>
          <div className={styles.panelHeaderRight}>
            <div className={styles.filter}>
              <label className={styles.filterLabel}>
                Этаж
                <select
                  className={styles.select}
                  value={floorFilter}
                  onChange={(e) => setFloorFilter(e.target.value)}
                  aria-label="Фильтр магазинов по этажу"
                >
                  <option value="">Все этажи</option>
                  {floors.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className={styles.checkbox}>
                <input
                  type="checkbox"
                  checked={showHidden}
                  onChange={(e) => setShowHidden(e.target.checked)}
                />
                <span>Показать скрытые</span>
              </label>
            </div>

            <button
              className={styles.primaryBtn}
              type="button"
              onClick={() => {
                setError(null);
                onAddNew();
                setEditingStoreId('new');
              }}
              disabled={actionLoading !== null}
            >
              <span aria-hidden="true">＋</span>
              Создать магазин
            </button>
          </div>
        </div>

        {stores.length === 0 ? (
          <p className={styles.empty}>Магазины не найдены</p>
        ) : shownStores.length === 0 ? (
          <p className={styles.empty}>Ничего не найдено по запросу</p>
        ) : (
          <div className={styles.cardGrid}>
            {pagedStores.map((store) => {
              const storeCover = store.coverAsset?.url
                ? resolveAssetUrl(store.coverAsset.url)
                : '';
              const storeLogo = store.logoAsset?.url
                ? resolveAssetUrl(store.logoAsset.url)
                : '';
              return (
                <article key={store.id} className={styles.storeCard}>
                  <div className={styles.storeCardCover}>
                    {storeCover ? (
                      <img src={storeCover} alt="" />
                    ) : (
                      <span className={styles.storeCardCoverEmpty}>Нет обложки</span>
                    )}
                    {storeLogo ? (
                      <span className={styles.storeCardLogo}>
                        <img src={storeLogo} alt="" />
                      </span>
                    ) : null}
                    <span
                      className={`${styles.badge} ${
                        isStoreHidden(store) ? styles.badgeHidden : styles.badgeActive
                      }`}
                    >
                      {isStoreHidden(store) ? 'Скрыт' : 'Активен'}
                    </span>
                  </div>
                  <div className={styles.storeCardBody}>
                    <h3 className={styles.storeCardName}>{store.name}</h3>
                    <div className={styles.storeCardMeta}>
                      {store.category?.name ?? 'Без категории'}
                      {store.floor ? ` · Этаж ${store.floor.number}` : ''}
                    </div>
                    <div className={styles.storeCardFooter}>
                      <button
                        className={styles.smallBtn}
                        type="button"
                        onClick={() => {
                          setError(null);
                          setEditingStoreId(store.id);
                          setStoreForm(storeToForm(store));
                        }}
                      >
                        Редактировать
                      </button>
                      <button
                        className={styles.dangerBtn}
                        type="button"
                        onClick={() => {
                          setDeleteTarget({ id: store.id, name: store.name });
                          setDeleteOpen(true);
                        }}
                        disabled={
                          !store.isActive ||
                          actionLoading === `delete-store-${store.id}` ||
                          deleteOpen
                        }
                        title={!store.isActive ? 'Магазин уже скрыт' : undefined}
                      >
                        {actionLoading === `delete-store-${store.id}`
                          ? '...'
                          : store.isActive
                            ? 'Скрыть'
                            : 'Скрыт'}
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}

        {shownStores.length > PAGE_SIZE ? (
          <div className={styles.pagination}>
            <button
              type="button"
              className={styles.smallBtn}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              disabled={currentPage <= 1}
            >
              ←
            </button>
            {Array.from({ length: totalPages }, (_, i) => i + 1).map((n) => (
              <button
                key={n}
                type="button"
                className={n === currentPage ? styles.pageBtnActive : styles.pageBtn}
                onClick={() => setPage(n)}
                aria-current={n === currentPage ? 'page' : undefined}
              >
                {n}
              </button>
            ))}
            <button
              type="button"
              className={styles.smallBtn}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              disabled={currentPage >= totalPages}
            >
              →
            </button>
          </div>
        ) : null}
      </section>

      <DeleteConfirmModal
        open={deleteOpen}
        title="Скрыть магазин"
        message={`Магазин «${deleteTarget?.name ?? ''}» будет деактивирован и скрыт. Его активные акции также будут сняты с публикации; данные магазина сохранятся.`}
        confirmLabel="Скрыть"
        cancelLabel="Отмена"
        busy={actionLoading === `delete-store-${deleteTarget?.id ?? ''}`}
        onConfirm={() => {
          if (deleteTarget) onRemove(deleteTarget.id);
          setDeleteOpen(false);
          setDeleteTarget(null);
        }}
        onCancel={() => {
          setDeleteOpen(false);
          setDeleteTarget(null);
        }}
      />

      <Modal
        open={isOpen && !confirmCloseOpen}
        title={
          editingStoreId && editingStoreId !== 'new'
            ? `Редактировать ${storeForm.name.trim() || 'магазин'}`
            : 'Новый магазин'
        }
        subtitle="Карточка, расположение, медиа и часы работы."
        onClose={requestClose}
        labelledBy="store-modal-title"
        error={error}
        footer={
          <>
            {isDirty ? (
              <span className={styles.dirtyHint}>Есть несохранённые изменения</span>
            ) : null}
            <button className={styles.ghostBtn} type="button" onClick={requestClose}>
              Отмена
            </button>
            <button
              className={styles.primaryBtn}
              type="button"
              onClick={onSubmit}
              disabled={actionLoading !== null}
            >
              {editingStoreId && editingStoreId !== 'new' ? 'Сохранить' : 'Создать'}
            </button>
          </>
        }
      >
        <div className={styles.form} onChange={() => setError(null)}>
          <h3 className={styles.formSectionTitle}>Основное</h3>
          <label className={styles.field}>
            <span className={styles.label}>Название <span className={styles.requiredMark}>*</span></span>
            <input
              className={styles.input}
              name="name"
              maxLength={160}
              value={storeForm.name}
              aria-invalid={Boolean(fieldErrors.name) || undefined}
              aria-describedby={fieldErrors.name ? 'store-name-error' : undefined}
              onChange={(e) => handleNameChange(e.target.value)}
              onBlur={() => onBlurField('name')}
            />
            {fieldErrors.name ? (
              <span id="store-name-error" className={styles.fieldError} role="alert">
                {fieldErrors.name}
              </span>
            ) : null}
          </label>
          <div className={styles.field}>
            <span className={styles.label}>Slug</span>
            <input
              className={styles.input}
              name="slug"
              maxLength={180}
              placeholder="создаётся автоматически из названия"
              value={storeForm.slug}
              aria-invalid={Boolean(fieldErrors.slug) || undefined}
              aria-describedby={fieldErrors.slug ? 'store-slug-error' : 'store-slug-hint'}
              onChange={(e) => {
                setSlugTouched(true);
                onClearFieldError('slug');
                setStoreForm((prev) => ({ ...prev, slug: e.target.value }));
              }}
              onBlur={() => onBlurField('slug')}
            />
            {fieldErrors.slug ? (
              <span id="store-slug-error" className={styles.fieldError} role="alert">
                {fieldErrors.slug}
              </span>
            ) : (
              <span id="store-slug-hint" className={styles.hint}>
                Создаётся автоматически из названия. После ручного изменения больше не перезаписывается.
              </span>
            )}
          </div>
          <div className={styles.field}>
            <span className={styles.label}>
              Категория {isCreate ? <span className={styles.requiredMark}>*</span> : null}
            </span>
            <FilterableSelect
              value={storeForm.categoryId}
              onChange={(value) => {
                onClearFieldError('categoryId');
                setStoreForm((prev) => ({ ...prev, categoryId: value }));
              }}
              options={categorySelectOptions}
              placeholder="— выберите категорию —"
              ariaLabel="Категория магазина"
              name="categoryId"
              invalid={Boolean(fieldErrors.categoryId)}
              describedBy={fieldErrors.categoryId ? 'store-category-error' : undefined}
              searchPlaceholder="Поиск категории…"
            />
            {fieldErrors.categoryId ? (
              <span id="store-category-error" className={styles.fieldError} role="alert">
                {fieldErrors.categoryId}
              </span>
            ) : null}
          </div>
          <div className={styles.field}>
            <span className={styles.label}>
              Арендатор{' '}
              {isCreate || canAssignTenant ? <span className={styles.requiredMark}>*</span> : null}
            </span>
            <FilterableSelect
              value={storeForm.tenantId}
              onChange={(value) => {
                onClearFieldError('tenantId');
                setStoreForm((prev) => ({ ...prev, tenantId: value }));
              }}
              options={tenantOptions}
              placeholder={canAssignTenant ? '— выберите арендатора —' : '— без арендатора —'}
              disabled={!canAssignTenant}
              ariaLabel="Арендатор магазина"
              name="tenantId"
              invalid={Boolean(fieldErrors.tenantId)}
              describedBy={fieldErrors.tenantId ? 'store-tenant-error' : undefined}
              searchPlaceholder="Поиск арендатора…"
            />
            {fieldErrors.tenantId ? (
              <span id="store-tenant-error" className={styles.fieldError} role="alert">
                {fieldErrors.tenantId}
              </span>
            ) : null}
            {!canAssignTenant ? (
              <span className={styles.hint}>
                Назначать арендатора магазину может только супер-администратор.
              </span>
            ) : null}
          </div>
          <label className={styles.field}>
            <span className={styles.label}>Кабинет / номер</span>
            <input
              className={styles.input}
              name="roomNumber"
              maxLength={80}
              placeholder="1-105"
              value={storeForm.roomNumber}
              aria-invalid={Boolean(fieldErrors.roomNumber) || undefined}
              aria-describedby={fieldErrors.roomNumber ? 'store-room-error' : undefined}
              onChange={(e) => {
                onClearFieldError('roomNumber');
                setStoreForm((prev) => ({ ...prev, roomNumber: e.target.value }));
              }}
              onBlur={() => onBlurField('roomNumber')}
            />
            {fieldErrors.roomNumber ? (
              <span id="store-room-error" className={styles.fieldError} role="alert">
                {fieldErrors.roomNumber}
              </span>
            ) : null}
          </label>
          <div className={styles.checkboxRow}>
            <label className={styles.checkboxField}>
              <input
                type="checkbox"
                name="isActive"
                checked={storeForm.isActive}
                onChange={(e) =>
                  setStoreForm((prev) => ({ ...prev, isActive: e.target.checked }))
                }
              />
              <span>Активен</span>
            </label>
            <label className={styles.checkboxField}>
              <input
                type="checkbox"
                name="isVisible"
                checked={storeForm.isVisible}
                onChange={(e) =>
                  setStoreForm((prev) => ({ ...prev, isVisible: e.target.checked }))
                }
              />
              <span>Видимый</span>
            </label>
          </div>

          <h3 className={styles.formSectionTitle}>Расположение на карте</h3>
          <div className={styles.field}>
            <span className={styles.label}>
              Этаж {isCreate ? <span className={styles.requiredMark}>*</span> : null}
            </span>
            <FilterableSelect
              value={storeForm.floorId}
              onChange={(value) => {
                onClearFieldError('floorId');
                setStoreForm((prev) => ({ ...prev, floorId: value }));
              }}
              options={floorOptions}
              placeholder="— выберите этаж —"
              ariaLabel="Этаж магазина"
              name="floorId"
              invalid={Boolean(fieldErrors.floorId)}
              describedBy={fieldErrors.floorId ? 'store-floor-error' : undefined}
              searchPlaceholder="Поиск этажа…"
            />
            {fieldErrors.floorId ? (
              <span id="store-floor-error" className={styles.fieldError} role="alert">
                {fieldErrors.floorId}
              </span>
            ) : null}
          </div>
          <div className={styles.field}>
            <span className={styles.label}>Позиция на карте (план 900×600)</span>
            <div className={styles.coordRow}>
              <input
                className={styles.input}
                name="mapX"
                type="number"
                min={0}
                placeholder="X"
                value={storeForm.mapX}
                aria-invalid={Boolean(fieldErrors.mapX) || undefined}
                aria-describedby={fieldErrors.mapX ? 'store-mapx-error' : undefined}
                onChange={(e) => {
                  onClearFieldError('mapX');
                  setStoreForm((prev) => ({ ...prev, mapX: e.target.value }));
                }}
                onBlur={() => onBlurField('mapX')}
              />
              <input
                className={styles.input}
                name="mapY"
                type="number"
                min={0}
                placeholder="Y"
                value={storeForm.mapY}
                aria-invalid={Boolean(fieldErrors.mapY) || undefined}
                aria-describedby={fieldErrors.mapY ? 'store-mapy-error' : undefined}
                onChange={(e) => {
                  onClearFieldError('mapY');
                  setStoreForm((prev) => ({ ...prev, mapY: e.target.value }));
                }}
                onBlur={() => onBlurField('mapY')}
              />
              <button
                type="button"
                className={styles.smallBtn}
                onClick={() => setPickerOpen(true)}
              >
                Поставить на карте
              </button>
            </div>
            {fieldErrors.mapX ? (
              <span id="store-mapx-error" className={styles.fieldError} role="alert">
                {fieldErrors.mapX}
              </span>
            ) : null}
            {fieldErrors.mapY ? (
              <span id="store-mapy-error" className={styles.fieldError} role="alert">
                {fieldErrors.mapY}
              </span>
            ) : null}
            <span className={styles.hint}>
              Координаты можно указать вручную или отметить позицию на плане этажа.
            </span>
          </div>

          <h3 className={styles.formSectionTitle}>Контакты и описание</h3>
          <label className={styles.field}>
            <span className={styles.label}>Описание</span>
            <textarea
              className={styles.textarea}
              name="description"
              value={storeForm.description}
              onChange={(e) =>
                setStoreForm((prev) => ({ ...prev, description: e.target.value }))
              }
            />
          </label>
          <label className={styles.field}>
            <span className={styles.label}>Телефон</span>
            <input
              className={styles.input}
              name="phone"
              type="tel"
              maxLength={32}
              placeholder="+7 999 000-00-00"
              value={storeForm.phone}
              aria-invalid={Boolean(fieldErrors.phone) || undefined}
              aria-describedby={fieldErrors.phone ? 'store-phone-error' : undefined}
              onChange={(e) => {
                onClearFieldError('phone');
                setStoreForm((prev) => ({ ...prev, phone: e.target.value }));
              }}
              onBlur={() => onBlurField('phone')}
            />
            {fieldErrors.phone ? (
              <span id="store-phone-error" className={styles.fieldError} role="alert">
                {fieldErrors.phone}
              </span>
            ) : null}
          </label>
          <label className={styles.field}>
            <span className={styles.label}>Email</span>
            <input
              className={styles.input}
              name="email"
              type="email"
              maxLength={255}
              placeholder="store@example.com"
              value={storeForm.email}
              aria-invalid={Boolean(fieldErrors.email) || undefined}
              aria-describedby={fieldErrors.email ? 'store-email-error' : undefined}
              onChange={(e) => {
                onClearFieldError('email');
                setStoreForm((prev) => ({ ...prev, email: e.target.value }));
              }}
              onBlur={() => onBlurField('email')}
            />
            {fieldErrors.email ? (
              <span id="store-email-error" className={styles.fieldError} role="alert">
                {fieldErrors.email}
              </span>
            ) : null}
          </label>
          <label className={styles.field}>
            <span className={styles.label}>Сайт</span>
            <input
              className={styles.input}
              name="website"
              maxLength={255}
              placeholder="example.com"
              value={storeForm.website}
              aria-invalid={Boolean(fieldErrors.website) || undefined}
              aria-describedby={fieldErrors.website ? 'store-website-error' : 'store-website-hint'}
              onChange={(e) => {
                onClearFieldError('website');
                setStoreForm((prev) => ({ ...prev, website: e.target.value }));
              }}
              onBlur={() => onBlurField('website')}
            />
            {fieldErrors.website ? (
              <span id="store-website-error" className={styles.fieldError} role="alert">
                {fieldErrors.website}
              </span>
            ) : (
              <span id="store-website-hint" className={styles.hint}>
                Можно указать без https:// — схема добавится автоматически.
              </span>
            )}
          </label>

          <h3 className={styles.formSectionTitle}>Часы работы</h3>
          <div className={styles.field}>
            <div className={styles.whEditor}>
              {WEEK_DAYS.map((day) => {
                const d = storeForm.workingHours[day.key];
                return (
                  <div
                    key={day.key}
                    className={`${styles.whRow} ${d.open ? '' : styles.whRowOff}`}
                  >
                    <label className={styles.whOpen}>
                      <input
                        type="checkbox"
                        checked={d.open}
                        onChange={(e) => updateWorkingHours(day.key, { open: e.target.checked })}
                      />
                      <span>{day.label}</span>
                    </label>
                    <div className={styles.whTimes}>
                      <input
                        type="time"
                        className={styles.input}
                        value={d.from}
                        disabled={!d.open}
                        aria-label={`${day.label}: время открытия`}
                        onChange={(e) => updateWorkingHours(day.key, { from: e.target.value })}
                      />
                      <span className={styles.whDash}>—</span>
                      <input
                        type="time"
                        className={styles.input}
                        value={d.to}
                        disabled={!d.open}
                        aria-label={`${day.label}: время закрытия`}
                        onChange={(e) => updateWorkingHours(day.key, { to: e.target.value })}
                      />
                    </div>
                    <em className={styles.whClosedTag}>выходной</em>
                  </div>
                );
              })}
            </div>
            {fieldErrors.workingHours ? (
              <span className={styles.fieldError} role="alert">
                {fieldErrors.workingHours}
              </span>
            ) : (
              <span className={styles.hint}>Отметьте дни и укажите время. Снятый чекбокс — выходной.</span>
            )}
          </div>

          <h3 className={styles.formSectionTitle}>Медиа</h3>
          <div className={styles.field}>
            <span className={styles.label}>Иконка / логотип</span>
            <div className={styles.coverField}>
              <input
                ref={logoFileInputRef}
                type="file"
                accept="image/*"
                onChange={onLogoUpload}
                style={{ display: 'none' }}
              />
              {logoUrl ? (
                <img className={styles.iconPreview} src={logoUrl} alt="" />
              ) : null}
              <button
                type="button"
                className={styles.uploadBtn}
                onClick={() => logoFileInputRef.current?.click()}
                disabled={uploadingCover}
              >
                Загрузить лого
              </button>
              {storeForm.logoAssetId ? (
                <button
                  type="button"
                  className={styles.uploadBtn}
                  onClick={() =>
                    setStoreForm((prev) => ({ ...prev, logoAssetId: '' }))
                  }
                >
                  Удалить лого
                </button>
              ) : null}
            </div>
            {imageAssets.length > 0 ? (
              <FilterableSelect
                value={storeForm.logoAssetId}
                onChange={(value) =>
                  setStoreForm((prev) => ({ ...prev, logoAssetId: value }))
                }
                options={imageAssets.map((asset) => ({
                  value: asset.id,
                  label: asset.originalName ?? asset.filename,
                }))}
                placeholder="— выбрать из загруженных —"
                ariaLabel="Логотип магазина из загруженных файлов"
                name="logoAssetId"
                searchPlaceholder="Поиск изображения…"
                minOptionsForSearch={5}
              />
            ) : null}
          </div>
          <div className={styles.field}>
            <span className={styles.label}>Обложка</span>
            <div className={styles.coverField}>
              <FilterableSelect
                value={storeForm.coverAssetId}
                onChange={(value) =>
                  setStoreForm((prev) => ({ ...prev, coverAssetId: value }))
                }
                options={imageAssets.map((asset) => ({
                  value: asset.id,
                  label: asset.originalName ?? asset.filename,
                }))}
                placeholder="— без обложки —"
                ariaLabel="Обложка магазина"
                name="coverAssetId"
                searchPlaceholder="Поиск изображения…"
                minOptionsForSearch={6}
              />
              <input
                ref={coverFileInputRef}
                type="file"
                accept="image/*"
                onChange={onCoverUpload}
                style={{ display: 'none' }}
              />
              <button
                type="button"
                className={styles.uploadBtn}
                onClick={() => coverFileInputRef.current?.click()}
                disabled={uploadingCover}
              >
                {uploadingCover ? 'Загрузка…' : 'Загрузить с ПК'}
              </button>
            </div>
          </div>
          {storeForm.coverAssetId ? (
            <div className={styles.coverPreview}>
              <img src={coverUrl} alt="" />
            </div>
          ) : null}
          <div className={styles.field}>
            <span className={styles.label}>Панорама 360°</span>
            <div className={styles.coverField}>
              <FilterableSelect
                value={storeForm.panoramaAssetId}
                onChange={(value) =>
                  setStoreForm((prev) => ({ ...prev, panoramaAssetId: value }))
                }
                options={imageAssets.map((asset) => ({
                  value: asset.id,
                  label: asset.originalName ?? asset.filename,
                }))}
                placeholder="— без панорамы —"
                ariaLabel="Панорама магазина"
                name="panoramaAssetId"
                searchPlaceholder="Поиск изображения…"
                minOptionsForSearch={6}
              />
              <input
                ref={panoramaFileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={onPanoramaUpload}
                style={{ display: 'none' }}
              />
              <button
                type="button"
                className={styles.uploadBtn}
                onClick={() => panoramaFileInputRef.current?.click()}
                disabled={uploadingCover}
              >
                {uploadingCover ? 'Загрузка…' : 'Загрузить панораму'}
              </button>
            </div>
            <span className={styles.hint}>Используйте панорамное изображение в формате 2:1.</span>
          </div>

          <h3 className={styles.formSectionTitle}>Дополнительно</h3>
          <label className={styles.field}>
            <span className={styles.label}>Ключевые слова</span>
            <input
              className={styles.input}
              name="searchKeywords"
              placeholder="coffee, cafe, кофе"
              value={storeForm.searchKeywords}
              onChange={(e) =>
                setStoreForm((prev) => ({ ...prev, searchKeywords: e.target.value }))
              }
            />
            <span className={styles.hint}>
              Через запятую или пробел — используются в поиске по магазинам.
            </span>
          </label>

          {storeForm.name ? (
            <div className={styles.preview}>
              <h3 className={styles.previewTitle}>Предпросмотр карточки</h3>
              <div className={styles.storePreviewCard}>
                {storeForm.coverAssetId ? (
                  <div className={styles.previewCover}>
                    <img src={coverUrl} alt="" />
                    {storeForm.logoAssetId ? (
                      <div className={styles.previewLogo}>
                        <img src={logoUrl} alt="" />
                      </div>
                    ) : null}
                  </div>
                ) : null}
                <div className={styles.previewBody}>
                  <div className={styles.previewTopRow}>
                    {storeForm.categoryId ? (
                      <span className={styles.previewCategory}>
                        {categoryOptions.find((c) => c.id === storeForm.categoryId)?.name ?? ''}
                      </span>
                    ) : null}
                    {storeForm.workingHours ? (
                      <span className={styles.previewHours}>
                        {formatWorkingHoursFromForm(storeForm.workingHours)}
                      </span>
                    ) : null}
                  </div>
                  <h4 className={styles.previewName}>{storeForm.name}</h4>
                  {storeForm.floorId ? (
                    <p className={styles.previewFloor}>
                      {floors.find((f) => f.id === storeForm.floorId)?.number ?? ''} этаж
                    </p>
                  ) : null}
                </div>
              </div>
            </div>
          ) : null}
        </div>
      </Modal>
      <UnsavedChangesModal
        open={confirmCloseOpen}
        onStay={() => setConfirmCloseOpen(false)}
        onDiscard={() => {
          setConfirmCloseOpen(false);
          closeForm();
        }}
      />
      <StorePositionPicker
        open={pickerOpen}
        floorId={storeForm.floorId}
        floorNumber={floors.find((f) => f.id === storeForm.floorId)?.number}
        initialX={storeForm.mapX}
        initialY={storeForm.mapY}
        referenceMarkers={pickerReferenceMarkers}
        onClose={() => setPickerOpen(false)}
        onPick={(x, y) => {
          setStoreForm((prev) => ({ ...prev, mapX: String(x), mapY: String(y) }));
          onClearFieldError('mapX');
          onClearFieldError('mapY');
          setPickerOpen(false);
        }}
      />
    </>
  );
}
