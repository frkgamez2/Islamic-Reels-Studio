# Tool selection: which engine for which job

Rule: free and local first. Higgsfield is an **opt-in premium option**: it is used only after the owner approves a
written credit estimate. Spending is never automatic, and "unlimited" offers are not assumed to be free.

## Generation
| Task | Default (free) | Premium option (approval + credits) | Never |
|---|---|---|---|
| YT documentary B-roll | Pexels/Pixabay/Wikimedia/NASA via `assets.ts` | Higgsfield illustrative shots via `generated-library.ts`: image ≈0.75 cr, Kling 3 s draft ≈3 cr | AI shots for real events or people (code refuses `realEvent`) |
| YT/Shorts narration | Kokoro-82M (CPU) | Higgsfield `generate_audio` (quote first) | Cloning a real person's voice |
| Shorts clip selection | YAMNet/GoEmotions/MiniLM + editor scoring | Higgsfield `virality_predictor` as a second opinion on a finished clip | Publishing anything automatically |
| Shorts 9:16 reframe | ffmpeg face/motion crop | Higgsfield `reframe` | — |
| SFX | Local SFX library / freesound CC0 | Higgsfield `search_sound_effects`, then `download_sound_effect` | Unlicensed rips |
| 3D-Websites textures, HDRIs, models | Poly Haven CC0 (`assets.manifest.json`) | Higgsfield `generate_image` hero stills, `generate_3d` props | Real brand logos or trade dress in generated art |
| 3D-Websites code | Claude / router tiers | — (Higgsfield `create_website` is not used: our R3F system is better) | Deploying without approval |
| Islamic reels backgrounds | Licensed nature/architecture footage | Higgsfield respectful landscapes only (no people, no text) | Any generated Arabic or Quran text, or depictions of prophets |
| Thumbnails | Remotion/Canvas templates + real frames | Higgsfield image background plate, text added by our renderer | Misleading imagery |

## Coding
| Task | Tool |
|---|---|
| Phone tasks (queue/task.md) | `ai-agent.yml` → Aider → router `fast`/`coding`/`strong` tiers (free providers) |
| Large refactors and design work | Claude Code session |
| Tests | Each repo's own suite (vitest/pytest/node --test); red commits are dropped by the agent |

## How a Higgsfield request is made (working today)
1. The repo produces a request list with a credit total. In YT this is `generationRequests()` in `src/server/render/generated-library.ts`.
2. The owner approves the total in chat.
3. Claude generates through the Higgsfield MCP (the repos hold no API key) and saves the files plus `library.json` entries marked `approved: true`.
4. The pipelines then reuse approved assets offline, at no extra cost.

Free plan at audit (20 Dec 2026): 10 credits. Quotes: image auto 0.75; Kling 4.5 draft 3 s 480p 3; magi_2 4 s 10; Seedance 5 s 35.
Spent so far: **0**.
