import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { FloorControls, MallMapHeader } from './MallMapChrome';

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
