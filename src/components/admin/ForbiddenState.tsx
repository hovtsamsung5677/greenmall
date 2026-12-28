import styles from '@styles/AdminPage.module.css';

export interface ForbiddenStateProps {
  description?: string;
}

export default function ForbiddenState({ description }: ForbiddenStateProps) {
  return (
    <div className={styles.forbidden} role="alert">
      <span className={styles.forbiddenCode}>403</span>
      <h2 className={styles.forbiddenTitle}>Недостаточно прав</h2>
      {description ? <p className={styles.forbiddenText}>{description}</p> : null}
    </div>
  );
}
