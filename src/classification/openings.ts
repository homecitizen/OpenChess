import a from '../data/eco-a.json';
import b from '../data/eco-b.json';
import c from '../data/eco-c.json';
import d from '../data/eco-d.json';
import e from '../data/eco-e.json';
export interface Opening { eco: string; name: string }
const key = (fen: string) => fen.split(' ').slice(0, 4).join(' ');
// Positions are generated offline from the pinned CC0 dataset: no PGN replay on startup.
const book = new Map<string, Opening>([...a, ...b, ...c, ...d, ...e].map(entry => [entry.fen, { eco: entry.eco, name: entry.name }]));
export const openingFor = (fen: string): Opening | undefined => book.get(key(fen));
