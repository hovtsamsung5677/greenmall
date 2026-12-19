import type React from 'react';
import Modal from './Modal';
import styles from '@styles/DeleteModal.module.css';

export type DeleteConfirmModalProps = {
  open: boolean;
  title?: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
  labelledBy?: string;
};

export default function DeleteConfirmModal({
  open,
  title = 'Удалить',
  message,
  confirmLabel = 'Удалить',
  cancelLabel = 'Отмена',
  busy = false,
  onConfirm,
  onCancel,
  labelledBy = 'admin-delete-confirm-modal-title',
}: DeleteConfirmModalProps) {
  if (!open) return null;

  return (
    <Modal
      open={open}
      title={title}
      subtitle={message}
      onClose={onCancel}
      labelledBy={labelledBy}
      size="compact"
    >
      <div className={styles.modalFooter}>
        <button
          type="button"
          className={styles.smallBtn}
          disabled={busy}
          onClick={onCancel}
        >
          {cancelLabel}
        </button>
        <button
          type="button"
          className={styles.dangerBtn}
          disabled={busy}
          onClick={onConfirm}
        >
          {busy ? 'Удаление…' : confirmLabel}
        </button>
      </div>
    </Modal>
  );
}
