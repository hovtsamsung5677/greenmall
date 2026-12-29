import { render, screen, cleanup, fireEvent } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PerspectiveCamera } from 'three';
import type { ReactNode } from 'react';
import type { ApiStore } from '@api/types';
import { InfrastructureLayer } from './InfrastructureLayer';
import { shortInfrastructureName } from './infrastructureLabelLayout';
import type { InfrastructureIcon } from '@api/infrastructureIcons';

type FrameCallback = (state: { camera: PerspectiveCamera; size: { width: number; height: number } }) => void;
const { iconsByFloor, frameCallbacks } = vi.hoisted(() => ({
  iconsByFloor: new Map<number, InfrastructureIcon[]>(),
  frameCallbacks: [] as FrameCallback[],
}));
vi.mock('@api/infrastructureIcons', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@api/infrastructureIcons')>();
  return {
    ...actual,
    useInfrastructureIcons: (floor: number) => ({ data: iconsByFloor.get(floor) }),
  };
});

beforeEach(() => {
  iconsByFloor.clear();
  frameCallbacks.length = 0;
  iconsByFloor.set(1, [
    { id: 'toilet', type: 'TOILET', name: 'Туалет', direction: 'BOTH', storeId: null, x: 200, y: 300 },
    { id: 'lift', type: 'ELEVATOR', name: 'Лифт 1', direction: 'BOTH', storeId: 'lift-store', x: 300, y: 400 },
  ]);
  iconsByFloor.set(4, [
    { id: 'stairs', type: 'STAIRS', name: 'Лестница', direction: 'UP', storeId: null, x: 600, y: 400 },
    { id: 'escalator', type: 'ESCALATOR', name: 'Эскалатор', direction: 'DOWN', storeId: null, x: 600, y: 300 },
  ]);
});

vi.mock('@react-three/drei', () => ({ Html: ({ children, position }: { children: ReactNode; position: number[] }) => <div data-position={position.join(',')}>{children}</div> }));
vi.mock('@react-three/fiber', () => ({
  useFrame: (callback: FrameCallback) => {
    frameCallbacks.push(callback);
  },
  useThree: (selector: (state: { invalidate: () => void }) => unknown) =>
    selector({ invalidate: () => undefined }),
}));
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
  it('raises the marker wrapper above neighbours while hovered or focused', () => {
    render(<InfrastructureLayer floor={1} elevation={10} stores={[]} />);
    const button = screen.getByRole('button', { name: 'Туалет' });
    const wrapper = button.parentElement!;
    fireEvent.mouseEnter(button);
    expect(wrapper.style.zIndex).toBe('1000');
    fireEvent.mouseLeave(button);
    expect(wrapper.style.zIndex).toBe('');
    fireEvent.focus(button);
    expect(wrapper.style.zIndex).toBe('1000');
    fireEvent.blur(button);
    expect(wrapper.style.zIndex).toBe('');
  });
  it('renders administrator and security markers', () => {
    iconsByFloor.set(1, [
      { id: 'admin', type: 'ADMINISTRATOR', name: 'Администратор', direction: 'BOTH', storeId: null, x: 420, y: 300 },
      { id: 'security', type: 'SECURITY', name: 'Охрана', direction: 'BOTH', storeId: null, x: 480, y: 300 },
    ]);
    render(<InfrastructureLayer floor={1} elevation={10} stores={[]} />);
    expect(screen.getByRole('button', { name: 'Администратор' }).querySelector('svg')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Охрана' }).querySelector('svg')).toBeInTheDocument();
  });
  it('renders separate men, women, family and accessible toilet markers', () => {
    iconsByFloor.set(1, [
      { id: 'men', type: 'TOILET_MEN', name: 'Мужской туалет', direction: 'BOTH', storeId: null, x: 200, y: 300 },
      { id: 'women', type: 'TOILET_WOMEN', name: 'Женский туалет', direction: 'BOTH', storeId: null, x: 260, y: 300 },
      { id: 'family', type: 'TOILET_FAMILY', name: 'Мать и ребёнок', direction: 'BOTH', storeId: null, x: 320, y: 300 },
      { id: 'accessible', type: 'TOILET_ACCESSIBLE', name: 'Туалет для инвалидов', direction: 'BOTH', storeId: null, x: 380, y: 300 },
    ]);
    render(<InfrastructureLayer floor={1} elevation={10} stores={[]} />);
    for (const name of ['Мужской туалет', 'Женский туалет', 'Мать и ребёнок', 'Туалет для инвалидов']) {
      expect(screen.getByRole('button', { name }).querySelector('img')).toBeInTheDocument();
    }
  });
  it('builds compact labels for far zoom', () => {
    expect(shortInfrastructureName({ type: 'TOILET', name: 'Туалет (центральный)' })).toBe('Туалет');
    expect(shortInfrastructureName({ type: 'ELEVATOR', name: 'Лифт 2' })).toBe('Лифт 2');
    expect(shortInfrastructureName({ type: 'ELEVATOR', name: 'Лифт 2 (грузовой)' })).toBe('Лифт 2');
    expect(shortInfrastructureName({ type: 'STAIRS', name: 'Очень длинное название лестницы' })).toBe('Лестница');
    expect(shortInfrastructureName({ type: 'TOILET_MEN', name: 'Туалет (мужской, у входа)' })).toBe('Туалет');
    expect(shortInfrastructureName({ type: 'TOILET_FAMILY', name: '' })).toBe('Мать и ребёнок');
    expect(shortInfrastructureName({ type: 'TOILET_ACCESSIBLE', name: '' })).toBe('Туалет для инвалидов');
  });
  it('turns markers into dots and hides labels on far zoom', () => {
    const camera = new PerspectiveCamera(50, 1.5, 1, 200000);
    camera.position.set(0, 1500, 0.001);
    camera.lookAt(0, 0, 0);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld(true);
    render(<InfrastructureLayer floor={1} elevation={10} stores={[]} />);
    frameCallbacks[frameCallbacks.length - 1]({ camera, size: { width: 1200, height: 800 } });
    for (const name of ['Туалет', 'Лифт 1']) {
      const button = screen.getByRole('button', { name });
      expect(button.dataset.dot).toBe('true');
      expect(button.dataset.label).toBe('false');
    }
  });
  it('pins a label on click until clicked again', () => {
    render(<InfrastructureLayer floor={1} elevation={10} stores={[]} />);
    const button = screen.getByRole('button', { name: 'Туалет' });
    const wrapper = button.parentElement!;
    fireEvent.click(button);
    expect(button.dataset.active).toBe('true');
    expect(wrapper.style.zIndex).toBe('1000');
    fireEvent.click(button);
    expect(button.dataset.active).toBeUndefined();
    fireEvent.mouseLeave(button);
    expect(wrapper.style.zIndex).toBe('');
  });
  it('does not open a store card from infrastructure markers', () => {
    iconsByFloor.set(1, [
      { id: 'toilet', type: 'TOILET', name: 'Туалет', direction: 'BOTH', storeId: 'toilet-store', x: 200, y: 300 },
      { id: 'lift', type: 'ELEVATOR', name: 'Лифт 1', direction: 'BOTH', storeId: 'lift-store', x: 300, y: 400 },
    ]);
    const store = { id: 'toilet-store', slug: 'toilet-store', name: 'Туалет', floor: { number: 1 }, isActive: true, isVisible: true } as ApiStore;
    const onStoreClick = vi.fn();
    render(<InfrastructureLayer floor={1} elevation={10} stores={[store]} selectedStoreId={store.id} onStoreClick={onStoreClick} />);
    fireEvent.click(screen.getByRole('button', { name: 'Туалет' }));
    fireEvent.click(screen.getByRole('button', { name: 'Лифт 1' }));
    expect(onStoreClick).not.toHaveBeenCalled();
  });
});
