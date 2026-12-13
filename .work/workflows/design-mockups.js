export const meta = {
  name: 'design-mockups',
  description: 'Render phone-size preview mockups of the key screens from docs/DESIGN.md (light and dark)',
  phases: [
    { title: 'Render', detail: 'build an HTML mockup of the key screens and screenshot it' },
    { title: 'Check', detail: 'compare the screenshots with the spec and the hard rules, fix, re-render' },
  ],
}

const REPO = '/home/user/x-insta-video-downloader'
const SCRATCH = '/tmp/claude-0/s/627037400211/scratchpad'
const OUT = SCRATCH + '/mockups'

const BRIEF = `
Goal: the user asked to SEE the design. The app's UI is not built yet; the design exists as a written spec. Produce faithful, polished preview mockups (static images) of the key screens, rendered from the spec, so the user can judge the look and flow now. The user is waiting: get the three overview images done in about 25 minutes, then polish if time allows.

Sources (read-only; never modify anything under ${REPO}):
- ${REPO}/docs/DESIGN.md is the final spec, sections 0 to 7. Follow it exactly where it covers something:
  - hard rules (0.2);
  - concept and signature moments (1.4);
  - tabs (2.3) and the Save state machine (2.5);
  - tokens (section 3: light and dark colors, typography, spacing, radii, elevation, icons 3.7, layout grid 3.8);
  - components: SaveDock 6.1 and its state table, SmartInput 6.2, PostCard 6.7, QualityPicker 6.14, Progress or "the Charge" 6.15, SuccessState 6.17, ErrorCard 6.18, Library 6.25, Settings rows 6.27, the firstRun canvas 6.28, the Save header 6.30;
  - screens and every state (section 7: Save 7.1, Library 7.3, Settings 7.5).
- Sections 8 to 16 are referenced but NOT written yet: error copy, number formats, the copy table, accessibility, the brand mark, platform notes, code layout and QA. For those, use the candidate drafts ${SCRATCH}/design/C.md (copy, errors, Save flows) and ${SCRATCH}/design/A.md (Library, Settings, sheets, native chrome). Keep them consistent with section 0's decisions and hard rules and with section 3's final Ink & Volt tokens, not A's Iris palette. Where the brand tile needs the "Drop mark" (section 13), follow C.md section 13.1 ("The mark: Drop"), recoloured to the final tokens.
- Demo media for post previews: ${REPO}/public/demo/media-1.jpg … media-6.jpg (abstract scenes) and avatar-1.png … avatar-4.png. Use made-up, clearly fictional accounts (e.g. "Orbital Lab @orbitallab"). Hard rules 0.2: never real people, never the X logo, never #1D9BF0, never a scalloped verification badge.
- An earlier attempt was interrupted. ${OUT}/img (demo images copied) and ${OUT}/build/icons.json (Lucide icon nodes, made by ${OUT}/build/extract-icons.js from ${REPO}/node_modules/lucide-react-native) already exist; reuse them, or extend icons.json with more names.

Screens: phone frame 393 x 852 pt, iPhone-style status bar and home indicator, and the iOS 26 native tab bar at the bottom with Save, Library and Settings.
1. Save, first run / idle: empty input, the SaveDock primary in the thumb zone (on iOS the system Paste control is the primary), the privacy line, the empty or teaching canvas.
2. Save, ready: the link lifted into the chip ("Post by @orbitallab") above the middle-truncated link; the post preview (author, text, media with duration, quality summary); Dock primary "Save video · 24 MB".
3. Save, active (the Charge): the primary filled to about 62% with real numbers (MB of MB, speed, time left), and the label colour flipping under the fill edge, per the spec.
4. Save, done: the check disc state, the "Saved to Photos" style confirmation, and actions per the spec (Save another; Back to X appears only on Android after a share, so show the iOS variant).
5. Save, a calm unavailable or protected state: the decision record's wording. Never mention signing in, accounts, following or age verification.
6. Library: large title, search, and a list or grid of saved items with thumbnails, durations and sizes.
7. Settings: large title and grouped rows (quality, save to Photos, keep a copy, auto-save on share, clipboard suggestions, haptics, appearance, storage, about, privacy).
8. Quality sheet (a formSheet over the Save screen): rows like "1080p · ~24 MB" with Best and Data saver tags.
Render every screen in LIGHT and DARK themes (16 frames).

Rendering:
- Build one self-contained HTML file at ${OUT}/mockups.html, with CSS variables for the tokens. Use 'Inter' (installed) as the stand-in for SF Pro; Noto Color Emoji is also installed. Reference images in ${OUT}/img relatively.
- Screenshot with Playwright. It is preinstalled: require('playwright') works from any directory and chromium.launch() needs no options. Do NOT run playwright install. Use deviceScaleFactor 2.
- Write per-frame PNGs to ${OUT}/frames/<n>-<screen>-<theme>.png.
- Write three overview images, each a row of 4 phones on a neutral backdrop with a small caption under each phone:
  - ${OUT}/overview-1-save-flow-light.png (screens 1-4, light)
  - ${OUT}/overview-2-save-flow-dark.png (screens 1-4, dark)
  - ${OUT}/overview-3-more.png (screens 5-8: 5 and 6 light, 7 and 8 dark, or another mix that shows both themes)
- Quality bar: this is what the user will judge the app by.
  - Pixel-precise spacing from the tokens, the real typography scale and tabular numbers.
  - Crisp icons (inline SVG, SF Symbols-like strokes) and correct safe areas.
  - Realistic content, no lorem ipsum.
  - No overflow or clipping, AA contrast.
`

const render = await agent(`${BRIEF}
Build the mockups and screenshots now. Then look at every PNG you produced (use the Read tool on the images) and fix anything broken before finishing. Return:
- the overview PNG paths and the per-frame paths;
- a one-line description of each screen;
- a list of every place where you had to assume something because sections 0-7 of the spec do not define it.`, { label: 'render', phase: 'Render' })

const check = await agent(`${BRIEF}
Another agent has built ${OUT}/mockups.html (generator in ${OUT}/build: build.js, mockups.css, render.js) and rendered the PNGs. The first three overview images have already been shown to the user. Its report:
${render}

You are the checker and finisher.
1. Re-read ${REPO}/docs/DESIGN.md. Another agent may be appending sections 8-16 while you work; treat any new text there as authoritative.
2. Open every PNG with the Read tool and compare each frame with the spec:
   - tokens: exact colours per theme, type sizes and weights, spacing, radii;
   - the SaveDock's position and size, identical across states;
   - the Charge visuals, copy wording and tab bar;
   - hard rules: no sign-in wording anywhere, no X logo, no #1D9BF0, no verification rosette.
   Also judge craft as a demanding product designer: alignment, hierarchy, density, contrast and realism.
3. Fix these problems the lead designer already saw:
   a. Frames 7b and 7c: scrolled content collides with the collapsed inline "Settings" title. In 7c the "Clear library" row text shows beside the title; in 7b a footnote sits under it. Make the iOS 26 scroll-edge effect fade and soften content fully before it reaches the title, or choose scroll offsets that don't put text under the title.
   b. The Charge in light theme: the sheen reads as a muddy green stripe on the ink fill. Check sections 6.15 and 4 for the sheen's exact colour, opacity and width per theme, and make it read as a clean light sweep.
   c. Library: "Tap to download again" is blue. Use the link or accent token section 3 defines, never an off-palette blue and never #1D9BF0.
   d. Light theme: the first-run step discs and share-row tiles are nearly invisible (bg.field on bg.canvas, about 1.03:1). The spec will move them to bg.surface with elevation e1; render them that way.
   e. Keep the consistent example numbers: 1:27, 1080p ~24 MB at 2.2 Mbps, 14.9 of 24.0 MB at 2.1 MB/s.
4. Fix every other discrepancy you find in the generator, then re-render all frames and all four overview images, including ${OUT}/overview-4-extras.png. Look at every result again.
Return:
- the final overview PNG paths, each with a short caption a non-designer understands;
- what you changed;
- what in the mockups is still an assumption because the spec doesn't define it.`, { label: 'check', phase: 'Check' })

return { render, check }
