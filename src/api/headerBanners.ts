import { apiGet, apiDelete, apiPatch, apiPost, type AdminUser } from './client';
import { publicApiGet } from './client';

export interface HeaderBanner {
  id: string;
  title: string;
  subtitle: string | null;
  linkUrl: string | null;
  asset: {
    id: string;
    filename: string;
    url: string;
    mimeType: string | null;
  } | null;
  targetStore: {
    id: string;
    name: string;
    slug: string;
  } | null;
  isActive: boolean;
  sortOrder: number;
  placement: string;
  createdAt: string;
  updatedAt: string;
  deletedAt?: string | null;
}

export async function fetchAdminHeaderBanners(
  page = 1,
  limit = 20,
  onlyActive = false,
): Promise<{ items: HeaderBanner[]; total: number }> {
  return apiGet<{ items: HeaderBanner[]; total: number }>(
    `/admin/header-banners?page=${page}&limit=${limit}${onlyActive ? '&isActive=true' : ''}`,
  );
}

export async function fetchActiveHeaderBanner(signal?: AbortSignal): Promise<HeaderBanner> {
  return publicApiGet<HeaderBanner>('/public/header-banners/active', signal);
}

export async function createHeaderBanner(
  dto: {
    title: string;
    subtitle?: string | null;
    linkUrl?: string | null;
    assetId?: string | null;
    targetStoreId?: string | null;
    isActive?: boolean;
    sortOrder?: number;
  },
): Promise<HeaderBanner> {
  return apiPost<HeaderBanner>('/admin/header-banners', dto);
}

export async function updateHeaderBanner(
  id: string,
  dto: {
    title?: string;
    subtitle?: string | null;
    linkUrl?: string | null;
    assetId?: string | null;
    targetStoreId?: string | null;
    isActive?: boolean;
    sortOrder?: number;
  },
): Promise<HeaderBanner> {
  return apiPatch<HeaderBanner>(`/admin/header-banners/${id}`, dto);
}

export async function deleteHeaderBanner(id: string): Promise<HeaderBanner> {
  return apiDelete<HeaderBanner>(`/admin/header-banners/${id}`);
}

export function isBannerVideo(asset: { mimeType?: string | null; url: string }): boolean {
  return asset.mimeType?.startsWith('video/') || /\.(mp4|webm|m4v)(?:[?#]|$)/i.test(asset.url);
}
