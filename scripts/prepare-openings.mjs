import { readFile, writeFile } from 'node:fs/promises';

/** Derived shards keep the pinned source intact and avoid a single large JS chunk. */
export async function prepareOpenings() {
  const entries = JSON.parse(await readFile('src/data/eco.json', 'utf8'));
  for (const group of 'ABCDE') {
    await writeFile(`src/data/eco-${group.toLowerCase()}.json`, JSON.stringify(entries.filter(entry => entry.eco.startsWith(group))) + '\n');
  }
}
