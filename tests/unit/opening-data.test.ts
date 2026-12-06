import { expect, it } from 'vitest';
import source from '../../src/data/eco.json';
import a from '../../src/data/eco-a.json';
import b from '../../src/data/eco-b.json';
import c from '../../src/data/eco-c.json';
import d from '../../src/data/eco-d.json';
import e from '../../src/data/eco-e.json';

it('los fragmentos ECO conservan todas las posiciones y etiquetas del dataset fijado', () => {
  const byFen = (entries: typeof source) => [...entries].sort((a, b) => a.fen.localeCompare(b.fen));
  expect(byFen([...a, ...b, ...c, ...d, ...e])).toEqual(byFen(source));
});
