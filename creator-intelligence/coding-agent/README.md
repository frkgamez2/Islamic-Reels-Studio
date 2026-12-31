# Free coding agent: Aider + the creator AI router

**Chosen: Aider** (Apache-2.0). It reads the repository (repo map), edits files, runs the tests after each edit and
fixes failures, and makes a git commit per change. It works with any OpenAI-compatible endpoint, so it uses our free
router with automatic fallback. Why not the others: OpenHands needs Docker and several GB of RAM. OpenCode relies on
tool calling, which only some of our free models support reliably. Aider's text edit formats work with all of them.

**Verified 18 Dec 2026** (Aider 0.86.2, model `openai/coding` through the router): given a repo with a failing test,
it found the bug, rewrote `slugify`, ran pytest itself (1 passed) and committed the fix. 896 tokens sent, 479 received,
cost $0.

Use: `./install.sh` once, then in any of the four repos on a working branch:
`OMNIROUTE_BASE_URL=https://creator-ai-router.creator-ai-router-a7ac05.workers.dev/v1 OMNIROUTE_API_KEY=<router key> creator-intelligence/coding-agent/ai-code coding "task" files...`
Tiers: `fast` for small edits, `coding` (default) for features and bugs, `strong` for multi-file or tricky work.
It refuses to run on main/master, reads CLAUDE.md, AGENTS.md and the playbooks as context, and never pushes.
Limits: free models are weaker than Claude on large refactors; give focused tasks and name the files.

## Phone-triggered runs (GitHub Actions) — no secret required
Edit `.agent/task.md` on a `claude/**` or `agent/**` branch in the GitHub app and commit. The `ai-agent` workflow signs in to
the router with GitHub's OIDC identity token (or repo secret `OMNIROUTE_API_KEY` if you ever add one), runs `ai-code`
(tier `auto` unless the file says `tier:`), runs tests, commits to the same branch and appends `.agent/history.md`.
Model limits: `aider-models.yml` / `aider-metadata.json` (output up to 12K tokens; all $0).

### Queue and safety (20 Dec 2026)
- Put several tasks in `.agent/queue.md` as `- [ ] task` lines: one trigger (editing task.md or queue.md) runs task.md, then up to
  5 queued tasks in order, ticking each `- [x]`. `.agent/backlog.md` holds ready-to-queue tasks (it does not trigger runs).
- After every task the workflow re-runs the `test:` command. If the tests fail, that task's commits are dropped (the branch stays
  green), the failure is logged in `.agent/history.md`, and the run is marked failed. Verified locally with a stub agent.
