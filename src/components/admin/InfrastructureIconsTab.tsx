import { useState, type FormEvent, type ReactNode } from 'react';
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
import StorePositionPicker from './StorePositionPicker';
import styles from '@styles/AdminPage.module.css';
import iconStyles from './InfrastructureIconsTab.module.css';

type Draft = Omit<InfrastructureIcon, 'x' | 'y'> & {
  position: { x: number; y: number } | null;
};

function FloorEditor({
  floor,
  stores,
  onDraftChange,
  floorSelect,
}: {
  floor: ApiFloor;
  stores: ApiStore[];
  onDraftChange: (open: boolean) => void;
  floorSelect?: ReactNode;
}) {
  const icons = useInfrastructureIcons(floor.number);
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState<string>('');
  const [search, setSearch] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  function startEditing(icon?: InfrastructureIcon) {
    setError('');
    setNotice('');
    setConfirmDeleteId(null);
    setDraft(icon ? { ...icon, position: { x: icon.x, y: icon.y } } : {
      id: '',
      type: 'ELEVATOR',
      name: INFRASTRUCTURE_ICON_LABELS.ELEVATOR,
      storeId: null,
      position: null,
    });
    onDraftChange(true);
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    if (busy || pickerOpen || !draft?.position || !draft.name.trim()) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await saveInfrastructureIcon(floor.id, {
        name: draft.name.trim(),
        type: draft.type,
        storeId: draft.storeId,
        ...draft.position,
      }, draft.id || undefined);
      await queryClient.invalidateQueries({ queryKey: infrastructureIconsKey(floor.number) });
      setDraft(null);
      setNotice('Иконка сохранена.');
      onDraftChange(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось сохранить иконку.');
    } finally {
      setBusy(false);
    }
  }

  function requestDelete(icon: InfrastructureIcon) {
    setError('');
    setNotice('');
    setConfirmDeleteId(icon.id);
  }

  function cancelDelete() {
    setConfirmDeleteId(null);
  }

  async function remove(icon: InfrastructureIcon) {
    if (busy) return;
    setBusy(true);
    setError('');
    setNotice('');
    setConfirmDeleteId(null);
    try {
      await deleteInfrastructureIcon(floor.id, icon.id);
      if (draft?.id === icon.id) setDraft(null);
      await queryClient.invalidateQueries({ queryKey: infrastructureIconsKey(floor.number) });
      setNotice(`Иконка «${icon.name}» удалена.`);
      if (draft) onDraftChange(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось удалить иконку.');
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
  const editingId = draft?.id ?? null;

  return (
    <div className={iconStyles.editor}>
      {error && <p className={styles.error} role="alert">{error}</p>}
      {notice && <p className={styles.muted} role="status">{notice}</p>}
      <div className={iconStyles.toolbar}>
        {floorSelect}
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
        <button type="button" className={styles.primaryBtn} disabled={busy || !!draft} onClick={() => startEditing()}>
          Добавить иконку
        </button>
        <span className={iconStyles.count}>{filtered.length} из {allIcons.length} иконок</span>
      </div>
      {draft && (
        <form className={iconStyles.form} onSubmit={save}>
          <label className={styles.field}>
            <span className={styles.label}>Тип иконки</span>
            <div className={iconStyles.typeRow}>
              <select className={styles.input} value={draft.type} disabled={busy} onChange={(event) => {
                const type = event.target.value as InfrastructureIconType;
                const name = draft.name === INFRASTRUCTURE_ICON_LABELS[draft.type]
                  ? INFRASTRUCTURE_ICON_LABELS[type] : draft.name;
                setDraft({ ...draft, type, name });
              }}>
                {Object.entries(INFRASTRUCTURE_ICON_LABELS).map(([type, label]) => (
                  <option key={type} value={type}>{label}</option>
                ))}
              </select>
              <span className={iconStyles.preview}>
                <InfrastructureGlyph type={draft.type} />
              </span>
            </div>
          </label>
          <label className={styles.field}>
            <span className={styles.label}>Подпись на карте</span>
            <input className={styles.input} required maxLength={100} disabled={busy} value={draft.name}
              onChange={(event) => setDraft({ ...draft, name: event.target.value })} />
          </label>
          <label className={styles.field}>
            <span className={styles.label}>Карточка по нажатию</span>
            <select className={styles.input} value={draft.storeId ?? ''} disabled={busy}
              onChange={(event) => setDraft({ ...draft, storeId: event.target.value || null })}>
              <option value="">Без карточки</option>
              {stores.filter((store) => store.floorId === floor.id).map((store) => (
                <option key={store.id} value={store.id}>{store.name}</option>
              ))}
            </select>
          </label>
          <div className={iconStyles.actions}>
            <button type="button" className={styles.smallBtn} disabled={busy}
              onClick={() => setPickerOpen(true)}>
              {draft.position ? 'Переместить на плане' : 'Поставить на плане'}
            </button>
            {draft.position && <span className={iconStyles.coords}>X {draft.position.x} · Y {draft.position.y}</span>}
            <button type="submit" className={styles.primaryBtn} disabled={busy || pickerOpen || !draft.position || !draft.name.trim()}>
              {busy ? 'Сохранение…' : 'Сохранить'}
            </button>
            <button type="button" className={styles.smallBtn} disabled={busy} onClick={() => {
              setPickerOpen(false);
              setDraft(null);
              setError('');
              onDraftChange(false);
            }}>Отмена</button>
          </div>
          {pickerOpen && (
            <StorePositionPicker
              open
              floorId={floor.id}
              floorNumber={floor.number}
              initialX={draft.position?.x.toString() ?? ''}
              initialY={draft.position?.y.toString() ?? ''}
              title="Позиция иконки на карте"
              marker={<span className={`${iconStyles.glyph} ${iconStyles.picked}`}><InfrastructureGlyph type={draft.type} /></span>}
              referenceMarkers={icons.data?.filter((icon) => icon.id !== draft.id).map((icon) => ({
                id: icon.id,
                x: icon.x,
                y: icon.y,
                content: <span className={iconStyles.glyph} title={icon.name}><InfrastructureGlyph type={icon.type} /></span>,
              }))}
              onClose={() => setPickerOpen(false)}
              onPick={(x, y) => {
                setDraft({ ...draft, position: { x, y } });
                setPickerOpen(false);
              }}
            />
          )}
        </form>
      )}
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
          {!search && <button type="button" className={styles.primaryBtn} onClick={() => startEditing()}>Добавить первую иконку</button>}
        </div>
      )}
      {filtered.length > 0 && (
        <ul className={iconStyles.list}>
          {filtered.map((icon) => {
            const store = icon.storeId ? stores.find((s) => s.id === icon.storeId) : null;
            return (
              <li className={`${iconStyles.row} ${editingId === icon.id ? iconStyles.rowActive : ''}`} key={icon.id}>
                <span className={iconStyles.glyph}>
                  <InfrastructureGlyph type={icon.type} />
                </span>
                <span className={iconStyles.name}>
                  <strong>{icon.name}</strong>
                  <div className={iconStyles.meta}>
                    <span className={iconStyles.badge}>
                      {INFRASTRUCTURE_ICON_LABELS[icon.type]}
                    </span>
                    <span className={iconStyles.coords}>X {icon.x} · Y {icon.y}</span>
                    {store && <span className={iconStyles.storeTag}>карточка: {store.name}</span>}
                  </div>
                </span>
                <div className={iconStyles.rowActions}>
                  {confirmDeleteId === icon.id ? (
                    <>
                      <span className={iconStyles.confirmText}>Удалить иконку?</span>
                      <button type="button" className={iconStyles.deleteBtn} disabled={busy} onClick={() => void remove(icon)}>
                        Удалить
                      </button>
                      <button type="button" className={styles.smallBtn} disabled={busy} onClick={cancelDelete}>
                        Отмена
                      </button>
                    </>
                  ) : (
                    <>
                      <button type="button" className={styles.smallBtn} disabled={busy || !!draft}
                        onClick={() => startEditing(icon)}>Изменить</button>
                      <button type="button" className={iconStyles.deleteBtn} disabled={busy || !!draft}
                        onClick={() => requestDelete(icon)}>Удалить</button>
                    </>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

export default function InfrastructureIconsTab({ floors, stores }: { floors: ApiFloor[]; stores: ApiStore[] }) {
  const [floorId, setFloorId] = useState('');
  const [draftOpen, setDraftOpen] = useState(false);
  const activeFloors = floors.filter((floor) => floor.isActive);
  const floor = activeFloors.find((item) => item.id === floorId) ?? activeFloors[0];

  if (!floor) return <p className={styles.muted}>Нет доступных этажей.</p>;

  return (
    <FloorEditor
      key={floor.id}
      floor={floor}
      stores={stores}
      onDraftChange={setDraftOpen}
      floorSelect={
        <>
          <label className={iconStyles.floorField}>
            <span className={iconStyles.floorLabel}>Этаж</span>
            <select
              className={`${styles.input} ${iconStyles.floorSelect}`}
              value={floor.id}
              disabled={draftOpen}
              onChange={(event) => setFloorId(event.target.value)}
            >
              {activeFloors.map((item) => (
                <option key={item.id} value={item.id}>{item.name}</option>
              ))}
            </select>
          </label>
          {draftOpen && (
            <span className={iconStyles.hint}>Завершите правку иконки перед сменой этажа.</span>
          )}
        </>
      }
    />
  );
}
