import { render, screen, waitFor } from '@testing-library/react';
import type { PropsWithChildren } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import StorePanoramaModal from './StorePanoramaModal';

const texture = vi.hoisted(() => ({ colorSpace: '' }));

vi.mock('@react-three/fiber', () => ({
  Canvas: ({ children }: PropsWithChildren) => <div data-testid="panorama-canvas">{children}</div>,
  useThree: () => ({
    camera: { fov: 75, updateProjectionMatrix: vi.fn() },
    gl: { domElement: document.createElement('canvas') },
  }),
}));

vi.mock('@react-three/drei', () => ({
  useTexture: () => texture,
  OrbitControls: () => null,
}));

class SuccessfulImage {
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;
  crossOrigin = '';

  set src(_value: string) {
    queueMicrotask(() => this.onload?.());
  }
}

describe('StorePanoramaModal', () => {
  const originalImage = window.Image;

  beforeEach(() => {
    window.Image = SuccessfulImage as unknown as typeof Image;
  });

  afterEach(() => {
    window.Image = originalImage;
  });

  it('does not restart loading when the parent supplies a new close callback', async () => {
    const onClose = vi.fn();
    const { rerender } = render(
      <StorePanoramaModal
        open
        title="МАГНИТ"
        imageUrl="/uploads/panorama.jpg"
        onClose={onClose}
      />,
    );

    await waitFor(() => expect(screen.queryByText('Загрузка панорамы…')).not.toBeInTheDocument());
    expect(screen.getByRole('img', { name: 'Панорамный обзор магазина МАГНИТ' })).toBeInTheDocument();

    const nextOnClose = vi.fn();
    rerender(
      <StorePanoramaModal
        open
        title="МАГНИТ"
        imageUrl="/uploads/panorama.jpg"
        onClose={nextOnClose}
      />,
    );

    expect(screen.queryByText('Загрузка панорамы…')).not.toBeInTheDocument();
    screen.getByRole('button', { name: 'Закрыть панораму' }).click();
    expect(onClose).not.toHaveBeenCalled();
    expect(nextOnClose).toHaveBeenCalledOnce();
  });
});
