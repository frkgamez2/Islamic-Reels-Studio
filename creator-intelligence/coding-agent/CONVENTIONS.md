# Agent conventions (read by ai-code on every run; keeps free-model usage low)
- Reply tersely: no greetings, no restating the task, no summaries of what you changed. Code and commit message only.
- Make the smallest change that satisfies the task; do not reformat or touch unrelated code or files.
- Never edit shared test setup, CI config, lockfiles or secrets unless the task names them.
- Keep existing style, names and public APIs. Add or update a focused test for new behaviour.
- Never commit to main/master. Never invent facts, quotes, analytics or religious text.
