import secrets
from concurrent.futures import ThreadPoolExecutor

import psycopg
import pytest
from pydantic import ValidationError

from tracker.main import MAX_BODY
from tracker.schemas import Snapshot

API = "/api/v1/analyses"


def key():
    return {"Authorization": "Bearer " + secrets.token_hex(32)}


def query(snapshot):
    return {name: snapshot[name] for name in ("username", "platformId", "mode", "limit")}


def test_worker_contract_and_normalization(snapshot):
    snapshot["username"] = "  Fixture  "
    validated = Snapshot.model_validate(snapshot)
    assert validated.username == "fixture"
    assert len(validated.games) == 6
    assert any(score is not None for score in validated.scores.values())
    assert any(score is None for score in validated.scores.values())


@pytest.mark.parametrize(
    "change",
    [
        {"platformId": "another"},
        {"mode": "Classical"},
        {"limit": 5},
        {"username": "a/b"},
        {"skipped": 30},
        {"games": []},
        {"version": "old"},
        {"scores": {}},
        {"trusted": True},
    ],
)
def test_invalid_window(snapshot, change):
    with pytest.raises(ValidationError):
        Snapshot.model_validate({**snapshot, **change})


def test_round_trip_and_privacy(client, snapshot):
    auth = key()
    snapshot["username"] = "  Fixture  "
    for game, outcome in zip(snapshot["games"], ["win", "loss", "draw"], strict=False):
        game["outcome"] = outcome
    assert client.get("/health").json() == {"status": "ok"}
    saved = client.post(API, json=snapshot, headers=auth)
    assert saved.status_code == 201
    url = saved.headers["Location"]
    assert client.get(url).status_code == 401
    assert client.get(url, headers=key()).status_code == 404
    assert client.get(API, params=query(snapshot), headers=key()).json()["items"] == []
    detail = client.get(url, headers=auth)
    assert detail.headers["Cache-Control"] == "no-store"
    assert detail.json()["games"] == snapshot["games"]
    assert detail.json()["scores"] == snapshot["scores"]
    assert detail.json()["username"] == "fixture"
    params = {**query(snapshot), "username": "FIXTURE"}
    [summary] = client.get(API, params=params, headers=auth).json()["items"]
    assert summary["analyzed"] == 6 and summary["rating"] == 1500
    assert summary["wins"] == summary["draws"] == summary["losses"] == 1
    assert summary["evaluations"] >= summary["positions"] > 0
    assert summary["scores"] == snapshot["scores"] and "games" not in summary
    for change in (
        {"mode": "Blitz"},
        {"platformId": "chesscom"},
        {"limit": 100},
        {"username": "other"},
    ):
        assert not client.get(API, params={**params, **change}, headers=auth).json()["items"]


def test_rejects_invalid_and_oversized_requests(client, snapshot):
    auth = key()
    assert client.post(API, json=snapshot).status_code == 401
    assert client.post(API, content=b"", headers=auth).status_code == 422
    assert client.post(API, content=b"x" * (MAX_BODY + 1), headers=auth).status_code == 413
    assert client.get(API, params={**query(snapshot), "limit": 31}, headers=auth).status_code == 422
    assert client.get(f"{API}/0", headers=auth).status_code == 422
    games = snapshot["games"]
    for data in (
        {**snapshot, "games": games * 2},
        {**snapshot, "scores": {**snapshot["scores"], "tactics": 101}},
        {**snapshot, "games": [{**games[0], "pgn": "private moves"}]},
        {**snapshot, "games": [{**games[0], "style": {}}]},
        {**snapshot, "games": [{**games[0], "positions": 1000}]},
    ):
        response = client.post(API, json=data, headers=auth)
        assert response.status_code == 422
        assert "private moves" not in response.text
    assert not client.get(API, params=query(snapshot), headers=auth).json()["items"]


def test_parallel_retries_and_overlapping_windows(client, database, snapshot):
    auth = key()
    payloads = [snapshot, {**snapshot, "limit": 100, "games": snapshot["games"][::-1]}] * 4
    with ThreadPoolExecutor(max_workers=8) as pool:
        results = list(pool.map(lambda body: client.post(API, headers=auth, json=body), payloads))
    assert sorted(r.status_code for r in results) == [200] * 6 + [201] * 2
    ids = list({r.json()["id"] for r in results})
    assert len(ids) == 2
    with psycopg.connect(database) as db:
        assert db.execute(
            """
            SELECT count(*), count(distinct analysis_id) FROM snapshot_games
            WHERE snapshot_id = ANY(%s)
        """,
            (ids,),
        ).fetchone() == (12, 6)
    snapshot["games"][0]["rating"] = 1575
    new = client.post(API, headers=auth, json=snapshot).json()["id"]
    first = client.get(API, headers=auth, params={**query(snapshot), "take": 1}).json()
    assert first["items"][0]["id"] == new == first["next"]
    second = client.get(API, headers=auth, params={**query(snapshot), "before": new}).json()
    assert second["next"] is None and second["items"][0]["rating"] == 1500


def test_error_rolls_back_entire_snapshot(client, database, snapshot, monkeypatch):
    from tracker import history

    auth = key()
    snapshot["username"] = "rollback"
    save = history.save

    def fail_after_insert(*args):
        save(*args)
        raise psycopg.OperationalError("sensitive failure")

    monkeypatch.setattr(history, "save", fail_after_insert)
    response = client.post(API, json=snapshot, headers=auth)
    assert response.status_code == 503 and "sensitive" not in response.text
    with psycopg.connect(database) as db:
        assert db.execute("SELECT 1 FROM players WHERE handle = 'rollback'").fetchone() is None
