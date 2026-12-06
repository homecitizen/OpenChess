import { openDB } from 'idb';
import { CONFIG } from '../classification/config';
import { ENGINE_ID } from '../engine/uci';
import type { Analysis } from './analyze';
const DB = 'openchess-analysis';
export async function cacheKey(pgn: string, depth: number): Promise<string> {
  const bytes = new TextEncoder().encode(`${ENGINE_ID}|${CONFIG.version}|${depth}|${pgn}`);
  const hash = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(hash), b => b.toString(16).padStart(2, '0')).join('');
}
const database = () => openDB(DB, 1, { upgrade(db) { db.createObjectStore('analyses'); } });
export async function readCache(key: string): Promise<Analysis | undefined> { const db = await database(); try { return await db.get('analyses', key); } finally { db.close(); } }
export async function writeCache(key: string, value: Analysis): Promise<void> {
  const db = await database();
  try {
    const tx = db.transaction('analyses', 'readwrite');
    await tx.store.put(value, key);
    // Bound disk use; keep the most recently written 20 complete analyses.
    const keys = await tx.store.getAllKeys();
    if (keys.length > 20) {
      const values = await tx.store.getAll() as Analysis[];
      const oldest = values.map((value, i) => ({ key: keys[i], time: value.createdAt })).sort((a, b) => a.time.localeCompare(b.time));
      for (const entry of oldest.slice(0, keys.length - 20)) await tx.store.delete(entry.key);
    }
    await tx.done;
  } finally { db.close(); }
}
export async function clearCache(): Promise<void> { const db = await database(); try { await db.clear('analyses'); } finally { db.close(); } }
