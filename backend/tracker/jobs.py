"""PostgreSQL owns job state. Redis messages contain only a job ID."""

import os
import random

import psycopg
from psycopg.rows import dict_row

from . import history
from .schemas import VERSION, JobRequest, Snapshot

MAX_ATTEMPTS = 3
COLUMNS = """id, updated_at AS "updatedAt", platform AS "platformId", handle AS username, mode, window_size AS "limit",
             state, total, evaluated, skipped, message, snapshot_id AS "snapshotId" """
# A token is valid for exactly one attempt. Never let a stalled worker commit
# after a cancellation, timeout or another worker taking over.
LIVE = """id = %s AND lease = %s AND state = 'running'
          AND lease_until > now() AND deadline > now()"""


class CapacityError(Exception):
    pass


class LostLease(Exception):
    pass


def connect():
    db = psycopg.connect(
        os.environ["DATABASE_URL"], row_factory=dict_row, autocommit=True, connect_timeout=5
    )
    db.execute("SET statement_timeout = '10s'")
    return db


def submit(db, owner, profile: JobRequest):
    # Serialize the short admission check, including the global capacity limit.
    db.execute("SELECT pg_advisory_xact_lock(83612, 0)")
    params = (owner, profile.platformId, profile.username, profile.mode, profile.limit, VERSION)
    existing = db.execute(
        f"""SELECT {COLUMNS} FROM analysis_jobs
            WHERE (owner_hash, platform, handle, mode, window_size, version) = (%s,%s,%s,%s,%s,%s)
            AND state IN ('queued','running') FOR UPDATE""",
        params,
    ).fetchone()
    if existing:
        return existing, False
    counts = db.execute(
        """SELECT count(*) AS total, count(*) FILTER (WHERE owner_hash = %s) AS mine
           FROM analysis_jobs WHERE state IN ('queued','running')""",
        (owner,),
    ).fetchone()
    if counts["mine"] >= 6 or counts["total"] >= 100:
        raise CapacityError
    row = db.execute(
        f"""INSERT INTO analysis_jobs (owner_hash, platform, handle, mode, window_size, version)
            VALUES (%s,%s,%s,%s,%s,%s) RETURNING {COLUMNS}""",
        params,
    ).fetchone()
    db.execute("INSERT INTO job_outbox (job_id) VALUES (%s)", (row["id"],))
    return row, True


def lookup(db, owner, job_id, cancel=False):
    if cancel:
        changed = db.execute(
            """UPDATE analysis_jobs SET state='cancelled', lease=NULL, lease_until=NULL,
                   updated_at=now(), message=NULL
               WHERE id=%s AND owner_hash=%s AND state IN ('queued','running')""",
            (job_id, owner),
        )
        if changed.rowcount:
            db.execute("DELETE FROM job_outbox WHERE job_id=%s", (job_id,))
    return db.execute(
        f"SELECT {COLUMNS} FROM analysis_jobs WHERE id=%s AND owner_hash=%s", (job_id, owner)
    ).fetchone()


def recover(db):
    """Called by the dispatcher. A crashed worker requires no broker redelivery."""
    with db.transaction():
        db.execute(
            """WITH stopped AS (
                UPDATE analysis_jobs SET state='failed', lease=NULL, lease_until=NULL,
                    updated_at=now(), message='Analysis timed out. Please try again.'
                WHERE state IN ('queued','running') AND
                    (deadline <= now() OR (lease_until <= now() AND attempts >= %s))
                RETURNING id
            ) DELETE FROM job_outbox WHERE job_id IN (SELECT id FROM stopped)""",
            (MAX_ATTEMPTS,),
        )
        db.execute(
            """WITH stale AS (
                UPDATE analysis_jobs SET state='queued', lease=NULL, lease_until=NULL,
                    updated_at=now(), message='Restarting interrupted analysis.',
                    total=0, evaluated=0, skipped=0
                WHERE state='running' AND lease_until <= now() RETURNING id
            ) INSERT INTO job_outbox (job_id) SELECT id FROM stale"""
        )


def reserve_delivery(db):
    # Keep the event until claim, even after publish. If Redis loses a message
    # or the dispatcher exits mid-publish, it becomes eligible again.
    row = db.execute(
        """UPDATE job_outbox SET publish_at=now()+interval '60 seconds'
           WHERE job_id = (
               SELECT o.job_id FROM job_outbox o JOIN analysis_jobs j ON o.job_id=j.id
               JOIN provider_limits p ON j.platform=p.platform
               WHERE o.publish_at<=now() AND o.ready_at<=now() AND p.retry_at<=now()
                   AND j.state='queued' AND j.deadline>now()
               ORDER BY o.publish_at FOR UPDATE OF o SKIP LOCKED LIMIT 1
           ) RETURNING job_id"""
    ).fetchone()
    return row["job_id"] if row else None


def provider_lock(platform):
    return 1 if platform == "lichess" else 2


def claim(db, job_id):
    # One dedicated autocommit connection per task. A session lock spans the
    # provider import only. Connection loss also releases the lock.
    with db.transaction():
        job = db.execute(
            """SELECT j.* FROM analysis_jobs j JOIN job_outbox o ON j.id=o.job_id
               WHERE j.id=%s AND j.state='queued' AND j.deadline>now() AND o.ready_at<=now()
               FOR UPDATE OF j""",
            (job_id,),
        ).fetchone()
        if not job:
            return None
        lock = provider_lock(job["platform"])
        acquired = db.execute("SELECT pg_try_advisory_lock(83612,%s) AS ok", (lock,)).fetchone()["ok"]
        ready = db.execute(
            "SELECT retry_at<=now() AS ok FROM provider_limits WHERE platform=%s", (job["platform"],)
        ).fetchone()["ok"]
        if not acquired or not ready:
            db.execute(
                "UPDATE job_outbox SET publish_at=now()+interval '3 seconds' WHERE job_id=%s",
                (job_id,),
            )
            return None
        db.execute("DELETE FROM job_outbox WHERE job_id=%s", (job_id,))
        return db.execute(
            """UPDATE analysis_jobs SET state='running', attempts=attempts+1, updated_at=now(),
                   lease=gen_random_uuid(), lease_until=now()+interval '30 seconds', message=NULL
               WHERE id=%s RETURNING *""",
            (job_id,),
        ).fetchone()


def imported(db, job):
    db.execute("SELECT pg_advisory_unlock(83612,%s)", (provider_lock(job["platform"]),))


def heartbeat(db, job, progress=None):
    total, evaluated, skipped = progress or (None, None, None)
    changed = db.execute(
        f"""UPDATE analysis_jobs SET updated_at=now(), lease_until=now()+interval '30 seconds',
                total=coalesce(%s,total), evaluated=coalesce(%s,evaluated), skipped=coalesce(%s,skipped)
            WHERE {LIVE}""",
        (total, evaluated, skipped, job["id"], job["lease"]),
    )
    if not changed.rowcount:
        raise LostLease


def fail(db, job, message, *, transient=False, cooldown=0):
    delay = max(cooldown, 2 ** job["attempts"] + random.random())
    with db.transaction():
        if cooldown:
            db.execute(
                """UPDATE provider_limits SET retry_at=greatest(retry_at,now()+%s*interval '1 second')
                   WHERE platform=%s""",
                (cooldown, job["platform"]),
            )
        retry = transient and job["attempts"] < MAX_ATTEMPTS
        changed = db.execute(
            f"""UPDATE analysis_jobs SET state=CASE
                    WHEN %s AND deadline>now()+%s*interval '1 second' THEN 'queued' ELSE 'failed' END,
                    lease=NULL, lease_until=NULL, updated_at=now(), message=%s,
                    total=0, evaluated=0, skipped=0
                WHERE {LIVE} RETURNING state""",
            (retry, delay, message, job["id"], job["lease"]),
        ).fetchone()
        if changed and changed["state"] == "queued":
            db.execute(
                "INSERT INTO job_outbox (job_id,ready_at) VALUES (%s,now()+%s*interval '1 second')",
                (job["id"], delay),
            )


def complete(db, job, snapshot: Snapshot | None):
    with db.transaction():
        heartbeat(db, job)  # locks the row until the snapshot and transition both commit
        snapshot_id = None
        if snapshot:
            snapshot_id, _ = history.save(db, job["owner_hash"], snapshot, server=True)
        db.execute(
            """UPDATE analysis_jobs SET state='completed', snapshot_id=%s,
                   updated_at=now(), lease=NULL, lease_until=NULL, evaluated=total
               WHERE id=%s""",
            (snapshot_id, job["id"]),
        )
