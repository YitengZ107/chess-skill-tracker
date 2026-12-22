# Phase 1 · Saving a skill fingerprint

## What happens on a visit

1. React opens a live profile. The in-memory and localStorage cache still holds
   up to 24 complete summaries for one hour. There is no server traffic for
   the sample profile or for a build without `VITE_HISTORY_API`.
2. On a cache miss the session looks up the most recent compatible snapshot.
   A fresh result keeps its original timestamp and avoids another engine run.
   An older result remains visible while the worker refreshes it. Manual
   refresh goes straight to the existing provider import. History reads
   never request a Chess.com archive or Lichess export.
3. The worker carries each game's metadata through successful PGN replay.
   A skipped game cannot shift ownership of the next game's evidence.
   The live reducers still compute the chart. Phase 1 counts distinct
   searched FENs per game and all engine calls, including repeat searches.
4. A complete result is shown and cached before the optional upload finishes.
   The upload includes the handle, platform, mode, window, provider IDs,
   color, available rating, game result and timestamp, weighted skill totals,
   tactical credits, motifs, phase and style counts and engine counters.
   It omits PGNs, FENs, clocks and move lists. History requires stable provider
   IDs. A missing ID, network error or rejected payload leaves the local result
   available. There is no offline upload queue. Refresh can generate a new save.
5. Selecting a saved window loads the ordered game evidence and calls the same
   JavaScript reducers. The client checks the scores against the stored rows.
   The history selection stays separate from the current cache entry.

### A useful interview example

Suppose three games have weights 12, 3 and 1 in defense. The existing game
cap reduces 12 to 4, so that game supplies half the total influence.
If the next window replaces the weight-1 game with a weight-9 game, the
same first game contributes all 12. Keeping the original weights and weighted
points makes both answers possible. Rounded game scores alone lose that
information. The tactical fit also needs each level, grade and follow-through.

## API contract

The [migration](../backend/migrations/versions/0001_history.py) is the schema
source of truth. See [validated models](../backend/tracker/schemas.py),
[HTTP handlers](../backend/tracker/main.py) and [SQL](../backend/tracker/history.py).
The API exposes OpenAPI JSON at `/openapi.json`.

| Request | Contract |
| --- | --- |
| `GET /health` | Check access to the migrated database. Returns 503 on storage failure. |
| `POST /api/v1/analyses` | Save one complete window, up to 2 MiB. Returns 201 with an ID and Location. An identical retry from the same browser returns 200 with the existing ID. |
| `GET /api/v1/analyses?platformId=lichess&username=example&mode=Rapid&limit=30` | Newest summaries first. Set `take` to 1–50, default 20. Pass the returned `next` ID as `before` to read older entries. |
| `GET /api/v1/analyses/{id}` | Read ordered evidence and scores. Unknown and inaccessible IDs both return 404. |

Use `Authorization: Bearer <64 lowercase hex characters>` for analysis routes.
The browser generates 32 random bytes and keeps the key locally. Only its
SHA-256 digest is persisted in PostgreSQL. Anyone with the key can read and
submit records for that browser. This is anonymous history. It does not prove
ownership of a chess handle. A different browser, origin or cleared storage
cannot recover that history. The data remains in PostgreSQL until removed.
The API validates shape, allowed values, counts, evidence thresholds, limits
and uniqueness. A client can still fabricate data. Exclude these rows from
future population statistics and public rankings.

IDs are platform-specific. Player handles are lowercased, game IDs retain case.
The newest included game's reported rating and observed win, draw and loss
counts belong to the selected window. Unknown outcomes stay missing. The
clock used for the history entry is the server save time. Identical observations
reuse their original timestamp. A provider correction or a changed evaluation
can produce a new observation. The current version is
`sf19-lite-6000-24000-v1`. Change the JS and Python version constants together
and invalidate the browser cache when engine settings or scoring change.

### Why one transaction matters

A reader should see either the complete set of rows or none of them. A pooled
connection commits only after the snapshot, games, analyses, membership and
eight scores all succeed. A failed insert rolls everything back. A uniqueness
constraint and `ON CONFLICT DO NOTHING` arbitrate concurrent submissions. A
subsequent statement at PostgreSQL's READ COMMITTED isolation sees the winner.
Sorting insert keys gives concurrent overlapping windows a consistent lock order.
The write batches games with arrays and JSONB, keeping the number of SQL
round trips independent of window size. The history index starts with equality
filters and ends in descending ID order for pagination. The summary query
limits snapshots before joining game counts.

A storage hit here means a shared row. Stockfish still runs on the full
window during refresh. Reusing a prior window's engine work belongs to Phase 3.

## Local development without Docker

From the repository root, use Node 24, Python 3.14 and PostgreSQL 17. Create
two empty local databases for application data and tests. The test role needs
permission to create schemas in its test database. Substitute your local role
and connection strings below. Keep credentials out of version control.

```powershell
npm.cmd ci
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r backend/requirements-dev.txt
$env:DATABASE_URL = 'postgresql://tracker:password@127.0.0.1:5432/tracker'
.\.venv\Scripts\python.exe -m alembic -c backend/alembic.ini upgrade head
.\.venv\Scripts\python.exe -m uvicorn tracker.main:app --app-dir backend --port 8000 --no-access-log
```

In another PowerShell terminal at the repository root, enable the local Vite proxy.

```powershell
$env:VITE_HISTORY_API = '/api/v1'
npm.cmd run dev
```

Use the same browser origin on later visits. With a separate API origin set
`VITE_HISTORY_API` to the full HTTPS API base including `/api/v1` and
`FRONTEND_ORIGINS` on FastAPI to the exact comma-separated frontend origins.
The Vite proxy runs only during development or preview. Vercel needs a
deployed API or a configured reverse proxy. Never put a database connection
string or secret in a Vite variable.

The Compose credentials are for local development only. For an internet-facing
release, use a private database, a least-privilege runtime role, a separate
migration role, HTTPS, ingress request and rate limits, storage quotas,
a retention/deletion policy, tested backups and monitoring. Restrict script
sources because same-origin JavaScript can read the browser key. Run migrations
once per release. The app has no account recovery or global abuse control.
The repository workflow checks builds and containers. It does not provision a
host, modify Vercel or deploy the API.

## Tests and benchmarks

```powershell
npm.cmd test
npm.cmd run build
npm.cmd run bench:engine
$env:TEST_DATABASE_URL = 'postgresql://tracker:password@127.0.0.1:5432/tracker_test'
.\.venv\Scripts\python.exe -m pytest backend -q
.\.venv\Scripts\python.exe -m pytest backend/tests/benchmark.py -s -q
.\.venv\Scripts\ruff.exe check backend
.\.venv\Scripts\ruff.exe format --check backend
```

Without `TEST_DATABASE_URL`, PostgreSQL tests are skipped. The database fixtures
create a unique schema, migrate up, down and up, then drop only that schema.
The tests include eight competing submissions, overlapping windows, invalid
requests, failure injection and key isolation. CI also runs
`node scripts/check-history.js` against the temporary Compose stack. It writes
a synthetic 300-game snapshot under a throwaway key. Use a disposable instance
for this smoke test.

### Measured development baseline · 2026-12-22

Windows, AMD Ryzen 5 7600X, Node 24.15.0, Python 3.14.5 and PostgreSQL 17.12.
The real bundled Stockfish 19 Lite WASM ran in a Node subprocess using the
same UCI parser and budgets as the worker. Six short fixtures covered 36
distinct positions and 52 evaluations in 721 ms, or 120 ms per game rounded.
Timing includes replay, style and scoring, excluding engine startup and network.
Short fixtures cannot predict the time for six full-length rated games.

The storage benchmark repeats those six game records under distinct synthetic
IDs to create one 300-game window. The first POST took 78.24 ms. Each read
test used one warm-up and 40 measured calls. SQL timing includes the local
driver and result fetch. API timing includes the in-process ASGI test client,
validation and serialization, excluding HTTP transport and TLS.

| Operation | Concurrent callers | Median (ms) | p95 (ms) |
| --- | ---: | ---: | ---: |
| History SQL | 1 | 0.44 | 1.24 |
| History API | 1 | 2.62 | 3.13 |
| Full detail API | 1 | 19.08 | 52.39 |
| History API | 4 | 8.47 | 11.48 |

These are reproducible workloads with one local run reported. Expect variance
between runs. For a résumé, describe the workload and environment. Defer claims
about real-user latency, concurrent engine capacity, cache hit rate and engine
savings until the relevant phases are measured.
