"""Supervise one Node process. Each game waits for the worker's lease check."""

import asyncio
import json
import logging
import os
from pathlib import Path

import psycopg

from . import jobs
from .schemas import VERSION, JobRequest, Snapshot

logger = logging.getLogger(__name__)
RUNNER = Path(__file__).resolve().parents[2] / "scripts" / "server-analysis.js"
HEARTBEAT_SECONDS = 5


async def evaluate(db, job):
    profile = JobRequest(
        platformId=job["platform"], username=job["handle"], mode=job["mode"], limit=job["window_size"]
    )
    # The engine has no need for database credentials, broker URL or browser keys.
    env = {
        key: os.environ[key]
        for key in ("PATH", "SystemRoot", "WINDIR", "TEMP", "TMP")
        if key in os.environ
    }
    process = await asyncio.create_subprocess_exec(
        "node",
        "--max-old-space-size=512",
        str(RUNNER),
        env=env,
        stdin=asyncio.subprocess.PIPE,
        stdout=asyncio.subprocess.PIPE,
        limit=4 * 1024 * 1024,
    )
    try:
        process.stdin.write(profile.model_dump_json().encode() + b"\n")
        progress = (0, 0, 0)
        while True:
            try:
                line = await asyncio.wait_for(process.stdout.readline(), HEARTBEAT_SECONDS)
            except TimeoutError:
                jobs.heartbeat(db, job)
                continue
            if not line:
                raise RuntimeError("Engine stopped before reporting a result")
            event = json.loads(line)
            kind = event.pop("type")
            if kind == "error":
                jobs.fail(db, job, **event)
                return
            if kind == "empty":
                jobs.complete(db, job, None)
                return
            if kind == "result":
                snapshot = Snapshot.model_validate({**event, **profile.model_dump()})
                if progress != (len(snapshot.games), len(snapshot.games), snapshot.skipped):
                    raise ValueError("Incomplete engine result")
                jobs.complete(db, job, snapshot)
                return
            if kind == "imported":
                jobs.imported(db, job)
            elif kind == "progress":
                progress = (event["total"], event["evaluated"], event["skipped"])
            else:
                raise ValueError("Unknown engine message")
            jobs.heartbeat(db, job, progress)
            process.stdin.write(b"continue\n")
            await process.stdin.drain()
    finally:
        if process.returncode is None:
            try:
                process.kill()
            except ProcessLookupError:
                pass
        await process.communicate()


def run(job_id):
    with jobs.connect() as db:
        job = jobs.claim(db, job_id)
        if not job:
            return
        if job["version"] != VERSION:
            jobs.fail(db, job, "Analysis version changed. Please refresh.")
            return
        try:
            asyncio.run(evaluate(db, job))
        except jobs.LostLease:
            return
        except (OSError, ValueError, KeyError, RuntimeError, psycopg.Error) as exc:
            # Don't put game records, provider responses or credentials in logs.
            logger.error("Analysis %s failed (%s)", job_id, type(exc).__name__)
            jobs.fail(
                db, job, "Server analysis failed. Please try again.", transient=isinstance(exc, OSError)
            )
