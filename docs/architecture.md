# ChessTracker architecture and delivery plan

## Review and decisions

[History](phase-1.md) and [server execution](phase-2.md) are implemented.
Phase 3 is next. Only live profiles write history. The query string identifies
the platform, handle, speed and window. `analysisSession.js` tracks work across
modes. `analysisCache.js` stores 24 summaries for one hour with an in-memory
fallback. Both engine paths retain the provider ID through PGN replay.

Keep Vite, React, the existing dashboard, and Stockfish 19 Lite. Keep a static
Vercel deployment viable with no backend configured. Add a **modular monolith**
(one FastAPI service, separate validation, HTTP and persistence modules) and one
PostgreSQL database. Use explicit parameterized SQL with psycopg and a small
connection pool. Alembic tracks schema revisions. The relationships and integrity
rules justify PostgreSQL. SQLite makes a local demo cheaper but would exercise
different write locking and SQL in tests. A Node-only API would reduce language
switching. FastAPI fits the proposed Python data and queue work as long as there
is still only one implementation of chess scoring.

```mermaid
flowchart LR
    Providers[Chess.com / Lichess] --> Worker[Browser worker + WASM]
    Worker --> UI[React + local cache]
    UI -->|history and jobs| API[FastAPI]
    API --> SQL[(PostgreSQL)]
    SQL -->|outbox| Dispatcher
    Dispatcher -->|job ID| Broker[(Redis)]
    Broker --> Tasks[Celery worker]
    Tasks --> Engine[Node + Stockfish WASM]
    Providers --> Engine
    Engine -->|progress and evidence| Tasks
    Tasks --> SQL
```

The Compose stack enables history and jobs. The static deployment can run independently.
Persist only complete live results. Use a random browser key for private history
until accounts exist. A username identifies a public chess handle and conveys
no ownership. Browser results can be fabricated, so isolate their evidence,
exclude them from public comparisons, and keep the static site usable during
an outage. Server-computed results can later be shared across devices. No
client can supply a trusted provenance flag.

## Data model

| Relation | Identity and purpose |
| --- | --- |
| players | Unique platform and lowercase handle. The same handle on two services denotes two profiles. |
| games | Unique platform and provider game ID. Store immutable identifiers separately from browser observations. |
| game_analyses | One versioned observation per browser, player, game and evidence digest. Includes side, speed, result, rating, time and compact per-game contributions. |
| snapshots | Point-in-time player statistics for a mode and requested window. Deduplicate exact resubmissions within a browser. Index the history filter columns followed by the newest ID. |
| snapshot_games | Ordered many-to-many link from snapshots to game analyses. A game can be reused in overlapping windows. |
| skill_scores | One row per snapshot and skill. SQL NULL means insufficient evidence. Zero is a measured score. |
| analysis_jobs | Browser-scoped requests, progress, deadlines, worker leases and completed snapshot references. |
| job_outbox | One pending delivery per queued job, retained until a worker claims it. |
| provider_limits | Shared cooldown for each public game provider. |

Use relational columns for identities, foreign keys, filters, and chart values.
Use versioned JSONB for the internal evidence structure that changes with the
engine. Commit the complete window in one transaction. Unique indexes arbitrate
races between tabs. Avoid a SELECT-then-INSERT race. Read a small history page
before loading the selected snapshot. Keep engine work outside DB transactions.

**Why retain individual contributions?** In `combineGames`, the contribution of
a long game depends on the other games in that window. The tactical ability fit
uses individual credits, levels, multi-move evidence and expert follow-through.
Playstyle needs counts on each side before rounding. A mean of 30-game scores
would lose all three properties. Preserve original order when merging results.

## Incremental releases and acceptance checks

1. **History.** Capture provider IDs and per-game evidence through replay.
   Save and retrieve complete windows through FastAPI. Preserve the one-hour
   local cache and manual refresh. Test real Postgres upgrades, rollbacks,
   duplicate submissions, isolation, malformed data and API failure in the UI.
2. **Server execution.** Introduce a jobs table with queued, running, completed,
   cancelled and failed states. A partial unique index on active requests
   deduplicates submits. Commit a job and outbox event together. A dispatcher
   publishes to Redis. Celery tasks claim leases, heartbeat, persist progress
   and check cancellation between games. Bound wall time and engine concurrency.
   Retry transient errors with backoff and jitter, honor provider cooldowns and
   serialize requests per provider across workers. Poll by job ID after leaving.
   Run the same JS modules in a bounded Node subprocess with a UCI adapter.
   Compare identical engine builds and settings against fixed browser fixtures
   before switching defaults. A PostgreSQL job queue is a cheaper alternative
   for a single small worker. Keep the API and workers off the static host.
3. **Incremental analysis.** Freeze a server-imported window, bulk look up
   trusted results by game, perspective, input digest and analysis version,
   and lease only missing work. A unique database key prevents duplicate
   records even on redelivery. Rebuild from the requested ordered membership.
   Test 295 hits and five misses after a 300-game window shifts by five.
   Version engine, search budgets, classification and scoring. Reset engine
   hash state at game boundaries for reproducible independent evaluations
   and compare against the original warm-hash behavior before rollout.
4. **Comparisons.** Define the target population, permitted data source,
   date range and exclusions before collecting rated standard games.
   Sample players within platform, speed and 100-point bands. Cap games per
   player and hold out entire players and a later time period. Store dataset
   provenance, counts, means, histograms and empirical midrank percentiles
   per skill and version. Bootstrap by player, report interval widths and
   withhold sparse or biased comparisons. Check difficulty calibration and
   held-out reliability. A visitor sample cannot establish population norms.
5. **Review.** Add a position table keyed by analysis and ply, and a junction
   table for the skills, reasons, weights and grades. Store FEN, actual and
   candidate UCI lines, expected-score change, cp or mate, and follow-through.
   Verify legality using chess.js. Test keyboard review, black orientation,
   alternative lines and that each item traces to the displayed window.
6. **Training.** Prioritize repeated, well-supported losses across distinct
   games. Deduplicate positions, hide solutions, accept equivalent moves,
   and log attempts separately from initial grades. Evaluate improvement on
   unseen games and avoid counting the same overlapping windows repeatedly.
7. **Accounts.** Use an established identity provider with authorization-code
   flow and PKCE, server sessions, secure cookies and CSRF protection.
   Bind subjects to saved profiles, puzzles and attempts. Enforce ownership
   on every read/write, migrate anonymous history only with its key and user
   consent, and test cross-account access. Chart scores by date within the
   same mode, window and version, with gaps for missing observations.

## Measurement and operating cost

Track import time, unique positions searched, engine calls (including verification
and restricted searches), games, elapsed and CPU seconds, API p50/p95, query
plans and database size. Separate warm-up from measured runs. Compare fresh,
identical and shifted windows with fixed inputs. Hit rate is reused games divided
by requested games. Estimate avoided engine calls using measured calls on the
same games. Measure concurrency at a stated latency and error threshold with
queue wait separated from compute. Report environment, revision, settings,
sample count and variance with any résumé claim.

Browser execution uses the visitor's CPU and stops when the page closes.
Server execution adds persistent capacity, egress, queue and database costs.
For a measured CPU time T per miss and N misses, budget N × T / 3600 core-hours
before retries. Divide by target utilization for provisioned capacity. Multiply
by the host's actual rate and add fixed monthly costs. Start with one small
worker and bounded admission. Measure first, then decide whether always-on
workers justify their cost. Do not extrapolate from synthetic API tests to
Stockfish throughput or invent a production savings figure.
