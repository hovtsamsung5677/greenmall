import { useEffect, useState } from 'react';
import styles from '@styles/LoadingScreen.module.css';
import { loadLang, tr, weekdaysTT, monthsTT, type Lang } from '@utils/lang';

import logoGreenMall from '@assets/icons/logo_greenmall.webp';
import fingerIcon from '@assets/icons/finger_icon.webp';
import bgPattern from '@assets/fons/fon_ecran_loading.webp';

const WEEKDAYS_RU = ['Вс', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб'];
const MONTHS_RU = [
  'Янв', 'Фев', 'Март', 'Апр', 'Май', 'Июнь',
  'Июль', 'Авг', 'Сен', 'Окт', 'Ноя', 'Дек',
];

const WEEKDAYS_EN = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS_EN = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
];

interface LoadingScreenProps {
  /** вызывается при тапе/клике по экрану */
  onContinue?: () => void;
  onOpenAdmin?: () => void;
}

function formatTime(date: Date): string {
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

function formatDate(date: Date, lang: Lang): string {
  const weekdays = lang === 'ru' ? WEEKDAYS_RU : lang === "tt" ? weekdaysTT : WEEKDAYS_EN;
  const months = lang === 'ru' ? MONTHS_RU : lang === "tt" ? monthsTT : MONTHS_EN;
  const weekday = weekdays[date.getDay()];
  const day = date.getDate();
  const month = months[date.getMonth()];
  return `${weekday}, ${day} ${month}`;
}

export default function LoadingScreen({ onContinue }: LoadingScreenProps) {
  const [now, setNow] = useState(() => new Date());
  const [lang] = useState<Lang>(() => loadLang());

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 1000 * 15);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    const timeout = setTimeout(() => {
      import('../pages/MallMap');
    }, 1000);
    return () => clearTimeout(timeout);
  }, []);

  useEffect(() => {
    const link = document.createElement('link');
    link.rel = 'preload';
    link.as = 'image';
    link.href = logoGreenMall;
    document.head.appendChild(link);
    return () => {
      document.head.removeChild(link);
    };
  }, []);

  return (
    <div
      className={styles.screen}
      onClick={onContinue}
    >
      <div
        className={styles.floatingBackground}
        style={{ backgroundImage: `url(${bgPattern})` }}
        aria-hidden="true"
      />
      <header className={styles.topBar}>
        <div className={styles.dateTime}>
          <span className={styles.time}>{formatTime(now)}</span>
          <span className={styles.date}>{formatDate(now, lang)}</span>
        </div>
      </header>

      <main className={styles.center}>
        <img src={logoGreenMall} alt="GreenMall" className={styles.logo} draggable={false} />
      </main>

      <button
        type="button"
        className={styles.footer}
        onClick={(e) => {
          e.stopPropagation();
          onContinue?.();
        }}
        aria-label={tr(lang, 'Открыть карту торгового центра', 'Open the mall map', 'Сәүдә үзәге картасын ачу')}
      >
        <span className={styles.tapText}>
          {tr(lang, 'Коснитесь', 'Tap to continue', 'Экранга кагылыгыз')}
        </span>
        <img src={fingerIcon} alt="" className={styles.fingerIcon} draggable={false} />
      </button>
    </div>
  );
}
