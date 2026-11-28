#!/usr/bin/env python3
"""Start local test dependencies (database; optional Elasticsearch) for the realtest skill.

The database engine is chosen by the profile's Database.Engine (postgres/mysql/mariadb/mssql/
oracle/opengauss/kingbase/dm); the compose service and client are engine-independent.

Usage:
  python3 scripts/bootstrap_db.py --profile <profile>
  python3 scripts/bootstrap_db.py --profile <profile> --with-es
  python3 scripts/bootstrap_db.py --profile <profile> --reset
"""

import argparse
import pathlib
import sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from lib import profile as p  # noqa: E402


def do_bootstrap(cfg, with_es=False, reset=False, wait_seconds=90):
    p.set_compose_environment(cfg)
    compose = p.compose_file(cfg)
    if not compose.exists():
        raise SystemExit(f"Compose file not found: {compose}")

    p.log(f"[bootstrap-db] profile='{cfg.get('Name')}' compose='{compose}'")

    if reset:
        p.log("[bootstrap-db] reset (down -v --remove-orphans) ...")
        p.run(["docker", "compose", "-f", str(compose), "--profile", "es", "down", "-v", "--remove-orphans"])

    up = ["docker", "compose", "-f", str(compose)]
    if with_es:
        up += ["--profile", "es"]
    # --remove-orphans keeps things clean after the compose service is renamed.
    up += ["up", "-d", "--remove-orphans"]
    if p.run(up).returncode != 0:
        raise SystemExit("docker compose up failed")

    pg = p.db_container(cfg)
    p.wait_container_healthy(pg, wait_seconds)
    p.log(f"[bootstrap-db] {pg} => healthy")

    if with_es and cfg.get("Elasticsearch"):
        es = p.get(cfg["Elasticsearch"], "Container", "realtest-es")
        p.wait_container_healthy(es, wait_seconds)
        p.log(f"[bootstrap-db] {es} => healthy")

    p.log("[bootstrap-db] ready.")


def main(argv=None):
    ap = argparse.ArgumentParser(description="Start local test dependencies (multi-engine database; optional Elasticsearch).")
    ap.add_argument("--profile", help="profile name or path")
    ap.add_argument("--repo-root", help="repository root (default: nearest .git upward)")
    ap.add_argument("--with-es", action="store_true", help="also start Elasticsearch")
    ap.add_argument("--reset", action="store_true", help="drop containers + volume first (down -v)")
    ap.add_argument("--wait-seconds", type=int, default=90, help="health-check timeout (default 90)")
    args = ap.parse_args(argv)

    script_dir = pathlib.Path(__file__).resolve().parent
    skill_dir = p.get_skill_dir(script_dir)
    repo_root = p.resolve_repo_root(args.repo_root)
    cfg = p.import_profile(args.profile, repo_root, skill_dir)
    do_bootstrap(cfg, with_es=args.with_es, reset=args.reset, wait_seconds=args.wait_seconds)


if __name__ == "__main__":
    main()
