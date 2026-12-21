import type { Lang } from './lang';
import { API_ORIGIN } from '../api/env';

export function floorLabel(number?: number) {
  return number === -1 ? 0 : number;
}

export function getLocalFloorModelUrl(floorNumber: number): string | null {
  if (!Number.isInteger(floorNumber)) return null;
  const normalized = floorNumber < 0 ? 0 : floorNumber;
  return `/floors/${normalized}_floor.glb`;
}

export function resolveModelUrl(
  floorNumber: number | null | undefined,
  assetUrl: string | null,
): string | null {
  if (floorNumber == null || floorNumber < 0) {
    return getLocalFloorModelUrl(0);
  }

  const local = getLocalFloorModelUrl(floorNumber);
  if (!local) return assetUrl;
  if (assetUrl) {
    return assetUrl.startsWith('http')
      ? assetUrl
      : `${API_ORIGIN}${assetUrl}`;
  }
  return local;
}

export function floorTransferTitle(from: number, to: number, lang: Lang) {
  const up = to > from;
  const floor = floorLabel(to);
  if (lang === 'en') return `${up ? 'Going up' : 'Going down'} to floor ${floor}`;
  if (lang === 'tt') return `${up ? '↑ Югарыга' : '↓ Аска'} · ${floor} кат`;
  return `${up ? 'Подъём' : 'Спуск'} на ${floor}-й этаж`;
}
