#!/usr/bin/env python3
"""Regenerate a numeric-order Liquibase master changelog (workaround for includeAll's
alphabetical sort). No project-specific master is shipped by the skill; this generates one.

Usage:
  python3 scripts/regenerate_liquibase_master.py --profile <profile>
  python3 scripts/regenerate_liquibase_master.py --source-dir <dir> --out-file generated/my-master.yaml
"""

import argparse
import pathlib
import sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from lib import profile as p  # noqa: E402


def main(argv=None):
    ap = argparse.ArgumentParser(description="Regenerate a numeric-order Liquibase master changelog.")
    ap.add_argument("--profile", help="profile name or path")
    ap.add_argument("--repo-root", help="repository root (default: nearest .git upward)")
    ap.add_argument("--source-dir", help="directory with v*.yaml changelog files")
    ap.add_argument("--out-file", help="master changelog to write")
    ap.add_argument("--changelog-prefix", default="classpath:db/changelog/all-logs/",
                    help="classpath prefix used in each include (default classpath:db/changelog/all-logs/)")
    args = ap.parse_args(argv)

    script_dir = pathlib.Path(__file__).resolve().parent
    skill_dir = p.get_skill_dir(script_dir)
    repo_root = p.resolve_repo_root(args.repo_root)

    source_dir = args.source_dir
    out_file = args.out_file
    prefix = args.changelog_prefix

    if args.profile:
        prof = p.import_profile(args.profile, repo_root, skill_dir)
        mig = prof.get("Migration") or {}
        if not source_dir:
            source_dir = p.get(mig, "SourceDir")
        if not out_file:
            out_file = p.get(mig, "OverrideFile")
        if migration_prefix := p.get(mig, "ChangelogPrefix"):
            prefix = migration_prefix
        if source_dir and not pathlib.Path(source_dir).is_absolute():
            source_dir = str(pathlib.Path(repo_root) / source_dir)
        if out_file and not pathlib.Path(out_file).is_absolute():
            out_file = str(pathlib.Path(skill_dir) / out_file)

    if not source_dir:
        raise SystemExit("SourceDir is required (or use --profile with Migration.SourceDir).")
    if not out_file:
        raise SystemExit("OutFile is required (or use --profile with Migration.OverrideFile).")

    ordered, alphabetical = p.write_liquibase_master(source_dir, out_file, prefix)
    p.log(f"[regenerate-master] wrote {out_file} ({len(ordered)} includes)")
    if alphabetical != ordered:
        p.log("[regenerate-master] WARNING: alphabetical order != numeric order (this is why the override exists).")


if __name__ == "__main__":
    main()
