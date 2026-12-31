# Integrations: what is connected (checked 15 Dec 2026)

| Service | Status in this workspace | What it would give | How to connect |
|---|---|---|---|
| **vidIQ** | **Not connected.** Available in the connector directory, not installed | 40+ tools: keyword research, outliers, similar thumbnails, channel stats, trending videos, channel search, earnings estimates… | claude.ai → Settings → Connectors → vidIQ → Connect, then sign in with the Google account that owns your channel |
| YouTube (official) | Not connected. No YouTube connector is installed | – | Shorts-Studio and YouTube-Production take a `YOUTUBE_API_KEY` (public data). Uploading and private analytics need OAuth with your channel (see each repo's docs) |
| Instagram / TikTok / Facebook | Not connected | – | The Shorts-Studio and Islamic-Reels-Studio publishing code uses the official APIs, which need your developer apps and OAuth. Third-party connectors in the directory (Windsor.ai for Social Media, Supermetrics) can read analytics and some can post. All are paid beyond trials |
| Google Slides | Installed, connection incomplete | Not needed for this work | – |

**Nothing is claimed as connected until a tool call returns real data from your account.**

## The YouTube management loop, once vidIQ is connected
Each step is labelled with its data source.

1. **Channel snapshot** (`vidiq_channel_stats`): subscribers, views, upload cadence.
2. **Per-video health.** Each video is compared with the channel's median:
   - Views at 48 h and at 14 days (vidIQ).
   - CTR, average view duration (AVD) and retention, from the YouTube Analytics reports vidIQ exposes.
   - Exact metric availability gets confirmed after connecting. Nothing is assumed.
3. **Diagnosis rules.** Each finding gives what is wrong, why, the data behind it, what to change and how to test it:
   - Low CTR with normal AVD: packaging. Change the thumbnail and title, then run a Test & Compare.
   - Normal CTR with a steep minute-1 drop: the title promised what the video didn't show soon enough. Recut the
     opening. (REF 2 rule.)
   - High AVD with low CTR on an old video: a candidate for a new thumbnail. (REF 2 rule.)
   - Good first 48 h: make a Part 2 while it is still climbing. (REF 2 rule.)
4. **Opportunity research.**
   - `vidiq_outliers` and `vidiq_trending_videos` in your niche.
   - Title templates from 3+ outliers, never 1 (REF 10 rule).
   - New topics only.
5. **Weekly review** of top and bottom videos, Shorts versus long-form, next week's plan, and the pipeline queue.
6. **Approval gates:**
   - Nothing published, deleted or edited on YouTube without your explicit OK.
   - Paid vidIQ credits are not used without asking.

## Social review queue
Already built and working in the projects:
- Shorts-Studio has a review queue, swipe approval, a recommended queue and a publishing checklist.
- Islamic-Reels-Studio has manual approval ON by default and a publish gate.

Not built yet: a shared calendar across projects. See PROJECTS.md, "Next".
