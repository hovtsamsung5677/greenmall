import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { MobileMapActions, type MobileMapActionsProps } from './MobileMapActions';

const defaults: MobileMapActionsProps = {
  lang: 'ru',
  onOpenRouteBuilder: vi.fn(),
  onShare: vi.fn(),
  canShare: false,
  shareLoading: false,
};

describe('MobileMapActions', () => {
  it('opens the route builder from the quick route button', () => {
    const onOpenRouteBuilder = vi.fn();
    render(<MobileMapActions {...defaults} onOpenRouteBuilder={onOpenRouteBuilder} />);

    fireEvent.click(screen.getByRole('button', { name: 'Маршрут' }));
    expect(onOpenRouteBuilder).toHaveBeenCalledOnce();
  });

  it('does not render a menu button or dialog any more', () => {
    render(<MobileMapActions {...defaults} />);

    expect(screen.queryByRole('button', { name: 'Меню карты' })).not.toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('shows the share action only when a route can be shared', () => {
    const { rerender } = render(<MobileMapActions {...defaults} />);
    expect(screen.queryByRole('button', { name: 'Поделиться маршрутом' })).not.toBeInTheDocument();

    rerender(<MobileMapActions {...defaults} canShare />);
    expect(screen.getByRole('button', { name: 'Поделиться маршрутом' })).toBeVisible();
  });

  it('runs the share action and disables the button while preparing the link', () => {
    const onShare = vi.fn();
    const { rerender } = render(
      <MobileMapActions {...defaults} canShare onShare={onShare} />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Поделиться маршрутом' }));
    expect(onShare).toHaveBeenCalledOnce();

    rerender(<MobileMapActions {...defaults} canShare shareLoading onShare={onShare} />);
    expect(screen.getByRole('button', { name: 'Готовим ссылку…' })).toBeDisabled();
  });
});
