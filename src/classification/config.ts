/** All tunable grading thresholds live here. Units: percentage points of win probability. */
export const CONFIG = {
  version: 1,
  loss: { excellent: 1, good: 3, inaccuracy: 7, mistake: 15 },
  nearBest: 1,
  great: { gap: 12, winning: 75, losing: 25 },
  brilliant: { maxLoss: 1, minSacrifice: 2, maxBeforeWin: 90, minAfterWin: 45, pvPlies: 8 },
  miss: { minLoss: 7, opponentErrorLoss: 7, minGainCp: 150, winning: 75 },
  material: { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 },
} as const;
export const CATEGORIES = ['brilliant', 'great', 'best', 'excellent', 'good', 'book', 'inaccuracy', 'mistake', 'miss', 'blunder'] as const;
export type Category = typeof CATEGORIES[number];
export const CATEGORY: Record<Category, { label: string; icon: string; color: string }> = {
  brilliant: { label: 'Brillante', icon: '!!', color: '#46d9ce' },
  great: { label: 'Genial', icon: '!', color: '#80b9ff' },
  best: { label: 'Mejor', icon: '★', color: '#b9ec91' },
  excellent: { label: 'Excelente', icon: '✓', color: '#9bce91' },
  good: { label: 'Bueno', icon: '•', color: '#a7b3a5' },
  book: { label: 'Libro', icon: '▤', color: '#c4af8d' },
  inaccuracy: { label: 'Imprecisión', icon: '?!', color: '#f0d477' },
  mistake: { label: 'Error', icon: '?', color: '#ffac69' },
  miss: { label: 'Miss', icon: '↯', color: '#e5a1d5' },
  blunder: { label: 'Blunder', icon: '??', color: '#ff767d' },
};
