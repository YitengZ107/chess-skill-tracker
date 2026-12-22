# Chess Skill Assessment — Product and Phase 1

This document records the original prototype. For the current full-stack phases,
see the [architecture plan](docs/architecture.md) and [Phase 1 implementation](docs/phase-1.md).

## Recovered direction

The August 27 planning discussion selected a **full roadmap optimized for the fastest prototype**. The product is a Tracker.gg-style competitive chess profile that explains a player's tactical strengths and weaknesses. The profile, rather than another general-purpose game analyzer, is the central experience.

## Current phase: interface first

Implement a webpage in React using Node.js tooling. Establish a consistent player profile, responsive navigation, tactical categories, game history, and an example position review. Use sample data and disclose it wherever scores are presented. This release must be runnable locally in VS Code and buildable as a static site.

### Implemented acceptance criteria

1. The overview presents a sample player, current rating, illustrative strength estimate, sample skill index, win rate, and accuracy.
2. A username can be entered and validated to explore a repeatable sample profile.
3. Rapid/Blitz/Bullet and 30/100/300-game controls update the sample summaries.
4. Tactical categories show found/missed opportunities and recognition rates.
5. Match history can be filtered by wins, draws, and losses; games have a review dialog.
6. A composed knight-fork puzzle supports piece selection, solution reveal, and reset.
7. Layout adapts to mobile. Dialogs support Escape and keyboard focus containment.
8. The webpage states that no real account import or Stockfish analysis is connected.

## Next phase: first real analysis loop

Chess.com username → fetch recent public games → parse PGNs → analyze positions with Stockfish → detect tactical events → store evidence → calculate a tactical profile.

Start with a bounded game window. Show progress, rate limits, retryable errors, and empty states. Cache existing analysis so repeated visits do not re-run the engine. Record engine version and analysis settings with each result.

### Initial tactical categories

- Forks
- Pins
- Skewers
- Mate in 1
- Mate in 2
- Hanging pieces
- Estimated calculation depth

For each detected event, retain the position/FEN, player, game, move number, chosen move, relevant candidate continuation, evaluation difference, opportunity outcome, and detector/version metadata. A score must be traceable to its underlying positions.

### Architecture direction

- React frontend: profile, breakdowns, game review, job progress.
- Node.js HTTP API: username lookup, import requests, profile/results endpoints.
- Worker process: Stockfish execution and motif detection, with bounded concurrency and timeouts.
- Database: users/platform handles, games, analysis jobs, position events, aggregate profiles.

The private static preview hosts only the interface. Stockfish jobs will need a suitable worker host; they should not be assumed to run within the static hosting environment.

## Later roadmap

Lichess integration; rating-bracket comparisons; statistically calibrated expected Elo; playstyle archetypes; scouting reports; player comparisons; recent form; training from missed positions; leaderboards; additional tactical motifs.

## Measurement principles

- Calculation depth is inferred from decisions in forcing lines. It does not measure a person's actual thoughts.
- Do not map arbitrary weighted percentages directly to Elo. Train and validate against a suitable player dataset, separating platform and time-control populations.
- Do not label values as percentiles until an actual reference population exists.
- Keep sample, observed, and statistically estimated data visibly distinct.
- Separate Phase 1 from the future roadmap. Do not build the entire long-term vision at once.
