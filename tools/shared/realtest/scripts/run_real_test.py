#!/usr/bin/env python3
"""Run backend tests (unit or integration) against a real database provisioned via Docker.

Integration (default) provisions the DB per the profile's Provisioning.Strategy.
Unit skips DB provisioning/migration entirely (external deps are mocked).

Usage:
  python3 scripts/run_real_test.py --test-class <TestClass>
  python3 scripts/run_real_test.py --mode unit --module <module> --test-class <TestClass>
  python3 scripts/run_real_test.py --profile <profile> --test-class <TestClass> \\
      --sql-file sql/v1.3.0-postgresql.sql --start-db
"""

import argparse
import pathlib
import sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from lib import profile as p  # noqa: E402

# Provisioning helpers are imported lazily in the branches that need them, so the
# unit-test mode stays usable in a skill copy that ships no Docker helpers.


def main(argv=None):
    ap = argparse.ArgumentParser(description="Run backend tests against a real database.")
    ap.add_argument("--profile", help="profile name or path")
    ap.add_argument("--repo-root", help="repository root (default: nearest .git upward)")
    ap.add_argument("--mode", choices=["unit", "integration"], default="integration")
    ap.add_argument("--test-class", required=True)
    ap.add_argument("--module")
    ap.add_argument("--start-db", action="store_true")
    ap.add_argument("--reset-db", action="store_true")
    ap.add_argument("--with-es", action="store_true")
    ap.add_argument("--sql-file", action="append", default=[], help="extra SQL increment(s) (repeatable)")
    ap.add_argument("--extra-maven-arg", action="append", default=[], help="extra build args (repeatable)")
    ap.add_argument("--coverage", action="store_true",
                    help="after a green run, summarize JaCoCo coverage (report_coverage.py)")
    argv = list(sys.argv[1:] if argv is None else argv)
    # Allow values that start with '-' (e.g. -Dfoo=bar) without needing the '=' form.
    normalized = []
    i = 0
    while i < len(argv):
        if argv[i] == "--extra-maven-arg" and i + 1 < len(argv) and argv[i + 1].startswith("-"):
            normalized.append("--extra-maven-arg=" + argv[i + 1])
            i += 2
        else:
            normalized.append(argv[i])
            i += 1
    args = ap.parse_args(normalized)

    script_dir = pathlib.Path(__file__).resolve().parent
    skill_dir = p.get_skill_dir(script_dir)
    repo_root = p.resolve_repo_root(args.repo_root)
    cfg = p.import_profile(args.profile, repo_root, skill_dir)

    mode = args.mode
    strategy = p.provisioning_strategy(cfg)
    boot_major = p.spring_boot_major(cfg)
    profile_name = cfg.get("Name") or pathlib.Path(cfg["ProfilePath"]).name

    p.log(f"[run-real-test] profile='{profile_name}' boot='{boot_major}' mode='{mode}' provisioning='{strategy}'")

    if mode == "unit":
        if args.reset_db or args.start_db or args.with_es or args.sql_file:
            p.log("[run-real-test] NOTE: --start-db/--reset-db/--with-es/--sql-file are ignored in unit mode.")
    elif strategy == "external-compose":
        # Skill-managed Docker DB (fallback when the project has no official container support).
        if args.reset_db or args.start_db:
            import bootstrap_db  # noqa: E402

            bootstrap_db.do_bootstrap(cfg, with_es=args.with_es, reset=args.reset_db)
        for sql in args.sql_file:
            import apply_sql_file  # noqa: E402

            apply_sql_file.do_apply_sql(cfg, sql)
        p.set_env_map(p.migration_env(cfg))
        p.set_env_map(p.db_env(cfg))
        if args.with_es:
            p.set_env_map(p.es_env(cfg))
    elif strategy == "external-env":
        # No Docker: point at an already-running real environment. Connection info and
        # credentials come from environment variables named by Database.Env (values may
        # use ${ENV_VAR} indirection). The skill never mutates the environment unless the
        # profile opts in with Provisioning.AllowMigrate.
        if args.start_db or args.reset_db or args.sql_file or args.with_es:
            p.log("[run-real-test] NOTE: --start-db/--reset-db/--with-es/--sql-file are ignored for "
                  "provisioning='external-env' (the environment is managed outside the skill).")
        if p.probe_enabled(cfg):
            p.probe_reachable(cfg)
        p.set_env_map(p.db_env(cfg))
        if p.allows_migrate(cfg):
            p.set_env_map(p.migration_env(cfg))
    else:
        # Official Spring Boot schemes: the app/test manages containers.
        if args.reset_db or args.start_db or args.sql_file:
            p.log(f"[run-real-test] NOTE: --start-db/--reset-db/--sql-file are ignored for provisioning='{strategy}' (managed by the app/tests).")
        if strategy == "spring-docker-compose":
            p.set_compose_environment(cfg)
            import os  # local import to keep this branch self-contained
            os.environ["SPRING_DOCKER_COMPOSE_FILE"] = p.to_posix(p.compose_file(cfg))
            os.environ["SPRING_DOCKER_COMPOSE_SKIP_IN_TESTS"] = "false"
            os.environ["SPRING_DOCKER_COMPOSE_LIFECYCLE_MANAGEMENT"] = "start-and-stop"
        # strategy == 'testcontainers': nothing to inject; @ServiceConnection wires the datasource.

    build = cfg["Build"]
    module = args.module or p.default_module_for_mode(build, mode)
    work_dir = pathlib.Path(repo_root) / p.get(cfg, "WorkDir", ".")
    exe = p.resolve_build_executable(build, work_dir)
    build_args = p.expand_build_args(p.build_args_for_mode(build, mode), module, args.test_class)
    if args.extra_maven_arg:
        build_args += args.extra_maven_arg

    p.log(f"[run-real-test] cd {work_dir}; {exe} {' '.join(build_args)}")
    res = p.run([exe] + build_args, cwd=work_dir)
    if res.returncode == 0 and args.coverage:
        # Coverage is read-only: it summarizes reports the project already produced.
        import report_coverage  # noqa: E402

        sys.exit(report_coverage.report(cfg))
    sys.exit(res.returncode)


if __name__ == "__main__":
    main()
