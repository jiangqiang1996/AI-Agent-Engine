#!/usr/bin/env python3
"""Reset the local test DB to a clean baseline (remove containers + volume, then recreate).

The next test run recreates the schema through the project's migration tool (see the profile).

Usage:
  python3 scripts/reset_test_db.py --profile <profile>
"""

import argparse
import pathlib
import sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from lib import profile as p  # noqa: E402
import bootstrap_db  # noqa: E402


def main(argv=None):
    ap = argparse.ArgumentParser(description="Reset the local test DB (down -v + recreate).")
    ap.add_argument("--profile", help="profile name or path")
    ap.add_argument("--repo-root", help="repository root (default: nearest .git upward)")
    ap.add_argument("--with-es", action="store_true", help="also start Elasticsearch")
    args = ap.parse_args(argv)

    script_dir = pathlib.Path(__file__).resolve().parent
    skill_dir = p.get_skill_dir(script_dir)
    repo_root = p.resolve_repo_root(args.repo_root)
    cfg = p.import_profile(args.profile, repo_root, skill_dir)

    p.log("[reset-test-db] down -v + recreate via bootstrap_db ...")
    bootstrap_db.do_bootstrap(cfg, with_es=args.with_es, reset=True)


if __name__ == "__main__":
    main()
