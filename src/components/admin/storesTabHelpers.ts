import type { ApiStore } from '@api/types';

export type DayKey = 'mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat' | 'sun';
export type DayHours = { open: boolean; from: string; to: string };
export type WorkingHoursForm = Record<DayKey, DayHours>;

export const WEEK_DAYS: { key: DayKey; label: string }[] = [
  { key: 'mon', label: 'Понедельник' },
  { key: 'tue', label: 'Вторник' },
  { key: 'wed', label: 'Среда' },
  { key: 'thu', label: 'Четверг' },
  { key: 'fri', label: 'Пятница' },
  { key: 'sat', label: 'Суббота' },
  { key: 'sun', label: 'Воскресенье' },
];

export type AdminStoreForm = {
  name: string;
  slug: string;
  tenantId: string;
  categoryId: string;
  floorId: string;
  description: string;
  roomNumber: string;
  phone: string;
  email: string;
  website: string;
  workingHours: WorkingHoursForm;
  searchKeywords: string;
  logoAssetId: string;
  coverAssetId: string;
  panoramaAssetId: string;
  mapX: string;
  mapY: string;
  isActive: boolean;
  isVisible: boolean;
};

export function emptyWorkingHours(): WorkingHoursForm {
  return {
    mon: { open: true, from: '10:00', to: '22:00' },
    tue: { open: true, from: '10:00', to: '22:00' },
    wed: { open: true, from: '10:00', to: '22:00' },
    thu: { open: true, from: '10:00', to: '22:00' },
    fri: { open: true, from: '10:00', to: '22:00' },
    sat: { open: true, from: '10:00', to: '22:00' },
    sun: { open: true, from: '10:00', to: '22:00' },
  };
}

export function parseWorkingHours(value: unknown): WorkingHoursForm {
  let raw: unknown = value;
  if (typeof raw === 'string') {
    try {
      raw = JSON.parse(raw);
    } catch {
      raw = null;
    }
  }

  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    const obj = raw as Record<string, unknown>;
    const hasAnyDay = WEEK_DAYS.some((day) => day.key in obj);

    if (hasAnyDay) {
      const defaults = emptyWorkingHours();
      const result = {} as WorkingHoursForm;
      for (const day of WEEK_DAYS) {
        const fallback = defaults[day.key];
        const entry = obj[day.key];
        if (entry !== null && typeof entry === 'object' && !Array.isArray(entry)) {
          const e = entry as Record<string, unknown>;
          const from = typeof e.from === 'string' ? e.from : typeof e.start === 'string' ? e.start : '';
          const to = typeof e.to === 'string' ? e.to : typeof e.end === 'string' ? e.end : '';
          result[day.key] =
            from && to
              ? { open: true, from, to }
              : { open: false, from: fallback.from, to: fallback.to };
        } else {
          result[day.key] = { open: false, from: fallback.from, to: fallback.to };
        }
      }
      return result;
    }
  }

  return emptyWorkingHours();
}

export function serializeWorkingHours(form: WorkingHoursForm): Record<string, { start: string; end: string }> | undefined {
  const out: Record<string, { start: string; end: string }> = {};
  for (const day of WEEK_DAYS) {
    const d = form[day.key];
    if (d.open && d.from && d.to) {
      out[day.key] = { start: d.from, end: d.to };
    }
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

export function formatWorkingHoursFromForm(form: WorkingHoursForm): string {
  const openDays = WEEK_DAYS.filter((d) => form[d.key].open && form[d.key].from && form[d.key].to);
  if (openDays.length === 0) return '';
  const first = openDays[0];
  const last = openDays[openDays.length - 1];
  const short: Record<DayKey, string> = {
    mon: 'Пн', tue: 'Вт', wed: 'Ср', thu: 'Чт', fri: 'Пт', sat: 'Сб', sun: 'Вс',
  };
  const range = first.key === last.key ? short[first.key] : `${short[first.key]}-${short[last.key]}`;
  return `${range}: ${form[first.key].from}-${form[first.key].to}`;
}

export function storeToForm(store: ApiStore): AdminStoreForm {
  return {
    name: store.name,
    slug: store.slug,
    tenantId: store.tenant?.id ?? '',
    categoryId: store.category?.id ?? '',
    floorId: store.floorId ?? '',
    description: store.description ?? '',
    roomNumber: store.roomNumber ?? '',
    phone: store.phone ?? '',
    email: store.email ?? '',
    website: store.website ?? '',
    workingHours: parseWorkingHours(store.workingHours),
    searchKeywords: store.searchKeywords ?? '',
    logoAssetId: store.logoAsset?.id ?? '',
    coverAssetId: store.coverAsset?.id ?? '',
    panoramaAssetId: store.panoramaAsset?.id ?? '',
    mapX: store.mapX != null ? String(store.mapX) : '',
    mapY: store.mapY != null ? String(store.mapY) : '',
    isActive: store.isActive,
    isVisible: store.isVisible,
  };
}

export function createEmptyStoreForm(): AdminStoreForm {
  return {
    name: '',
    slug: '',
    tenantId: '',
    categoryId: '',
    floorId: '',
    description: '',
    roomNumber: '',
    phone: '',
    email: '',
    website: '',
    workingHours: emptyWorkingHours(),
    searchKeywords: '',
    logoAssetId: '',
    coverAssetId: '',
    panoramaAssetId: '',
    mapX: '',
    mapY: '',
    isActive: true,
    isVisible: true,
  };
}
