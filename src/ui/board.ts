import { Chess, type PieceSymbol, type Square } from 'chess.js';
import { Chessground } from 'chessground';
import type { Api } from 'chessground/api';
import type { Key } from 'chessground/types';
import 'chessground/assets/chessground.base.css';
import 'chessground/assets/chessground.cburnett.css';

export class ReviewBoard {
  private api: Api;
  private fen = new Chess().fen();
  private flipped = false;
  private generation = 0;
  constructor(element: HTMLElement, onMove: (move: string) => void, promotion: () => Promise<PieceSymbol | undefined>) {
    this.api = Chessground(element, {
      coordinates: true, animation: { enabled: true, duration: 180 },
      movable: { free: false, rookCastle: false, events: { after: async (from, to) => {
        const chess = new Chess(this.fen); const version = this.generation;
        const promotions = chess.moves({ verbose: true }).filter(m => m.from === from && m.to === to && m.promotion);
        const piece = promotions.length ? await promotion() : undefined;
        if (version !== this.generation) return;
        if (promotions.length && !piece) { this.set(this.fen); return; }
        onMove(from + to + (piece ?? ''));
      } } },
      premovable: { enabled: false }, drawable: { enabled: true, visible: true },
    });
    this.set(this.fen);
  }
  set(fen: string, lastMove?: string, best?: string, showArrow = true) {
    this.fen = fen; this.generation++;
    const chess = new Chess(fen); const dests = new Map<Key, Key[]>();
    for (const move of chess.moves({ verbose: true })) {
      const from = move.from as Key;
      const options = dests.get(from) ?? []; options.push(move.to as Key); dests.set(from, options);
    }
    this.api.set({ fen, orientation: this.flipped ? 'black' : 'white', turnColor: chess.turn() === 'w' ? 'white' : 'black',
      check: chess.isCheck(), lastMove: lastMove ? [lastMove.slice(0, 2) as Key, lastMove.slice(2, 4) as Key] : [],
      movable: { color: chess.turn() === 'w' ? 'white' : 'black', dests },
    });
    this.showBest(showArrow ? best : undefined);
  }
  showBest(best?: string) {
    this.api.setAutoShapes(best ? [{ orig: best.slice(0, 2) as Square, dest: best.slice(2, 4) as Square, brush: 'green' }] : []);
  }
  flip() { this.flipped = !this.flipped; this.api.toggleOrientation(); }
}
