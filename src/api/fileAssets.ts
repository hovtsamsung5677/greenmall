import axios from 'axios';
import { API_ORIGIN } from './env';
import {
  apiGet,
  apiPost,
  apiPatch,
  apiDelete,
  getAccessToken,
  toApiError,
} from './client';
import type { ApiFileAsset } from './types';

export interface CreateFileAssetInput {
  filename: string;
  url: string;
  originalName?: string | null;
  mimeType?: string | null;
  size?: number | null;
  path?: string | null;
  provider?: string | null;
  kind?: string;
  metadata?: Record<string, unknown> | null;
}

export interface UpdateFileAssetInput {
  filename?: string;
  url?: string;
  originalName?: string | null;
  mimeType?: string | null;
  size?: number | null;
  path?: string | null;
  provider?: string | null;
  kind?: string;
  metadata?: Record<string, unknown> | null;
  isActive?: boolean;
}

const LOOPBACK_ASSET_URL = /^https?:\/\/(?:localhost|127\.0\.0\.1|0\.0\.0\.0)(?::\d+)?(\/.*)$/i;

/**
 * Приводит URL ассета к рабочему виду на текущем устройстве.
 * Старые загрузки могли сохраниться как http://localhost:3000/uploads/... —
 * на телефоне или другом компьютере такой адрес ведёт на само устройство.
 * Поэтому loopback-адрес превращаем в путь /uploads/... и при необходимости
 * добавляем актуальный origin API.
 */
export function resolveAssetUrl(url: string | null | undefined): string {
  const trimmed = url?.trim();
  if (!trimmed) return '';
  const loopbackMatch = LOOPBACK_ASSET_URL.exec(trimmed);
  const path = loopbackMatch ? loopbackMatch[1] : trimmed;
  if (!path.startsWith('/')) return path;
  return `${API_ORIGIN}${path}`;
}

export function fetchFileAssets(): Promise<ApiFileAsset[]> {
  return apiGet<ApiFileAsset[]>('/admin/file-assets');
}

export function fetchFileAsset(id: string): Promise<ApiFileAsset> {
  return apiGet<ApiFileAsset>(`/admin/file-assets/${id}`);
}

export function createFileAsset(dto: CreateFileAssetInput): Promise<ApiFileAsset> {
  return apiPost<ApiFileAsset>('/admin/file-assets', dto);
}

export async function uploadFileAsset(file: File, kind?: string): Promise<ApiFileAsset> {
  const form = new FormData();
  form.append('file', file);
  if (kind) {
    form.append('kind', kind);
  }

  const token = getAccessToken();
  const baseUrl = (import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:3000/api').replace(/\/$/, '');
  const origin = baseUrl.replace(/\/api$/, '');

  try {
    const response = await axios.post<ApiFileAsset>(`${baseUrl}/admin/file-assets/upload`, form, {
      headers: {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
    });
    const asset = response.data;
    if (asset.url && asset.url.startsWith('/')) {
      asset.url = `${origin}${asset.url}`;
    }
    return asset;
  } catch (error) {
    throw toApiError(error);
  }
}

export function updateFileAsset(id: string, dto: UpdateFileAssetInput): Promise<ApiFileAsset> {
  return apiPatch<ApiFileAsset>(`/admin/file-assets/${id}`, dto);
}

export function deleteFileAsset(id: string): Promise<ApiFileAsset> {
  return apiDelete<ApiFileAsset>(`/admin/file-assets/${id}`);
}
