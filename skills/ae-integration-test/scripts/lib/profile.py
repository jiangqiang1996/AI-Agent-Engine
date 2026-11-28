"""realtest shared helpers.

Python 3 (stdlib only, no third-party deps) so the scripts run on Windows, Linux,
macOS and CI wherever a backend can be built and Docker is available.
"""

from __future__ import annotations

import json
import os
import pathlib
import re
import subprocess
import time


# ---------------------------------------------------------------------------
# repo / skill locations
# ---------------------------------------------------------------------------

def resolve_repo_root(explicit=None) -> pathlib.Path:
    if explicit:
        return pathlib.Path(explicit).resolve()
    here = pathlib.Path.cwd()
    for parent in (here, *here.parents):
        if (parent / ".git").exists():
            return parent
    return here


def get_skill_dir(script_dir) -> pathlib.Path:
    # script_dir = <skill>/scripts  ->  <skill>
    return pathlib.Path(script_dir).resolve().parent


# ---------------------------------------------------------------------------
# JSONC (JSON with // and /* */ comments and trailing commas)
# ---------------------------------------------------------------------------

def strip_json_comments(text: str) -> str:
    out = []
    i = 0
    n = len(text)
    in_string = False
    in_line = False
    in_block = False
    while i < n:
        c = text[i]
        c2 = text[i + 1] if i + 1 < n else ""
        if in_line:
            if c == "\n":
                in_line = False
                out.append(c)
            i += 1
            continue
        if in_block:
            if c == "*" and c2 == "/":
                in_block = False
                i += 2
            else:
                i += 1
            continue
        if in_string:
            out.append(c)
            if c == "\\":
                out.append(c2)
                i += 2
                continue
            if c == '"':
                in_string = False
            i += 1
            continue
        if c == '"':
            in_string = True
            out.append(c)
            i += 1
            continue
        if c == "/" and c2 == "/":
            in_line = True
            i += 2
            continue
        if c == "/" and c2 == "*":
            in_block = True
            i += 2
            continue
        out.append(c)
        i += 1
    # Drop trailing commas. Safe for config files (no ",}" sequences inside strings).
    return re.sub(r",(\s*[}\]])", r"\1", "".join(out))


def load_data_file(path) -> dict:
    raw = pathlib.Path(path).read_text(encoding="utf-8")
    return json.loads(strip_json_comments(raw))


# ---------------------------------------------------------------------------
# profile loading
# ---------------------------------------------------------------------------

def import_profile(profile_ref=None, repo_root=None, skill_dir=None) -> dict:
    profiles_dir = pathlib.Path(skill_dir) / "profiles"
    file = None

    if profile_ref:
        candidates = []
        ref = pathlib.Path(profile_ref)
        if ref.is_absolute():
            candidates.append(ref)
        else:
            candidates.append(pathlib.Path.cwd() / profile_ref)
            candidates.append(profiles_dir / profile_ref)
            candidates.append(profiles_dir / (profile_ref + ".jsonc"))
            candidates.append(profiles_dir / (profile_ref + ".json"))
        for cand in candidates:
            if cand.exists():
                file = cand.resolve()
                break
        if file is None:
            raise SystemExit(f"Profile not found: {profile_ref} (looked in {profiles_dir})")
    else:
        files = []
        if profiles_dir.exists():
            files = sorted(
                f for f in profiles_dir.iterdir()
                if f.is_file()
                and re.search(r"\.(jsonc|json)$", f.name, re.IGNORECASE)
                and not re.match(r"profile\.template\.", f.name, re.IGNORECASE)
            )
        for f in files:
            try:
                probe = load_data_file(f)
            except Exception:
                continue
            match_paths = probe.get("MatchPaths") or []
            if match_paths and all((pathlib.Path(repo_root) / mp).exists() for mp in match_paths):
                file = f
                break
        if file is None and (profiles_dir / "default.jsonc").exists():
            file = profiles_dir / "default.jsonc"
        if file is None:
            raise SystemExit(
                "No matching profile. Create profiles/<name>.jsonc from "
                "profiles/profile.template.jsonc (or run scripts/detect_project.py) "
                "and pass --profile <name>."
            )

    cfg = load_data_file(file)
    cfg["SkillDir"] = str(pathlib.Path(skill_dir))
    cfg["RepoRoot"] = str(pathlib.Path(repo_root))
    cfg["ProfilePath"] = str(file)
    return cfg


# ---------------------------------------------------------------------------
# small dict helpers
# ---------------------------------------------------------------------------

def get(obj, key, default=None):
    if isinstance(obj, dict) and obj.get(key) is not None:
        return obj[key]
    return default


def provisioning_strategy(cfg: dict) -> str:
    return get(cfg.get("Provisioning") or {}, "Strategy", "external-compose")


def spring_boot_major(cfg: dict) -> int:
    try:
        return int(get(cfg.get("SpringBoot") or {}, "Major", 0))
    except (TypeError, ValueError):
        return 0


def provisioning(cfg: dict) -> dict:
    return cfg.get("Provisioning") or {}


def allows_migrate(cfg: dict) -> bool:
    """Whether the skill may run migration/override master against the target DB.

    Defaults to False: an external (shared) environment is assumed already migrated,
    and the skill must not mutate it unless the profile explicitly opts in.
    """
    value = get(provisioning(cfg), "AllowMigrate", False)
    if isinstance(value, str):
        return value.strip().lower() in ("1", "true", "yes", "on")
    return bool(value)


def probe_enabled(cfg: dict) -> bool:
    value = get(provisioning(cfg), "Probe", True)
    if isinstance(value, str):
        return value.strip().lower() not in ("0", "false", "no", "off")
    return bool(value)


def resolve_indirection(value):
    """Resolve `${ENV_VAR}` references from the process environment.

    Lets a profile stay project-agnostic and secret-free: connection info and
    credentials live in environment variables, the profile only names them.
    """
    if value is None:
        return value
    text = str(value)

    def repl(match):
        name = match.group(1)
        resolved = os.environ.get(name)
        if resolved is None:
            raise SystemExit(
                f"Profile references environment variable {name!r} but it is not set "
                "(required for the external-env provisioning strategy)."
            )
        return resolved

    return re.sub(r"\$\{([A-Za-z_][A-Za-z0-9_]*)\}", repl, text)


def probe_reachable(cfg: dict, timeout: float = 3.0) -> None:
    """TCP-connect to Database.Host:HostPort so a missing external env fails fast."""
    import socket

    db = cfg.get("Database") or {}
    host = str(get(db, "Host", "localhost"))
    port = int(get(db, "HostPort", 15432))
    try:
        with socket.create_connection((host, port), timeout=timeout):
            return
    except OSError as error:
        raise SystemExit(
            f"External test database not reachable at {host}:{port} ({error}). "
            "Check Database.Host/HostPort or the provisioning strategy."
        )


# ---------------------------------------------------------------------------
# database engines (multi-engine; override any field via profile Database.*)
# ---------------------------------------------------------------------------

ENGINES = {
    "postgres": {
        "image": "postgres:16-alpine",
        "internalPort": 5432,
        "dataDir": "/var/lib/postgresql/data",
        "healthcheck": "pg_isready -U {user} -d {name}",
        "client": ["psql", "-U", "{user}", "-d", "{name}", "-v", "ON_ERROR_STOP=1", "-f", "{file}"],
        "dropTemplate": "DROP TABLE IF EXISTS {tables} CASCADE;",
    },
    "opengauss": {
        "image": "opengauss/opengauss:5.0.0",
        "internalPort": 5432,
        "dataDir": "/var/lib/opengauss/data",
        "healthcheck": "gsql -d postgres -c 'select 1'",
        "client": ["gsql", "-U", "{user}", "-d", "{name}", "-f", "{file}"],
        "dropTemplate": "DROP TABLE IF EXISTS {tables} CASCADE;",
    },
    "mysql": {
        "image": "mysql:8",
        "internalPort": 3306,
        "dataDir": "/var/lib/mysql",
        "healthcheck": "mysqladmin ping -h 127.0.0.1 -uroot -p{password}",
        "client": ["sh", "-c", "mysql -h 127.0.0.1 -u{user} -p{password} {name} < {file}"],
        "dropTemplate": "SET FOREIGN_KEY_CHECKS=0;\nDROP TABLE IF EXISTS {tables};\nSET FOREIGN_KEY_CHECKS=1;",
    },
    "mariadb": {
        "image": "mariadb:11",
        "internalPort": 3306,
        "dataDir": "/var/lib/mysql",
        "healthcheck": "healthcheck.sh --connect --innodb_initialized",
        "client": ["sh", "-c", "mariadb -h 127.0.0.1 -u{user} -p{password} {name} < {file}"],
        "dropTemplate": "SET FOREIGN_KEY_CHECKS=0;\nDROP TABLE IF EXISTS {tables};\nSET FOREIGN_KEY_CHECKS=1;",
    },
    "mssql": {
        "image": "mcr.microsoft.com/mssql/server:2022-latest",
        "internalPort": 1433,
        "dataDir": "/var/opt/mssql",
        "healthcheck": "/opt/mssql-tools18/bin/sqlcmd -C -S localhost -U sa -P {password} -Q 'SELECT 1'",
        "client": ["/opt/mssql-tools18/bin/sqlcmd", "-C", "-S", "localhost", "-U", "{user}", "-P", "{password}", "-i", "{file}"],
        "dropTemplate": "DROP TABLE IF EXISTS {tables};",
    },
    "oracle": {
        "image": "gvenzl/oracle-xe:21-slim",
        "internalPort": 1521,
        "dataDir": "/opt/oracle/oradata",
        "healthcheck": "healthcheck.sh",
        "client": ["sh", "-c", "sqlplus -S {user}/{password}@//localhost:1521/XEPDB1 @{file}"],
        "dropTemplate": "DROP TABLE {tables} CASCADE CONSTRAINTS;",
    },
    "kingbase": {
        "image": "kingbase/kingbase:v8r6",
        "internalPort": 54321,
        "dataDir": "/home/kingbase/kbdata",
        "healthcheck": "ksql -U system -d test -c 'select 1'",
        "client": ["ksql", "-U", "{user}", "-d", "{name}", "-f", "{file}"],
        "dropTemplate": "DROP TABLE IF EXISTS {tables} CASCADE;",
    },
    "dm": {
        "image": "dm8_single:dm8_20240123",
        "internalPort": 5236,
        "dataDir": "/opt/dmdbms/data",
        "healthcheck": "disql -S SYSDBA/SYSDBA -e 'select 1 from dual'",
        "client": ["sh", "-c", "disql -S {user}/{password}@localhost:{port} `{file}"],
        "dropTemplate": "DROP TABLE IF EXISTS {tables} CASCADE;",
    },
}

ENGINE_ALIASES = {
    "pg": "postgres",
    "postgresql": "postgres",
    "gaussdb": "opengauss",
    "sqlserver": "mssql",
    "kingbase8": "kingbase",
    "kingbasees": "kingbase",
    "dm8": "dm",
    "dameng": "dm",
}


def engine_name(cfg: dict) -> str:
    raw = str(get(cfg.get("Database") or {}, "Engine", "postgres")).strip().lower()
    return ENGINE_ALIASES.get(raw, raw)


def engine_spec(cfg: dict) -> dict:
    return ENGINES.get(engine_name(cfg), ENGINES["postgres"])


def fmt(template, mapping: dict) -> str:
    out = str(template)
    for key, value in mapping.items():
        out = out.replace("{" + key + "}", str(value))
    return out


def compose_file(cfg: dict) -> pathlib.Path:
    rel = get(cfg.get("Database") or {}, "ComposeFile", "assets/docker-compose.test-deps.yml")
    p = pathlib.Path(rel)
    return p if p.is_absolute() else pathlib.Path(cfg["SkillDir"]) / rel


def compose_project_name(cfg: dict) -> str:
    # Isolate each profile into its own compose project, otherwise profiles sharing the
    # single compose file (same dir-derived project + service "db") would recreate each
    # other's DB container when switched.
    name = str(cfg.get("Name") or pathlib.Path(cfg.get("ProfilePath", "realtest")).stem)
    name = re.sub(r"[^A-Za-z0-9_-]", "-", name).lower()
    return name or "realtest"


def db_container(cfg: dict) -> str:
    # Docker container_name is globally unique, so it must not be shared across profiles
    # (otherwise two profiles with the same engine collide even in separate projects).
    # Default it from the per-profile compose project name.
    return str(get(cfg.get("Database") or {}, "Container", f"{compose_project_name(cfg)}-db"))


def to_posix(p) -> str:
    return str(p).replace(os.sep, "/")


def set_compose_environment(cfg: dict) -> None:
    db = cfg.get("Database") or {}
    spec = engine_spec(cfg)
    container = db_container(cfg)
    user = str(get(db, "User", "test"))
    password = str(get(db, "Password", "test123"))
    name = str(get(db, "Name", "app_test"))

    # Engine-generic values consumed by assets/docker-compose.test-deps.yml.
    os.environ["COMPOSE_PROJECT_NAME"] = compose_project_name(cfg)
    os.environ["RT_DB_IMAGE"] = str(get(db, "Image", spec["image"]))
    os.environ["RT_DB_CONTAINER"] = container
    # Per-profile data volume: DB init env only applies on first init, so sharing a
    # volume across profiles with different settings causes auth/state failures.
    os.environ["RT_DB_VOLUME"] = str(get(db, "Volume", f"{container}-data"))
    os.environ["RT_DB_USER"] = user
    os.environ["RT_DB_PASSWORD"] = password
    os.environ["RT_DB_ROOT_PASSWORD"] = str(get(db, "RootPassword", password))
    os.environ["RT_DB_NAME"] = name
    os.environ["RT_DB_PORT"] = str(get(db, "HostPort", 15432))
    os.environ["RT_DB_INTERNAL_PORT"] = str(get(db, "InternalPort", spec["internalPort"]))
    os.environ["RT_DB_DATA_DIR"] = str(get(db, "DataDir", spec["dataDir"]))
    # Healthcheck runs INSIDE the container: inject literal values (no shell vars).
    healthcheck = get(db, "Healthcheck", spec.get("healthcheck", "exit 0"))
    os.environ["RT_DB_HEALTHCHECK"] = fmt(healthcheck, {"user": user, "password": password, "name": name})

    es = cfg.get("Elasticsearch")
    if es:
        os.environ["RT_ES_IMAGE"] = str(get(es, "Image", "docker.elastic.co/elasticsearch/elasticsearch:8.15.3"))
        os.environ["RT_ES_CONTAINER"] = str(get(es, "Container", "realtest-es"))
        os.environ["RT_ES_PORT"] = str(get(es, "HostPort", 19200))


def db_env(cfg: dict) -> dict:
    out = {}
    db = cfg.get("Database") or {}
    env = db.get("Env")
    if env:
        # Values may embed ${ENV_VAR} so a shared profile stays secret-free.
        if get(env, "Url"):
            out[env["Url"]] = resolve_indirection(get(env, "UrlValue"))
        if get(env, "Username"):
            out[env["Username"]] = resolve_indirection(get(env, "UsernameValue", get(db, "User")))
        if get(env, "Password"):
            out[env["Password"]] = resolve_indirection(get(env, "PasswordValue", get(db, "Password")))
    return out


def write_liquibase_master(source_dir, out_file, changelog_prefix="classpath:db/changelog/all-logs/"):
    """Write a numeric-order Liquibase master. Returns (ordered_names, alphabetical_names).

    Liquibase includeAll sorts alphabetically, so v1.2.0-10 is applied before v1.2.0-2 and
    fresh-schema creation fails when a later changeset references an earlier table.
    """
    src = pathlib.Path(source_dir)
    if not src.exists():
        raise SystemExit(f"SourceDir not found: {src}")
    rx = re.compile(r"^v(\d+)\.(\d+)\.(\d+)-(\d+)\.yaml$")
    files = [f.name for f in src.iterdir() if f.is_file() and rx.match(f.name)]

    def order_key(name):
        m = rx.match(name)
        return tuple(int(m.group(i)) for i in range(1, 5))

    ordered = sorted(files, key=order_key)
    lines = [
        "# Generated by realtest regenerate_liquibase_master (numeric order).",
        "# DO NOT EDIT; regenerate it. Liquibase includeAll sorts alphabetically (v1.2.0-10 before v1.2.0-2).",
        "databaseChangeLog:",
    ]
    for name in ordered:
        lines.append("  - include:")
        lines.append(f"      file: {changelog_prefix}{name}")
    out = pathlib.Path(out_file)
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text("\n".join(lines) + "\n", encoding="utf-8")
    return ordered, sorted(files)


def ensure_override_master(cfg: dict):
    """Resolve Migration.OverrideFile (relative to the skill dir); generate it from
    Migration.SourceDir when missing, so no project-specific master is shipped as an asset."""
    mig = cfg.get("Migration") or {}
    override = get(mig, "OverrideFile")
    if not override:
        return None
    op = pathlib.Path(override)
    if not op.is_absolute():
        op = pathlib.Path(cfg["SkillDir"]) / override
    source = get(mig, "SourceDir")
    if not op.exists() and source:
        sp = pathlib.Path(source)
        if not sp.is_absolute():
            sp = pathlib.Path(cfg["RepoRoot"]) / source
        prefix = get(mig, "ChangelogPrefix", "classpath:db/changelog/all-logs/")
        write_liquibase_master(sp, op, prefix)
    return op


def migration_env(cfg: dict) -> dict:
    out = {}
    mig = cfg.get("Migration")
    if not mig:
        return out
    if get(mig, "Tool", "none") == "none":
        return out

    if get(mig, "EnableEnv"):
        out[mig["EnableEnv"]] = str(get(mig, "EnableValue", "true"))
    if get(mig, "ChangelogEnv"):
        value = get(mig, "ChangelogValue")
        if get(mig, "OverrideFile"):
            value = "file:" + to_posix(ensure_override_master(cfg))
        if value:
            out[mig["ChangelogEnv"]] = value
    return out


def es_env(cfg: dict) -> dict:
    out = {}
    es = cfg.get("Elasticsearch")
    if es and get(es, "EnvUris"):
        out[es["EnvUris"]] = get(es, "UrisValue")
    return out


def set_env_map(mapping: dict) -> None:
    for key, value in mapping.items():
        os.environ[key] = str(value)


# ---------------------------------------------------------------------------
# process helpers
# ---------------------------------------------------------------------------

def run(args, cwd=None, capture=False, check=False):
    """Run a command. On Windows, go through cmd.exe so mvn.cmd/gradle.bat resolve."""
    kwargs = {}
    if cwd:
        kwargs["cwd"] = str(cwd)
    if capture:
        kwargs["stdout"] = subprocess.PIPE
        kwargs["stderr"] = subprocess.PIPE
        kwargs["text"] = True
    else:
        # Merge child stderr into stdout. docker compose / maven write progress and
        # diagnostics to stderr; Windows PowerShell then surfaces them as noisy
        # NativeCommandError records even on success. A single stream avoids that.
        kwargs["stderr"] = subprocess.STDOUT
    if os.name == "nt":
        # Windows: mvn/gradle are .cmd/.bat wrappers; cmd.exe is needed.
        # subprocess converts the list with list2cmdline, which quotes spaced args.
        kwargs["shell"] = True
    res = subprocess.run([str(a) for a in args], **kwargs)
    if check and res.returncode != 0:
        raise SystemExit("command failed (%d): %s" % (res.returncode, " ".join(str(a) for a in args)))
    return res


def wait_container_healthy(name: str, seconds: int = 90) -> str:
    deadline = time.time() + seconds
    while time.time() < deadline:
        res = run(
            ["docker", "inspect", "--format",
             "{{if .State.Health}}{{.State.Health.Status}}{{else}}{{.State.Status}}{{end}}", name],
            capture=True,
        )
        status = (res.stdout or "").strip()
        if status in ("healthy", "running"):
            return status
        time.sleep(2)
    raise SystemExit(f"Container {name} was not ready within {seconds} seconds")


# ---------------------------------------------------------------------------
# build helpers
# ---------------------------------------------------------------------------

def build_args_for_mode(build: dict, mode: str):
    if mode == "unit" and get(build, "UnitArgs"):
        return build["UnitArgs"]
    if mode == "integration" and get(build, "IntegrationArgs"):
        return build["IntegrationArgs"]
    return build["Args"]


def default_module_for_mode(build: dict, mode: str) -> str:
    if mode == "unit":
        return get(build, "UnitDefaultModule", get(build, "DefaultModule", "."))
    return get(build, "DefaultModule", ".")


def expand_build_args(template, module: str, test_class: str):
    return [
        str(a).replace("{module}", module).replace("{test}", test_class or "")
        for a in (template or [])
    ]


def resolve_build_executable(build: dict, work_dir) -> str:
    tool = build.get("Tool")
    if tool == "maven":
        return "mvn"
    if tool == "gradle":
        # gradlew.bat on Windows, gradlew (shell) on Unix; pick whichever exists.
        for name in ("gradlew.bat", "gradlew"):
            wrapper = pathlib.Path(work_dir) / name
            if wrapper.exists():
                return str(wrapper)
        return "gradle"
    raise SystemExit(f"Unsupported build tool: {tool} (add support in scripts/lib/profile.py)")


def log(message: str) -> None:
    print(message, flush=True)
