import { useMemo, useState } from 'react';
import styles from '@styles/AdminPage.module.css';

export type FilterableOption = {
  value: string;
  label: string;
  disabled?: boolean;
};

export type FilterableSelectProps = {
  value: string;
  onChange: (value: string) => void;
  options: FilterableOption[];
  placeholder?: string;
  disabled?: boolean;
  ariaLabel: string;
  name?: string;
  searchPlaceholder?: string;
  invalid?: boolean;
  describedBy?: string;
  minOptionsForSearch?: number;
  onBlur?: () => void;
};

/**
 * Обычный select для коротких списков и select с поиском над ним для длинных.
 * Текущее выбранное значение всегда остаётся в списке, даже если не совпадает с запросом.
 */
export default function FilterableSelect({
  value,
  onChange,
  options,
  placeholder,
  disabled,
  ariaLabel,
  name,
  searchPlaceholder = 'Поиск по списку…',
  invalid,
  describedBy,
  minOptionsForSearch = 7,
  onBlur,
}: FilterableSelectProps) {
  const [query, setQuery] = useState('');
  const showSearch = options.length >= minOptionsForSearch && !disabled;
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter(
      (option) =>
        option.value === value ||
        option.value === '' ||
        option.label.toLowerCase().includes(q),
    );
  }, [options, query, value]);

  return (
    <div className={styles.filterSelect}>
      {showSearch ? (
        <input
          type="search"
          className={`${styles.input} ${styles.filterSelectSearch}`}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder={searchPlaceholder}
          aria-label={`Поиск: ${ariaLabel}`}
        />
      ) : null}
      <select
        className={styles.input}
        value={value}
        name={name}
        disabled={disabled}
        aria-label={ariaLabel}
        aria-invalid={invalid || undefined}
        aria-describedby={describedBy}
        onChange={(event) => onChange(event.target.value)}
        onBlur={onBlur}
      >
        <option value="">{placeholder ?? '— не выбрано —'}</option>
        {filtered
          .filter((option) => option.value !== '')
          .map((option) => (
            <option key={option.value} value={option.value} disabled={option.disabled}>
              {option.label}
            </option>
          ))}
      </select>
    </div>
  );
}
