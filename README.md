# Knightly — Chess Skill Assessment

A React interface for a competitive chess profile: tactical strengths and weaknesses, rating trends, recent games, and the positions behind a player's decisions.

Player search imports completed rated games from Chess.com and Lichess.
The labeled sample profile previews the eight skill axes and seven playstyle measures.

## Run in VS Code

Requires Node.js 22.12+ (Node.js 24 is used on this workstation).

```sh
npm ci
npm run dev
```

Open the Local URL printed by Vite, normally `http://127.0.0.1:5174`. The project includes VS Code tasks: **Start Knightly**, **Build Knightly**, and **Test sample data**. Press **Ctrl+Shift+B** to build.

## Included

- Responsive desktop and mobile layout with keyboard-accessible navigation.
- Public player lookup on Chess.com and Lichess.
- Rapid, Blitz, and Bullet views; 30/100/300-game sample windows.
- Rating trend, skill fingerprint, score cards, and tactical breakdown dialogs.
- Win/draw/loss match filters and sample game review dialogs.
- Sample profile links that preserve the player, time control, window, and view.
- A build roadmap and clear explanation of the prototype's data limits.

Choose a platform, enter a username, and select **Find player**. Select
**View profile** to open the player’s bookmarkable Knightly page. It analyzes
up to 30 games by default in the selected time control. Use the game window
control to request up to 100 or 300 games.

## How live decisions are graded

Stockfish.js 19 Lite runs locally in a single-threaded WebAssembly worker.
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
are skipped. Each spoke divides the sum of weighted grades by the sum
of weights and rounds down. Only a perfect set reaches 100. Each spoke
requires five decisions across at least three games, otherwise it shows
**Limited evidence**. A single game can contribute at most half the total
weight. This prevents one extended ending from dominating the profile.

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

Each decision starts with weight one. Extra weight applies for a costly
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
Chess.com and Lichess are independent of Knightly.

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
src/skills.js          Skill descriptions and evidence requirements
src/positionalSkills.js   Attack, positional and pawn decisions
src/playstyle.js       Observed tendencies independent of engine grades
src/tacticalSkills.js   Forcing lines, tactical motifs, and continuation grades
src/engineSkills.js   Position classification and evaluation for eight skills
src/stockfish.js      Stockfish UCI worker connection
src/analysisWorker.js  Game import and analysis off the browser's main thread
src/styles.css    Responsive design system
tests/            Node.js built-in tests
PROJECT_SPEC.md   Product requirements and implementation phases
.vscode/          Editor tasks and extension suggestions
.openai/          Private Sites hosting configuration
```

## Next implementation phase

Add persistent analysis, deeper tactical detectors, and calibration against
comparable players. The live fingerprint runs in browser workers and requires
no API token. The [Stockfish.js release and corresponding source](https://github.com/nmrugg/stockfish.js/releases/tag/v19.0.2)
are also recorded with the assets in `public/stockfish`.

See [PROJECT_SPEC.md](PROJECT_SPEC.md) for the recovered product direction and scope.

## Tooling

React, Vite, JavaScript, CSS, Lucide icons, and Node.js's built-in test runner. No database, API token, or backend service is needed for this interface release. Google Fonts are optional; system font fallbacks are configured.

References: [React's Vite setup](https://react.dev/learn/build-a-react-app-from-scratch), [Vite documentation](https://vite.dev/guide/).
