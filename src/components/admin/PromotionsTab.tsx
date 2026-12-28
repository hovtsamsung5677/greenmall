import React, { useEffect, useState } from 'react';
import type { ApiStore, ApiFileAsset, ApiTenant } from '@api/types';
import Modal from '@components/admin/Modal';
import AdminPagination, { ADMIN_PAGE_SIZE } from '@components/admin/AdminPagination';
import UnsavedChangesModal from '@components/admin/UnsavedChangesModal';
import DeleteConfirmModal from '@components/admin/DeleteConfirmModal';
import FilterableSelect from '@components/admin/FilterableSelect';
import styles from '@styles/AdminPage.module.css';
import {
  type CreatePromotionInput,
  type PromotionAdmin,
} from '@api/promotionsAdmin';
import { uploadFileAsset, resolveAssetUrl } from '@api/fileAssets';
import {
  isoToLocalDateTimeInput,
  localDateTimeInputToIso,
  slugify,
  type FieldErrors,
} from '@utils/adminValidation';

export type PromotionForm = Omit<CreatePromotionInput, 'sortOrder'> & {
  id?: string | null;
  sortOrder: string;
};

export type PromotionsTabProps = {
  promotions: PromotionAdmin[];
  filteredPromotions: PromotionAdmin[];
  promotionForm: PromotionForm;
  setPromotionForm: React.Dispatch<React.SetStateAction<PromotionForm>>;
  editingPromotionId: string | null;
  setEditingPromotionId: (id: string | null) => void;
  actionLoading: string | null;
  stores: ApiStore[];
  tenants: ApiTenant[];
  fileAssets: ApiFileAsset[];
  error: string | null;
  setError: (error: string | null) => void;
  fieldErrors: FieldErrors;
  onBlurField: (field: string) => void;
  onClearFieldError: (field: string) => void;
  isDirty: boolean;
  canAssignTenant: boolean;
  canEdit?: boolean;
  onSubmit: () => Promise<void>;
  onRemove: (id: string) => Promise<void>;
  onRestore: (id: string) => Promise<void>;
  onAddNew: () => void;
  onEdit: (promotion: PromotionAdmin) => void;
};

export default function PromotionsTab({
  promotions,
  filteredPromotions,
  promotionForm,
  setPromotionForm,
  editingPromotionId,
  setEditingPromotionId,
  actionLoading,
  stores,
  tenants,
  fileAssets: initialFileAssets,
  error,
  setError,
  fieldErrors,
  onBlurField,
  onClearFieldError,
  isDirty,
  canAssignTenant,
  canEdit = true,
  onSubmit,
  onRemove,
  onRestore,
  onAddNew,
  onEdit,
}: PromotionsTabProps) {
  const [fileAssets, setFileAssets] = React.useState<ApiFileAsset[]>(initialFileAssets);
  const [uploading, setUploading] = React.useState(false);
  const [slugTouched, setSlugTouched] = useState(false);
  const [confirmCloseOpen, setConfirmCloseOpen] = useState(false);
  // Показывать скрытые и удалённые акции; по умолчанию скрыты.
  const [showHidden, setShowHidden] = useState(false);

  React.useEffect(() => {
    setFileAssets(initialFileAssets);
  }, [initialFileAssets]);

  useEffect(() => {
    setSlugTouched(Boolean(editingPromotionId && editingPromotionId !== 'new'));
  }, [editingPromotionId]);

  async function handleFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploading(true);
    setError(null);
    try {
      const asset = await uploadFileAsset(file, 'IMAGE');
      setFileAssets((prev) => [asset, ...prev]);
      setPromotionForm((prev) => ({ ...prev, imageAssetId: asset.id }));
      onClearFieldError('imageAssetId');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось загрузить изображение');
    } finally {
      setUploading(false);
      if (e.target) {
        e.target.value = '';
      }
    }
  }

  function handleTitleChange(value: string) {
    onClearFieldError('title');
    setPromotionForm((prev) => ({
      ...prev,
      title: value,
      slug: slugTouched ? prev.slug : slugify(value),
    }));
    if (!slugTouched) onClearFieldError('slug');
  }

  const previewAsset = React.useMemo(() => {
    return fileAssets.find((a) => a.id === promotionForm.imageAssetId) ?? null;
  }, [promotionForm.imageAssetId, fileAssets]);

  const visiblePromotions = showHidden
    ? filteredPromotions
    : filteredPromotions.filter((promotion) => promotion.isActive && !promotion.deletedAt);
  const [page, setPage] = useState(1);

  React.useEffect(() => {
    setPage(1);
  }, [filteredPromotions, showHidden]);

  const totalPages = Math.max(1, Math.ceil(visiblePromotions.length / ADMIN_PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const pagedPromotions = visiblePromotions.slice(
    (currentPage - 1) * ADMIN_PAGE_SIZE,
    currentPage * ADMIN_PAGE_SIZE,
  );

  const isOpen = editingPromotionId !== null;
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<{ id: string; name: string } | null>(null);
  const isEditing = editingPromotionId !== null && editingPromotionId !== 'new';
  const isActive = promotionForm.isActive ?? true;

  const selectedStore = promotionForm.storeId
    ? stores.find((store) => store.id === promotionForm.storeId) ?? null
    : null;
  const derivedTenant = selectedStore?.tenantId
    ? tenants.find((tenant) => tenant.id === selectedStore.tenantId) ?? null
    : null;

  const closeForm = () => {
    setError(null);
    setConfirmCloseOpen(false);
    setEditingPromotionId(null);
    onAddNew();
  };

  const requestClose = () => {
    if (isDirty) {
      setConfirmCloseOpen(true);
      return;
    }
    closeForm();
  };

  const storeOptions = stores.map((store) => ({
    value: store.id,
    label: `${store.name} (${store.slug})${store.isActive && store.isVisible ? '' : ' — неактивен'}`,
  }));
  const tenantOptions = tenants.map((tenant) => ({
    value: tenant.id,
    label: `${tenant.name} (${tenant.slug})${tenant.isActive ? '' : ' — неактивен'}`,
  }));
  const imageOptions = fileAssets
    .filter((asset) => asset.mimeType?.startsWith('image/'))
    .map((asset) => ({
      value: asset.id,
      label: asset.originalName ?? asset.filename,
    }));

  return (
    <>
      {error && !isOpen ? <p className={styles.error} role="alert">{error}</p> : null}
      <div className={styles.layout}>
        <section className={styles.panel}>
          <div className={styles.panelHeader}>
            <div className={styles.panelHeaderText}>
              <h2 className={styles.panelTitle}>Акции</h2>
              <span className={styles.panelSubtitle}>
                Всего {promotions.length} · показано {pagedPromotions.length} из {visiblePromotions.length}
              </span>
            </div>
            <div className={styles.panelHeaderRight}>
              <label className={styles.checkbox}>
                <input
                  type="checkbox"
                  checked={showHidden}
                  onChange={(e) => setShowHidden(e.target.checked)}
                />
                <span>Показать скрытые</span>
              </label>
              {canEdit ? (
                <button
                  className={styles.primaryBtn}
                  type="button"
                  onClick={() => {
                    setError(null);
                    onAddNew();
                    setEditingPromotionId('new');
                  }}
                  disabled={actionLoading !== null}
                >
                  <span aria-hidden="true">＋</span>
                  Создать акцию
                </button>
              ) : null}
            </div>
          </div>
          <div className={styles.list}>
            {visiblePromotions.length === 0 ? (
              <p className={styles.empty}>Акции не найдены</p>
            ) : (
              pagedPromotions.map((promotion) => (
                <div key={promotion.id} className={styles.item}>
                  <div style={{ display: 'flex', gap: 12, alignItems: 'flex-start' }}>
                    {promotion.imageAsset ? (
                      <img src={resolveAssetUrl(promotion.imageAsset.url)} alt={promotion.title} style={{ width: 56, height: 56, objectFit: 'cover', borderRadius: 8 }} />
                    ) : null}
                    <div>
                      <div className={styles.itemTitle}>{promotion.title}</div>
                      <div className={styles.itemMeta}>
                        slug: {promotion.slug} ·{' '}
                        {promotion.deletedAt ? 'Удалена' : promotion.isActive ? 'Активна' : 'Скрыта'} ·{' '}
                        {promotion.sortOrder}
                      </div>
                      {promotion.store ? <div className={styles.itemMeta}>Магазин: {promotion.store.name}</div> : null}
                      {promotion.startsAt ? <div className={styles.itemMeta}>Начало: {new Date(promotion.startsAt).toLocaleString()}</div> : null}
                      {promotion.endsAt ? <div className={styles.itemMeta}>Конец: {new Date(promotion.endsAt).toLocaleString()}</div> : null}
                    </div>
                  </div>
                  {canEdit ? (
                    <div className={styles.itemActions}>
                      {promotion.deletedAt ? (
                        <button
                          className={styles.smallBtn}
                          type="button"
                          onClick={() => onRestore(promotion.id)}
                          disabled={
                            actionLoading === `restore-promotion-${promotion.id}` ||
                            actionLoading !== null
                          }
                        >
                          {actionLoading === `restore-promotion-${promotion.id}` ? '...' : 'Восстановить'}
                        </button>
                      ) : null}
                      <button className={styles.smallBtn} type="button" onClick={() => onEdit(promotion)}>
                        Редактировать
                      </button>
                      {!promotion.deletedAt ? (
                        <button
                          className={styles.dangerBtn}
                          type="button"
                          onClick={() => {
                            setDeleteTarget({ id: promotion.id, name: promotion.title });
                            setDeleteOpen(true);
                          }}
                          disabled={actionLoading === `delete-promotion-${promotion.id}` || deleteOpen}
                        >
                          {actionLoading === `delete-promotion-${promotion.id}` ? '...' : 'Удалить'}
                        </button>
                      ) : null}
                    </div>
                  ) : null}
                </div>
              ))
            )}
          </div>
          <AdminPagination
            page={currentPage}
            totalPages={totalPages}
            onChange={setPage}
          />
        </section>
      </div>

      <DeleteConfirmModal
        open={deleteOpen}
        title="Удалить акцию"
        message={`Акция «${deleteTarget?.name ?? ''}» будет снята с публикации и удалена из списка. Связанные магазин и арендатор останутся без изменений.`}
        confirmLabel="Удалить"
        cancelLabel="Отмена"
        busy={actionLoading === `delete-promotion-${deleteTarget?.id ?? ''}`}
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
        title={isEditing ? `Редактировать ${promotionForm.title.trim() || 'акцию'}` : 'Новая акция'}
        subtitle="Предложения магазинов, сроки и публикация."
        open={canEdit && isOpen && !confirmCloseOpen}
        onClose={requestClose}
        labelledBy="promotion-modal-title"
        error={error}
        footer={
          <>
            {isDirty ? (
              <span className={styles.dirtyHint}>Есть несохранённые изменения</span>
            ) : null}
            <button className={styles.ghostBtn} type="button" onClick={closeForm}>
              Отмена
            </button>
            <button
              className={styles.primaryBtn}
              type="button"
              onClick={onSubmit}
              disabled={actionLoading !== null}
            >
              {actionLoading === 'new-promotion' || actionLoading === editingPromotionId
                ? 'Сохранение…'
                : isEditing
                ? 'Сохранить'
                : 'Создать'}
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
              name="title"
              maxLength={200}
              value={promotionForm.title}
              aria-invalid={Boolean(fieldErrors.title) || undefined}
              aria-describedby={fieldErrors.title ? 'promotion-title-error' : undefined}
              onChange={(e) => handleTitleChange(e.target.value)}
              onBlur={() => onBlurField('title')}
            />
            {fieldErrors.title ? (
              <span id="promotion-title-error" className={styles.fieldError} role="alert">
                {fieldErrors.title}
              </span>
            ) : null}
          </label>
          <div className={styles.field}>
            <span className={styles.label}>Slug <span className={styles.requiredMark}>*</span></span>
            <input
              className={styles.input}
              name="slug"
              maxLength={200}
              placeholder="создаётся автоматически из названия"
              value={promotionForm.slug}
              aria-invalid={Boolean(fieldErrors.slug) || undefined}
              aria-describedby={fieldErrors.slug ? 'promotion-slug-error' : 'promotion-slug-hint'}
              onChange={(e) => {
                setSlugTouched(true);
                onClearFieldError('slug');
                setPromotionForm((prev) => ({ ...prev, slug: e.target.value }));
              }}
              onBlur={() => onBlurField('slug')}
            />
            {fieldErrors.slug ? (
              <span id="promotion-slug-error" className={styles.fieldError} role="alert">
                {fieldErrors.slug}
              </span>
            ) : (
              <span id="promotion-slug-hint" className={styles.hint}>
                Создаётся автоматически из названия. После ручного изменения больше не перезаписывается.
              </span>
            )}
          </div>
          <label className={styles.field}>
            <span className={styles.label}>Описание</span>
            <textarea
              className={styles.textarea}
              name="description"
              maxLength={5000}
              value={promotionForm.description ?? ''}
              aria-invalid={Boolean(fieldErrors.description) || undefined}
              aria-describedby={fieldErrors.description ? 'promotion-description-error' : undefined}
              onChange={(e) => {
                onClearFieldError('description');
                setPromotionForm((prev) => ({ ...prev, description: e.target.value }));
              }}
              onBlur={() => onBlurField('description')}
            />
            {fieldErrors.description ? (
              <span id="promotion-description-error" className={styles.fieldError} role="alert">
                {fieldErrors.description}
              </span>
            ) : null}
          </label>
          <label className={styles.field}>
            <span className={styles.label}>Условия</span>
            <textarea
              className={styles.textarea}
              name="terms"
              maxLength={20000}
              value={promotionForm.terms ?? ''}
              aria-invalid={Boolean(fieldErrors.terms) || undefined}
              aria-describedby={fieldErrors.terms ? 'promotion-terms-error' : undefined}
              onChange={(e) => {
                onClearFieldError('terms');
                setPromotionForm((prev) => ({ ...prev, terms: e.target.value }));
              }}
              onBlur={() => onBlurField('terms')}
            />
            {fieldErrors.terms ? (
              <span id="promotion-terms-error" className={styles.fieldError} role="alert">
                {fieldErrors.terms}
              </span>
            ) : null}
          </label>

          <h3 className={styles.formSectionTitle}>Магазин и арендатор</h3>
          <div className={styles.field}>
            <span className={styles.label}>
              Магазин {isActive ? <span className={styles.requiredMark}>*</span> : null}
            </span>
            <FilterableSelect
              value={promotionForm.storeId ?? ''}
              onChange={(value) => {
                const storeId = value || null;
                const store = storeId ? stores.find((item) => item.id === storeId) : null;
                onClearFieldError('storeId');
                onClearFieldError('tenantId');
                setPromotionForm((prev) => ({
                  ...prev,
                  storeId,
                  tenantId: store ? store.tenantId ?? null : null,
                }));
              }}
              options={storeOptions}
              placeholder="— без магазина —"
              ariaLabel="Магазин акции"
              name="storeId"
              invalid={Boolean(fieldErrors.storeId)}
              describedBy={fieldErrors.storeId ? 'promotion-store-error' : 'promotion-store-hint'}
              searchPlaceholder="Поиск магазина…"
              onBlur={() => onBlurField('storeId')}
            />
            {fieldErrors.storeId ? (
              <span id="promotion-store-error" className={styles.fieldError} role="alert">
                {fieldErrors.storeId}
              </span>
            ) : isActive ? (
              <span id="promotion-store-hint" className={styles.hint}>
                Для активной акции магазин обязателен. Арендатор определяется по магазину.
              </span>
            ) : (
              <span id="promotion-store-hint" className={styles.hint}>
                Для черновика магазин можно не выбирать.
              </span>
            )}
          </div>
          <div className={styles.field}>
            <span className={styles.label}>Арендатор</span>
            {selectedStore ? (
              <>
                <div className={styles.readOnlyValue} aria-live="polite">
                  {derivedTenant
                    ? `${derivedTenant.name} (${derivedTenant.slug})`
                    : 'У выбранного магазина не указан арендатор'}
                </div>
                <span className={styles.hint}>
                  Арендатор берётся из выбранного магазина и не редактируется здесь.
                </span>
              </>
            ) : canAssignTenant ? (
              <>
                <FilterableSelect
                  value={promotionForm.tenantId ?? ''}
                  onChange={(value) => {
                    onClearFieldError('tenantId');
                    setPromotionForm((prev) => ({ ...prev, tenantId: value || null }));
                  }}
                  options={tenantOptions}
                  placeholder="— без арендатора —"
                  ariaLabel="Арендатор акции"
                  name="tenantId"
                  invalid={Boolean(fieldErrors.tenantId)}
                  describedBy={fieldErrors.tenantId ? 'promotion-tenant-error' : 'promotion-tenant-hint'}
                  searchPlaceholder="Поиск арендатора…"
                  onBlur={() => onBlurField('tenantId')}
                />
                {fieldErrors.tenantId ? (
                  <span id="promotion-tenant-error" className={styles.fieldError} role="alert">
                    {fieldErrors.tenantId}
                  </span>
                ) : (
                  <span id="promotion-tenant-hint" className={styles.hint}>
                    Для черновика можно выбрать вручную. Для публикации нужен магазин с арендатором.
                  </span>
                )}
              </>
            ) : (
              <>
                <div className={styles.readOnlyValue}>
                  Определяется автоматически по выбранному магазину
                </div>
                {fieldErrors.tenantId ? (
                  <span className={styles.fieldError} role="alert">
                    {fieldErrors.tenantId}
                  </span>
                ) : null}
              </>
            )}
          </div>

          <h3 className={styles.formSectionTitle}>Медиа</h3>
          <div className={styles.field}>
            <span className={styles.label}>Изображение</span>
            <FilterableSelect
              value={promotionForm.imageAssetId ?? ''}
              onChange={(value) => {
                onClearFieldError('imageAssetId');
                setPromotionForm((prev) => ({ ...prev, imageAssetId: value || null }));
              }}
              options={imageOptions}
              placeholder="— без изображения —"
              ariaLabel="Изображение акции"
              name="imageAssetId"
              searchPlaceholder="Поиск изображения…"
              minOptionsForSearch={5}
            />
            <input
              type="file"
              accept="image/*"
              onChange={handleFileUpload}
              disabled={uploading}
              style={{ marginTop: 8 }}
            />
            {uploading ? <span className={styles.hint}>Загрузка изображения…</span> : null}
            <span className={styles.hint}>
              Рекомендуемый размер: 800×400 px. Поддерживаются JPG, PNG, GIF, WEBP.
            </span>
          </div>
          {previewAsset ? (
            <div className={styles.preview}>
              <div className={styles.storePreviewCard}>
                <div className={styles.previewCover} style={{ aspectRatio: 'auto' }}>
                  <img src={resolveAssetUrl(previewAsset.url)} alt={promotionForm.title || 'Preview'} />
                </div>
              </div>
            </div>
          ) : null}

          <h3 className={styles.formSectionTitle}>Период и публикация</h3>
          <label className={styles.checkboxField}>
            <input
              type="checkbox"
              name="isActive"
              checked={isActive}
              onChange={(e) => {
                onClearFieldError('startsAt');
                onClearFieldError('endsAt');
                onClearFieldError('storeId');
                setPromotionForm((prev) => ({ ...prev, isActive: e.target.checked }));
              }}
            />
            <span>Активна (опубликовать)</span>
          </label>
          <label className={styles.field}>
            <span className={styles.label}>
              Дата начала {isActive ? <span className={styles.requiredMark}>*</span> : null}
            </span>
            <input
              className={styles.input}
              name="startsAt"
              type="datetime-local"
              value={isoToLocalDateTimeInput(promotionForm.startsAt)}
              aria-invalid={Boolean(fieldErrors.startsAt) || undefined}
              aria-describedby={fieldErrors.startsAt ? 'promotion-starts-error' : undefined}
              onChange={(e) => {
                onClearFieldError('startsAt');
                onClearFieldError('endsAt');
                setPromotionForm((prev) => ({
                  ...prev,
                  startsAt: localDateTimeInputToIso(e.target.value),
                }));
              }}
              onBlur={() => onBlurField('startsAt')}
            />
            {fieldErrors.startsAt ? (
              <span id="promotion-starts-error" className={styles.fieldError} role="alert">
                {fieldErrors.startsAt}
              </span>
            ) : null}
          </label>
          <label className={styles.field}>
            <span className={styles.label}>
              Дата окончания {isActive ? <span className={styles.requiredMark}>*</span> : null}
            </span>
            <input
              className={styles.input}
              name="endsAt"
              type="datetime-local"
              value={isoToLocalDateTimeInput(promotionForm.endsAt)}
              aria-invalid={Boolean(fieldErrors.endsAt) || undefined}
              aria-describedby={fieldErrors.endsAt ? 'promotion-ends-error' : 'promotion-ends-hint'}
              onChange={(e) => {
                onClearFieldError('endsAt');
                setPromotionForm((prev) => ({
                  ...prev,
                  endsAt: localDateTimeInputToIso(e.target.value),
                }));
              }}
              onBlur={() => onBlurField('endsAt')}
            />
            {fieldErrors.endsAt ? (
              <span id="promotion-ends-error" className={styles.fieldError} role="alert">
                {fieldErrors.endsAt}
              </span>
            ) : (
              <span id="promotion-ends-hint" className={styles.hint}>
                Для активной акции обе даты обязательны, окончание позже начала.
              </span>
            )}
          </label>
          <label className={styles.field}>
            <span className={styles.label}>Порядок</span>
            <input
              className={styles.input}
              name="sortOrder"
              type="number"
              min={0}
              max={1000000}
              step={1}
              value={promotionForm.sortOrder}
              aria-invalid={Boolean(fieldErrors.sortOrder) || undefined}
              aria-describedby={fieldErrors.sortOrder ? 'promotion-sort-error' : 'promotion-sort-hint'}
              onChange={(e) => {
                onClearFieldError('sortOrder');
                setPromotionForm((prev) => ({ ...prev, sortOrder: e.target.value }));
              }}
              onBlur={() => onBlurField('sortOrder')}
            />
            {fieldErrors.sortOrder ? (
              <span id="promotion-sort-error" className={styles.fieldError} role="alert">
                {fieldErrors.sortOrder}
              </span>
            ) : (
              <span id="promotion-sort-hint" className={styles.hint}>
                Чем меньше число, тем выше акция в списке. Можно оставить пустым — будет 0.
              </span>
            )}
          </label>

          <h3 className={styles.formSectionTitle}>Кнопка</h3>
          <label className={styles.field}>
            <span className={styles.label}>Текст кнопки</span>
            <input
              className={styles.input}
              name="buttonText"
              maxLength={120}
              value={promotionForm.buttonText ?? ''}
              aria-invalid={Boolean(fieldErrors.buttonText) || undefined}
              aria-describedby={fieldErrors.buttonText ? 'promotion-buttontext-error' : undefined}
              onChange={(e) => {
                onClearFieldError('buttonText');
                setPromotionForm((prev) => ({ ...prev, buttonText: e.target.value }));
              }}
              onBlur={() => onBlurField('buttonText')}
            />
            {fieldErrors.buttonText ? (
              <span id="promotion-buttontext-error" className={styles.fieldError} role="alert">
                {fieldErrors.buttonText}
              </span>
            ) : null}
          </label>
          <label className={styles.field}>
            <span className={styles.label}>Ссылка кнопки</span>
            <input
              className={styles.input}
              name="buttonUrl"
              maxLength={2048}
              placeholder="/stores/... или https://..."
              value={promotionForm.buttonUrl ?? ''}
              aria-invalid={Boolean(fieldErrors.buttonUrl) || undefined}
              aria-describedby={fieldErrors.buttonUrl ? 'promotion-buttonurl-error' : undefined}
              onChange={(e) => {
                onClearFieldError('buttonUrl');
                setPromotionForm((prev) => ({ ...prev, buttonUrl: e.target.value }));
              }}
              onBlur={() => onBlurField('buttonUrl')}
            />
            {fieldErrors.buttonUrl ? (
              <span id="promotion-buttonurl-error" className={styles.fieldError} role="alert">
                {fieldErrors.buttonUrl}
              </span>
            ) : null}
          </label>
        </div>
      </Modal>
      <UnsavedChangesModal
        open={confirmCloseOpen}
        onStay={() => setConfirmCloseOpen(false)}
        onDiscard={closeForm}
      />
    </>
  );
}
