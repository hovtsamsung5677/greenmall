import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { FloorControls, MallMapHeader, ZoomControls } from './MallMapChrome';

describe('MallMapHeader', () => {
  it('opens search from the mobile header button', () => {
    const onOpenSearch = vi.fn();
    render(
      <MallMapHeader
        lang="ru"
        onLangChange={vi.fn()}
        onOpenSearch={onOpenSearch}
        now={new Date('2026-12-09T10:00:00')}
        banner={null}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Поиск и категории' }));
    expect(onOpenSearch).toHaveBeenCalledOnce();
  });
});

it('labels the basement as zero while selecting the original floor', () => {
  const change = vi.fn();
  render(<FloorControls floors={[-1, 1]} activeFloor={1} onFloorChange={change} />);
  fireEvent.click(screen.getByRole('button', { name: '0' }));
  expect(change).toHaveBeenCalledWith(-1);
});

it('resets the map view from zoom controls', () => {
  const reset = vi.fn();
  render(
    <ZoomControls
      lang="ru"
      onZoomIn={vi.fn()}
      onZoomOut={vi.fn()}
      onResetView={reset}
      onShare={vi.fn()}
      shareLoading={false}
      hasRoute={false}
    />,
  );
  fireEvent.click(screen.getByRole('button', { name: 'Сбросить вид' }));
  expect(reset).toHaveBeenCalledOnce();
});
