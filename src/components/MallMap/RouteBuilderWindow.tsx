import { type Lang, tr } from '@utils/lang';
import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { X } from 'lucide-react';
import type { ApiStore } from '@api/types';
import styles from '@styles/MallMap.module.css';
import { useFocusTrap } from '@hooks/useFocusTrap';

const TITLE_ID = 'route-builder-title';

export interface RouteBuilderWindowProps {
  stores: ApiStore[];
  fromStoreId: string | null;
  toStoreId: string | null;
  error: string | null;
  loading: boolean;
  onFromChange: (id: string | null) => void;
  onToChange: (id: string | null) => void;
  onBuild: () => void;
  mobileOpen?: boolean;
  onMobileClose?: () => void;
  lang?: Lang;
}

export function RouteBuilderWindow({
  stores,
  fromStoreId,
  toStoreId,
  error,
  loading,
  onFromChange,
  onToChange,
  onBuild,
  mobileOpen = false,
  onMobileClose,
  lang = 'ru',
}: RouteBuilderWindowProps) {
  const [fromOpen, setFromOpen] = useState(false);
  const [toOpen, setToOpen] = useState(false);

  const fromName = stores.find((store) => store.id === fromStoreId)?.name ?? (tr(lang, 'Откуда', 'From', 'Кайдан'));
  const toName = stores.find((store) => store.id === toStoreId)?.name ?? (tr(lang, 'Куда', 'To', 'Кая'));
  const buildDisabled = !fromStoreId || !toStoreId || fromStoreId === toStoreId || loading;

  const sheetRef = useRef<HTMLDivElement | null>(null);
  const dragStartY = useRef<number | null>(null);
  const dragOffset = useRef(0);
  const resetTimer = useRef<number | null>(null);

  useFocusTrap(mobileOpen, sheetRef, onMobileClose);

  // При закрытии мобильной шторки сбрасываем открытые списки, чтобы в
  // следующий раз она открывалась в спокойном состоянии.
  useEffect(() => {
    if (!mobileOpen) {
      setFromOpen(false);
      setToOpen(false);
    }
  }, [mobileOpen]);

  const closeDropdowns = () => {
    setFromOpen(false);
    setToOpen(false);
  };

  const handleDragStart = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    if (resetTimer.current != null) {
      window.clearTimeout(resetTimer.current);
      resetTimer.current = null;
    }
    dragStartY.current = event.clientY;
    dragOffset.current = 0;
    if (sheetRef.current) {
      sheetRef.current.style.transition = 'none';
      sheetRef.current.style.animation = 'none';
    }
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const handleDragMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (dragStartY.current == null) return;
    dragOffset.current = Math.max(0, event.clientY - dragStartY.current);
    if (!sheetRef.current) return;
    sheetRef.current.style.transform = `translateY(${dragOffset.current}px)`;
    sheetRef.current.style.opacity = String(Math.max(0.45, 1 - dragOffset.current / 320));
  };

  const finishDrag = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (dragStartY.current == null) return;
    const shouldClose = dragOffset.current > 72;
    dragStartY.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    if (shouldClose) {
      onMobileClose?.();
      return;
    }
    const sheet = sheetRef.current;
    if (!sheet) return;
    sheet.style.transition = 'transform 0.18s ease, opacity 0.18s ease';
    sheet.style.transform = '';
    sheet.style.opacity = '';
    resetTimer.current = window.setTimeout(() => {
      if (sheetRef.current === sheet) sheet.style.transition = '';
      resetTimer.current = null;
    }, 200);
  };

  function renderStoreOptions(
    selectedId: string | null,
    onSelect: (id: string | null) => void,
  ) {
    if (!stores.length) {
      return <div className={styles.routeBuilderDropdownItem}>{tr(lang, 'Нет магазинов', 'No stores', 'Кибетләр юк')}</div>;
    }
    return stores.map((store) => (
      <button
        key={store.id}
        type="button"
        className={`${styles.routeBuilderDropdownItem} ${
          store.id === selectedId ? styles.routeBuilderDropdownItemSelected : ''
        }`}
        onClick={() => {
          onSelect(store.id);
          closeDropdowns();
        }}
      >
        {store.name}
      </button>
    ));
  }

  return (
    <>
      {mobileOpen ? (
        <div className={styles.routeBuilderScrim} onClick={onMobileClose} aria-hidden="true" />
      ) : null}
      <div
        ref={sheetRef}
        className={`${styles.routeBuilderWindow} ${
          mobileOpen ? styles.routeBuilderWindowMobileOpen : ''
        }`}
        role={mobileOpen ? 'dialog' : undefined}
        aria-modal={mobileOpen ? true : undefined}
        aria-labelledby={mobileOpen ? TITLE_ID : undefined}
      >
        <div
          className={styles.routeBuilderGrabber}
          onPointerDown={handleDragStart}
          onPointerMove={handleDragMove}
          onPointerUp={finishDrag}
          onPointerCancel={finishDrag}
          aria-hidden="true"
        >
          <span className={styles.routeBuilderHandle} />
        </div>

        <div className={styles.routeBuilderHeader}>
          <span id={TITLE_ID} className={styles.routeBuilderTitle}>
            {tr(lang, 'Маршрут между магазинами', 'Route between stores', 'Кибетләр арасында маршрут')}
          </span>
          {onMobileClose ? (
            <button
              type="button"
              className={styles.routeBuilderMobileClose}
              onClick={onMobileClose}
              aria-label={tr(lang, 'Закрыть маршрут между магазинами', 'Close route between stores', 'Кибетләр арасындагы маршрутны ябу')}
            >
              <X size={18} strokeWidth={2.4} aria-hidden="true" />
            </button>
          ) : null}
        </div>

        <div className={styles.routeBuilderBody}>
          <div className={styles.routeBuilderSelects}>
            <div className={styles.routeBuilderDropdown}>
              <button
                type="button"
                className={styles.routeBuilderSelect}
                onClick={() => {
                  setFromOpen((open) => !open);
                  setToOpen(false);
                }}
                aria-expanded={fromOpen}
                aria-controls="route-from-options"
                aria-haspopup="listbox"
              >
                {fromName}
              </button>
              {fromOpen ? (
                <div id="route-from-options" className={styles.routeBuilderDropdownList} role="listbox">
                  {renderStoreOptions(fromStoreId, onFromChange)}
                </div>
              ) : null}
            </div>
            <div className={styles.routeBuilderDropdown}>
              <button
                type="button"
                className={styles.routeBuilderSelect}
                onClick={() => {
                  setToOpen((open) => !open);
                  setFromOpen(false);
                }}
                aria-expanded={toOpen}
                aria-controls="route-to-options"
                aria-haspopup="listbox"
              >
                {toName}
              </button>
              {toOpen ? (
                <div id="route-to-options" className={styles.routeBuilderDropdownList} role="listbox">
                  {renderStoreOptions(toStoreId, onToChange)}
                </div>
              ) : null}
            </div>
          </div>
          {error ? <div className={styles.routeBuilderError} role="alert">{error}</div> : null}
          <button
            type="button"
            className={styles.routeBuilderBuild}
            onClick={onBuild}
            disabled={buildDisabled}
          >
            {loading ? (tr(lang, 'Построение…', 'Building…', 'Төзелә…')) : (tr(lang, 'Построить маршрут', 'Build route', 'Маршрут төзү'))}
          </button>
        </div>
      </div>
    </>
  );
}
