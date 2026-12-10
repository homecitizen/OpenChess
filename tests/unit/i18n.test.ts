import { afterEach, describe, expect, it } from 'vitest';
import { language, setLanguage, t } from '../../src/i18n';
import { CATEGORY } from '../../src/classification/config';
import { parseGame } from '../../src/chess/game';

afterEach(() => setLanguage('en'));

describe('i18n', () => {
  it('interpolates values in English and Spanish', () => {
    expect(language()).toBe('en');
    expect(t('status.complete', { count: 7, depth: 16 })).toBe('Analysis complete · 7 half-moves · depth 16.');
    setLanguage('es');
    expect(t('status.complete', { count: 7, depth: 16 })).toBe('Análisis completo · 7 medias jugadas · profundidad 16.');
  });
  it('keeps unknown placeholders visible instead of dropping them', () => {
    expect(t('badge.depth')).toBe('DEPTH {depth}');
  });
  it('translates category labels and module errors with the active language', () => {
    expect(CATEGORY.blunder.label).toBe('Blunder');
    expect(CATEGORY.mistake.label).toBe('Mistake');
    expect(() => parseGame('')).toThrow('Paste a PGN');
    setLanguage('es');
    expect(CATEGORY.mistake.label).toBe('Error');
    expect(() => parseGame('')).toThrow('Pega un PGN');
  });
});
