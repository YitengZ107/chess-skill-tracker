# Knightly — Chess Skill Assessment

A React interface for a competitive chess profile: tactical strengths and weaknesses, rating trends, recent games, and the positions behind a player's decisions.

Player search imports completed rated games from Chess.com and Lichess.
The sample profile is available as a preview of all seven skill axes.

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

Tactical Execution measures mate-in-one opportunities. Opening Theory uses
the [Lichess opening catalogue](https://github.com/lichess-org/chess-openings/tree/48a8c0e733facfdc9a3723fe882e51ec28014074)
(CC0) and grades branches with multiple known continuations starting on move
four. It stops at the first departure. A sound departure is neutral and a
confirmed inferior departure by the selected player can earn a final grade.
The radar averages those grades once it has at least five opening decisions.
Opening Theory and the other engine-based skills use Stockfish.js 19 in a
browser worker.
Positions qualify based on direct pressure, quiet piece moves, pawn breaks,
even trades, or low endgame material. The engine compares the played move with
available alternatives. A decision can count once toward each skill it tests,
including when a book move or a mate-in-one chance also calls on another skill.
Scores are estimates from a bounded search, with no reference player cohort.
A skill appears as unmeasured when the game window has no qualifying position.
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
src/gameAnalysis.js   Opening and mate-in-one decisions from game moves
src/engineSkills.js   Position classification and evaluation for five skills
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
