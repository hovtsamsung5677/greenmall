import axios, { type AxiosResponse } from 'axios';
import {
  ApiError,
  apiDelete,
  apiGet,
  apiPatch,
  apiPost,
  getAccessToken,
  toApiError,
} from './client';
import { API_BASE_URL } from './env';

export interface BackupSettings {
  autoEnabled: boolean;
  scheduleTime: string;
  timezone: string;
  retentionDays: number;
}

export interface BackupRunRecord {
  at: string;
  success: boolean;
  filename: string | null;
  size: number | null;
  durationMs: number;
  trigger: 'auto' | 'manual';
  error: string | null;
}

export interface BackupInfo {
  databaseBackupAvailable: boolean;
  pgDumpVersion: string | null;
  uploadsIncluded: boolean;
  backupDir: string;
  settings: BackupSettings;
  lastRun: BackupRunRecord | null;
  nextRunAt: string | null;
}

export interface StoredBackup {
  filename: string;
  size: number;
  createdAt: string;
  kind: 'database' | 'full';
}

export type BackupKind = 'database' | 'full';

export const BACKUP_INFO_KEY = ['admin', 'backups', 'info'] as const;
export const STORED_BACKUPS_KEY = ['admin', 'backups', 'stored'] as const;

export function fetchBackupInfo(): Promise<BackupInfo> {
  return apiGet<BackupInfo>('/admin/backups/info');
}

export function fetchStoredBackups(): Promise<StoredBackup[]> {
  return apiGet<StoredBackup[]>('/admin/backups/stored');
}

export function updateBackupSettings(
  input: Partial<Pick<BackupSettings, 'autoEnabled' | 'scheduleTime' | 'retentionDays'>>,
): Promise<BackupInfo> {
  return apiPatch<BackupInfo>('/admin/backups/settings', input);
}

export function runBackupNow(kind: BackupKind = 'full'): Promise<StoredBackup> {
  return apiPost<StoredBackup>('/admin/backups/run', { kind });
}

export function deleteStoredBackup(filename: string): Promise<{ success: boolean }> {
  return apiDelete<{ success: boolean }>(`/admin/backups/stored/${encodeURIComponent(filename)}`);
}

function defaultFilename(kind: BackupKind): string {
  return kind === 'database' ? 'greenmall_database.sql' : 'greenmall_backup.tar.gz';
}

async function parseErrorBlobMessage(data: unknown): Promise<string | null> {
  if (!(data instanceof Blob)) return null;
  try {
    const text = await data.text();
    const parsed = JSON.parse(text) as { message?: unknown };
    if (typeof parsed.message === 'string' && parsed.message.trim()) {
      return parsed.message;
    }
    if (Array.isArray(parsed.message)) {
      const joined = parsed.message.filter((item) => typeof item === 'string').join('. ');
      if (joined) return joined;
    }
  } catch {
    // Response body is not JSON.
  }
  return null;
}

async function downloadFromEndpoint(endpoint: string, fallbackFilename: string): Promise<void> {
  const token = getAccessToken();
  let response: AxiosResponse<Blob>;
  try {
    response = await axios.get<Blob>(`${API_BASE_URL}${endpoint}`, {
      responseType: 'blob',
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
  } catch (error) {
    if (axios.isAxiosError(error) && error.response?.data) {
      const message = await parseErrorBlobMessage(error.response.data);
      if (message) {
        throw new ApiError(message, { status: error.response.status });
      }
    }
    throw toApiError(error);
  }

  const disposition = response.headers['content-disposition'];
  let filename = fallbackFilename;
  if (typeof disposition === 'string') {
    const encodedMatch = disposition.match(/filename\*=UTF-8''([^;]+)/i);
    if (encodedMatch && encodedMatch[1]) {
      filename = decodeURIComponent(encodedMatch[1]);
    } else {
      const match = disposition.match(/filename="([^"]+)"/);
      if (match && match[1]) filename = match[1];
    }
  }

  const url = URL.createObjectURL(response.data);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export async function downloadBackup(kind: BackupKind): Promise<void> {
  const endpoint = kind === 'database' ? '/admin/backups/database' : '/admin/backups/full';
  await downloadFromEndpoint(endpoint, defaultFilename(kind));
}

export async function downloadStoredBackup(filename: string): Promise<void> {
  await downloadFromEndpoint(
    `/admin/backups/stored/${encodeURIComponent(filename)}`,
    filename,
  );
}
