# What the projects share (and what stays project-specific)

| Shared piece | Where | Used by |
|---|---|---|
| Free AI router (Groq, Gemini, Workers AI, OpenRouter; fast/coding/strong) | omniroute-worker/ | all four projects' OmniRoute clients |
| Coding agent `ai-code` (Aider on the router) | coding-agent/ | any repo, locally or via the Actions workflow |
| Phone-triggered agent workflow | coding-agent/github-workflow/ai-agent.yml | Shorts-Studio, YouTube-Production, Islamic-Reels-Studio |
| Quality rules and references | QUALITY.md, REFERENCES*.md, CHECKPOINT.md | all |

Project-specific on purpose (different languages and media): Shorts-Studio caption QC and retention analysis (Python);
YouTube-Production script/render QC (TypeScript, Remotion); 3D-Websites delivery gate (Playwright). Port an idea, don't copy code.

## Tool decisions
- **HyperFrames** (heygen-com/hyperframes, Apache-2.0, v0.10.x): HTML→MP4 for agents. **Not integrated**: YouTube-Production already
  renders with Remotion (+@remotion/three), the same headless-browser approach, tested and working. Revisit only if Remotion's
  licence stops fitting (free for individuals and companies of up to 3 people; a company licence beyond that). HyperFrames is Apache-2.0.
- **vidIQ**: an official vidIQ connector exists in Claude's connector directory (keyword research, outliers, channel stats,
  trending, thumbnails). It must be connected by the account owner; nothing is built against it until then.
