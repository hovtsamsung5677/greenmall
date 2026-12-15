import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it } from 'vitest';
import type { HeaderBanner } from '@api/headerBanners';
import HeaderAdvertisement from './HeaderAdvertisement';

it('prefers campaign media, then the demo video, then the static fallback', () => {
  const banner: HeaderBanner = {
    id: 'sample', title: 'GreenMall', linkUrl: 'https://example.org', subtitle: null,
    asset: { id: 'file', filename: 'spot.mp4', url: '/spot.mp4', mimeType: 'video/mp4' },
    targetStore: null, isActive: true, sortOrder: 0, placement: 'HEADER',
    createdAt: '', updatedAt: '',
  };
  const { container, rerender } = render(<HeaderAdvertisement banner={banner} />);
  const video = () => container.querySelector('video')!;
  expect(screen.getByRole('link')).toHaveAttribute('href', banner.linkUrl);
  expect(video().src).toContain('/spot.mp4');
  expect(video().muted && video().autoplay && video().loop && video().playsInline).toBe(true);
  fireEvent.error(video());
  expect(video().src).toContain('/greenmall-banner.mp4');
  expect(screen.queryByRole('link')).toBeNull();
  fireEvent.error(video());
  expect(container.querySelector('svg')).toBeTruthy();
  rerender(<HeaderAdvertisement banner={{ ...banner, asset: {
    id: 'photo', filename: 'sale.jpg', url: '/sale.jpg', mimeType: 'image/jpeg',
  } }} />);
  expect(container.querySelector('img')?.src).toContain('/sale.jpg');
});

it('replaces a failed campaign image and removes its link', () => {
  const banner = {title:'Campaign',linkUrl:'https://example.com',asset:{url:'/missing.png'}} as HeaderBanner;
  const {container,rerender}=render(<HeaderAdvertisement banner={banner} />);
  const initial=container.querySelector('img')!;
  fireEvent.error(initial);
  expect(container.querySelector('a')).toBeNull();
  fireEvent.error(container.querySelector('video')!);
  expect(container.querySelector('image')?.getAttribute('href')).toContain('greenmall-banner-wide');
  expect(container.querySelector('svg')?.getAttribute('preserveAspectRatio')).toBe('xMidYMid meet');
  rerender(<HeaderAdvertisement banner={{...banner,asset:{...banner.asset!,url:'/new.png'}}} />);
  expect(container.querySelector('a')).not.toBeNull();
  expect(container.querySelector('img')?.src).toContain('/new.png');
});
