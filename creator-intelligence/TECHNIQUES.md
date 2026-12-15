# Techniques

Format for every entry: **What**, **Why it works**, **Where**, **How to build it**, **Projects**, **How to test**.
Projects: **YT** YouTube-Production, **SS** Shorts-Studio, **IR** Islamic-Reels-Studio, **3D** 3D-Websites.
Evidence labels: see README. "REF n" refers to REFERENCES.md.

---

## 1. Viral hooks

### 1.1 Contrarian warning hook
- **What:** Open with a warning that contradicts what the viewer is doing: "Don't use X unless you've done Y" (REF 7 **[observed]**: "Don't use Claude Code unless…", 905K views **[measured from the embed]**).
- **Why it works:** It triggers loss aversion, and the viewer needs the rest of the sentence to know whether they are doing it wrong.
- **Where:** Tutorials, tool lists, Shorts.
- **How to build it:** In the hook generator, a template `Don't {action} unless {condition}` filled from the script's main claim. The claim must be paid off in the video (honesty gate).
- **Projects:** YT, SS. IR only in a respectful form: "Before you recite Al-Kahf this Friday, know this", never fear-based.
- **How to test:** A/B two hooks on the same body: trial reels (REF 9 workflow), or YouTube "Test & Compare" for long-form titles and thumbnails. Compare 3-second hold and average view percentage.

### 1.2 Verdict-frame hook ("Fact or Hype?")
- **What:** The video is framed as a test with a binary verdict, and the verdict label stays on screen the whole time (REF 4 **[observed]**: a persistent "☐ FACT or ☐ HYPE" bar). 222K views **[measured]**.
- **Why it works:** It opens a question the viewer wants closed, and the visible checkbox is a permanent open loop until the end.
- **Where:** Reviews, myth-busting, documentary Shorts ("Did this really happen?").
- **How to build it:** A persistent top-band label component that is filled in at the payoff, with the payoff timed to the last 15% of the video.
- **Projects:** YT (Shorts), SS (Original Story Factory: "Real or fake?" is allowed only for documentary items, never to present fiction as real).
- **How to test:** Retention-graph shape. The drop between second 3 and second 15 should be smaller than the channel median.

### 1.3 Breaking-news / "someone rebuilt X for free" hook
- **What:** A named, known product plus an unexpected change in price or access (REF 3 **[observed]**: "Someone rebuilt Higgsfield… and made it FREE").
- **Why it works:** Familiarity with the product plus a gain frame, all inside the first 2 seconds.
- **Where:** Tool news, tech Shorts.
- **How to build it:** The headline names a known entity in the first 3 words, and the gain word gets the accent colour.
- **Projects:** SS, YT.
- **How to test:** Click-through on the Shorts feed (viewed versus swiped away) compared with a neutral headline.

### 1.4 Personal-outcome hook
- **What:** "You can find out why your last reel flopped" (REF 5 **[observed]**) or "Why your Claude edits feel AI" (REF 8 **[observed]**). It names a pain the viewer already has.
- **Why it works:** Self-relevance. The viewer recognises their own problem in the first second.
- **Where:** Education, analytics, how-to content.
- **How to build it:** Hook slot `pain_question` in the story and hook engine.
- **Projects:** YT, SS.
- **How to test:** Comments that quote the pain ("this is me") versus control.

### 1.5 First-frame rule
- **What:** The first frame already shows the most unusual visual element, with no logo or intro (REF 7, 8, 9: all start mid-sentence **[observed]**; silencedetect found no silence at the start of 5 of 6 videos **[measured]**).
- **Why it works:** Feed viewers decide in under a second, and a slow first frame is swiped away before any word lands.
- **Where:** Every short-form video.
- **How to build it:** QC rule that speech or a reaction sound starts by 0.3 s. SS already fails clips silent for 2.5 s; tighten it to a warning at 0.5 s for stories. Also make sure the first shot of a story film is the strangest image (World3D hook shot).
- **Projects:** SS, YT Shorts, IR (the recitation hook text appears within 0.15 s, already implemented).
- **How to test:** The 0–3 s drop on the retention graph.

## 2. Storytelling structures

### 2.1 Numbered list with a countdown promise
- **What:** "These 5 plugins…" with a visible 1→5 progression (REF 7 **[observed]**: "THE FIRST", "THE SECOND"… title cards). Also REF 1 and REF 6 carousels.
- **Why it works:** The viewer knows how long it will take and keeps watching to complete the set. Each item resets attention.
- **Where:** Tool lists, tips, "5 verses about patience".
- **How to build it:** Script template with N items. Each item gets a title card, a 1-sentence claim, 1 proof visual and 1 benefit.
- **Projects:** YT, SS, IR ("3 duas for anxiety", each with a verified reference).
- **How to test:** Completion rate against single-topic videos.

### 2.2 Proof timeline ("Day 1 of 14")
- **What:** A persistent progress bar with day markers turns an explanation into a journey (REF 9 **[observed]**: "DAY 01 … DAY 14" scrubber at the bottom of every frame).
- **Why it works:** The visible progress is itself an open loop.
- **Where:** Experiments, case studies, documentary timelines.
- **How to build it:** A Remotion component `ProgressRail(days, current)`. Remotion is already used in YT.
- **Projects:** YT, SS.
- **How to test:** Retention against the same script without the rail.

### 2.3 Eight-beat fiction arc
- **What:** Hook → situation → stakes → reveal → complications → twist → payoff → ending. Already enforced in Shorts-Studio `stories/retention.py`.
- **Why it works:** Every 5–8 s there is a new piece of information or a change in stakes.
- **How to build it:** In place. Also needed: shot plans per beat (World3D) so the visuals change with the beats, not only the words.
- **Projects:** SS, YT (documentary cold opens).
- **How to test:** Retention dips mapped to beat boundaries. A dip at a beat boundary marks a weak beat.

## 3. Audience retention

### 3.1 Cut cadence
- **What:** Shot length matched to the format. **[measured]** on the references:
  - REF 7: 31 cuts in 57 s, a mean shot of 1.8 s.
  - REF 9: 14 detected cuts. It is continuous motion graphics, so motion substitutes for cuts.
  - REF 4: 4 cuts in 50 s. Talking head plus screen recording.
  - REF 8: 1 cut in 24 s. The overlays change instead.
- **Why it works:** Something changes on screen every 1–3 s (a cut, an overlay or motion), whatever the edit style.
- **How to build it:** QC metric "visual change interval". Use frame-difference energy rather than cuts alone, and flag any window of more than 4 s with no cut, overlay or camera move. World3D: cameras always move (dolly, drift or handheld), and a shot holds at most about 6 s.
- **Projects:** SS, YT, IR (slow pacing is correct for recitation; the camera must still drift).
- **How to test:** Correlate the flagged static windows with retention dips.

### 3.2 Pattern interrupts tied to words
- **What:** A graphic, stamp or zoom lands exactly on the key word (REF 3 **[observed]**: "NO SUBSCRIPTION" stamp and "OPEN WEIGHTS" stamp on those words).
- **Why it works:** The ear and the eye agree, which improves comprehension and gives a small "hit".
- **How to build it:** Word-timed events. SS and YT already have word timestamps (Whisper/Kokoro alignment). Add an `emphasis` event type that triggers a stamp, punch-in or SFX.
- **Projects:** SS, YT.
- **How to test:** Rewatch rate on those segments (YouTube "key moments" graph).

### 3.3 Visible open loop
- **What:** A question or element stays on screen until it is answered (REF 4 checkbox, REF 9 day rail).
- **How to build it:** See 1.2 and 2.2.

## 4. Cinematic editing

### 4.1 Talking head on a soft-edged card with B-roll above
- **What:** The presenter sits in the lower half inside a rounded card while the B-roll or graphic sits above (REF 7 **[observed]**: the presenter card with rounded top corners and the motion graphic above).
- **Why it works:** The face keeps the human connection while the proof stays visible, and nothing hides the captions.
- **How to build it:** SS layout `split_card` for creator clips with screen content. YT Shorts presenter layout.
- **Projects:** SS, YT.
- **How to test:** Visual QC: the face is never covered and the captions stay in the safe area.

### 4.2 Physical, tactile UI motion
- **What:** UI cards with depth, shadow and spring motion: 3D-ish skeuomorphic cards, counters rolling, "stamp" hits (REF 9 **[observed]**: extruded bars, flipping counters, a shadowed card stack).
- **Why it works:** It feels premium and "real" rather than flat-template.
- **How to build it:** Remotion springs with `damping 14–18` and drop shadows. For 3D cards use three.js (already in YT).
- **Projects:** YT, SS, 3D (the same motion language works for websites).

### 4.3 Motion that does not "feel AI"
- **What:** REF 8 **[observed]**: "Why your Claude edits feel AI". It shows motion curves, then custom ease and timing variety, and synced sound design pulled from a licensed library through an MCP.
- **Why it works:** Identical easing and uniform timing read as machine-made. Varied durations with anticipation and overshoot read as human.
- **How to build it:**
  - Define 3–4 named easings per project, such as "snap", "glide" and "settle".
  - Never animate two elements with the same duration and delay.
  - Every visual hit gets a matching sound, and no hit is silent.
- **Projects:** all.
- **How to test:** Blind comparison by a viewer (you), A versus B.

## 5. Camera movement

### 5.1 Motivated camera vocabulary
- **What:** Each shot type has a purpose. The establish is a crane down for place. The dolly-in is for emotion and realisation. The over-the-shoulder is for dialogue. The pull-back is for endings and isolation. The follow is for journeys.
- **How to build it:** Implemented in the Shorts-Studio World3D engine (`establish`, `wide`, `dolly_in`, `closeup`, `ots`, `two_shot`, `follow`, `behind`, `insert`, `pullback`), with subtle handheld drift on every rig. YT already has a director that picks moves per shot intent.
- **Projects:** SS, YT, 3D (scroll-driven camera paths).
- **How to test:** Frame review. Every shot type must be readable in a still.

### 5.2 Never a static frame
- **What:** Even "static" shots drift 1–3% (a push or orbit). Talking heads get slow punch-ins on emphasis.
- **Projects:** all. IR: very slow drift only.

## 6. Realistic 3D visuals

### 6.1 Light first, then materials
- **What:**
  - A physically motivated key light (sun or window) plus a sky or hemisphere fill.
  - ACES filmic tone mapping with soft shadows.
  - Practical lights (lamps, windows) that glow at dusk.
- **Why it works:** Most "cheap 3D" is flat lighting, not bad models.
- **How to build it:** World3D uses time-of-day "looks" (day, golden, dusk, night), shadow maps that follow the camera, interior spot and window lights, and emissive windows and lamps. YT v5 uses physically based atmospheric scattering.
- **Projects:** SS, YT, 3D.
- **How to test:** Still review against a reference photo at the same time of day.

### 6.2 Detail density at the camera
- **What:** Spend detail where the lens is: props on tables, door knobs, fence posts and mailboxes. Keep the rest simple.
- **Projects:** SS (World3D sets), 3D (hero objects), YT.

## 7. Animation techniques

### 7.1 Procedural character animation
- **What:** Walk, run, talk, gesture, wave, cheer, sit, shrug, think and freeze poses computed from time. Blinks and lip flap come from the voice timing.
- **How to build it:** World3D `Avatar.pose()`, deterministic so it can render in parallel.
- **Next:** Upgrade to skinned rigs with mocap clips (Mixamo-style FBX, licence permitting) for hero moments.
- **Projects:** SS, YT (reconstructions with people).

## 8. Voiceovers and narration

### 8.1 Match voice to engine
- **What:** A different preset per format: documentary is deep, slow and with long pauses; a viral story is warmer and faster; recitation uses a real reciter only. Already implemented in SS Voice Studio (Kokoro) and YT (28 voices, 15 styles).
- **Rule:** Never clone or imitate real people or famous reciters.
- **How to test:** UTMOS naturalness (already measured in SS), plus a listener A/B.

### 8.2 Presenter energy
- **What:** REF 7 and REF 8 **[observed]**: close mic, eye contact, mid-sentence start, a hand gesture every few seconds.
- **Projects:** If you ever film yourself: YT, SS.

## 9. Sound design

### 9.1 Every visual event has a sound
- **What:** Whoosh on scene changes, impact on reveals, soft pops on UI, risers before twists (REF 8 **[observed]**: a sound library browsed by name: "Airy Whoosh", "Glass Pop", "Soft Impact", "Mouse Click").
- **How to build it:**
  - SS and YT synthesise SFX licence-free.
  - Add a licensed library. Epidemic Sound, as shown in REF 8, is paid and needs your approval.
  - Freesound CC0 filtered by licence is a free option.
- **Loudness:** −14 LUFS integrated, −1.5 dBTP. All 6 reference videos measured −14.1 to −16.1 LUFS **[measured]**, which confirms the platform target.
- **Projects:** SS, YT, IR (no music under recitation; ambience only on text reels).

## 10. Captions and subtitles

### 10.1 Two-tier kinetic typography
- **What:** Word-by-word captions plus an accent style for key words:
  - REF 7 **[observed]**: condensed italic serif for the key word in all caps, plus a sans serif for normal words.
  - REF 3 **[observed]**: serif italic in an accent colour for the key word inside sans-serif lines.
  - REF 9 **[observed]**: a black highlight box on the key word.
- **Why it works:** The emphasis shows what matters even with the sound off, and the mix of serif and sans reads as "designed".
- **How to build it:** The SS caption engine already highlights the spoken word and emphasis words. Add a `serif_accent` style (an italic serif such as Instrument Serif or DM Serif, both OFL) for emphasis words.
- **Projects:** SS, YT. IR keeps Arabic typography (Amiri Quran) and must never stylise Quranic words for effect.
- **How to test:** Caption A/B on the same clip.

### 10.2 Captions out of the action
- **What:** Captions sit in the middle band, never over faces or the key UI, and inside the platform safe areas. Already implemented in SS (face-avoiding placement). World3D close-ups put the face in the upper third so the middle band stays free.

## 11. Thumbnail design
- **What:**
  - One subject.
  - At most 3–4 words.
  - High contrast.
  - Curiosity that the title completes rather than repeats.
  - REF 10 **[observed]** prompts: "thumbnail idea with 4 words of text or fewer".
- **How to build it:** YT already generates 3 thumbnail directions. Add a check that the thumbnail text and the title don't repeat each other, and a 120 px legibility test (mobile size).
- **How to test:** YouTube Test & Compare (built in, free): impressions click-through rate (CTR) per variant.

## 12. Titles and packaging
- **What:**
  - Model a proven title template from a channel in the same niche, on a new topic (REF 10 **[observed]**). Never copy a title.
  - Under 60 characters.
  - Every title must be deliverable within the first minute (REF 2 caption **[observed]**: "If most people leave in the first minute, the title promised something the video didn't show soon enough").
- **How to build it:** YT title generator: add "template source" (an outlier video) and a "promise delivered by second N" check against the script.
- **How to test:** CTR and first-minute retention together. A high CTR with a steep minute-1 drop means the title over-promised.

## 13. Short-form formats (observed)
| Format | Example | Production cost |
|---|---|---|
| Talking head + kinetic serif captions + white UI inserts | REF 7 | low with templates |
| Two-person reaction / verdict ("Fact or Hype") | REF 4 | low |
| Fully animated explainer, tactile 3D UI, progress rail | REF 9 | high, best visual polish |
| Animated mascot presenter + UI mockups + stamps | REF 3 | medium. A good fit for faceless channels |
| Dark UI motion only, data graphs, no face | REF 5 | medium. A fit for analytics topics |
| Talking head + motion overlays + SFX | REF 8 | low to medium |
| Carousel listicle with prompts / repos | REF 1, 6, 10 | lowest. A good companion to videos |
| 3D story film (avatars acting in a world) | Shorts-Studio World3D | automated |

## 14. Long-form formats
- **Documentary arc:** cold open (the most dramatic verified moment) → title → context → escalating chapters, each ending on a question → climax → resolution → a reflection that ties back to the cold open. YT already enforces: hook within 30 s, no greeting intro, open loops paid off, mini-hooks.
- **Retention device:** chapter cards with a question, not a label ("Why did the heat shield crack?" instead of "Heat shield").

## 15. Professional website design
- **What:**
  - One idea per section.
  - Real or photoreal imagery of the business's actual work.
  - Restrained type scale: 2 families at most.
  - Motion with purpose.
  - The 3D must belong to the business: a house and lawn for an irrigation firm, not random orbs.
- **How to build it:** Already codified in 3D-Websites `docs/quality/README.md` (a 9-category rubric, delivery at 4/5 or more everywhere).
- **How to test:** The rubric, plus Lighthouse and the automated gate.

## 16. Conversion optimisation
- **What:**
  - The next step is visible from every section (sticky call button on mobile).
  - Forms with 3–5 fields.
  - Proof placed beside the CTA.
  - Speed: LCP under 2.5 s on 4G.
- **Social:** The comment-keyword CTA ("Comment AI and I'll DM you", REF 1, 3, 5, 6, 7, 9 **[observed]**: in 7 of the 10 references) converts viewers into DMs and leads. It needs an automation tool (e.g. ManyChat, paid) or manual replies. It is **your decision**: it inflates comments, and platforms may treat engagement bait as low quality.
- **Projects:** 3D (website CTAs), SS/YT/IR (social CTAs).
- **How to test:** Form conversion rate. For the social CTA: DMs per 1,000 views.

## 17. Social media strategy
- **Trial reels (Instagram):** publish to non-followers first and promote the winners (REF 9 **[observed]**; REF 5 **[observed]** analyses retention per reel). This is a native Instagram feature. Automation must go through the official API and is subject to Meta's API rules **[unverified for the API]**.
- **Model, then originate:** pick a channel with 3 or more outliers (not one viral hit), learn why the topics, titles and thumbnails work, then make new topics (REF 10). Give each video 14 days before judging it (REF 10 **[observed claim]**).
- **Part 2s:** post a follow-up while the first video is still climbing (REF 2 caption **[observed]**).
- **Old winners:** videos with high average view duration and low CTR deserve a new thumbnail (REF 2 caption **[observed]**). This is a vidIQ/YouTube Analytics query once connected.

## 18. AI tools and automation
See TOOLS.md. Principle: a tool is adopted only when it improves the output measurably and its licence allows your use.

## 19. Quality-control techniques
See QUALITY.md. Core idea, already in all four projects: automated gates (technical, accuracy, rights) **plus** a scored human review. "Compiles" is never "professional".
