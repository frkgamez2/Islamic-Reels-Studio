# References studied

## How each reference was examined (14–15 Dec 2026)

1. **Public embed endpoint.** `instagram.com/p/<id>/embed/captioned/` returned the owner, caption, media type,
   duration, likes and views (when public), plus the direct media URLs.
2. **Downloaded media.** Video and image files were downloaded from Instagram's CDN, after allowing those hosts
   in this environment.
3. **Video inspection.**
   - A contact sheet at 1 frame/s for the whole video, plus 4 frames/s for the first 3 seconds (the hook).
   - Scene-cut detection with ffmpeg (`scene > 0.3`).
   - Loudness (EBU R128) and silence detection.
4. **Carousel inspection.** Every slide was read.

**What I could not do: listen to the audio.** No speech-to-text model was reachable from this environment (model
hosts not allowed). Spoken words below come from the **burned-in captions visible in the frames** and from the
post captions, not from the audio track. Music choice and voice tone are therefore **not assessed**. Loudness
figures are measured from the audio.

Status key:
- **VERIFIED**: the media was inspected frame by frame.
- **PARTIAL**: only part of the post could be inspected.
- **UNVERIFIED**: not inspected.

| # | Link id | Account | Type | Length | Status |
|---|---|---|---|---|---|
| 1 | DgNd6ydkU1I | @razvanpb | carousel, 13 slides | – | VERIFIED |
| 2 | DgqWmB1kxBq | @scottsmithyta | post (embed disabled) | – | **PARTIAL**: caption opening only, slides not seen |
| 3 | DfkSMrXS0l7 | @reelsuniai | reel | 16.3 s | VERIFIED (visual) |
| 4 | DeuHGI5iRW9 | @itstundeanthony | reel | 50.3 s | VERIFIED (visual) |
| 5 | DfsPYGvCQ3N | @cookin.code | reel | 32.7 s | VERIFIED (visual) |
| 6 | Dgxk0t1k1R7 | @innovation | carousel, 9 slides | – | VERIFIED |
| 7 | Dbn6ElTvw_W | @nick_saraev | reel | 57.3 s | VERIFIED (visual; full script in post caption) |
| 8 | DfLyXqDMoDR | @withian.t | reel | 23.8 s | VERIFIED (visual) |
| 9 | DfYTnaJFcMP | @getripping | reel | 42.9 s | VERIFIED (visual) |
| 10 | DgVW9IukYda | @scottsmithai | carousel, 9 slides | – | VERIFIED |

**Needed from you:**
- For **REF 2**: a screen recording of the post, or screenshots of every slide.
- For **audio** on any reel (music, voice tone, SFX): a screen recording with sound, or the same video saved to
  Files. I can then transcribe it once a speech model can be downloaded.

**What the set is about.** Every reference is about **using AI (mostly Claude) to make or grow content**. Seven of
the ten end with a "comment KEYWORD and I'll DM you" lead-magnet call to action. None is a cinematic, Roblox or
Islamic example. So they teach **packaging, hooks, editing and tools**, not the visual style of your three video
projects. For those styles, send references of the look you want.

---

## REF 1: @razvanpb, "10 GitHub repos you need to edit videos with Claude" (carousel)
- **What it communicates:** "AI tools are now capable of editing entire faceless YouTube videos". It gives a per-view
  earnings table ($5 per 1,000 views, **[unverified]**, and varies hugely by niche) and lists 10 repositories with a
  one-line benefit each:
  1. HyperFrames
  2. ffmpeg-skill
  3. Whisper
  4. yt-dlp
  5. claude-shorts
  6. ghost-editor
  7. motion-skills
  8. awesome-claude-video-skills
  9. threejs-skills
  10. MotionClone
- **Hook:** Slide 1 says "Everyone is editing videos using Claude. But no one is telling you how. 10 GitHub repos
  you need to do it", over a Claude Code × GitHub logo card.
- **Format:** Tweet-style slides (avatar, name and verified tick) with a GitHub repo card screenshot. This is the
  lowest-cost format with high save potential.
- **CTA:** Comment "AI" for a free training.
- **Take:** The repository list went into TOOLS.md for evaluation; the stars on the cards are
  [observed in screenshots]. The tweet-card carousel is a cheap companion format for YT and IR.
- **Could improve:** The earnings table is generic and unsourced. Nothing proves any repo works.

## REF 2: @scottsmithyta (PARTIAL)
- **Seen:** One page load returned the caption's opening before Instagram started redirecting to its login page:
  > "One of my faceless YouTube channels has made $452,000. Most of it came from a small group of videos. → To find
  > the old videos worth a new thumbnail: open YouTube Studio, go to Content, and look for videos people watched for a
  > long time but rarely clicked. → Check every new video 2 days after it goes up. If most people leave in the first
  > minute, the title promised something the video didn't show soon enough. → Post a Part 2 while the firs…"
- **Take (already useful):** Three concrete YouTube management rules. They are in TECHNIQUES §12 and §17 and will
  become vidIQ/Analytics checks.
- **Not seen:** The images or video. The revenue figure is **[unverified]**.
- **Retried 15 Dec 2026 (second session):** both embed endpoints returned Instagram's login page, with no caption
  and no media URLs. Still blocked; it needs your screen recording or screenshots.

## REF 3: @reelsuniai, "Someone rebuilt Higgsfield… and made it FREE" (16 s)
- **Hook (0–1 s):** The headline "Someone *rebuilt* Higgsfield," with the accent word in red italic serif, over a
  product screenshot stamped "HIGGSFIELD… REBUILT", then "BUT FREE" with a green stamp.
- **Style:**
  - An illustrated mascot presenter (bearded cartoon man) reacts in the lower third, with surprise gestures and
    particle bursts on key words.
  - UI mockups float above him.
  - Captions are sans serif with italic serif accent words.
  - Rubber-stamp graphics ("NO SUBSCRIPTION", "OPEN WEIGHTS") land on the spoken word.
- **Pacing:** No hard cuts detected **[measured]**. Change comes from continuous element animation every ~1 s.
- **CTA:** It simulates the comment box: "Comment FREEFIELD", then a fake comment thread showing the DM reply.
  This demonstrates the CTA rather than just stating it.
- **Honesty detail:** The caption discloses that the tool needs your own GPU or a paid cloud GPU, and that some
  models are non-commercial. That is good practice and worth copying.
- **Take:**
  - Mascot presenter for faceless formats (SS Original stories, YT Shorts).
  - Word-synced stamps.
  - Demonstrated CTA.
- **Could improve:** 16 s is too short to show the product working, and there is no proof it runs.

## REF 4: @itstundeanthony, "Fact or Hype?" (50 s, 222K views, 12.4K likes [embed counts])
- **Hook (0–3 s):** A split screen. Another creator's clip ("Claude can now clip your videos") sits on the left
  inside a card, and the host sits on the right with arms crossed, under a "Fact or Hype?" label.
- **Structure:**
  1. The claim (borrowed clip).
  2. The host's question "IS IT FACT OR HYPE?" in big yellow outlined type.
  3. A live screen-recorded test: Claude finds podcast moments, then builds clips.
  4. The verdict.
  - A persistent "☐ FACT OR ☐ HYPE" bar stays on screen for the whole test.
- **Editing:**
  - Talking head with the screen recording composited in the lower half (teal frame).
  - 4 cuts in 50 s **[measured]**.
  - The host's facial reactions (hand on chin) carry the pacing.
- **Take:**
  - The verdict format (TECHNIQUES 1.2).
  - The persistent open loop.
  - For SS Creator Clipping: this reel is itself an ad for "AI clipping", which is your product category.
- **Could improve:** The screen recording is small and hard to read on a phone. Zooming into the relevant UI
  region would help.

## REF 5: @cookin.code, "You can find out why your last reel flopped" (33 s, 64K views)
- **Hook:** Two retention graphs side by side, a blue success and a yellow "FLOPPED". The word "flopped" is
  highlighted in the caption.
- **Style:**
  - Dark UI motion design throughout, with no face.
  - Glowing orange Claude-style burst icon.
  - Captions are single centred words with a blue highlight box.
  - Proof section: "I've used this on my last 10 posts", a counter rolling 6,552 → 1.3M views, and a follower count.
- **Content:** A "Content Skills" plugin reads Instagram insights and answers "Why did people bail after the first
  three seconds?", "Why did it fall off in the middle?" and "Is your account held back for unoriginal content?".
  It then proposes fixes and tests them with a trial reel (old version versus new version graph).
- **Take:**
  - This is exactly the analytics loop you want for YouTube (Part 6): retention graph, then diagnosis, then
    hypothesis, then a trial test.
  - The "unoriginal content" check matters for SS Creator Clipping, where reposted clips risk reach limits.
- **Could improve:** The numbers are self-reported **[unverified]**.

## REF 6: @innovation, "Claude can build an entire YouTube channel from scratch" (carousel, 9 slides)
- **Content:** 7 role prompts:
  1. Channel plan.
  2. Niche (100 ranked ideas).
  3. Viral scripts, hooks and thumbnails.
  4. Growth and algorithm.
  5. Production workflow (3× faster).
  6. Monetisation.
  7. Analytics review (CTR, AVD, retention, traffic sources; weekly and monthly reviews).
- **Design:** Dark slides, condensed uppercase cyan headings, a creator holding silver and gold play buttons on the
  cover.
- **Take:**
  - The analytics-review structure (weekly and monthly, why videos underperform) is built into the YouTube manager
    plan.
  - The prompts are generic. Your projects already go further: fact-checking, QC gates and real data.
- **Could improve:** It gives no examples of outputs.

## REF 7: @nick_saraev, "Don't use Claude Code unless you've installed these 5 plugins" (57 s, 905K views, 56K likes)
- **Hook:** "DON'T / USE / CLAUDE / CLAUDE CODE / UNLESS". Each word is a caption beat over an ASCII-art "CLAUDE CODE"
  logo that assembles from noise, then cuts to a plugin-installer progress bar and "THESE 5 PLUGINS".
- **Structure:** A numbered list (THE FIRST … THE FIFTH). Each item has a title card, a 2–3 s explainer graphic and
  one benefit line. The items:
  1. OmniRoute
  2. claude-mem
  3. Headroom
  4. Claude Code Setup (official)
  5. Task Observer
- **Editing:**
  - 31 cuts in 57 s, a mean shot of 1.8 s **[measured]**.
  - The presenter sits in a rounded card in the lower half, with white or dark graphic plates above.
  - Captions: condensed italic serif in caps for keywords, plain sans for running words.
  - The graphics are clean flat UI (a provider grid for OmniRoute, a star-history chart for claude-mem, a
    pipeline diagram for Headroom).
- **Claims to treat carefully:**
  - "almost unlimited usage", "200 free providers", "your session never actually stops".
  - The graphic shows "Free-Tier Budget 1.6B tokens".
  - OmniRoute's own README footnotes that this sums every catalogue row, with ended offers included. Counting each
    shared quota once gives about 111M tokens a month across many accounts. See OMNIROUTE.md.
- **Take:** The best-performing reference by views. Its retention engine is cadence (a new visual every ~1.8 s) plus
  the numbered promise.
- **Could improve:** It overstates the tools, which risks trust.

## REF 8: @withian.t, "Why your Claude edits feel AI" (24 s, 108K views)
- **Hook:** An easing-curve graph being dragged, with the headline "Why your **Claude edits** *feel AI*" (bold sans
  plus italic serif in an accent colour).
- **Content:**
  - "Claude understands motion design, so it can animate… but [it] doesn't know what's natural": the YouTube
    tutorials it learns from ("The 5 Stages of Motion Design").
  - "like this one" versus "like *this* ONE": the same text animated with default versus designed easing.
  - Claude picks sound effects from an Epidemic Sound MCP sound library ("Airy Whoosh", "Glass Pop",
    "Soft Impact", "Mouse Click").
  - It connects to OBS through an MCP to record real UI.
  - Ending: "Don't lose creativity".
- **Style:**
  - Warm, dark, moody room with practical lamps.
  - Small lower-centre single-word captions.
  - Overlays appear in the top third.
  - 1 cut in 24 s **[measured]**: the overlays carry the pacing.
- **Take:**
  - The motion-feel rules in TECHNIQUES 4.3.
  - "Every hit has a sound" (9.1).
  - Real screen capture beats a fake UI.
- **Tools named:** paper.design, Epidemic Sound MCP (paid), github.com/royshil/obs-mcp. See TOOLS.md.

## REF 9: @getripping, "Claude can now post trial reels for you" (43 s, 222K views)
- **Hook:** Bar-chart views per trial reel with phone screenshots, then "Claude can now post **trial reels**".
- **Style:** The most produced reference.
  - Tactile 3D-looking UI on a warm paper background (extruded bars, card stacks, physical buttons, a rolling
    100,000 counter).
  - A persistent "DAY 01–14" timeline scrubber at the bottom.
  - A section label top-left ("VIEWS PER TRIAL REEL", "REELS TESTED: YOU VS. CLAUDE").
  - Kinetic bold captions with a black highlight box.
- **Content:**
  - Trial reels go to non-followers first. An agent can post 10 a day, analyse each reel's retention to see where
    people skipped, and improve the next one.
  - Boost the winner with about $20 a day of ads.
  - "If you want to build an audience around a product or service in 2027".
  - CTA: comment "RIP" for access.
- **Take:**
  - The progress-rail device (TECHNIQUES 2.2).
  - The tactile UI motion language (4.2).
  - The trial-reel testing loop for Part 7 (social).
- **Caution:** Posting 10 reels a day by automation depends on Instagram's API terms and account health
  **[unverified]**. Your rule stands: no publishing without approval.

## REF 10: @scottsmithai, "5 steps to a faceless YouTube channel" (carousel)
- **Content:** Claimed results "$399,638 in the last 365 days" across 3 channels **[unverified; screenshots shown]**.
  The steps:
  1. Find a channel to model: a Claude web-search prompt finds 10 faceless channels started in the last 12 months.
  2. Learn why it works: topics, titles and thumbnails from its top 10 and bottom 5 videos.
  3. Get 20 titles using its templates on new topics. Never copy, and mark anything unverifiable.
  4. Get videos made: script $25, edit $40, thumbnail $10; voice by ElevenLabs.
  5. Upload 3 a week. After 14 days, make more like the winner.
- **Take:**
  - The prompts insist on live data, "never make up a channel or view count" and "mark anything not verified".
    That matches your rules.
  - It is the blueprint for the vidIQ "outliers, then title templates" workflow in INTEGRATIONS.md.
- **Could improve:** "Model a channel" can slide into copying. The project rule is new topics only, and no reused
  titles or thumbnails.
