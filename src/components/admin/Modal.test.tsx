import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import Modal from './Modal';

describe('Modal', () => {
  it('renders an error inside the dialog with alert role', () => {
    render(
      <Modal open title="Форма" onClose={vi.fn()} error="Не удалось сохранить">
        <p>Содержимое</p>
      </Modal>,
    );

    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent('Не удалось сохранить');
    expect(screen.getByRole('dialog')).toContainElement(alert);
  });

  it('does not render an error element when there is no error', () => {
    render(
      <Modal open title="Форма" onClose={vi.fn()}>
        <p>Содержимое</p>
      </Modal>,
    );

    expect(screen.queryByRole('alert')).toBeNull();
  });
});
