#!/usr/bin/env python3
"""Checks a repo's GitHub workflows against the Actions-minutes rules. Exit 1 lists each problem.

    check-workflows.py [repo dir, default .]

GitHub Free includes 2,000 hosted minutes a month, and agent PRs used to spend them on every
review-round push. The rules:
- A pull_request workflow fires on ready_for_review (with opened, synchronize, reopened), and
  each of its jobs skips drafts with `if: ... !github.event.pull_request.draft ...`. work-issue
  opens drafts and marks them ready once review approves, so CI runs once per PR.
- A pull_request workflow sets `concurrency` with cancel-in-progress, so a new push cancels the
  run it supersedes.
- Every job sets timeout-minutes, so a hung job can't burn an hour. A job that calls a reusable
  workflow (`uses:`) can't set one and is skipped.
- No job runs on a self-hosted runner: CI runs on GitHub's runners. A job that truly needs one,
  such as an Xcode build that needs macOS, says why in a comment inside the job:
  `# self-hosted-ok: <reason>`. A marker with no reason doesn't count.
"""
import pathlib
import re
import sys

import yaml

PR_TYPES = {"opened", "synchronize", "reopened", "ready_for_review"}
MARKER = re.compile(r"#\s*self-hosted-ok:\s*\S")


def marked_jobs(text):
    """Names of the jobs whose block holds a self-hosted-ok marker with a reason."""
    marked, job, in_jobs = set(), None, False
    for line in text.splitlines():
        if re.match(r"^jobs:\s*$", line):
            in_jobs = True
        elif re.match(r"^\S", line):
            in_jobs, job = False, None
        elif in_jobs and (m := re.match(r"^  ([A-Za-z0-9_-]+):\s*$", line)):
            job = m.group(1)
        elif job and MARKER.search(line):
            marked.add(job)
    return marked


def check(path):
    text = path.read_text()
    wf = yaml.safe_load(text) or {}
    marked = marked_jobs(text)
    # YAML 1.1 reads the key `on` as the boolean True.
    on = wf.get("on", wf.get(True)) or {}
    if isinstance(on, str):
        on = {on: None}
    elif isinstance(on, list):
        on = {event: None for event in on}
    problems = []
    is_pr = "pull_request" in on
    if is_pr:
        types = set((on["pull_request"] or {}).get("types") or ["opened", "synchronize", "reopened"])
        if not PR_TYPES <= types:
            problems.append(f"pull_request types need {', '.join(sorted(PR_TYPES - types))}")
        concurrency = wf.get("concurrency")
        if not (isinstance(concurrency, dict) and concurrency.get("cancel-in-progress")):
            problems.append("needs concurrency with cancel-in-progress")
    for name, job in (wf.get("jobs") or {}).items():
        if "uses" in job:
            continue
        if "timeout-minutes" not in job:
            problems.append(f"job {name}: needs timeout-minutes")
        runs_on = job.get("runs-on")
        labels = runs_on if isinstance(runs_on, list) else [runs_on]
        if "self-hosted" in labels and name not in marked:
            problems.append(f"job {name}: runs on self-hosted; use a GitHub runner, or say why with `# self-hosted-ok: <reason>`")
        # A job that needs a skipped job is skipped too, so only root jobs carry the draft check.
        if is_pr and not job.get("needs") and "pull_request.draft" not in str(job.get("if", "")):
            problems.append(f"job {name}: needs `if: ${{{{ !github.event.pull_request.draft }}}}`")
    return [f"{path.name}: {p}" for p in problems]


def main():
    root = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else ".")
    files = sorted((root / ".github/workflows").glob("*.y*ml"))
    problems = [p for f in files for p in check(f)]
    for p in problems:
        print(p)
    if problems:
        sys.exit(1)
    print(f"workflows ok ({len(files)} files)")


if __name__ == "__main__":
    main()
