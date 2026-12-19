import Modal from './Modal';
import styles from '@styles/AdminPage.module.css';

export type UnsavedChangesModalProps = {
  open: boolean;
  onStay: () => void;
  onDiscard: () => void;
};

/**
 * Подтверждение закрытия формы с несохранёнными изменениями.
 * Рендерится вместо основной модалки, чтобы не было двух одновременных фокус-ловушек.
 */
export default function UnsavedChangesModal({
  open,
  onStay,
  onDiscard,
}: UnsavedChangesModalProps) {
  if (!open) return null;

  return (
    <Modal
      open
      title="Закрыть без сохранения?"
      subtitle="В форме есть несохранённые изменения."
      onClose={onStay}
      labelledBy="unsaved-changes-title"
      size="compact"
      footer={
        <>
          <button type="button" className={styles.ghostBtn} onClick={onStay}>
            Продолжить редактирование
          </button>
          <button type="button" className={styles.dangerBtn} onClick={onDiscard}>
            Закрыть без сохранения
          </button>
        </>
      }
    >
      <p className={styles.confirmText}>
        Если закрыть форму сейчас, введённые данные будут потеряны. Сохранённые ранее изменения
        останутся без изменений.
      </p>
    </Modal>
  );
}
