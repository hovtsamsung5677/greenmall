import { floorLabel } from '@utils/floors';
import { type Lang, placeName, tr } from '@utils/lang';
import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import type { Category, SubcategoryItem } from "./types";
import { matchesStore } from '@utils/storeSearch';
import { SearchIcon, ChevronUpIcon, BackIcon, FloorIcon } from "./icons";

import { CATEGORY_ICONS as ICON_MAP } from "@utils/categoryIcons";
import {
  isIconAssetFailed,
  markIconAssetFailed,
  normalizeIconAssetUrl,
} from "@utils/storeIcons";
import styles from "@styles/MallWidget.module.css";

import { fetchCategories, fetchStores, MAX_STORES } from "@api/categories";
import { resolveAssetUrl } from "@api/fileAssets";
import { fetchPublicPromotions, type PublicPromotion } from "@api/promotions";
import { MAP_REFETCH_INTERVAL, queryKeys } from "@api/queryKeys";
import {
  trackStoreCardViewed,
  trackCategorySelected,
  trackStoreSelected,
  trackSearchQuery,
  trackPromotionViewed,
  trackDataLoadError,
} from "@api/tracking";
import type { ApiCategory, ApiStore, ApiFileAsset } from "@api/types";
import StorePanoramaModal from './StorePanoramaModal';

function firstLetter(name: string): string {
  const trimmed = (name ?? '').trim();
  return trimmed ? Array.from(trimmed)[0].toUpperCase() : '?';
}

const CATEGORY_TRANSLATIONS: Record<string, Record<Lang, string>> = {
  clothing: { ru: 'Одежда', en: 'Clothing', tt: 'Кием' },
  shoes: { ru: 'Обувь', en: 'Shoes', tt: 'Аяк киеме' },
  electronics: { ru: 'Техника', en: 'Electronics', tt: 'Техника' },
  'beauty-and-health': { ru: 'Красота и здоровье', en: 'Beauty & Health', tt: 'Матурлык һәм сәламәтлек' },
  sport: { ru: 'Спорт', en: 'Sport', tt: 'Спорт' },
  'home-goods': { ru: 'Товары для дома', en: 'Home Goods', tt: 'Өй өчен товарлар' },
  'cafes-and-restaurants': { ru: 'Кафе и рестораны', en: 'Cafes & Restaurants', tt: 'Кафе һәм рестораннар' },
  groceries: { ru: 'Продукты', en: 'Groceries', tt: 'Азык-төлек' },
  'kids-goods': { ru: 'Детские товары', en: 'Kids Goods', tt: 'Балалар товарлары' },
  entertainment: { ru: 'Развлечения', en: 'Entertainment', tt: 'Күңел ачу' },
  services: { ru: 'Услуги', en: 'Services', tt: 'Хезмәтләр' },
  infrastructure: { ru: 'Инфраструктура', en: 'Infrastructure', tt: 'Инфраструктура' },
  atms: { ru: 'Банкоматы', en: 'ATMs', tt: 'Банкоматлар' },
  toilets: { ru: 'Туалеты', en: 'Toilets', tt: 'Бәдрәфләр' },
  parking: { ru: 'Парковка', en: 'Parking', tt: 'Машина кую урыны' },
};

const STORE_TRANSLATIONS: Record<string, Record<Lang, string>> = {
  sportmaster: { ru: 'Спортмастер', en: 'Sportmaster', tt: 'Спортмастер' },
  technopark: { ru: 'Технопарк', en: 'Technopark', tt: 'Технопарк' },
  'green-coffee': { ru: 'Кофейня GREEN', en: 'GREEN Coffee', tt: 'GREEN кофеханәсе' },
};

type Screen = "categories" | "detail" | "store-detail";

function translateCategory(slug: string, fallbackName: string, lang: Lang): string {
  if (/^мебель[\s,./&+–—-]*(?:и\s+)?сон$/i.test(fallbackName.trim())) {
    return tr(lang, 'Мебель', 'Furniture', 'Җиһаз');
  }
  return CATEGORY_TRANSLATIONS[slug]?.[lang] ?? CATEGORY_TRANSLATIONS[slug]?.ru ?? fallbackName;
}

function translateStore(slug: string, fallbackName: string, lang: Lang): string {
  return STORE_TRANSLATIONS[slug]?.[lang] ?? STORE_TRANSLATIONS[slug]?.ru ?? placeName(fallbackName, lang);
}

function buildCategories(
  apiCategories: ApiCategory[],
  apiStores: ApiStore[],
  lang: Lang,
): Category[] {
  const storesByCategory = new Map<string, ApiStore[]>();
  const storesWithoutCategory: ApiStore[] = [];
  for (const store of apiStores) {
    if (store.category?.id) {
      const list = storesByCategory.get(store.category.id) ?? [];
      list.push(store);
      storesByCategory.set(store.category.id, list);
    } else {
      storesWithoutCategory.push(store);
    }
  }

  const mapped: Category[] = apiCategories.map((category) => {
    const categoryStores = storesByCategory.get(category.id) ?? [];
    return {
      id: category.id,
      title: translateCategory(category.slug, category.name, lang),
      icon: normalizeIconAssetUrl(category.icon) ?? category.icon ?? category.slug,
      iconKey: (category.icon && ICON_MAP[category.icon]) ? category.icon : category.slug,
      items: [...categoryStores]
        .sort((a, b) => a.name.localeCompare(b.name, 'ru'))
        .map((store) => ({
          name: category.slug === 'infrastructure' || category.slug === 'toilets'
            ? `${translateStore(store.slug, store.name, lang)} · ${floorLabel(store.floor?.number) ?? '—'} ${tr(lang, 'этаж', 'floor', 'кат')}`
            : translateStore(store.slug, store.name, lang),
          count: 1,
          storeId: store.id,
          store,
        })),
    };
  });

  if (storesWithoutCategory.length > 0) {
    mapped.push({
      id: '__uncategorized',
      title: tr(lang, 'Другое', 'Other', 'Башка'),
      icon: 'infrastructure',
      items: [...storesWithoutCategory]
        .sort((a, b) => a.name.localeCompare(b.name, 'ru'))
        .map((store) => ({
          name: translateStore(store.slug, store.name, lang),
          count: 1,
          storeId: store.id,
          store,
        })),
    });
  }

  return mapped;
}

export interface MallWidgetProps {
  open?: boolean;
  categories?: Category[];
  lang?: Lang;
  refreshKey?: number;
  storeCardRequest?: { store: ApiStore } | null;
  onSelectItem?: (category: Category, floor: number, item: SubcategoryItem) => void;
  onPickStore?: (store: ApiStore) => void;
  onExpand?: () => void;
  onCollapse?: () => void;
  onPanoramaOpenChange?: (open: boolean) => void;
  resetToken?: number;
  activeFloor?: number;
  panelId?: string | null;
}

interface MallWidgetViewProps extends MallWidgetProps {
  categories: Category[];
  loading: boolean;
  loadError: boolean;
  onRetry: () => void;
}

function MallWidgetConnected(props: MallWidgetProps) {
  const { lang = 'ru', refreshKey, panelId = null } = props;
  const categoriesQuery = useQuery({
    queryKey: queryKeys.categories,
    queryFn: ({ signal }) => fetchCategories(signal),
    staleTime: MAP_REFETCH_INTERVAL,
    refetchInterval: MAP_REFETCH_INTERVAL,
  });
  const storesQuery = useQuery({
    queryKey: queryKeys.stores(MAX_STORES),
    queryFn: ({ signal }) => fetchStores(MAX_STORES, signal),
    staleTime: MAP_REFETCH_INTERVAL,
    refetchInterval: MAP_REFETCH_INTERVAL,
  });

  const categories = useMemo(
    () => buildCategories(categoriesQuery.data ?? [], storesQuery.data ?? [], lang),
    [categoriesQuery.data, storesQuery.data, lang],
  );
  const categoriesError = categories.length === 0 && (categoriesQuery.isError || storesQuery.isError);
  const lastTrackedErrorRef = useRef(false);

  useEffect(() => {
    if (!categoriesError) {
      lastTrackedErrorRef.current = false;
      return;
    }
    if (lastTrackedErrorRef.current) return;
    lastTrackedErrorRef.current = true;
    const error = categoriesQuery.error ?? storesQuery.error;
    console.error('MallWidget: failed to load categories', error);
    trackDataLoadError(
      'categories',
      error instanceof Error ? error.message : undefined,
      panelId,
    );
  }, [categoriesError, categoriesQuery.error, storesQuery.error, panelId]);

  // После выхода из админки принудительно обновляем каталог, не дожидаясь опроса.
  const previousRefreshKeyRef = useRef(refreshKey);
  useEffect(() => {
    if (refreshKey === previousRefreshKeyRef.current) return;
    previousRefreshKeyRef.current = refreshKey;
    void categoriesQuery.refetch();
    void storesQuery.refetch();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refreshKey]);

  const retry = () => {
    void categoriesQuery.refetch();
    void storesQuery.refetch();
  };

  return (
    <MallWidgetView
      {...props}
      categories={categories}
      loading={categoriesQuery.isLoading || storesQuery.isLoading}
      loadError={categoriesError}
      onRetry={retry}
    />
  );
}

export default function MallWidget(props: MallWidgetProps) {
  if (props.categories) {
    return (
      <MallWidgetView
        {...props}
        categories={props.categories}
        loading={false}
        loadError={false}
        onRetry={() => undefined}
      />
    );
  }
  return <MallWidgetConnected {...props} />;
}

function MallWidgetView({
  open = false,
  categories,
  lang = 'ru',
  storeCardRequest,
  onSelectItem,
  onPickStore,
  onExpand,
  onCollapse,
  onPanoramaOpenChange,
  resetToken,
  activeFloor,
  panelId = null,
  loading,
  loadError,
  onRetry,
}: MallWidgetViewProps) {
  const [screen, setScreen] = useState<Screen>("categories");
  const [search, setSearch] = useState('');
  const panelIdRef = useRef<string | null>(panelId);
  panelIdRef.current = panelId;
  const lastTrackedSearchRef = useRef<string | null>(null);
  const trackedPromotionsRef = useRef<Set<string>>(new Set());
  // Сброс строки поиска по клику вне карты (как у иконки магазина).
  useEffect(() => {
    if (resetToken) {
      setSearch('');
      lastTrackedSearchRef.current = null;
    }
  }, [resetToken]);
  const [currentCategory, setCurrentCategory] = useState<Category | null>(null);
  const [selectedStore, setSelectedStore] = useState<ApiStore | null>(null);
  const [storePromotions, setStorePromotions] = useState<PublicPromotion[]>([]);
  const [panoramaOpen, setPanoramaOpen] = useState(false);
  const [, setIconRevision] = useState(0);

  // При сворачивании сбрасываем состояние только для store-detail: иначе класс
  // storeDetailSlideWrapper (display:flex !important) перебивает grid-схлопывание
  // и виджет визуально не закрывается, а при переходе на каталог мелькает контент.
  // Для "categories"/"detail" экран не трогаем — грид схлопывается плавно.
  // При повторном открытии из пустого "detail" возвращаем каталог.
  useEffect(() => {
    if (!open) {
      if (screen === "store-detail") {
        setScreen("detail");
        setCurrentCategory(null);
        setSelectedStore(null);
        setStorePromotions([]);
        setSearch("");
        setPanoramaOpen(false);
      }
    } else if (screen === "detail" && !currentCategory && !selectedStore) {
      setScreen("categories");
    }
  }, [open, screen, currentCategory, selectedStore]);

  const storesById = useMemo(() => {
    const map = new Map<string, ApiStore>();
    for (const cat of categories) {
      for (const item of cat.items) {
        if (item.storeId && item.store) {
          map.set(item.storeId, item.store);
        }
      }
    }
    return map;
  }, [categories]);

  useEffect(() => {
    if (!storeCardRequest) return;
    const { store } = storeCardRequest;
    trackStoreSelected(store.id, store.name, panelIdRef.current);
    setCurrentCategory(null);
    setSelectedStore(store);
    setScreen('store-detail');
  }, [storeCardRequest]);

  useEffect(() => {
    if (selectedStore?.id) trackStoreCardViewed(selectedStore.id, panelIdRef.current);
  }, [selectedStore?.id]);

  useEffect(() => {
    trackedPromotionsRef.current = new Set();
    if (!selectedStore?.id) {
      setStorePromotions([]);
      return;
    }
    let cancelled = false;
    const loadPromotions = () => {
      fetchPublicPromotions(selectedStore.id)
        .then((items) => {
          if (cancelled) return;
          setStorePromotions(items);
          for (const item of items) {
            if (trackedPromotionsRef.current.has(item.id)) continue;
            trackedPromotionsRef.current.add(item.id);
            trackPromotionViewed(item.id, selectedStore.id, panelIdRef.current);
          }
        })
        .catch(() => {
          if (!cancelled) setStorePromotions([]);
        });
    };
    loadPromotions();
    const refreshTimer = window.setInterval(loadPromotions, MAP_REFETCH_INTERVAL);
    return () => {
      cancelled = true;
      window.clearInterval(refreshTimer);
    };
  }, [selectedStore?.id]);

  function openCategory(cat: Category) {
    trackCategorySelected(cat.id, cat.title, panelIdRef.current);
    setCurrentCategory(cat);
    setSelectedStore(null);
    setScreen("detail");
  }

  function openStore(store: ApiStore) {
    trackStoreSelected(store.id, store.name, panelIdRef.current);
    setSelectedStore(store);
    setScreen("store-detail");
  }

  function closeDetail() {
    setScreen("categories");
    setCurrentCategory(null);
    setSelectedStore(null);
  }

  function handleSelectItem(item: SubcategoryItem) {
    if (currentCategory) {
      onSelectItem?.(currentCategory, 0, item);
    }
    if (item.store) {
      openStore(item.store);
    }
  }

  function goBackToCategory() {
    setScreen(currentCategory ? "detail" : "categories");
    setSelectedStore(null);
  }

  function getIconKey(cat: Category): string {
    if (cat.iconKey) return cat.iconKey;
    if (cat.icon && ICON_MAP[cat.icon]) return cat.icon;
    return cat.id;
  }

  const items: SubcategoryItem[] = categories.find(cat => cat.id === currentCategory?.id)?.items ?? [];
  const searchResults = useMemo(() => search.trim() ? [...storesById.values()]
    .filter(store => matchesStore(store, search) || (lang === 'tt' &&
      placeName(store.name, lang).toLowerCase().includes(search.trim().toLowerCase())))
    .sort((a, b) => a.name.localeCompare(b.name, lang)) : [], [storesById, search, lang]);
  const isLoading = loading && categories.length === 0;

  function flushSearchTracking() {
    const normalized = search.trim();
    if (!normalized || lastTrackedSearchRef.current === normalized) return;
    lastTrackedSearchRef.current = normalized;
    trackSearchQuery(normalized, searchResults.length, panelIdRef.current);
  }

  function formatWorkingHours(workingHours: Record<string, unknown> | null): { days: string; time: string } {
    if (!workingHours || typeof workingHours !== 'object') return { days: '', time: '' };
    const days = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
    const dayNamesRu: Record<string, string> = lang === 'tt' ? { mon: 'Дүш', tue: 'Сиш', wed: 'Чәр', thu: 'Пән', fri: 'Җом', sat: 'Шим', sun: 'Якш' } : { mon: 'Пн', tue: 'Вт', wed: 'Ср', thu: 'Чт', fri: 'Пт', sat: 'Сб', sun: 'Вс' };

    let firstDay = '';
    let lastDay = '';
    let startTime = '';
    let endTime = '';

    for (const day of days) {
      const hours = workingHours[day];
      if (hours && typeof hours === 'object') {
        const h = hours as Record<string, unknown>;
        const start = typeof h.start === 'string' ? h.start : '';
        const end = typeof h.end === 'string' ? h.end : '';
        if (start && end) {
          if (!firstDay) {
            firstDay = dayNamesRu[day] || day;
            startTime = start;
          }
          lastDay = dayNamesRu[day] || day;
          endTime = end;
        }
      }
    }

    if (firstDay && lastDay && startTime && endTime) {
      const daysText = firstDay === lastDay ? firstDay : `${firstDay}-${lastDay}`;
      return { days: daysText, time: `${startTime}-${endTime}` };
    }
    return { days: '', time: '' };
  }

  return (
    <div className={`${styles.widget} ${screen === "store-detail" ? styles.widgetStoreDetail : ""}`}>
      <div className={styles.bgPattern} />
      <div className={styles.topbar} data-snow-cap="search">
         {screen === "categories" ? (
           <>
             <div className={`${styles.searchPill} ${styles.mainSearchPill}`}>
               <svg className={styles.searchIcon} viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                <circle cx="11" cy="11" r="7" stroke="currentColor" strokeWidth="2" />
                <path d="M21 21L16.5 16.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
              </svg>
               <input type="search" value={search} onFocus={onExpand}
                 onChange={(event) => {
                   setSearch(event.target.value);
                   lastTrackedSearchRef.current = null;
                 }}
                 onKeyDown={(event) => {
                   if (event.key === 'Enter') flushSearchTracking();
                 }}
                 onBlur={flushSearchTracking}
                 aria-label={tr(lang, 'Поиск магазина', 'Search stores', 'Кибет эзләү')}
                 placeholder={tr(lang, 'Название или синоним магазина', 'Store name or keyword', 'Исем яки синоним')}
                 style={{width:'100%',minWidth:0,border:0,background:'transparent',font:'inherit',color:'inherit'}} />
            </div>
             <button
               className={`${styles.collapseBtn} ${open ? styles.collapseBtnOpen : ""}`}
               aria-label={open ? tr(lang, 'Свернуть', 'Collapse', 'Ябу') : tr(lang, 'Открыть', 'Open', 'Ачу')}
               onClick={open ? onCollapse : onExpand}
             >
               <ChevronUpIcon />
             </button>
           </>
         ) : screen === "store-detail" && selectedStore ? (
          <>
              <div className={styles.searchPill}>
                <button className={styles.iconBtn} aria-label={tr(lang, 'Назад', 'Back', 'Артка')} onClick={goBackToCategory}>
                  <BackIcon />
                </button>
                <span className={styles.title}>{placeName(selectedStore.name, lang)}</span>
              </div>
              <button className={styles.collapseBtn} aria-label={tr(lang, 'К каталогу', 'Back to catalog', 'Каталогка')} onClick={closeDetail}>
                <ChevronUpIcon />
             </button>
          </>
          ) : (
           <>
              <div className={`${styles.searchPill} ${styles.mainSearchPill}`}>
                <button className={styles.iconBtn} aria-label={tr(lang, 'Назад', 'Back', 'Артка')} onClick={closeDetail}>
                  <BackIcon />
                </button>
                <span className={styles.searchPlaceholder}>{categories.find(cat => cat.id === currentCategory?.id)?.title ?? (tr(lang, 'Куда отправимся?', 'Where to?', 'Кая барабыз?'))}</span>
              </div>
              <button
                className={`${styles.collapseBtn} ${open ? styles.collapseBtnOpen : ""}`}
                aria-label={open ? tr(lang, 'Свернуть', 'Collapse', 'Ябу') : tr(lang, 'Открыть', 'Open', 'Ачу')}
                onClick={open ? onCollapse : onExpand}
              >
                <ChevronUpIcon />
              </button>
           </>
         )}
      </div>

      <div
        className={`${styles.slideWrapper} ${open ? styles.slideWrapperOpen : ""} ${screen === "store-detail" ? styles.storeDetailSlideWrapper : ""}`}
      >
        <div className={`${styles.slideInner} ${screen === "store-detail" ? styles.storeDetailSlideInner : ""}`}>
          {isLoading ? (
            <div className={styles.content}>
              <div className={styles.grid}>
                {Array.from({ length: 6 }).map((_, index) => (
                  <div key={index} className={styles.catCard}>
                    <div className={styles.catIcon} />
                    <span>&nbsp;</span>
                  </div>
                ))}
              </div>
            </div>
          ) : screen === "categories" && search.trim() ? (
            <div className={styles.content}>
              <div className={styles.grid}>
                {searchResults
                  .map(store => (
                    <button key={store.id} className={styles.catCard} onClick={() => openStore(store)}>
                      <span>{placeName(store.name, lang)}</span>
                      <small>
                        {store.category
                          ? `${translateCategory(store.category.slug, store.category.name, lang)} · `
                          : ''}
                        {tr(lang, 'Этаж', 'Floor', 'Кат')} {floorLabel(store.floor?.number)}
                      </small>
                    </button>
                  ))}
              </div>
              {!searchResults.length && <p role="status">{tr(lang, 'Магазины не найдены. Попробуйте другое название.', 'No stores found. Try another name.', 'Кибетләр табылмады. Башка исем кертегез.')}</p>}
            </div>
          ) : screen === "categories" ? (
            <div className={styles.content}>
                {loadError ? (
                  <div className={styles.emptyState}>
                    <p>{tr(lang, 'Не удалось загрузить категории', 'Failed to load categories', 'Бүлекләрне йөкләп булмады')}</p>
                    <button
                      type="button"
                      className={styles.retryBtn}
                      onClick={onRetry}
                    >
                      {tr(lang, 'Повторить', 'Retry', 'Кабатлау')}
                    </button>
                  </div>
                ) : null}
              <div className={styles.grid}>
                {categories.map((cat) => {
                  const iconEntry = ICON_MAP[getIconKey(cat)];
                  const uploadedIcon = normalizeIconAssetUrl(cat.icon);
                  const iconUrl = uploadedIcon && !isIconAssetFailed(uploadedIcon)
                    ? uploadedIcon
                    : iconEntry ?? null;
                  return (
                    <button
                      key={cat.id}
                      className={styles.catCard}
                      onClick={() => openCategory(cat)}
                    >
                      {iconUrl ? (
                        <img className={styles.catIcon} src={iconUrl} alt=""
                          onError={() => {
                            markIconAssetFailed(iconUrl);
                            setIconRevision((revision) => revision + 1);
                          }}
                        />
                      ) : (
                        <div className={styles.catIconFallback}>{firstLetter(cat.title)}</div>
                      )}
                      <span>{cat.title}</span>
                    </button>
                  );
                })}
              </div>
            </div>
           ) : screen === "store-detail" && selectedStore ? (
            <div className={`${styles.content} ${styles.storeDetailContent}`}>
              <div className={styles.storeCardScroll}>
              <div className={styles.storeCard}>
                {selectedStore.coverAsset ? (
                  <div className={styles.storeCover}>
                    <img src={resolveAssetUrl(selectedStore.coverAsset?.url)} alt={placeName(selectedStore.name, lang)} />
                    {selectedStore.logoAsset ? (
                      <div className={styles.storeLogo}>
                        <img src={resolveAssetUrl(selectedStore.logoAsset.url)} alt={placeName(selectedStore.name, lang)} />
                      </div>
                    ) : null}
                  </div>
                ) : null}
                <div className={styles.storeBody}>
                  <div className={styles.storeTopRow}>
                    {selectedStore.category ? (
                      <span className={styles.storeCategory}>{translateCategory(selectedStore.category.slug, selectedStore.category.name, lang)}</span>
                    ) : null}
                    {(() => {
                      const wh = formatWorkingHours(selectedStore.workingHours);
                      return wh.days || wh.time ? (
                        <span className={styles.storeHours}>
                          <span className={styles.storeHoursDays}>{wh.days}</span>
                          <span className={styles.storeHoursTime}>{wh.time}</span>
                        </span>
                      ) : null;
                    })()}
                  </div>
                  <h3 className={styles.storeName}>{placeName(selectedStore.name, lang)}</h3>
                  {selectedStore.description ? (
                    <p className={styles.storeDescription}>{selectedStore.description}</p>
                  ) : null}
                  {selectedStore.floor || selectedStore.roomNumber ? (
                    <p className={styles.storeFloor}>
                      {selectedStore.floor
                        ? `${floorLabel(selectedStore.floor.number)} ${tr(lang, 'этаж', 'floor', 'кат')}`
                        : ''}
                      {selectedStore.floor && selectedStore.roomNumber ? ' · ' : ''}
                      {selectedStore.roomNumber
                        ? `${tr(lang, 'Помещение', 'Unit', 'Бүлмә')} ${selectedStore.roomNumber}`
                        : ''}
                    </p>
                  ) : null}
                  {selectedStore.phone || selectedStore.email || selectedStore.website ? (
                    <div className={styles.storeContacts}>
                      {selectedStore.phone ? (
                        <a className={styles.storeContact} href={`tel:${selectedStore.phone}`}>
                          {selectedStore.phone}
                        </a>
                      ) : null}
                      {selectedStore.email ? (
                        <a className={styles.storeContact} href={`mailto:${selectedStore.email}`}>
                          {selectedStore.email}
                        </a>
                      ) : null}
                      {selectedStore.website ? (
                        <a
                          className={styles.storeContact}
                          href={/^https?:\/\//i.test(selectedStore.website) ? selectedStore.website : `https://${selectedStore.website}`}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          {selectedStore.website}
                        </a>
                      ) : null}
                    </div>
                  ) : null}
                  {storePromotions.length > 0 ? (
                    <div className={styles.storePromotions}>
                      {storePromotions.map((promotion) => (
                        <div key={promotion.id} className={styles.storePromotion}>
                          {promotion.imageAsset ? (
                            <img
                              src={resolveAssetUrl(promotion.imageAsset.url)}
                              alt={promotion.title}
                              className={styles.storePromotionImage}
                            />
                          ) : null}
                          <div className={styles.storePromotionBody}>
                            <div className={styles.storePromotionTitle}>{promotion.title}</div>
                            {promotion.description ? (
                              <div className={styles.storePromotionDescription}>{promotion.description}</div>
                            ) : null}
                            {promotion.buttonText ? (
                              <button
                                type="button"
                                className={styles.storePromotionButton}
                                onClick={() => {
                                  if (promotion.buttonUrl) window.open(promotion.buttonUrl, '_blank', 'noopener,noreferrer');
                                }}
                              >
                                {promotion.buttonText}
                              </button>
                            ) : null}
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : null}
                  {selectedStore.panoramaAsset?.url ? (
                    <button
                      type="button"
                      className={styles.panoramaBtn}
                      onClick={() => {
                        const floorParam = activeFloor !== undefined ? `&floor=${encodeURIComponent(String(activeFloor))}` : '';
                        const url = `/?mode=panorama=${encodeURIComponent(selectedStore.id)}${floorParam}`;
                        window.history.pushState({}, '', url);
                        window.dispatchEvent(new PopStateEvent('popstate'));
                        onPanoramaOpenChange?.(true);
                      }}
                    >
                      <span aria-hidden="true">360°</span>
                      {tr(lang, '3D-панорама', '3D panorama', '3D-панорама')}
                    </button>
                  ) : null}
                  <button
                    className={styles.routeBtn}
                    onClick={() => {
                      console.log('[MallWidget] routeBtn clicked', { selectedStore: selectedStore?.slug, hasOnPickStore: Boolean(onPickStore) });
                      if (selectedStore) onPickStore?.(selectedStore);
                    }}
                  >
                    {tr(lang, 'Построить маршрут', 'Build route', 'Маршрут төзү')}
                  </button>
                </div>
              </div>
              {selectedStore.panoramaAsset?.url ? (
                <StorePanoramaModal
                  open={panoramaOpen}
                  title={placeName(selectedStore.name, lang)}
                  imageUrl={resolveAssetUrl(selectedStore.panoramaAsset.url)}
                  onClose={() => {
                    setPanoramaOpen(false);
                    onPanoramaOpenChange?.(false);
                  }}
                />
              ) : null}
              </div>
            </div>
          ) : currentCategory ? (
            <div className={styles.content}>
              <div className={styles.subcatList}>
                {items.length === 0 ? (
                  <div className={styles.emptyState}>{tr(lang, 'В этой категории пока ничего нет', 'Nothing here yet', 'Бу бүлектә әлегә берни дә юк')}</div>
                ) : (
                  items.map((item) => (
                    <button
                      key={item.name}
                      className={styles.subcatItem}
                      onClick={() => handleSelectItem(item)}
                    >
                      <span className={styles.name}>{item.name}</span>
                      <span className={styles.count}>{item.count}</span>
                    </button>
                  ))
                )}
              </div>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
