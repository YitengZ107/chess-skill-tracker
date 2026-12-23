"""Publish durable requests and recover timed-out attempts independently of HTTP."""

import logging
import time

import psycopg
from kombu.exceptions import OperationalError
from redis.exceptions import RedisError

from . import jobs
from .worker import analyze

logger = logging.getLogger(__name__)


def dispatch(db):
    job_id = jobs.reserve_delivery(db)
    if job_id is None:
        return False
    try:
        analyze.apply_async(args=[str(job_id)], retry=False, expires=60)
    except Exception:
        db.execute(
            "UPDATE job_outbox SET publish_at=now()+interval '5 seconds' WHERE job_id=%s",
            (job_id,),
        )
        raise
    return True


def main():
    logging.basicConfig(level=logging.INFO)
    while True:
        try:
            with jobs.connect() as db:
                while True:
                    jobs.recover(db)
                    for _ in range(10):
                        if not dispatch(db):
                            break
                    time.sleep(1)
        except (psycopg.Error, OperationalError, RedisError, OSError) as exc:
            logger.warning("Dispatch unavailable (%s), retrying", type(exc).__name__)
            time.sleep(3)


if __name__ == "__main__":
    main()
