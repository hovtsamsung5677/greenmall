import { useMemo, useState, lazy, Suspense } from 'react';
import React from 'react';
import { fetchCategories, fetchStores } from '@api/categories';
import { fetchFileAssets, uploadFileAsset, resolveAssetUrl } from '@api/fileAssets';
import {
  fetchAdminPromotions,
  createAdminPromotion,
  updateAdminPromotion,
  deleteAdminPromotion,
  type CreatePromotionInput,
  type PromotionAdmin,
  type UpdatePromotionInput,
} from '@api/promotionsAdmin';
import {
  createAdminCategory,
  createAdminStore,
  createAdminTenant,
  deleteAdminCategory,
  deleteAdminStore,
  deleteAdminTenant,
  fetchAdminCategories,
  fetchAdminFloors,
  fetchAdminStores,
  fetchAdminTenants,
  updateAdminCategory,
  updateAdminStore,
  updateAdminTenant,
  type CreateCategoryInput,
  type CreateStoreInput,
  type CreateTenantInput,
  type UpdateCategoryInput,
  type UpdateStoreInput,
  type UpdateTenantInput,
} from '@api/admin';
import { useQueryClient } from '@tanstack/react-query';
import { invalidatePublicQueries } from '@api/queryCache';
import { useAdminSession } from '@hooks/useAdminSession';
import type { AdminUser } from '@api/client';
import ForbiddenState from '@components/admin/ForbiddenState';
import {
  canAccessAdminTab,
  FILE_ASSETS_ROLES,
  hasAdminRole,
} from '@utils/adminPermissions';
import {
  useAdminPath,
  tabFromPath,
  pathFromTab,
  ADMIN_LOGIN_PATH,
  type AdminTab,
} from '@hooks/useAdminRoute';
import type {
  ApiCategory,
  ApiStore,
  ApiFloor,
  ApiFileAsset,
  ApiTenant,
} from '@api/types';
import CategoriesTab from '@components/admin/CategoriesTab';
import { emptyCategoryForm, type AdminCategoryForm } from '@components/admin/categoriesTabHelpers';
import StoresTab from '@components/admin/StoresTab';
import {
  createEmptyStoreForm,
  serializeWorkingHours,
  WEEK_DAYS,
  type AdminStoreForm,
} from '@components/admin/storesTabHelpers';
import TenantsTab from '@components/admin/TenantsTab';
import { emptyTenantForm, type AdminTenantForm } from '@components/admin/tenantsTabHelpers';
import BannersTab from '@components/admin/BannersTab';
import type { PromotionForm } from '@components/admin/PromotionsTab';
import StatisticsTab from '@components/admin/StatisticsTab';
import { AdminErrorBoundary } from '@components/admin/AdminErrorBoundary';
import styles from '@styles/AdminPage.module.css';
import { rankByTrigram } from '@utils/trigram';
import {
  focusFirstInvalidField,
  isValidOptionalCtaUrl,
  isValidOptionalEmail,
  maxLengthError,
  normalizeWebsite,
  parseOptionalSortOrder,
  parseSortOrderInput,
  type FieldErrors,
} from '@utils/adminValidation';

const InfrastructureIconsTab = lazy(() => import('@components/admin/InfrastructureIconsTab'));
const RouteAdminPanel = lazy(() => import('@components/route-editor/RouteAdminPanel'));
const PromotionsTab = lazy(() => import('@components/admin/PromotionsTab'));
const SettingsTab = lazy(() => import('@components/admin/SettingsTab'));
const RouteSharePreview = lazy(() => import('./RouteSharePreview'));

function createEmptyPromotionForm(): PromotionForm {
  return {
    title: '',
    slug: '',
    description: '',
    terms: '',
    buttonText: '',
    buttonUrl: '',
    tenantId: null,
    storeId: null,
    imageAssetId: null,
    startsAt: null,
    endsAt: null,
    isActive: true,
    sortOrder: '0',
    metadata: null,
  };
}

type Tab =
  | 'categories'
  | 'stores'
  | 'tenants'
  | 'routes'
  | 'icons'
  | 'banners'
  | 'statistics'
  | 'promotions'
  | 'settings';

type AdminIconName = 'grid' | 'store' | 'users' | 'route' | 'phone' | 'image' | 'pin' | 'chart' | 'tag' | 'settings';

const SECTION_INFO: Record<Tab, { title: string; description: string; icon: AdminIconName }> = {
  categories: { title: 'Категории', description: 'Структура каталога и группировка магазинов.', icon: 'grid' },
  stores: { title: 'Магазины', description: 'Карточки, расположение, медиа и часы работы.', icon: 'store' },
  tenants: { title: 'Арендаторы', description: 'Контакты и данные компаний торгового центра.', icon: 'users' },
  routes: { title: 'Маршруты', description: 'Точки, рёбра и переходы между этажами.', icon: 'route' },
  icons: { title: 'Иконки на карте', description: 'Лифты, лестницы, эскалаторы, туалеты, администратор и охрана на плане этажей.', icon: 'pin' },
  banners: { title: 'Баннеры', description: 'Рекламные изображения, форматы и расписание.', icon: 'image' },
  statistics: { title: 'Аналитика', description: 'Использование навигации и ключевые показатели.', icon: 'chart' },
  promotions: { title: 'Акции', description: 'Предложения магазинов, сроки и публикация.', icon: 'tag' },
  settings: { title: 'Настройки', description: 'Пользователи, тема маршрутов, эскалаторы и резервное копирование.', icon: 'settings' },
};

const NAV_GROUPS: Array<{ label: string; items: Tab[] }> = [
  { label: 'Каталог', items: ['stores', 'categories', 'tenants'] },
  { label: 'Контент', items: ['banners', 'promotions'] },
  { label: 'Навигация', items: ['routes', 'icons'] },
  { label: 'Отчёты', items: ['statistics'] },
  { label: 'Система', items: ['settings'] },
];

const SEARCHABLE_TABS: Tab[] = ['categories', 'stores', 'tenants', 'promotions'];

function AdminIcon({ name }: { name: AdminIconName }) {
  const paths: Record<AdminIconName, React.ReactNode> = {
    grid: <><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/></>,
    store: <><path d="M4 10v10h16V10"/><path d="M3 10l2-6h14l2 6"/><path d="M8 20v-6h8v6"/><path d="M3 10c0 2 3 2 3 0 0 2 3 2 3 0 0 2 3 2 3 0 0 2 3 2 3 0 0 2 3 2 3 0"/></>,
    users: <><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/></>,
    route: <><circle cx="6" cy="18" r="3"/><circle cx="18" cy="6" r="3"/><path d="M8.5 16.5 16 8.5M6 15V7a3 3 0 0 1 3-3h4"/></>,
    phone: <><rect x="6" y="2" width="12" height="20" rx="2"/><path d="M10 18h4"/></>,
    image: <><rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="8.5" cy="9" r="1.5"/><path d="m21 15-5-5L5 20"/></>,
    pin: <><path d="M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.5"/></>,
    chart: <><path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/></>,
    tag: <><path d="M20.6 13.6 11 4H4v7l9.6 9.6a2 2 0 0 0 2.8 0l4.2-4.2a2 2 0 0 0 0-2.8Z"/><circle cx="7.5" cy="7.5" r="1"/></>,
    settings: <><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .34 1.87l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.7 1.7 0 0 0-1.87-.34 1.7 1.7 0 0 0-1.03 1.56V21a2 2 0 1 1-4 0v-.09A1.7 1.7 0 0 0 8.95 19.4a1.7 1.7 0 0 0-1.87.34l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.7 1.7 0 0 0 .34-1.87 1.7 1.7 0 0 0-1.56-1.03H3a2 2 0 1 1 0-4h.09A1.7 1.7 0 0 0 4.6 8.95a1.7 1.7 0 0 0-.34-1.87l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.7 1.7 0 0 0 1.87.34H9a1.7 1.7 0 0 0 1.03-1.56V3a2 2 0 1 1 4 0v.09a1.7 1.7 0 0 0 1.03 1.56 1.7 1.7 0 0 0 1.87-.34l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.7 1.7 0 0 0-.34 1.87V9c.22.64.8 1.08 1.47 1.09H21a2 2 0 1 1 0 4h-.09a1.7 1.7 0 0 0-1.51.91Z"/></>,
  };
  return <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">{paths[name]}</svg>;
}

export interface AdminPageProps {
  onClose?: () => void;
}

export default function AdminPage({ onClose }: AdminPageProps = {}) {
  const queryClient = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [categoryErrors, setCategoryErrors] = useState<FieldErrors>({});
  const [storeErrors, setStoreErrors] = useState<FieldErrors>({});
  const [tenantErrors, setTenantErrors] = useState<FieldErrors>({});
  const [promotionErrors, setPromotionErrors] = useState<FieldErrors>({});
  const [categoryBaseline, setCategoryBaseline] = useState<string | null>(null);
  const [storeBaseline, setStoreBaseline] = useState<string | null>(null);
  const [tenantBaseline, setTenantBaseline] = useState<string | null>(null);
  const [promotionBaseline, setPromotionBaseline] = useState<string | null>(null);
  const [adminPath, navigateAdmin] = useAdminPath();
  const tab: Tab = tabFromPath(adminPath) as Tab;
  const setTab = (next: Tab) => navigateAdmin(pathFromTab(next as AdminTab));
  const [compact, setCompact] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [categories, setCategories] = useState<ApiCategory[]>([]);
  const [stores, setStores] = useState<ApiStore[]>([]);
  const [floors, setFloors] = useState<ApiFloor[]>([]);
  const [tenants, setTenants] = useState<ApiTenant[]>([]);
  const [fileAssets, setFileAssets] = useState<ApiFileAsset[]>([]);
  const [promotions, setPromotions] = useState<PromotionAdmin[]>([]);
  const [promotionForm, setPromotionForm] = useState<PromotionForm>(() => createEmptyPromotionForm());
  const [editingPromotionId, setEditingPromotionId] = useState<string | null>(null);
  const [categoryForm, setCategoryForm] = useState<AdminCategoryForm>(emptyCategoryForm);
  const [storeForm, setStoreForm] = useState<AdminStoreForm>(() => createEmptyStoreForm());
  const [tenantForm, setTenantForm] = useState<AdminTenantForm>(emptyTenantForm);
  const [editingCategoryId, setEditingCategoryId] = useState<string | null>(null);
  const [editingStoreId, setEditingStoreId] = useState<string | null>(null);
  const [editingTenantId, setEditingTenantId] = useState<string | null>(null);
  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const [uploadingCover, setUploadingCover] = useState(false);
  const [uploadingIcon, setUploadingIcon] = useState(false);
  const [uploadingTenantLogo, setUploadingTenantLogo] = useState(false);
  const [search, setSearch] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);

  const coverFileInputRef = React.useRef<HTMLInputElement | null>(null);
  const logoFileInputRef = React.useRef<HTMLInputElement | null>(null);
  const categoryIconFileInputRef = React.useRef<HTMLInputElement | null>(null);
  const panoramaFileInputRef = React.useRef<HTMLInputElement | null>(null);
  const tenantLogoFileInputRef = React.useRef<HTMLInputElement | null>(null);

  const {
    user,
    loading,
    setLoading,
    email: loginEmail,
    setEmail: setLoginEmail,
    password: loginPassword,
    setPassword: setLoginPassword,
    error: loginError,
    loginLoading,
    handleLogin,
    logout: handleLogout,
  } = useAdminSession({ loadData, resetData: resetAdminData });

  const accessibleTabs = React.useMemo<Tab[]>(() => {
    if (!user) return [];
    const ordered = NAV_GROUPS.flatMap((group) => group.items);
    return ordered.filter((item) => canAccessAdminTab(user.role, item));
  }, [user]);

  const defaultTab: AdminTab = (accessibleTabs[0] ?? 'stores') as AdminTab;
  const safeSectionInfo = SECTION_INFO[tab] ?? {
    title: 'Недоступный раздел',
    description: '',
    icon: 'settings' as const,
  };
  const canAccessCurrentTab = Boolean(user && canAccessAdminTab(user.role, tab));

  // Роутинг: не-залогинен → /admin/login, залогинен → первый доступный раздел.
  // Прямой переход на запрещённый раздел оставляет URL и показывает заглушку 403.
  React.useEffect(() => {
    if (loading) return;
    const onLogin = adminPath === ADMIN_LOGIN_PATH;
    if (!user && !onLogin) {
      navigateAdmin(ADMIN_LOGIN_PATH, true);
      return;
    }
    if (!user) return;
    if (onLogin) {
      navigateAdmin(pathFromTab(defaultTab), true);
      return;
    }
    if (adminPath === '/admin' || adminPath === '/admin/') {
      navigateAdmin(pathFromTab(defaultTab), true);
    }
  }, [user, loading, adminPath, defaultTab, navigateAdmin]);

  React.useEffect(() => {
    setError(null);
    setNotice(null);
  }, [tab]);

  React.useEffect(() => {
    if (editingCategoryId !== null) {
      setCategoryBaseline(JSON.stringify(categoryForm));
    } else {
      setCategoryBaseline(null);
    }
    setCategoryErrors({});
    // Снимок формы нужен только в момент открытия/смены редактируемой записи.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editingCategoryId]);

  React.useEffect(() => {
    if (editingStoreId !== null) {
      setStoreBaseline(JSON.stringify(storeForm));
    } else {
      setStoreBaseline(null);
    }
    setStoreErrors({});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editingStoreId]);

  React.useEffect(() => {
    if (editingTenantId !== null) {
      setTenantBaseline(JSON.stringify(tenantForm));
    } else {
      setTenantBaseline(null);
    }
    setTenantErrors({});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editingTenantId]);

  React.useEffect(() => {
    if (editingPromotionId !== null) {
      setPromotionBaseline(JSON.stringify(promotionForm));
    } else {
      setPromotionBaseline(null);
    }
    setPromotionErrors({});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editingPromotionId]);

  React.useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(null), 3500);
    return () => window.clearTimeout(timer);
  }, [notice]);

  const categoryDirty =
    editingCategoryId !== null &&
    categoryBaseline !== null &&
    JSON.stringify(categoryForm) !== categoryBaseline;
  const storeDirty =
    editingStoreId !== null &&
    storeBaseline !== null &&
    JSON.stringify(storeForm) !== storeBaseline;
  const tenantDirty =
    editingTenantId !== null &&
    tenantBaseline !== null &&
    JSON.stringify(tenantForm) !== tenantBaseline;
  const promotionDirty =
    editingPromotionId !== null &&
    promotionBaseline !== null &&
    JSON.stringify(promotionForm) !== promotionBaseline;

  async function loadData(currentUser: AdminUser) {
    const safe = <T,>(promise: Promise<T> | null): Promise<T | null> =>
      promise ? promise.catch(() => null) : Promise.resolve(null);
    const role = currentUser.role;
    const canReadCatalog = canAccessAdminTab(role, 'stores');
    const canReadAssets = hasAdminRole(role, FILE_ASSETS_ROLES);
    const canReadPromotions = canAccessAdminTab(role, 'promotions');

    try {
      const [cats, storesList, floorsList, tenantsList, assets, promotionsList] = await Promise.all([
        safe(canReadCatalog ? fetchAdminCategories() : null),
        safe(canReadCatalog ? fetchAdminStores() : null),
        safe(canReadCatalog ? fetchAdminFloors() : null),
        safe(canReadCatalog ? fetchAdminTenants() : null),
        safe(canReadAssets ? fetchFileAssets() : null),
        safe(canReadPromotions ? fetchAdminPromotions() : null),
      ]);
      if (cats) setCategories(cats);
      if (storesList) setStores(storesList);
      if (floorsList) setFloors(floorsList);
      if (tenantsList) setTenants(tenantsList);
      if (assets) setFileAssets(assets);
      if (promotionsList) setPromotions(promotionsList);
    } finally {
      setLoading(false);
    }
  }

  function resetAdminData() {
    setError(null);
    setNotice(null);
    setCategoryErrors({});
    setStoreErrors({});
    setTenantErrors({});
    setPromotionErrors({});
    setCategories([]);
    setStores([]);
    setFloors([]);
    setTenants([]);
    setFileAssets([]);
    setPromotions([]);
    setEditingCategoryId(null);
    setEditingStoreId(null);
    setEditingTenantId(null);
    setEditingPromotionId(null);
    setCategoryForm(emptyCategoryForm);
    setStoreForm(createEmptyStoreForm());
    setTenantForm(emptyTenantForm);
    setPromotionForm(createEmptyPromotionForm());
  }

  function syncAfterAdminChange() {
    // Публичный кеш карты и админские списки должны обновиться сразу,
    // в том числе при каскадных изменениях (например, скрытие магазина
    // деактивирует его акции) — без перезагрузки страницы.
    void invalidatePublicQueries(queryClient);
    if (user) void loadData(user);
  }

  function validateCategoryForm(form: AdminCategoryForm): FieldErrors {
    const errors: FieldErrors = {};
    const name = form.name.trim();
    if (!name) {
      errors.name = 'Введите название категории';
    } else {
      const nameError = maxLengthError(name, 120, 'Название категории');
      if (nameError) errors.name = nameError;
    }
    const slug = form.slug.trim();
    const slugError = maxLengthError(slug, 160, 'Slug категории');
    if (slugError) errors.slug = slugError;
    const icon = form.icon.trim();
    const iconError = maxLengthError(icon, 80, 'Иконка категории');
    if (iconError) errors.icon = iconError;
    if (parseSortOrderInput(form.sortOrder) === null) {
      errors.sortOrder = 'Порядок категории должен быть целым числом от 0 до 1 000 000';
    }
    return errors;
  }

  function validateStoreForm(form: AdminStoreForm): FieldErrors {
    const errors: FieldErrors = {};
    const isSuperAdmin = user?.role === 'SUPER_ADMIN';
    const isCreate = !editingStoreId || editingStoreId === 'new';
    const name = form.name.trim();
    if (!name) {
      errors.name = 'Введите название магазина';
    } else {
      const nameError = maxLengthError(name, 160, 'Название магазина');
      if (nameError) errors.name = nameError;
    }
    const slug = form.slug.trim();
    const slugError = maxLengthError(slug, 180, 'Slug магазина');
    if (slugError) errors.slug = slugError;
    if (isCreate) {
      if (!form.categoryId) errors.categoryId = 'Выберите категорию';
      if (!form.floorId) errors.floorId = 'Выберите этаж';
      if (isSuperAdmin && !form.tenantId) errors.tenantId = 'Выберите арендатора';
    } else if (!isSuperAdmin) {
      const existingStore = stores.find((store) => store.id === editingStoreId);
      if (existingStore && form.tenantId !== (existingStore.tenant?.id ?? '')) {
        errors.tenantId = 'Изменять арендатора магазина может только супер-администратор';
      }
    }
    if (form.email.trim() && !isValidOptionalEmail(form.email)) {
      errors.email = 'Укажите корректный email магазина';
    }
    const roomNumber = form.roomNumber.trim();
    const phone = form.phone.trim();
    const website = form.website.trim();
    const roomError = maxLengthError(roomNumber, 80, 'Кабинет / номер');
    if (roomError) errors.roomNumber = roomError;
    const phoneError = maxLengthError(phone, 32, 'Телефон');
    if (phoneError) errors.phone = phoneError;
    if (website) {
      const normalized = normalizeWebsite(website);
      if (normalized === null) {
        errors.website = 'Укажите корректный адрес сайта (например, example.com)';
      } else {
        const websiteError = maxLengthError(normalized, 255, 'Сайт');
        if (websiteError) errors.website = websiteError;
      }
    }
    const mapX = form.mapX.trim();
    if (mapX !== '') {
      const parsed = Number(mapX);
      if (!Number.isFinite(parsed) || parsed < 0) {
        errors.mapX = 'Координата X должна быть неотрицательным числом';
      }
    }
    const mapY = form.mapY.trim();
    if (mapY !== '') {
      const parsed = Number(mapY);
      if (!Number.isFinite(parsed) || parsed < 0) {
        errors.mapY = 'Координата Y должна быть неотрицательным числом';
      }
    }
    for (const day of WEEK_DAYS) {
      const dayHours = form.workingHours[day.key];
      if (!dayHours.open) continue;
      if (!dayHours.from || !dayHours.to) {
        errors.workingHours = `Часы работы (${day.label}): укажите время начала и окончания`;
        break;
      }
      if (dayHours.from >= dayHours.to) {
        errors.workingHours = `Часы работы (${day.label}): время окончания должно быть позже времени начала`;
        break;
      }
    }
    return errors;
  }

  function validateTenantForm(form: AdminTenantForm): FieldErrors {
    const errors: FieldErrors = {};
    const name = form.name.trim();
    if (!name) {
      errors.name = 'Введите название арендатора';
    } else {
      const nameError = maxLengthError(name, 160, 'Название арендатора');
      if (nameError) errors.name = nameError;
    }
    const legalName = form.legalName.trim();
    const legalError = maxLengthError(legalName, 200, 'Юридическое название');
    if (legalError) errors.legalName = legalError;
    const phone = form.phone.trim();
    const phoneError = maxLengthError(phone, 32, 'Телефон');
    if (phoneError) errors.phone = phoneError;
    if (form.email.trim() && !isValidOptionalEmail(form.email)) {
      errors.email = 'Укажите корректный email арендатора';
    }
    const website = form.website.trim();
    if (website) {
      const normalized = normalizeWebsite(website);
      if (normalized === null) {
        errors.website = 'Укажите корректный адрес сайта (например, example.com)';
      } else {
        const websiteError = maxLengthError(normalized, 255, 'Сайт');
        if (websiteError) errors.website = websiteError;
      }
    }
    return errors;
  }

  function validatePromotionForm(form: PromotionForm): FieldErrors {
    const errors: FieldErrors = {};
    const isSuperAdmin = user?.role === 'SUPER_ADMIN';
    const title = form.title.trim();
    const slug = form.slug.trim();
    if (!title) {
      errors.title = 'Введите название акции';
    } else {
      const titleError = maxLengthError(title, 200, 'Название акции');
      if (titleError) errors.title = titleError;
    }
    if (!slug) {
      errors.slug = 'Введите slug акции или сгенерируйте его из названия';
    } else {
      const slugError = maxLengthError(slug, 200, 'Slug акции');
      if (slugError) errors.slug = slugError;
    }
    const description = form.description?.trim() ?? '';
    const terms = form.terms?.trim() ?? '';
    const buttonText = form.buttonText?.trim() ?? '';
    const buttonUrl = form.buttonUrl?.trim() ?? '';
    const lengthChecks: Array<[string, string | null, string]> = [
      ['description', maxLengthError(description, 5000, 'Описание'), 'description'],
      ['terms', maxLengthError(terms, 20000, 'Условия'), 'terms'],
      ['buttonText', maxLengthError(buttonText, 120, 'Текст кнопки'), 'buttonText'],
      ['buttonUrl', maxLengthError(buttonUrl, 2048, 'Ссылка кнопки'), 'buttonUrl'],
    ];
    for (const [key, message] of lengthChecks) {
      if (message) errors[key] = message;
    }
    if (!errors.buttonUrl && !isValidOptionalCtaUrl(buttonUrl)) {
      errors.buttonUrl = 'Ссылка кнопки должна начинаться с «/» или с «http://» / «https://»';
    }
    if (parseOptionalSortOrder(form.sortOrder) === null) {
      errors.sortOrder = 'Порядок акции должен быть целым числом от 0 до 1 000 000';
    }

    const isActive = form.isActive ?? true;
    const startsAtRaw = form.startsAt ?? '';
    const endsAtRaw = form.endsAt ?? '';
    const startsMs = startsAtRaw ? Date.parse(startsAtRaw) : null;
    const endsMs = endsAtRaw ? Date.parse(endsAtRaw) : null;
    if (isActive && !startsAtRaw) errors.startsAt = 'Укажите дату начала акции';
    else if (startsAtRaw && (startsMs === null || !Number.isFinite(startsMs))) {
      errors.startsAt = 'Укажите корректную дату начала';
    }
    if (isActive && !endsAtRaw) errors.endsAt = 'Укажите дату окончания акции';
    else if (endsAtRaw && (endsMs === null || !Number.isFinite(endsMs))) {
      errors.endsAt = 'Укажите корректную дату окончания';
    }
    if (!errors.startsAt && !errors.endsAt && startsMs !== null && endsMs !== null && startsMs >= endsMs) {
      errors.endsAt = 'Дата окончания должна быть позже даты начала';
    }

    const storeId = form.storeId || null;
    const selectedStore = storeId ? stores.find((store) => store.id === storeId) ?? null : null;
    if (storeId && !selectedStore) {
      errors.storeId = 'Выбранный магазин не найден. Обновите данные и повторите попытку.';
    }
    if (isActive) {
      if (!selectedStore) {
        if (!errors.storeId) errors.storeId = 'Для активной акции выберите магазин';
      } else if (!selectedStore.isActive || !selectedStore.isVisible) {
        errors.storeId = 'Нельзя опубликовать акцию: выбранный магазин неактивен или скрыт';
      } else if (!selectedStore.tenantId) {
        errors.tenantId = 'У выбранного магазина не указан арендатор — акцию нельзя опубликовать';
      } else {
        const tenant = tenants.find((item) => item.id === selectedStore.tenantId);
        if (!tenant) {
          errors.tenantId = 'Арендатор выбранного магазина не найден';
        } else if (!tenant.isActive) {
          errors.tenantId = 'Нельзя опубликовать акцию: арендатор магазина неактивен';
        }
      }
    }
    void isSuperAdmin;
    return errors;
  }

  function validateBlurField(
    validator: () => FieldErrors,
    setErrors: React.Dispatch<React.SetStateAction<FieldErrors>>,
    field: string,
  ) {
    const message = validator()[field] ?? null;
    setErrors((prev) => {
      const next = { ...prev };
      if (message) next[field] = message;
      else delete next[field];
      return next;
    });
  }

  function clearFieldError(
    setErrors: React.Dispatch<React.SetStateAction<FieldErrors>>,
    field: string,
  ) {
    setErrors((prev) => {
      if (!(field in prev)) return prev;
      const next = { ...prev };
      delete next[field];
      return next;
    });
  }

  async function submitCategory() {
    const errors = validateCategoryForm(categoryForm);
    if (Object.keys(errors).length > 0) {
      setCategoryErrors(errors);
      setError(null);
      focusFirstInvalidField(errors);
      return;
    }
    setCategoryErrors({});
    const name = categoryForm.name.trim();
    const slug = categoryForm.slug.trim();
    const description = categoryForm.description.trim();
    const icon = categoryForm.icon.trim();
    const sortOrder = parseSortOrderInput(categoryForm.sortOrder) as number;

    setActionLoading(editingCategoryId ?? 'new-category');
    setError(null);

    try {
      if (editingCategoryId && editingCategoryId !== 'new') {
        const dto: UpdateCategoryInput = {
          name,
          slug: slug || undefined,
          description: description || null,
          icon: icon || null,
          sortOrder,
          isActive: categoryForm.isActive,
        };
        const updated = await updateAdminCategory(editingCategoryId, dto);
        setCategories((prev) =>
          prev.map((cat) => (cat.id === updated.id ? updated : cat)),
        );
        setNotice('Категория сохранена.');
        syncAfterAdminChange();
      } else {
        const dto: CreateCategoryInput = {
          name,
          slug: slug || undefined,
          description: description || null,
          icon: icon || null,
          sortOrder,
          isActive: categoryForm.isActive,
        };
        const created = await createAdminCategory(dto);
        setCategories((prev) => [...prev, created]);
        setNotice('Категория создана.');
        syncAfterAdminChange();
      }

      setCategoryForm(emptyCategoryForm);
      setEditingCategoryId(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось сохранить категорию');
    } finally {
      setActionLoading(null);
    }
  }

  async function removeCategory(id: string) {
    setActionLoading(`delete-category-${id}`);
    setError(null);

    try {
      const deleted = await deleteAdminCategory(id);
      setCategories((prev) => prev.map((cat) => (cat.id === deleted.id ? deleted : cat)));
      setNotice('Категория скрыта.');
      syncAfterAdminChange();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось удалить категорию');
    } finally {
      setActionLoading(null);
    }
  }

  async function submitStore() {
    const errors = validateStoreForm(storeForm);
    if (Object.keys(errors).length > 0) {
      setStoreErrors(errors);
      setError(null);
      focusFirstInvalidField(errors);
      return;
    }
    setStoreErrors({});
    const isSuperAdmin = user?.role === 'SUPER_ADMIN';
    const name = storeForm.name.trim();
    const slug = storeForm.slug.trim();
    const email = storeForm.email.trim();
    const roomNumber = storeForm.roomNumber.trim();
    const phone = storeForm.phone.trim();
    const website = normalizeWebsite(storeForm.website) ?? '';
    const mapX = storeForm.mapX.trim() === '' ? null : Number(storeForm.mapX.trim());
    const mapY = storeForm.mapY.trim() === '' ? null : Number(storeForm.mapY.trim());

    setActionLoading(editingStoreId ?? 'new-store');
    setError(null);

    const workingHoursParsed = serializeWorkingHours(storeForm.workingHours);
    const tenantField = isSuperAdmin ? { tenantId: storeForm.tenantId || null } : {};

    try {
      if (editingStoreId && editingStoreId !== 'new') {
        const dto: UpdateStoreInput = {
          name,
          slug: slug || undefined,
          ...tenantField,
          categoryId: storeForm.categoryId || null,
          floorId: storeForm.floorId || null,
          description: storeForm.description.trim() || null,
          roomNumber: roomNumber || null,
          phone: phone || null,
          email: email || null,
          website: website || null,
          workingHours: workingHoursParsed ?? null,
          searchKeywords: storeForm.searchKeywords.trim() || null,
          logoAssetId: storeForm.logoAssetId || null,
          clearLogoAsset: !storeForm.logoAssetId,
          coverAssetId: storeForm.coverAssetId || null,
          panoramaAssetId: storeForm.panoramaAssetId || null,
          mapX,
          mapY,
          isActive: storeForm.isActive,
          isVisible: storeForm.isVisible,
        };
        const updated = await updateAdminStore(editingStoreId, dto);
        setStores((prev) =>
          prev.map((store) => (store.id === updated.id ? updated : store)),
        );
        setNotice('Магазин сохранён.');
        syncAfterAdminChange();
      } else {
        const dto: CreateStoreInput = {
          name,
          slug: slug || undefined,
          ...tenantField,
          categoryId: storeForm.categoryId || null,
          floorId: storeForm.floorId || null,
          description: storeForm.description.trim() || null,
          roomNumber: roomNumber || null,
          phone: phone || null,
          email: email || null,
          website: website || null,
          workingHours: workingHoursParsed ?? null,
          searchKeywords: storeForm.searchKeywords.trim() || null,
          logoAssetId: storeForm.logoAssetId || null,
          coverAssetId: storeForm.coverAssetId || null,
          panoramaAssetId: storeForm.panoramaAssetId || null,
          mapX,
          mapY,
          isActive: storeForm.isActive,
          isVisible: storeForm.isVisible,
        };
        const created = await createAdminStore(dto);
        setStores((prev) => [...prev, created]);
        setNotice('Магазин создан.');
        syncAfterAdminChange();
      }

      setStoreForm(createEmptyStoreForm());
      setEditingStoreId(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось сохранить магазин');
    } finally {
      setActionLoading(null);
    }
  }

  async function removeStore(id: string) {
    setActionLoading(`delete-store-${id}`);
    setError(null);

    try {
      const deleted = await deleteAdminStore(id);
      setStores((prev) => prev.map((store) => (store.id === deleted.id ? deleted : store)));
      setNotice('Магазин скрыт.');
      syncAfterAdminChange();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось удалить магазин');
    } finally {
      setActionLoading(null);
    }
  }

  async function submitTenant() {
    const errors = validateTenantForm(tenantForm);
    if (Object.keys(errors).length > 0) {
      setTenantErrors(errors);
      setError(null);
      focusFirstInvalidField(errors);
      return;
    }
    setTenantErrors({});
    const name = tenantForm.name.trim();
    const legalName = tenantForm.legalName.trim();
    const phone = tenantForm.phone.trim();
    const email = tenantForm.email.trim();
    const website = normalizeWebsite(tenantForm.website) ?? '';

    setActionLoading(editingTenantId ?? 'new-tenant');
    setError(null);

    try {
      if (editingTenantId && editingTenantId !== 'new') {
        const dto: UpdateTenantInput = {
          name,
          legalName: legalName || null,
          description: tenantForm.description.trim() || null,
          phone: phone || null,
          email: email || null,
          website: website || null,
          logoAssetId: tenantForm.logoAssetId || null,
          isActive: tenantForm.isActive,
        };
        const updated = await updateAdminTenant(editingTenantId, dto);
        setTenants((prev) => prev.map((t) => (t.id === updated.id ? updated : t)));
        setNotice('Арендатор сохранён.');
        syncAfterAdminChange();
      } else {
        const dto: CreateTenantInput = {
          name,
          legalName: legalName || null,
          description: tenantForm.description.trim() || null,
          phone: phone || null,
          email: email || null,
          website: website || null,
          logoAssetId: tenantForm.logoAssetId || null,
          isActive: tenantForm.isActive,
        };
        const created = await createAdminTenant(dto);
        setTenants((prev) => [...prev, created]);
        setNotice('Арендатор создан.');
        syncAfterAdminChange();
      }

      setTenantForm(emptyTenantForm);
      setEditingTenantId(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось сохранить арендатора');
    } finally {
      setActionLoading(null);
    }
  }

  async function removeTenant(id: string) {
    setActionLoading(`delete-tenant-${id}`);
    setError(null);

    try {
      const deleted = await deleteAdminTenant(id);
      setTenants((prev) => prev.map((t) => (t.id === deleted.id ? deleted : t)));
      setNotice('Арендатор скрыт.');
      syncAfterAdminChange();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось удалить арендатора');
    } finally {
      setActionLoading(null);
    }
  }

  async function submitPromotion() {
    const errors = validatePromotionForm(promotionForm);
    if (Object.keys(errors).length > 0) {
      setPromotionErrors(errors);
      setError(null);
      focusFirstInvalidField(errors);
      return;
    }
    setPromotionErrors({});
    const isSuperAdmin = user?.role === 'SUPER_ADMIN';
    const title = promotionForm.title.trim();
    const slug = promotionForm.slug.trim();
    const description = promotionForm.description?.trim() ?? '';
    const terms = promotionForm.terms?.trim() ?? '';
    const buttonText = promotionForm.buttonText?.trim() ?? '';
    const buttonUrl = promotionForm.buttonUrl?.trim() ?? '';
    const sortOrder = parseOptionalSortOrder(promotionForm.sortOrder) as number;
    const storeId = promotionForm.storeId || null;
    const isActive = promotionForm.isActive ?? true;

    setActionLoading(editingPromotionId ?? 'new-promotion');
    setError(null);

    try {
      const dto: CreatePromotionInput = {
        title,
        slug,
        description: description || null,
        terms: terms || null,
        buttonText: buttonText || null,
        buttonUrl: buttonUrl || null,
        // Если выбран магазин, арендатор определяется бэкендом по магазину.
        tenantId: storeId ? null : isSuperAdmin ? promotionForm.tenantId || null : null,
        storeId,
        imageAssetId: promotionForm.imageAssetId || null,
        startsAt: promotionForm.startsAt || null,
        endsAt: promotionForm.endsAt || null,
        isActive,
        sortOrder,
        metadata: promotionForm.metadata ?? null,
      };

      if (editingPromotionId && editingPromotionId !== 'new') {
        const updated = await updateAdminPromotion(editingPromotionId, dto);
        setPromotions((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
        setNotice('Акция сохранена.');
        syncAfterAdminChange();
      } else {
        const created = await createAdminPromotion(dto);
        setPromotions((prev) => [created, ...prev]);
        setNotice('Акция создана.');
        syncAfterAdminChange();
      }
      setEditingPromotionId(null);
      setPromotionForm(createEmptyPromotionForm());
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось сохранить акцию');
    } finally {
      setActionLoading(null);
    }
  }

  async function removePromotion(id: string) {
    setActionLoading(`delete-promotion-${id}`);
    setError(null);

    try {
      const deleted = await deleteAdminPromotion(id);
      setPromotions((prev) => prev.map((p) => (p.id === deleted.id ? deleted : p)));
      setNotice('Акция удалена.');
      syncAfterAdminChange();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось удалить акцию');
    } finally {
      setActionLoading(null);
    }
  }

  async function restorePromotion(id: string) {
    setActionLoading(`restore-promotion-${id}`);
    setError(null);

    try {
      const restored = await updateAdminPromotion(id, { isActive: true });
      setPromotions((prev) => prev.map((p) => (p.id === restored.id ? restored : p)));
      setNotice('Акция восстановлена.');
      syncAfterAdminChange();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось восстановить акцию');
    } finally {
      setActionLoading(null);
    }
  }

  function startEditPromotion(promotion: PromotionAdmin) {
    setError(null);
    setEditingPromotionId(promotion.id);
    setPromotionForm({
      id: promotion.id,
      title: promotion.title,
      slug: promotion.slug,
      description: promotion.description ?? '',
      terms: promotion.terms ?? '',
      buttonText: promotion.buttonText ?? '',
      buttonUrl: promotion.buttonUrl ?? '',
      tenantId: promotion.tenantId,
      storeId: promotion.storeId,
      imageAssetId: promotion.imageAssetId,
      startsAt: promotion.startsAt,
      endsAt: promotion.endsAt,
      isActive: promotion.isActive,
      sortOrder: String(promotion.sortOrder ?? 0),
      metadata: promotion.metadata ?? null,
    });
  }

  async function handleCoverUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploadingCover(true);
    setError(null);
    try {
      const asset = await uploadFileAsset(file, 'STORE_COVER');
      setFileAssets((prev) => [asset, ...prev]);
      setStoreForm((prev) => ({ ...prev, coverAssetId: asset.id }));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось загрузить обложку');
    } finally {
      setUploadingCover(false);
      if (coverFileInputRef.current) {
        coverFileInputRef.current.value = '';
      }
    }
  }

  async function handlePanoramaUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingCover(true);
    setError(null);
    try {
      const asset = await uploadFileAsset(file, 'IMAGE');
      setFileAssets((prev) => [asset, ...prev]);
      setStoreForm((prev) => ({ ...prev, panoramaAssetId: asset.id }));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось загрузить панораму');
    } finally {
      setUploadingCover(false);
      if (panoramaFileInputRef.current) panoramaFileInputRef.current.value = '';
    }
  }

  async function handleLogoUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploadingCover(true);
    setError(null);
    try {
      const asset = await uploadFileAsset(file, 'STORE_LOGO');
      setFileAssets((prev) => [asset, ...prev]);
      setStoreForm((prev) => ({ ...prev, logoAssetId: asset.id }));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось загрузить логотип');
    } finally {
      setUploadingCover(false);
      if (logoFileInputRef.current) {
        logoFileInputRef.current.value = '';
      }
    }
  }

  async function handleCategoryIconUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploadingIcon(true);
    setError(null);
    try {
      const asset = await uploadFileAsset(file, 'IMAGE');
      setFileAssets((prev) => [asset, ...prev]);
      const url = resolveAssetUrl(asset.url) ?? '';
      setCategoryForm((prev) => ({ ...prev, icon: url }));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось загрузить иконку');
    } finally {
      setUploadingIcon(false);
      if (categoryIconFileInputRef.current) {
        categoryIconFileInputRef.current.value = '';
      }
    }
  }

  async function handleTenantLogoUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploadingTenantLogo(true);
    setError(null);
    try {
      const asset = await uploadFileAsset(file, 'TENANT_LOGO');
      setFileAssets((prev) => [asset, ...prev]);
      setTenantForm((prev) => ({ ...prev, logoAssetId: asset.id }));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось загрузить логотип');
    } finally {
      setUploadingTenantLogo(false);
      if (tenantLogoFileInputRef.current) {
        tenantLogoFileInputRef.current.value = '';
      }
    }
  }

  const categoryOptions = useMemo(() => {
    const selectedId = storeForm.categoryId;
    return categories.filter((cat) => cat.isActive || cat.id === selectedId);
  }, [categories, storeForm.categoryId]);

  async function refreshData() {
    if (!user) return;
    setRefreshing(true);
    setError(null);
    try {
      await loadData(user);
      setRefreshKey((prev) => prev + 1);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось обновить данные');
    } finally {
      setRefreshing(false);
    }
  }

  const filteredCategories = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return categories;
    return categories.filter(
      (c) => c.name.toLowerCase().includes(q) || c.slug.toLowerCase().includes(q),
    );
  }, [categories, search]);

  const filteredStores = useMemo(
    () =>
      rankByTrigram(
        stores,
        search,
        (s) => [s.name, s.category?.name, s.roomNumber],
        0.25,
      ),
    [stores, search],
  );

  const filteredTenants = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return tenants;
    return tenants.filter(
      (t) => t.name.toLowerCase().includes(q) || (t.legalName ?? '').toLowerCase().includes(q),
    );
  }, [tenants, search]);

  const filteredPromotions = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return promotions;
    return promotions.filter((p) =>
      p.title.toLowerCase().includes(q) ||
      p.slug.toLowerCase().includes(q) ||
      p.store?.name.toLowerCase().includes(q),
    );
  }, [promotions, search]);

  if (!user) {
    return (
      <div className={styles.loginPage}>
        <div className={styles.loginCard}>
          <div className={styles.loginIntro}>
            <h2>Вход</h2>
            <p>Панель управления торговым центром</p>
          </div>
          <form className={styles.loginForm} onSubmit={handleLogin} noValidate>
            <label className={styles.field}>
              <span className={styles.label}>Email</span>
              <input
                className={styles.input}
                type="email"
                value={loginEmail}
                onChange={(e) => setLoginEmail(e.target.value)}
                placeholder="admin@greenmall.local"
                autoComplete="username"
                required
              />
            </label>
            <label className={styles.field}>
              <span className={styles.label}>Пароль</span>
              <span className={styles.passwordWrap}>
                <input
                  className={styles.input}
                  type={showPassword ? 'text' : 'password'}
                  value={loginPassword}
                  onChange={(e) => setLoginPassword(e.target.value)}
                  placeholder="••••••••"
                  autoComplete="current-password"
                  required
                  minLength={8}
                />
                <button
                  type="button"
                  className={styles.passwordToggle}
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? 'Скрыть пароль' : 'Показать пароль'}
                  aria-pressed={showPassword}
                >
                  <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    {showPassword ? (
                      <>
                        <path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 10 8 10 8a18.5 18.5 0 0 1-2.16 3.19" />
                        <path d="M6.61 6.61A18.5 18.5 0 0 0 2 12s3 8 10 8a9.12 9.12 0 0 0 5.39-1.61" />
                        <path d="M14.12 14.12a3 3 0 1 1-4.24-4.24" />
                        <line x1="2" y1="2" x2="22" y2="22" />
                      </>
                    ) : (
                      <>
                        <path d="M2 12s3-8 10-8 10 8 10 8-3 8-10 8-10-8-10-8Z" />
                        <circle cx="12" cy="12" r="3" />
                      </>
                    )}
                  </svg>
                </button>
              </span>
            </label>
            {loginError ? <p className={styles.error} role="alert">{loginError}</p> : null}
            <button className={styles.primaryBtn} type="submit" disabled={loginLoading}>
              {loginLoading ? 'Вход…' : 'Войти'}
            </button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className={`${styles.page} ${compact ? styles.compact : ''}`}>
      <header className={styles.sidebar}>
        <button
          type="button"
          className={styles.brand}
          onClick={onClose}
          title="Перейти на главную"
          aria-label="GreenMall — перейти на главную"
        >
          <span className={styles.brandMark}>G</span>
          <span className={styles.brandCopy}>
            <span className={styles.brandTitleRow}>
              <strong className={styles.brandName}>GreenMall</strong>
            </span>
            <span className={styles.brandMeta}>Панель управления ТЦ</span>
          </span>
        </button>
        <nav className={styles.tabs} aria-label="Разделы управления">
          {NAV_GROUPS.map((group) => {
            const items = group.items.filter((item) => canAccessAdminTab(user.role, item));
            if (items.length === 0) return null;
            return (
              <div className={styles.navGroup} key={group.label}>
                <span className={styles.navGroupTitle}>{group.label}</span>
                {items.map((item) => {
                  const info = SECTION_INFO[item];
                  return (
                    <button
                      type="button"
                      className={`${styles.tab} ${tab === item ? styles.tabActive : ''}`}
                      onClick={() => setTab(item)}
                      aria-current={tab === item ? 'page' : undefined}
                      key={item}
                    >
                      <span className={styles.tabIcon}><AdminIcon name={info.icon} /></span>
                      <span className={styles.tabText}>{info.title}</span>
                    </button>
                  );
                })}
              </div>
            );
          })}
        </nav>
        <div className={styles.sidebarFooter}>
          <div className={styles.profile}>
            <span className={styles.profileAvatar}>
              {(user.fullName ?? user.email).slice(0, 1).toUpperCase()}
              <span className={styles.profileStatus} aria-hidden="true" />
            </span>
            <span className={styles.profileText}>
              <strong className={styles.profileName}>{user.fullName ?? user.email}</strong>
              <span className={styles.profileRole}>{user.role}</span>
            </span>
          </div>
          <button
            className={`${styles.logoutBtn} gm-admin-logout`}
            type="button"
            onClick={handleLogout}
          >
            <svg aria-hidden="true" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              <path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4" />
              <polyline points="10 17 15 12 10 7" />
              <line x1="15" y1="12" x2="3" y2="12" />
            </svg>
            <span>Выйти</span>
          </button>
        </div>
      </header>

      <div className={styles.workspace}>
        <header className={styles.header}>
          <div className={styles.headerTitleRow}>
            <div>
              <h1 className={styles.heading}>{safeSectionInfo.title}</h1>
              <p className={styles.sectionDescription}>{safeSectionInfo.description}</p>
            </div>
          </div>
          {canAccessCurrentTab ? (
            <div className={styles.headerActions}>
              <button
                className={styles.refreshBtn}
                type="button"
                onClick={refreshData}
                disabled={refreshing}
              >
                <span aria-hidden="true" className={refreshing ? styles.spinning : ''}>↻</span>
                {refreshing ? 'Обновление…' : 'Обновить данные'}
              </button>
            </div>
          ) : null}
        </header>
        <main className={styles.content + (tab === 'routes' ? ' ' + styles.contentFixed : '')}>
      {!canAccessCurrentTab ? (
        <ForbiddenState
          description={`Раздел «${safeSectionInfo.title}» недоступен для вашей роли.`}
        />
      ) : (
        <>
      {notice ? <p className={styles.notice} role="status">{notice}</p> : null}
      {SEARCHABLE_TABS.includes(tab) ? (
        <div className={styles.searchRow} role="search">
          <span className={styles.searchIcon} aria-hidden="true">⌕</span>
          <input
            className={styles.input}
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={`Поиск: ${SECTION_INFO[tab].title.toLowerCase()}…`}
            aria-label={`Поиск в разделе «${SECTION_INFO[tab].title}»`}
          />
          {search ? (
            <button className={styles.clearSearchBtn} type="button" onClick={() => setSearch('')}>
              Очистить
            </button>
          ) : null}
          <span className={styles.searchCount} aria-live="polite">
            {tab === 'categories'
              ? `${filteredCategories.length} категорий`
              : tab === 'stores'
                ? `${filteredStores.length} магазинов`
                : tab === 'tenants'
                  ? `${filteredTenants.length} арендаторов`
                  : `${filteredPromotions.length} акций`}
          </span>
        </div>
      ) : null}

      {tab === 'routes' ? (
            <AdminErrorBoundary>
          <Suspense fallback={<div className={styles.loading}>Загрузка редактора…</div>}>
            <RouteAdminPanel />
          </Suspense>
            </AdminErrorBoundary>
      ) : tab === 'settings' ? (
        <AdminErrorBoundary>
          <Suspense fallback={<div className={styles.loading}>Загрузка настроек…</div>}>
            <SettingsTab currentUser={user} floors={floors} refreshKey={refreshKey} />
          </Suspense>
        </AdminErrorBoundary>
      ) : tab === 'icons' ? (
        <AdminErrorBoundary>
          <Suspense fallback={<div className={styles.loading}>Загрузка редактора…</div>}>
            <InfrastructureIconsTab floors={floors} stores={stores} />
          </Suspense>
        </AdminErrorBoundary>
      ) : tab === 'statistics' ? (
        <StatisticsTab onRefreshKey={refreshKey} canExport={user.role !== 'ADS_MANAGER'} />
      ) : tab === 'promotions' ? (
        <Suspense fallback={<div className={styles.loading}>Загрузка акций…</div>}>
          <PromotionsTab
            promotions={promotions}
            filteredPromotions={filteredPromotions}
            promotionForm={promotionForm}
            setPromotionForm={setPromotionForm}
            editingPromotionId={editingPromotionId}
            setEditingPromotionId={setEditingPromotionId}
            actionLoading={actionLoading}
            stores={stores}
            tenants={tenants}
            fileAssets={fileAssets}
            error={error}
            setError={setError}
            fieldErrors={promotionErrors}
            onBlurField={(field) =>
              validateBlurField(() => validatePromotionForm(promotionForm), setPromotionErrors, field)
            }
            onClearFieldError={(field) => clearFieldError(setPromotionErrors, field)}
            isDirty={promotionDirty}
            canAssignTenant={user.role === 'SUPER_ADMIN'}
            canEdit={user.role !== 'ANALYTICS_VIEWER'}
            onSubmit={submitPromotion}
            onRemove={removePromotion}
            onRestore={restorePromotion}
            onAddNew={() => {
              setEditingPromotionId(null);
              setPromotionForm(createEmptyPromotionForm());
              setError(null);
            }}
            onEdit={startEditPromotion}
          />
        </Suspense>
      ) : (
        <>
          {loading ? (
            <p className={styles.empty}>Загрузка...</p>
          ) : (
            <div className={styles.layout}>
              {tab === 'categories' && (
                <CategoriesTab
                  categories={categories}
                  filteredCategories={filteredCategories}
                  categoryForm={categoryForm}
                  setCategoryForm={setCategoryForm}
                  editingCategoryId={editingCategoryId}
                  setEditingCategoryId={setEditingCategoryId}
                  actionLoading={actionLoading}
                  error={error}
                  setError={setError}
                  fieldErrors={categoryErrors}
                  onBlurField={(field) =>
                    validateBlurField(() => validateCategoryForm(categoryForm), setCategoryErrors, field)
                  }
                  onClearFieldError={(field) => clearFieldError(setCategoryErrors, field)}
                  isDirty={categoryDirty}
                  onSubmit={submitCategory}
                  onRemove={removeCategory}
                  onAddNew={() => {
                    setCategoryForm(emptyCategoryForm);
                    setEditingCategoryId(null);
                    setError(null);
                  }}
                  onIconUpload={handleCategoryIconUpload}
                  iconFileInputRef={categoryIconFileInputRef}
                  uploadingIcon={uploadingIcon}
                />
              )}
              {tab === 'stores' && (
                <StoresTab
                  stores={stores}
                  filteredStores={filteredStores}
                  storeForm={storeForm}
                  setStoreForm={setStoreForm}
                  editingStoreId={editingStoreId}
                  setEditingStoreId={setEditingStoreId}
                  actionLoading={actionLoading}
                  categories={categories}
                  tenants={tenants}
                  floors={floors}
                  fileAssets={fileAssets}
                  categoryOptions={categoryOptions}
                  error={error}
                  setError={setError}
                  fieldErrors={storeErrors}
                  onBlurField={(field) =>
                    validateBlurField(() => validateStoreForm(storeForm), setStoreErrors, field)
                  }
                  onClearFieldError={(field) => clearFieldError(setStoreErrors, field)}
                  isDirty={storeDirty}
                  canAssignTenant={user.role === 'SUPER_ADMIN'}
                  onSubmit={submitStore}
                  onRemove={removeStore}
                  onAddNew={() => {
                    setStoreForm(createEmptyStoreForm());
                    setEditingStoreId(null);
                    setError(null);
                  }}
                  onCoverUpload={handleCoverUpload}
                  onLogoUpload={handleLogoUpload}
                  onPanoramaUpload={handlePanoramaUpload}
                  uploadingCover={uploadingCover}
                  coverFileInputRef={coverFileInputRef}
                  logoFileInputRef={logoFileInputRef}
                  panoramaFileInputRef={panoramaFileInputRef}
                />
              )}
              {tab === 'tenants' && (
                <TenantsTab
                  tenants={tenants}
                  filteredTenants={filteredTenants}
                  tenantForm={tenantForm}
                  setTenantForm={setTenantForm}
                  editingTenantId={editingTenantId}
                  setEditingTenantId={setEditingTenantId}
                  actionLoading={actionLoading}
                  fileAssets={fileAssets}
                  error={error}
                  setError={setError}
                  fieldErrors={tenantErrors}
                  onBlurField={(field) =>
                    validateBlurField(() => validateTenantForm(tenantForm), setTenantErrors, field)
                  }
                  onClearFieldError={(field) => clearFieldError(setTenantErrors, field)}
                  isDirty={tenantDirty}
                  onSubmit={submitTenant}
                  onRemove={removeTenant}
                  onAddNew={() => {
                    setTenantForm(emptyTenantForm);
                    setEditingTenantId(null);
                    setError(null);
                  }}
                  onTenantLogoUpload={handleTenantLogoUpload}
                  uploadingTenantLogo={uploadingTenantLogo}
                  tenantLogoFileInputRef={tenantLogoFileInputRef}
                />
              )}
              {tab === 'banners' && (
                <BannersTab
                  stores={stores}
                  fileAssets={fileAssets}
                  actionLoading={actionLoading}
                  error={error}
                  setError={setError}
                  onRefresh={async () => {
                    await loadData(user);
                    await invalidatePublicQueries(queryClient);
                  }}
                />
              )}
            </div>
          )}
        </>
      )}
        </>
      )}
        </main>
      </div>
    </div>
  );
}
