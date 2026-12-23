# Phase 2 · Background chess analysis

A player can start an analysis, close the tab and return to the same profile
in the same browser. The server finishes the job and saves the result. A
refresh keeps the previous chart visible until the new one is ready.

## Try it locally

From the repository root, run `docker compose up --build` with Docker Compose v2.
Open [the dashboard](http://127.0.0.1:5174), find a public player, open the
profile and choose a time control. After the server accepts the job, reload.
Progress should continue. Try **Refresh**, then **Cancel analysis**. The previous
chart should remain visible. **History** labels the source of each result.

Run `docker compose logs -f api dispatcher worker` to follow the services.
Run `docker compose down` to stop them while retaining PostgreSQL data.
The database and broker have no published ports. The development API and
Vite server bind to loopback. Do not use these development credentials for
a public deployment.

### Configuration outside Compose

Follow the [local database and dependency setup](phase-1.md#local-development-without-docker)
and run Alembic through revision `0002_analysis_jobs`. Install the locked npm
dependencies at the repository root. Use a private Redis instance and a
Linux worker environment with Node 24 and Python 3.14. Configure each process
independently. Run Python commands from `backend/` with the virtual environment
active. Run Vite from the repository root.

| Process | Command | Environment |
| --- | --- | --- |
| FastAPI | `python -m uvicorn tracker.main:app --port 8000 --no-access-log` | `DATABASE_URL`, `ENABLE_ANALYSIS_JOBS=1` |
| Dispatcher | `python -m tracker.dispatcher` | `DATABASE_URL`, `REDIS_URL` |
| Worker | `python -m celery -A tracker.worker:app worker --concurrency=1 --loglevel=INFO` | `DATABASE_URL`, `REDIS_URL` |
| Dashboard | `npm run dev` | `VITE_HISTORY_API=/api/v1`, `VITE_ANALYSIS_JOBS=1` |

Use the same database for all three Python services and the same Redis URL for
both queue processes. For local Redis the default is `redis://127.0.0.1:6379/0`.
The Vite proxy defaults to `http://127.0.0.1:8000`. Use `HISTORY_PROXY_TARGET`
to change the upstream during development. In production, configure an HTTPS
API base and allowed frontend origin or provide a reverse proxy. Keep the
database and broker credentials out of Vite variables. A static host only
serves the frontend. See the [deployment precautions](phase-1.md#local-development-without-docker).

Omit the job flags to run with browser analysis and server history. Omit
`VITE_HISTORY_API` as well for the standalone site. A failed initial submission
can fall back to the browser. Once the dashboard has a job ID it retries
polling that job through outages. If the server reports a failed job, the
player can retry or explicitly analyze in the browser.

## Follow one refresh through the code

1. [The session](../src/analysisSession.js) checks for a pending job before
   trusting a cached chart. [The client](../src/analysisHistory.js) sends a
   platform, handle, time control and window with the existing browser key.
   It stores the returned job ID locally. Leaving the page stops polling.
   Only the cancel button asks the server to stop work.
2. [FastAPI](../backend/tracker/main.py) validates the request. In one
   transaction, [the job store](../backend/tracker/jobs.py) inserts a job
   and a row in the outbox. That row records the need to deliver work even
   if Redis is offline. Matching active requests from the same browser
   return the same ID. The [migration](../backend/migrations/versions/0002_analysis_jobs.py)
   enforces uniqueness across owner, platform, handle, mode, window and version.
3. [The dispatcher](../backend/tracker/dispatcher.py) reserves a due event
   and publishes only its UUID to Redis. A delivery unclaimed after 60 seconds
   becomes eligible again. [Celery](../backend/tracker/worker.py) starts the
   task. The first worker to claim the job removes the outbox row and gets
   a fresh lease token. A duplicate delivery has nothing left to claim.
4. [The worker supervisor](../backend/tracker/runner.py) starts a bounded Node
   process without database, broker or browser credentials. A PostgreSQL
   session lock serializes imports for each provider across workers. It is
   released as soon as import finishes. No transaction stays open while the
   engine searches.
5. [Node](../scripts/server-analysis.js) imports the public games itself,
   replays them and uses the shared [UCI adapter](../src/stockfish.js),
   [evidence collector](../src/analysisEvidence.js) and scoring modules.
   Stockfish 19 Lite runs inside a Node worker thread. After each game the
   engine waits for Python to record progress and confirm the lease.
6. The worker validates the completed evidence and writes the snapshot and
   completed state in one transaction. [History](../backend/tracker/history.py)
   separates browser and server evidence even when their values match.
   The dashboard loads the snapshot and verifies the reconstructed scores.
   If the game window was unchanged, history keeps the original snapshot
   date. The one-hour local cache uses the job completion time.

## API and failure handling

All three routes use the same `Authorization: Bearer <browser key>` header as
history. The API returns 404 for an unknown job or a job owned by another
browser. Losing the browser key loses access. A chess username conveys no
ownership. The server never accepts a client-provided source label.

| Request | Behavior |
| --- | --- |
| `POST /api/v1/jobs` | Returns 202 for a new job or 200 for an active duplicate. Returns 429 at capacity or 503 when disabled. |
| `GET /api/v1/jobs/{id}` | Returns state, progress, last update, optional message and completed snapshot ID. A completed job with no snapshot means no qualifying games. |
| `POST /api/v1/jobs/{id}/cancel` | Cancels queued or running work. Repeated calls return the current state. A finished result remains available. |

- The development limits are six active jobs per browser, 100 overall, one
  concurrent engine per worker container and a one-hour deadline including
  queue time. These limits control workload. Public hosting still needs
  rate limiting and quotas independent of the anonymous browser key.
- The worker refreshes its 30-second lease after each game and every five
  seconds while waiting for Node. Cancellation invalidates that lease.
  The dispatcher requeues expired attempts. A superseded worker cannot
  publish stale progress or commit an old result.
- An interrupted job restarts its window. Transient provider failures retry
  with exponential backoff and jitter, with three attempts total. HTTP 429
  enforces a shared cooldown of at least 60 seconds. Retry-After can extend
  that delay up to one day. Jobs unable to retry before their deadline fail.
- Phase 3 will reuse compatible game evidence across completed windows.
  Reopening an existing snapshot already avoids new searches.

## Verification

Run `npm test`, `npm run build`, `ruff check backend` and
`ruff format --check backend`. For the full integration suite, set
`TEST_DATABASE_URL` to a disposable PostgreSQL database with schema creation
privileges, `TEST_REDIS_URL` to a dedicated disposable Redis database and
`TEST_BROWSER=1` with Chrome installed. Run `python -m pytest backend -q`.
Missing service variables skip the corresponding checks. Tests use isolated
schemas and replace provider network responses with fixed games. The worker
image excludes those fixtures.

[Integration tests](../backend/tests/test_jobs.py) cover competing submissions,
access isolation, duplicate delivery, cooldowns, retries, cancelled and stale
attempts, real Redis delivery, and both provider formats. The
[Chrome check](../scripts/check-jobs.js) compares all per-game evidence and
eight scores against the browser worker on six fixed games. It also reloads
during a job, checks only one submission occurred, and cancels a refresh
at a mobile viewport while preserving the previous chart.

### Local measurements on December 23, 2026

Two separate live public imports used FastAPI's in-process test client,
PostgreSQL 16.16, Redis 7.0.15, one Celery solo worker, Python 3.14.4 and
Node 24.15.0 on an Intel Core i5-1135G7. Time runs from submission through
polling completion and loading the result. It includes provider network time.
Each row represents one run on a changing public window.

| Provider and speed | Games | Positions searched¹ | Stockfish evaluations | Elapsed |
| --- | ---: | ---: | ---: | ---: |
| Lichess Rapid | 30 | 1,128 | 2,032 | 83.4 s |
| Chess.com Blitz | 30 | 1,354 | 2,444 | 62.0 s |

¹ Distinct FENs counted within each game and summed across the window.
One position can require several searches. These runs establish that the
pipeline processed live games. Game lengths and positions differ, so the
times cannot establish relative provider performance or production capacity.

### Résumé example

Built a React and FastAPI chess analytics app with PostgreSQL, Redis and
Celery. Implemented resumable progress tracking, cancellation and duplicate
job prevention. Verified 4,476 Stockfish evaluations across 60 live games
in two local end-to-end runs.
