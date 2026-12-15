export type Lang = 'ru' | 'en' | 'tt';

const STORAGE_KEY = 'greenmall_lang';

/** Чтение сохранённого языка. По умолчанию — русский. */
export function loadLang(): Lang {
  try {
    if (window.location.hash.startsWith('#/route/') && new URLSearchParams(window.location.search).get('lang') === 'tt') return 'tt';
    const stored = localStorage.getItem(STORAGE_KEY);
    return stored === 'en' || stored === 'tt' ? stored : 'ru';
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
export function nextLang(lang: Lang): Lang {
  return lang === 'ru' ? 'en' : lang === 'en' ? 'tt' : 'ru';
}

export function tr(lang: Lang, ru: string, en: string, tt: string): string {
  return lang === 'tt' ? tt : lang === 'en' ? en : ru;
}

export const weekdaysTT = ['Якш', 'Дүш', 'Сиш', 'Чәр', 'Пән', 'Җом', 'Шим'];
export const monthsTT = ['гыйн', 'фев', 'мар', 'апр', 'май', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'];

const placesTT = new Map([
  ['Туалет — восточный', 'Бәдрәф — көнчыгыш'],
  ['Туалет — западный', 'Бәдрәф — көнбатыш'],
  ['Туалет — центральный', 'Бәдрәф — үзәк'],
  ['Автобусная касса', 'Автобус кассасы'],
  ['Аркадный автомат', 'Уен автоматы'],
  ['Парикмахерская', 'Чәчтарашханә'],
  ['Студия английского языка', 'Инглиз теле студиясе'],
  ['Студия красоты', 'Матурлык студиясе'],
  ['Студия наращивания волос', 'Чәч ялгау студиясе'],
  ['Студия шаров Пати декор', 'Пати декор шарлар студиясе'],
]);

export function placeName(name: string, lang: Lang): string {
  if (lang !== 'tt') return name;
  return placesTT.get(name) ?? name.replace(/^Туалет(?= |$)/i, 'Бәдрәф')
    .replace(/^Эвакуационная лестница/i, 'Эвакуация баскычы')
    .replace(/^Пожарная лестница/i, 'Янгын баскычы')
    .replace(/^Лестница/i, 'Баскыч');
}
