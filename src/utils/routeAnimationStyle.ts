export const ROUTE_ANIMATION_STYLES = [
  'lights',
  'snowfall',
  'sleigh-trail',
] as const;

export type RouteAnimationStyle = (typeof ROUTE_ANIMATION_STYLES)[number];

export const ROUTE_ANIMATION_LABELS: Record<
  RouteAnimationStyle,
  { ru: string; en: string; tt: string }
> = {
  lights: { ru: 'Гирлянда', en: 'Festive lights', tt: 'Гирлянда' },
  snowfall: { ru: 'Снегопад', en: 'Snowfall', tt: 'Кар яву' },
  'sleigh-trail': { ru: 'След саней', en: 'Sleigh trail', tt: 'Чана эзе' },
};

const STORAGE_KEY = 'greenmall-route-animation-style';

export function isRouteAnimationStyle(value: unknown): value is RouteAnimationStyle {
  return ROUTE_ANIMATION_STYLES.includes(value as RouteAnimationStyle);
}

export function loadRouteAnimationStyle(): RouteAnimationStyle {
  if (typeof window === 'undefined') return 'lights';
  const stored = window.localStorage.getItem(STORAGE_KEY);
  return isRouteAnimationStyle(stored) ? stored : 'lights';
}

export function saveRouteAnimationStyle(style: RouteAnimationStyle): void {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(STORAGE_KEY, style);
}
