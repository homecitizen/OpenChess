import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { createNodeEngine } from '../src/engine/node';
import { parseGame } from '../src/chess/game';
import { analyzeGame } from '../src/analysis/analyze';
import { setLanguage } from '../src/i18n';
setLanguage('en');
const depth = Number(process.env.VERIFY_DEPTH ?? 12);
await mkdir('verification', { recursive: true });
for (const name of ['scholars-mate', 'opera']) {
  const engine = createNodeEngine();
  try {
    const game = parseGame(await readFile(`examples/${name}.pgn`, 'utf8'));
    const analysis = await analyzeGame(game, engine, depth, undefined, p => { if (p.done % 10 === 0) console.log(`${name}: ${p.done}/${p.total} ${p.stage}`); });
    if (analysis.positions.at(-1)?.terminal !== 'mate') throw new Error(`${name}: no se detecta mate final`);
    if (analysis.moves.at(-1)?.loss !== 0) throw new Error(`${name}: el mate final no debe perder win%`);
    if (analysis.moves.some(m => !Number.isFinite(m.loss) || m.loss < 0 || m.accuracy < 0 || m.accuracy > 100)) throw new Error('Métrica fuera de rango');
    if (name === 'scholars-mate' && !['blunder', 'mistake'].includes(analysis.moves[5].category)) throw new Error('Nf6 debe permitir el mate del pastor');
    const report = { engine: 'stockfish-19.0.1-lite-single', depth, players: analysis.players, moves: analysis.moves.map(m => ({ ply: m.ply, san: m.san, category: m.category, loss: Number(m.loss.toFixed(3)), best: analysis.positions[m.ply - 1].bestMove, score: m.playedLine.score, reason: m.reason })) };
    await writeFile(`verification/${name}.json`, JSON.stringify(report, null, 2));
    console.log(`${name}: OK, ${analysis.moves.length} moves. Accuracy W=${analysis.players.w.accuracy?.toFixed(1)} B=${analysis.players.b.accuracy?.toFixed(1)}`);
  } finally { engine.dispose(); }
}
