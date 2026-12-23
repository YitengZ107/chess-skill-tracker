"""Durable server jobs, delivery outbox and distinct evidence provenance."""

from alembic import op

revision = "0002_analysis_jobs"
down_revision = "0001_history"


def upgrade():
    op.execute("""
        ALTER TABLE snapshots ADD COLUMN source text NOT NULL DEFAULT 'browser'
            CHECK (source IN ('browser','server'));
        ALTER TABLE game_analyses ADD COLUMN source text NOT NULL DEFAULT 'browser'
            CHECK (source IN ('browser','server'));

        CREATE TABLE provider_limits (
            platform text PRIMARY KEY,
            retry_at timestamptz NOT NULL DEFAULT '-infinity'
        );
        INSERT INTO provider_limits (platform) VALUES ('lichess'), ('chesscom');

        CREATE TABLE analysis_jobs (
            id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
            owner_hash bytea NOT NULL,
            platform text NOT NULL REFERENCES provider_limits,
            handle text NOT NULL CHECK (handle ~ '^[a-z0-9_-]{1,40}$'),
            mode text NOT NULL CHECK (mode IN ('Rapid','Blitz','Bullet')),
            window_size smallint NOT NULL CHECK (window_size IN (30,100,300)),
            version text NOT NULL,
            state text NOT NULL DEFAULT 'queued'
                CHECK (state IN ('queued','running','completed','cancelled','failed')),
            attempts smallint NOT NULL DEFAULT 0,
            total smallint NOT NULL DEFAULT 0 CHECK (total BETWEEN 0 AND window_size),
            evaluated smallint NOT NULL DEFAULT 0 CHECK (evaluated BETWEEN 0 AND total),
            skipped smallint NOT NULL DEFAULT 0 CHECK (skipped BETWEEN 0 AND window_size - total),
            snapshot_id bigint REFERENCES snapshots,
            message text,
            created_at timestamptz NOT NULL DEFAULT now(),
            updated_at timestamptz NOT NULL DEFAULT now(),
            deadline timestamptz NOT NULL DEFAULT now() + interval '1 hour',
            lease uuid,
            lease_until timestamptz,
            CHECK ((state = 'running') = (lease IS NOT NULL)),
            CHECK ((state = 'running') = (lease_until IS NOT NULL)),
            CHECK (snapshot_id IS NULL OR state = 'completed')
        );
        CREATE UNIQUE INDEX active_request ON analysis_jobs
            (owner_hash, platform, handle, mode, window_size, version)
            WHERE state IN ('queued','running');
        CREATE INDEX job_recovery ON analysis_jobs (deadline, lease_until)
            WHERE state IN ('queued','running');

        CREATE TABLE job_outbox (
            job_id uuid PRIMARY KEY REFERENCES analysis_jobs ON DELETE CASCADE,
            ready_at timestamptz NOT NULL DEFAULT now(),
            publish_at timestamptz NOT NULL DEFAULT now()
        );
        CREATE INDEX dispatch_due ON job_outbox (publish_at);
    """)


def downgrade():
    op.execute("""
        DROP TABLE job_outbox, analysis_jobs, provider_limits;
        ALTER TABLE snapshots DROP COLUMN source;
        ALTER TABLE game_analyses DROP COLUMN source;
    """)
