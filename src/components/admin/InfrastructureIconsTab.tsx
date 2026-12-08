import { useState, type FormEvent, useRef } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Search } from 'lucide-react';
import {
  deleteInfrastructureIcon,
  INFRASTRUCTURE_ICON_COLORS,
  INFRASTRUCTURE_ICON_LABELS,
  infrastructureIconsKey,
  saveInfrastructureIcon,
  useInfrastructureIcons,
  type InfrastructureIcon,
  type InfrastructureIconType,
} from '@api/infrastructureIcons';
import type { ApiFloor, ApiStore } from '@api/types';
import InfrastructureGlyph from '@components/MallMap/InfrastructureGlyph';
import StorePositionPicker from './StorePositionPicker';
import DeleteConfirmModal from './DeleteConfirmModal';
import Modal from './Modal';
import styles from '@styles/AdminPage.module.css';
import iconStyles from '@styles/InfrastructureIconsTab.module.css';

type Draft = Omit<InfrastructureIcon, 'x' | 'y'> & {
  position: { x: number; y: number } | null;
};

function iconColor(type: InfrastructureIconType) {
  return INFRASTRUCTURE_ICON_COLORS[type];
}

function IconForm({
  open,
  floor,
  stores,
  editing,
  onClose,
  onSave,
}: {
  open: boolean;
  floor: ApiFloor;
  stores: ApiStore[];
  editing: InfrastructureIcon | null;
  onClose: () => void;
  onSave: (values: { name: string; type: InfrastructureIconType; storeId: string | null; x: number; y: number }) => void;
}) {
  const [draft, setDraft] = useState<Draft | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  const [initialName, setInitialName] = useState('');
  const [initialType, setInitialType] = useState<InfrastructureIconType>('ELEVATOR');

  const prevEditing = useRef(editing);
  const prevOpen = useRef(open);
  if (open && !prevOpen.current && editing) {
    setDraft({
      id: editing.id,
      type: editing.type,
      name: editing.name,
      storeId: editing.storeId,
      position: { x: editing.x, y: editing.y },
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

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy || pickerOpen || !draft?.position || !draft.name.trim()) return;
    setBusy(true);
    try {
      await onSave({
        name: draft.name.trim(),
        type: draft.type,
        storeId: draft.storeId,
        x: draft.position.x,
        y: draft.position.y,
      });
    } finally {
      setBusy(false);
    }
  };

  const floorStores = stores.filter((store) => store.floorId === floor.id);

  if (!open) return null;

  return (
    <Modal
      open={open}
      title={editing ? 'Редактирование иконки' : 'Добавление иконки'}
      subtitle="Задайте тип, подпись и укажите позицию на плане этажа."
      onClose={onClose}
      labelledBy="admin-icons-modal-title"
    >
      <form onSubmit={submit}>
        {busy && <p className={styles.muted}>Сохранение…</p>}
        <label className={styles.field}>
          <span className={styles.label}>Тип иконки</span>
          <div className={iconStyles.typeRow}>
            <select
              className={styles.input}
              value={draft?.type ?? initialType}
              disabled={busy}
              onChange={(event) => {
                const type = event.target.value as InfrastructureIconType;
                setDraft((prev) => {
                  const next = prev ?? { id: '', type, name: INFRASTRUCTURE_ICON_LABELS[type], storeId: null, position: null };
                  return prev && prev.name === INFRASTRUCTURE_ICON_LABELS[initialType]
                    ? { ...next, name: INFRASTRUCTURE_ICON_LABELS[type] }
                    : next;
                });
              }}
            >
              {Object.entries(INFRASTRUCTURE_ICON_LABELS).map(([type, label]) => (
                <option key={type} value={type}>{label}</option>
              ))}
            </select>
            <span className={iconStyles.preview} style={{ color: iconColor(draft?.type ?? initialType) }}>
              <InfrastructureGlyph type={draft?.type ?? initialType} />
            </span>
          </div>
        </label>
        <label className={styles.field}>
          <span className={styles.label}>Подпись на карте</span>
          <input
            className={styles.input}
            required
            maxLength={100}
            disabled={busy}
            value={draft?.name ?? initialName}
            onChange={(event) => setDraft((prev) => ({
              ...(prev ?? { id: '', type: draft?.type ?? initialType, name: '', storeId: null, position: null }),
              name: event.target.value,
            }))}
          />
        </label>
        <label className={styles.field}>
          <span className={styles.label}>Карточка по нажатию</span>
          <select
            className={styles.input}
            value={draft?.storeId ?? ''}
            disabled={busy}
            onChange={(event) => setDraft((prev) => ({
              ...(prev ?? { id: '', type: draft?.type ?? initialType, name: draft?.name ?? initialName, storeId: null, position: null }),
              storeId: event.target.value || null,
            }))}
          >
            <option value="">Без карточки</option>
            {floorStores.map((store) => (
              <option key={store.id} value={store.id}>{store.name}</option>
            ))}
          </select>
        </label>
        <div className={iconStyles.actions}>
          <button
            type="button"
            className={styles.smallBtn}
            disabled={busy}
            onClick={() => setPickerOpen(true)}
          >
            {draft?.position ? 'Переместить на плане' : 'Поставить на плане'}
          </button>
          {draft?.position && <span className={iconStyles.coords}>X {draft.position.x} · Y {draft.position.y}</span>}
          <button type="submit" className={styles.primaryBtn} disabled={busy || pickerOpen || !draft?.position || !draft.name.trim()}>
            Сохранить
          </button>
          <button type="button" className={styles.smallBtn} disabled={busy} onClick={onClose}>
            Отмена
          </button>
        </div>
        {pickerOpen && (
          <StorePositionPicker
            open
            floorId={floor.id}
            floorNumber={floor.number}
            initialX={draft?.position?.x.toString() ?? ''}
            initialY={draft?.position?.y.toString() ?? ''}
            title="Позиция иконки на карте"
            marker={<span className={`${iconStyles.glyph} ${iconStyles.picked}`} style={{ color: iconColor(draft?.type ?? initialType) }}><InfrastructureGlyph type={draft?.type ?? initialType} /></span>}
            referenceMarkers={[]}
            onClose={() => setPickerOpen(false)}
            onPick={(x, y) => {
              setDraft((prev) => ({ ...(prev ?? { id: '', type: initialType, name: initialName, storeId: null, position: null }), position: { x, y } }));
              setPickerOpen(false);
            }}
          />
        )}
      </form>
    </Modal>
  );
}

export default function InfrastructureIconsTab({ floors, stores }: { floors: ApiFloor[]; stores: ApiStore[] }) {
  const [floorId, setFloorId] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<InfrastructureIcon | null>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteIcon, setDeleteIcon] = useState<InfrastructureIcon | null>(null);
  const activeFloors = floors.filter((floor) => floor.isActive);
  const floor = activeFloors.find((item) => item.id === floorId) ?? activeFloors[0];

  const icons = useInfrastructureIcons(floor?.number ?? 0);
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string>('');
  const [error, setError] = useState('');

  if (!floor) return <p className={styles.muted}>Нет доступных этажей.</p>;

  function openAdd() {
    setEditing(null);
    setModalOpen(true);
  }

  function openEdit(icon: InfrastructureIcon) {
    setEditing(icon);
    setModalOpen(true);
  }

  async function save(values: { name: string; type: InfrastructureIconType; storeId: string | null; x: number; y: number }) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await saveInfrastructureIcon(floor.id, values, editing?.id || undefined);
      await queryClient.invalidateQueries({ queryKey: infrastructureIconsKey(floor.number) });
      setNotice('Иконка сохранена.');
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
      {error && <p className={styles.error} role="alert">{error}</p>}
      {notice && <p className={styles.muted} role="status">{notice}</p>}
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
        stores={stores}
        editing={editing}
        onClose={() => {
          setModalOpen(false);
          setEditing(null);
          setError('');
          setNotice('');
        }}
        onSave={save}
      />

      <DeleteConfirmModal
        open={deleteOpen}
        title="Удалить иконку"
        message={`Подтвердите удаление «${deleteIcon?.name ?? ''}» с плана этажа.`}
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
            const store = icon.storeId ? stores.find((s) => s.id === icon.storeId) : null;
            return (
              <li className={iconStyles.row} key={icon.id}>
                <span className={iconStyles.glyph}
                  style={{ color: iconColor(icon.type), borderColor: iconColor(icon.type), backgroundColor: `${iconColor(icon.type)}1a` }}>
                  <InfrastructureGlyph type={icon.type} />
                </span>
                <span className={iconStyles.name}>
                  <strong>{icon.name}</strong>
                  <div className={iconStyles.meta}>
                    <span className={iconStyles.badge} style={{ color: iconColor(icon.type), borderColor: iconColor(icon.type) }}>
                      {INFRASTRUCTURE_ICON_LABELS[icon.type]}
                    </span>
                    <span className={iconStyles.coords}>X {icon.x} · Y {icon.y}</span>
                    {store && <span className={iconStyles.storeTag}>карточка: {store.name}</span>}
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
