import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { MallMapHeader } from './MallMapChrome';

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
