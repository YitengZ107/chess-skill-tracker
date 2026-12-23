"""All statements for one save run in the caller's READ COMMITTED transaction."""

import hashlib
import json

from psycopg import Connection
from psycopg.types.json import Jsonb

from .schemas import VERSION, Snapshot


def digest(value) -> bytes:
    return hashlib.sha256(json.dumps(value, sort_keys=True, separators=(",", ":")).encode()).digest()


def save(db: Connection, owner: bytes, snapshot: Snapshot, *, server=False) -> tuple[int, bool]:
    platform = snapshot.platformId
    identity = (platform, snapshot.username)
    db.execute(
        """
        INSERT INTO players (platform, handle) VALUES (%s, %s)
        ON CONFLICT DO NOTHING
    """,
        identity,
    )
    player = db.execute(
        "SELECT id FROM players WHERE platform = %s AND handle = %s", identity
    ).fetchone()["id"]

    body = snapshot.model_dump()

    # Keep existing browser digests stable. A matching upload must never take
    # the place of evidence produced by the server or inherit its provenance.
    def fingerprint(value):
        return digest(["server", value] if server else value)

    params = {
        "source": "server" if server else "browser",
        "owner": owner,
        "player": player,
        "version": snapshot.version,
        "mode": snapshot.mode,
        "size": snapshot.limit,
        "skipped": snapshot.skipped,
        "digest": fingerprint(body),
        "platform": platform,
    }
    row = db.execute(
        """
        INSERT INTO snapshots (owner_hash, player_id, version, mode, window_size, skipped, digest, source)
        VALUES (%(owner)s, %(player)s, %(version)s, %(mode)s, %(size)s, %(skipped)s, %(digest)s, %(source)s)
        ON CONFLICT (owner_hash, digest) DO NOTHING RETURNING id
    """,
        params,
    ).fetchone()
    if row is None:
        # A separate statement sees the winning transaction after a conflicting INSERT waits.
        existing = db.execute(
            """
            SELECT id FROM snapshots WHERE owner_hash = %(owner)s AND digest = %(digest)s
        """,
            params,
        ).fetchone()
        return existing["id"], False

    params["id"] = row["id"]
    games = body["games"]
    params["ids"] = [game["sourceId"] for game in games]
    params["hashes"] = [fingerprint(game) for game in games]
    params["games"] = Jsonb(games)
    # Insert in a consistent order even when concurrent windows order the same games differently.
    db.execute(
        """
        INSERT INTO games (platform, source_id)
        SELECT %(platform)s, source FROM unnest(%(ids)s::text[]) AS source
        ORDER BY source ON CONFLICT DO NOTHING
    """,
        params,
    )
    db.execute(
        """
        INSERT INTO game_analyses (owner_hash, player_id, version, mode, game_id, digest, source,
                                   color, played_at, rating, outcome, positions, evaluations, evidence)
        SELECT %(owner)s, %(player)s, %(version)s, %(mode)s, g.id,
               (%(hashes)s::bytea[])[ordinal], %(source)s, item->>'color',
               to_timestamp((item->>'playedAt')::double precision / 1000),
               (item->>'rating')::int, item->>'outcome', (item->>'positions')::int,
               (item->>'evaluations')::int,
               item - ARRAY['sourceId','color','playedAt','rating','outcome','positions','evaluations']
        FROM jsonb_array_elements(%(games)s) WITH ORDINALITY AS input(item, ordinal)
        JOIN games g ON g.platform = %(platform)s AND g.source_id = item->>'sourceId'
        ORDER BY g.id ON CONFLICT DO NOTHING
    """,
        params,
    )
    linked = db.execute(
        """
        INSERT INTO snapshot_games (snapshot_id, ordinal, analysis_id)
        SELECT %(id)s, ordinal, a.id
        FROM unnest(%(ids)s::text[], %(hashes)s::bytea[]) WITH ORDINALITY AS input(source, hash, ordinal)
        JOIN games g ON g.platform = %(platform)s AND g.source_id = source
        JOIN game_analyses a ON a.game_id = g.id AND a.digest = hash
           AND a.owner_hash = %(owner)s AND a.player_id = %(player)s
           AND a.version = %(version)s AND a.mode = %(mode)s
    """,
        params,
    )
    if linked.rowcount != len(games):
        raise RuntimeError("Incomplete snapshot membership")
    db.execute(
        """
        INSERT INTO skill_scores (snapshot_id, skill, score)
        SELECT %s, key, value::int FROM jsonb_each_text(%s)
    """,
        (row["id"], Jsonb(snapshot.scores)),
    )
    return row["id"], True


def list_history(db, owner, platform, handle, mode, size, before, take):
    # Bound the page before counting games. Keep the heavier JSON evidence off this path.
    return db.execute(
        """
        SELECT s.id, s.source, s.saved_at AS "savedAt", s.skipped, stats.*,
            (SELECT jsonb_object_agg(skill, score) FROM skill_scores WHERE snapshot_id = s.id) AS scores
        FROM (
            SELECT id, source, saved_at, skipped FROM snapshots
            WHERE owner_hash = %s AND player_id = (
                SELECT id FROM players WHERE platform = %s AND handle = %s
            ) AND version = %s AND mode = %s AND window_size = %s AND id < %s
            ORDER BY id DESC LIMIT %s
        ) s
        CROSS JOIN LATERAL (
            SELECT count(*) AS analyzed, count(*) FILTER (WHERE outcome = 'win') AS wins,
                count(*) FILTER (WHERE outcome = 'draw') AS draws,
                count(*) FILTER (WHERE outcome = 'loss') AS losses,
                (array_agg(a.rating ORDER BY sg.ordinal))[1] AS rating,
                sum(a.positions) AS positions, sum(a.evaluations) AS evaluations
            FROM snapshot_games sg JOIN game_analyses a ON a.id = sg.analysis_id
            WHERE sg.snapshot_id = s.id
        ) stats
        ORDER BY s.id DESC
    """,
        (owner, platform, handle, VERSION, mode, size, before, take),
    ).fetchall()


def detail(db, owner, snapshot_id):
    row = db.execute(
        """
        SELECT s.id, s.source, p.platform AS "platformId", p.handle AS username, s.mode,
               s.window_size AS "limit", s.version, s.saved_at AS "savedAt", s.skipped,
               (SELECT jsonb_object_agg(skill, score) FROM skill_scores WHERE snapshot_id = s.id) AS scores
        FROM snapshots s JOIN players p ON p.id = s.player_id
        WHERE s.owner_hash = %s AND s.id = %s
    """,
        (owner, snapshot_id),
    ).fetchone()
    if not row:
        return None
    observations = db.execute(
        """
        SELECT g.source_id AS "sourceId", a.color, a.rating, a.outcome, a.positions, a.evaluations,
               (extract(epoch FROM a.played_at) * 1000)::bigint AS "playedAt", a.evidence
        FROM snapshot_games sg JOIN game_analyses a ON a.id = sg.analysis_id
        JOIN games g ON g.id = a.game_id
        WHERE sg.snapshot_id = %s AND a.owner_hash = %s ORDER BY sg.ordinal
    """,
        (snapshot_id, owner),
    ).fetchall()
    for game in observations:
        game.update(game.pop("evidence"))
    return {**row, "games": observations}
