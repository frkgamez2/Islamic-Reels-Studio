# Islamic-Reels-Studio: instructions for any Claude chat or agent

**Read first:** `creator-intelligence/MASTER.md` (central record; this project is section 6), then
`creator-intelligence/TRACEABILITY.md` for what each Instagram technique changed here.

## Branch
All current work is on **`claude/fervent-keller-8nyg4n`**. `main` holds only early commits and is out of date.
If you opened this repo on main you are missing the work: `git fetch origin claude/fervent-keller-8nyg4n && git checkout claude/fervent-keller-8nyg4n`.
Commit and push only to that branch. Never push to, merge into or modify main without the owner's permission. No pull requests unless asked.

## Hard rules (owner's)
- $0 paid usage: no cards, credits, paid APIs or upgrades. Never spend Higgsfield or paid vidIQ credits without approval.
- No deploying, publishing or production changes without approval. The live AI router stays unchanged until deployment is approved.
- Never commit, log or print API keys or the router key. Never ask for passwords or tokens in chat.
- Never invent analytics, facts, Quranic text, Hadith, references or timings. Don't claim tests passed unless they did.
- Owner is iPhone-only: never require a computer they must run.
- Preserve existing work; port ideas from other projects, don't copy code across languages.

## Shared tools
- Free AI router (tiers fast / coding / strong / auto): see `creator-intelligence/omniroute-worker/README.md`. Key comes from the environment, never from files in the repo.
- Phone agent: add `- [ ] task (files: …) (test: …)` to `.agent/queue.md` on the working branch; it runs tests and keeps only green commits (`.agent/history.md`).
- `creator-intelligence/` is identical in all four repos; change it in all four at once.

- **Handoff (Claude usage can run out mid-task):** before each push, write every unfinished step as `- [ ] … (files: …) (test: …)` in `.agent/queue.md`. The push starts the free agent, which continues the work without Claude. See creator-intelligence/OMNIROUTE.md, "When Claude usage runs out".

## Tests
```
npm test
```
