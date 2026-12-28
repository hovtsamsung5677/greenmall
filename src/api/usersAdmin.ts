import { apiDelete, apiGet, apiPost } from './client';

export interface AdminRole {
  id: string;
  name: string;
  description: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AdminUserRecord {
  id: string;
  email: string;
  fullName: string | null;
  phone: string | null;
  isActive: boolean;
  role: Pick<AdminRole, 'id' | 'name' | 'description'>;
  lastLoginAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CreateAdminUserInput {
  email: string;
  password: string;
  fullName?: string;
  phone?: string;
  roleId: string;
  isActive?: boolean;
}

export const ROLE_LABELS: Record<string, string> = {
  SUPER_ADMIN: 'Супер-администратор',
  MALL_ADMIN: 'Администратор ТЦ',
  CONTENT_MANAGER: 'Контент-менеджер',
  ADS_MANAGER: 'Менеджер рекламы',
  ANALYTICS_VIEWER: 'Аналитик (только просмотр)',
};

export function roleLabel(roleName: string): string {
  return ROLE_LABELS[roleName] ?? roleName;
}

export function fetchAdminUsers(): Promise<AdminUserRecord[]> {
  return apiGet<AdminUserRecord[]>('/admin/users');
}

export function fetchAdminRoles(): Promise<AdminRole[]> {
  return apiGet<AdminRole[]>('/admin/roles');
}

export function createAdminUser(input: CreateAdminUserInput): Promise<AdminUserRecord> {
  return apiPost<AdminUserRecord>('/admin/users', input);
}

export function deleteAdminUser(id: string): Promise<AdminUserRecord> {
  return apiDelete<AdminUserRecord>(`/admin/users/${encodeURIComponent(id)}`);
}
