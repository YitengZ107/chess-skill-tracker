"""Run explicitly with python -m pytest backend/tests/benchmark.py -s -q."""

import hashlib
import json
import math
import secrets
from concurrent.futures import ThreadPoolExecutor
from statistics import mean, median
from time import perf_counter

import psycopg
from psycopg.rows import dict_row

from tracker.history import list_history

API = "/api/v1/analyses"


def measure(operation, count=40, concurrency=1):
    operation()  # Warm up the pool, DB page cache and request handling.

    def timed(_):
        start = perf_counter()
        operation()
        return (perf_counter() - start) * 1000

    start = perf_counter()
    with ThreadPoolExecutor(max_workers=concurrency) as pool:
        samples = sorted(pool.map(timed, range(count)))
    elapsed = perf_counter() - start
    return {
        "requests": count,
        "concurrency": concurrency,
        "mean_ms": round(mean(samples), 2),
        "median_ms": round(median(samples), 2),
        "p95_ms": round(samples[math.ceil(count * 0.95) - 1], 2),
        "ops_per_second": round(count / elapsed, 1),
    }


def test_storage_benchmark(client, database, full_window):
    token = secrets.token_hex(32)
    auth = {"Authorization": "Bearer " + token}
    owner = hashlib.sha256(token.encode()).digest()
    params = {k: full_window[k] for k in ("username", "platformId", "mode", "limit")}
    start = perf_counter()
    saved = client.post(API, headers=auth, json=full_window)
    elapsed = (perf_counter() - start) * 1000
    assert saved.status_code == 201, saved.text
    url = saved.headers["Location"]
    assert client.get(url, headers=auth).json()["games"] == full_window["games"]

    def summaries():
        response = client.get(API, headers=auth, params=params)
        assert response.status_code == 200

    def details():
        assert client.get(url, headers=auth).status_code == 200

    with psycopg.connect(database, row_factory=dict_row, autocommit=True) as db:

        def query():
            rows = list_history(
                db,
                owner,
                params["platformId"],
                params["username"],
                params["mode"],
                params["limit"],
                2**63 - 1,
                21,
            )
            assert rows[0]["analyzed"] == 300

        print(
            json.dumps(
                {
                    "workload": "one synthetic 300-game snapshot, in-process ASGI, no external network",
                    "postgres": db.info.server_version,
                    "first_write_ms": round(elapsed, 2),
                    "list_sql": measure(query),
                    "list_api": measure(summaries),
                    "detail_api": measure(details),
                    "list_api_concurrent": measure(summaries, concurrency=4),
                },
                indent=2,
            )
        )
