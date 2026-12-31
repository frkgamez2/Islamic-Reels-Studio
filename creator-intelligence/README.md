# Creator Intelligence: shared knowledge base

One knowledge base for four independent projects. It holds research, techniques and decisions,
and no project code. Each project applies what fits it in its own repository.

| Project | Repository | Uses most |
|---|---|---|
| YouTube-Production | `frkgamez2/YouTube-Production` | storytelling, retention, cinematography, narration, thumbnails, analytics |
| Shorts-Studio | `frkgamez2/Shorts-Studio` | hooks, captions, pacing, clipping, 3D story films, publishing |
| Islamic-Reels-Studio | `frkgamez2/Islamic-Reels-Studio` | respectful hooks, typography, sound, accuracy QC, publishing |
| 3D-Websites | `frkgamez2/3D-Websites` | 3D realism, motion, layout, conversion, performance |

## Files

| File | What it holds |
|---|---|
| [MASTER.md](MASTER.md) | **Start here.** Central record: rules, per-project done/blocked with commits, branches, outstanding work |
| [REFERENCES.md](REFERENCES.md) | Every reference studied: what it is, how it was checked, what to take from it |
| [TECHNIQUES.md](TECHNIQUES.md) | The 19 technique areas. Each technique gives what it is, why it works, where it fits, how to build it, which projects benefit and how to test it |
| [TOOLS.md](TOOLS.md) | Tools and repositories evaluated, with licence, cost, fit and a decision |
| [TOOL-SELECTION.md](TOOL-SELECTION.md) | Which engine for which task: free defaults, Higgsfield as an approval-only premium option, coding tiers |
| [OMNIROUTE.md](OMNIROUTE.md) | Multi-model fallback research and setup plan |
| [INTEGRATIONS.md](INTEGRATIONS.md) | vidIQ, YouTube, TikTok, Instagram: what is connected, and what is not |
| [QUALITY.md](QUALITY.md) | Cross-project quality-control checklist (videos and websites) |
| [PROJECTS.md](PROJECTS.md) | Audit of the four projects, ranked improvement plans, change log |

## Rules this knowledge base follows

1. **Evidence labels.** Every claim is marked by where it came from:
   - **[observed]**: seen in a reference I actually downloaded and inspected.
   - **[measured]**: a number I computed, such as cut count, loudness or duration.
   - **[practice]**: established craft knowledge, not tested on your channel yet.
   - **[unverified]**: a claim a reference made that I could not check.
2. **No invented analytics.** Performance numbers come only from a platform API or a connected tool.
3. **A technique is "proven for us" only after an A/B or before/after test on your own content.** Until then it is a hypothesis.
4. **Adding a reference.** Send the link. It is studied the same way: download it if possible, sample frames, measure cuts and loudness, OCR the burned-in captions. Then it is logged in REFERENCES.md, and any new technique is added to TECHNIQUES.md with its test.

## Sync

The same folder is committed to `creator-intelligence/` on each project's development branch, so every project can
read it without depending on the others. Edit it in one place and copy it to the other three. Alternatively, keep it
in a dedicated private repository: see PROJECTS.md, "Open decisions".
