# Quality control: one standard, four projects

A check is **automated** (code that fails the build or render) or **reviewed** (scored 1–5 by a person from
frames or a preview). Delivery needs both. "It compiles" or "it rendered" is never the bar.

## Videos (YouTube-Production, Shorts-Studio, Islamic-Reels-Studio)

| Area | Automated check (exists in) | Reviewed: what a 5 looks like |
|---|---|---|
| Hook | Speech or reaction within 0.3–2.5 s (SS); hook within 30 s, no greeting (YT); hook text within 0.15 s (IR) | The first frame is the strangest or most emotional image; the line names a pain, contradiction or stake |
| Story | 8-beat structure, payoff link, originality (SS); open loops paid off, claims verified (YT) | Every 5–8 s brings new information; the twist is set up, not random |
| Retention potential | Visual-change interval: no window over 4 s without a cut, overlay or move (**to add**, all three) | Cadence fits the format (talking head about 2 s, story film 2–4 s, recitation slow drift) |
| Visual realism | Upscale ≤ 2.7× and no black or frozen frames (SS); footage checks (YT) | Light is motivated; materials read correctly; no floating or clipping objects |
| Animation | Deterministic render, per-shot frame review (World3D stills) | Weight shifts, anticipation, no sliding feet in close shots |
| Voice | UTMOS naturalness, WER round trip, pace in wpm (SS, YT) | Breathing pauses, emphasis on stakes words, no robotic cadence |
| Audio mix | −14 LUFS, −1.5 dBTP, music ≥ 20 dB under voice, SFX ≥ 8 dB under (SS); two-pass loudnorm (all) | Every visual hit has a sound; nothing masks words |
| Captions | Safe area, overflow, face avoidance (SS); word-accurate Arabic versus the database, RTL (IR) | One idea per caption, emphasis words stand out, never over faces |
| Editing | A/V sync, duration, codec, faststart (all) | Cuts motivated by meaning, not by a timer |
| Accuracy and rights | Rights manifest, no unlicensed footage (SS); fact-check with quotes (YT); Quran, hadith and attribution gate (IR) | Nothing invented, everything attributable |

## Websites (3D-Websites)
| Area | Automated (`npm run gate`, `perf:routes`) | Reviewed (rubric in `docs/quality/README.md`) |
|---|---|---|
| Visual quality, 3D realism | Screenshots of every section | Materials and light read as photographed; the 3D belongs to the business |
| Animation | No WebGL context, geometry or listener leaks | Smooth on a real phone; reduced-motion fallback |
| Mobile | No overflow; tap targets ≥ 40 px | Designed for the thumb, not shrunk |
| Performance | Boot time, frame-time HUD | LCP < 2.5 s on 4G |
| Accessibility, SEO | Alt text, headings, labels, title, description, canonical, OG | Readable contrast; keyboard path works |
| Conversion | Forms post or clearly fail (no fake success) | The next step is obvious from every section |

## When a check fails
1. Name the problem and its severity:
   - **blocker**: wrong facts, rights, broken output.
   - **major**: visibly amateur.
   - **minor**: polish.
2. Fix it where you have authorised that kind of change.
3. Re-run the same check.
4. Record before and after, with frames or numbers, in the project's test-results document.
