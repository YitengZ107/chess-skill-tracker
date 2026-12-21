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

Tactical Execution measures mate-in-one opportunities. Opening Theory measures
moves in the first 16 moves of a game using the [Lichess opening catalogue](https://github.com/lichess-org/chess-openings/tree/48a8c0e733facfdc9a3723fe882e51ec28014074)
(CC0). Each score is an observed share of qualifying moves. Skills without a
detector or a qualifying opportunity appear as unmeasured. Chess.com and Lichess
are independent of Knightly.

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
src/analysisWorker.js  Game import and analysis off the browser's main thread
src/styles.css    Responsive design system
tests/            Node.js built-in tests
PROJECT_SPEC.md   Product requirements and implementation phases
.vscode/          Editor tasks and extension suggestions
.openai/          Private Sites hosting configuration
```

## Next implementation phase

Add persistent game analysis and asynchronous Stockfish jobs for deeper tactics
and the remaining skills. The live fingerprint currently runs in a browser
worker, so it works with the static frontend and requires no API token.

See [PROJECT_SPEC.md](PROJECT_SPEC.md) for the recovered product direction and scope.

## Tooling

React, Vite, JavaScript, CSS, Lucide icons, and Node.js's built-in test runner. No database, API token, or backend service is needed for this interface release. Google Fonts are optional; system font fallbacks are configured.

References: [React's Vite setup](https://react.dev/learn/build-a-react-app-from-scratch), [Vite documentation](https://vite.dev/guide/).
