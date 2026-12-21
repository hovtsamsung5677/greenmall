import styles from '@styles/AdminPage.module.css';

export const ADMIN_PAGE_SIZE = 10;

export default function AdminPagination({
  page,
  totalPages,
  onChange,
}: {
  page: number;
  totalPages: number;
  onChange: (page: number) => void;
}) {
  if (totalPages <= 1) return null;

  return (
    <div className={styles.pagination}>
      <button
        type="button"
        className={styles.smallBtn}
        onClick={() => onChange(Math.max(1, page - 1))}
        disabled={page <= 1}
      >
        ←
      </button>
      {Array.from({ length: totalPages }, (_, i) => i + 1).map((n) => (
        <button
          key={n}
          type="button"
          className={n === page ? styles.pageBtnActive : styles.pageBtn}
          onClick={() => onChange(n)}
          aria-current={n === page ? 'page' : undefined}
        >
          {n}
        </button>
      ))}
      <button
        type="button"
        className={styles.smallBtn}
        onClick={() => onChange(Math.min(totalPages, page + 1))}
        disabled={page >= totalPages}
      >
        →
      </button>
    </div>
  );
}
