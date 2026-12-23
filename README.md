# ChessTracker

ChessTracker analyzes a player’s recent games to build a skill radar and a playstyle profile.

Player search imports completed rated games from Chess.com and Lichess.
The labeled sample profile previews the eight skill axes and seven playstyle measures.

## Run with background analysis and history

With Docker Compose v2 installed, start the development stack from the repository root.

```sh
docker compose up --build
```

Open [ChessTracker](http://127.0.0.1:5174), find a real player and open their profile.
Once the server accepts a job, close the tab and revisit the same profile, speed
and game window to see progress or the finished chart. **Cancel analysis** stops
the job. Select **History** to reopen an earlier window. **Back to latest** returns
to the current chart. A browser key grants access across visits from this site
in the same browser profile. Clearing site storage loses that access.
The sample dashboard never uploads results.

PostgreSQL keeps jobs and results on a persistent volume. FastAPI and a dispatcher
queue work through Redis. A Celery worker runs the shared JavaScript scorer and
Stockfish engine. Alembic migrates the database before the services start.
The [local API reference](http://127.0.0.1:8000/docs) describes the request and
response shapes. Run `docker compose down` to stop the stack and retain the history.

See the [Phase 2 walkthrough and verification guide](docs/phase-2.md),
[architecture and seven-phase roadmap](docs/architecture.md) and
[Phase 1 guide, tests and measured baselines](docs/phase-1.md).

## Run the browser-only version in VS Code

Requires Node.js 22.12+ (Node.js 24 is used on this workstation).

```sh
npm ci
npm run dev
```

Open the Local URL printed by Vite, normally `http://127.0.0.1:5174`. The VS Code tasks are **Start ChessTracker**, **Build ChessTracker**, and **Test sample data**. Press **Ctrl+Shift+B** to build.

## Included

- Responsive desktop and mobile layout with keyboard-accessible navigation.
- Public player lookup on Chess.com and Lichess.
- Rapid, Blitz, and Bullet views; 30/100/300-game sample windows.
- Rating trend, skill fingerprint, score cards, and tactical breakdown dialogs.
- Win/draw/loss match filters and sample game review dialogs.
- Sample profile links that preserve the player, time control, window, and view.
- Interactive radar points that show skill scores on hover, tap, or keyboard focus.

Choose a platform, enter a username, and select **Find player**. Select
**View profile** to open the player’s bookmarkable ChessTracker page. It analyzes
up to 30 games by default in the selected time control. Use the game window
control to request up to 100 or 300 games.

Switching between Rapid, Blitz and Bullet keeps any analysis already running
for the same player and game window. In browser-only mode, changing the player
or window, or leaving the profile, stops unfinished work. The Compose stack
keeps accepted jobs running independently of the tab.

ChessTracker reuses completed results for one hour after analysis. Select
**Refresh** to check for new games sooner. The current chart stays visible
while the update runs. This browser keeps up to 24 results, separated by
platform, username, time control and game window. It saves the skill and
playstyle summaries without the game moves. If browser storage is
unavailable, results can still be reused until the page reloads.

## How live decisions are graded

Stockfish.js 19 Lite runs in a single-threaded WebAssembly worker in the
browser or on the server. Both paths use the same grading functions.
For each eligible position before the player's move, a 6,000-node search
scans up to three candidate lines. A 24,000-node search checks qualifying
positions again and determines which skills apply. The same search serves
all applicable skills. If the move played is missing from those lines, a
separate 24,000-node search evaluates that move from the same position.
Opening Theory and Simplification have no separate spokes. Trades still count
when they test another skill. Live analysis does not load an opening book.

All eight live skills use the same four grades. Expected score is the
engine's win estimate plus half its draw estimate, from the player's side.
The first matching row applies. A centipawn is one hundredth of a pawn.

| Points | Decision |
| --- | --- |
| 100 | Best move or equivalent within 25 centipawns and 3.5 percentage points of expected score |
| 60 | Still winning (expected score at least 75%) or within 80 centipawns and 12 percentage points |
| 20 | Retains at least 42% expected score or stays within 160 centipawns and 25 percentage points |
| 0 | Larger loss or allowing a forced mate |

When a forced mate is available, matching or improving its length earns
100. A slower forced mate earns 60. A non-mating line can earn up to 60
based on the remaining expected score. Missing or too-shallow evaluations
are skipped. Seven spokes average weighted grades and round down. Tactical
Execution uses the difficulty model below. Only a perfect set reaches 100. Each spoke
requires five decisions across at least three games, otherwise it shows
**Limited evidence**. A single game can contribute at most half the total
weight. This prevents one extended ending from dominating the profile.

## Game phase and skill

One radar combines the games in the window. The worker tags decisions by
the position before the move and retains the count and total raw grades by
phase for each skill. A combination belongs to the phase where it began.
Phase tags have no effect on the tactical difficulty or the grade.

The opening lasts through move 12 at most and ends sooner when fewer
than three knights or bishops occupy their original home squares. The
endgame begins when non-pawn material drops to eight units or less.
The middlegame covers the positions in between. Phase tags move forward
only. A promotion can increase the material again without restarting the
middlegame. The Endgame Technique spoke keeps its own material check.

## Tactical Execution pilot

The two Stockfish searches classify the opportunity before considering
the player's move. The model checks the distance to a concrete gain, how
many moves are equivalent, the cost of the alternatives, whether the top
move changed and whether an apparently sound alternative was refuted.

| Level | Typical decision |
| --- | --- |
| Easy | Mate in one, a direct material gain or an elementary rook or queen finish against a lone king |
| Intermediate | A short combination or a longer line with several equally good starts |
| Hard | A precise multi-move line with a quiet start, a deceptive alternative or a delayed payoff |
| Expert | At least three player moves with every other verified candidate earning at most 20, plus a fourth move or a discovery on verification |

Repeated chances to finish a bare king with heavy pieces count as one
elementary task. A material line must involve a check by the player or
the capture of a non-pawn by the player before or at the payoff. Routine
pawn pickups and unobstructed promotions by themselves stay out of tactics.

Each observed grade contributes 0, 0.2, 0.6 or 1 credit. The model fits
one ability value to these credits, using expected credit
`1 / (1 + exp(difficulty - ability))`. The four provisional difficulty
values are −2.25, −0.75, 0.75 and 2.25. The fitting equation balances
the sum of observed minus expected credits against `ability / 4` to
moderate small samples. The game cap applies before fitting. The ordinary
one-to-four difficulty weights are excluded from this fit.

The spoke reports the predicted average credit across an even mix of the
four levels on a 0–100 scale. Unseen levels add no observations or misses.
The model extrapolates more when coverage is narrow. Zero total credit
scores zero. A 100 requires perfect grades and at least five expert lines
across three or more games in which the player demonstrated at least three
moves of the solution. Other results are capped at 99. The parameters are
experimental and have not been calibrated against a population of players.

## Which decisions count

| Skill | What qualifies |
| --- | --- |
| Tactical Execution | Forced mates and short material gains, including forks and skewers. At least two combinations must involve more than one move. |
| Calculation | A distinctly stronger line with a critical evaluation gap or delayed payoff and multiple forcing moves in the first five plies. This estimates performance in sharp positions. The player's thoughts are unknown. |
| Positional Understanding | Quiet piece improvements from move eight that increase activity, centralize a knight or restrict uncontested central squares outside direct threats and endings. |
| Defensive Resourcefulness | Responding to check or an exposed piece under attack. |
| Attacking Ability | Quiet buildup from move six that increases pressure around the enemy king with at least two attacking units outside endings. |
| Pawn Play | Credible structural choices involving pawn breaks, support, locking, passers and promotions from move four or in an ending. |
| Conversion | The previous player move left at least 75% expected score and the current position still offers that advantage, with a weaker alternative and no forced mating finish. |
| Endgame Technique | Low-material decisions with at least 42% expected score available. The material limit is eight units with queens worth four, rooks two and minor pieces one. |

Each position can contribute once to each relevant skill. Forced moves
and repeated positions within the same game are skipped. Tactical and
calculation sequences can lose credit on a later missed move. A different
opponent reply ends that comparison. Scores use only the observed moves.

For the seven weighted averages, each decision starts with weight one. Extra weight applies for a costly
second choice, a delayed or forcing sequence, and a plausible inferior
alternative or a best move that changed on verification. The maximum
weight is four. Immediate tactical captures and mate in one keep weight
one. Difficulty is estimated from engine lines independently of the move
played. No reference player cohort or Elo calibration is used.

## Playstyle

Each marker shows how often the player chose the right-hand option among
positions offering both. The measures cover piece placement, forcing
moves, central exchanges, trades, material, time use and counterplay.
Move pace uses Chess.com PGN clock comments or Lichess clock data, with
increment accounted for. Each measure requires at least five observations.
These descriptions cannot establish intent and have no effect on skill grades.
ChessTracker is independent of Chess.com and Lichess.

## Check and build

```sh
npm test
npm run build
npm run preview
```

The tests check aggregate arithmetic across all modes/windows, stable profile generation, input validation, match filtering, and immutable puzzle state. Production output is generated in `dist/`.

## Project structure

```text
src/App.jsx       Dashboard, navigation, dialogs, and player search
src/Charts.jsx    Accessible SVG rating and fingerprint charts
src/data.js       Deterministic sample data and pure interactions
src/playerApi.js  Public Chess.com and Lichess profile and game requests
src/gameAnalysis.js   PGN replay and clock extraction
src/decisionGrade.js  Shared grade thresholds and played-move evaluation
src/decisionDifficulty.js  Difficulty weights and forcing sequences
src/tacticalDifficulty.js  Tactical levels and difficulty-adjusted score
src/gamePhase.js       Opening, middlegame and endgame tags
src/skills.js          Skill descriptions and evidence requirements
src/positionalSkills.js   Attack, positional and pawn decisions
src/playstyle.js       Observed tendencies independent of engine grades
src/tacticalSkills.js   Forcing lines, tactical motifs, and continuation grades
src/engineSkills.js   Position classification and evaluation for eight skills
src/stockfish.js      Stockfish UCI worker connection
src/analysisWorker.js  Game import and analysis off the browser's main thread
src/analysisSession.js  In-progress analysis by time control
src/analysisCache.js   Completed results and expiration in browser storage
src/analysisEvidence.js  Per-game evidence and reconstruction of saved results
src/analysisHistory.js   History and job API client
src/HistoryPicker.jsx    Previous analyses for the selected player, speed and window
backend/tracker/    FastAPI, PostgreSQL, dispatcher and Celery worker
backend/migrations/ Alembic database revisions
backend/tests/      Contract, integration and storage performance tests
scripts/            Node engine runner, benchmark and end-to-end checks
src/styles.css    Responsive design system
tests/            Node.js built-in tests
PROJECT_SPEC.md   Product requirements and implementation phases
.vscode/          Editor tasks and extension suggestions
.openai/          Private Sites hosting configuration
```

## Next implementation phase

Phase 3 will reuse compatible per-game server evidence when the window shifts.
Phase 2 deduplicates identical active requests for the same browser. A new
refresh after completion still analyzes the entire window.
The [Stockfish.js release and corresponding source](https://github.com/nmrugg/stockfish.js/releases/tag/v19.0.2)
are also recorded with the assets in `public/stockfish`.

See [PROJECT_SPEC.md](PROJECT_SPEC.md) for the recovered product direction and scope.

## Tooling

React, Vite, JavaScript, CSS, Lucide icons, Node.js tests and Playwright power the frontend and its checks. The default static build runs independently. Set `VITE_HISTORY_API` to enable history. Set `VITE_ANALYSIS_JOBS=1` as well for a deployment with [server workers](docs/phase-2.md). The Walnut & Brass theme uses Garamond for display text and a system sans serif for small controls and descriptions. The app bundles regular and italic EB Garamond through Fontsource for devices without Garamond. See the [font license](public/licenses/eb-garamond.txt).

References: [React's Vite setup](https://react.dev/learn/build-a-react-app-from-scratch), [Vite documentation](https://vite.dev/guide/).
