# OpenChess — notes for Claude

Free, static chess game analyzer (Vite + TypeScript, no framework): Stockfish 19 WASM in a Worker, chess.js, Chessground. Bilingual EN/ES. Also packaged as Chrome/Firefox/Safari extensions. The user writes in Spanish; reply in Spanish.

## Commands

- `npm run dev` — dev server (preview config "dev" in `.claude/launch.json`, port 5173).
- `npm run lint` — ESLint + `tsc --noEmit`.
- `npm test` — Vitest unit + integration (real Stockfish in Node).
- `npm run build` — engine copy, type-check, Vite build, extension ZIPs.
- `npx playwright test` — E2E in Chromium and Firefox against the production build (run `npm run build` first). Long: run in the background.
- `npm run update:openings`, `npm run update:puzzles`, `npm run update:pieces` — regenerate bundled data (network).

## Conventions

- Every UI string lives in `src/i18n.ts`: add the key to `en` and `es` (a missing Spanish key fails `tsc`). Vitest pins English; the main E2E suite runs in Spanish.
- Code style is dense: long single-line functions and template-string HTML. Escape external values with `escapeHtml`.
- Design rules are at the top of `src/ui/style.css` (closed spacing and type scales, `light-dark()` colour tokens). Use the tokens, check both themes, and use `symbol()` from `src/ui/icons.ts` instead of emoji.
- `src/main.ts` wires the UI; logic goes in modules (`analysis/`, `classification/`, `training/`…) with unit tests in `tests/unit/`.
- Training data is in IndexedDB `openchess-training`, separate from the analysis cache `openchess-analysis` (max 100 analyses). Do not bump the cache/rules version unless evaluations change.
- Aborting a `UciEngine` exchange terminates its worker. Training modes share the explorer engine through `withExplorer` in `main.ts` and ignore stale results instead of aborting. Analysis uses `EnginePool`; keep searches independent (Clear Hash, fresh position) so results stay identical to one engine.
- Only bundle assets with GPL-compatible licences and no NonCommercial clause; record them in `THIRD_PARTY_NOTICES.md`.
- Record non-obvious decisions at the top of `DECISIONS.md` (English). README and DECISIONS are in English.
- Commits: author is the user only; no Claude co-author lines.
