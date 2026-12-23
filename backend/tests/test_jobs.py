import os
import secrets
import socket
import subprocess
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from threading import Thread

import pytest
import uvicorn
from celery.contrib.testing.worker import start_worker

from tracker import dispatcher, jobs, runner
from tracker.schemas import Snapshot
from tracker.worker import app as celery_app

API = "/api/v1/jobs"
PROFILE = {"platformId": "lichess", "username": "Fixture", "mode": "Rapid", "limit": 30}
FIXTURE = Path(__file__).resolve().parents[2] / "tests" / "fixtures" / "server.js"


def key():
    return {"Authorization": "Bearer " + secrets.token_hex(32)}


@pytest.fixture(autouse=True)
def isolated_jobs(database, monkeypatch):
    monkeypatch.setenv("ENABLE_ANALYSIS_JOBS", "1")
    monkeypatch.setattr(runner, "RUNNER", FIXTURE)
    yield
    with jobs.connect() as db:
        db.execute("DELETE FROM analysis_jobs")
        db.execute("UPDATE provider_limits SET retry_at='-infinity'")


def submit(client, auth, **changes):
    response = client.post(API, headers=auth, json={**PROFILE, **changes})
    assert response.status_code == 202, response.text
    assert response.json()["state"] == "queued"
    return response.json()["id"]


def status(client, auth, job_id):
    return client.get(f"{API}/{job_id}", headers=auth).json()


def test_job_admission_and_privacy(client, monkeypatch):
    auth = key()
    assert client.post(API, json=PROFILE).status_code == 401
    for extra in ({"source": "server"}, {"games": []}, {"limit": 1}, {"username": "x/y"}):
        assert client.post(API, json={**PROFILE, **extra}, headers=auth).status_code == 422
    with ThreadPoolExecutor(max_workers=8) as pool:
        results = list(pool.map(lambda _: client.post(API, json=PROFILE, headers=auth), range(8)))
    assert sorted(r.status_code for r in results) == [200] * 7 + [202]
    [url] = {r.headers["Location"] for r in results}
    assert client.get(url, headers=key()).status_code == 404
    assert client.post(url + "/cancel", headers=key()).status_code == 404
    with jobs.connect() as db:
        assert db.execute("SELECT count(*) AS n FROM job_outbox").fetchone()["n"] == 1
        assert jobs.reserve_delivery(db)
        assert not jobs.reserve_delivery(db)
    for _ in range(2):
        assert client.post(url + "/cancel", headers=auth).json()["state"] == "cancelled"
    assert submit(client, auth) != results[0].json()["id"]
    for i in range(5):
        submit(client, auth, username=f"player{i}")
    assert client.post(API, json=PROFILE, headers=auth).status_code == 200
    assert client.post(API, json={**PROFILE, "mode": "Blitz"}, headers=auth).status_code == 429
    monkeypatch.delenv("ENABLE_ANALYSIS_JOBS")
    assert client.post(API, json=PROFILE, headers=auth).status_code == 503


def test_fenced_cancellation_and_recovery(client, snapshot):
    auth = key()
    job_id = submit(client, auth)
    with jobs.connect() as db, jobs.connect() as other:
        first = jobs.claim(db, job_id)
        assert not jobs.claim(other, job_id)
        jobs.imported(db, first)
        jobs.heartbeat(db, first, (6, 3, 0))
        assert status(client, auth, job_id)["evaluated"] == 3
        db.execute("UPDATE analysis_jobs SET lease_until=now() WHERE id=%s", (job_id,))
        jobs.recover(db)
        second = jobs.claim(other, job_id)
        assert second["attempts"] == 2 and second["lease"] != first["lease"]
        with pytest.raises(jobs.LostLease):
            jobs.complete(db, first, Snapshot.model_validate(snapshot))
        client.post(f"{API}/{job_id}/cancel", headers=auth)
        with pytest.raises(jobs.LostLease):
            jobs.heartbeat(other, second)
        with pytest.raises(jobs.LostLease):
            jobs.complete(other, second, Snapshot.model_validate(snapshot))
        assert status(client, auth, job_id)["state"] == "cancelled"
        assert not jobs.claim(db, job_id)
        assert client.get("/api/v1/analyses", headers=auth, params=PROFILE).json()["items"] == []


def test_provider_serialization_and_retry_budget(client):
    auth = key()
    job_id = submit(client, auth)
    waiting = submit(client, auth, username="other")
    different = submit(client, auth, platformId="chesscom")
    with jobs.connect() as db:
        for attempt in range(1, 4):
            with jobs.connect() as worker:
                job = jobs.claim(worker, job_id)
                assert job["attempts"] == attempt
                assert not jobs.claim(db, waiting)
                if attempt == 1:
                    with jobs.connect() as another:
                        assert jobs.claim(another, different)
                jobs.fail(worker, job, "Network error", transient=True)
            assert not jobs.claim(db, job_id)
            if attempt < 3:
                assert status(client, auth, job_id)["state"] == "queued"
                db.execute("UPDATE job_outbox SET ready_at=now() WHERE job_id=%s", (job_id,))
        assert status(client, auth, job_id)["state"] == "failed"
        assert jobs.claim(db, waiting)["attempts"] == 1
        db.execute("UPDATE analysis_jobs SET deadline=now()")
        jobs.recover(db)
        assert status(client, auth, waiting)["state"] == "failed"


def test_dispatcher_republishes_unclaimed_events(client, monkeypatch):
    job_id = submit(client, key())
    with jobs.connect() as db:

        def offline(**kwargs):
            raise OSError("Redis unavailable")

        monkeypatch.setattr(dispatcher.analyze, "apply_async", offline)
        with pytest.raises(OSError):
            dispatcher.dispatch(db)
        assert not jobs.reserve_delivery(db)
        db.execute("UPDATE job_outbox SET publish_at=now()")
        assert str(jobs.reserve_delivery(db)) == job_id
        db.execute("UPDATE job_outbox SET publish_at=now()")
        assert str(jobs.reserve_delivery(db)) == job_id
        assert jobs.claim(db, job_id)
        assert not jobs.reserve_delivery(db)


@pytest.mark.parametrize("platform", ["lichess", "chesscom"])
def test_server_engine_and_provenance(client, snapshot, platform):
    auth = key()
    snapshot["platformId"] = platform
    if platform == "chesscom":
        for i, game in enumerate(snapshot["games"]):
            game["sourceId"] = str(100 + i)
    uploaded = client.post("/api/v1/analyses", json=snapshot, headers=auth).json()["id"]
    job_id = submit(client, auth, platformId=platform)
    runner.run(job_id)
    runner.run(job_id)
    job = status(client, auth, job_id)
    assert job["state"] == "completed", job
    assert job["total"] == job["evaluated"] == 6
    assert job["snapshotId"] != uploaded
    url = f"/api/v1/analyses/{job['snapshotId']}"
    result = client.get(url, headers=auth).json()
    assert result["source"] == "server"
    assert client.get(url, headers=key()).status_code == 404
    assert result["games"] == snapshot["games"]
    assert result["scores"] == snapshot["scores"]
    assert client.post(f"{API}/{job_id}/cancel", headers=auth).json() == job
    with jobs.connect() as db:
        assert (
            db.execute(
                """SELECT count(DISTINCT analysis_id) AS n FROM snapshot_games
               WHERE snapshot_id IN (%s, %s)""",
                (uploaded, job["snapshotId"]),
            ).fetchone()["n"]
            == 12
        )


@pytest.mark.parametrize(
    ("username", "state"), [("empty", "completed"), ("missing", "failed"), ("limited", "queued")]
)
def test_provider_outcomes(client, username, state):
    auth = key()
    job_id = submit(client, auth, username=username)
    runner.run(job_id)
    job = status(client, auth, job_id)
    assert job["state"] == state and job["snapshotId"] is None
    if username == "limited":
        with jobs.connect() as db:
            assert db.execute(
                """SELECT retry_at > now()+interval '70 seconds' AS delayed
                   FROM provider_limits WHERE platform='lichess'"""
            ).fetchone()["delayed"]
            assert not jobs.claim(db, submit(client, auth))
            assert not jobs.reserve_delivery(db)


@pytest.fixture
def broker(monkeypatch):
    url = os.getenv("TEST_REDIS_URL")
    if not url:
        pytest.skip("Queue integration requires a disposable TEST_REDIS_URL")
    monkeypatch.setenv("CELERY_BROKER_URL", url)
    with start_worker(celery_app, pool="solo", perform_ping_check=False, shutdown_timeout=15):
        yield


def test_real_delivery(client, broker):
    auth = key()
    job_id = submit(client, auth)
    with jobs.connect() as db:
        assert dispatcher.dispatch(db)
    until = time.monotonic() + 25
    while time.monotonic() < until:
        job = status(client, auth, job_id)
        if job["state"] in ("completed", "failed"):
            break
        time.sleep(0.1)
    assert job["state"] == "completed" and job["evaluated"] == 6, job


def test_chrome_dashboard(broker, monkeypatch):
    if not os.getenv("TEST_BROWSER"):
        pytest.skip("Set TEST_BROWSER=1 to exercise installed Chrome")
    from tracker.main import app

    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        port = sock.getsockname()[1]
        server = uvicorn.Server(uvicorn.Config(app, log_level="warning"))
        thread = Thread(target=server.run, kwargs={"sockets": [sock]}, daemon=True)
        thread.start()
        try:
            monkeypatch.setenv("HISTORY_PROXY_TARGET", f"http://127.0.0.1:{port}")
            with (
                jobs.connect() as db,
                subprocess.Popen(["node", "scripts/check-jobs.js"], cwd=FIXTURE.parents[2]) as browser,
            ):
                try:
                    until = time.monotonic() + 80
                    while browser.poll() is None and time.monotonic() < until:
                        dispatcher.dispatch(db)
                        time.sleep(0.1)
                    assert browser.poll() == 0
                finally:
                    if browser.poll() is None:
                        browser.kill()
        finally:
            server.should_exit = True
            thread.join(timeout=5)
