import { render, screen, cleanup, fireEvent, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import React from 'react';
import type { ApiFloor, ApiStore } from '@api/types';
import InfrastructureIconsTab from './InfrastructureIconsTab';
import {
  deleteInfrastructureIcon,
  saveInfrastructureIcon,
} from '@api/infrastructureIcons';

const floors: ApiFloor[] = [
  { id: 'f1', number: 1, name: '1 этаж', isActive: true, createdAt: '', updatedAt: '' } as ApiFloor,
  { id: 'f2', number: 2, name: '2 этаж', isActive: true, createdAt: '', updatedAt: '' } as ApiFloor,
];
const stores: ApiStore[] = [
  { id: 's1', slug: 'cafe', name: 'Кафе', floor: { id: 'f1', number: 1, name: '1 этаж' }, floorId: 'f1', isActive: true, isVisible: true } as ApiStore,
];

const iconsByFloor = new Map<number, any[]>();
vi.mock('@api/infrastructureIcons', () => ({
  INFRASTRUCTURE_ICON_LABELS: { ELEVATOR: 'Лифт', STAIRS: 'Лестница', ESCALATOR: 'Эскалатор', TOILET: 'Туалет' },
  INFRASTRUCTURE_ICON_COLORS: { ELEVATOR: '#557135', STAIRS: '#b45309', ESCALATOR: '#1d4ed8', TOILET: '#be185d' },
  infrastructureIconsKey: (floor: number) => ['infrastructure-icons', floor],
  useInfrastructureIcons: (floor: number) => ({ data: iconsByFloor.get(floor) }),
  saveInfrastructureIcon: vi.fn(),
  deleteInfrastructureIcon: vi.fn(),
}));
vi.mock('./StorePositionPicker', () => ({
  default: function StorePositionPicker({ open, onClose, onPick }: any) {
    if (!open) return null;
    return (
      <div data-testid="position-picker">
        <button type="button" onClick={onClose}>Закрыть</button>
        <button type="button" onClick={() => onPick(100, 200)}>Выбрать</button>
      </div>
    );
  },
}));

const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: false } },
});

function renderTab() {
  return render(
    <QueryClientProvider client={queryClient}>
      <InfrastructureIconsTab floors={floors} stores={stores} />
    </QueryClientProvider>,
  );
}

afterEach(cleanup);

describe('InfrastructureIconsTab', () => {
  beforeEach(() => {
    iconsByFloor.clear();
    iconsByFloor.set(1, [
      { id: 'i1', type: 'ELEVATOR', name: 'Лифт', storeId: null, x: 100, y: 200 },
      { id: 'i2', type: 'TOILET', name: 'Туалет', storeId: 's1', x: 300, y: 400 },
    ]);
    vi.mocked(saveInfrastructureIcon).mockResolvedValue({} as any);
    vi.mocked(deleteInfrastructureIcon).mockResolvedValue({ id: 'i1' } as any);
  });

  it('renders floor selector and icons with type badges', () => {
    renderTab();
    expect(screen.getByText('1 этаж')).toBeInTheDocument();
    expect(screen.getAllByText('Лифт')).toHaveLength(2);
    expect(screen.getAllByText('Туалет')).toHaveLength(2);
    expect(screen.getByText('карточка: Кафе')).toBeInTheDocument();
  });

  it('filters icons by search query', () => {
    renderTab();
    const input = screen.getByPlaceholderText(/Поиск иконок/);
    fireEvent.change(input, { target: { value: 'Туалет' } });
    expect(screen.getAllByText('Туалет')).toHaveLength(2);
    expect(screen.queryAllByText('Лифт')).toHaveLength(0);
    expect(screen.getByText(/1 из 2 иконок/)).toBeInTheDocument();
  });

  it('adds an icon via modal and position picker', () => {
    renderTab();
    fireEvent.click(screen.getByRole('button', { name: 'Добавить иконку' }));
    expect(screen.getByText('Добавление иконки')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Поставить на Pläne'.replace('Pläne', 'плане') }));
    fireEvent.click(screen.getByTestId('position-picker').querySelector('button[type="button"]:last-child')!);
    const nameInput = screen.getByRole('textbox', { name: /Подпись на карте/ });
    fireEvent.change(nameInput, { target: { value: 'Новый лифт' } });
    fireEvent.click(screen.getByRole('button', { name: /Сохранить/ }));
    expect(vi.mocked(saveInfrastructureIcon)).toHaveBeenCalled();
  });

  it('asks for deletion confirmation in a modal', () => {
    renderTab();
    fireEvent.click(screen.getAllByRole('button', { name: 'Удалить' })[0]);
    expect(screen.getByText('Удалить иконку')).toBeInTheDocument();
    const dialog = screen.getByRole('dialog');
    expect(dialog).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Отмена' })).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Удалить' })).toBeInTheDocument();
    expect(vi.mocked(deleteInfrastructureIcon)).not.toHaveBeenCalled();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Удалить' }));
    expect(vi.mocked(deleteInfrastructureIcon)).toHaveBeenCalledWith('f1', 'i1');
  });

  it('edits an icon via modal', () => {
    renderTab();
    fireEvent.click(screen.getAllByRole('button', { name: 'Изменить' })[0]);
    expect(screen.getByText('Редактирование иконки')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Сохранить/ }));
    expect(vi.mocked(saveInfrastructureIcon)).toHaveBeenCalled();
  });
});
