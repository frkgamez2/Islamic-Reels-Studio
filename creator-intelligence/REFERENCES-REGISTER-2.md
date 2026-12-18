# Instagram reference register (second batch, 18 Dec 2026)

**How examined:** each post's public embed page (`/p/<id>/embed/captioned/`) gave the owner and full caption. A free model on the
creator router (Gemini, with fallback to Groq) extracted the topic, the tools named and one takeaway, using caption facts only.
**Videos were NOT watched in this batch.** Visuals, audio and on-screen demos are unassessed. The first ten references were examined
frame by frame earlier (see REFERENCES.md). DgNd6ydkU1I and Dgxk0t1k1R7 were also covered there.

| ID | Owner | Topic | Tools named | Project | Verdict | Takeaway |
|---|---|---|---|---|---|---|
| DfS0VWCCjNr | @cookin.code | AI hack offer for Instagram reels | - | none | skip | none |
| Dg8FK_hIf0u | @ghostless.ai | Using local Wan 2.2 with Claude for controlled video shots | Claude, Higgsfield, Wan 2.2 | YouTube-Production | evaluate | Plug Wan 2.2 into Claude to prompt camera angles, lighting, and movement specs locally. |
| DgvJia0CJHx | @aiagently | Resource list of 100 tools to install in Claude | Claude | creator-intelligence | skip | none |
| Dfzd8TCsJaV | @skipthesub | Four repositories for automated video creation using Claude | Claude, HyperFrames, GSAP skills, Blender MCP, Video Shotcraft | YouTube-Production | apply | Use HyperFrames, GSAP skills, Blender MCP, and Video Shotcraft with Claude to automate video creation. |
| De5dsuzDx6X | @jesserurka | Making animated explainer videos using Claude skills and Fish Audio | Claude, Fish Audio, Drama 3 | YouTube-Production | evaluate | Pair Claude skills with Fish Audio Drama 3 API to generate voiceovers for animated explainers. |
| DgL4IsIu-YO | @darveloff | Building automated coded reels using a single Claude skill | Claude | Shorts-Studio | evaluate | Use a Claude skill to execute scriptwriting, voice recording, scene animation, and video rendering via code. |
| DgZmaH7iKml | @ux.robin | 100+ premium AI website prompts for web design tools | Claude, Codex, Lovable | 3D-Websites | evaluate | Paste premade AI website prompts into tools like Claude or Lovable instead of starting from scratch. |
| Dgt3Ed8tHuN | @benkimball.ai | Converting YouTube tutorials into reusable skills with Claude Code | Claude Code, GitHub | creator-intelligence | evaluate | Use a free GitHub repository to let Claude Code watch YouTube videos and generate reusable skills. |
| DgkT91bE1ul | @agenticbypunit | 25 free Claude Code plugins to upgrade coding workflows | Claude Code | creator-intelligence | evaluate | Use Claude Code plugins to optimize AI coding workflows. |
| Df6eD4Qo10R | @tiberiu.ai | Using Graphify to map codebases and save Claude Code tokens | Claude Code, Graphify, GitHub, FastAPI | creator-intelligence | apply | Run Graphify to map codebases locally once so Claude Code reads the map instead of raw files. |
| Dgm0Y4iC3OM | @biswash.ai | Finding and installing Claude skills automatically with Vercel find-skills | find-skills, Vercel, Claude | creator-intelligence | apply | Install Vercel's find-skills to search thousands of skills and auto-install the best match for your task. |
| DgKlzubI_6J | @maxjohnscn | Improving Claude workflows using Superpowers, Context7, and Caveman plugins | Claude, Superpowers, Context7, Caveman | creator-intelligence | apply | Add Superpowers for pre-code planning, Context7 for up-to-date documentation, and Caveman for token reduction in Claude. |
| DZfrJJguRhM | @benkimball.ai | Claude Code builds full website instantly | Claude Code | 3D-Websites | apply | Run Claude Code to generate an entire website in seconds. |
| DewmsCTtljp | @textura.us | Refined prompts yield premium 3D website frameworks | Claude Code | 3D-Websites | apply | Use strict filtered prompts to receive ready 3D framework, then fine‑tune. |
| Dg2hLhAmGi2 | @alamin.8020ai | List of 60 Claude tools and resources | - | none | skip | none |
| DhBEbsItoAn | @leadgenman | Top 10 Claude Code video skills, including HyperFrames | HyperFrames | Shorts-Studio | apply | Apply HyperFrames to cut filler words and create short clips automatically. |
| DhCtH-FIiB1 | @vedantrele | caption fetched, model analysis missing | - | - | pending | Caption starts: vedantrele 📌 Is this even real? Get 9B+ free token for Claude! Comment below anything & I will share a detailed guide in |
| Dg5csckvaOk | @masudabidin | Claude generates Islamic reels from plain English | Claude | Shorts-Studio | apply | Prompt Claude with a skill to auto‑write, build 3D reel, and source claims. |
| DgP9J2aE5H6 | @imaanhidayah | Islamic animations with Claude AI | Claude AI | creator-intelligence | apply | DM "START" to receive AI workflow or video creation service. |
| DhCgPjEy7u_ | @reelsuniai | Free open-source Instagram Agent Skill for Claude | Instagram Agent Skill, Claude | creator-intelligence | apply | Use the Instagram Agent Skill to auto-generate reels, captions, and profile scores. |
| DgNd6ydkU1I | @razvanpb | Free AI training offer with disclaimer | - | none | skip | none |
| Dgxk0t1k1R7 | @innovation | Claude prompts for YouTube channel growth | Claude | YouTube-Production | apply | Request the 7 Claude prompts to automate niche research, scripting, and title creation. |

## Decisions on the tools named (applies across projects)
- **Already covered by what we built:** codebase maps for token saving (Graphify idea): Aider's repo map does this in `ai-code`. Token reduction (Caveman idea): router tiers send routine work to small free models.
- **Evaluate next (free, open source, CPU-friendly):** HyperFrames (HTML/GSAP → video, fits YouTube-Production's TypeScript render path); Context7 (current library docs for coding agents); Blender MCP (3D scenes, needs Blender).
- **Skip:** Wan 2.2 local video (needs a large GPU); Fish Audio API (paid beyond a small free quota: check before use); "DM for prompts" posts (no content to apply).
- **Religious content (Dg5csckvaOk, DgP9J2aE5H6):** any Islamic reel automation must keep the existing rule: never invent Quran or Hadith text; verify every source.
