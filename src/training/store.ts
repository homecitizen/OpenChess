import { openDB, type IDBPDatabase } from 'idb';
import type { TrainingPuzzle } from './puzzles';
import type { GameRecord } from './insights';
import type { RepertoireCard } from './repertoire';
import type { LibraryGame } from './library';
import type { Conversion } from './conversion';

/** Training data lives apart from the analysis cache, so "Clear cache" never erases the user's progress. */
const DB = 'openchess-training';
const database = () => openDB(DB, 4, { upgrade(db, oldVersion) {
  if (oldVersion < 1) { db.createObjectStore('puzzles', { keyPath: 'id' }); db.createObjectStore('games', { keyPath: 'id' }); }
  if (oldVersion < 2) db.createObjectStore('repertoire', { keyPath: 'id' });
  if (oldVersion < 3) db.createObjectStore('library', { keyPath: 'id' });
  if (oldVersion < 4) db.createObjectStore('conversions', { keyPath: 'id' });
} });
async function use<T>(work: (db: IDBPDatabase) => Promise<T>): Promise<T> { const db = await database(); try { return await work(db); } finally { db.close(); } }

/** Adds new puzzles; existing ones keep their review history. Returns how many were new. */
export function addPuzzles(puzzles: TrainingPuzzle[]): Promise<number> {
  return use(async db => {
    const tx = db.transaction('puzzles', 'readwrite'); let added = 0;
    for (const puzzle of puzzles) if (!await tx.store.getKey(puzzle.id)) { await tx.store.put(puzzle); added++; }
    await tx.done; return added;
  });
}
export function savePuzzle(puzzle: TrainingPuzzle): Promise<void> { return use(async db => { await db.put('puzzles', puzzle); }); }
export function allPuzzles(): Promise<TrainingPuzzle[]> { return use(db => db.getAll('puzzles') as Promise<TrainingPuzzle[]>); }
export function saveRecord(record: GameRecord): Promise<void> { return use(async db => { await db.put('games', record); }); }
export function allRecords(): Promise<GameRecord[]> { return use(db => db.getAll('games') as Promise<GameRecord[]>); }
export function allCards(): Promise<RepertoireCard[]> { return use(db => db.getAll('repertoire') as Promise<RepertoireCard[]>); }
export function saveCards(cards: RepertoireCard[]): Promise<void> {
  return use(async db => { const tx = db.transaction('repertoire', 'readwrite'); for (const card of cards) await tx.store.put(card); await tx.done; });
}
export function deleteCard(id: string): Promise<void> { return use(async db => { await db.delete('repertoire', id); }); }
/** Games imported from chess.com for the opening tree (no analysis). */
export function allLibrary(): Promise<LibraryGame[]> { return use(db => db.getAll('library') as Promise<LibraryGame[]>); }
export function saveLibrary(games: LibraryGame[]): Promise<void> {
  return use(async db => { const tx = db.transaction('library', 'readwrite'); for (const game of games) await tx.store.put(game); await tx.done; });
}
/** Winning positions the user did not convert. A new one is added; an existing one keeps its review history. */
export function addConversion(drill: Conversion): Promise<boolean> {
  return use(async db => { if (await db.getKey('conversions', drill.id)) return false; await db.put('conversions', drill); return true; });
}
export function saveConversion(drill: Conversion): Promise<void> { return use(async db => { await db.put('conversions', drill); }); }
export function allConversions(): Promise<Conversion[]> { return use(db => db.getAll('conversions') as Promise<Conversion[]>); }
export function clearTraining(): Promise<void> {
  return use(async db => {
    const tx = db.transaction(['puzzles', 'games', 'repertoire', 'library', 'conversions'], 'readwrite');
    await Promise.all(['puzzles', 'games', 'repertoire', 'library', 'conversions'].map(name => tx.objectStore(name as 'puzzles').clear())); await tx.done;
  });
}
