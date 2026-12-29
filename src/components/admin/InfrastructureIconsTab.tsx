import { useEffect, useState, type FormEvent, useRef } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Search } from 'lucide-react';
import {
  deleteInfrastructureIcon,
  INFRASTRUCTURE_ICON_LABELS,
  infrastructureIconsKey,
  saveInfrastructureIcon,
  useInfrastructureIcons,
  type InfrastructureIcon,
  type InfrastructureIconType,
} from '@api/infrastructureIcons';
import type { ApiFloor, ApiStore } from '@api/types';
import InfrastructureGlyph from '@components/MallMap/InfrastructureGlyph';
import type { ApiRouteDirection } from '@api/types';
import { PlanIconMarker, PlanStoreMarker } from './PlanMarkers';
import {
  isDirectionalNodeType,
  normalizeDirection,
  ROUTE_DIRECTION_LABELS,
} from '@utils/direction';
import StorePositionPicker from './StorePositionPicker';
import DeleteConfirmModal from './DeleteConfirmModal';
import Modal from './Modal';
import UnsavedChangesModal from './UnsavedChangesModal';
import styles from '@styles/AdminPage.module.css';
import iconStyles from '@styles/InfrastructureIconsTab.module.css';

const PLAN_MAX_X = 900;
const PLAN_MAX_Y = 600;

function parseCoordinate(raw: string | undefined, max: number): number | null {
  const trimmed = raw?.trim() ?? '';
  if (!trimmed) return null;
  const value = Number(trimmed);
  if (!Number.isFinite(value) || value < 0 || value > max) return null;
  return value;
}

type Draft = Omit<InfrastructureIcon, 'x' | 'y'> & {
  x: string;
  y: string;
};

function IconForm({
  open,
  floor,
  editing,
  referenceIcons,
  stores,
  onClose,
  onSave,
  error,
  onClearError,
}: {
  open: boolean;
  floor: ApiFloor;
  editing: InfrastructureIcon | null;
  referenceIcons: InfrastructureIcon[];
  stores: ApiStore[];
  onClose: () => void;
  onSave: (values: { name: string; type: InfrastructureIconType; direction: ApiRouteDirection; storeId: string | null; x: number; y: number }) => void;
  error?: string;
  onClearError?: () => void;
}) {
  const [draft, setDraft] = useState<Draft | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [confirmCloseOpen, setConfirmCloseOpen] = useState(false);

  const [initialName, setInitialName] = useState('');
  const [initialType, setInitialType] = useState<InfrastructureIconType>('ELEVATOR');

  const prevEditing = useRef(editing);
  const prevOpen = useRef(open);
  if (open && !prevOpen.current && editing) {
    setDraft({
      id: editing.id,
      type: editing.type,
      name: editing.name,
      direction: normalizeDirection(editing.direction),
      storeId: null,
      x: String(editing.x),
      y: String(editing.y),
    });
    setInitialName(editing.name);
    setInitialType(editing.type);
  } else if (open && !prevOpen.current && !editing) {
    setDraft(null);
    setInitialName('');
    setInitialType('ELEVATOR');
  }
  prevEditing.current = editing;
  prevOpen.current = open;

  const parsedX = draft ? parseCoordinate(draft.x, PLAN_MAX_X) : null;
  const parsedY = draft ? parseCoordinate(draft.y, PLAN_MAX_Y) : null;
  const hasPosition = parsedX != null && parsedY != null;
  const hasAnyCoordinate = Boolean(draft?.x.trim() || draft?.y.trim());

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy || pickerOpen || !draft || !hasPosition || !draft.name.trim()) return;
    setBusy(true);
    try {
      await onSave({
        name: draft.name.trim(),
        type: draft.type,
        direction: normalizeDirection(draft.direction),
        storeId: null,
        x: parsedX,
        y: parsedY,
      });
    } finally {
      setBusy(false);
    }
  };

  const saveDisabled = busy || pickerOpen || !hasPosition || !draft?.name.trim();
  const isDirty = editing
    ? !draft ||
      draft.name !== editing.name ||
      draft.type !== editing.type ||
      normalizeDirection(draft.direction) !== normalizeDirection(editing.direction) ||
      parsedX !== editing.x ||
      parsedY !== editing.y
    : draft !== null && (draft.name.trim() !== '' || hasAnyCoordinate);

  function requestClose() {
    if (isDirty) {
      setConfirmCloseOpen(true);
      return;
    }
    onClose();
  }

  function discardAndClose() {
    setConfirmCloseOpen(false);
    onClose();
  }

  if (!open) return null;

  return (
    <>
    <Modal
      open={open && !confirmCloseOpen}
      title={editing ? 'Редактирование иконки' : 'Добавление иконки'}
      subtitle="Задайте тип, подпись и укажите позицию на плане этажа."
      onClose={requestClose}
      labelledBy="admin-icons-modal-title"
      error={error}
    >
      <form onSubmit={submit} className={iconStyles.iconform}>
        {busy && <p className={styles.muted}>Сохранение…</p>}
        <label className={styles.field}>
          <span className={styles.label}>Тип иконки</span>
          <div className={iconStyles.typeRow}>
            <select
              className={`${styles.input} ${iconStyles.typeInput}`}
              value={draft?.type ?? initialType}
              disabled={busy}
              onChange={(event) => {
                onClearError?.();
                const type = event.target.value as InfrastructureIconType;
                setDraft((prev) => {
                  const previousDefaultName = prev ? INFRASTRUCTURE_ICON_LABELS[prev.type] : '';
                  const base =
                    prev ?? { id: '', type, name: '', direction: 'BOTH', storeId: null, x: '', y: '' };
                  const shouldUpdateName =
                    base.name.trim() === '' || base.name === previousDefaultName;
                  return {
                    ...base,
                    type,
                    name: shouldUpdateName
                      ? INFRASTRUCTURE_ICON_LABELS[type]
                      : base.name,
                  };
                });
              }}
            >
              {Object.entries(INFRASTRUCTURE_ICON_LABELS).map(([type, label]) => (
                <option key={type} value={type}>{label}</option>
              ))}
            </select>
            <span className={iconStyles.preview}>
              <InfrastructureGlyph type={draft?.type ?? initialType} direction={draft ? normalizeDirection(draft.direction) : undefined} />
            </span>
          </div>
        </label>
        {isDirectionalNodeType((draft?.type ?? initialType) as Parameters<typeof isDirectionalNodeType>[0]) ? (
          <label className={styles.field}>
            <span className={styles.label}>Направление</span>
            <select
              className={styles.input}
              disabled={busy}
              value={normalizeDirection(draft?.direction)}
              onChange={(event) => {
                onClearError?.();
                const direction = event.target.value as ApiRouteDirection;
                setDraft((prev) => ({
                  ...(prev ?? { id: '', type: initialType, name: initialName, direction: 'BOTH' as const, storeId: null, x: '', y: '' }),
                  direction,
                }));
              }}
            >
              {Object.entries(ROUTE_DIRECTION_LABELS).map(([value, label]) => (
                <option key={value} value={value}>{label}</option>
              ))}
            </select>
            <span className={styles.hint}>
              В какую сторону работает лестница или эскалатор.
            </span>
          </label>
        ) : null}
        <label className={`${styles.field} ${iconStyles.spanFull}`}>
          <span className={styles.label}>Подпись на карте</span>
          <input
            className={styles.input}
            required
            maxLength={100}
            disabled={busy}
            value={draft?.name ?? initialName}
            onChange={(event) => {
              onClearError?.();
              setDraft((prev) => ({
                ...(prev ?? { id: '', type: draft?.type ?? initialType, name: '', direction: 'BOTH' as const, storeId: null, x: '', y: '' }),
                name: event.target.value,
              }));
            }}
          />
        </label>
        <div className={`${styles.field} ${iconStyles.spanFull}`}>
          <span className={styles.label}>Позиция на карте (план 900×600)</span>
          <div className={styles.coordRow}>
            <input
              className={styles.input}
              name="x"
              type="number"
              min={0}
              max={PLAN_MAX_X}
              step="any"
              placeholder="X"
              aria-label="Координата X"
              disabled={busy}
              value={draft?.x ?? ''}
              onChange={(event) => {
                onClearError?.();
                const x = event.target.value;
                setDraft((prev) => ({
                  ...(prev ?? { id: '', type: initialType, name: initialName, direction: 'BOTH' as const, storeId: null, x: '', y: '' }),
                  x,
                }));
              }}
            />
            <input
              className={styles.input}
              name="y"
              type="number"
              min={0}
              max={PLAN_MAX_Y}
              step="any"
              placeholder="Y"
              aria-label="Координата Y"
              disabled={busy}
              value={draft?.y ?? ''}
              onChange={(event) => {
                onClearError?.();
                const y = event.target.value;
                setDraft((prev) => ({
                  ...(prev ?? { id: '', type: initialType, name: initialName, direction: 'BOTH' as const, storeId: null, x: '', y: '' }),
                  y,
                }));
              }}
            />
            <button
              type="button"
              className={styles.smallBtn}
              disabled={busy}
              onClick={() => {
                onClearError?.();
                setPickerOpen(true);
              }}
            >
              {hasPosition ? 'Переместить на плане' : 'Поставить на плане'}
            </button>
          </div>
          <span className={styles.hint}>
            Координаты можно указать вручную или отметить позицию на плане этажа.
          </span>
        </div>
        <div className={iconStyles.actions}>
          <button type="submit" className={styles.primaryBtn} disabled={saveDisabled}>
            Сохранить
          </button>
          <button type="button" className={styles.smallBtn} disabled={busy} onClick={requestClose}>
            Отмена
          </button>
        </div>
        {!hasPosition ? (
          <p className={`${styles.hint} ${iconStyles.spanFull}`}>
            {hasAnyCoordinate
              ? 'Укажите координаты в пределах плана: X от 0 до 900, Y от 0 до 600.'
              : 'Укажите координаты X и Y или отметьте позицию иконки на плане этажа, чтобы сохранить.'}
          </p>
        ) : !draft?.name.trim() ? (
          <p className={`${styles.hint} ${iconStyles.spanFull}`}>Укажите подпись на карте, чтобы сохранить.</p>
        ) : null}
        {pickerOpen && (
          <StorePositionPicker
            open
            floorId={floor.id}
            floorNumber={floor.number}
            initialX={draft?.x ?? ''}
            initialY={draft?.y ?? ''}
            title="Позиция иконки на карте"
            marker={<span className={`${iconStyles.glyph} ${iconStyles.picked}`}><InfrastructureGlyph type={draft?.type ?? initialType} direction={draft ? normalizeDirection(draft.direction) : undefined} /></span>}
            referenceMarkers={[
              ...referenceIcons
                .filter((icon) => icon.id !== editing?.id)
                .map((icon) => ({
                  id: `icon-${icon.id}`,
                  x: icon.x,
                  y: icon.y,
                  content: <PlanIconMarker type={icon.type} direction={icon.direction} name={icon.name} />,
                })),
              ...stores
                .filter((store) => {
                  const floorId = store.floorId ?? store.floor?.id ?? null;
                  return floorId === floor.id && store.mapX != null && store.mapY != null;
                })
                .map((store) => ({
                  id: `store-${store.id}`,
                  x: store.mapX as number,
                  y: store.mapY as number,
                  content: <PlanStoreMarker name={store.name} />,
                })),
            ]}
            onClose={() => setPickerOpen(false)}
            onPick={(x, y) => {
              onClearError?.();
              setDraft((prev) => ({ ...(prev ?? { id: '', type: initialType, name: initialName, direction: 'BOTH' as const, storeId: null, x: '', y: '' }), x: String(x), y: String(y) }));
              setPickerOpen(false);
            }}
          />
        )}
      </form>
    </Modal>
    <UnsavedChangesModal
      open={open && confirmCloseOpen}
      onStay={() => setConfirmCloseOpen(false)}
      onDiscard={discardAndClose}
    />
    </>
  );
}

export default function InfrastructureIconsTab({
  floors,
  stores = [],
}: {
  floors: ApiFloor[];
  stores?: ApiStore[];
}) {
  const [floorId, setFloorId] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<InfrastructureIcon | null>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteIcon, setDeleteIcon] = useState<InfrastructureIcon | null>(null);
  const activeFloors = floors.filter((floor) => floor.isActive);
  const floor = activeFloors.find((item) => item.id === floorId) ?? activeFloors[0];

  const icons = useInfrastructureIcons(floor?.number ?? 0, { enabled: Boolean(floor) });
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string>('');
  const [error, setError] = useState('');
  const [highlightId, setHighlightId] = useState<string | null>(null);

  useEffect(() => {
    if (!highlightId) return;
    const timer = window.setTimeout(() => setHighlightId(null), 4000);
    return () => window.clearTimeout(timer);
  }, [highlightId]);

  if (!floor) return <p className={styles.muted}>Нет доступных этажей.</p>;

  function openAdd() {
    setError('');
    setNotice('');
    setEditing(null);
    setModalOpen(true);
  }

  function openEdit(icon: InfrastructureIcon) {
    setError('');
    setNotice('');
    setEditing(icon);
    setModalOpen(true);
  }

  async function save(values: { name: string; type: InfrastructureIconType; direction: ApiRouteDirection; storeId: string | null; x: number; y: number }) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const saved = await saveInfrastructureIcon(floor.id, values, editing?.id || undefined);
      await queryClient.invalidateQueries({ queryKey: infrastructureIconsKey(floor.number) });
      setNotice(editing ? 'Иконка сохранена.' : 'Иконка добавлена.');
      setHighlightId(saved?.id ?? editing?.id ?? null);
      setModalOpen(false);
      setEditing(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось сохранить иконку.');
    } finally {
      setBusy(false);
    }
  }

  function openDelete(icon: InfrastructureIcon) {
    setError('');
    setNotice('');
    setDeleteIcon(icon);
    setDeleteOpen(true);
  }

  function cancelDelete() {
    setDeleteOpen(false);
    setDeleteIcon(null);
  }

  async function remove() {
    if (!deleteIcon || busy) return;
    setBusy(true);
    setError('');
    setNotice('');
    setDeleteOpen(false);
    const icon = deleteIcon;
    setDeleteIcon(null);
    try {
      await deleteInfrastructureIcon(floor.id, icon.id);
      await queryClient.invalidateQueries({ queryKey: infrastructureIconsKey(floor.number) });
      setNotice(`Иконка «${icon.name}» удалена.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось удалить иконку.');
      setDeleteOpen(true);
      setDeleteIcon(icon);
    } finally {
      setBusy(false);
    }
  }

  const allIcons = icons.data ?? [];
  const query = search.trim().toLowerCase();
  const filtered = allIcons.filter((icon) => {
    if (!query) return true;
    const name = icon.name.toLowerCase();
    const label = INFRASTRUCTURE_ICON_LABELS[icon.type].toLowerCase();
    return name.includes(query) || label.includes(query);
  });

  return (
    <div className={iconStyles.editor}>
      {error && !modalOpen && <p className={styles.error} role="alert">{error}</p>}
      {notice && <p className={styles.notice} role="status">{notice}</p>}
      <div className={iconStyles.toolbar}>
        <label className={iconStyles.floorField}>
          <span className={iconStyles.floorLabel}>Этаж</span>
          <select
            className={`${styles.input} ${iconStyles.floorSelect}`}
            value={floor.id}
            onChange={(event) => setFloorId(event.target.value)}
          >
            {activeFloors.map((item) => (
              <option key={item.id} value={item.id}>{item.name}</option>
            ))}
          </select>
        </label>
        <div className={iconStyles.search}>
          <div className={iconStyles.searchWrap}>
            <Search className={iconStyles.searchIcon} size={14} strokeWidth="1.6" />
            <input
              className={`${styles.input} ${iconStyles.searchInput}`}
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Поиск иконок по названию или типу…"
            />
          </div>
          {search && (
            <button type="button" className={iconStyles.clearBtn} onClick={() => setSearch('')}>×</button>
          )}
        </div>
        <button type="button" className={styles.primaryBtn} disabled={busy || modalOpen || deleteOpen} onClick={openAdd}>
          Добавить иконку
        </button>
        <span className={iconStyles.count}>{filtered.length} из {allIcons.length} иконок</span>
      </div>

      <IconForm
        open={modalOpen}
        floor={floor}
        editing={editing}
        referenceIcons={allIcons}
        stores={stores}
        onClose={() => {
          setModalOpen(false);
          setEditing(null);
          setError('');
          setNotice('');
        }}
        onSave={save}
        error={error}
        onClearError={() => setError('')}
      />

      <DeleteConfirmModal
        open={deleteOpen}
        title="Удалить иконку"
        message={`Иконка «${deleteIcon?.name ?? ''}» будет удалена с плана этажа. Магазины и их карточки останутся без изменений.`}
        confirmLabel="Удалить"
        cancelLabel="Отмена"
        busy={busy}
        onConfirm={remove}
        onCancel={cancelDelete}
      />

      {icons.isPending && <p className={styles.muted}>Загрузка иконок…</p>}
      {icons.isError && <p className={styles.error} role="alert">
        Не удалось загрузить иконки.{' '}
        <button type="button" className={styles.smallBtn} onClick={() => void icons.refetch()}>Повторить</button>
      </p>}
      {filtered.length === 0 && !icons.isPending && (
        <div className={iconStyles.empty}>
          <span className={iconStyles.emptyGlyph}>…</span>
          <p>На этом этаже пока нет иконок.</p>
          {search && <p>Попробуйте изменить поисковый запрос.</p>}
          {!search && <button type="button" className={styles.primaryBtn} onClick={openAdd}>Добавить первую иконку</button>}
        </div>
      )}
      {filtered.length > 0 && (
        <ul className={iconStyles.list}>
          {filtered.map((icon) => {
            return (
              <li
                className={`${iconStyles.row}${highlightId === icon.id ? ` ${iconStyles.rowHighlight}` : ''}`}
                key={icon.id}
                aria-current={highlightId === icon.id ? 'true' : undefined}
              >
                <span className={iconStyles.glyph}>
                  <InfrastructureGlyph type={icon.type} direction={normalizeDirection(icon.direction)} />
                </span>
                <span className={iconStyles.name}>
                  <strong>{icon.name}</strong>
                  <div className={iconStyles.meta}>
                    <span>{INFRASTRUCTURE_ICON_LABELS[icon.type]}</span>
                    {icon.type === 'STAIRS' || icon.type === 'ESCALATOR' ? (
                      <span>{ROUTE_DIRECTION_LABELS[normalizeDirection(icon.direction)]}</span>
                    ) : null}
                    <span className={iconStyles.coords}>X {icon.x} · Y {icon.y}</span>
                  </div>
                </span>
                <div className={iconStyles.rowActions}>
                  <button type="button" className={styles.smallBtn} disabled={busy || modalOpen || deleteOpen} onClick={() => openEdit(icon)}>
                    Изменить
                  </button>
                  <button type="button" className={iconStyles.deleteBtn} disabled={busy || modalOpen || deleteOpen} onClick={() => openDelete(icon)}>
                    Удалить
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
