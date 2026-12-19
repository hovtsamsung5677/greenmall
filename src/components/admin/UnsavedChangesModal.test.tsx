import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import UnsavedChangesModal from './UnsavedChangesModal';

describe('UnsavedChangesModal', () => {
  it('renders the dialog with stay and discard actions', () => {
    const onStay = vi.fn();
    const onDiscard = vi.fn();
    render(<UnsavedChangesModal open onStay={onStay} onDiscard={onDiscard} />);

    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByText('Закрыть без сохранения?')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Продолжить редактирование' }));
    expect(onStay).toHaveBeenCalledTimes(1);
    expect(onDiscard).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Закрыть без сохранения' }));
    expect(onDiscard).toHaveBeenCalledTimes(1);
  });

  it('treats Escape as staying in the form', () => {
    const onStay = vi.fn();
    const onDiscard = vi.fn();
    render(<UnsavedChangesModal open onStay={onStay} onDiscard={onDiscard} />);

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onStay).toHaveBeenCalledTimes(1);
    expect(onDiscard).not.toHaveBeenCalled();
  });

  it('renders nothing when closed', () => {
    render(<UnsavedChangesModal open={false} onStay={vi.fn()} onDiscard={vi.fn()} />);
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
