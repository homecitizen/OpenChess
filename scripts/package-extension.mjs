import { cp, mkdir, writeFile, readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { deflateRawSync } from 'node:zlib';
import { build } from 'vite';

const contentBuild = await build({
  configFile: false, publicDir: false, logLevel: 'error',
  build: { write: false, lib: { entry: 'extension/shared/entry.js', formats: ['iife'], name: 'OpenChessExtension' } },
});
const contentOutputs = Array.isArray(contentBuild) ? contentBuild : [contentBuild];
const contentCode = contentOutputs.flatMap(output => output.output).find(file => file.type === 'chunk').code;

await cp('LICENSE', 'dist/LICENSE');
await cp('THIRD_PARTY_NOTICES.md', 'dist/THIRD_PARTY_NOTICES.md');
await cp('node_modules/chess.js/LICENSE', 'dist/CHESS_JS_LICENSE');
await cp('node_modules/idb/LICENSE', 'dist/IDB_LICENSE');
await cp('src/data/ECO-LICENSE.txt', 'dist/ECO-LICENSE.txt');
await cp('src/data/eco-source.json', 'dist/eco-source.json');

// Small, dependency-free ZIP writer: deflate, UTF-8 filenames and CRC32.
function crc32(data) {
  let crc = 0xffffffff;
  for (const byte of data) { crc ^= byte; for (let j = 0; j < 8; j++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0); }
  return (crc ^ 0xffffffff) >>> 0;
}
async function zipDirectory(directory) {
  const records = []; const central = []; let offset = 0;
  async function filesIn(folder, prefix = '') {
    const result = [];
    for (const item of await readdir(folder, { withFileTypes: true })) {
      const name = prefix + item.name;
      if (item.isDirectory()) result.push(...await filesIn(join(folder, item.name), name + '/'));
      else result.push(name);
    }
    return result;
  }
  for (const file of (await filesIn(directory)).sort()) {
    const name = Buffer.from(file); const data = await readFile(join(directory, file)); const compressed = deflateRawSync(data); const crc = crc32(data);
    const local = Buffer.alloc(30); local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4); local.writeUInt16LE(0x800, 6); local.writeUInt16LE(8, 8); local.writeUInt16LE(0x21, 12); local.writeUInt32LE(crc, 14); local.writeUInt32LE(compressed.length, 18); local.writeUInt32LE(data.length, 22); local.writeUInt16LE(name.length, 26);
    records.push(local, name, compressed);
    const header = Buffer.alloc(46); header.writeUInt32LE(0x02014b50, 0); header.writeUInt16LE(20, 4); header.writeUInt16LE(20, 6); header.writeUInt16LE(0x800, 8); header.writeUInt16LE(8, 10); header.writeUInt16LE(0x21, 14); header.writeUInt32LE(crc, 16); header.writeUInt32LE(compressed.length, 20); header.writeUInt32LE(data.length, 24); header.writeUInt16LE(name.length, 28); header.writeUInt32LE(offset, 42);
    central.push(header, name); offset += local.length + name.length + compressed.length;
  }
  const directoryBytes = Buffer.concat(central); const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(central.length / 2, 8); end.writeUInt16LE(central.length / 2, 10); end.writeUInt32LE(directoryBytes.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...records, directoryBytes, end]);
}
for (const browser of ['chrome', 'firefox', 'safari']) {
  const dest = `dist/extension/${browser}`; await mkdir(dest, { recursive: true });
  await cp('extension/shared', dest, { recursive: true });
  await writeFile(`${dest}/content-bundle.js`, contentCode);
  await mkdir(`${dest}/app`, { recursive: true });
  for (const name of ['assets', 'engine', 'index.html', 'favicon.svg', 'LICENSE', 'THIRD_PARTY_NOTICES.md', 'CHESS_JS_LICENSE', 'IDB_LICENSE', 'ECO-LICENSE.txt', 'eco-source.json']) {
    await cp(`dist/${name}`, `${dest}/app/${name}`, { recursive: true });
  }
  await cp(`extension/${browser}/manifest.json`, `${dest}/manifest.json`);
  await writeFile(`dist/extension/${browser}.zip`, await zipDirectory(dest));
  console.log(`Extensión ${browser}: ${dest}.zip`);
}
