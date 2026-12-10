import { useEffect, useMemo, useRef, useState } from "react";
import type { Category, SubcategoryItem } from "./types";
import { matchesStore } from '@utils/storeSearch';
import { SearchIcon, ChevronUpIcon, BackIcon, FloorIcon } from "./icons";

import clothingIcon from "@assets/icons/Одежда.svg";
import shoesIcon from "@assets/icons/обувь.svg";
import electronicsIcon from "@assets/icons/техника.svg";
import beautyIcon from "@assets/icons/красота и здоровье.svg";
import sportIcon from "@assets/icons/спорт.svg";
import homeGoodsIcon from "@assets/icons/товары для дома.svg";
import cafesIcon from "@assets/icons/кафе и рестораны.svg";
import groceriesIcon from "@assets/icons/продукты.svg";
import kidsIcon from "@assets/icons/детские товары.svg";
import entertainmentIcon from "@assets/icons/развлечения.svg";
import servicesIcon from "@assets/icons/услуги.svg";
import infrastructureIcon from "@assets/icons/инфраструктура.svg";
import atmsIcon from "@assets/icons/банкомат.svg";
import toiletsIcon from "@assets/icons/туалеты.svg";
import parkingIcon from "@assets/icons/парковка.svg";
import styles from "@styles/MallWidget.module.css";

import { fetchCategories, fetchStores } from "@api/categories";
import { resolveAssetUrl } from "@api/fileAssets";
import { fetchPublicPromotions, type PublicPromotion } from "@api/promotions";
import { trackStoreCardViewed, trackCategorySelected, trackStoreSelected } from "@api/tracking";
import type { ApiCategory, ApiStore, ApiFileAsset } from "@api/types";
import StorePanoramaModal from './StorePanoramaModal';

const ICON_MAP: Record<string, string | React.ComponentType<{ className?: string }>> = {
  clothing: clothingIcon,
  shoes: shoesIcon,
  electronics: electronicsIcon,
  "beauty-and-health": beautyIcon,
  sport: sportIcon,
  "home-goods": homeGoodsIcon,
  "cafes-and-restaurants": cafesIcon,
  groceries: groceriesIcon,
  "kids-goods": kidsIcon,
  entertainment: entertainmentIcon,
  services: servicesIcon,
  infrastructure: infrastructureIcon,
  atms: atmsIcon,
  toilets: toiletsIcon,
  parking: parkingIcon,
};

function firstLetter(name: string): string {
  const trimmed = (name ?? '').trim();
  return trimmed ? Array.from(trimmed)[0].toUpperCase() : '?';
}

const CATEGORY_TRANSLATIONS: Record<string, Record<'ru' | 'en', string>> = {
  clothing: { ru: 'Одежда', en: 'Clothing' },
  shoes: { ru: 'Обувь', en: 'Shoes' },
  electronics: { ru: 'Техника', en: 'Electronics' },
  'beauty-and-health': { ru: 'Красота и здоровье', en: 'Beauty & Health' },
  sport: { ru: 'Спорт', en: 'Sport' },
  'home-goods': { ru: 'Товары для дома', en: 'Home Goods' },
  'cafes-and-restaurants': { ru: 'Кафе и рестораны', en: 'Cafes & Restaurants' },
  groceries: { ru: 'Продукты', en: 'Groceries' },
  'kids-goods': { ru: 'Детские товары', en: 'Kids Goods' },
  entertainment: { ru: 'Развлечения', en: 'Entertainment' },
  services: { ru: 'Услуги', en: 'Services' },
  infrastructure: { ru: 'Инфраструктура', en: 'Infrastructure' },
  atms: { ru: 'Банкоматы', en: 'ATMs' },
  toilets: { ru: 'Туалеты', en: 'Toilets' },
  parking: { ru: 'Парковка', en: 'Parking' },
};

const STORE_TRANSLATIONS: Record<string, Record<'ru' | 'en', string>> = {
  sportmaster: { ru: 'Спортмастер', en: 'Sportmaster' },
  technopark: { ru: 'Технопарк', en: 'Technopark' },
  'green-coffee': { ru: 'Кофейня GREEN', en: 'GREEN Coffee' },
};

type Screen = "categories" | "detail" | "store-detail";

function translateCategory(slug: string, fallbackName: string, lang: 'ru' | 'en'): string {
  return CATEGORY_TRANSLATIONS[slug]?.[lang] ?? CATEGORY_TRANSLATIONS[slug]?.ru ?? fallbackName;
}

function translateStore(slug: string, fallbackName: string, lang: 'ru' | 'en'): string {
  return STORE_TRANSLATIONS[slug]?.[lang] ?? STORE_TRANSLATIONS[slug]?.ru ?? fallbackName;
}

export interface MallWidgetProps {
  open?: boolean;
  categories?: Category[];
  lang?: 'ru' | 'en';
  refreshKey?: number;
  storeCardRequest?: { store: ApiStore } | null;
  onSelectItem?: (category: Category, floor: number, item: SubcategoryItem) => void;
  onPickStore?: (store: ApiStore) => void;
  onExpand?: () => void;
  onCollapse?: () => void;
  onPanoramaOpenChange?: (open: boolean) => void;
  resetToken?: number;
  activeFloor?: number;
}

export default function MallWidget({
  open = false,
  categories: categoriesProp,
  lang = 'ru',
  refreshKey,
  storeCardRequest,
  onSelectItem,
  onPickStore,
  onExpand,
  onCollapse,
  onPanoramaOpenChange,
  resetToken,
  activeFloor,
}: MallWidgetProps) {
  const [screen, setScreen] = useState<Screen>("categories");
  const [search, setSearch] = useState('');
  // Сброс строки поиска по клику вне карты (как у иконки магазина).
  useEffect(() => {
    if (resetToken) setSearch('');
  }, [resetToken]);
  const [currentCategory, setCurrentCategory] = useState<Category | null>(null);
  const [selectedStore, setSelectedStore] = useState<ApiStore | null>(null);
  const [storePromotions, setStorePromotions] = useState<PublicPromotion[]>([]);
  const [internalCategories, setInternalCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [panoramaOpen, setPanoramaOpen] = useState(false);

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

  const categories = useMemo(
    () => categoriesProp ?? internalCategories,
    [categoriesProp, internalCategories],
  );

  const storesById = useMemo(() => {
    const map = new Map<string, ApiStore>();
    const source = categoriesProp ?? internalCategories;
    for (const cat of source) {
      for (const item of cat.items) {
        if (item.storeId && item.store) {
          map.set(item.storeId, item.store);
        }
      }
    }
    return map;
  }, [categoriesProp, internalCategories]);

  const loadDataRef = useRef<() => void>(() => {});

  useEffect(() => {
    if (!storeCardRequest) return;
    const { store } = storeCardRequest;
    trackStoreSelected(store.id, store.name);
    setCurrentCategory(null);
    setSelectedStore(store);
    setScreen('store-detail');
  }, [storeCardRequest]);

  useEffect(() => {
    if (categoriesProp) return;

    let cancelled = false;

    async function loadData() {
      setLoading(true);
      setLoadError(false);
      try {
        const [apiCategories, apiStores] = await Promise.all([
          fetchCategories(),
          fetchStores(),
        ]);
        if (cancelled) return;

        const storesByCategory = new Map<string, ApiStore[]>();
        const storesByIdMap = new Map<string, ApiStore>();
        const storesWithoutCategory: ApiStore[] = [];
        for (const store of apiStores) {
          if (store.category?.id) {
            const list = storesByCategory.get(store.category.id) ?? [];
            list.push(store);
            storesByCategory.set(store.category.id, list);
          } else {
            storesWithoutCategory.push(store);
          }
          storesByIdMap.set(store.id, store);
        }

        const mapped = apiCategories.map((category) => {
          const categoryStores = storesByCategory.get(category.id) ?? [];
          return {
            id: category.id,
            title: translateCategory(category.slug, category.name, lang),
            icon: category.icon ?? category.slug,
            items: [...categoryStores]
              .sort((a, b) => a.name.localeCompare(b.name, 'ru'))
              .map((store) => ({
                name: category.slug === 'infrastructure' || category.slug === 'toilets'
                  ? `${translateStore(store.slug, store.name, lang)} · ${store.floor?.number ?? '—'} ${lang === 'ru' ? 'этаж' : 'floor'}`
                  : translateStore(store.slug, store.name, lang),
                count: 1,
                storeId: store.id,
                store,
              })),
          };
        });

        if (storesWithoutCategory.length > 0) {
          const uncategorized: Category = {
            id: '__uncategorized',
            title: lang === 'ru' ? 'Другое' : 'Other',
            icon: 'infrastructure',
            items: [...storesWithoutCategory]
              .sort((a, b) => a.name.localeCompare(b.name, 'ru'))
              .map((store) => ({
                name: translateStore(store.slug, store.name, lang),
                count: 1,
                storeId: store.id,
                store,
              })),
          };
          mapped.push(uncategorized);
        }

        setInternalCategories(mapped);
      } catch (error) {
        if (!cancelled) {
          console.error('MallWidget: failed to load categories', error);
          setLoadError(true);
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    loadDataRef.current = loadData;
    void loadData();

    return () => {
      cancelled = true;
    };
  }, [categoriesProp, lang]);

  useEffect(() => {
    if (categoriesProp || refreshKey == null) return;
    void loadDataRef.current();
  }, [categoriesProp, refreshKey]);

  useEffect(() => {
    if (selectedStore?.id) trackStoreCardViewed(selectedStore.id);
  }, [selectedStore?.id]);

  useEffect(() => {
    if (!selectedStore?.id) {
      setStorePromotions([]);
      return;
    }
    let cancelled = false;
    fetchPublicPromotions(selectedStore.id)
      .then((items) => {
        if (!cancelled) setStorePromotions(items);
      })
      .catch(() => {
        if (!cancelled) setStorePromotions([]);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedStore?.id]);

  function openCategory(cat: Category) {
    trackCategorySelected(cat.id, cat.title);
    setCurrentCategory(cat);
    setSelectedStore(null);
    setScreen("detail");
  }

  function openStore(store: ApiStore) {
    trackStoreSelected(store.id, store.name);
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

  const items: SubcategoryItem[] = currentCategory?.items ?? [];
  const isLoading = loading && categories.length === 0;

  function formatWorkingHours(workingHours: Record<string, unknown> | null): { days: string; time: string } {
    if (!workingHours || typeof workingHours !== 'object') return { days: '', time: '' };
    const days = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
    const dayNamesRu: Record<string, string> = { mon: 'Пн', tue: 'Вт', wed: 'Ср', thu: 'Чт', fri: 'Пт', sat: 'Сб', sun: 'Вс' };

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
                 onChange={(event) => setSearch(event.target.value)}
                 aria-label={lang === 'ru' ? 'Поиск магазина' : 'Search stores'}
                 placeholder={lang === 'ru' ? 'Название или синоним магазина' : 'Store name or keyword'}
                 style={{width:'100%',minWidth:0,border:0,background:'transparent',font:'inherit',color:'inherit'}} />
            </div>
             <button
               className={`${styles.collapseBtn} ${open ? styles.collapseBtnOpen : ""}`}
               aria-label={lang === 'ru' ? (open ? 'Свернуть' : 'Открыть') : (open ? 'Collapse' : 'Open')}
               onClick={open ? onCollapse : onExpand}
             >
               <ChevronUpIcon />
             </button>
           </>
         ) : screen === "store-detail" && selectedStore ? (
          <>
              <div className={styles.searchPill}>
                <button className={styles.iconBtn} aria-label={lang === 'ru' ? 'Назад' : 'Back'} onClick={goBackToCategory}>
                  <BackIcon />
                </button>
                <span className={styles.title}>{selectedStore.name}</span>
              </div>
              <button className={styles.collapseBtn} aria-label={lang === 'ru' ? 'К каталогу' : 'Back to catalog'} onClick={closeDetail}>
                <ChevronUpIcon />
             </button>
          </>
          ) : (
           <>
              <div className={`${styles.searchPill} ${styles.mainSearchPill}`}>
                <button className={styles.iconBtn} aria-label={lang === 'ru' ? 'Назад' : 'Back'} onClick={closeDetail}>
                  <BackIcon />
                </button>
                <span className={styles.searchPlaceholder}>{currentCategory?.title ?? (lang === 'ru' ? 'Куда отправимся?' : 'Where to?')}</span>
              </div>
              <button
                className={`${styles.collapseBtn} ${open ? styles.collapseBtnOpen : ""}`}
                aria-label={lang === 'ru' ? (open ? 'Свернуть' : 'Открыть') : (open ? 'Collapse' : 'Open')}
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
                {[...storesById.values()]
                  .filter(store => matchesStore(store, search))
                  .sort((a, b) => a.name.localeCompare(b.name, 'ru'))
                  .map(store => (
                    <button key={store.id} className={styles.catCard} onClick={() => openStore(store)}>
                      <span>{store.name}</span><small>{lang === 'ru' ? 'Этаж' : 'Floor'} {store.floor?.number}</small>
                    </button>
                  ))}
              </div>
              {![...storesById.values()].some(store => matchesStore(store, search)) && <p role="status">{lang === 'ru' ? 'Магазины не найдены. Попробуйте другое название.' : 'No stores found. Try another name.'}</p>}
            </div>
          ) : screen === "categories" ? (
            <div className={styles.content}>
                {loadError ? (
                  <div className={styles.emptyState}>
                    <p>{lang === 'ru' ? 'Не удалось загрузить категории' : 'Failed to load categories'}</p>
                    <button
                      type="button"
                      className={styles.retryBtn}
                      onClick={() => loadDataRef.current()}
                    >
                      {lang === 'ru' ? 'Повторить' : 'Retry'}
                    </button>
                  </div>
                ) : null}
              <div className={styles.grid}>
                {categories.map((cat) => {
                  const iconEntry = ICON_MAP[getIconKey(cat)];
                  const IconComp = (
                    typeof iconEntry === "function"
                      ? iconEntry
                      : null
                  ) as React.ComponentType<{ className?: string }> | null;
                  const isUrl = (v: string | null | undefined): v is string =>
                    Boolean(v) && /^(https?:|data:|\/)/.test(v as string);
                  const iconUrl = isUrl(cat.icon)
                    ? cat.icon
                    : typeof iconEntry === "string"
                      ? iconEntry
                      : null;
                  return (
                    <button
                      key={cat.id}
                      className={styles.catCard}
                      onClick={() => openCategory(cat)}
                    >
                      {iconUrl ? (
                        <img className={styles.catIcon} src={iconUrl} alt="" />
                      ) : IconComp ? (
                        <IconComp className={styles.catIcon} />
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
                    <img src={resolveAssetUrl(selectedStore.coverAsset?.url)} alt={selectedStore.name} />
                    {selectedStore.logoAsset ? (
                      <div className={styles.storeLogo}>
                        <img src={resolveAssetUrl(selectedStore.logoAsset.url)} alt={selectedStore.name} />
                      </div>
                    ) : null}
                  </div>
                ) : null}
                <div className={styles.storeBody}>
                  <div className={styles.storeTopRow}>
                    {selectedStore.category ? (
                      <span className={styles.storeCategory}>{selectedStore.category.name}</span>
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
                  <h3 className={styles.storeName}>{selectedStore.name}</h3>
                  {selectedStore.description ? (
                    <p className={styles.storeDescription}>{selectedStore.description}</p>
                  ) : null}
                  {selectedStore.floor ? (
                    <p className={styles.storeFloor}>{selectedStore.floor.number} {lang === 'ru' ? 'этаж' : 'floor'}</p>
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
                      {lang === 'ru' ? '3D-панорама' : '3D panorama'}
                    </button>
                  ) : null}
                  <button
                    className={styles.routeBtn}
                    onClick={() => {
                      console.log('[MallWidget] routeBtn clicked', { selectedStore: selectedStore?.slug, hasOnPickStore: Boolean(onPickStore) });
                      if (selectedStore) onPickStore?.(selectedStore);
                    }}
                  >
                    {lang === 'ru' ? 'Построить маршрут' : 'Build route'}
                  </button>
                </div>
              </div>
              {selectedStore.panoramaAsset?.url ? (
                <StorePanoramaModal
                  open={panoramaOpen}
                  title={selectedStore.name}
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
                  <div className={styles.emptyState}>{lang === 'ru' ? 'В этой категории пока ничего нет' : 'Nothing here yet'}</div>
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
