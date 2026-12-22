#!/usr/bin/env python3
"""Write .agent/PROGRESS.md: the free coding agent's status on one page, readable in the GitHub iPhone app.

Built only from .agent/queue.md and .agent/history.md (nothing is guessed). The workflow runs it after every
agent run; it can also be run by hand: python3 creator-intelligence/coding-agent/progress.py [repo-root]
"""
from __future__ import annotations

import os
import re
import subprocess
import sys
from datetime import datetime, timezone
from pathlib import Path

RUN = re.compile(r"^## (\d{4}-\d\d-\d\dT[\d:]+Z) run (\d+) \(tier (\w+), exit (\d+)(?:, attempts (\d+):([^)]*))?\)")
TAG = re.compile(r"\s*\((?:files|test|tier|closed|retry[^)]*|FAILED in run[^)]*)(?::[^)]*)?\)")


def repo_slug(root: Path) -> str:
    slug = os.environ.get("GITHUB_REPOSITORY", "")
    if slug:
        return slug
    try:
        url = subprocess.run(["git", "-C", str(root), "remote", "get-url", "origin"], capture_output=True,
                             text=True, timeout=10).stdout.strip()
    except (OSError, subprocess.SubprocessError):
        return ""
    m = re.search(r"github\.com[:/]+([^/]+/[^/.]+)", url) or re.search(r"/git/([^/]+/[^/.]+)", url)
    return m.group(1) if m else ""


def short(task: str, n: int = 110) -> str:
    t = TAG.sub("", task).strip().replace("|", "/")
    return t if len(t) <= n else t[: n - 1].rstrip() + "…"


def parse_queue(text: str) -> dict[str, list[str]]:
    out: dict[str, list[str]] = {"open": [], "retry": [], "failed": [], "done": [], "owner": []}
    for line in text.splitlines():
        m = re.match(r"^- \[( |x|X|!)\] (.+)$", line)
        if not m:
            continue
        mark, task = m.groups()
        if mark == "!":
            out["failed"].append(task)
        elif mark in "xX":
            out["done"].append(task)
        elif task.startswith("BLOCKED"):  # waits for the owner; the workflow never runs it
            out["owner"].append(task)
        elif "(retry" in task:
            out["retry"].append(task)
        else:
            out["open"].append(task)
    return out


def parse_history(text: str) -> list[dict]:
    runs: list[dict] = []
    cur: dict | None = None
    in_code = False
    for line in text.splitlines():
        if line.startswith("```"):
            in_code = not in_code
            continue
        if in_code:
            continue
        m = RUN.match(line)
        if m:
            when, rid, tier, code, attempts, tried = m.groups()
            cur = {"when": when, "run": rid, "tier": tier, "ok": code == "0", "attempts": int(attempts or 1),
                   "providers": [p for p in (tried or "").split() if p], "task": "", "tests": "", "commits": 0}
            runs.append(cur)
        elif cur is not None:
            if line.startswith("Task: ") and not cur["task"]:
                cur["task"] = line[6:]
            elif line.startswith("Final tests: "):
                cur["tests"] = line[13:].strip()
            elif re.match(r"^- [0-9a-f]{7,} ", line):
                cur["commits"] += 1
    return runs


def provider_name(p: str) -> str:
    return "router tier" if p.startswith("tier:") else p.split(",")[0].split("/")[0]


def render(root: Path, now: datetime | None = None) -> str:
    agent = root / ".agent"
    q = parse_queue((agent / "queue.md").read_text() if (agent / "queue.md").exists() else "")
    runs = parse_history((agent / "history.md").read_text() if (agent / "history.md").exists() else "")
    slug = repo_slug(root)
    link = (lambda r: f"[{r}](https://github.com/{slug}/actions/runs/{r})") if slug else (lambda r: r)
    now = now or datetime.now(timezone.utc)
    ok = sum(r["ok"] for r in runs)
    retried = sum(r["attempts"] > 1 for r in runs)
    last = runs[-1] if runs else None
    lines = [
        "# Agent progress",
        "",
        f"_Updated {now.strftime('%Y-%m-%d %H:%M')} UTC from `.agent/queue.md` and `.agent/history.md`. "
        "Written by the workflow after every run; do not edit by hand._",
        "",
        "| Waiting | Retrying | Failed (needs a look) | Done | Task attempts passed |",
        "|---|---|---|---|---|",
        f"| {len(q['open'])} | {len(q['retry'])} | {len(q['failed'])} | {len(q['done'])} | {ok} of {len(runs)} |",
        "",
    ]
    if last:
        verdict = "passed" if last["ok"] else "FAILED"
        lines += [f"**Latest task:** run {link(last['run'])} on {last['when'][:16].replace('T', ' ')}: **{verdict}**"
                  f" after {last['attempts']} attempt(s). {short(last['task'], 90)}", ""]
    if q["failed"]:
        lines += ["## Needs attention", "Failed tasks (tests still red after 3 providers) keep their work in `.agent/failed/` "
                  "and are retried once automatically on the next push. Lines marked BLOCKED wait for you.", ""]
        lines += [f"- {short(t)}" for t in q["failed"]] + [""]
    if q["owner"]:
        lines += ["## Waiting for you", "The agent skips these until you act (see creator-intelligence/IG-RESEARCH.md, owner actions).", ""]
        lines += [f"- {short(t)}" for t in q["owner"]] + [""]
    if q["retry"] or q["open"]:
        lines += ["## Still to do", ""]
        lines += [f"- (retry) {short(t)}" for t in q["retry"]] + [f"- {short(t)}" for t in q["open"]] + [""]
    if runs:
        lines += ["## Recent tasks (newest first)", "", "| When (UTC) | Run | Result | Attempts | Providers tried | Task |",
                  "|---|---|---|---|---|---|"]
        for r in reversed(runs[-15:]):
            res = "passed" if r["ok"] else "FAILED"
            prov = ", ".join(dict.fromkeys(provider_name(p) for p in r["providers"])) or "router tier"
            lines.append(f"| {r['when'][5:16].replace('T', ' ')} | {link(r['run'])} | {res} | {r['attempts']} | "
                         f"{prov} | {short(r['task'], 70)} |")
        lines += ["", f"{retried} task(s) needed a retry on another provider."]
    if q["done"]:
        lines += ["", "## Done (latest 10)", ""] + [f"- {short(t)}" for t in q["done"][-10:][::-1]]
    lines += ["", "To add work: edit `.agent/queue.md` in the GitHub app and add a line "
              "`- [ ] task (files: …) (test: …)`. Saving it starts the agent."]
    return "\n".join(lines) + "\n"


def main() -> None:
    root = Path(sys.argv[1] if len(sys.argv) > 1 else ".").resolve()
    (root / ".agent").mkdir(exist_ok=True)
    (root / ".agent" / "PROGRESS.md").write_text(render(root))


if __name__ == "__main__":
    main()
