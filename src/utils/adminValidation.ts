export const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const CTA_URL_PATTERN = /^(\/|https?:\/\/)/i;

export function isValidOptionalEmail(value: string): boolean {
  const trimmed = value.trim();
  return trimmed === '' || EMAIL_PATTERN.test(trimmed);
}

export function isValidOptionalCtaUrl(value: string): boolean {
  const trimmed = value.trim();
  return trimmed === '' || CTA_URL_PATTERN.test(trimmed);
}

/**
 * Разбирает поле «Порядок» в целое число в диапазоне 0..1_000_000.
 * Возвращает null, если значение пустое, дробное, отрицательное или слишком большое.
 */
export function parseSortOrderInput(
  value: string | number,
  max = 1_000_000,
): number | null {
  const raw = typeof value === 'number' ? String(value) : value.trim();
  if (!/^\d+$/.test(raw)) return null;
  const parsed = Number(raw);
  return Number.isInteger(parsed) && parsed >= 0 && parsed <= max ? parsed : null;
}

/**
 * Разбирает необязательное поле «Порядок»: пустая строка означает 0.
 * Возвращает null для некорректных значений.
 */
export function parseOptionalSortOrder(value: string | number): number | null {
  const raw = typeof value === 'number' ? String(value) : value.trim();
  if (raw === '') return 0;
  return parseSortOrderInput(raw);
}

/** Преобразует ISO-строку в значение для `<input type="datetime-local">` в локальном времени. */
export function isoToLocalDateTimeInput(iso: string | null | undefined): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const pad = (part: number) => String(part).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(
    date.getHours(),
  )}:${pad(date.getMinutes())}`;
}

/** Преобразует значение из `<input type="datetime-local">` (локальное время) в ISO UTC. */
export function localDateTimeInputToIso(value: string): string | null {
  if (!value.trim()) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return date.toISOString();
}

export function maxLengthError(value: string, max: number, fieldLabel: string): string | null {
  return value.length > max
    ? `${fieldLabel}: не более ${max} символов (сейчас ${value.length})`
    : null;
}

const CYRILLIC_SLUG_MAP: Record<string, string> = {
  а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'e', ж: 'zh', з: 'z',
  и: 'i', й: 'y', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r',
  с: 's', т: 't', у: 'u', ф: 'f', х: 'h', ц: 'ts', ч: 'ch', ш: 'sh', щ: 'sch',
  ъ: '', ы: 'y', ь: '', э: 'e', ю: 'yu', я: 'ya',
};

/** Генерирует URL-safe slug из произвольного названия (включая кириллицу). */
export function slugify(value: string): string {
  return value
    .toLowerCase()
    .split('')
    .map((char) => CYRILLIC_SLUG_MAP[char] ?? char)
    .join('')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .replace(/-{2,}/g, '-');
}

/**
 * Нормализует сайт: пустая строка → '', адрес без схемы получает https://.
 * Возвращает null, если адрес некорректен.
 */
export function normalizeWebsite(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) return '';
  if (/\s/.test(trimmed)) return null;
  const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const url = new URL(candidate);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
    if (!url.hostname || (!url.hostname.includes('.') && url.hostname !== 'localhost')) {
      return null;
    }
    return candidate;
  } catch {
    return null;
  }
}

export type FieldErrors = Record<string, string>;

/** Переводит фокус на первое неверное поле (если оно есть в DOM). */
export function focusFirstInvalidField(errors: FieldErrors): void {
  const fields = Object.keys(errors);
  if (fields.length === 0) return;
  const focus = () => {
    for (const field of fields) {
      const element = document.querySelector<HTMLElement>(`[name="${field}"]`);
      if (element && !(element as HTMLInputElement).disabled) {
        element.scrollIntoView?.({ block: 'center' });
        element.focus();
        return;
      }
    }
  };
  if (typeof requestAnimationFrame === 'function') {
    requestAnimationFrame(focus);
  } else {
    focus();
  }
}
