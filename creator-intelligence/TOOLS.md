# Tools and repositories: evaluated, with decisions

Decision key:
- **ADOPTED**: in use now.
- **TRIAL**: worth a measured test.
- **WATCH**: interesting, but not needed yet.
- **NO**: rejected, with the reason.

"Seen in REF n" means the tool appeared in a reference. Star counts come from the screenshots and were not
re-checked.

## Rendering, 3D and motion
| Tool | Licence / cost | Fit | Decision |
|---|---|---|---|
| **three.js** (r181) | MIT, free | Deterministic per-frame rendering in headless Chromium; already in YT (Remotion) and 3D (R3F) | **ADOPTED**: also now Shorts-Studio World3D |
| React Three Fiber + Drei | MIT | The right layer for interactive websites (3D-Websites uses both); overkill for offline video frames | ADOPTED in 3D only |
| GSAP (+ ScrollTrigger, SplitText) | Free licence since 2025 | Websites: yes (in 3D). Frame-pure video: no; Remotion springs are simpler there | ADOPTED in 3D only |
| Remotion | Free for individuals and small companies, company licence above that threshold | YT's video compositor | ADOPTED (YT). Check its licence if the business grows |
| **Blender 4.x** (Cycles/EEVEE) | GPL, free | True global illumination and skinned characters. CPU-only here, so minutes per frame | **TRIAL** for hero shots: YT reconstructions, World3D hero inserts |
| HyperFrames (heygen-com, seen in REF 1) | Open source | Edit footage or build videos in HTML and render to MP4: the same idea as our Remotion and World3D pipelines | WATCH. No gap in the render engine; its chart and map catalog is a reference for YT graphics (IG-RESEARCH.md) |
| **gsap-skills (greensock) + threejs-skills (CloudAI-X)** (REF 1, IG #36) | MIT | Official GSAP skills + three.js asset pipeline/materials/lighting/performance skills | **ADOPTED** in 3D-Websites and premium `.claude/skills/` (Dec 21). Was WATCH: possible reference material for prompts. Nothing to install in the pipelines |
| MotionClone (REF 1, ICLR 2025) | Research code; check its licence | Copies motion from a reference video onto generated clips: AI video generation | NO for documentary (it invents detail); WATCH for fiction |
| Freefield (REF 3) | Open source; some models non-commercial | ComfyUI app suite; needs a 24 GB GPU or paid cloud GPU | NO for now: no GPU, licences vary per model |

## Speech, audio, transcription
| Tool | Licence / cost | Fit | Decision |
|---|---|---|---|
| Kokoro-82M (kokoro-onnx) | Apache-2.0, free, CPU | Natural TTS for narration (SS, YT) | ADOPTED |
| faster-whisper / Whisper | MIT | Transcription and word alignment (SS, YT) | ADOPTED. Note: models download from Hugging Face, which this cloud session can't reach; your server can |
| YAMNet, GoEmotions, MiniLM (ONNX) | Apache-2.0 / MIT | Sound events, emotion, embeddings for clip selection (SS) | ADOPTED |
| ElevenLabs / OpenAI TTS | Paid | Wired in SS, OFF by default | Only with your approval. Never clone real voices |
| Epidemic Sound MCP (REF 8) | Paid subscription | A licensed SFX and music library an agent can search | TRIAL if you approve the subscription; otherwise synthesised SFX plus Freesound CC0 |
| pyannote (diarization) | MIT code, gated models | Speaker identification for creator clips | TRIAL (needs a Hugging Face token) |

## Editing, clipping, capture
| Tool | Licence / cost | Fit | Decision |
|---|---|---|---|
| FFmpeg | LGPL/GPL | Everything video | ADOPTED everywhere |
| ffmpeg-skill (REF 1) | Open source | Agent wrapper around FFmpeg | NO: the projects call FFmpeg directly, with tested filters |
| claude-shorts, ghost-editor (REF 1) | Open source, small | Long-to-short and talking-head polish | WATCH: SS already does more (QC, rights, scoring) |
| **yt-dlp** (REF 1) | Unlicense | Downloads from YouTube and others | **NO for creator footage**: downloading other creators' videos without permission breaks YouTube's terms and copyright. SS deliberately has no download path; footage comes only by upload, partner inbox or licensed campaign |
| OBS + obs-mcp (REF 8) | GPL / open source | Records real screen UI for tutorials | TRIAL for YT tutorials, on your own computer |

## AI routing, analytics, social
| Tool | Licence / cost | Fit | Decision |
|---|---|---|---|
| OmniRoute | MIT; free software, providers vary | Fallback when Claude quota runs out | See OMNIROUTE.md: needs a computer you own. Not installed |
| claude-mem, Headroom, Task Observer (REF 7) | Third-party plugins | Memory, token compression, skill building | WATCH. Each one reads your code and prompts, so review its source before installing |
| vidIQ connector | Free tier plus paid credits | YouTube research and analytics | **Connect it** (INTEGRATIONS.md). Paid credits only with your OK |
| Windsor.ai / Supermetrics connectors | Paid | Cross-platform social analytics and posting | WATCH: only if the native APIs are too much work |
| Instagram trial reels (REF 9) | Native feature | Test reels on non-followers | ADOPT as a manual workflow now; automation only through the official API |

| smooothy (vallafederico, IG #36) | MIT, npm | Smooth draggable sliders with parallax for websites | READY: use when a design needs a slider |
| details.so, osmo.supply (IG #36) | Paid memberships | Website section references and GSAP component vault | NO ($0 rule) |
| Wan 2.2 (REF #37, Wan-Video/Wan2.2) | Apache 2.0 (verified) | Open text/image-to-video, 720p 24 fps, ~5 s clips; ComfyUI can be driven by Claude | NO for now: needs a ≥24 GB NVIDIA GPU (official README); none available at $0 |
| video-use (browser-use, IG #31) | MIT (verified) | Claude edits raw footage, then checks each cut (filmstrip + waveform) | NO install (needs a paid ElevenLabs key; SS already cuts fillers). PORT its post-render cut check to Shorts |
| OpenMontage (IG #31) | AGPL-3.0 (verified) | Agent video pipelines, Backlot status board, Pexels/Pixabay stock | Ideas only (AGPL). Led to the Pexels/Pixabay finding |
| Pexels / Pixabay APIs (via OpenMontage) | Free keys; free-to-use licences | Professional stock photos and video by search | WANTED: needs owner action A in IG-RESEARCH.md |
