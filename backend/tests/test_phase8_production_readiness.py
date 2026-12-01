"""Phase 8 Production Readiness Tests: /health, /ready DB probe, latency header, and Alembic single-head integrity."""

from pathlib import Path

from alembic.config import Config
from alembic.script import ScriptDirectory


class TestPhase8ProductionReadiness:
    def test_health_and_ready_endpoints(self, client):
        h = client.get("/health")
        assert h.status_code == 200
        assert h.json()["status"] == "ok"
        assert h.headers.get("X-Request-Id")
        assert float(h.headers.get("X-Process-Time-Ms", "-1")) >= 0.0

        r = client.get("/ready")
        assert r.status_code == 200, r.text
        body = r.json()
        assert body["status"] == "ready"
        assert body["database"] == "connected"
        assert body["db_latency_ms"] >= 0.0

    def test_alembic_has_single_linear_head(self):
        backend_dir = Path(__file__).resolve().parents[1]
        cfg = Config(str(backend_dir / "alembic.ini"))
        cfg.set_main_option("script_location", str(backend_dir / "alembic"))
        script = ScriptDirectory.from_config(cfg)
        heads = script.get_heads()
        assert len(heads) == 1, f"Expected single Alembic migration head, found: {heads}"
