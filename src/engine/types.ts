export type Score = { type: 'cp' | 'mate'; value: number };
/** Scores and PVs are normalized to White, regardless of side to move. */
export interface EngineLine { rank: number; depth: number; score: Score; moves: string[] }
export interface Evaluation { fen: string; depth: number; lines: EngineLine[]; bestMove?: string; terminal?: 'mate' | 'draw' }
export interface SearchPosition { initialFen: string; moves: string[]; fen: string; legalMoves: number }
export interface Engine {
  /** The engine was shut down, by `dispose` or after getting stuck. */
  readonly stopped?: boolean;
  init(): Promise<void>;
  evaluate(position: SearchPosition, depth: number, signal?: AbortSignal, searchMove?: string): Promise<Evaluation>;
  dispose(): void;
}
export interface Transport { send(command: string): void; onLine(listener: (line: string) => void): () => void; onError(listener: (error: Error) => void): () => void; terminate(): void }
