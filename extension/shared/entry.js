import { Chess } from 'chess.js';
import './context.js';
import './content.js';

globalThis.OpenChessContext.Chess = Chess;
globalThis.startOpenChess();
