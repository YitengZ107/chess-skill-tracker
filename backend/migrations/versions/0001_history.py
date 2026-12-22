"""Versioned browser observations and ordered player snapshots."""

from alembic import op

revision = "0001_history"
down_revision = None


def upgrade():
    op.execute("""
        CREATE TABLE players (
            id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
            platform text NOT NULL CHECK (platform IN ('chesscom','lichess')),
            handle text NOT NULL CHECK (handle ~ '^[a-z0-9_-]{1,40}$'),
            UNIQUE (platform, handle)
        );
        CREATE TABLE games (
            id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
            platform text NOT NULL CHECK (platform IN ('chesscom','lichess')),
            source_id text NOT NULL CHECK (source_id ~ '^[a-zA-Z0-9_-]{1,64}$'),
            UNIQUE (platform, source_id)
        );
        CREATE TABLE game_analyses (
            id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
            owner_hash bytea NOT NULL,
            player_id bigint NOT NULL REFERENCES players,
            game_id bigint NOT NULL REFERENCES games,
            version text NOT NULL,
            mode text NOT NULL CHECK (mode IN ('Rapid','Blitz','Bullet')),
            color text NOT NULL CHECK (color IN ('w','b')),
            played_at timestamptz,
            rating smallint CHECK (rating BETWEEN 0 AND 10000),
            outcome text CHECK (outcome IN ('win','draw','loss')),
            positions integer NOT NULL CHECK (positions >= 0),
            evaluations integer NOT NULL CHECK (evaluations >= positions),
            evidence jsonb NOT NULL CHECK (jsonb_typeof(evidence) = 'object'),
            digest bytea NOT NULL,
            UNIQUE (owner_hash, player_id, version, mode, game_id, digest)
        );
        CREATE INDEX analyses_game_idx ON game_analyses (game_id);
        CREATE TABLE snapshots (
            id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
            owner_hash bytea NOT NULL,
            player_id bigint NOT NULL REFERENCES players,
            version text NOT NULL,
            mode text NOT NULL CHECK (mode IN ('Rapid','Blitz','Bullet')),
            window_size smallint NOT NULL CHECK (window_size IN (30,100,300)),
            skipped smallint NOT NULL CHECK (skipped >= 0 AND skipped < window_size),
            saved_at timestamptz NOT NULL DEFAULT now(),
            digest bytea NOT NULL,
            UNIQUE (owner_hash, digest)
        );
        CREATE INDEX snapshots_history_idx
            ON snapshots (owner_hash, player_id, version, mode, window_size, id DESC);
        CREATE TABLE snapshot_games (
            snapshot_id bigint NOT NULL REFERENCES snapshots ON DELETE CASCADE,
            ordinal smallint NOT NULL CHECK (ordinal BETWEEN 1 AND 300),
            analysis_id bigint NOT NULL REFERENCES game_analyses,
            PRIMARY KEY (snapshot_id, ordinal),
            UNIQUE (snapshot_id, analysis_id)
        );
        CREATE INDEX snapshot_analysis_idx ON snapshot_games (analysis_id);
        CREATE TABLE skill_scores (
            snapshot_id bigint NOT NULL REFERENCES snapshots ON DELETE CASCADE,
            skill text NOT NULL CHECK (skill IN ('tactics','calculation','positional',
                'defense','attack','pawns','conversion','endgames')),
            score smallint CHECK (score BETWEEN 0 AND 100),
            PRIMARY KEY (snapshot_id, skill)
        )
    """)


def downgrade():
    op.execute("DROP TABLE skill_scores, snapshot_games, snapshots, game_analyses, games, players")
