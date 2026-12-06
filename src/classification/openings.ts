import eco from '../data/eco.json';
export interface Opening { eco: string; name: string }
const key = (fen: string) => fen.split(' ').slice(0, 4).join(' ');
// Positions are generated offline from the pinned CC0 dataset: no PGN replay on startup.
const book = new Map<string, Opening>(eco.map(entry => [entry.fen, { eco: entry.eco, name: entry.name }]));
export const openingFor = (fen: string): Opening | undefined => book.get(key(fen));
