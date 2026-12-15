/** Reads `[%clk h:mm:ss]` comments (chess.com and Lichess exports) and derives the time spent on each move. */
export interface MoveTime { remaining?: number; spent?: number }
export interface TimeControl { base: number; increment: number }

/** "1:02:03.4", "2:59" or "59.9" → seconds. */
export function parseClock(value: string): number | undefined {
  const parts = value.trim().split(':');
  if (!parts.length || parts.length > 3 || parts.some(p => !/^\d+(\.\d+)?$/.test(p))) return undefined;
  return parts.reduce((total, part) => total * 60 + Number(part), 0);
}

/** "180+2" → 180 s base, 2 s increment. Daily ("1/86400") and unknown ("-", "?") controls return undefined. */
export function parseTimeControl(value?: string): TimeControl | undefined {
  const match = /^(\d+)(?:\+(\d+))?$/.exec(value?.trim() ?? '');
  return match ? { base: Number(match[1]), increment: Number(match[2] ?? 0) } : undefined;
}

/** Clock left after each main-line move, by move index. Variations, NAGs and move numbers are skipped. */
export function readClocks(pgn: string, moveCount: number): (number | undefined)[] {
  const clocks: (number | undefined)[] = Array.from({ length: moveCount }, () => undefined);
  const text = pgn.replace(/^\s*\[[^\]]*\]\s*$/gm, '');
  let depth = 0; let moves = 0; let token = '';
  const flush = () => {
    const word = token.replace(/^\d+\.+/, '').replace(/[!?]+$/, ''); token = '';
    if (!word || depth > 0 || /^\$\d+$/.test(word) || /^(1-0|0-1|1\/2-1\/2|\*)$/.test(word)) return;
    moves++;
  };
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '{') {
      flush();
      const end = text.indexOf('}', i + 1); const comment = text.slice(i + 1, end < 0 ? undefined : end);
      const clock = /\[%clk\s+([\d:.]+)\]/.exec(comment);
      if (clock && depth === 0 && moves > 0 && moves <= moveCount && clocks[moves - 1] === undefined) clocks[moves - 1] = parseClock(clock[1]);
      i = end < 0 ? text.length : end;
    } else if (c === ';') { flush(); const end = text.indexOf('\n', i); i = end < 0 ? text.length : end; }
    else if (c === '(') { flush(); depth++; }
    else if (c === ')') { flush(); depth = Math.max(0, depth - 1); }
    else if (/\s/.test(c)) flush();
    else token += c;
  }
  flush();
  return clocks;
}

/** Time spent per move: previous own clock (or the base time) minus the current clock, plus the increment. */
export function moveTimes(clocks: (number | undefined)[], timeControl?: TimeControl): MoveTime[] {
  return clocks.map((remaining, i) => {
    const previous = i >= 2 ? clocks[i - 2] : timeControl?.base;
    const spent = remaining !== undefined && previous !== undefined ? Math.max(0, previous - remaining + (timeControl?.increment ?? 0)) : undefined;
    return { remaining, spent };
  });
}

/** Under 10% of the base time, or under 30 s when the base is unknown. */
export function inTimeTrouble(remaining: number | undefined, timeControl?: TimeControl): boolean {
  if (remaining === undefined) return false;
  return remaining < (timeControl ? Math.max(10, timeControl.base * 0.1) : 30);
}

export function formatClock(seconds: number): string {
  const whole = Math.max(0, seconds);
  const h = Math.floor(whole / 3600); const m = Math.floor(whole % 3600 / 60); const s = whole % 60;
  const secs = whole < 20 ? s.toFixed(1).padStart(4, '0') : String(Math.floor(s)).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${secs}` : `${m}:${secs}`;
}
export function formatSpent(seconds: number): string { return seconds < 60 ? `${seconds.toFixed(1)} s` : formatClock(seconds); }
