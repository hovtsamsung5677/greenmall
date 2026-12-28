import axios from 'axios';
import { API_BASE_URL as BASE_URL } from './env';

const httpClient = axios.create({
  baseURL: BASE_URL,
  headers: { Accept: 'application/json' },
});

export const AUTH_EXPIRED_EVENT = 'greenmall:auth-expired';

interface ApiErrorPayload {
  message?: string | string[];
  error?: string;
  code?: string;
}

export class ApiError extends Error {
  readonly status: number | null;
  readonly code: string | null;
  readonly details: unknown;

  constructor(
    message: string,
    options: {
      status?: number | null;
      code?: string | null;
      details?: unknown;
      cause?: unknown;
    } = {},
  ) {
    super(message, { cause: options.cause });
    this.name = 'ApiError';
    this.status = options.status ?? null;
    this.code = options.code ?? null;
    this.details = options.details;
  }
}

const BACKEND_MESSAGE_TRANSLATIONS: Record<string, string> = {
  'Category not found': 'Категория не найдена',
  'Category slug already exists': 'Категория с таким slug уже существует',
  'Store not found': 'Магазин не найден',
  'Store slug already exists': 'Магазин с таким slug уже существует',
  'Tenant not found': 'Арендатор не найден',
  'An active store requires an active tenant':
    'Для активного магазина нужен активный арендатор',
  'Floor not found': 'Этаж не найден',
  'Header banner not found': 'Баннер не найден',
  'No active header banner': 'Нет активного баннера',
  'Active header banner requires an image or video':
    'Для активного баннера загрузите изображение или видео',
  'Target store not found': 'Выбранный магазин не найден',
  'Referenced file asset no longer exists': 'Выбранный файл больше не существует',
  'Promotion not found': 'Акция не найдена',
  'Promotion slug already exists': 'Акция с таким slug уже существует',
  'Active promotion requires storeId':
    'Для активной акции выберите магазин',
  'Active promotion requires tenantId':
    'Для активной акции нужен арендатор (выберите магазин с арендатором)',
  'Active promotion requires an active and visible store':
    'Для активной акции нужен активный и видимый магазин',
  'Active promotion requires an active tenant':
    'Для активной акции нужен активный арендатор',
  'tenantId must match the tenantId of the selected store':
    'Арендатор акции должен совпадать с арендатором выбранного магазина',
  'Image asset not found': 'Изображение не найдено',
  'Image asset must be active': 'Изображение недоступно (неактивно)',
  'Image asset must have kind IMAGE': 'Выбранный файл не является изображением',
  'Invalid date value': 'Некорректная дата',
  'startsAt must be earlier than endsAt':
    'Дата начала акции должна быть раньше даты окончания',
  'A referenced promotion entity no longer exists':
    'Связанная запись акции больше не существует',
  'Invalid promotion date range': 'Некорректный диапазон дат акции',
  'Non-admin users cannot specify tenantId; it is derived from the store':
    'Указывать арендатора может только супер-администратор',
  'Non-admin users cannot specify tenantId; it is derived from the store context':
    'Указывать арендатора может только супер-администратор',
  'Tenant logo asset not found or inactive':
    'Логотип арендатора не найден или недоступен',
  'Store logo asset not found or inactive':
    'Логотип магазина не найден или недоступен',
  'Store cover asset not found or inactive':
    'Обложка магазина не найдена или недоступна',
  'Store panorama asset not found or inactive':
    'Панорама магазина не найдена или недоступна',
  'primaryMapObjectId must be included in mapObjectIds':
    'Основной объект карты должен входить в список привязанных объектов',
  'Route node not found': 'Точка маршрута не найдена',
  'Route node mapObjectId must be included in mapObjectIds':
    'Привязанная точка маршрута должна входить в список объектов карты',
  'Map object not found': 'Объект карты не найден',
  'Map object is already linked to another store':
    'Объект карты уже привязан к другому магазину',
  'Store and map objects must belong to the same floor':
    'Магазин и объекты карты должны находиться на одном этаже',
  'Route node must be linked through a selected map object':
    'Точка маршрута должна быть привязана через выбранный объект карты',
  'Route node and map object must belong to the same floor':
    'Точка маршрута и объект карты должны находиться на одном этаже',
  'Store and route nodes must belong to the same floor':
    'Магазин и точки маршрута должны находиться на одном этаже',
  'primaryRouteNodeId must reference a STORE_ANCHOR route node':
    'Основная точка маршрута должна быть якорем магазина',
  'Store tenant cannot be changed while non-deleted promotions exist. Delete, reassign, or otherwise handle the store promotions first.':
    'Нельзя сменить арендатора магазина, пока у него есть акции. Сначала удалите или переназначьте акции.',
  'Floor number already exists': 'Этаж с таким номером уже существует',
  'Floor map asset not found or inactive': 'Карта этажа не найдена или недоступна',
  'Floor model asset not found or inactive': 'Модель этажа не найдена или недоступна',
  'Floor texture not found': 'Текстура этажа не найдена',
  'Route edge already exists between these route nodes':
    'Ребро между этими точками маршрута уже существует',
  'Route edge must connect two different route nodes':
    'Ребро должно соединять две разные точки маршрута',
  'Route edge not found': 'Ребро маршрута не найдено',
  'From route node must belong to the selected floor':
    'Начальная точка должна находиться на выбранном этаже',
  'To route node must belong to the selected floor':
    'Конечная точка должна находиться на выбранном этаже',
  'From route node not found': 'Начальная точка маршрута не найдена',
  'To route node not found': 'Конечная точка маршрута не найдена',
  'Cannot deactivate route node because its Panel is active':
    'Нельзя деактивировать точку: к ней привязана активная панель',
  'Route node is already assigned to a Panel':
    'Точка маршрута уже привязана к панели',
  'Route not found for selected floor': 'Маршрут для выбранного этажа не найден',
  'Panel not found': 'Панель не найдена',
  'Panel is not active': 'Панель неактивна',
  'Map object and linked route nodes must belong to the same floor':
    'Объект карты и привязанные точки маршрута должны быть на одном этаже',
  'User with this email already exists': 'Пользователь с таким email уже существует',
  'User not found': 'Пользователь не найден',
  'Role not found': 'Роль не найдена',
  'You cannot delete your own account': 'Нельзя удалить собственную учётную запись',
  'Cannot remove the last active super administrator':
    'Нельзя удалить последнего активного супер-администратора',
  'You cannot deactivate or demote your own account':
    'Нельзя отключить или понизить собственную учётную запись',
  'Cannot deactivate or demote the last active super administrator':
    'Нельзя отключить или понизить последнего активного супер-администратора',
  'Invalid ISO 8601 date': 'Некорректная дата',
  'description must not exceed 5000 characters':
    'Описание не должно превышать 5000 символов',
  'sortOrder must be an integer between 0 and 1000000':
    'Порядок должен быть целым числом от 0 до 1 000 000',
  'File asset not found': 'Файл не найден',
  'File asset is not active': 'Файл недоступен (неактивен)',
  'Asset must be of kind IMAGE': 'Выбранный файл не является изображением',
  'Route node must be linked to a map object before linking it to a store':
    'Сначала привяжите точку маршрута к объекту карты, затем к магазину',
  'Store and map object must belong to the same floor':
    'Магазин и объект карты должны находиться на одном этаже',
  'primaryMapObjectId must reference a map object linked to the store':
    'Основной объект карты должен быть привязан к магазину',
  'primaryRouteNodeId must reference a route node linked to the store':
    'Основная точка маршрута должна быть привязана к магазину',
  'From route node not found on selected floor':
    'Начальная точка маршрута не найдена на выбранном этаже',
  'To route node not found on selected floor':
    'Конечная точка маршрута не найдена на выбранном этаже',
  'A referenced route edge entity no longer exists':
    'Связанное ребро маршрута больше не существует',
  'Referenced Floor or Route node not found':
    'Указанный этаж или точка маршрута не найдены',
  'Map object not found for selected floor':
    'Объект карты не найден на выбранном этаже',
  'Route node type must be PANEL':
    'Этот тип точки маршрута должен быть привязан к панели',
  'Panel not found for route node': 'Для точки маршрута не найдена панель',
  'Panel floorId must match route node floorId':
    'Этаж панели должен совпадать с этажом точки маршрута',
  'Route node update would make its active Panel configuration inconsistent':
    'Нельзя изменить точку маршрута: её активная панель станет некорректной',
  'floorId is required to create a map object':
    'Для создания объекта карты выберите этаж',
  'Invalid email or password': 'Неверный email или пароль',
};

function translateBackendMessage(message: string): string {
  const trimmed = message.trim();
  if (!trimmed) return trimmed;
  if (BACKEND_MESSAGE_TRANSLATIONS[trimmed]) {
    return BACKEND_MESSAGE_TRANSLATIONS[trimmed];
  }
  if (/[А-Яа-яЁё]/.test(trimmed)) return trimmed;
  if (/^[\x20-\x7E]+$/.test(trimmed)) {
    return 'Проверьте введённые данные и повторите попытку.';
  }
  return trimmed;
}

function extractPayloadMessage(data: unknown): string | null {
  if (!data || typeof data !== 'object') return null;
  const message = (data as ApiErrorPayload).message;
  if (Array.isArray(message)) {
    return message
      .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
      .map(translateBackendMessage)
      .join('. ');
  }
  return typeof message === 'string' && message.trim()
    ? translateBackendMessage(message)
    : null;
}

function userMessageForStatus(status: number, payloadMessage: string | null): string {
  if (status === 400 || status === 409 || status === 422) {
    return payloadMessage ?? 'Проверьте введённые данные и повторите попытку.';
  }
  if (status === 401) return 'Сессия истекла. Войдите в систему ещё раз.';
  if (status === 403) return 'У вас недостаточно прав для этого действия.';
  if (status === 404) return payloadMessage ?? 'Запрошенные данные не найдены.';
  if (status === 413) return 'Файл слишком большой.';
  if (status === 429) return 'Слишком много запросов. Попробуйте немного позже.';
  return 'Сервис временно недоступен. Попробуйте позже.';
}

export function toApiError(error: unknown): ApiError {
  if (error instanceof ApiError) return error;

  if (axios.isAxiosError(error)) {
    const status = error.response?.status ?? null;
    const details = error.response?.data;
    const payload = details && typeof details === 'object' ? (details as ApiErrorPayload) : null;
    const message = status
      ? userMessageForStatus(status, extractPayloadMessage(details))
      : 'Не удалось связаться с сервером. Проверьте подключение к сети.';

    return new ApiError(message, {
      status,
      code: typeof payload?.code === 'string' ? payload.code : null,
      details,
      cause: error,
    });
  }

  return new ApiError('Произошла непредвиденная ошибка. Попробуйте ещё раз.', {
    cause: error,
  });
}

export function getApiErrorMessage(error: unknown, fallback: string): string {
  return error instanceof ApiError ? error.message : fallback;
}

async function request<T>(
  path: string,
  options: Parameters<typeof axios.request>[0] = {},
  sendAuth = true,
): Promise<T> {
  const headers: Record<string, string> = {
    Accept: 'application/json',
    ...(options.headers as Record<string, string> ?? {}),
  };

  if (sendAuth) {
    const token = getAccessToken();
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }
  }

  try {
    const response = await httpClient.request<T>({
      ...options,
      url: path,
      headers,
    });
    return response.data;
  } catch (error) {
    if (sendAuth && axios.isAxiosError(error) && error.response?.status === 401) {
      clearAccessToken();
      window.dispatchEvent(new Event(AUTH_EXPIRED_EVENT));
    }
    throw toApiError(error);
  }
}

export async function apiGet<T>(path: string, signal?: AbortSignal): Promise<T> {
  return request<T>(path, { signal });
}

export async function publicApiGet<T>(path: string, signal?: AbortSignal): Promise<T> {
  return request<T>(path, { signal }, false);
}

export async function fetchCurrentUser(): Promise<AdminUser> {
  return request<AdminUser>('/auth/me');
}

export async function apiPost<T>(
  path: string,
  body: unknown,
  sendAuth = true,
): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };

  return request<T>(
    path,
    {
      method: 'POST',
      data: JSON.stringify(body),
      headers,
    },
    sendAuth,
  );
}

export async function publicApiPost<T>(path: string, body: unknown): Promise<T> {
  return apiPost<T>(path, body, false);
}

export async function apiPatch<T>(
  path: string,
  body: unknown,
  sendAuth = true,
): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };

  return request<T>(
    path,
    {
      method: 'PATCH',
      data: JSON.stringify(body),
      headers,
    },
    sendAuth,
  );
}

export async function apiDelete<T>(path: string): Promise<T> {
  return request<T>(path, {
    method: 'DELETE',
  });
}

export function getAccessToken(): string | null {
  try {
    const item = localStorage.getItem('greenmall_admin');
    if (!item) return null;
    const parsed = JSON.parse(item) as { accessToken?: string };
    return parsed.accessToken ?? null;
  } catch {
    return null;
  }
}

export function setAccessToken(accessToken: string): void {
  const existing = localStorage.getItem('greenmall_admin');
  const payload = existing ? JSON.parse(existing) : {};
  payload.accessToken = accessToken;
  localStorage.setItem('greenmall_admin', JSON.stringify(payload));
}

export function clearAccessToken(): void {
  localStorage.removeItem('greenmall_admin');
}

export interface AdminUser {
  id: string;
  email: string;
  fullName: string | null;
  role: string;
}

export interface LoginResponse {
  accessToken: string;
  user: AdminUser;
}
