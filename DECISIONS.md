# Decisions

## Interface redesign, light and dark themes · 2026-12-26

- The user asked for a redesign with a single written system and with the sources of their Spalliera website. Base: Apple Human Interface Guidelines. From apple-style-web (MIT, credited) come the greys, glass, easing, ink pill buttons, segmented control with a sliding thumb and range slider, reworked for a dense app. bowen31337/apple-design has no licence: only ideas (tracking by size, feedback on press), no code. Instrument Serif (OFL), also from that website, is used only for headlines and opening names.
- The rules are at the top of `src/ui/style.css`: closed scales for spacing and type, two weights, breakpoints 600/840/1200. Colour belongs to the board and the move grades, so the main action is ink and green is left for links and focus. The previous chess.com-like look (charcoal, green 3D buttons, white speech bubbles with a knight) is gone, and decorative emoji were replaced by line icons drawn for the app.
- Every colour is one `light-dark()` value, so both themes live in one place. The theme follows the system unless chosen in Appearance. `light-dark()` and `round()` need Chrome 125, Firefox 120 or Safari 17.5 (2024); older browsers are not supported any more.
- White and Black keep their real colours in both themes (evaluation bar, chart, accuracy cards, scores), because there the colour is the information.
- Summary: result, accuracies and “Start review” first; the button used to be under the whole table. Moves: the list goes before the engine lines, the “analysis complete” note leaves on the first move, and following the game scrolls only the list, not the panel or the page.
- Accepted exceptions: board coordinates scale with the board; move rows are 32 px high with a mouse (44 px on touch); the white symbols inside the grade icons keep chess.com's familiar colours, with contrast below 3:1, and always have a text label or name.

## Labels by rating, Great and deeper sacrifices · rules version 6 · 2026-12-25

- chess.com says its expected points depend on the player's rating, but not how. Replaying its published bands (2/5/10/20 pp) over 31,216 labelled moves of titled players reproduces 50% of its labels with Lichess's win curve and 79% with one twice as steep (k = 0.0075). At the other end, 438 chess.com accuracies of players rated 195–1214 are best explained by k = 0.0021. The app now interpolates between both by the rating in the PGN (`CONFIG.curve`). The titled ratings are not in the data: 2650 is an assumption, and everything between 1200 and that is interpolated. Below 1000 the curve stays flat, because the fit does not improve by lowering it.
- No public data has chess.com's labels for whole games of weaker players, so at that level the bands rest on the accuracy fit, not on labels.
- Accuracy is now `100 * exp(-0.12 * average loss)`, a move counting at most 20 pp. Mean error 3.2 points on those 438 (5.6 with the volatility and harmonic means of version 5), with two constants instead of five. Slope, cap and decay were fitted on the same games; with the slope and cap cross-validated the error is the same.
- Great: in a sample of 223 Great and 311 Best moves, weighted to their real frequency (one to eight), the old rule scored F1 0.24. What matters is being the only good move without simply capturing or recapturing, more so after an opponent's error. F1 0.68, and 0.65–0.70 on each half.
- A forced mate missed while still at +6 or better, or allowed at −10 or worse, is Good, as on chess.com.
- Miss was not changed: no simple rule on evaluations reproduces chess.com's (best F1 0.28).
- Brilliant: below 1700 the loss and win limits use the player's curve. Sacrifices that fail them by little are searched four plies deeper. On the 86 unseen games it finds 87 of 104 (82 before) with 117 marks; in the mixed-level games, 84 of 100, and 34 of 43 below 1000 before the deeper search (31 before). A deeper search for every sacrifice was not better, and dropping those that are not Stockfish's first move loses more than it gains.

## Brilliant moves measured against chess.com, accuracy scale and fixes · rules version 5 · 2026-12-25

- The user kept seeing Brilliant moves on chess.com that OpenChess did not mark. This time the rule was measured against real labels, at depth 16 with the app's engine. Sources (data only, kept in the git-ignored `private/`, no code or model copied): the Game Review labels of 77,696 moves from 1,005 titled-player games published by Dash1971/open-brilly-finder (AGPL-3.0), and the 100 games of mixed level, one known Brilliant each, of chessigma.com/benchmarks/brilliant.
- What the labels show: every Brilliant in both samples leaves a knight, bishop, rook or queen to be won by a static exchange, for more than the move captured, and almost none answers a check. Three of our filters were wrong: a loss of at most 2 pp (chess.com demands *its* engine's first choice, and Stockfish often disagrees by a few points), not already winning (chess.com marks them anyway) and no threat of our own (that only matters when the piece on offer is not the one that moved).
- New rule: the offer above, loss ≤5 pp (so a Brilliant never contradicts our own Inaccuracy band), ≥45% afterwards, and a linear score of eight board factors ≥0. Weights: logistic regression on the first 279 games, rounded, cut-off at 40% estimated probability, which favours finding them over precision. A 28-factor version was no better, and no extra search is needed.
- Result on 86 games never used for the fit (104 Brilliants): the old rule marked 67 and found 42; the new one marks 112 and finds 82 (79% found, 73% confirmed). In the 100 mixed-level games: 41 found before, 80 now; below 1000 Elo 31 of 43. The rest is mostly chess.com's engine preferring other moves. Weaker players get more generous labels, and no public data covers their full games, so there is no rating term.
- Rejected: copying the open-brilly-finder model (AGPL, 400 trees, trained only on titled players, finds about 7 in 10) and WintrChess's rule (GPL-3.0; 45 of 100 in the chessigma benchmark).
- Accuracy: the per-move decay goes from 0.04354 to 0.06 and the mean from half and half to 87% weighted + 13% harmonic, fitted on 219 of the user's games with chess.com's figure. The mean error drops from 7.7 to 5.6 points and the bias from +3.0 to −0.2. Win percentages and category bands do not change. Records saved before are converted on reading with a linear fit so the trend does not show a false drop.
- "Analyze all" skips games already recorded at that depth with the current rules (a month of over 20 games used to start again from zero), leaves out a game where Stockfish hangs instead of stopping, and the cache keeps 100 analyses (about 150 KB each).
- Solving a puzzle, card or drill before it is due no longer moves it up a box: four quick repeats used to mark it as mastered.
- Explanations now say what the opponent's best reply does (mate, winning a piece, double attack) or what material was there to win. Two new error tags, `allowsMate` and `missedWin`, feed the recommended exercises.
- Training data can be saved to a JSON file and loaded back; loading merges and keeps the copy with more attempts. Progress can be filtered by time control.
- “How it works” and “Import game” did nothing visible while training was open: help is now shown there, and importing leaves training.

## Convert your advantage · training DB version 4 · 2026-12-20

- The user's games show many won positions thrown away. Each analysed game of theirs that they drew or lost gives at most one drill: the first position, with them to move, where their win% is at least 80 (about +3.8), provided a later position falls to 60% or less. A position that stays winning to the end (a loss on time, say) is not a drill. It is played out against Stockfish at the chosen level with no take-backs; only a win counts, scheduled with the same Leitner boxes as puzzles. Drills live in their own store (`conversions`) and are only created when a game is analysed, because records do not keep evaluations.
- Reference projects read, none copied: WintrChess (GPL-3.0, compatible, useful later for brilliant moves), Lichess `lila` (AGPL, its practice goals inspired "win this position"), freechess (CC BY-NC-SA, excluded) and ChessLens (no licence file, ideas only).

## Brilliant moves closer to chess.com · rules version 4 · 2026-12-19

- The user saw many moves marked Brilliant on chess.com that OpenChess did not mark. The main cause: we only counted a sacrifice the engine's line *accepts*. chess.com counts "a good piece sacrifice" also when the piece is left hanging and taking it loses, which the engine's line never shows because it declines the capture.
- A sacrifice is now also *offered*: after the move, a static exchange (legal captures only, cheapest attacker first, via chess.js) wins at least 2 points from a knight, bishop, rook or queen. Taking it must really be bad, and that already follows from the move's evaluation (loss ≤2 pp and ≥45% after it).
- Both kinds are measured against the safest legal move, so escaping a fork or a pin with one piece is not a sacrifice. This also removes an older false positive of the accepted-sacrifice rule.
- "Not already winning without it" now uses the best line whose first move differs from the played move, instead of always the second line.
- This supersedes "moving a piece to an attacked square is not enough" below; a piece that is merely attacked still is not enough, the exchange must lose material. Grades change, so the rules version (part of the analysis cache key) goes from 3 to 4: cached analyses are recomputed.

## Openings from chess.com, Staunton pieces and wood by default · 2026-12-17

- Imported chess.com games (store `library`, training DB version 3) keep only the PGN without clock comments, colour, result, date and opponent. They feed the opening tree, the suggested repertoire and the "Your openings" summary, but are never analysed automatically: analysing hundreds of games would take hours. A move's error rate is errors over *graded* games, so unanalysed imports never hide an error habit. An analysed record of the same game (matched by the PGN `Link`) replaces the import.
- The tree reads only the first moves of each PGN with a small move-text parser instead of `loadPgn`, cached by text: hundreds of games open instantly.
- Openings are grouped by family, the ECO name before the colon, with the line where the family is first reached in most games.
- Pieces: the user wanted pieces like their chess.com board (realistic, shaded Staunton). Every Lichess set in that style is NonCommercial, so the default is a CC0 Staunton set (kmar "meridian_shaded") recoloured ivory and charcoal with a tighter viewBox; the wood board is the default board. Kaneo stays as an option.

## Faster analysis, opening repertoire, play and guess the move · 2026-12-17

- Speed: a pool of single-threaded engines (`src/engine/pool.ts`) analyses different positions at once; `analyzeGame` issues every search up front and classifies in order afterwards. Results are bit-identical to one engine because each search starts with `Clear Hash` and a fresh `position` (checked by an integration test and by comparing a full depth-16 analysis in the browser). Size: half the logical cores, at most 6 (each engine is about 40 MB), 2 on touch devices. Measured on 12 threads: 1 engine 44 s, 4 engines 22 s, 6 engines 18 s. Rejected: multi-threaded Stockfish (non-deterministic, needs cross-origin isolation that GitHub Pages cannot set), keeping the hash between positions (non-deterministic), shallower book moves (named lines are not always good) and a quick-then-deep two-pass review (grades would change under the reader).
- Repertoire: built from the user's game records, which now keep `early` (grade, loss and Stockfish's move for the user's first 30 plies); older records still feed the tree but without error marks. One card per (colour, position without move counters), so transpositions share a card. A habit counts as bad when at least half of its games graded it inaccuracy or worse; then Stockfish's move from those analyses is suggested. "Update" never overwrites a choice or its review history. Cards live in the `repertoire` store of `openchess-training` (database version 2). The book is the bundled CC0 ECO set, loaded lazily; it has no popularity data, so book moves without games are folded under "Other book moves".
- Play: a dedicated engine; searches are never aborted (aborting a UCI exchange terminates the worker), a stale reply is ignored. Levels 4–10 use UCI_Elo (Stockfish's calibration starts at 1320), 1–3 add depth limits and Skill Level; labelled as approximate. Games against Stockfish (Event "OpenChess vs Stockfish") produce puzzles but no progress record.
- Guess the move reuses the cached analysis (top three lines at the analysis depth); other guesses are scored with a `searchmoves` search at the same depth on the shared explorer engine, serialised with the puzzle free play and repertoire evaluations.

## Pieces, board and sounds closer to chess.com · 2026-12-15

- The user found the synthesized sounds unpleasant and prefers chess.com's look. chess.com's Neo pieces and sounds are proprietary, so we use free equivalents: Kaneo (CC BY 4.0, drawn after Neo) as the default set, bundled with the page to avoid a flash of cburnett, and recorded wooden-piece sounds from PyChess (GPL-3.0-or-later). Lichess's standard sounds are non-free and its other sound packs are AGPL or NonCommercial, so they are excluded.
- Sounds are small WAV files (about 70 KB in total) fetched and decoded on first use with Web Audio; castling has its own sound.
- After a puzzle ends the board stays playable: the user's move is applied and the shared explorer Stockfish answers at depth 12. Free play never changes the puzzle result or its schedule.

## Training and appearance · extension 1.4.0 · 2026-12-15

- Goal from the user: help them improve, with exercises on what they fail and a more polished design using open-source resources.
- Training lives in `src/training/` as pure modules (clock, phases, pgn, puzzles, insights) plus `store.ts` (IndexedDB) and `ui.ts`, so the logic is unit-tested without a browser and `main.ts` only wires it up.
- Identity: a game counts as the user's only when one of their usernames plays it (remembered chess.com player plus extra names). Example games and other people's games never pollute progress.
- Own puzzles: blunders, mistakes and misses of the user's side. Accepted answers are every MultiPV first move within the "excellent" band (2 pp) of the best, so several good moves pass. Leitner boxes with intervals 10 min / 1 / 3 / 7 / 16 / 35 days; a hint or reveal counts as a miss.
- Themed exercises: the Lichess puzzle database is CC0 but 311 MB. `scripts/prepare-puzzles.mjs` streams only the start of the file (sorted by PuzzleId, effectively random), keeps 24 well-rated puzzles (deviation ≤85, popularity ≥85, ≥300 plays) per theme and rating band, and stops: 3,166 puzzles, 146 KB gzip, lazy-loaded. Mate-in-1 above 2200 and smothered mates above 1800 are scarce, as recorded in `puzzles-source.json`. Validated in unit tests (every move legal, every theme ≥20 puzzles).
- Recommendations map the explanation tags of the user's own errors (material, mate, fork, king), the weakest phase, misses, blunder rate and time trouble to Lichess themes; themes failed in previous sessions come first. The puzzle rating is a simple Elo with K 40 for the first 20 puzzles, seeded from the user's game rating.
- Phases follow Lichess's Divider in spirit (≤12 majors/minors or a sparse back rank starts the middlegame, ≤6 the endgame; book moves stay in the opening; middlegame by ply 24 at the latest). It is a heuristic and only used for statistics and advice.
- Clocks are read from `[%clk]` comments of the main line; time spent includes the increment. Time trouble: under 10% of the base (minimum 10 s), or 30 s when the control is unknown.
- Design: piece sets copied from lichess-org/lila at a pinned commit, only licences without NonCommercial clauses (sets such as maestro, california, cardinal, staunty or alpha are excluded). They are inlined in per-set CSS chunks scoped to `.board-shell`, so previews in the dialog keep their own pieces. Lichess board images and sounds are AGPL/non-free, so board colours are our own CSS and sounds are synthesized with Web Audio. Inter (OFL) via npm, no CDN.
- The annotated PGN uses standard NAGs ($1 $2 $3 $4 $6), `[%eval]`, `[%clk]` and a variation with the engine's alternative after each inaccuracy, mistake, miss and blunder, wrapped at 80 columns.
- The analysis cache format and rules version are unchanged; old cached analyses work with every new feature (clocks are re-read from the stored PGN).

## Your side at the bottom · extension 1.3.1 · 2026-12-11

- The user's own side is shown at the bottom, as chess.com does. The extension reads the orientation of chess.com's board element (`flipped` means Black at the bottom; chess.com always draws the signed-in player's games from their side) and passes `orientation` in the URL fragment; the background only forwards `white`/`black`.
- The app uses that hint for the imported game and remembers the bottom player's name in `localStorage` (`openchess-me`), as it does with the username searched in the User tab (also used to prefill that field). Without a hint, a game whose Black player matches the remembered name is shown flipped. The first visible member link is not used as identity, because it may be the opponent.
- The manual flip button is unchanged and does not overwrite the remembered player. The orientation survives a language switch.

## English/Spanish interface · extension 1.3.0 · 2026-12-11

- The interface is bilingual. English is the reference language and Spanish is a second table in `src/i18n.ts`, typed as `Record<MessageKey, string>` so a missing Spanish key fails `tsc`. No i18n library was added: a flat table with `{placeholder}` interpolation is enough and keeps the bundle small.
- The language comes from `localStorage` (the user's explicit choice) or `navigator.languages`; anything other than Spanish falls back to English. The EN/ES switch rebuilds the page through a reload, saving the PGN, depth, selected move and whether an analysis existed in `sessionStorage`; the analysis is then restored from the IndexedDB cache. This avoids re-binding every static element at runtime.
- Errors thrown by the engine, PGN parser, chess.com API and classifier use the same table, so they appear in the active language. `Grade` gains an optional `reasonKey`; the display translates it and falls back to the stored text for older cached analyses. Move explanations are re-derived from the stored lines when shown, so cached analyses also follow the language. Cache keys and rules version are unchanged.
- Category labels in `CATEGORY` are getters that follow the active language; colors, icons and thresholds are unchanged.
- The extension uses WebExtension `_locales` (`en` default, `es`), `__MSG_*__` in the three manifests and `i18n.getMessage` with English fallbacks in the content script, background and options page. Version bumped to 1.3.0. The chess.com end-of-game detection still matches both English and Spanish site text.
- Vitest pins English in `tests/setup.ts`; Node exposes the host locale through `navigator`, which would otherwise make assertions machine-dependent. The main E2E suite runs with an `es-ES` browser locale, and a new E2E case checks English detection and switching to Spanish while keeping the analysis.
- README and DECISIONS are written in English for the repository.

## Extension with built-in analysis · 2026-12-06

- The user asked to finish a game and analyze it with one click. Version 1.1 bundles a copy of the app, Stockfish WASM and ECO inside each extension. By default it opens its own app/index.html and needs no server, publication or configured URL. The previous alternative URL remains supported and can be cleared from the options.
- The button requires visible end-of-game signals and is removed when another active game is detected. Changes are observed on the same /play/online page, as well as archive links and SPA navigation. Installing in the browser is still a required first step.
- To avoid publication delays and Cloudflare blocks on the API, the moves already rendered are read first. Chess.js validates SAN and figurines, numbering from 1 and continuity. The final board is checked when available. Without a board a terminal position is required. Incomplete sequences are never sent as complete games. If the list cannot be validated, the link-and-user fallback is kept. If that also fails, a PGN is required.
- Names are only assigned with explicit colors. The order of players on the page can be inverted by the board orientation, so White/Black are used as a fallback.
- The content script bundles chess.js for the rules, and Stockfish runs in the new analysis tab. The CSP allows wasm-unsafe-eval for the local engine. Only the storage permission and the chess.com content scripts are kept.
- The ZIPs include nested files and the licenses. Installation links and the bookmarklet are hidden inside the extension's app, where they are no longer needed.
- Build, lint, 25 unit/integration tests and 22 E2E tests pass with the new package. web-ext reports zero errors and 11 static-analyzer warnings when the full app is included: ten innerHTML assignments in templates and one analyzer limitation in Stockfish's original minified loader. External fields in the templates are escaped with escapeHtml or written with textContent/value. These are warnings to justify in a store review, not a publication or signature already made.
- Extended verification in isolated Chrome/Firefox profiles. The fixture goes from active to finished without changing URL, shows a single button, recognizes a knight icon, opens the bundled app and completes a depth-16 analysis with the API fully blocked. The button disappears when another game starts. Verification uses DOM fixtures, not a game on a real Chess.com account. Third-party DOM may change.

The historical decisions about a mandatory URL and the extension as a launcher are superseded by this section.

- 2026-12-06: initially empty repository. Vite + TypeScript without a framework and Chessground, to keep a small static build. Original interface (initially in Spanish), with no chess.com visual assets.
- Stockfish from npm, single-thread lite WASM, MultiPV 3 and depth 16 by default. It needs neither SharedArrayBuffer nor COOP/COEP headers, so it is compatible with GitHub Pages. The version is pinned in package-lock.json and the binaries and license are copied into the build.
- Stored evaluations are always from White's side; UCI speaks from the side to move. Rule-based draws take precedence over the engine evaluation. The UCI history is kept for repetitions.
- Categories are transparent heuristics, not a replica of chess.com's proprietary algorithm. All thresholds live in classification/config.ts. Brilliant requires legal material evidence and line confirmation; moving a piece to an attacked square is not enough.
- Lichess-style accuracy: the public per-move formula and a combination of the volatility-weighted mean and the harmonic mean. Implementation differences are documented.
- Links cannot be resolved directly to a PGN through the documented public API: the app offers search by user/month; the extension passes visible context and the app queries public archives. Private endpoints are never used.
- Explanations are deterministic rules. explainMove(position, move, bestLine) and an optional adapter are exposed; no games or keys are sent to third parties by default.
- An MV3 extension is created with Chrome/Firefox variants, with no engine on chess.com, plus a bookmarklet configurable for the real deployment URL. No published hosting can be assumed.
- Stockfish pinned to 19.0.1. Each search uses a cleared hash; if the real move is not among the three PVs it is evaluated with searchmoves at the same depth. Root scores and child-search scores with different horizons are never compared directly. The analysis of every position is also stored for navigation.
- Brilliant does not automatically exclude a move that uncovers mate: the trivial advantage is checked on the second choice. Requiring win% <90 on the best evaluation would discard correct tactical sacrifices that force mate. The sacrifice evidence must persist after the sacrificing side's own reply; Bxh7+ gives up two net points (bishop minus pawn), not three.
- The real depth of a mate can be lower than requested. It is shown for each position. Terminal evaluations carry the winner's sign; the UI shows 1–0/0–1 instead of a fictitious distance to mate.
- Accuracy is Lichess-style with harmonic and volatility-weighted means, without promising equality with Lichess or chess.com. The differences are in the README.
- Firefox MV3 uses background scripts and minimum version 142 (which supports data_collection_permissions). Chrome uses a service worker. The app URL is configured once, because no remote deployment was provided. The bookmarklet derives the URL from the current deployment.
- API tests use deterministic responses; the real API was also checked with erik/2024/01: HTTP 200, CORS *, 81 games. No callback endpoints or scraping are used.
- Browser tests need to run outside the local network sandbox, which blocks sockets to 127.0.0.1. This does not change the app's behavior.
- Both PGNs verified with real Stockfish at depth 16: Morphy 98.4 / opponents 79.9; Scholar's mate White 89.3 / Black 16.9. Scores, labels and per-move losses are stored in verification/. The figures vary if the depth or the engine changes.
- The initial hand-picked ECO selection was replaced by 3,865 openings / 7,982 positions from lichess-org/chess-openings (CC0), pinned to the SHA in eco-source.json. FENs are generated outside the browser to avoid thousands of PGN replays on load. Prefixes inherit the name already reached. The book does not take precedence when there is a mate: the database also contains traps such as fool's mate. Cache version bumped to 2.

## Verified wrap-up · 2026-12-06

The user resumed the work after a pause. The real Firefox installation, the visual review of the finished analysis and the ECO book optimization were completed.

### Decisions on resuming

- Firefox is installed temporarily in an isolated profile through its local RDP: getRoot → addonsActor → installTemporaryAddon. The test queries the extension targets, discards the debugger's empty document and configures its browser.storage API from the real context. Clicks on chess.com and the subsequent analysis are tested with Playwright. No user profile or preference is touched and extension signing is not disabled. Chrome configures its URL through the options page. Firefox's internal pages are not instrumented with Playwright.
- The ECO book is split into five groups A–E, derived from eco.json by prepare-openings.mjs. They are regenerated when the source is updated and before dev/build. A test checks full equality of positions and labels. The algorithm and the accuracy reports do not change.
- The core and the book are imported when analyzing, after checking IndexedDB. Initial JavaScript drops from ~1.2 MB to ~110 KB (~40 KB gzip). No chunk exceeds 350 KB and the Vite warning disappears. The cache avoids downloading the book and the engine.
- Cancelling stops waiting for a slow import immediately; later errors are still observed without overwriting the cancelled state. The engine manifest also receives the AbortSignal. If downloading the core or the book fails, an error with instructions to reload is shown.
- Screenshots wait for board animations to finish, so real positions are inspected without pieces mid-move.

### Final verification

- Build and lint pass, with no Vite size warnings.
- 25 unit/integration tests pass: real Stockfish WASM in Node, perspectives, MultiPV, restricted searches, missed mates, Morphy's sacrifice, repetitions, cancellation and fidelity of the ECO chunks.
- 22 E2E cases pass, with no skips: real app and extensions in Chromium/Firefox, WASM, cache, slow network/download error, API/fragment import, navigation, chart, cancellation, mobile/desktop, pieces, variations, underpromotion, bookmarklet and hosting under /chess-analyzer/.
- Firefox: temporary installation confirmed and manifest without warnings; web-ext lint 10.9.0 with no errors or warnings. The test setup uses the real extension API; the options page is covered in Chrome and its sources are shared.
- Screenshots of the finished analysis on desktop and mobile were inspected visually. They are saved in test-results/ when running E2E.
- Both PGNs were re-analyzed at depth 16: Morphy 98.4 / opponents 79.9; Scholar's mate White 89.3 / Black 16.9. Full reports in verification/.

### Delivery and limits

- No mandatory implementation or verification tasks remain. Special labels are transparent heuristics; accuracy and engine strength have the limits described in the README.
- Links without context need the username of a player because the public API does not resolve IDs directly. The extension and the bookmarklet provide the visible context when available.
- Chrome/Firefox folders and ZIPs are delivered in dist/extension/, plus the full static build in dist/. The deployment URL is configured once in the extension.
- At that point no remote had been created, GitHub Pages had not been published and no extensions had been signed for stores. The README and the workflow allow doing so later.

### Commands

```powershell
npm run dev
npm run lint
npm test
npm run build
npm run test:e2e
```

E2E needs access to local sockets; in a sandboxed environment use an execution mode allowed outside the network sandbox. Do not run E2E suites simultaneously: they share test-results/.

## Visual review and Safari · 2026-12-06

- The charcoal/green tones and the layout from the user's screenshots are adopted: board on the left; summary and review in the right panel. The ten categories stay in the Summary tab rather than in a footer block. On mobile the panel stacks to keep a usable board.
- Chessground is kept with open-license Cburnett pieces; the board colors are our own. Chess.com's proprietary assets are not downloaded or included. No exact copy of their pieces or classifications is promised.
- The Moves tab shows an icon and name per move. The top card adds SAN, type, evaluation and best alternative. A badge on the destination square respects board flipping; it is hidden while trying unevaluated variations. The chart uses points with the classification colors.
- When finished the importer is hidden, and can be reopened with Import game. Summary is the initial view; Start review and navigation open Moves.
- Evaluation, rules, thresholds, accuracy and the engine cache do not change. The work happens on the local CPU through WASM/Worker, with no analysis server or sync between devices.
- A Safari MV3 source package is added (background scripts/module) along with a conversion script for macOS/Xcode, compatible with the current name safari-web-extension-packager and the older converter. Signing, installing and actually running in Safari remain pending on a Mac: this Windows environment cannot verify them. This limit is documented explicitly; the ZIP is not advertised as an installable Mac app.
- While testing in the user's Brave, the route /analysis/game/live/{id}/review was found. It is normalized to the canonical public link and a unit and E2E regression were added, keeping the finished-games filter.
- Verification: build and lint pass; 26 unit/integration pass; 22 E2E pass in Chromium/Firefox and the two extension cases were repeated after fixing the /review route. Summary, Moves and mobile screenshots inspected. Extension 1.2.0 reloaded in the user's Brave.

## Just-finished games · extension 1.2.1 · 2026-12-06

- Failure observed in Brave: reading the move list did not produce a valid PGN, the app fell back to the public API and that search did not find the game. It was later confirmed that the full PGN was available in Share → PGN. A later API query already included the game; the initial failure is not attributed to a specific delay or cache without evidence.
- The official export is added as an automatic fallback before using the API. The Share interface is opened, PGN is selected, the sequence is validated with chess.js and, when present, the Link header must match the current game. Hidden, invalid or other-game fields are ignored and only the dialog opened by the extension is closed. No private endpoints, downloads or the clipboard are used.
- Current /game/{id} links are also accepted, in addition to /game/live/{id} and their review routes. The ban on analyzing ongoing games is unchanged.
- Waiting for the export is capped at six seconds; a URL or game-state change cancels that import. The public API is kept as the last fallback and the error explains how to get the PGN manually.
- Build and lint pass. 27 unit/integration tests and 22 E2E tests pass. The new regression opens Share → PGN with the API fully blocked and no move list, in both Chromium and Firefox. Version 1.2.1 was reloaded in the user's Brave and their real game was imported automatically with 55 half-moves, starting Stockfish at depth 16.
- Final check in the real Brave: “Análisis completo · 55 medias jugadas · profundidad 16. Guardado en este dispositivo” (“Analysis complete · 55 half-moves · depth 16. Saved on this device”). The result was left open for the user.
