import { render, screen, cleanup, fireEvent, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import React from 'react';
import type { ApiFloor, ApiStore } from '@api/types';
import type { StorePositionPickerProps } from './StorePositionPicker';
import InfrastructureIconsTab from './InfrastructureIconsTab';
import {
  deleteInfrastructureIcon,
  saveInfrastructureIcon,
  type InfrastructureIcon,
} from '@api/infrastructureIcons';

const floors: ApiFloor[] = [
  { id: 'f1', number: 1, name: '1 этаж', isActive: true, createdAt: '', updatedAt: '', mapImageUrl: null, width: null, height: null, depth: null, unit: null, mapAssetId: null, modelAssetId: null, metadata: null, description: null, sortOrder: 0 },
  { id: 'f2', number: 2, name: '2 этаж', isActive: true, createdAt: '', updatedAt: '', mapImageUrl: null, width: null, height: null, depth: null, unit: null, mapAssetId: null, modelAssetId: null, metadata: null, description: null, sortOrder: 0 },
];

const baseStore: ApiStore = {
  id: '',
  name: '',
  slug: '',
  description: null,
  roomNumber: null,
  phone: null,
  email: null,
  website: null,
  workingHours: null,
  searchKeywords: null,
  category: null,
  floor: null,
  floorId: null,
  logoAsset: null,
  coverAsset: null,
  panoramaAsset: null,
  mapX: null,
  mapY: null,
  tenant: null,
  tenantId: null,
  isActive: true,
  isVisible: true,
  createdAt: '',
  updatedAt: '',
};

const iconsByFloor = new Map<number, InfrastructureIcon[]>();
vi.mock('@api/infrastructureIcons', () => ({
  INFRASTRUCTURE_ICON_LABELS: { ELEVATOR: 'Лифт', STAIRS: 'Лестница', ESCALATOR: 'Эскалатор', TOILET: 'Туалет', TOILET_MEN: 'Мужской туалет', TOILET_WOMEN: 'Женский туалет', TOILET_FAMILY: 'Мать и ребёнок', TOILET_ACCESSIBLE: 'Туалет для инвалидов' },
  infrastructureIconsKey: (floor: number) => ['infrastructure-icons', floor],
  useInfrastructureIcons: (floor: number) => ({ data: iconsByFloor.get(floor) }),
  saveInfrastructureIcon: vi.fn(),
  deleteInfrastructureIcon: vi.fn(),
}));
const pickerProps = vi.hoisted(() => ({ current: null as StorePositionPickerProps | null }));
vi.mock('./StorePositionPicker', () => ({
  default: function StorePositionPicker(props: StorePositionPickerProps) {
    const { open, onClose, onPick } = props;
    if (!open) return null;
    pickerProps.current = props;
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

function renderTab(stores?: ApiStore[]) {
  return render(
    <QueryClientProvider client={queryClient}>
      <InfrastructureIconsTab floors={floors} stores={stores} />
    </QueryClientProvider>,
  );
}

afterEach(cleanup);

describe('InfrastructureIconsTab', () => {
  beforeEach(() => {
    pickerProps.current = null;
    vi.mocked(saveInfrastructureIcon).mockClear();
    vi.mocked(deleteInfrastructureIcon).mockClear();
    iconsByFloor.clear();
    iconsByFloor.set(1, [
      { id: 'i1', type: 'ELEVATOR', name: 'Лифт', direction: 'BOTH', storeId: null, x: 100, y: 200 },
      { id: 'i2', type: 'TOILET', name: 'Туалет', direction: 'BOTH', storeId: 's1', x: 300, y: 400 },
    ]);
    vi.mocked(saveInfrastructureIcon).mockResolvedValue({
      id: 'i1',
      type: 'ELEVATOR',
      name: 'Лифт',
      direction: 'BOTH',
      storeId: null,
      x: 100,
      y: 200,
    });
    vi.mocked(deleteInfrastructureIcon).mockResolvedValue({ id: 'i1' });
  });

  it('renders floor selector and icons with type labels', () => {
    renderTab();
    expect(screen.getByText('1 этаж')).toBeInTheDocument();
    expect(screen.getAllByText('Лифт')).toHaveLength(2);
    expect(screen.getAllByText('Туалет')).toHaveLength(2);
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

  it('offers separate toilet types for men, women, family and accessible rooms', () => {
    renderTab();
    fireEvent.click(screen.getByRole('button', { name: 'Добавить иконку' }));
    const typeSelect = screen.getByLabelText('Тип иконки');
    expect(
      Array.from(typeSelect.querySelectorAll('option')).map((option) => option.getAttribute('value')),
    ).toEqual(expect.arrayContaining(['TOILET_MEN', 'TOILET_WOMEN', 'TOILET_FAMILY', 'TOILET_ACCESSIBLE']));

    const nameInput = screen.getByRole('textbox', { name: /Подпись на карте/ });
    fireEvent.change(typeSelect, { target: { value: 'TOILET_FAMILY' } });
    expect(nameInput).toHaveValue('Мать и ребёнок');
    fireEvent.change(typeSelect, { target: { value: 'TOILET_ACCESSIBLE' } });
    expect(nameInput).toHaveValue('Туалет для инвалидов');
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

  it('allows editing icon X and Y coordinates manually', () => {
    renderTab();
    fireEvent.click(screen.getAllByRole('button', { name: 'Изменить' })[0]);
    const xInput = screen.getByRole('spinbutton', { name: 'Координата X' });
    const yInput = screen.getByRole('spinbutton', { name: 'Координата Y' });
    expect(xInput).toHaveValue(100);
    expect(yInput).toHaveValue(200);

    fireEvent.change(xInput, { target: { value: '250' } });
    fireEvent.change(yInput, { target: { value: '320.5' } });
    fireEvent.click(screen.getByRole('button', { name: /Сохранить/ }));

    expect(vi.mocked(saveInfrastructureIcon)).toHaveBeenCalledWith(
      'f1',
      expect.objectContaining({ x: 250, y: 320.5 }),
      'i1',
    );
  });

  it('blocks saving when icon coordinates are out of the plan bounds', () => {
    renderTab();
    fireEvent.click(screen.getAllByRole('button', { name: 'Изменить' })[0]);
    const xInput = screen.getByRole('spinbutton', { name: 'Координата X' });
    fireEvent.change(xInput, { target: { value: '950' } });
    expect(screen.getByRole('button', { name: /Сохранить/ })).toBeDisabled();
    expect(screen.getByText(/X от 0 до 900/)).toBeInTheDocument();
  });

  it('shows other icons and stores as context when picking a position', () => {
    const stores: ApiStore[] = [
      { ...baseStore, id: 's1', name: 'Магазин 1', floorId: 'f1', mapX: 50, mapY: 60 },
      { ...baseStore, id: 's2', name: 'Магазин 2', floorId: 'f2', mapX: 70, mapY: 80 },
      { ...baseStore, id: 's3', name: 'Без позиции', floorId: 'f1', mapX: null, mapY: null },
    ];
    renderTab(stores);
    fireEvent.click(screen.getAllByRole('button', { name: 'Изменить' })[0]);
    fireEvent.click(screen.getByRole('button', { name: 'Переместить на плане' }));

    const ids = pickerProps.current!.referenceMarkers?.map((marker) => marker.id) ?? [];
    expect(ids).toContain('icon-i2');
    expect(ids).not.toContain('icon-i1');
    expect(ids).toContain('store-s1');
    expect(ids).not.toContain('store-s2');
    expect(ids).not.toContain('store-s3');
  });
});
