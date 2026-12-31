# Instagram research: inventory audit, new findings, next improvements, owner actions (21 Dec 2026)

Builds on TRACEABILITY.md (per-reel analysis) and TOOLS.md (tool verdicts). Nothing here was rewatched: existing
records were reused, and only the two partial posts and three repos not yet checked were looked at again.

## 1. Inventory audit (verified)
- **Sources searched:** this session's full transcript (all messages and tool output), plus every .md/.json/.txt/.yml
  file in the four repos and creator-intelligence/. Earlier-session transcripts are not on disk (MASTER.md §10).
- **Result:** 37 unique Instagram IDs in all (38 with DeRkTxUh0nM, sent later on 21 Dec: a duplicate topic, recorded in TRACEABILITY.md). All 37 are in TRACEABILITY.md, and no link is missing. The two other
  "IDs" the repo scan found are hashes in package-lock.json files, not links.
- **Count:** TRACEABILITY.md's header still says 32. The true total is 37: rows 1–34, plus sections #35–#37 at the
  end of the file.
- **Duplicates:** #37 DhNVroVTaRE covers the same topic as #15 Dg8FK_hIf0u (Wan 2.2 with Claude through ComfyUI).
  They are different posts, but nothing new needed doing.
- **Partly reviewed:**

| # | ID | Retried 21 Dec | What is now known | Still missing |
|---|---|---|---|---|
| 31 | DhBEbsItoAn | embed page: full caption plus 3 slides | "10 Claude Code skills for video, ~390k stars in total; the biggest is HyperFrames (~107k); others cut filler words or turn long videos into short clips". Repos found on GitHub (section 2) | The exact list of 10, sent by DM only (comment "Skills") |
| 32 | DhDJ3HEDXGz | post page: caption plus cover image | "Eight AI teams to install in Claude: forty open-source tools, sorted by job". The cover is artwork only, with no tool names | The list of 40, sent by DM only (comment "TEAM") |

## 2. Resources investigated now (sources and licences checked on GitHub, 21 Dec)

| Resource | Source / licence | What it can do | Verdict for us |
|---|---|---|---|
| HyperFrames | heygen-com/hyperframes, Apache 2.0, ~111k★ | HTML→MP4 framework; skills: reverse-any-video, style-sampling, media-use, slideshow, remotion-to-hyperframes; a catalog of data-chart and map blocks | Still no gap in the render engine (YT uses Remotion, Shorts uses World3D). **Useful:** its chart and map catalog as a reference for YouTube-Production's Remotion graphics (port the idea, not the code) |
| video-use | browser-use/video-use, MIT, ~33k★ | Claude edits raw footage: cuts fillers, grades, burns captions, overlays, then checks itself at every cut | Shorts-Studio already removes fillers, applies micro-fades, snaps cuts to words and runs faster-whisper locally (video-use needs a paid ElevenLabs key). **One real gap:** its post-render check at each cut (filmstrip plus waveform around each cut, looking for a flash, an audio pop or covered captions). Shorts has no post-render check for audio clicks at cuts |
| OpenMontage | OpenMontageInc/OpenMontage, **AGPL-3.0**, ~90k★ | Agent video pipelines; "Backlot" live production board built from project files; free stock media through Pexels/Pixabay keys | AGPL, so ideas only and no code copied. **Key finding:** Pexels and Pixabay give free API keys for professional stock photos and video (section 4, action A) |
| Small filler-cut and clip skills | AndersonAdelino/skills (MIT, 7★), itsryanlenk/cutlist (MIT), joe-jns/long-video-to-shorts (no licence) | Silence cuts, clip plans | Not adopted: Shorts-Studio already does more (QC, rights, scoring) |

## 3. Highest-value improvements, in priority order

| # | Improvement | Projects | Needs | Why it matters |
|---|---|---|---|---|
| 1 | **Real professional photography and B-roll through free Pixabay / Unsplash API keys (Pexels paused new keys)**: search, download, and record the licence of each image | 3D-Websites (all sites, VISUAL-STANDARD rule 1), YouTube-Production B-roll, Shorts backgrounds | Owner action A | The biggest remaining quality gap. Today's sources are limited: no Unsplash key, Wikimedia rate-limits us, and Poly Haven only has landscapes |
| 2 | **Post-render cut-boundary QC**: detect audio clicks (waveform spike at each join) and visual flashes, from video-use's self-check | Shorts-Studio, then YouTube-Production | Nothing (queue for the free agent) | Catches pops and flashes before a human sees the video. Shorts' join fades are 10–12 ms, against video-use's 30 ms; change them only if the check finds pops |
| 3 | **Agent reliability**: search/replace edits plus a reply limit on retry chains | All 4 repos | Done; verified by run 50894638434 (passed first try, 323 tests pass) | The free agent can now edit large files |
| 4 | **Data-chart and map animation blocks** for documentary reconstructions, ported to Remotion from HyperFrames' catalog idea | YouTube-Production | Nothing | Animated maps and charts are the most common premium element in explainer channels |
| 5 | **Production status page** (like OpenMontage's Backlot): a Markdown status file generated from `.agent/history.md` and render outputs, readable in the GitHub app | Creator Intelligence | Nothing | The owner can see progress on an iPhone without opening logs |
| 6 | Sliders: smooothy (MIT) | 3D-Websites | Nothing | Use only when a design needs a slider |

## 4. Actions only the owner can take

| | Action | Why / benefit | Cost | Exactly how (iPhone) |
|---|---|---|---|---|
| A | **Free stock key: Pixabay first, Unsplash for website photos** (Pexels paused new keys; its code stays dormant and ready) | Unlocks improvement 1. Checked 21 Dec, all hosts now allowed here: **Pixabay** (photos ≤1280 px with a standard key, video up to 4K; Pixabay Content License, free use, no attribution required; files must be downloaded, not hotlinked; ~100 requests/min). The YouTube-Production provider is built and tested (a35b746), b-roll only. **Unsplash** (full-resolution photos; Unsplash License, free use; its API terms require hotlinking images.unsplash.com and crediting the photographer, demo key 50 requests/hour) is the better source for website photography. **Openverse** (CC-licensed, no key) refuses anonymous requests from this shared address, and registration needs an emailed confirmation, so it is not used | Free; no card | Pixabay: Safari → pixabay.com → Join (free) → pixabay.com/api/docs → your key is shown in the "key" parameter → tell Claude "Pixabay key ready"; Claude opens a **secure form** (never paste it in chat). Unsplash (3D-Websites only, built and tested: `npm run unsplash`): unsplash.com/developers → Register as a developer → New Application → accept the guidelines → name it **creator_studio_sites** (or set UNSPLASH_APP_NAME to your app's name) → copy only the **Access Key** (the Secret Key is not needed) → in this session's environment menu → Edit → **Environment variables** add `UNSPLASH_ACCESS_KEY=<key>` → Save → new session. Pexels, if issuance resumes: pexels.com/api, same secure form |
| B | **Instagram DM lists** for #32 (comment "TEAM" on DhDJ3HEDXGz) and optionally #31 (comment "Skills" on DhBEbsItoAn) | Completes the last two partial references: a list of 40 tools that Claude then checks for sources, licences and value | Free (the comment is public) | Instagram app → open the post → comment the word → when the DM arrives, copy its text and paste it into this chat |
| C | RainTech photo permission (already recorded) | Lets us use the client's own photos | Free | Ask RainTech for written OK; tell Claude when you have it |
| D | Islamic reels: reciter permission (already recorded) | Publishing stays blocked until it is recorded | Free | Record the permission per Islamic-Reels-Studio docs |
| E | YouTube analytics: Data API key or Studio CSV (already recorded, row 30) | Real numbers instead of none | Free | YouTube Studio → Analytics → Advanced → Export (CSV) → attach the file in chat |
| F | Router deploy approval (already recorded, row 23) | Applies pending router improvements live | Free (Cloudflare free tier) | Say "approve router deploy" |
| G | 21st.dev Magic key (optional; IG #35, #38) | Generates React UI components from a prompt, through MCP | Free tier per its site (unverified here) | Only if you want it: sign in at 21st.dev with GitHub, then say "21st key ready" |
| — | Paid, so not recommended: Epidemic Sound (subscription), Wan 2.2 or other local AI video (needs a ≥24 GB GPU or paid cloud GPU), details.so and osmo.supply (memberships) | Listed so nothing is skipped silently | Paid | Only if you choose to pay; Claude will never buy anything |
| — | Hugging Face token (pyannote speaker ID): **declined by owner**, not asked again | | | |
