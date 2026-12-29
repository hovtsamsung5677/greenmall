import { isBannerVideo } from '@api/headerBanners';
import React, { useEffect, useMemo, useState } from 'react';
import type { ApiStore, ApiFileAsset } from '@api/types';
import Modal from '@components/admin/Modal';
import AdminPagination from '@components/admin/AdminPagination';
import UnsavedChangesModal from '@components/admin/UnsavedChangesModal';
import DeleteConfirmModal from '@components/admin/DeleteConfirmModal';
import FilterableSelect from '@components/admin/FilterableSelect';
import styles from '@styles/AdminPage.module.css';
import {
  createHeaderBanner,
  updateHeaderBanner,
  deleteHeaderBanner,
  fetchAdminHeaderBanners,
  fetchActiveHeaderBanner,
  type HeaderBanner,
} from '@api/headerBanners';
import { uploadFileAsset, resolveAssetUrl } from '@api/fileAssets';
import {
  focusFirstInvalidField,
  isValidOptionalCtaUrl,
  maxLengthError,
  parseOptionalSortOrder,
  type FieldErrors,
} from '@utils/adminValidation';

export type BannerForm = {
  title: string;
  subtitle: string;
  linkUrl: string;
  assetId: string;
  targetStoreId: string;
  isActive: boolean;
  sortOrder: string;
};

const BANNERS_PAGE_SIZE = 20;

const emptyBannerForm: BannerForm = {
  title: '',
  subtitle: '',
  linkUrl: '',
  assetId: '',
  targetStoreId: '',
  isActive: true,
  sortOrder: '0',
};

function bannerToForm(banner: HeaderBanner): BannerForm {
  return {
    title: banner.title,
    subtitle: banner.subtitle ?? '',
    linkUrl: banner.linkUrl ?? '',
    assetId: banner.asset?.id ?? '',
    targetStoreId: banner.targetStore?.id ?? '',
    isActive: banner.isActive,
    sortOrder: String(banner.sortOrder ?? 0),
  };
}

function validateBannerForm(form: BannerForm): FieldErrors {
  const errors: FieldErrors = {};
  const title = form.title.trim();
  const subtitle = form.subtitle.trim();
  const linkUrl = form.linkUrl.trim();
  if (!title) {
    errors.title = 'Введите заголовок баннера';
  } else {
    const err = maxLengthError(title, 200, 'Заголовок баннера');
    if (err) errors.title = err;
  }
  const subtitleError = maxLengthError(subtitle, 200, 'Подзаголовок');
  if (subtitleError) errors.subtitle = subtitleError;
  const linkError = maxLengthError(linkUrl, 2048, 'Ссылка');
  if (linkError) {
    errors.linkUrl = linkError;
  } else if (!isValidOptionalCtaUrl(linkUrl)) {
    errors.linkUrl = 'Ссылка должна начинаться с «/» или с «http://» / «https://»';
  }
  if (parseOptionalSortOrder(form.sortOrder) === null) {
    errors.sortOrder = 'Порядок баннера должен быть целым числом от 0 до 1 000 000';
  }
  if (form.isActive && !form.assetId) {
    errors.assetId = 'Для активного баннера загрузите изображение или видео';
  }
  return errors;
}

export type BannersTabProps = {
  stores: ApiStore[];
  fileAssets: ApiFileAsset[];
  actionLoading: string | null;
  error: string | null;
  setError: (error: string | null) => void;
  onRefresh: () => Promise<void>;
};

export default function BannersTab({
  stores,
  fileAssets: initialFileAssets,
  actionLoading,
  error,
  setError,
  onRefresh,
}: BannersTabProps) {
  const [banners, setBanners] = React.useState<HeaderBanner[]>([]);
  const [total, setTotal] = React.useState(0);
  const [page, setPage] = React.useState(1);
  const [bannerForm, setBannerForm] = React.useState<BannerForm>(emptyBannerForm);
  const [editingBannerId, setEditingBannerId] = React.useState<string | null>(null);
  const [activePreview, setActivePreview] = React.useState<HeaderBanner | null>(null);
  const [uploading, setUploading] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const [restoringId, setRestoringId] = React.useState<string | null>(null);
  const [fileAssets, setFileAssets] = React.useState<ApiFileAsset[]>(initialFileAssets);
  const [fieldErrors, setFieldErrors] = React.useState<FieldErrors>({});
  const [baseline, setBaseline] = React.useState<string | null>(null);
  const [notice, setNotice] = React.useState<string | null>(null);
  const [confirmCloseOpen, setConfirmCloseOpen] = useState(false);
  // Показывать скрытые и удалённые баннеры; по умолчанию скрыты.
  const [showHidden, setShowHidden] = useState(false);

  const totalPages = Math.max(1, Math.ceil(total / BANNERS_PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);

  const load = React.useCallback(
    async (p = 1) => {
      setError(null);
      try {
        const data = await fetchAdminHeaderBanners(p, BANNERS_PAGE_SIZE, !showHidden);
        setBanners(data.items);
        setTotal(data.total);
        setPage(p);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Не удалось загрузить баннеры');
      }
    },
    [setError, showHidden],
  );

  React.useEffect(() => {
    load(1);
  }, [load]);

  React.useEffect(() => {
    setFileAssets(initialFileAssets);
  }, [initialFileAssets]);

  const refreshActivePreview = React.useCallback(() => {
    fetchActiveHeaderBanner()
      .then(setActivePreview)
      .catch(() => setActivePreview(null));
  }, []);

  React.useEffect(() => {
    refreshActivePreview();
  }, [refreshActivePreview]);

  React.useEffect(() => {
    if (editingBannerId !== null) {
      setBaseline(JSON.stringify(bannerForm));
    } else {
      setBaseline(null);
    }
    setFieldErrors({});
    // Снимок формы нужен только в момент открытия/смены баннера.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editingBannerId]);

  React.useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(null), 3500);
    return () => window.clearTimeout(timer);
  }, [notice]);

  const isDirty = editingBannerId !== null && baseline !== null && JSON.stringify(bannerForm) !== baseline;

  function clearFieldError(field: string) {
    setFieldErrors((prev) => {
      if (!(field in prev)) return prev;
      const next = { ...prev };
      delete next[field];
      return next;
    });
  }

  function blurField(field: string) {
    const message = validateBannerForm(bannerForm)[field] ?? null;
    setFieldErrors((prev) => {
      const next = { ...prev };
      if (message) next[field] = message;
      else delete next[field];
      return next;
    });
  }

  async function submitBanner() {
    const errors = validateBannerForm(bannerForm);
    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      setError(null);
      focusFirstInvalidField(errors);
      return;
    }
    setFieldErrors({});
    const isNew = editingBannerId === 'new';
    const title = bannerForm.title.trim();
    const subtitle = bannerForm.subtitle.trim();
    const linkUrl = bannerForm.linkUrl.trim();
    const sortOrder = parseOptionalSortOrder(bannerForm.sortOrder) as number;

    setSaving(true);
    setError(null);
    const payload = {
      title,
      subtitle: subtitle || null,
      linkUrl: linkUrl || null,
      assetId: bannerForm.assetId || null,
      targetStoreId: bannerForm.targetStoreId || null,
      isActive: bannerForm.isActive,
      sortOrder,
    };

    try {
      if (editingBannerId && editingBannerId !== 'new') {
        const updated = await updateHeaderBanner(editingBannerId, payload);
        setBanners((prev) =>
          prev.map((b) => (b.id === updated.id ? updated : b)),
        );
        setNotice('Баннер сохранён.');
      } else {
        const created = await createHeaderBanner(payload);
        setBanners((prev) => [created, ...prev]);
        setTotal((t) => t + 1);
        setNotice('Баннер создан.');
      }

      setBannerForm(emptyBannerForm);
      setEditingBannerId(null);
      if (isNew) setPage(1);
      refreshActivePreview();
      await onRefresh();
      await load(isNew ? 1 : page);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось сохранить баннер');
    } finally {
      setSaving(false);
    }
  }

  async function handleFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploading(true);
    setError(null);
    try {
      const asset = await uploadFileAsset(file, isBannerVideo({ mimeType: file.type, url: file.name }) ? 'VIDEO' : 'IMAGE');
      setBannerForm((prev) => ({ ...prev, assetId: asset.id }));
      clearFieldError('assetId');
      setFileAssets((prev) => [asset, ...prev]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось загрузить файл');
    } finally {
      setUploading(false);
      if (e.target) {
        e.target.value = '';
      }
    }
  }

  async function restoreBanner(banner: HeaderBanner) {
    setError(null);
    setRestoringId(banner.id);
    try {
      const restored = await updateHeaderBanner(banner.id, { isActive: true });
      setBanners((prev) => prev.map((b) => (b.id === restored.id ? restored : b)));
      setNotice('Баннер восстановлен.');
      refreshActivePreview();
      await onRefresh();
      await load(page);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось восстановить баннер');
    } finally {
      setRestoringId(null);
    }
  }

  async function removeBanner(id: string) {
    setError(null);
    try {
      const deleted = await deleteHeaderBanner(id);
      setBanners((prev) => prev.filter((banner) => banner.id !== deleted.id));
      setNotice('Баннер удалён.');
      refreshActivePreview();
      await onRefresh();
      if (banners.length === 1 && page > 1) {
        const nextPage = page - 1;
        setPage(nextPage);
        await load(nextPage);
      } else {
        await load(page);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось удалить баннер');
    }
  }

  const imageOptions = useMemo(
    () =>
      fileAssets
        .filter((a) => a.mimeType?.startsWith('image/') || a.mimeType?.startsWith('video/'))
        .map((a) => ({ value: a.id, label: a.originalName ?? a.filename })),
    [fileAssets],
  );

  const storeOptions = useMemo(
    () => stores.map((store) => ({ value: store.id, label: `${store.name} (${store.slug})` })),
    [stores],
  );

  const previewAsset = React.useMemo(() => {
    const id = bannerForm.assetId;
    return fileAssets.find((a) => a.id === id) ?? null;
  }, [bannerForm.assetId, fileAssets]);

  const isOpen = editingBannerId !== null;
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<{ id: string; name: string } | null>(null);
  const closeForm = () => {
    setError(null);
    setConfirmCloseOpen(false);
    setFieldErrors({});
    setBannerForm(emptyBannerForm);
    setEditingBannerId(null);
  };

  const requestClose = () => {
    if (isDirty) {
      setConfirmCloseOpen(true);
      return;
    }
    closeForm();
  };
  const isEditing = editingBannerId !== null && editingBannerId !== 'new';

  return (
    <>
      {notice ? <p className={styles.notice} role="status">{notice}</p> : null}
      {error && !isOpen ? <p className={styles.error} role="alert">{error}</p> : null}

      <section className={styles.panel}>
        <div className={styles.panelHeader}>
          <div className={styles.panelHeaderText}>
            <h2 className={styles.panelTitle}>Баннеры</h2>
            <span className={styles.panelSubtitle}>
              Всего {total} · показано {banners.length}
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
                setBannerForm(emptyBannerForm);
                setEditingBannerId('new');
              }}
              disabled={actionLoading !== null}
            >
              <span aria-hidden="true">＋</span>
              Создать баннер
            </button>
          </div>
        </div>
        <div className={styles.list}>
          {banners.length === 0 ? (
            <p className={styles.empty}>Баннеры не найдены</p>
          ) : (
            banners.map((banner) => (
              <div key={banner.id} className={styles.item}>
                <div>
                  <div className={styles.itemTitle}>{banner.title}</div>
                  <div className={styles.itemMeta}>
                    {banner.subtitle ?? ''} ·{' '}
                    {banner.deletedAt ? 'Удалён' : banner.isActive ? 'Активен' : 'Скрыт'} ·{' '}
                    {banner.placement}
                  </div>
                </div>
                <div className={styles.itemActions}>
                  {banner.deletedAt ? (
                    <button
                      className={styles.smallBtn}
                      type="button"
                      onClick={() => restoreBanner(banner)}
                      disabled={restoringId === banner.id || actionLoading !== null}
                    >
                      {restoringId === banner.id ? '...' : 'Восстановить'}
                    </button>
                  ) : null}
                  <button
                    className={styles.smallBtn}
                    type="button"
                    onClick={() => {
                      setError(null);
                      setEditingBannerId(banner.id);
                      setBannerForm(bannerToForm(banner));
                    }}
                  >
                    Редактировать
                  </button>
                  {!banner.deletedAt ? (
                    <button
                      className={styles.dangerBtn}
                      type="button"
                      onClick={() => {
                        setDeleteTarget({ id: banner.id, name: banner.title });
                        setDeleteOpen(true);
                      }}
                      disabled={actionLoading === `delete-banner-${banner.id}` || deleteOpen}
                    >
                      {actionLoading === `delete-banner-${banner.id}` ? '...' : 'Удалить'}
                    </button>
                  ) : null}
                </div>
              </div>
            ))
          )}
        </div>
        <AdminPagination
          page={currentPage}
          totalPages={totalPages}
          onChange={(nextPage) => { void load(nextPage); }}
        />
      </section>

      {activePreview && activePreview.asset ? (
        <section className={styles.panel}>
          <div style={{ display: 'flex', gap: 16, alignItems: 'center' }}>
            {isBannerVideo(activePreview.asset) ? (
              <video src={resolveAssetUrl(activePreview.asset.url)} muted autoPlay playsInline loop
                style={{ width: '100%', aspectRatio: '40/3', objectFit: 'cover', borderRadius: 8 }} />
            ) : <img
              src={resolveAssetUrl(activePreview.asset.url)}
              alt={activePreview.title}
              style={{ maxHeight: 200, borderRadius: 12, objectFit: 'contain' }}
            />}
          </div>
        </section>
      ) : null}

      <DeleteConfirmModal
        open={deleteOpen}
        title="Удалить баннер"
        message={`Баннер «${deleteTarget?.name ?? ''}» будет удалён из списка и перестанет показываться на главной странице. Привязанный магазин и загруженный файл останутся в системе.`}
        confirmLabel="Удалить"
        cancelLabel="Отмена"
        busy={actionLoading === `delete-banner-${deleteTarget?.id ?? ''}`}
        onConfirm={() => {
          if (deleteTarget) removeBanner(deleteTarget.id);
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
          isEditing
            ? `Редактировать ${bannerForm.title.trim() || 'баннер'}`
            : 'Новый баннер'
        }
        subtitle="Рекламные изображения, форматы и расписание."
        onClose={requestClose}
        labelledBy="banner-modal-title"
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
              onClick={submitBanner}
              disabled={saving || actionLoading !== null}
            >
              {saving ? 'Сохранение…' : isEditing ? 'Сохранить' : 'Создать'}
            </button>
          </>
        }
      >
        <div className={styles.form} onChange={() => setError(null)}>
          <h3 className={styles.formSectionTitle}>Основное</h3>
          <label className={styles.field}>
            <span className={styles.label}>Заголовок <span className={styles.requiredMark}>*</span></span>
            <input
              className={styles.input}
              name="title"
              maxLength={200}
              value={bannerForm.title}
              aria-invalid={Boolean(fieldErrors.title) || undefined}
              aria-describedby={fieldErrors.title ? 'banner-title-error' : undefined}
              onChange={(e) => {
                clearFieldError('title');
                setBannerForm((prev) => ({ ...prev, title: e.target.value }));
              }}
              onBlur={() => blurField('title')}
            />
            {fieldErrors.title ? (
              <span id="banner-title-error" className={styles.fieldError} role="alert">
                {fieldErrors.title}
              </span>
            ) : null}
          </label>
          <label className={styles.field}>
            <span className={styles.label}>Подзаголовок</span>
            <input
              className={styles.input}
              name="subtitle"
              maxLength={200}
              value={bannerForm.subtitle}
              aria-invalid={Boolean(fieldErrors.subtitle) || undefined}
              aria-describedby={fieldErrors.subtitle ? 'banner-subtitle-error' : undefined}
              onChange={(e) => {
                clearFieldError('subtitle');
                setBannerForm((prev) => ({ ...prev, subtitle: e.target.value }));
              }}
              onBlur={() => blurField('subtitle')}
            />
            {fieldErrors.subtitle ? (
              <span id="banner-subtitle-error" className={styles.fieldError} role="alert">
                {fieldErrors.subtitle}
              </span>
            ) : null}
          </label>
          <label className={styles.field}>
            <span className={styles.label}>Ссылка</span>
            <input
              className={styles.input}
              name="linkUrl"
              maxLength={2048}
              placeholder="/stores/... или https://..."
              value={bannerForm.linkUrl}
              aria-invalid={Boolean(fieldErrors.linkUrl) || undefined}
              aria-describedby={fieldErrors.linkUrl ? 'banner-link-error' : undefined}
              onChange={(e) => {
                clearFieldError('linkUrl');
                setBannerForm((prev) => ({ ...prev, linkUrl: e.target.value }));
              }}
              onBlur={() => blurField('linkUrl')}
            />
            {fieldErrors.linkUrl ? (
              <span id="banner-link-error" className={styles.fieldError} role="alert">
                {fieldErrors.linkUrl}
              </span>
            ) : null}
          </label>

          <h3 className={styles.formSectionTitle}>Медиа</h3>
          <div className={styles.field}>
            <span className={styles.label}>
              Изображение или видео{' '}
              {bannerForm.isActive ? <span className={styles.requiredMark}>*</span> : null}
            </span>
            <FilterableSelect
              value={bannerForm.assetId}
              onChange={(value) => {
                clearFieldError('assetId');
                setBannerForm((prev) => ({ ...prev, assetId: value }));
              }}
              options={imageOptions}
              placeholder="— без изображения —"
              ariaLabel="Медиа баннера"
              name="assetId"
              invalid={Boolean(fieldErrors.assetId)}
              describedBy={fieldErrors.assetId ? 'banner-asset-error' : 'banner-asset-hint'}
              searchPlaceholder="Поиск файла…"
              minOptionsForSearch={5}
              onBlur={() => blurField('assetId')}
            />
            <input
              type="file"
              accept="image/*,video/mp4,video/webm"
              onChange={handleFileUpload}
              disabled={uploading}
              style={{ marginTop: 8 }}
            />
            {uploading ? <span className={styles.hint}>Загрузка файла…</span> : null}
            {fieldErrors.assetId ? (
              <span id="banner-asset-error" className={styles.fieldError} role="alert">
                {fieldErrors.assetId}
              </span>
            ) : (
              <span id="banner-asset-hint" className={styles.hint}>
                JPG, PNG, GIF, WEBP, MP4 или WebM. Для видео — 1920×144 px. Края могут обрезаться.
                Активный баннер без медиа опубликовать нельзя.
              </span>
            )}
          </div>
          {previewAsset ? (
            <div className={styles.preview}>
              <div className={styles.storePreviewCard}>
                <div className={styles.previewCover} style={{ aspectRatio: 'auto' }}>
                  {isBannerVideo(previewAsset) ? (
                    <video src={resolveAssetUrl(previewAsset.url)} muted autoPlay playsInline loop
                      style={{ width: '100%', aspectRatio: '40/3', objectFit: 'cover' }} />
                  ) : (
                    <img src={resolveAssetUrl(previewAsset.url)} alt={bannerForm.title || 'Banner preview'} />
                  )}
                </div>
              </div>
            </div>
          ) : null}

          <h3 className={styles.formSectionTitle}>Привязка и публикация</h3>
          <div className={styles.field}>
            <span className={styles.label}>Магазин</span>
            <FilterableSelect
              value={bannerForm.targetStoreId}
              onChange={(value) =>
                setBannerForm((prev) => ({ ...prev, targetStoreId: value }))
              }
              options={storeOptions}
              placeholder="— без привязки —"
              ariaLabel="Магазин для перехода по баннеру"
              name="targetStoreId"
              searchPlaceholder="Поиск магазина…"
            />
          </div>
          <label className={styles.field}>
            <span className={styles.label}>Порядок</span>
            <input
              className={styles.input}
              name="sortOrder"
              type="number"
              min={0}
              max={1000000}
              step={1}
              value={bannerForm.sortOrder}
              aria-invalid={Boolean(fieldErrors.sortOrder) || undefined}
              aria-describedby={fieldErrors.sortOrder ? 'banner-sort-error' : 'banner-sort-hint'}
              onChange={(e) => {
                clearFieldError('sortOrder');
                setBannerForm((prev) => ({ ...prev, sortOrder: e.target.value }));
              }}
              onBlur={() => blurField('sortOrder')}
            />
            {fieldErrors.sortOrder ? (
              <span id="banner-sort-error" className={styles.fieldError} role="alert">
                {fieldErrors.sortOrder}
              </span>
            ) : (
              <span id="banner-sort-hint" className={styles.hint}>
                Чем меньше число, тем выше баннер. Можно оставить пустым — будет 0.
              </span>
            )}
          </label>
          <label className={styles.checkboxField}>
            <input
              type="checkbox"
              name="isActive"
              checked={bannerForm.isActive}
              onChange={(e) => {
                clearFieldError('assetId');
                setBannerForm((prev) => ({ ...prev, isActive: e.target.checked }));
              }}
            />
            <span>Активен (показывать на главной)</span>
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
