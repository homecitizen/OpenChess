import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { UciEngine } from './uci';
import type { Transport } from './types';

/** Uses the identical npm WASM binary, via its official Node UCI entry point. */
export function createNodeEngine(): UciEngine {
  const bin = resolve('node_modules/stockfish/bin');
  const file = readdirSync(bin).find(name => /lite-single\.js$/.test(name));
  if (!file) throw new Error('Stockfish is not installed (run npm ci).');
  const child = spawn(process.execPath, [resolve(bin, file)], { stdio: ['pipe', 'pipe', 'pipe'] });
  const reader = createInterface({ input: child.stdout });
  let stderr = '';
  child.stderr.on('data', data => { stderr = (stderr + String(data)).slice(-2000); });
  const transport: Transport = {
    send: command => { child.stdin.write(`${command}\n`); },
    onLine: listener => { reader.on('line', listener); return () => reader.off('line', listener); },
    onError: listener => {
      const exit = (code: number | null) => listener(new Error(`Stockfish exited (${code}): ${stderr}`));
      child.on('error', listener); child.on('exit', exit);
      return () => { child.off('error', listener); child.off('exit', exit); };
    },
    terminate: () => { reader.close(); child.kill(); },
  };
  return new UciEngine(transport);
}
