# Visual production standard (all websites)

Owner's permanent rule for every website: 3D-Websites demos, RainTech, restaurants, products and future client sites.
Claude, Freebuff and the free agent all follow it.

## Order of preference for any visual
1. **The client's own photography** (with permission recorded in the project's ASSETS file).
2. **Professional licensed photography** that matches the industry. Sources: Unsplash and Pexels under their licences, Wikimedia Commons (CC0 / CC BY / CC BY-SA, credited), Hallmark's verified photo library (`.claude/skills/hallmark/scripts/photos.json`), Poly Haven (CC0 HDRIs, textures, models).
3. **High-quality generated images** for custom scenes no photo covers, from a free tool only.
4. **Professional 3D models** (licensed GLB/glTF) for objects the visitor actually interacts with.
5. **Procedural geometry: last resort**, only for abstract effects (particles, water, light, transitions). Never for houses, food, cars, products or people.

## How to work
- Search for the best images first, then **look at every candidate** before choosing. Never take the first result.
- Reject anything that looks amateur, CGI, plastic, cheap-AI, generic or repetitive.
- Match the client's industry and brand. Don't reuse the same imagery or look across sites.
- Hero = the strongest real picture of what the business does, full-bleed, with text on its calm area.
- Use Three.js for camera moves, depth, transitions, particles and opt-in interactive scenes. Don't use it to model things a photo shows better.
- Heavy 3D loads only on request or after first paint; a photograph is always the fast first view and the fallback.
- If an object needs shader tweaking for hours, replace the asset instead.
- Record every asset's source, licence and credit in the project's ASSETS file. Never invent numbers, quotes, logos or people.
- Verify desktop (1440x900) and phone (390x844) screenshots of every major section before calling it done.
- $0 rule still applies: no paid image tools or credits without the owner's approval.

## Not wanted
Blocky procedural houses, plastic-looking food, cheap AI images, generic repeated landscapes, flat lifeless sections, CGI renders passed off as photos.
