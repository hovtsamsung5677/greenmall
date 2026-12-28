import React, { useEffect, useState } from 'react';
import type { ApiCategory } from '@api/types';
import Modal from '@components/admin/Modal';
import UnsavedChangesModal from '@components/admin/UnsavedChangesModal';
import DeleteConfirmModal from '@components/admin/DeleteConfirmModal';
import AdminPagination, { ADMIN_PAGE_SIZE } from '@components/admin/AdminPagination';
import { slugify, type FieldErrors } from '@utils/adminValidation';
import { resolveAssetUrl } from '@api/fileAssets';
import styles from '@styles/AdminPage.module.css';

export type AdminCategoryForm = {
  name: string;
  slug: string;
  description: string;
  icon: string;
  sortOrder: string;
  isActive: boolean;
};

const emptyCategoryForm: AdminCategoryForm = {
  name: '',
  slug: '',
  description: '',
  icon: '',
  sortOrder: '0',
  isActive: true,
};

function categoryToForm(category: ApiCategory): AdminCategoryForm {
  return {
    name: category.name,
    slug: category.slug,
    description: category.description ?? '',
    icon: category.icon ?? '',
    sortOrder: String(category.sortOrder ?? 0),
    isActive: category.isActive,
  };
}

export type CategoriesTabProps = {
  categories: ApiCategory[];
  filteredCategories: ApiCategory[];
  categoryForm: AdminCategoryForm;
  setCategoryForm: React.Dispatch<React.SetStateAction<AdminCategoryForm>>;
  editingCategoryId: string | null;
  setEditingCategoryId: (id: string | null) => void;
  actionLoading: string | null;
  error: string | null;
  setError: (error: string | null) => void;
  fieldErrors: FieldErrors;
  onBlurField: (field: string) => void;
  onClearFieldError: (field: string) => void;
  isDirty: boolean;
  onSubmit: () => Promise<void>;
  onRemove: (id: string) => Promise<void>;
  onAddNew: () => void;
  onIconUpload: (e: React.ChangeEvent<HTMLInputElement>) => Promise<void>;
  iconFileInputRef: React.RefObject<HTMLInputElement | null>;
  uploadingIcon: boolean;
};

export default function CategoriesTab({
  categories,
  filteredCategories,
  categoryForm,
  setCategoryForm,
  editingCategoryId,
  setEditingCategoryId,
  actionLoading,
  error,
  setError,
  fieldErrors,
  onBlurField,
  onClearFieldError,
  isDirty,
  onSubmit,
  onRemove,
  onAddNew,
  onIconUpload,
  iconFileInputRef,
  uploadingIcon,
}: CategoriesTabProps) {
  const isOpen = editingCategoryId !== null;
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<{ id: string; name: string } | null>(null);
  const [slugTouched, setSlugTouched] = useState(false);
  const [confirmCloseOpen, setConfirmCloseOpen] = useState(false);
  // Показывать скрытые категории (isActive === false); по умолчанию скрыты.
  const [showHidden, setShowHidden] = useState(false);

  const visibleCategories = showHidden
    ? filteredCategories
    : filteredCategories.filter((category) => category.isActive);
  const [page, setPage] = useState(1);

  useEffect(() => {
    setPage(1);
  }, [filteredCategories, showHidden]);

  const totalPages = Math.max(1, Math.ceil(visibleCategories.length / ADMIN_PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const pagedCategories = visibleCategories.slice(
    (currentPage - 1) * ADMIN_PAGE_SIZE,
    currentPage * ADMIN_PAGE_SIZE,
  );

  useEffect(() => {
    setSlugTouched(Boolean(editingCategoryId && editingCategoryId !== 'new'));
  }, [editingCategoryId]);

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
    setCategoryForm((prev) => ({
      ...prev,
      name: value,
      slug: slugTouched ? prev.slug : slugify(value),
    }));
    if (!slugTouched) onClearFieldError('slug');
  }

  return (
    <>
      {error && !isOpen ? <p className={styles.error} role="alert">{error}</p> : null}

      <section className={styles.panel}>
        <div className={styles.panelHeader}>
          <div className={styles.panelHeaderText}>
            <h2 className={styles.panelTitle}>Категории</h2>
            <span className={styles.panelSubtitle}>
              Всего {categories.length} · показано {visibleCategories.length}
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
                setEditingCategoryId('new');
              }}
              disabled={actionLoading !== null}
            >
              <span aria-hidden="true">＋</span>
              Создать категорию
            </button>
          </div>
        </div>
        <div className={styles.list}>
          {categories.length === 0 ? (
            <p className={styles.empty}>Категории не найдены</p>
          ) : visibleCategories.length === 0 ? (
            <p className={styles.empty}>Ничего не найдено по запросу</p>
          ) : (
            pagedCategories.map((category) => (
              <div key={category.id} className={styles.item}>
                <div>
                  <div className={styles.itemTitle}>{category.name}</div>
                  <div className={styles.itemMeta}>
                    {category.slug} · {category.isActive ? 'Активна' : 'Скрыта'}
                  </div>
                </div>
                <div className={styles.itemActions}>
                  <button
                    className={styles.smallBtn}
                    type="button"
                    onClick={() => {
                      setError(null);
                      setEditingCategoryId(category.id);
                      setCategoryForm(categoryToForm(category));
                    }}
                  >
                    Редактировать
                  </button>
                  <button
                    className={styles.dangerBtn}
                    type="button"
                    onClick={() => {
                      setDeleteTarget({ id: category.id, name: category.name });
                      setDeleteOpen(true);
                    }}
                    disabled={
                      !category.isActive ||
                      actionLoading === `delete-category-${category.id}` ||
                      deleteOpen
                    }
                    title={!category.isActive ? 'Категория уже скрыта' : undefined}
                  >
                    {actionLoading === `delete-category-${category.id}`
                      ? '...'
                      : category.isActive
                        ? 'Скрыть'
                        : 'Скрыта'}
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
        title="Скрыть категорию"
        message={`Категория «${deleteTarget?.name ?? ''}» будет деактивирована и скрыта из публичного каталога. Магазины и данные категории сохранятся.`}
        confirmLabel="Скрыть"
        cancelLabel="Отмена"
        busy={actionLoading === `delete-category-${deleteTarget?.id ?? ''}`}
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
          editingCategoryId && editingCategoryId !== 'new'
            ? `Редактировать ${categoryForm.name.trim() || 'категорию'}`
            : 'Новая категория'
        }
        subtitle="Структура каталога и группировка магазинов."
        onClose={requestClose}
        labelledBy="category-modal-title"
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
              {editingCategoryId && editingCategoryId !== 'new' ? 'Сохранить' : 'Создать'}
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
              maxLength={120}
              value={categoryForm.name}
              aria-invalid={Boolean(fieldErrors.name) || undefined}
              aria-describedby={fieldErrors.name ? 'category-name-error' : undefined}
              onChange={(e) => handleNameChange(e.target.value)}
              onBlur={() => onBlurField('name')}
            />
            {fieldErrors.name ? (
              <span id="category-name-error" className={styles.fieldError} role="alert">
                {fieldErrors.name}
              </span>
            ) : null}
          </label>
          <div className={styles.field}>
            <span className={styles.label}>Slug</span>
            <input
              className={styles.input}
              name="slug"
              maxLength={160}
              placeholder="создаётся автоматически из названия"
              value={categoryForm.slug}
              aria-invalid={Boolean(fieldErrors.slug) || undefined}
              aria-describedby={fieldErrors.slug ? 'category-slug-error' : 'category-slug-hint'}
              onChange={(e) => {
                setSlugTouched(true);
                onClearFieldError('slug');
                setCategoryForm((prev: AdminCategoryForm) => ({ ...prev, slug: e.target.value }));
              }}
              onBlur={() => onBlurField('slug')}
            />
            {fieldErrors.slug ? (
              <span id="category-slug-error" className={styles.fieldError} role="alert">
                {fieldErrors.slug}
              </span>
            ) : (
              <span id="category-slug-hint" className={styles.hint}>
                Создаётся автоматически из названия. После ручного изменения больше не перезаписывается.
              </span>
            )}
          </div>
          <label className={styles.field}>
            <span className={styles.label}>Описание</span>
            <textarea
              className={styles.textarea}
              name="description"
              value={categoryForm.description}
              onChange={(e) =>
                setCategoryForm((prev: AdminCategoryForm) => ({ ...prev, description: e.target.value }))
              }
            />
          </label>

          <h3 className={styles.formSectionTitle}>Отображение</h3>
          <div className={styles.field}>
            <span className={styles.label}>Иконка</span>
            <span className={styles.iconUpload}>
              <input
                ref={iconFileInputRef}
                type="file"
                accept="image/*"
                hidden
                onChange={onIconUpload}
              />
              {categoryForm.icon && /^(https?:|data:|\/)/.test(categoryForm.icon) ? (
                <img
                  className={styles.iconPreview}
                  src={resolveAssetUrl(categoryForm.icon)}
                  alt=""
                />
              ) : null}
              <button
                type="button"
                className={styles.smallBtn}
                onClick={() => iconFileInputRef.current?.click()}
                disabled={uploadingIcon}
              >
                {uploadingIcon ? '…' : 'Загрузить иконку'}
              </button>
              {categoryForm.icon ? (
                <button
                  type="button"
                  className={styles.smallBtn}
                  onClick={() => {
                    onClearFieldError('icon');
                    setCategoryForm((prev: AdminCategoryForm) => ({ ...prev, icon: '' }));
                  }}
                >
                  Удалить иконку
                </button>
              ) : null}
            </span>
            {fieldErrors.icon ? (
              <span className={styles.fieldError} role="alert">{fieldErrors.icon}</span>
            ) : null}
          </div>
          <label className={styles.checkboxField}>
            <input
              type="checkbox"
              name="isActive"
              checked={categoryForm.isActive}
              onChange={(e) =>
                setCategoryForm((prev: AdminCategoryForm) => ({ ...prev, isActive: e.target.checked }))
              }
            />
            <span>Активна</span>
          </label>
          <label className={styles.field}>
            <span className={styles.label}>Порядок</span>
            <input
              className={styles.input}
              name="sortOrder"
              type="number"
              min={0}
              step={1}
              max={1000000}
              value={categoryForm.sortOrder}
              aria-invalid={Boolean(fieldErrors.sortOrder) || undefined}
              aria-describedby={fieldErrors.sortOrder ? 'category-sort-error' : 'category-sort-hint'}
              onChange={(e) => {
                onClearFieldError('sortOrder');
                setCategoryForm((prev: AdminCategoryForm) => ({ ...prev, sortOrder: e.target.value }));
              }}
              onBlur={() => onBlurField('sortOrder')}
            />
            {fieldErrors.sortOrder ? (
              <span id="category-sort-error" className={styles.fieldError} role="alert">
                {fieldErrors.sortOrder}
              </span>
            ) : (
              <span id="category-sort-hint" className={styles.hint}>
                Чем меньше число, тем выше категория в списке.
              </span>
            )}
          </label>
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

export { emptyCategoryForm };
