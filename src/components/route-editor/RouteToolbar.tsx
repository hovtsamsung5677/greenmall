import type { ReactNode } from 'react';
import {
  Hand,
  Plus,
  Link2,
  Move,
  Undo2,
  Redo2,
  Trash2,
  Box,
  Grid3x3,
  Magnet,
} from 'lucide-react';
import type { ApiFloor } from '@api/types';
import type { RouteEditorMode } from './RouteEditor3D';
import styles from '@styles/RouteToolbar.module.css';

const GRID_STEP_OPTIONS = [5, 10, 25, 50] as const;

const MODES: { key: RouteEditorMode; tip: string; icon: ReactNode }[] = [
  { key: 'select', tip: 'Выбрать узел', icon: <Hand /> },
  { key: 'add', tip: 'Добавить узел', icon: <Plus /> },
  { key: 'connect', tip: 'Соединить узлы', icon: <Link2 /> },
  { key: 'move', tip: 'Переместить узел', icon: <Move /> },
];

export interface RouteToolbarProps {
  floors: ApiFloor[];
  floorId: string;
  onFloorChange: (id: string) => void;
  mode: RouteEditorMode;
  onModeChange: (mode: RouteEditorMode) => void;
  hasSelection: boolean;
  canUndo: boolean;
  canRedo: boolean;
  busy: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onDelete: () => void;
  show3D: boolean;
  onToggle3D: () => void;
  showGrid: boolean;
  onToggleGrid: () => void;
  snapEnabled: boolean;
  onToggleSnap: () => void;
  gridStep: number;
  onGridStepChange: (step: number) => void;
  addExtras?: ReactNode;
  hint?: ReactNode;
}

export default function RouteToolbar({
  floors,
  floorId,
  onFloorChange,
  mode,
  onModeChange,
  hasSelection,
  canUndo,
  canRedo,
  busy,
  onUndo,
  onRedo,
  onDelete,
  show3D,
  onToggle3D,
  showGrid,
  onToggleGrid,
  snapEnabled,
  onToggleSnap,
  gridStep,
  onGridStepChange,
  addExtras,
  hint,
}: RouteToolbarProps) {
  return (
    <div className={styles.toolbar}>
      <span className={styles.tip} data-tip="Этаж">
        <select
          className={styles.select}
          aria-label="Этаж"
          value={floorId}
          onChange={(e) => onFloorChange(e.target.value)}
        >
          {floors.map((f) => (
            <option key={f.id} value={f.id}>
              {f.name} (#{f.number})
            </option>
          ))}
        </select>
      </span>

      <div className={styles.group}>
        {MODES.map((m) => (
          <span key={m.key} className={styles.tip} data-tip={m.tip}>
            <button
              type="button"
              className={`${styles.iconBtn} ${mode === m.key ? styles.active : ''}`}
              onClick={() => onModeChange(m.key)}
              disabled={m.key === 'move' && !hasSelection}
              aria-label={m.tip}
            >
              {m.icon}
            </button>
          </span>
        ))}
      </div>

      <div className={styles.group}>
        <span className={styles.tip} data-tip="Отменить (Ctrl+Z)">
          <button type="button" className={styles.iconBtn} onClick={onUndo} disabled={!canUndo || busy} aria-label="Отменить">
            <Undo2 />
          </button>
        </span>
        <span className={styles.tip} data-tip="Вернуть (Ctrl+Y)">
          <button type="button" className={styles.iconBtn} onClick={onRedo} disabled={!canRedo || busy} aria-label="Повторить">
            <Redo2 />
          </button>
        </span>
        <span className={styles.tip} data-tip="Удалить (Delete)">
          <button type="button" className={styles.iconBtn} onClick={onDelete} disabled={!hasSelection || busy} aria-label="Удалить">
            <Trash2 />
          </button>
        </span>
      </div>

      {mode === 'add' && addExtras ? <div className={styles.extras}>{addExtras}</div> : null}

      {hint ? <span className={styles.hint}>{hint}</span> : null}

      <div className={styles.group}>
        <span className={styles.tip} data-tip={show3D ? 'Скрыть 3D' : 'Показать 3D'}>
          <button type="button" className={`${styles.iconBtn} ${show3D ? styles.active : ''}`} onClick={onToggle3D} aria-label="3D">
            <Box />
          </button>
        </span>
        <span className={styles.tip} data-tip="Сетка">
          <button type="button" className={`${styles.iconBtn} ${showGrid ? styles.active : ''}`} onClick={onToggleGrid} aria-label="Сетка">
            <Grid3x3 />
          </button>
        </span>
        <span className={styles.tip} data-tip="Привязка к сетке">
          <button type="button" className={`${styles.iconBtn} ${snapEnabled ? styles.active : ''}`} onClick={onToggleSnap} aria-label="Привязка">
            <Magnet />
          </button>
        </span>
        <span className={styles.tip} data-tip="Шаг сетки">
          <select
            className={styles.select}
            aria-label="Шаг сетки"
            value={gridStep}
            onChange={(e) => onGridStepChange(Number(e.target.value))}
          >
            {GRID_STEP_OPTIONS.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </span>
      </div>
    </div>
  );
}
