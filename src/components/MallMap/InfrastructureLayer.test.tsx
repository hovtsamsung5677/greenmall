import { render, screen, cleanup, fireEvent } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';
import type { ApiStore } from '@api/types';
import { InfrastructureLayer } from './InfrastructureLayer';
import type { InfrastructureIcon } from '@api/infrastructureIcons';

const { iconsByFloor } = vi.hoisted(() => ({ iconsByFloor: new Map<number, InfrastructureIcon[]>() }));
vi.mock('@api/infrastructureIcons', () => ({
  useInfrastructureIcons: (floor: number) => ({ data: iconsByFloor.get(floor) }),
}));

beforeEach(() => {
  iconsByFloor.clear();
  iconsByFloor.set(1, [
    { id: 'toilet', type: 'TOILET', name: 'Туалет', storeId: null, x: 200, y: 300 },
    { id: 'lift', type: 'ELEVATOR', name: 'Лифт 1', storeId: 'lift-store', x: 300, y: 400 },
  ]);
  iconsByFloor.set(4, [
    { id: 'stairs', type: 'STAIRS', name: 'Лестница', storeId: null, x: 600, y: 400 },
    { id: 'escalator', type: 'ESCALATOR', name: 'Эскалатор', storeId: null, x: 600, y: 300 },
  ]);
});

vi.mock('@react-three/drei', () => ({ Html: ({ children, position }: { children: ReactNode; position: number[] }) => <div data-position={position.join(',')}>{children}</div> }));
vi.mock('@react-three/fiber', () => ({ useFrame: () => undefined }));
afterEach(cleanup);

describe('infrastructure floor markers', () => {
  it('switches floors without retaining another floor’s lifts or toilets', () => {
    const { rerender } = render(<InfrastructureLayer floor={1} elevation={10} stores={[]} />);
    expect(screen.getByRole('button', { name: 'Туалет' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Лифт 1' })).toBeInTheDocument();
    rerender(<InfrastructureLayer floor={4} elevation={10} stores={[]} />);
    expect(screen.queryByRole('button', { name: 'Туалет' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Лифт 1' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Эскалатор' }).querySelector('svg')).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'Лестница' })).toHaveLength(1);
    rerender(<InfrastructureLayer floor={-1} elevation={10} stores={[]} />);
    expect(screen.queryAllByRole('button')).toHaveLength(0);
  });
  it('uses the saved coordinates and removes a deleted marker', () => {
    const { rerender } = render(<InfrastructureLayer floor={4} elevation={10} stores={[]} />);
    const escalator = () => screen.getByRole('button', { name: 'Эскалатор' });
    expect(escalator().parentElement).toHaveAttribute('data-position', '150,10,0');
    iconsByFloor.set(4, [{ ...iconsByFloor.get(4)![1], x: 650, y: 330 }]);
    rerender(<InfrastructureLayer floor={4} elevation={10} stores={[]} />);
    expect(escalator().parentElement).toHaveAttribute('data-position', '200,10,30');
    expect(screen.queryByRole('button', { name: 'Лестница' })).not.toBeInTheDocument();
  });
  it('opens the matching infrastructure card and exposes its selected state', () => {
    const store = { id: 'lift-store', slug: 'renamed-lift', name: 'Лифт 1', floor: { number: 1 }, isActive: true, isVisible: true } as ApiStore;
    const onStoreClick = vi.fn();
    render(<InfrastructureLayer floor={1} elevation={10} stores={[store]} selectedStoreId={store.id} onStoreClick={onStoreClick} />);
    const lift = screen.getByRole('button', { name: 'Лифт 1' });
    expect(lift).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(lift);
    expect(onStoreClick).toHaveBeenCalledWith(store);
  });
});
