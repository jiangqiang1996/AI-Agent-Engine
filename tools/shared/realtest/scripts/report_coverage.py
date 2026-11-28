#!/usr/bin/env python3
"""Summarize JaCoCo coverage for a realtest profile (read-only).

The skill NEVER changes the project build. This script only reads coverage reports the
project already produced (Maven `target/site/jacoco/jacoco.csv|xml` or Gradle
`build/reports/jacoco/test/jacocoTestReport.csv|xml`). If none are found it reports
"not measured" and tells you how to enable JaCoCo (a project build change, out of scope for this skill).

Usage:
  python3 scripts/report_coverage.py --profile <profile>
  python3 scripts/report_coverage.py --profile <profile> --min-line 80 --min-branch 70
  python3 scripts/report_coverage.py --report "**/target/site/jacoco/jacoco.csv"
"""

import argparse
import csv
import glob
import json
import pathlib
import sys
import xml.etree.ElementTree as ET

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from lib import profile as p  # noqa: E402

TYPES = ["INSTRUCTION", "BRANCH", "LINE", "METHOD", "COMPLEXITY"]

DEFAULT_GLOBS = [
    "**/target/site/jacoco/jacoco.csv",
    "**/target/site/jacoco/jacoco.xml",
    "**/build/reports/jacoco/test/jacocoTestReport.csv",
    "**/build/reports/jacoco/test/jacocoTestReport.xml",
]


def _add(store, key, missed, covered):
    cur = store.setdefault(key, [0, 0])
    cur[0] += missed
    cur[1] += covered


def parse_csv(path):
    """Return (totals, packages) from a JaCoCo CSV."""
    totals, packages = {}, {}
    with open(path, newline="", encoding="utf-8") as fh:
        for row in csv.DictReader(fh):
            pkg = row.get("PACKAGE") or "(default)"
            for t in TYPES:
                m = int(row.get(f"{t}_MISSED") or 0)
                c = int(row.get(f"{t}_COVERED") or 0)
                _add(totals, t, m, c)
                _add(packages.setdefault(pkg, {}), t, m, c)
    return totals, packages


def parse_xml(path):
    """Return (totals, packages) from a JaCoCo XML report."""
    totals, packages = {}, {}
    root = ET.parse(str(path)).getroot()
    for counter in root.findall("counter"):  # aggregate counters (direct children)
        t = counter.get("type")
        if t in TYPES:
            _add(totals, t, int(counter.get("missed", 0)), int(counter.get("covered", 0)))
    for pkg_el in root.findall("package"):
        name = pkg_el.get("name") or "(default)"
        for counter in pkg_el.findall("counter"):
            t = counter.get("type")
            if t in TYPES:
                _add(packages.setdefault(name, {}), t,
                     int(counter.get("missed", 0)), int(counter.get("covered", 0)))
    return totals, packages


def merge(into, extra):
    for t, (m, c) in extra.items():
        _add(into, t, m, c)


def locate_reports(repo_root, report_arg):
    patterns = [report_arg] if report_arg else list(DEFAULT_GLOBS)
    found = {}
    for pat in patterns:
        base = pathlib.Path(repo_root)
        matches = [base / m for m in glob.glob(str(base / pat), recursive=True)] \
            if not pathlib.Path(pat).is_absolute() else [pathlib.Path(x) for x in glob.glob(pat, recursive=True)]
        matches = [m for m in matches if m.is_file()]
        # Prefer CSV over XML for the same directory (avoid double counting).
        for m in matches:
            key = (m.parent, m.suffix.lower())
            found[key] = m
    dirs_with_csv = {d for (d, ext) in found if ext == ".csv"}
    picked = {}
    for (d, ext), m in found.items():
        if ext == ".xml" and d in dirs_with_csv:
            continue
        picked[m] = True
    return sorted(picked.keys(), key=lambda x: str(x))


def pct(covered, missed):
    total = covered + missed
    return (100.0 * covered / total) if total else 0.0


def report(cfg, report_arg=None, min_line=None, min_branch=None, top=5, as_json=False):
    cov = cfg.get("Coverage") or {}
    if report_arg is None:
        report_arg = p.get(cov, "Report")
    if min_line is None:
        min_line = p.get(cov, "MinLine")
    if min_branch is None:
        min_branch = p.get(cov, "MinBranch")

    repo_root = cfg["RepoRoot"]
    files = locate_reports(repo_root, report_arg)
    if not files:
        p.log("[coverage] NOT MEASURED: no JaCoCo report found.")
        p.log("[coverage] Enable JaCoCo in the project (a project build change, out of scope for this skill),")
        p.log("[coverage] or point --report at an existing jacoco.csv / jacoco.xml.")
        if min_line is not None or min_branch is not None:
            return 1
        return 0

    totals, packages = {}, {}
    for f in files:
        try:
            t, pkgs = parse_csv(f) if f.suffix.lower() == ".csv" else parse_xml(f)
        except Exception as exc:  # noqa: BLE001
            p.log(f"[coverage] WARN: failed to parse {f}: {exc}")
            continue
        merge(totals, t)
        for name, c in pkgs.items():
            merge(packages.setdefault(name, {}), c)

    def cov_of(store, t):
        m, c = store.get(t, [0, 0])
        return c, m, pct(c, m)

    line_c, line_m, line_pct = cov_of(totals, "LINE")
    branch_c, branch_m, branch_pct = cov_of(totals, "BRANCH")

    weakest = []
    for name, c in packages.items():
        c2, m2, p2 = cov_of(c, "BRANCH")
        if c2 + m2 > 0:
            weakest.append((p2, name, c2, m2))
    weakest.sort()
    weakest = weakest[:top]

    if as_json:
        print(json.dumps({
            "sources": [str(f) for f in files],
            "counters": {
                t: {"covered": totals.get(t, [0, 0])[1], "missed": totals.get(t, [0, 0])[0],
                    "pct": round(pct(totals.get(t, [0, 0])[1], totals.get(t, [0, 0])[0]), 2)}
                for t in TYPES
            },
            "weakest_packages": [
                {"package": n, "branchPct": round(p2, 2), "covered": c2, "missed": m2}
                for p2, n, c2, m2 in weakest
            ],
        }, ensure_ascii=False))
        return 0

    p.log(f"[coverage] sources: {len(files)} report(s)")
    for t in TYPES:
        c, m, pv = cov_of(totals, t)
        if c + m == 0:
            continue
        p.log(f"[coverage] {t.lower():<12} covered={c:>7}/{c + m:<7} = {pv:6.2f}%")
    if weakest:
        p.log("[coverage] weakest packages by branch %:")
        for pv, name, c, m in weakest:
            p.log(f"[coverage]   {name:<40} branch {pv:6.2f}% ({c}/{c + m})")

    gate_failed = False
    if min_line is not None:
        ok = line_pct >= float(min_line)
        gate_failed = gate_failed or not ok
        p.log(f"[coverage] gate: line>={min_line} -> {'PASS' if ok else 'FAIL'} ({line_pct:.2f}%)")
    if min_branch is not None:
        ok = branch_pct >= float(min_branch)
        gate_failed = gate_failed or not ok
        p.log(f"[coverage] gate: branch>={min_branch} -> {'PASS' if ok else 'FAIL'} ({branch_pct:.2f}%)")
    return 1 if gate_failed else 0


def main(argv=None):
    ap = argparse.ArgumentParser(description="Summarize JaCoCo coverage for a profile (read-only).")
    ap.add_argument("--profile", help="profile name or path")
    ap.add_argument("--repo-root", help="repository root (default: nearest .git upward)")
    ap.add_argument("--report", help="jacoco.csv/xml path or glob (default: auto-discover)")
    ap.add_argument("--min-line", type=float, help="fail if line coverage < N%%")
    ap.add_argument("--min-branch", type=float, help="fail if branch coverage < N%%")
    ap.add_argument("--top", type=int, default=5, help="show N weakest packages (default 5)")
    ap.add_argument("--json", action="store_true", help="emit JSON summary")
    args = ap.parse_args(argv)

    script_dir = pathlib.Path(__file__).resolve().parent
    skill_dir = p.get_skill_dir(script_dir)
    repo_root = p.resolve_repo_root(args.repo_root)
    cfg = p.import_profile(args.profile, repo_root, skill_dir)
    sys.exit(report(cfg, report_arg=args.report, min_line=args.min_line,
                    min_branch=args.min_branch, top=args.top, as_json=args.json))


if __name__ == "__main__":
    main()
