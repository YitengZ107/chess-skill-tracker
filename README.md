# Knightly — Chess Skill Assessment

A React interface for a competitive chess profile: tactical strengths and weaknesses, rating trends, recent games, and the positions behind a player's decisions.

This first release establishes the interface using **clearly labeled sample data**. It does not fetch real accounts, analyze games, or generate calibrated Elo predictions.

## Run in VS Code

Requires Node.js 22.12+ (Node.js 24 is used on this workstation).

```sh
npm ci
npm run dev
```

Open the Local URL printed by Vite, normally `http://127.0.0.1:5174`. The project includes VS Code tasks: **Start Knightly**, **Build Knightly**, and **Test sample data**. Press **Ctrl+Shift+B** to build.

## Included

- Responsive desktop and mobile layout with keyboard-accessible navigation.
- Username validation and repeatable sample player profiles.
- Rapid, Blitz, and Bullet views; 30/100/300-game sample windows.
- Rating trend, skill fingerprint, score cards, and tactical breakdown dialogs.
- Win/draw/loss match filters and sample game review dialogs.
- A composed knight-fork puzzle: select the knight on e4, then d6; reveal and reset also work.
- Profile links that preserve the player, time control, window, and current view.
- A build roadmap and clear explanation of the prototype's data limits.

Search creates a sample profile for the entered handle. It makes no account lookup. Sample match history and the composed puzzle are distinct; review dialogs explicitly identify that distinction.

## Check and build

```sh
npm test
npm run build
npm run preview
```

The tests check aggregate arithmetic across all modes/windows, stable profile generation, input validation, match filtering, and immutable puzzle state. Production output is generated in `dist/`.

## Project structure

```text
src/App.jsx       Dashboard, navigation, dialogs, and sample puzzle
src/Charts.jsx    Accessible SVG rating and fingerprint charts
src/data.js       Deterministic sample data and pure interactions
src/styles.css    Responsive design system
tests/            Node.js built-in tests
PROJECT_SPEC.md   Product requirements and implementation phases
.vscode/          Editor tasks and extension suggestions
.openai/          Private Sites hosting configuration
```

## Next implementation phase

Add a Node.js API for Chess.com game imports, PGN storage, and asynchronous Stockfish jobs. Keep long-running engine work out of HTTP request handlers and out of the static frontend. Real tactical events should replace `src/data.js` through an API adapter. Do not present sample scores as real analysis.

See [PROJECT_SPEC.md](PROJECT_SPEC.md) for the recovered product direction and scope.

## Tooling

React, Vite, JavaScript, CSS, Lucide icons, and Node.js's built-in test runner. No database, API token, or backend service is needed for this interface release. Google Fonts are optional; system font fallbacks are configured.

References: [React's Vite setup](https://react.dev/learn/build-a-react-app-from-scratch), [Vite documentation](https://vite.dev/guide/).
