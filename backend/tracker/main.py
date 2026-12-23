import hashlib
import logging
import os
import re
from contextlib import asynccontextmanager
from time import perf_counter
from typing import Annotated
from uuid import UUID

import psycopg
from fastapi import Depends, FastAPI, HTTPException, Path, Query, Request, Response
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from psycopg.conninfo import conninfo_to_dict
from psycopg.rows import dict_row
from psycopg_pool import ConnectionPool, PoolTimeout, TooManyRequests

from . import history, jobs
from .schemas import (
    Created,
    Handle,
    HistoryPage,
    Job,
    JobRequest,
    Mode,
    Platform,
    SavedSnapshot,
    Snapshot,
)

logger = logging.getLogger("uvicorn.error")
MAX_BODY = 2 * 1024 * 1024
MAX_ID = 2**63 - 1


@asynccontextmanager
async def lifespan(app: FastAPI):
    url = os.environ["DATABASE_URL"]
    options = conninfo_to_dict(url).get("options", "")
    with ConnectionPool(
        url,
        min_size=1,
        max_size=5,
        timeout=3,
        max_waiting=20,
        kwargs={
            "row_factory": dict_row,
            "connect_timeout": 3,
            "options": f"{options} -c statement_timeout=5000",
        },
        open=False,
    ) as pool:
        app.state.pool = pool
        yield


app = FastAPI(title="ChessTracker", version="1.1", lifespan=lifespan)


def browser_owner(
    auth: Annotated[HTTPAuthorizationCredentials | None, Depends(HTTPBearer(auto_error=False))],
) -> bytes:
    if auth is None or not re.fullmatch("[0-9a-f]{64}", auth.credentials):
        raise HTTPException(
            401, "A browser history key is required", headers={"WWW-Authenticate": "Bearer"}
        )
    return hashlib.sha256(auth.credentials.encode()).digest()


Owner = Annotated[bytes, Depends(browser_owner)]


@app.middleware("http")
async def measure(request: Request, call_next):
    start = perf_counter()
    response = await call_next(request)
    elapsed = (perf_counter() - start) * 1000
    route = request.scope.get("route")
    logger.info(
        "%s %s %d %.1fms",
        request.method,
        getattr(route, "path", "unknown"),
        response.status_code,
        elapsed,
    )
    response.headers["Cache-Control"] = "no-store"
    response.headers["Server-Timing"] = f"api;dur={elapsed:.1f}"
    return response


class BodyLimit:
    """Bound JSON input even when a client omits Content-Length."""

    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http" or scope["method"] != "POST":
            return await self.app(scope, receive, send)
        body = bytearray()
        while True:
            message = await receive()
            if message["type"] == "http.disconnect":
                return
            if len(body) + len(message["body"]) > MAX_BODY:
                response = JSONResponse({"detail": "Snapshot exceeds 2 MiB"}, status_code=413)
                return await response(scope, receive, send)
            body.extend(message["body"])
            if not message.get("more_body"):
                break

        delivered = False

        async def replay():
            nonlocal delivered
            if not delivered:
                delivered = True
                return {"type": "http.request", "body": bytes(body)}
            return await receive()

        await self.app(scope, replay, send)


app.add_middleware(BodyLimit)
if origins := os.getenv("FRONTEND_ORIGINS"):
    app.add_middleware(
        CORSMiddleware,
        allow_origins=[o.strip() for o in origins.split(",")],
        allow_methods=["GET", "POST"],
        allow_headers=["Authorization", "Content-Type"],
    )


@app.exception_handler(RequestValidationError)
async def invalid_request(request, exc):
    # Never echo the full payload or include credentials in a validation error.
    errors = [{"loc": error["loc"], "msg": error["msg"]} for error in exc.errors()[:8]]
    return JSONResponse({"detail": errors}, status_code=422)


@app.exception_handler(psycopg.Error)
@app.exception_handler(PoolTimeout)
@app.exception_handler(TooManyRequests)
async def storage_failure(request, exc):
    logger.error("History database unavailable (%s)", type(exc).__name__)
    return JSONResponse({"detail": "History temporarily unavailable"}, status_code=503)


@app.get("/health")
def health(request: Request):
    with request.app.state.pool.connection() as db:
        db.execute("SELECT 1 FROM snapshots, analysis_jobs LIMIT 0")
    return {"status": "ok"}


@app.post("/api/v1/jobs", status_code=202, response_model=Job, responses={200: {"model": Job}})
def start_job(profile: JobRequest, owner: Owner, request: Request, response: Response):
    if os.getenv("ENABLE_ANALYSIS_JOBS") != "1":
        raise HTTPException(503, "Server analysis is disabled")
    try:
        with request.app.state.pool.connection() as db:
            item, created = jobs.submit(db, owner, profile)
    except jobs.CapacityError:
        raise HTTPException(429, "Analysis queue full", headers={"Retry-After": "30"}) from None
    response.headers["Location"] = f"/api/v1/jobs/{item['id']}"
    if not created:
        response.status_code = 200
    return item


@app.get("/api/v1/jobs/{job_id}", response_model=Job)
@app.post("/api/v1/jobs/{job_id}/cancel", response_model=Job)
def read_or_cancel_job(job_id: UUID, owner: Owner, request: Request):
    with request.app.state.pool.connection() as db:
        item = jobs.lookup(db, owner, job_id, cancel=request.method == "POST")
    if not item:
        raise HTTPException(404, "Job not found")
    return item


@app.post(
    "/api/v1/analyses",
    status_code=201,
    response_model=Created,
    responses={200: {"model": Created, "description": "Existing snapshot"}},
)
def create(snapshot: Snapshot, owner: Owner, request: Request, response: Response):
    with request.app.state.pool.connection() as db:
        snapshot_id, created = history.save(db, owner, snapshot)
    if not created:
        response.status_code = 200
    response.headers["Location"] = f"/api/v1/analyses/{snapshot_id}"
    return {"id": snapshot_id}


@app.get("/api/v1/analyses", response_model=HistoryPage)
def previous(
    request: Request,
    owner: Owner,
    platformId: Platform,
    username: Handle,
    mode: Mode,
    limit: Annotated[int, Query(ge=30, le=300)],
    before: Annotated[int, Query(gt=0, le=MAX_ID)] = MAX_ID,
    take: Annotated[int, Query(ge=1, le=50)] = 20,
):
    if limit not in (30, 100, 300):
        raise HTTPException(422, "Invalid game window")
    with request.app.state.pool.connection() as db:
        items = history.list_history(db, owner, platformId, username, mode, limit, before, take + 1)
    return {"items": items[:take], "next": items[take - 1]["id"] if len(items) > take else None}


@app.get("/api/v1/analyses/{snapshot_id}", response_model=SavedSnapshot)
def get_analysis(snapshot_id: Annotated[int, Path(gt=0, le=MAX_ID)], owner: Owner, request: Request):
    with request.app.state.pool.connection() as db:
        item = history.detail(db, owner, snapshot_id)
    if item is None:
        raise HTTPException(404, "Analysis not found")
    return item
