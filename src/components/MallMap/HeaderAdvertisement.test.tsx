import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it } from 'vitest';
import type { HeaderBanner } from '@api/headerBanners';
import HeaderAdvertisement from './HeaderAdvertisement';

const banner: HeaderBanner = {
  id: 'sample', title: 'GreenMall', linkUrl: 'https://example.org', subtitle: null,
  asset: { id: 'file', filename: 'spot.mp4', url: '/spot.mp4', mimeType: 'video/mp4' },
  targetStore: null, isActive: true, sortOrder: 0, placement: 'HEADER',
  createdAt: '', updatedAt: '',
};

it('renders nothing when there is no active banner', () => {
  const { container } = render(<HeaderAdvertisement banner={null} />);
  expect(container.firstChild).toBeNull();
});

it('renders campaign video with a link when the banner has both', () => {
  const { container } = render(<HeaderAdvertisement banner={banner} />);
  const video = container.querySelector('video')!;
  expect(screen.getByRole('link')).toHaveAttribute('href', banner.linkUrl);
  expect(video.src).toContain('/spot.mp4');
  expect(video.muted && video.autoplay && video.loop && video.playsInline).toBe(true);
});

it('renders a campaign image without a link when linkUrl is empty', () => {
  const { container } = render(
    <HeaderAdvertisement
      banner={{
        ...banner,
        linkUrl: null,
        asset: { id: 'photo', filename: 'sale.jpg', url: '/sale.jpg', mimeType: 'image/jpeg' },
      }}
    />,
  );
  expect(screen.queryByRole('link')).toBeNull();
  expect(container.querySelector('img')?.src).toContain('/sale.jpg');
});

it('hides the banner instead of showing a placeholder when media fails', () => {
  const { container, rerender } = render(<HeaderAdvertisement banner={banner} />);
  fireEvent.error(container.querySelector('video')!);

  expect(container.firstChild).toBeNull();
  expect(screen.queryByRole('link')).toBeNull();

  rerender(
    <HeaderAdvertisement
      banner={{
        ...banner,
        asset: { ...banner.asset!, url: '/new.png', mimeType: 'image/png' },
      }}
    />,
  );
  expect(container.querySelector('a')).not.toBeNull();
  expect(container.querySelector('img')?.src).toContain('/new.png');
});

it('renders nothing when the banner has no media asset', () => {
  const { container } = render(<HeaderAdvertisement banner={{ ...banner, asset: null }} />);
  expect(container.firstChild).toBeNull();
});
