// @vitest-environment jsdom
import { afterEach, expect, it } from 'vitest';
import { loadLang, nextLang, placeName, saveLang } from './lang';

afterEach(() => {
  localStorage.clear();
  history.replaceState(null, '', '/');
});

it('cycles through all languages and persists Tatar', () => {
  expect(loadLang()).toBe('ru');
  expect(nextLang('ru')).toBe('en');
  saveLang(nextLang('en'));
  expect(loadLang()).toBe('tt');
  expect(nextLang('tt')).toBe('ru');
});

it('opens a shared route in Tatar without changing device preference', () => {
  saveLang('en');
  history.replaceState(null, '', '/?lang=tt#/route/example');
  expect(loadLang()).toBe('tt');
  history.replaceState(null, '', '/');
  expect(loadLang()).toBe('en');
});

it('localizes facilities and preserves brand names', () => {
  expect(placeName('Туалет — западный', 'tt')).toBe('Бәдрәф — көнбатыш');
  expect(placeName('МАГНИТ', 'tt')).toBe('МАГНИТ');
});
