import React, { useState } from 'react';
import type { ApiTenant, ApiFileAsset } from '@api/types';
import { resolveAssetUrl } from '@api/fileAssets';
import Modal from '@components/admin/Modal';
import UnsavedChangesModal from '@components/admin/UnsavedChangesModal';
import DeleteConfirmModal from '@components/admin/DeleteConfirmModal';
import AdminPagination, { ADMIN_PAGE_SIZE } from '@components/admin/AdminPagination';
import FilterableSelect from '@components/admin/FilterableSelect';
import type { FieldErrors } from '@utils/adminValidation';
import styles from '@styles/AdminPage.module.css';

export type AdminTenantForm = {
  name: string;
  legalName: string;
  description: string;
  phone: string;
  email: string;
  website: string;
  logoAssetId: string;
  isActive: boolean;
};

export function tenantToForm(tenant: ApiTenant): AdminTenantForm {
  return {
    name: tenant.name,
    legalName: tenant.legalName ?? '',
    description: tenant.description ?? '',
    phone: tenant.phone ?? '',
    email: tenant.email ?? '',
    website: tenant.website ?? '',
    logoAssetId: tenant.logoAsset?.id ?? '',
    isActive: tenant.isActive,
  };
}

export const emptyTenantForm: AdminTenantForm = {
  name: '',
  legalName: '',
  description: '',
  phone: '',
  email: '',
  website: '',
  logoAssetId: '',
  isActive: true,
};

export type TenantsTabProps = {
  tenants: ApiTenant[];
  filteredTenants: ApiTenant[];
  tenantForm: AdminTenantForm;
  setTenantForm: React.Dispatch<React.SetStateAction<AdminTenantForm>>;
  editingTenantId: string | null;
  setEditingTenantId: (id: string | null) => void;
  actionLoading: string | null;
  fileAssets: ApiFileAsset[];
  error: string | null;
  setError: (error: string | null) => void;
  fieldErrors: FieldErrors;
  onBlurField: (field: string) => void;
  onClearFieldError: (field: string) => void;
  isDirty: boolean;
  onSubmit: () => Promise<void>;
  onRemove: (id: string) => Promise<void>;
  onAddNew: () => void;
  onTenantLogoUpload: (e: React.ChangeEvent<HTMLInputElement>) => Promise<void>;
  uploadingTenantLogo: boolean;
  tenantLogoFileInputRef: React.RefObject<HTMLInputElement | null>;
};

export default function TenantsTab({
  tenants,
  filteredTenants,
  tenantForm,
  setTenantForm,
  editingTenantId,
  setEditingTenantId,
  actionLoading,
  fileAssets,
  error,
  setError,
  fieldErrors,
  onBlurField,
  onClearFieldError,
  isDirty,
  onSubmit,
  onRemove,
  onAddNew,
  onTenantLogoUpload,
  uploadingTenantLogo,
  tenantLogoFileInputRef,
}: TenantsTabProps) {
  const isOpen = editingTenantId !== null;
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<{ id: string; name: string } | null>(null);
  const [confirmCloseOpen, setConfirmCloseOpen] = useState(false);
  // Показывать скрытых арендаторов (isActive === false); по умолчанию скрыты.
  const [showHidden, setShowHidden] = useState(false);
  const visibleTenants = showHidden
    ? filteredTenants
    : filteredTenants.filter((tenant) => tenant.isActive);
  const [page, setPage] = useState(1);

  React.useEffect(() => {
    setPage(1);
  }, [filteredTenants, showHidden]);

  const totalPages = Math.max(1, Math.ceil(visibleTenants.length / ADMIN_PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const pagedTenants = visibleTenants.slice(
    (currentPage - 1) * ADMIN_PAGE_SIZE,
    currentPage * ADMIN_PAGE_SIZE,
  );
  const imageAssets = fileAssets.filter((asset) => asset.mimeType?.startsWith('image/'));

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

  return (
    <>
      {error && !isOpen ? <p className={styles.error} role="alert">{error}</p> : null}

      <section className={styles.panel}>
        <div className={styles.panelHeader}>
          <div className={styles.panelHeaderText}>
            <h2 className={styles.panelTitle}>Арендаторы</h2>
            <span className={styles.panelSubtitle}>
              Всего {tenants.length} · показано {visibleTenants.length}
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
            <button
              className={styles.primaryBtn}
              type="button"
              onClick={() => {
                setError(null);
                onAddNew();
                setEditingTenantId('new');
              }}
              disabled={actionLoading !== null}
            >
              <span aria-hidden="true">＋</span>
              Создать арендатора
            </button>
          </div>
        </div>
        <div className={styles.list}>
          {tenants.length === 0 ? (
            <p className={styles.empty}>Арендаторы не найдены</p>
          ) : visibleTenants.length === 0 ? (
            <p className={styles.empty}>Ничего не найдено по запросу</p>
          ) : (
            pagedTenants.map((tenant) => (
              <div key={tenant.id} className={styles.item}>
                <div className={styles.itemMain}>
                  {tenant.logoAsset?.url ? (
                    <img
                      className={styles.assetThumb}
                      src={resolveAssetUrl(tenant.logoAsset.url) ?? ''}
                      alt={tenant.name}
                    />
                  ) : null}
                  <div>
                    <div className={styles.itemTitle}>{tenant.name}</div>
                    <div className={styles.itemMeta}>
                      {tenant.isActive ? 'Активен' : 'Скрыт'}
                      {tenant.phone ? ` · ${tenant.phone}` : ''}
                      {tenant.email ? ` · ${tenant.email}` : ''}
                    </div>
                  </div>
                </div>
                <div className={styles.itemActions}>
                  <button
                    className={styles.smallBtn}
                    type="button"
                    onClick={() => {
                      setError(null);
                      setEditingTenantId(tenant.id);
                      setTenantForm(tenantToForm(tenant));
                    }}
                  >
                    Редактировать
                  </button>
                  <button
                    className={styles.dangerBtn}
                    type="button"
                    onClick={() => {
                      setDeleteTarget({ id: tenant.id, name: tenant.name });
                      setDeleteOpen(true);
                    }}
                    disabled={
                      !tenant.isActive ||
                      actionLoading === `delete-tenant-${tenant.id}` ||
                      deleteOpen
                    }
                    title={!tenant.isActive ? 'Арендатор уже скрыт' : undefined}
                  >
                    {actionLoading === `delete-tenant-${tenant.id}`
                      ? '...'
                      : tenant.isActive
                        ? 'Скрыть'
                        : 'Скрыт'}
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
        <AdminPagination page={currentPage} totalPages={totalPages} onChange={setPage} />
      </section>

      <DeleteConfirmModal
        open={deleteOpen}
        title="Скрыть арендатора"
        message={`Арендатор «${deleteTarget?.name ?? ''}» будет деактивирован и скрыт. Его магазины и акции перестанут отображаться в публичных разделах.`}
        confirmLabel="Скрыть"
        cancelLabel="Отмена"
        busy={actionLoading === `delete-tenant-${deleteTarget?.id ?? ''}`}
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
          editingTenantId && editingTenantId !== 'new'
            ? `Редактировать ${tenantForm.name.trim() || 'арендатора'}`
            : 'Новый арендатор'
        }
        subtitle="Контакты и данные компаний торгового центра."
        onClose={requestClose}
        labelledBy="tenant-modal-title"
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
              {editingTenantId && editingTenantId !== 'new' ? 'Сохранить' : 'Создать'}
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
              value={tenantForm.name}
              aria-invalid={Boolean(fieldErrors.name) || undefined}
              aria-describedby={fieldErrors.name ? 'tenant-name-error' : undefined}
              onChange={(e) => {
                onClearFieldError('name');
                setTenantForm((prev: AdminTenantForm) => ({ ...prev, name: e.target.value }));
              }}
              onBlur={() => onBlurField('name')}
            />
            {fieldErrors.name ? (
              <span id="tenant-name-error" className={styles.fieldError} role="alert">
                {fieldErrors.name}
              </span>
            ) : null}
          </label>
          <label className={styles.field}>
            <span className={styles.label}>Юридическое название</span>
            <input
              className={styles.input}
              name="legalName"
              maxLength={200}
              value={tenantForm.legalName}
              aria-invalid={Boolean(fieldErrors.legalName) || undefined}
              aria-describedby={fieldErrors.legalName ? 'tenant-legal-error' : undefined}
              onChange={(e) => {
                onClearFieldError('legalName');
                setTenantForm((prev: AdminTenantForm) => ({ ...prev, legalName: e.target.value }));
              }}
              onBlur={() => onBlurField('legalName')}
            />
            {fieldErrors.legalName ? (
              <span id="tenant-legal-error" className={styles.fieldError} role="alert">
                {fieldErrors.legalName}
              </span>
            ) : null}
          </label>
          <label className={styles.checkboxField}>
            <input
              type="checkbox"
              name="isActive"
              checked={tenantForm.isActive}
              onChange={(e) =>
                setTenantForm((prev: AdminTenantForm) => ({ ...prev, isActive: e.target.checked }))
              }
            />
            <span>Активен</span>
          </label>

          <h3 className={styles.formSectionTitle}>Контакты</h3>
          <label className={styles.field}>
            <span className={styles.label}>Телефон</span>
            <input
              className={styles.input}
              name="phone"
              type="tel"
              maxLength={32}
              placeholder="+7 999 000-00-00"
              value={tenantForm.phone}
              aria-invalid={Boolean(fieldErrors.phone) || undefined}
              aria-describedby={fieldErrors.phone ? 'tenant-phone-error' : undefined}
              onChange={(e) => {
                onClearFieldError('phone');
                setTenantForm((prev: AdminTenantForm) => ({ ...prev, phone: e.target.value }));
              }}
              onBlur={() => onBlurField('phone')}
            />
            {fieldErrors.phone ? (
              <span id="tenant-phone-error" className={styles.fieldError} role="alert">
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
              placeholder="manager@example.com"
              value={tenantForm.email}
              aria-invalid={Boolean(fieldErrors.email) || undefined}
              aria-describedby={fieldErrors.email ? 'tenant-email-error' : undefined}
              onChange={(e) => {
                onClearFieldError('email');
                setTenantForm((prev: AdminTenantForm) => ({ ...prev, email: e.target.value }));
              }}
              onBlur={() => onBlurField('email')}
            />
            {fieldErrors.email ? (
              <span id="tenant-email-error" className={styles.fieldError} role="alert">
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
              value={tenantForm.website}
              aria-invalid={Boolean(fieldErrors.website) || undefined}
              aria-describedby={fieldErrors.website ? 'tenant-website-error' : 'tenant-website-hint'}
              onChange={(e) => {
                onClearFieldError('website');
                setTenantForm((prev: AdminTenantForm) => ({ ...prev, website: e.target.value }));
              }}
              onBlur={() => onBlurField('website')}
            />
            {fieldErrors.website ? (
              <span id="tenant-website-error" className={styles.fieldError} role="alert">
                {fieldErrors.website}
              </span>
            ) : (
              <span id="tenant-website-hint" className={styles.hint}>
                Можно указать без https:// — схема добавится автоматически.
              </span>
            )}
          </label>

          <h3 className={styles.formSectionTitle}>Описание и медиа</h3>
          <label className={styles.field}>
            <span className={styles.label}>Описание</span>
            <textarea
              className={styles.textarea}
              name="description"
              value={tenantForm.description}
              onChange={(e) =>
                setTenantForm((prev: AdminTenantForm) => ({ ...prev, description: e.target.value }))
              }
            />
          </label>
          <div className={styles.field}>
            <span className={styles.label}>Логотип</span>
            <div className={styles.assetRow}>
              {tenantForm.logoAssetId ? (
                <img
                  className={styles.assetThumb}
                  src={resolveAssetUrl(
                    fileAssets.find((a) => a.id === tenantForm.logoAssetId)?.url,
                  ) ?? ''}
                  alt="logo"
                />
              ) : (
                <div className={styles.assetThumbEmpty}>Нет</div>
              )}
              <input
                ref={tenantLogoFileInputRef}
                type="file"
                accept="image/*"
                style={{ display: 'none' }}
                onChange={onTenantLogoUpload}
              />
              <button
                className={styles.smallBtn}
                type="button"
                onClick={() => tenantLogoFileInputRef.current?.click()}
                disabled={uploadingTenantLogo}
              >
                {uploadingTenantLogo ? 'Загрузка…' : 'Загрузить с ПК'}
              </button>
              {tenantForm.logoAssetId ? (
                <button
                  className={styles.dangerBtn}
                  type="button"
                  onClick={() =>
                    setTenantForm((prev: AdminTenantForm) => ({ ...prev, logoAssetId: '' }))
                  }
                >
                  Удалить
                </button>
              ) : null}
            </div>
            {imageAssets.length > 0 ? (
              <FilterableSelect
                value={tenantForm.logoAssetId}
                onChange={(value) =>
                  setTenantForm((prev: AdminTenantForm) => ({ ...prev, logoAssetId: value }))
                }
                options={imageAssets.map((asset) => ({
                  value: asset.id,
                  label: asset.originalName ?? asset.filename,
                }))}
                placeholder="— выбрать из загруженных —"
                ariaLabel="Логотип арендатора из загруженных файлов"
                searchPlaceholder="Поиск изображения…"
                minOptionsForSearch={5}
              />
            ) : null}
          </div>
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
    </>
  );
}
