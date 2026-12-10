import { t } from '../i18n';
/** All tunable grading thresholds live here. Units: percentage points of win probability. */
export const CONFIG = {
  version: 3,
  // Chess.com expected-points bands: 0.02 / 0.05 / 0.10 / 0.20.
  loss: { excellent: 2, good: 5, inaccuracy: 10, mistake: 20 },
  great: { gap: 12, winning: 75, losing: 25 },
  brilliant: { maxLoss: 2, minSacrifice: 2, maxBeforeWin: 90, minAfterWin: 45, pvPlies: 8 },
  miss: { minLoss: 10, opponentErrorLoss: 10, minGainCp: 150, winning: 75 },
  material: { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 },
} as const;
export const CATEGORIES = ['brilliant', 'great', 'best', 'excellent', 'good', 'book', 'inaccuracy', 'mistake', 'miss', 'blunder'] as const;
export type Category = typeof CATEGORIES[number];
/** `label` follows the active interface language. */
const entry = (category: Category, icon: string, color: string) => ({ get label() { return t(`category.${category}`); }, icon, color });
export const CATEGORY: Record<Category, { readonly label: string; icon: string; color: string }> = {
  brilliant: entry('brilliant', '!!', '#26c2a3'),
  great: entry('great', '!', '#749bbf'),
  best: entry('best', '★', '#81b64c'),
  excellent: entry('excellent', '👍', '#96bc4b'),
  good: entry('good', '✓', '#96af8b'),
  book: entry('book', '▤', '#a88865'),
  inaccuracy: entry('inaccuracy', '?!', '#f7c045'),
  mistake: entry('mistake', '?', '#ffa459'),
  miss: entry('miss', '×', '#ff7769'),
  blunder: entry('blunder', '??', '#fa412d'),
};
