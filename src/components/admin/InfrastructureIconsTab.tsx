import { useState, type FormEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';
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

function FloorIconsEditor({ floor, stores }: { floor: ApiFloor; stores: ApiStore[] }) {
  const icons = useInfrastructureIcons(floor.number);
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  function startEditing(icon?: InfrastructureIcon) {
    setError('');
    setNotice('');
    setDraft(icon ? { ...icon, position: { x: icon.x, y: icon.y } } : {
      id: '',
      type: 'ELEVATOR',
      name: INFRASTRUCTURE_ICON_LABELS.ELEVATOR,
      storeId: null,
      position: null,
    });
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
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Не удалось сохранить иконку.');
    } finally {
      setBusy(false);
    }
  }

  async function remove(icon: InfrastructureIcon) {
    if (busy || !window.confirm(`Удалить иконку «${icon.name}» с карты?`)) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await deleteInfrastructureIcon(floor.id, icon.id);
      if (draft?.id === icon.id) setDraft(null);
      await queryClient.invalidateQueries({ queryKey: infrastructureIconsKey(floor.number) });
      setNotice('Иконка удалена.');
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Не удалось удалить иконку.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={iconStyles.editor}>
      {error && <p className={styles.error} role="alert">{error}</p>}
      {notice && <p className={styles.muted} role="status">{notice}</p>}
      <div>
        <button type="button" className={styles.primaryBtn} disabled={busy || !!draft} onClick={() => startEditing()}>
          Добавить иконку
        </button>
      </div>
      {draft && (
        <form className={iconStyles.form} onSubmit={save}>
          <label className={styles.field}>
            <span className={styles.label}>Тип иконки</span>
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
            {draft.position && <span className={styles.muted}>X {draft.position.x} · Y {draft.position.y}</span>}
            <button type="submit" className={styles.primaryBtn} disabled={busy || pickerOpen || !draft.position || !draft.name.trim()}>
              {busy ? 'Сохранение…' : 'Сохранить'}
            </button>
            <button type="button" className={styles.smallBtn} disabled={busy} onClick={() => {
              setPickerOpen(false);
              setDraft(null);
              setError('');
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
      {icons.data?.length === 0 && <p className={styles.muted}>На этом этаже пока нет иконок.</p>}
      {!!icons.data?.length && (
        <ul className={iconStyles.list}>
          {icons.data.map((icon) => (
            <li className={iconStyles.row} key={icon.id}>
              <span className={iconStyles.glyph}><InfrastructureGlyph type={icon.type} /></span>
              <span className={iconStyles.name}>
                <strong>{icon.name}</strong>
                <span className={styles.muted}>{INFRASTRUCTURE_ICON_LABELS[icon.type]} · X {icon.x} · Y {icon.y}</span>
              </span>
              <button type="button" className={styles.smallBtn} disabled={busy || !!draft}
                onClick={() => startEditing(icon)}>Изменить</button>
              <button type="button" className={styles.smallBtn} disabled={busy || !!draft}
                onClick={() => void remove(icon)}>Удалить</button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export default function InfrastructureIconsTab({ floors, stores }: { floors: ApiFloor[]; stores: ApiStore[] }) {
  const [floorId, setFloorId] = useState('');
  const activeFloors = floors.filter((floor) => floor.isActive);
  const floor = activeFloors.find((floor) => floor.id === floorId) ?? activeFloors[0];

  return (
    <div className={iconStyles.editor}>
      <label className={styles.field}>
        <span className={styles.label}>Этаж</span>
        <select className={styles.input} value={floor?.id ?? ''} onChange={(event) => setFloorId(event.target.value)}>
          {activeFloors.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select>
      </label>
      {floor ? <FloorIconsEditor key={floor.id} floor={floor} stores={stores} />
        : <p className={styles.muted}>Нет доступных этажей.</p>}
    </div>
  );
}
