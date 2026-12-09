-- Evidence and ranking captured for one investigation. Live architecture and
-- change records can evolve without changing the saved investigation inputs.
CREATE TABLE investigation_snapshots (
    id BIGSERIAL PRIMARY KEY,
    incident_id TEXT NOT NULL REFERENCES incidents(id),
    workflow_id TEXT NOT NULL UNIQUE CHECK (LENGTH(BTRIM(workflow_id)) > 0),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    graph_snapshot JSONB NOT NULL CHECK (
        jsonb_typeof(graph_snapshot) = 'object'
        AND graph_snapshot ? 'resources'
        AND graph_snapshot ? 'relationships'
        AND jsonb_typeof(graph_snapshot -> 'resources') = 'array'
        AND jsonb_typeof(graph_snapshot -> 'relationships') = 'array'
    ),
    incident_snapshot JSONB NOT NULL CHECK (
        jsonb_typeof(incident_snapshot) = 'object'
    ),
    changes_snapshot JSONB NOT NULL CHECK (
        jsonb_typeof(changes_snapshot) = 'array'
    ),
    ranking_version TEXT NOT NULL CHECK (LENGTH(BTRIM(ranking_version)) > 0),
    lookback_hours INTEGER NOT NULL CHECK (lookback_hours BETWEEN 1 AND 24),
    ranking_result JSONB NOT NULL CHECK (jsonb_typeof(ranking_result) = 'array')
);

CREATE INDEX idx_snapshot_incident_time
    ON investigation_snapshots(incident_id, created_at DESC, id DESC);
