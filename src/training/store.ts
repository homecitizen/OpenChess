import { openDB, type IDBPDatabase } from 'idb';
import type { TrainingPuzzle } from './puzzles';
import type { GameRecord } from './insights';

/** Training data lives apart from the analysis cache, so "Clear cache" never erases the user's progress. */
const DB = 'openchess-training';
const database = () => openDB(DB, 1, { upgrade(db) { db.createObjectStore('puzzles', { keyPath: 'id' }); db.createObjectStore('games', { keyPath: 'id' }); } });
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
export function clearTraining(): Promise<void> {
  return use(async db => { const tx = db.transaction(['puzzles', 'games'], 'readwrite'); await tx.objectStore('puzzles').clear(); await tx.objectStore('games').clear(); await tx.done; });
}
