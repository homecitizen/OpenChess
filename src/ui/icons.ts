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

/** Line symbols drawn for this app on a 24-unit grid; they take the colour of the text. */
const SYMBOLS = {
  flip: 'M8 4v14M4.5 7.5L8 4l3.5 3.5M16 20V6M12.5 16.5L16 20l3.5-3.5', first: 'M6 5v14M18 5l-8 7 8 7', prev: 'M15 5l-7 7 7 7', next: 'M9 5l7 7-7 7', last: 'M18 5v14M6 5l8 7-8 7',
  arrow: 'M6 18L18 6M9 6h9v9', back: 'M19 12H5M11 6l-6 6 6 6', restart: 'M4.7 8.7A8 8 0 1 1 4 12.5M4.5 4.2v4.6h4.6', plus: 'M12 5v14M5 12h14', close: 'M6 6l12 12M18 6L6 18',
  help: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18M9.4 9.4a2.7 2.7 0 1 1 3.9 2.4c-.9.5-1.3 1-1.3 1.9M12 16.6v.1',
  palette: 'M12 3a9 9 0 1 0 0 18c1.2 0 1.9-.8 1.9-1.8 0-1.2-1-1.5-1-2.7 0-1 .8-1.7 1.8-1.7H17a4 4 0 0 0 4-4C21 6.5 17 3 12 3M7.5 12v.1M10 7.8v.1M15 7.8v.1',
  cage: 'M5 5h14v14H5zM9.7 5v14M14.3 5v14', pin: 'M9 4h6l-1 6 3 3H7l3-3zM12 13v7', skewer: 'M4 20L20 4M8.5 11.5l4 4M12 8l4 4', bolt: 'M13 3L6 13h5l-1 8 8-11h-6z',
  deflect: 'M4 17h5c5 0 4-10 9-10h2M17 4l3 3-3 3', magnet: 'M6 4v8a6 6 0 0 0 12 0V4h-4v8a2 2 0 0 1-4 0V4zM6 8h4M14 8h4', flame: 'M12 3c1 4 6 5.5 6 11a6 6 0 0 1-12 0c0-2.5 1.5-4 2.5-5.5.5 1.5 1 2 2 2.5 0-3 .5-5.5 1.5-8z',
  dots: 'M5 12a1 1 0 1 0 2 0 1 1 0 1 0-2 0M11 12a1 1 0 1 0 2 0 1 1 0 1 0-2 0M17 12a1 1 0 1 0 2 0 1 1 0 1 0-2 0', rank: 'M3 15h18v5H3zM7.5 15v5M12 15v5M16.5 15v5M12 4v7M9.5 8.5L12 11l2.5-2.5', swords: 'M5 5l12 12M5 9V5h4M19 5L7 17M19 9V5h-4M14 19l5-5M10 19l-5-5',
  shield: 'M12 3l7 3v5c0 5-3 8-7 10-4-2-7-5-7-10V6z', book: 'M12 6.5C10 5 7 4.5 4 5v13c3-.5 6 0 8 1.5 2-1.5 5-2 8-1.5V5c-3-.5-6 0-8 1.5zM12 6.5v13',
  hourglass: 'M7 3h10v3l-5 6-5-6zM7 21h10v-3l-5-6-5 6z', clock: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18M12 7v5l3 2',
} as const;
export type SymbolName = keyof typeof SYMBOLS;
export function symbol(name: SymbolName): string { return `<svg class="symbol" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="${SYMBOLS[name]}"/></svg>`; }
