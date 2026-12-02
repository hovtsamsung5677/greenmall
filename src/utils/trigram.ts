// Простой триграммный (fuzzy) поиск без внешних зависимостей.
// Сравнение по коэффициенту Дайса (Dice) между множествами триграмм.

export function normalizeForSearch(value: string): string {
  return value.toLowerCase().replace(/\s+/g, ' ').trim();
}

export function trigrams(value: string): Set<string> {
  const norm = normalizeForSearch(value);
  const padded = `  ${norm} `;
  const set = new Set<string>();
  for (let i = 0; i < padded.length - 2; i += 1) {
    set.add(padded.slice(i, i + 3));
  }
  return set;
}

export function trigramSimilarity(a: string, b: string): number {
  if (!a || !b) return 0;
  const aNorm = normalizeForSearch(a);
  const bNorm = normalizeForSearch(b);
  if (aNorm === bNorm) return 1;
  const setA = trigrams(aNorm);
  const setB = trigrams(bNorm);
  if (setA.size === 0 || setB.size === 0) return 0;
  let intersection = 0;
  for (const gram of setA) {
    if (setB.has(gram)) intersection += 1;
  }
  return (2 * intersection) / (setA.size + setB.size);
}

export interface TrigramMatch<T> {
  item: T;
  score: number;
}

/** Оценивает элементы по максимальной триграммной близости к запросу
 *  среди указанных полей. Прямое вхождение подстроки даёт score = 1. */
export function rankByTrigram<T>(
  items: readonly T[],
  query: string,
  fields: (item: T) => (string | null | undefined)[],
  threshold = 0.25,
): T[] {
  const q = normalizeForSearch(query);
  if (!q) return [...items];
  const scored: TrigramMatch<T>[] = [];
  for (const item of items) {
    const values = fields(item).filter((v): v is string => Boolean(v));
    let best = 0;
    for (const value of values) {
      const norm = normalizeForSearch(value);
      if (norm.includes(q)) {
        best = 1;
        break;
      }
      const sim = trigramSimilarity(q, value);
      if (sim > best) best = sim;
    }
    if (best >= threshold) scored.push({ item, score: best });
  }
  scored.sort((a, b) => b.score - a.score);
  return scored.map((entry) => entry.item);
}