import { CATEGORY, type Category } from '../classification/config';

const text = (glyph: string, size = 11) => `<text x="12" y="${12 + size * 0.36}" text-anchor="middle" font-family="Arial,Helvetica,sans-serif" font-size="${size}" font-weight="900" fill="#fff" letter-spacing="-.6">${glyph}</text>`;
const GLYPH: Record<Category, string> = {
  brilliant: text('!!', 11),
  great: text('!', 13),
  best: '<path fill="#fff" d="M12 5.2l2.05 4.3 4.7.6-3.45 3.25.88 4.65L12 15.72 7.82 18l.88-4.65L5.25 10.1l4.7-.6z"/>',
  excellent: '<path fill="#fff" d="M6.6 11.2h2.6v6.6H6.6zM10.4 17.8h5.4c.7 0 1.25-.44 1.43-1.1l1.2-4.15c.24-.86-.4-1.7-1.3-1.7h-3.05l.5-2.5c.12-.62-.15-1.24-.68-1.58l-.45-.27-3.05 3.75z"/>',
  good: '<path fill="none" stroke="#fff" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round" d="M7.2 12.4l3.2 3.2 6.4-6.6"/>',
  book: '<path fill="#fff" d="M5.6 7.6c2.1-.7 4.3-.5 5.8.6v9.3c-1.6-1-3.7-1.2-5.8-.5zM18.4 7.6c-2.1-.7-4.3-.5-5.8.6v9.3c1.6-1 3.7-1.2 5.8-.5z"/>',
  inaccuracy: text('?!', 11),
  mistake: text('?', 13),
  miss: '<path fill="none" stroke="#fff" stroke-width="2.8" stroke-linecap="round" d="M8.3 8.3l7.4 7.4M15.7 8.3l-7.4 7.4"/>',
  blunder: text('??', 11),
};

export function gradeIcon(category: Category): string {
  const { color, label } = CATEGORY[category];
  return `<svg class="grade-svg" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><title>${label}</title><circle cx="12" cy="12.9" r="11" fill="#000" fill-opacity=".22"/><circle cx="12" cy="12" r="11" fill="${color}"/>${GLYPH[category]}</svg>`;
}
