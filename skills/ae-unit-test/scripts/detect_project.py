#!/usr/bin/env python3
"""Best-effort detection of a backend project's test setup and draft a realtest profile.

Scans for build tool, modules, Spring Boot major version, official container test deps,
datasource config and migration tool, then prints a draft .jsonc profile.
Detection is heuristic; review before use.

Usage:
  python3 scripts/detect_project.py
  python3 scripts/detect_project.py --resolve-with-maven
  python3 scripts/detect_project.py --out-file profiles/my.jsonc --profile-name my
"""

import argparse
import os
import pathlib
import re
import sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from lib import profile as p  # noqa: E402


def find_first_file(root, name, max_depth=3):
    stack = [(str(root), 0)]
    while stack:
        current, depth = stack.pop()
        try:
            entries = sorted(os.scandir(current), key=lambda e: e.name)
        except OSError:
            continue
        for entry in entries:
            if entry.is_dir(follow_symlinks=False):
                if depth < max_depth:
                    stack.append((entry.path, depth + 1))
            elif entry.is_file() and entry.name == name:
                return entry.path
    return None


def walk_files(root, predicate, limit=None):
    out = []
    for current, _dirs, files in os.walk(root):
        for name in files:
            if predicate(name):
                out.append(os.path.join(current, name))
                if limit and len(out) >= limit:
                    return out
    return out


def main(argv=None):
    ap = argparse.ArgumentParser(description="Detect a backend project's test setup and draft a profile.")
    ap.add_argument("--repo-root", help="repository root (default: nearest .git upward)")
    ap.add_argument("--profile-name")
    ap.add_argument("--out-file")
    ap.add_argument("--resolve-with-maven", action="store_true", help="resolve the Spring Boot version via Maven")
    args = ap.parse_args(argv)

    repo_root = p.resolve_repo_root(args.repo_root)
    profile_name = args.profile_name or os.path.basename(str(repo_root))

    root_pom = os.path.join(repo_root, "pom.xml")
    root_gradle = os.path.join(repo_root, "build.gradle")
    sub_pom = None if os.path.exists(root_pom) else find_first_file(repo_root, "pom.xml")
    sub_gradle = None if os.path.exists(root_gradle) else find_first_file(repo_root, "build.gradle")

    if os.path.exists(root_pom) or sub_pom:
        tool = "maven"
    elif os.path.exists(root_gradle) or sub_gradle:
        tool = "gradle"
    else:
        tool = "unknown"

    build_file = None
    if tool == "maven":
        build_file = root_pom if os.path.exists(root_pom) else sub_pom
    elif tool == "gradle":
        build_file = root_gradle if os.path.exists(root_gradle) else sub_gradle

    build_root_rel = "."
    if build_file:
        rel = os.path.relpath(os.path.dirname(build_file), repo_root)
        build_root_rel = "." if rel == os.curdir else rel.replace(os.sep, "/")

    # modules (maven <module> tags)
    modules = []
    if tool == "maven" and build_file:
        try:
            text = pathlib.Path(build_file).read_text(encoding="utf-8", errors="replace")
            modules = re.findall(r"<module>\s*([^<]+?)\s*</module>", text)
        except OSError:
            modules = []
    if not modules:
        modules = ["."]

    def pick(pattern):
        for mod in modules:
            if re.search(pattern, mod):
                return mod
        return None

    default_module = pick(r"web") or pick(r"app|server|api|service") or pick(r"boot") or modules[-1]

    # datasource config
    app_ymls = walk_files(
        str(repo_root),
        lambda n: re.match(r"application.*\.(ya?ml|properties)$", n) is not None,
    )
    jdbc_url = None
    url_env = user_env = pass_env = None
    for path in app_ymls:
        text = pathlib.Path(path).read_text(encoding="utf-8", errors="replace")
        if not jdbc_url:
            m = re.search(r"jdbc:(postgresql|mysql|dm|kingbase|opengauss)[^\s'\"]*", text)
            if m:
                jdbc_url = m.group(0)
        m = re.search(r"\$\{(DATASOURCE_URL|DB_URL|SPRING_DATASOURCE_URL)", text)
        if m and not url_env:
            url_env = m.group(1)
        m = re.search(r"\$\{(DATASOURCE_USERNAME|DB_USERNAME|SPRING_DATASOURCE_USERNAME)", text)
        if m and not user_env:
            user_env = m.group(1)
        m = re.search(r"\$\{(DATASOURCE_PASSWORD|DB_PASSWORD|SPRING_DATASOURCE_PASSWORD)", text)
        if m and not pass_env:
            pass_env = m.group(1)

    if jdbc_url and "mysql" in jdbc_url:
        engine, scheme = "mysql", "mysql"
    elif jdbc_url and ("postgresql" in jdbc_url or "opengauss" in jdbc_url):
        engine, scheme = "postgres", "postgresql"
    else:
        engine, scheme = "postgres", "postgresql"
    url_env = url_env or "DATASOURCE_URL"
    user_env = user_env or "DATASOURCE_USERNAME"
    pass_env = pass_env or "DATASOURCE_PASSWORD"

    # migration tool
    migration = "none"
    yml_text_join = "\n".join(
        pathlib.Path(path).read_text(encoding="utf-8", errors="replace") for path in app_ymls
    )
    if "liquibase" in yml_text_join:
        migration = "liquibase"
    if "flyway" in yml_text_join:
        migration = "flyway"
    for current, dirs, _files in os.walk(str(repo_root)):
        if "changelog" in dirs:
            migration = "liquibase"
            break
        if "db" in dirs and os.path.basename(current) == "db":
            migration = "flyway" if "migration" in os.listdir(current) else migration

    # Spring Boot version (dual-version support: Boot 3 vs 4)
    poms = walk_files(str(repo_root), lambda n: n == "pom.xml")
    all_pom_text = "\n".join(pathlib.Path(path).read_text(encoding="utf-8", errors="replace") for path in poms)

    boot_version = None
    m = re.search(r"<spring-boot\.version>\s*([0-9][^<\s]*)", all_pom_text)
    if m:
        boot_version = m.group(1)
    if not boot_version:
        m = re.search(r"<artifactId>spring-boot-dependencies</artifactId>\s*<version>\s*([0-9][^<\s]*)", all_pom_text)
        if m:
            boot_version = m.group(1)
    if not boot_version:
        m = re.search(r"<artifactId>spring-boot-starter-parent</artifactId>\s*<version>\s*([0-9][^<\s]*)", all_pom_text)
        if m:
            boot_version = m.group(1)
    if not boot_version and args.resolve_with_maven and tool == "maven" and build_file:
        # The version is often inherited from a company BOM: read the effective property.
        try:
            res = p.run(["mvn", "-q", "-N", "-f", build_file, "help:evaluate",
                         "-Dexpression=spring-boot.version", "-DforceStdout"], capture=True)
            out = re.sub(r"\x1b\[[0-9;]*m", "", res.stdout or "").strip()
            m = re.match(r"^(\d+[0-9A-Za-z.\-]*)$", out)
            if m:
                boot_version = m.group(1)
        except Exception:
            pass
    if not boot_version and args.resolve_with_maven and tool == "maven" and build_file:
        try:
            res = p.run(["mvn", "-q", "-f", build_file, "dependency:tree",
                         "-Dincludes=org.springframework.boot:spring-boot"], capture=True)
            out = re.sub(r"\x1b\[[0-9;]*m", "", res.stdout or "")
            m = re.search(r"org\.springframework\.boot:spring-boot:jar:([0-9][^:\r\n]*)", out)
            if m:
                boot_version = m.group(1).strip()
        except Exception:
            pass

    boot_major = 0
    if boot_version:
        m = re.match(r"\s*(\d+)", boot_version)
        if m:
            boot_major = int(m.group(1))

    # official container test deps -> provisioning strategy
    has_docker_compose = re.search(r"<artifactId>\s*spring-boot-docker-compose\s*</artifactId>", all_pom_text)
    has_testcontainers = re.search(r"<artifactId>\s*spring-boot-testcontainers\s*</artifactId>", all_pom_text)
    if has_docker_compose:
        strategy = "spring-docker-compose"
    elif has_testcontainers:
        strategy = "testcontainers"
    else:
        strategy = "external-compose"

    pg_user, pg_pass, pg_db, pg_port = "test", "test123", "app_test", 15432
    docker_host = "localhost"
    boot_version_display = boot_version or "UNKNOWN (fill in)"
    engine_image = p.ENGINES.get(engine, p.ENGINES["postgres"])["image"]

    match_path = f"{build_root_rel.rstrip('/')}/{os.path.basename(build_file)}" if build_file else "pom.xml"
    match_path = match_path.lstrip("./")

    draft = f"""// Draft profile generated by detect_project.py. REVIEW before use.
// Spring Boot detected: {boot_version_display} (major={boot_major})
{{
  "Name": "{profile_name}",
  "MatchPaths": ["{match_path}"],
  "WorkDir": "{build_root_rel}",
  "SpringBoot": {{ "Major": {boot_major}, "Version": "{boot_version_display}" }},
  "Build": {{
    "Tool": "{tool}",
    "Args": ["-pl", "{{module}}", "-am", "test", "-Dtest={{test}}", "-Dsurefire.failIfNoSpecifiedTests=false"],
    "DefaultModule": "{default_module}",
    "Modules": [{", ".join('"' + mod + '"' for mod in modules)}],
    "TestPattern": "*Test"
  }},
  "Database": {{
    "Engine": "{engine}",
    "ComposeFile": "assets/docker-compose.test-deps.yml",
    "Image": "{engine_image}",
    "Host": "{docker_host}",
    "HostPort": {pg_port},
    "Name": "{pg_db}",
    "User": "{pg_user}",
    "Password": "{pg_pass}",
    "Env": {{
      "Url": "{url_env}", "UrlValue": "jdbc:{scheme}://{docker_host}:{pg_port}/{pg_db}",
      "Username": "{user_env}", "UsernameValue": "{pg_user}",
      "Password": "{pass_env}", "PasswordValue": "{pg_pass}"
    }}
  }},
  "Migration": {{ "Tool": "{migration}", "EnableEnv": "", "ChangelogEnv": "" }},
  "Increments": {{ "Dir": "sql", "Glob": "*.sql" }},
  "TestBase": "",
  "Isolation": "transactional-rollback",
  "Provisioning": {{ "Strategy": "{strategy}" }}
}}
"""

    p.log(f"[detect-project] repo={repo_root} tool={tool} boot={boot_version_display}(major={boot_major}) "
          f"strategy={strategy} engine={engine} migration={migration} defaultModule={default_module}")

    if args.out_file:
        out_path = pathlib.Path(args.out_file)
        if not out_path.is_absolute():
            out_path = pathlib.Path(repo_root) / args.out_file
        out_path.parent.mkdir(parents=True, exist_ok=True)
        out_path.write_text(draft, encoding="utf-8")
        p.log(f"[detect-project] wrote draft profile: {out_path}")
    else:
        sys.stdout.write(draft)


if __name__ == "__main__":
    main()
