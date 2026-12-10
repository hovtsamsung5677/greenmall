import type { RouteAnimationStyle } from '@utils/routeAnimationStyle';
import {
  ROUTE_ANIMATION_LABELS,
  ROUTE_ANIMATION_STYLES,
} from '@utils/routeAnimationStyle';
import styles from '@styles/MallMap.module.css';

export function RouteAnimationPicker({
  value,
  lang,
  onChange,
}: {
  value: RouteAnimationStyle;
  lang: 'ru' | 'en';
  onChange: (style: RouteAnimationStyle) => void;
}) {
  return (
    <label className={styles.routeAnimationPicker}>
      <span aria-hidden="true" className={styles.routeAnimationSparkle}>❄</span>
      <span className={styles.routeAnimationTitle}>
        {lang === 'en' ? 'Holiday route' : 'Новогодний маршрут'}
      </span>
      <select
        value={value}
        onChange={(event) => onChange(event.target.value as RouteAnimationStyle)}
        aria-label={lang === 'en' ? 'Route animation' : 'Анимация маршрута'}
      >
        {ROUTE_ANIMATION_STYLES.map((style) => (
          <option key={style} value={style}>
            {ROUTE_ANIMATION_LABELS[style][lang]}
          </option>
        ))}
      </select>
    </label>
  );
}
