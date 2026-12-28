import InfrastructureGlyph from '@components/MallMap/InfrastructureGlyph';
import type { InfrastructureIconType } from '@api/infrastructureIcons';
import type { ApiRouteDirection } from '@api/types';
import styles from '@styles/AdminPage.module.css';

/** Маркер существующей иконки инфраструктуры на плане в окне выбора позиции. */
export function PlanIconMarker({
  type,
  direction,
  name,
}: {
  type: InfrastructureIconType;
  direction?: ApiRouteDirection | null;
  name: string;
}) {
  return (
    <span className={styles.planIconMarker} title={name}>
      <InfrastructureGlyph type={type} direction={direction} />
    </span>
  );
}

/** Маркер существующего магазина на плане в окне выбора позиции. */
export function PlanStoreMarker({ name }: { name: string }) {
  return (
    <span className={styles.planStoreMarker} title={name}>
      {name}
    </span>
  );
}
