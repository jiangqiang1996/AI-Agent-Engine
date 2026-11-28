#!/usr/bin/env python3
"""Apply an extra SQL increment (not covered by the migration tool) to the local test DB.

Engine-aware: picks the right client (psql / mysql / sqlcmd / sqlplus / gsql / ksql / disql)
from scripts/lib/profile.py based on Database.Engine (override via Database.Client).

Usage:
  python3 scripts/apply_sql_file.py --profile <profile> --sql-file sql/v1.3.0-postgresql.sql
  python3 scripts/apply_sql_file.py --profile my-mysql --sql-file sql/init.sql --drop-first a,b,c
"""

import argparse
import pathlib
import random
import sys
import tempfile

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from lib import profile as p  # noqa: E402


def do_apply_sql(cfg, sql_file, drop_first=None, container=None, db_user=None, db_name=None):
    db = cfg.get("Database") or {}
    spec = p.engine_spec(cfg)
    container = container or p.db_container(cfg)
    db_user = db_user or p.get(db, "User", "test")
    db_name = db_name or p.get(db, "Name", "app_test")
    db_password = str(p.get(db, "Password", "test123"))

    sql_path = pathlib.Path(sql_file)
    if not sql_path.is_absolute():
        sql_path = pathlib.Path(cfg["RepoRoot"]) / sql_file
    if not sql_path.exists():
        raise SystemExit(f"SQL file not found: {sql_path}")

    content = sql_path.read_text(encoding="utf-8", errors="replace")

    drops = drop_first or []
    if drops:
        template = p.get(db, "DropTemplate", spec.get("dropTemplate", ""))
        if not template:
            raise SystemExit(
                f"--drop-first is not supported for engine '{p.engine_name(cfg)}' (set Database.DropTemplate)."
            )
        content = p.fmt(template, {"tables": ", ".join(drops)}) + "\n" + content
        p.log(f"[apply-sql] drop-first prepended ({len(drops)} tables)")

    # Write the combined SQL locally and docker cp it (avoids shell/pipe encoding issues).
    tmp = pathlib.Path(tempfile.gettempdir()) / f"realtest-inc-{random.randint(0, 2**31 - 1)}.sql"
    tmp.write_text(content, encoding="utf-8")
    dest = f"/tmp/{tmp.name}"

    p.log(f"[apply-sql] docker cp -> {container}:{dest}")
    try:
        if p.run(["docker", "cp", str(tmp), f"{container}:{dest}"]).returncode != 0:
            raise SystemExit("docker cp failed")

        client = p.get(db, "Client") or spec["client"]
        mapping = {
            "user": db_user,
            "password": db_password,
            "name": db_name,
            "file": dest,
            "host": "localhost",
            "port": str(p.get(db, "HostPort", "")),
        }
        argv = [p.fmt(part, mapping) for part in client]
        p.log(f"[apply-sql] docker exec {container} {' '.join(argv)}")
        if p.run(["docker", "exec", container] + argv).returncode != 0:
            raise SystemExit("SQL apply failed")
    finally:
        try:
            tmp.unlink()
        except OSError:
            pass

    p.log("[apply-sql] done")


def main(argv=None):
    ap = argparse.ArgumentParser(description="Apply an extra SQL increment to the local test DB.")
    ap.add_argument("--profile", help="profile name or path")
    ap.add_argument("--repo-root", help="repository root (default: nearest .git upward)")
    ap.add_argument("--sql-file", required=True, help="SQL file (relative to repo root or absolute)")
    ap.add_argument("--drop-first", action="append", default=[],
                    help="comma-separated tables to drop before applying (repeatable)")
    ap.add_argument("--db-user")
    ap.add_argument("--db-name")
    ap.add_argument("--container")
    args = ap.parse_args(argv)

    script_dir = pathlib.Path(__file__).resolve().parent
    skill_dir = p.get_skill_dir(script_dir)
    repo_root = p.resolve_repo_root(args.repo_root)
    cfg = p.import_profile(args.profile, repo_root, skill_dir)

    drops = [t.strip() for group in args.drop_first for t in group.split(",") if t.strip()]
    do_apply_sql(cfg, args.sql_file, drop_first=drops,
                 container=args.container, db_user=args.db_user, db_name=args.db_name)


if __name__ == "__main__":
    main()
