# OpenChess

A free chess game analyzer: Vite + TypeScript, chess.js, Chessground and Stockfish 19 WASM. A fully static website with no sign-up, server or subscription. The interface is available in **English and Spanish**. It is an independent project, not affiliated with or endorsed by chess.com or Lichess.

## Run locally

Requires Node.js 22.12+ (or 24/26) and npm.

```bash
npm ci
npm run dev
```

Open the address Vite prints, usually <http://127.0.0.1:5173/>. `predev` copies the engine from npm automatically. Do not open `index.html` through `file://`: WASM and Workers need HTTP(S).

```bash
npm run build
npm run preview
```

The output in `dist/` is self-contained: JavaScript, CSS, Worker, WASM (~1.8 MB), license and downloadable extensions. It loads no fonts, images or scripts from a CDN. PGN analysis works without external connections once the assets are downloaded. There is no install/offline service worker.

## Languages

The app picks English or Spanish from the browser language (any other language falls back to English). The **EN / ES** switch in the header changes it at any time; the choice is remembered in `localStorage`, and the current game, analysis and position are kept across the switch. All interface text lives in [`src/i18n.ts`](src/i18n.ts); the Spanish table is type-checked against the English keys, so a missing translation fails the build.

Move explanations are rebuilt when they are displayed, so analyses saved in the cache also follow the selected language. The browser extension uses the standard WebExtension `_locales` (`extension/shared/_locales/en|es`) and follows the browser UI language. Opening names from the ECO database are in English in both languages.

## Usage

1. **PGN:** paste a standard game or load one of the two built-in examples. Headers, comments, PGN variations and FEN starting positions are supported; the main line is analyzed.
2. **User:** enter a chess.com username and month. If the month is left empty, the latest published archive is used. Pick a game from the list.
3. **Link:** paste the link of a finished game, the username of one of the players and, optionally, the month. The public API has no documented lookup by ID. Without a month, the app walks the user's archives from newest to oldest, sequentially and cancellably. A bare link does not reveal the player: the interface explains this and lets you enter it. No private endpoints or proxies are used.
4. Choose a depth (8–24; **16 by default**) and press **Analyze game**. Progress counts evaluated positions and classified moves; each position can take a different amount of time. Cancelling destroys the Worker and does not save a partial analysis.
5. Navigate with the move list, the chart, the buttons or **← → Home End**. The green arrow shows the best continuation **from the visible position**. The move detail shows the alternative **from the previous position**. You can flip the board, hide the arrow or try legal variations by dragging/clicking pieces; each manual variation is **evaluated live** by the same local Stockfish (up to depth 22, with an eval bar, arrow and three lines updated per depth) and compared with the game move. **← undoes** variation moves, “★ Best” plays the engine reply and “Back to the game” returns. While the full game is being analyzed, variations wait so they do not compete for the CPU. Promotion lets you choose queen, rook, bishop or knight.
6. **Your side at the bottom:** the board is oriented so that you play from the bottom. The extension passes chess.com's own board orientation (which always shows the signed-in player at the bottom) and the app remembers that player name; the username searched in the User tab is remembered too. Later games — even pasted PGNs — put that player at the bottom. ⇅ still flips the board manually.
7. The summary shows each player's accuracy and the ten categories. Download the full analysis as JSON. Up to 100 complete analyses are stored in IndexedDB, keyed by PGN, depth, engine and rules version. “How it works → Clear cache” removes them. If storage is blocked, the analysis runs in memory and says so.

## Train with your own errors

Analysis is only half of improving; the **Train** button turns it into practice. Everything is stored in this browser's IndexedDB (database `openchess-training`, separate from the analysis cache, so “Clear cache” keeps your progress).

- **Who you are.** Your usernames (Train → My progress; the chess.com user you search and the player the extension detects are added automatically) decide which side of each game is yours. Only those games are counted and turned into puzzles.
- **Your errors become puzzles.** Every blunder, mistake and miss you make becomes a position to solve again. Any move within the “excellent” band of Stockfish's best is accepted. Puzzles follow a Leitner spaced-repetition schedule: a failed one returns in 10 minutes, a solved one after 1, 3, 7, 16 and 35 days. Hints and “Show solution” count as a miss.
- **Themed exercises on what you fail.** 3,166 puzzles from the CC0 Lichess puzzle database, bundled offline, across 27 themes (hanging and trapped pieces, forks, pins, skewers, discovered attacks, mates in 1–3, back-rank and smothered mates, king safety, defence, opening, middlegame and endgame technique…) and five difficulty bands. “Recommended for you” ranks themes by the tags of your own errors (material lost, missed mates, forks, exposed king), your weakest phase, misses, blunder rate, time trouble and the themes you keep failing. Multi-move lines are played out with the opponent's replies; any checkmate is accepted. Once a puzzle is over the position stays playable: move any piece and Stockfish answers, with a button to return to the puzzle position. An Elo-style puzzle rating (seeded from your game rating) picks puzzles near your level, unseen ones first. Failed themed puzzles join your spaced-repetition queue.
- **Retry from the review.** Every blunder, mistake and miss in the move detail has “↻ Retry this move”, and the summary has “Practice these positions”.
- **My progress.** Games, W/D/L, average accuracy with its trend over the last games, accuracy by phase (opening/middlegame/endgame, Divider-style), errors per game, recurring error types, share of errors made in time trouble, results and accuracy by colour and by opening family, recent games (click to reopen them) and concrete study advice. With games at several time controls, it can be filtered by one. “Backup” saves a copy of all training data to a file and loads it back, merging it with what is there.
- **Analyze a whole month.** Import → User lists a month of games; “Analyze all” analyses them one after another (games already recorded at that depth with the current rules are skipped) and feeds progress and puzzles.

The review also gains: accuracy per phase for both players, your key moments (biggest errors, clickable), the clock and time spent on each move (from `[%clk]`, with a time-trouble flag), and **Download annotated PGN** with NAGs, `[%eval]`, `[%clk]`, categories and the engine alternative as a variation, ready for Lichess or ChessBase.

## Openings, playing and guessing

- **Your openings from chess.com (Train → Openings).** Enter your chess.com username and a period (3, 6 or 12 months, or everything) to download your games from chess.com's public API: only moves and results, nothing is analysed. *Your openings* lists, for each colour, the openings you play by family (Ruy Lopez, Caro-Kann…), with games, score, a won/drawn/lost bar, the line and your most frequent variations; click one to open it in the tree. Imported games feed the tree and the suggested repertoire too; an analysed copy of the same game replaces the imported one, and only analysed games count towards a move's error rate.
- **Opening repertoire (Train → Openings).** A tree of your own games for each colour: at every position, the moves you and your opponents played, how many games and your score, the moves graded as errors (⚠), the book moves with their names (▤) and, on request, Stockfish's top three (SF). One click builds a starting repertoire from your games: the move you usually play, swapped for Stockfish's choice where your habit usually turned out to be an error, following every reply your opponents actually played. Then adjust it: ★ Choose any move (yours, the book's or Stockfish's) at your turns, or navigate by moving the pieces. The tree also lists **where you leave theory** (book positions where your move is not a book move) and **opening moves that go wrong** for you. *Practise repertoire* drills your moves with the same spaced repetition as puzzles (failed moves come back in 10 minutes, known ones after days); *Practise this line* drills one variation in order; *Play this position* starts a game against Stockfish from there.
- **Play against Stockfish (Train → Play).** Ten levels: 4–10 use Stockfish's own UCI_Elo calibration (about 1300 to full strength); 1–3 cut the search short with Skill Level 0–3 for beginners. The Elo shown is approximate. Choose a colour (or random), take moves back, resign, and analyse the game when it ends: if your name is saved, your errors become puzzles (games against Stockfish do not count in My progress). Any position of a reviewed game has *Play from here against Stockfish*.
- **Convert your advantage (Train → Play).** Games of yours that you drew or lost after being clearly winning (≥80% win, about +3.8) and then letting it slip (≤60%) leave their first winning position as a drill. Play it out against Stockfish at your chosen level, without take-backs; a win moves it up the same spaced-repetition boxes as puzzles, anything else brings it back sooner.
- **Guess the move (Train → Guess, or 🎯 in the summary).** Play one side of any analysed game, your own or a master game you paste: each guess is graded with the review's thresholds and scored out of 5, then the game move is played and Stockfish's preference shown as an arrow. The result counts points, guesses that matched the game and guesses better than the game move.

## Appearance

The palette button opens the theme (automatic by default, following the system, or always light or dark), boards (a wood texture plus ten original CSS colour themes), the wood board with Staunton pieces by default (a public-domain CC0 set, recoloured ivory and charcoal like a wooden tournament set), Kaneo (CC BY 4.0, inspired by chess.com's Neo) and twelve more free sets from the Lichess project (cburnett, merida, chessnut, fantasy, celtic, spatial, rhosgfx, mpchess, kiwen-suwi, firi, papercut, totoy; GPL, Apache, MIT, CC0 and CC BY licences, see THIRD_PARTY_NOTICES.md; NonCommercial sets are excluded) and recorded wooden move, capture, castle and check sounds from PyChess (GPL). The interface uses the Inter variable font and Instrument Serif for headlines (both OFL), bundled. Its design rules are at the top of `src/ui/style.css`. Choices are remembered in `localStorage`.

## How it is calculated

The engine speaks UCI in a dedicated Web Worker, using the **Stockfish 19.0.1 lite-single** build: one thread, 32 MB hash and **MultiPV 3**. It needs neither SharedArrayBuffer nor the COOP/COEP headers that GitHub Pages cannot configure. The lite build ships a smaller neural network and is weaker than the full version; a finite depth never guarantees absolute truth.

- All N+1 positions are evaluated, keeping the initial FEN and the full UCI history so repetitions are recognized. The cp/mate score, the depth actually reached, the best move and up to three legal lines are stored. Only exact evaluations are accepted — no `lowerbound`/`upperbound` — from the same fully completed depth.
- Every stored evaluation is normalized **from White's point of view**. Before a move is measured it is converted to the perspective of the player to move. Mates become 100%/0%; rule-based draws 50%. Terminal positions are resolved with chess.js, including repetition, the 50-move rule and insufficient material.
- If the played move is among the MultiPV lines, its root evaluation is used. If not, an extra `searchmoves` search runs at the same depth, clearing the hash between searches. This avoids subtracting an opponent evaluation with the wrong sign and avoids comparing before/after searches of different depths directly. Horizon effects and search mode can still produce small discrepancies; a negative loss is clamped to zero.
- Win probability: `win% = 50 + 50 * (2 / (1 + exp(-k * cp)) - 1)`. The loss is `max(0, win%Best - win%Played)` from the mover's side, in percentage points, **not centipawns**. `k` depends on the mover's rating in the PGN, as chess.com's expected points do: 0.0021 up to 1000, growing by a factor of e every 1300 points up to 2800, so the same slip costs a master about three and a half times what it costs a beginner. Without a rating, Lichess's 0.00368208 is used, which is about 1700 on that scale. The chart and the evaluation bar always use Lichess's value.
- Accuracy: `100 * exp(-0.12 * averageLoss)`, where one move counts for at most 20 pp and book moves are included. It is fitted to 438 accuracies shown by chess.com for players rated 195–1214 (mean error 3.2 points), and is not chess.com's CAPS formula.

All classification thresholds live in [`src/classification/config.ts`](src/classification/config.ts). The cut-offs follow the expected-points ranges chess.com publishes (0.02 / 0.05 / 0.10 / 0.20). Rules are applied in order and are auditable:

| Category | Rule |
| --- | --- |
| Book | FEN present in the local ECO database and loss ≤5 pp, with no mate in the evaluations; it does not hide proven mistakes or the mates of catalogued traps. |
| Miss | After an opponent error ≥10 pp, a mate or an opportunity of at least 10 pp is missed, with a tactical gain ≥150 cp or a winning evaluation ≥75%. |
| Blunder | Loss >20 pp. |
| Mistake | Loss >10 and ≤20 pp. |
| Inaccuracy | Loss >5 and ≤10 pp; also a missed forced mate while keeping a smaller advantage. |
| Brilliant | Loss ≤5 pp and ≥45% after the move, not a reply to check; a knight, bishop, rook or queen is left for the opponent to win, worth more than what the move captured, and the score of the offer (below) is ≥0. The two limits use the rating curve below 1700 and the default one above. |
| Great | Engine's first choice, ≥35% before it, with a gap ≥12 pp over the next move (≥5 pp after an opponent error ≥10 pp). A recapture, or a capture that simply wins material, is not Great, nor is a forced legal move. |
| Best | Remaining engine first choice. |
| Excellent | Another move with loss ≤2 pp. |
| Good | Another move with loss ≤5 pp; also a forced mate missed while still ≥+6, or allowed when already ≤−10. |

The **Brilliant** rule is fitted to chess.com's own labels. An offer is measured by a static exchange after the move (legal captures, cheapest attacker first): the opponent must be able to win at least 2 points, and more than the move itself captured. Eight factors then add up to a score: a better position afterwards and a defended piece raise it; being ahead in material already, leaving a piece behind while threatening as much elsewhere, winning as much back at once, recapturing, a piece that was already hanging, and an offer the opponent declined a move ago lower it. A sacrifice of the right shape that misses the limits by little is searched again four plies deeper (about one every five to eight games), because Stockfish often needs that to see it works. The weights are in `config.ts`, and the measurements in [`DECISIONS.md`](DECISIONS.md). chess.com uses another engine and does not publish its rule, so some labels will always differ.

The [`src/data/eco.json`](src/data/eco.json) database contains **7,982 positions from 3,865 openings** from [lichess-org/chess-openings](https://github.com/lichess-org/chess-openings), under CC0. It recognizes FENs, prefixes and transpositions. It is generated outside the browser; intermediate positions inherit the name of the opening already reached, not of a later variation. The exact revision and provenance are in `src/data/eco-source.json`. Neither the build nor the app queries any opening service. To update deliberately: `npm run update:openings`; to reproduce, set `OPENINGS_REVISION` to that file's SHA. Names from this source are in English. Not every theoretical move is in the database, and the engine may reject dubious lines.

The build splits the book into five files by group A–E, checked against the full source, and downloads them when a new analysis starts. Analysis runs several Stockfish engines at once, one per two logical cores (at most 6, and 2 on phones), each on its own position. Every search clears the hash and sets the position from scratch, so the result is identical to one engine; on a 12-thread laptop the Opera Game at depth 16 went from 44 s to 18 s. The initial interface loads about **293 KB of JavaScript (~99 KB gzip)**; the themed puzzle collection (~146 KB gzip) and each optional piece set are separate chunks loaded only when used. Restoring an analysis from IndexedDB avoids downloading both the book and the engine. Cancelling frees the interface even if the opening download is still pending; if it fails, the app explains how to retry.

## One click from chess.com

`npm run build` generates:

- `dist/extension/chrome/` and `dist/extension/chrome.zip`.
- `dist/extension/firefox/` and `dist/extension/firefox.zip`.

You can also download the ZIPs from “How it works” in the built app. On the dev server those ZIPs do not exist yet: run build and preview to download them.

**Chrome / Edge:** open `chrome://extensions` or `edge://extensions`, enable developer mode, choose “Load unpacked” and select `dist/extension/chrome`. The extension bundles the app, Stockfish and the ECO book. When a game ends, an **Analyze free** button appears and one click opens its analysis automatically. It works without a local server or a published URL. If you had an older version with a configured URL, clear that field and save to use the bundled app.

**Firefox:** open `about:debugging#/runtime/this-firefox`, “Load Temporary Add-on” and select `dist/extension/firefox/manifest.json`. It includes the same app and opens the analysis with one click when the game ends. It is MV3 with a background script (Firefox), while Chrome uses a service worker. A temporary installation disappears when Firefox closes. Permanent distribution requires signing/publishing on AMO; it has not been published to any store.

Extension 1.4.0 detects visible end-of-game signals, including on `/play/online` without a URL change. It reads the moves already rendered and validates the sequence with chess.js. It checks complete numbering and legality, and requires a rule-based ending or a match with the board pieces to avoid analyzing a partial list. It recognizes piece figurines. It sends the PGN to the bundled app through the URL fragment and starts the analysis automatically, even when the public API is blocked or has not published the game yet. If it cannot validate the moves, it automatically opens Share → PGN, reads and validates the official export, checks the game ID and closes that dialog. If that is not available either, it uses the link and the player with the public API. Third-party DOM may change; if no path works, import the PGN manually. It adapts to SPA navigation, avoids duplicating the button and removes it when another game starts.

It only requests `storage` and content-script access to chess.com. Stockfish runs in the extension's analysis tab. The CSP allows `wasm-unsafe-eval` for the WASM engine. Optionally, you can set an HTTPS or localhost URL in the options to use an app hosted elsewhere. Leaving it empty restores the bundled app.

**Bookmarklet:** in the app open “How it works” and drag the **Analyze free** link to your bookmarks bar. It is generated with the URL of the current deployment. Then open a finished chess.com game and click the bookmark. In browsers that block dragging, create a bookmark and paste the `javascript:` URL copied from the link. Some browsers/CSP policies block bookmarklets: use the extension or paste the PGN. There is no placeholder URL to edit in the code.

## Look and review

Layout and palette inspired by chess.com's game review: a green board with inner coordinates, an evaluation bar, players at the top/bottom with their accuracy, and a right-hand panel with the chart, coach, category summary, move list and controls at the bottom. Classification icons are original SVGs (`src/ui/icons.ts`) with the standard annotation symbols and equivalent colors; the Cburnett pieces are open source. No Chess.com graphic assets are used. On mobile the panel moves below the board. “Import game” reopens the form after an analysis.

The analysis runs on **your computer's** CPU, inside a WASM Web Worker in the browser. No positions are sent to a cloud. The public API is only queried when a game needs to be imported. The cache stays in that browser/device, with no sync between Windows and Mac.

## Safari on Mac (prepared, pending verification on macOS)

A MacBook Air M4 can run the web app and local Stockfish WASM. The Chrome/Brave folder does not install directly in Safari. The build generates `dist/extension/safari/` and `safari.zip`, with a dedicated manifest and the same bundled app. These are **sources for packaging**, not a signed extension or a ready-to-install Mac app.

On the Mac, with Node and **full Xcode** installed:

```bash
npm ci
npm run build
bash scripts/package-safari.command
```

The script uses `safari-web-extension-packager` (or the older name `safari-web-extension-converter`, depending on Xcode), creates `safari-project/` without overwriting existing projects and opens it in Xcode. Choose the macOS target and run the container app. Then enable OpenChess in **Safari → Settings → Extensions**, allowing it to access Chess.com. For unsigned testing follow Apple's development setup; for regular distribution the app must be signed/packaged. This conversion and the Stockfish flow inside Safari still need to be checked on a Mac: only Chromium/Brave and Firefox have been tested here. As an immediate alternative, the same Chrome package works in Brave for Mac.

References: [Apple's official packaging guide](https://developer.apple.com/documentation/safariservices/packaging-a-web-extension-for-safari), [running and testing a Safari extension](https://developer.apple.com/documentation/safariservices/running-your-safari-web-extension).

## Explanations and optional LLM

[`explainMove(position, move, bestLine)`](src/explanations/explain.ts) generates local, evidence-based text: mate in N, material loss in the PV, a verifiable knight fork and attacked squares around the king. It shows the correct move and the continuation. These are basic explanations, not a strategic coach.

The same module exports `ExplanationProvider` and `explainWithProvider`. You can implement an optional provider that receives the verified FEN, move and PV plus your own API key, passed explicitly on each call. No LLM UI is included and no key is stored or transmitted; the full analysis works for free. Any integration must be opt-in, consider the provider's CORS and must not alter the engine evaluations.

## Verification

```bash
npm run lint
npm test
npm run build
npm run verify:examples
npx playwright install chromium firefox
npm run test:e2e
```

- Unit: probabilities, perspectives, mates, thresholds, book and transpositions, sacrifices, PGN, API import/errors and the English/Spanish string tables. Vitest pins English (`tests/setup.ts`) so assertions do not depend on the host locale.
- Integration: **real Stockfish WASM in Node**, three legal PVs, restricted search, fool's mate, threefold repetition and cancellation. It uses the same npm binary as the browser.
- Examples: `examples/scholars-mate.pgn` and `examples/opera.pgn`. `verify:examples` writes auditable reports to `verification/*.json` and checks consistency, final mates and metric bounds. Depth 12 by default for a quick check; for 16 use `VERIFY_DEPTH=16 npm run verify:examples` in bash, or `$env:VERIFY_DEPTH='16'; npm run verify:examples` in PowerShell.
- E2E Chromium/Firefox: real WASM Worker, IndexedDB cache after reload, navigation, chart, errors, cancellation, API/fragment import with deterministic responses, the language switch (English ↔ Spanish keeping the analysis), the player's side at the bottom, and mobile/desktop screenshots in `test-results/`. They run against the production build, not engine mocks. The main suite runs with a Spanish browser locale and the language test with an English one.

Verified state on 2026-12-26: **70 unit/integration tests and 32 E2E tests pass, with no skips** (including the training flow: own-error puzzles, a themed exercise, progress, annotated PGN and appearance). Both extensions are really installed in isolated profiles and complete button → import → automatic analysis → SPA navigation. Chrome configures the URL through its options page; Firefox uses its `browser.storage` API from the real extension context, installed temporarily through RDP (the same development protocol web-ext uses). Playwright does not drive Firefox's internal `moz-extension://` pages, so that setup is done through RDP, only in the test profile. The Firefox package validates with `npx --yes web-ext lint --source-dir dist/extension/firefox --no-input` with no errors (static-analysis warnings for the escaped HTML templates and the Stockfish loader are documented in DECISIONS.md). Tests also cover underpromotion, local variations, the bookmarklet, hosting under a subfolder, lazy ECO loading, cache without the book downloaded, network errors and download cancellation. Decisions and results are in [`DECISIONS.md`](DECISIONS.md).

## Continuous integration and hosting

The [`verify.yml`](.github/workflows/verify.yml) workflow runs lint, unit/integration tests, the build, the example verification and the E2E suite on every push to `main` or `master`, on pull requests, or manually. Reports and screenshots are uploaded as a workflow artifact.

The app is not published anywhere by default. To host it, serve `dist/` over HTTPS (for example with GitHub Pages or any static host) with correct MIME types for `.js` and `.wasm`. The site can live under any subfolder: Vite uses `base: './'` and the Worker/chunks respect subfolders. No SPA redirects are needed because import routing uses URL fragments. If you want the extension to use a hosted copy instead of its bundled app, set that URL in its options; the bookmarklet generated on a hosted copy already points to it.

## Known limits

- Standard chess only and one PGN game per input; 500 KB and 1,000 plies maximum. Moves after a terminal state are rejected.
- Deep calculation can drain battery and take time, especially on mobile. There is no parallel search and no artificial time limits pretending a depth was reached. If a search exceeds 180 seconds the user is notified and can retry at a lower depth. With mate the engine may finish before the requested depth; the real depth is shown per position.
- Special labels are conservative heuristics. Accuracy and the win% model do not depend on Elo, time control or clock. They do not match commercial platforms exactly.
- No Syzygy tablebases, no Chess960, no saved variation tree (the variation is linear and not persisted) and no LLM provider connected by default.
- The public API may delay publication, rate-limit requests or omit private/ongoing games. Looking up very old archives by link without a month can be slow. The extension uses validated visible moves or the official Share → PGN export; the API is the fallback. If Chess.com changes both interfaces, the PGN has to be copied manually.
- The extension has not been signed or distributed in stores. Interface tests use deterministic API responses so they do not depend on mutable data.

## Structure and licenses

```text
src/engine/          UCI, browser Worker and Node transport
src/classification/  thresholds, rules, sacrifices, openings and accuracy
src/chess/           PGN/FEN validation and SAN lines
src/chesscom/        public API, links and bookmarklet
src/analysis/        orchestration and IndexedDB cache
src/explanations/    local rules and LLM extension point
src/training/        clocks, phases, annotated PGN, puzzles, progress, trainer UI
src/data/            ECO book and the CC0 Lichess puzzle selection
src/ui/              board, chart, DOM and styles
src/i18n.ts          English/Spanish interface strings
extension/           Chrome/Firefox/Safari MV3, options and _locales
tests/               unit, integration and E2E
examples/            two demo PGNs
verification/        real Stockfish reports
```

This project is distributed under **GPL-3.0-or-later**, see [`LICENSE`](LICENSE). **Stockfish is GPL v3** and Chessground GPL-3.0-or-later. The engine license is copied to `dist/engine/COPYING.txt` and its version is recorded in `manifest.json`. The opening database is CC0 and its license is also included in the build. If you redistribute binaries, keep the notices and provide the corresponding source code and build instructions as required by the GPL. The app's code must accompany your distribution under the same license.

Sources and notices: [Stockfish.js v19.0.1, code and build](https://github.com/nmrugg/stockfish.js/tree/v19.0.1), [Stockfish](https://github.com/official-stockfish/Stockfish), [Chessground](https://github.com/lichess-org/chessground), [chess.js (BSD-2-Clause)](https://github.com/jhlywa/chess.js), [idb (ISC)](https://github.com/jakearchibald/idb). See [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md).

Import reference: [chess.com public API and independent tools policy](https://support.chess.com/en/articles/9650547-what-is-the-pubapi-and-how-do-i-use-it). MV3 reference: [background in Firefox and Chrome (MDN)](https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/manifest.json/background).
