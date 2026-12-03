import type React from 'react';
import type { ApiCategory } from '@api/types';
import Modal from '@components/admin/Modal';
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
  onSubmit,
  onRemove,
  onAddNew,
  onIconUpload,
  iconFileInputRef,
  uploadingIcon,
}: CategoriesTabProps) {
  const isOpen = editingCategoryId !== null;

  return (
    <>
      {error ? <p className={styles.error}>{error}</p> : null}

      <section className={styles.panel}>
        <div className={styles.panelHeader}>
          <div className={styles.panelHeaderText}>
            <h2 className={styles.panelTitle}>Категории</h2>
            <span className={styles.panelSubtitle}>
              Всего {categories.length} · показано {filteredCategories.length}
            </span>
          </div>
          <button
            className={styles.primaryBtn}
            type="button"
            onClick={() => setEditingCategoryId('new')}
            disabled={actionLoading !== null}
          >
            <span aria-hidden="true">＋</span>
            Создать категорию
          </button>
        </div>
        <div className={styles.list}>
          {categories.length === 0 ? (
            <p className={styles.empty}>Категории не найдены</p>
          ) : filteredCategories.length === 0 ? (
            <p className={styles.empty}>Ничего не найдено по запросу</p>
          ) : (
            filteredCategories.map((category) => (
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
                      setEditingCategoryId(category.id);
                      setCategoryForm(categoryToForm(category));
                    }}
                  >
                    Редактировать
                  </button>
                  <button
                    className={styles.dangerBtn}
                    type="button"
                    onClick={() => onRemove(category.id)}
                    disabled={actionLoading === `delete-category-${category.id}`}
                  >
                    {actionLoading === `delete-category-${category.id}` ? '...' : 'Удалить'}
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </section>

      <Modal
        open={isOpen}
        title={
          editingCategoryId && editingCategoryId !== 'new'
            ? `Редактировать ${categoryForm.name.trim() || 'категорию'}`
            : 'Новая категория'
        }
        subtitle="Структура каталога и группировка магазинов."
        onClose={onAddNew}
        labelledBy="category-modal-title"
        footer={
          <>
            <button className={styles.ghostBtn} type="button" onClick={onAddNew}>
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
        <div className={styles.form}>
          <label className={styles.field}>
            <span className={styles.label}>Название *</span>
            <input
              className={styles.input}
              value={categoryForm.name}
              onChange={(e) =>
                setCategoryForm((prev) => ({ ...prev, name: e.target.value }))
              }
            />
          </label>
          <label className={styles.field}>
            <span className={styles.label}>Slug</span>
            <input
              className={styles.input}
              value={categoryForm.slug}
              onChange={(e) =>
                setCategoryForm((prev) => ({ ...prev, slug: e.target.value }))
              }
            />
          </label>
          <label className={styles.field}>
            <span className={styles.label}>Описание</span>
            <textarea
              className={styles.textarea}
              value={categoryForm.description}
              onChange={(e) =>
                setCategoryForm((prev) => ({ ...prev, description: e.target.value }))
              }
            />
          </label>
          <label className={styles.field}>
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
                  src={categoryForm.icon}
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
                  onClick={() => setCategoryForm((prev) => ({ ...prev, icon: '' }))}
                >
                  Удалить иконку
                </button>
              ) : null}
            </span>
          </label>
          <label className={styles.field}>
            <span className={styles.label}>Порядок</span>
            <input
              className={styles.input}
              type="number"
              min={0}
              value={categoryForm.sortOrder}
              onChange={(e) =>
                setCategoryForm((prev) => ({ ...prev, sortOrder: e.target.value }))
              }
            />
          </label>
          <label className={styles.checkboxField}>
            <input
              type="checkbox"
              checked={categoryForm.isActive}
              onChange={(e) =>
                setCategoryForm((prev) => ({ ...prev, isActive: e.target.checked }))
              }
            />
            <span>Активна</span>
          </label>
        </div>
      </Modal>
    </>
  );
}

export { emptyCategoryForm };