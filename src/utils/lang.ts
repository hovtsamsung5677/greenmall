export type Lang = 'ru' | 'en';

const STORAGE_KEY = 'greenmall_lang';

/** Чтение сохранённого языка. По умолчанию — русский. */
export function loadLang(): Lang {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    return stored === 'en' ? 'en' : 'ru';
  } catch {
    return 'ru';
  }
}

/** Сохранение выбранного языка между экранами и перезагрузками. */
export function saveLang(lang: Lang): void {
  try {
    localStorage.setItem(STORAGE_KEY, lang);
  } catch {
    // приватный режим / запрет хранилища — просто игнорируем
  }
}