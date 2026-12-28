import { apiGet } from './client';

export interface AuditLogItem {
  id: string;
  createdAt: string;
  actorId: string | null;
  actorEmail: string | null;
  actorRole: string | null;
  action: string;
  entityType: string | null;
  entityId: string | null;
  method: string;
  path: string;
  statusCode: number | null;
  success: boolean;
  ip: string | null;
  userAgent: string | null;
  summary: string | null;
  metadata: unknown;
}

export interface AuditLogListResponse {
  items: AuditLogItem[];
  total: number;
  page: number;
  limit: number;
}

export interface AuditLogQuery {
  page?: number;
  limit?: number;
  actorEmail?: string;
  action?: string;
  entityType?: string;
  success?: boolean;
  from?: string;
  to?: string;
}

export const AUDIT_LOGS_KEY = ['admin', 'audit-logs'] as const;

export function fetchAuditLogs(query: AuditLogQuery = {}): Promise<AuditLogListResponse> {
  const params = new URLSearchParams();
  if (query.page) params.set('page', String(query.page));
  if (query.limit) params.set('limit', String(query.limit));
  if (query.actorEmail?.trim()) params.set('actorEmail', query.actorEmail.trim());
  if (query.action) params.set('action', query.action);
  if (query.entityType) params.set('entityType', query.entityType);
  if (query.success !== undefined) params.set('success', String(query.success));
  if (query.from) params.set('from', query.from);
  if (query.to) params.set('to', query.to);
  const search = params.toString();
  return apiGet<AuditLogListResponse>(`/admin/audit-logs${search ? `?${search}` : ''}`);
}
