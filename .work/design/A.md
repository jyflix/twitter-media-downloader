# X Video — Design Specification A · "Native Premium"

**Version** 1.0 · 2026-12-13 · **Status:** ready to implement
**Platforms:** iOS 16.4+ (Liquid Glass on iOS 26+), Android 7.0+ (API 24+), phones first, tablets get a centered column
**Stack:** Expo SDK 58 · React Native 0.88 (New Architecture, Hermes) · React 19.3 · expo-router 58 · Reanimated 4.7 · Gesture Handler 3.3
**Source of truth for behavior:** `docs/PRODUCT.md`. This spec covers how the app looks, moves, gives haptic feedback, reads, and adapts. If this spec and PRODUCT.md disagree, PRODUCT.md is right and this spec needs fixing.

### Conventions

| Notation | Meaning |
|---|---|
| `pt` / `dp` / `sp` | iOS points / Android density-independent pixels / Android scalable text pixels. "pt/dp" means the same number on both. |
| `iOS \| Android` | The two values when the platforms differ. |
| iOS 26 | `isLiquidGlassAvailable()` returns `true`. "iOS <26" means iOS 16.4–18.x. |
| Tokens | `theme.color.textSecondary`, `theme.space[4]`, `theme.radius.card`, and so on (see §3). Code never uses raw hex values. |
| Springs | Reanimated physics config `{ mass, stiffness, damping }`. |
| Copy | Strings in "double quotes" are final. All strings live in `src/strings/en.ts` (§10). |
| Priority | P0 = ships in v1 · P1 = ships in v1 if time allows · P2 = later enhancement. Anything not marked is P0. |

### Hard rules every screen follows

1. **X post links only.** Every other link gets a friendly inline explanation.
2. **No sign-in, login, accounts, or cookies, ever.** No screen, string, error, setting, or tip may suggest signing in. That includes protected, age-restricted, and sensitive posts. Any reason text that comes from X is cleaned before it is shown (§8.3).
3. **Private by design.** The app only talks to `cdn.syndication.twimg.com`, `video.twimg.com`, and `pbs.twimg.com`. The one exception is a browser the user opens on purpose. There are no analytics, no crash upload, and no remote config.
4. **Every state is designed.** This document covers them all; §7 and §8 are the checklists.
5. **The brand mark never imitates X Corp.'s logo** (§13).

### Contents

1. Concept · 2. Information architecture & navigation · 3. Design tokens · 4. Motion system · 5. Haptics map · 6. Components · 7. Screens and states · 8. Error catalog · 9. Loading catalog · 10. Copy deck · 11. Platform adaptations · 12. Accessibility · 13. App icon and splash · 14. Implementation notes

---

## 1. Concept

### 1.1 Name: **"One Capsule"**

This is the Native Premium direction built around one object, **the Capsule**. Detecting, fetching, saving, and celebrating all happen in or around a single capsule-shaped control. It carries state the way the App Store's GET button does. Everything else is quiet, monochrome, and system-native, so the only things asking for attention are the capsule and the post's media.

> Pitch: *Share or paste, one capsule, done. It feels like it came with your phone.*

### 1.2 Principles

1. **Content is the hero, chrome recedes.** The post's media is the biggest and most colorful thing on screen. Navigation and controls are monochrome, translucent, and as few as possible.
2. **Platform-true, twice.** One product with two native grammars:
   - **iOS:** large titles, inset grouped lists, form sheets with grabbers, context menus with previews, SF Symbols, SF Pro, Liquid Glass.
   - **Android:** Material 3 top app bars, a navigation bar with a pill indicator, bottom sheets, overflow menus, Material Symbols, Roboto, ripples, snackbars, system back.
3. **One accent, one action.** **Iris** (`#4B44F0`) is reserved for the primary action, progress, selection, links, and focus. If something is Iris, it is tappable or it is moving. Each screen has at most one filled Iris control.
4. **Calm, precise motion.** Springs are critically damped or close to it. Most changes take 360 ms or less, can be interrupted, and start where the finger was. The app celebrates exactly once per save. Reduce Motion swaps movement for crossfades without losing any information.
5. **Quiet and honest.** No accounts, nags, clipboard reads the user didn't ask for, attention badges, or "Oops". Errors say what happened, what still works, and one next step. They never blame the user and never suggest signing in.

### 1.3 Mood

The goal is a utility Apple or Google could have shipped preinstalled:

- monochrome system surfaces (grouped gray in light, true black in dark)
- white or graphite cards
- glass chrome that floats
- one cool blue-violet accent
- tabular numbers
- a generous 16–24 pt rhythm
- soft depth: one shadow level in light mode, surface steps in dark mode

**Feels:** calm, precise, confident, out of the way until needed.
**Never:** social-feed blue, neon, gradients on content, mascots, confetti, bouncy cartoon motion.

Behavioral references (not visual copies):
- App Store's GET → progress → OPEN
- Apple Translate's single-input canvas
- Photos' selection model and context menus
- Google Files' snackbars and progress rows

### 1.4 Signature moments

1. **Link Lift.** A valid X link arrives by paste, share, or clipboard. In that same frame, the field's link glyph flips to a check and the URL shrinks into a compact chip ("Post by @NASA"). A selection haptic ticks, and within 100 ms a skeleton card lifts out from under the field. Real content crossfades in when it arrives. The app seems to understand before the user finishes.
2. **The Capsule.** The flow runs in four steps:
   1. The user taps the Iris "Save video" capsule.
   2. The capsule becomes a neutral track with an Iris fill growing inside and a live "41%" label. Below it reads "12.4 of 31.0 MB · 2.1 MB/s · 9 s left". A round stop button slides out beside it.
   3. At 100 %, a shimmer sweeps across "Saving to Photos…".
   4. The capsule shrinks into a circle and turns success green. A check draws itself in 280 ms with a success haptic. The circle then moves left and the done row settles in: "Saved to Photos".

   From 100 % to "Saved" takes at most 1 s.
3. **Zoom to Play.** In Library, a thumbnail grows into the full-screen player. On dismiss it shrinks back into its exact cell, and a downward drag drives the dismiss interactively. iOS 18+ uses the native zoom transition; other versions and Android use a scale-fade. A related detail: a just-saved item shows up at the top of Library with a 2 pt Iris **fresh ring** that fades out over 1.2 s.

---

## 2. Information architecture & navigation

### 2.1 App map

```
Root <Stack>  src/app/_layout.tsx
│
├─ (tabs)  <NativeTabs>  Save · Library · Settings
│   ├─ Save      "/"            (tabs)/(save)/index.tsx      own <Stack>, one canvas, all post states
│   ├─ Library   "/library"     (tabs)/library/index.tsx     own <Stack>, search, select mode
│   └─ Settings  "/settings"    (tabs)/settings/index.tsx    own <Stack>
│        ├─ /settings/quality      push   Default quality (radio list)
│        ├─ /settings/appearance   push   Appearance (radio list)
│        ├─ /settings/privacy      push   Privacy promise
│        └─ /settings/licenses     push   Open-source licenses
│
├─ /welcome           fullScreenModal   Onboarding, first run only
├─ /player/[id]       fullScreenModal   Player for a Library item (zoom target)
├─ /preview           fullScreenModal   Look at a post's media before saving (?post=&index=)
├─ /quality           formSheet         Quality for this post (?post=&ask=1)
├─ /share-tips        formSheet         "How to share from X"
├─ /whats-new         formSheet         Release notes
└─ /error-details     formSheet         Technical details for an error (?code=&ref=)

+native-intent.tsx   rewrites share-extension and deep-link URLs
+not-found.tsx       replaces to "/" and shows the toast "That link didn't open anything in X Video."
```

**Files** (routes only; everything else lives outside `src/app/`):

```
src/app/
├── _layout.tsx            Root Stack. Providers: GestureHandlerRootView › ThemeProvider (expo-router
│                          DarkTheme/DefaultTheme, tinted with our tokens) › ShareIntentProvider ›
│                          ToastHost. Exports ErrorBoundary (global crash screen, §7.8).
├── +native-intent.tsx
├── +not-found.tsx
├── welcome.tsx  preview.tsx  quality.tsx  share-tips.tsx  whats-new.tsx  error-details.tsx
├── player/[id].tsx
└── (tabs)/
    ├── _layout.tsx        NativeTabs, triggers: "(save)", "library", "settings"
    ├── (save)/_layout.tsx  (save)/index.tsx
    ├── library/_layout.tsx  library/index.tsx
    └── settings/_layout.tsx  settings/{index,quality,appearance,privacy,licenses}.tsx

src/design/      tokens.ts, useTheme.ts, motion.ts, haptics.ts, Chrome.tsx (glass fallback chain)
src/components/  SmartInput, ClipboardSuggestion, Capsule, Button, IconButton, PostCard, MediaGrid,
                 MediaTile, QualityRow, ProgressRing, ProgressBar, JobRow, SuccessRow, ErrorCard,
                 OfflinePill, Toast, Skeleton, EmptyState, LibraryRow, LibraryTile, PlayerChrome,
                 SettingsRow, TopAppBar (Android), ActionDock
src/features/    save/ (canvas state machine, job queue), library/, player/
src/lib/         x-link parser, formatters (bytes, speed, ETA, dates, counts), clipboard, media saving
src/strings/en.ts  every user-facing string and accessibility label (§10)
```

### 2.2 Navigators and options

**Tabs** (`(tabs)/_layout.tsx`, `NativeTabs` from `expo-router/native-tabs`):

| Trigger | Label | iOS icon `sf={{ default, selected }}` | Android `md` (outlined) |
|---|---|---|---|
| `(save)` | "Save" | `arrow.down.circle` / `arrow.down.circle.fill` | `download` |
| `library` | "Library" | `play.rectangle.on.rectangle` / `play.rectangle.on.rectangle.fill` | `video_library` |
| `settings` | "Settings" | `gearshape` / `gearshape.fill` | `settings` |

NativeTabs props:
- `tintColor` = `accentText`: light `#4B44F0`, dark `#8C87FF`.
- `minimizeBehavior="never"`, so the Action Dock's anchor never moves.
- Android: `labelVisibilityMode="labeled"`, `indicatorColor` = `accentSubtle`, `rippleColor` = `rgba(75,68,240,0.12)`, `iconColor={{ default: textSecondary, selected: accentText }}`, `backgroundColor` = `surfaceCard`, `tabBarRespectsIMEInsets={false}` (the keyboard covers the bar).
- Each trigger gets `contentStyle={{ backgroundColor: bgCanvas }}` to prevent white flashes.
- The whole navigator sits inside `ThemeProvider`, which prevents a white flash and glass flicker on theme change.

**Badge:** while a job is running and the user is on Library or Settings, the Save trigger shows a dot (`<NativeTabs.Trigger.Badge />` with no text). It clears when the user opens Save or all jobs finish. There are no other badges.

**iOS 26 enhancement (P1):** `NativeTabs.BottomAccessory` shows a slim job row ("Saving 2 items · 62%") with a 20 pt progress ring. It is rendered only while a job runs and the current tab is not Save. Read `usePlacement()`: `'regular'` shows the full row, `'inline'` shows the ring and percentage only. The accessory is rendered twice, so it must be stateless and read from the job store.

**Per-tab Stacks.** Each tab has its own `<Stack>`.

*iOS:*
- `headerLargeTitleEnabled: true` on tab roots, titles "Save", "Library", "Settings".
- iOS 26 headers are transparent Liquid Glass by default. Root scroll views use `contentInsetAdjustmentBehavior="automatic"`. Don't pad for the header manually.
- iOS <26: `headerTransparent: true`, `headerBlurEffect: 'systemChromeMaterial'`, `headerLargeTitleShadowVisible: false`.
- Pushed Settings screens use standard (small) titles.

*Android:*
- `headerShown: false`. We render our own `TopAppBar` (§11):
  - tab roots: Material 3 medium app bar that collapses on scroll, 112 dp → 64 dp
  - pushed screens: small app bar, 64 dp, with an `arrow_back` button

**Root Stack screens:**

| Route | `presentation` | Key options |
|---|---|---|
| `(tabs)` | `card` | `headerShown: false` |
| `welcome` | `fullScreenModal` | `animation: 'fade'`, `gestureEnabled: false` |
| `player/[id]` | `fullScreenModal` | `headerShown: false`, `contentStyle: { backgroundColor: '#000' }`, `gestureEnabled: true`. Android: `animation: 'fade'` (we add our own scale-in) |
| `preview` | `fullScreenModal` | Same as player |
| `quality` | `formSheet` | `sheetAllowedDetents: 'fitToContents'`, `sheetGrabberVisible: true`. Android: `sheetCornerRadius: 28`. iOS: leave the system radius |
| `share-tips` | `formSheet` | `sheetAllowedDetents: [0.75, 1.0]`, `sheetGrabberVisible: true`, `sheetExpandsWhenScrolledToEdge: true` |
| `whats-new` | `formSheet` | `sheetAllowedDetents: [0.6, 1.0]`, `sheetGrabberVisible: true` |
| `error-details` | `formSheet` | `sheetAllowedDetents: 'fitToContents'`, `sheetGrabberVisible: true` |

Android form sheets don't render native headers, so every sheet draws its own title in content (§6.8).

`unstable_settings = { anchor: '(tabs)' }` on the root (SDK 58 removed `initialRouteName`). Navigate with `useRouter()` and full hrefs, for example `router.push('/player/' + id)`.

### 2.3 Share entry and deep links

**Scheme.** Change the template's `scheme: "tpl"` to `"xvideo"`. Also set the real `name` and `slug` ("X Video", `x-video`) and the bundle and package ids.

| Entry | Mechanism | Lands on |
|---|---|---|
| Share from X (iOS) | `expo-share-intent` hidden share extension (`iosHideView` true) opens `xvideo://dataUrl=xvideoShareKey`. Activation rules: one web URL or text. | `/?source=share` |
| Share from X (Android) | `ACTION_SEND` `text/plain` intent filter, `singleTask` | `/?source=share` |
| `xvideo://save?url=<encoded>` | `+native-intent` | `/?url=<encoded>&source=link` |
| `xvideo://post/<id>` | `+native-intent` | `/?id=<id>&source=link` |
| `xvideo://library` | `+native-intent` | `/library` |
| Anything else | `+native-intent` | `/` |
| P2, Android only | Optional `VIEW` intent filter for `https://x.com/*/status/*` and `twitter.com`, `autoVerify: false`. Users who opt in under *Settings › Apps › X Video › Open by default* get post links straight in the app. The app never prompts for this. | `/?url=…&source=link` |

`+native-intent.tsx` must never throw:

```ts
import { getShareExtensionKey } from 'expo-share-intent';

export function redirectSystemPath({ path }: { path: string; initial: boolean }): string {
  try {
    if (path.includes(`dataUrl=${getShareExtensionKey()}`)) return '/?source=share';
    const m = path.match(/^(?:xvideo:\/\/)?\/?(save|post|library)(?:\/([0-9]{15,20}))?(?:\?url=(.+))?/);
    if (!m) return '/';
    if (m[1] === 'library') return '/library';
    if (m[1] === 'post' && m[2]) return `/?id=${m[2]}&source=link`;
    if (m[1] === 'save' && m[3]) return `/?url=${m[3]}&source=link`;
    return '/';
  } catch {
    return '/';
  }
}
```

**Cold start from a share.** Keep the native splash up until two things are done: settings have loaded from AsyncStorage, and `ShareIntentProvider` has done its first read. Cap the wait at 600 ms after JS starts. The canvas then opens straight in the **resolving** state, so the idle screen never flashes first. After the link is consumed, call `resetShareIntent()`.

**Share while the app is running:**
1. Any open modal or sheet is dismissed (`router.dismissAll()`).
2. The router switches to the Save tab.
3. If a job is downloading, it moves to the background as an In-progress row (§2.5).
4. The new link takes over the canvas.

**First run via share:** onboarding is **not** shown. The share is handled right away and `/welcome` waits until the next normal launch. See §7.2.

### 2.4 Back behavior

| Context | iOS | Android system back or back gesture |
|---|---|---|
| Save, idle | n/a | Leaves the app, back to X when X launched it |
| Save, typing | Tapping outside or scrolling dismisses the keyboard | 1st back closes the keyboard, 2nd leaves the app |
| Save: detected, resolving, ready, or resolve error | The chip's Clear (×) button, or "Try another link" | Back resets the canvas to idle. Any resolve request is canceled. No toast. |
| Save: downloading or saving | (Switching tabs is safe) | Back sends the job to the background and resets the canvas to idle. Snackbar: "Still saving in the background" [View]. View opens Library. |
| Save, done | "Save another" | Back resets the canvas to idle |
| Any form sheet | Swipe down or tap the dimmed area | Back closes the sheet |
| Player or preview | Swipe down or the × button | Back closes it |
| Library select mode | "Done" | Back leaves select mode |
| Library search active | "Cancel" | Back clears search and collapses it |
| Settings sub-screen | Back chevron or edge swipe | Back |
| Welcome | No gesture; the "Get Started" button | Back counts as "Get Started" and marks onboarding seen. No dead ends. |

Tapping the active tab again:
- Library scrolls to the top.
- Settings pops to its root.
- Save scrolls to the top. It does not clear the canvas.

Keep `predictiveBackGestureEnabled: false` in v1, because the Save canvas intercepts back. Revisit once React Native's back handling supports predictive back.

### 2.5 Concurrency the user can see

- The Save canvas shows one **focused** post at a time.
- If the user starts a new link while a job is downloading, the running job moves to the background. It shows as an **In-progress row** under the SmartInput (at most 2 rows, then "1 more in Library") and in the "In progress" section at the top of Library.
- At most 3 jobs at once. Each job downloads at most 2 files at a time; the rest of its items wait their turn.
- Tapping an In-progress row brings that job back to the canvas. The current canvas post is kept if it is ready and hasn't been saved, as a ready-to-save row. Otherwise it is dropped.

---

## 3. Design tokens

All colors are fixed brand tokens. Material You dynamic color is **not** used, so both platforms show the same Iris. Contrast ratios are WCAG 2.x, calculated against the surfaces each token is actually used on (✓ = AA met for that use).

### 3.1 Color — surfaces and text

| Token | Light | Dark | Use | Contrast |
|---|---|---|---|---|
| `bgCanvas` | `#F2F2F7` | `#000000` | Tab screens, grouped lists, splash | — |
| `bgPlain` | `#FFFFFF` | `#000000` | Onboarding, sheets, player letterbox (always black) | — |
| `surfaceCard` | `#FFFFFF` | `#1C1C1E` | PostCard, ErrorCard, SmartInput, grouped rows | — |
| `surfaceElevated` | `#FFFFFF` (+ shadow) | `#2C2C2E` | Menus, dialogs, Android dock and toasts, fallbacks | — |
| `fillSecondary` | `#E5E5EA` | `#2C2C2E` | Secondary buttons, neutral icon tiles, capsule track (light) | — |
| `fillTertiary` | `#D1D1D6` | `#3A3A3C` | Pressed secondary buttons, iOS row highlight | — |
| `capsuleTrack` | `#E5E5EA` | `#121214` | Progress capsule track | Fill vs track 4.94 / 3.53 ✓ (≥3:1) |
| `separator` | `#C6C6C8` | `#38383A` | Hairlines (`StyleSheet.hairlineWidth`) | Decorative |
| `borderInput` | `#808085` | `#6E6E73` | SmartInput and other text field borders (1 pt) | 3.93 on white, 3.52 on canvas / 4.14 on black, 3.36 on card ✓ |
| `textPrimary` | `#000000` | `#FFFFFF` | Titles, body | 21.0 / 18.82 on canvas · 21.0 / 17.01 on card ✓ |
| `textSecondary` | `#636366` | `#98989F` | Subtitles, metadata, **placeholders**, hints | 5.99 white · 5.37 canvas · 4.77 on fill / 7.33 black · 5.94 card · 4.86 elevated ✓ |
| `textTertiary` | `#808085` | `#76767C` | Decoration only: chevrons, dot separators, large disabled glyphs. Never essential text. | 3.93 / 4.65 (non-text ≥3:1 ✓) |
| `textDisabled` | `#AEAEB2` | `#636366` | Disabled labels | Exempt (WCAG 1.4.3) |
| `textOnGlassSecondary` | `#48484A` | `#C7C7CC` | Secondary text on glass | Worst case over black/white content: 5.98 / 5.33 ✓ |
| `textInverse` | `#F4F4F6` on `#2E2E33` | `#1C1C1E` on `#E6E6EA` | Android snackbar | 12.30 / 13.67 ✓ |

### 3.2 Color — accent "Iris"

| Token | Light | Dark | Use | Contrast |
|---|---|---|---|---|
| `accent` | `#4B44F0` | `#5A52F5` | Filled primary capsule, progress fill, selection fill, switch on-track | White label 6.21 / 5.30 ✓ |
| `accentPressed` | `#3A33C9` | `#4A43D6` | Pressed primary | White 8.41 / 6.85 ✓ |
| `onAccent` | `#FFFFFF` | `#FFFFFF` | Labels and glyphs on accent | — |
| `accentText` | `#4B44F0` | `#8C87FF` | Text buttons, links, tab tint, selected glyphs, focus | 6.21 white · 5.56 canvas / 7.02 black · 5.69 card · 4.66 elevated ✓ |
| `accentOnGlass` | `#3A33C9` | `#B7B3FF` | Text buttons on glass (toast "Undo") | Worst case 5.51 / 4.66 ✓ |
| `accentSubtle` | `#ECEBFE` | `#25234A` | Clipboard suggestion background, Android nav indicator, "Best" tag, selected rows | `accentText` on it 5.28 / 4.95 · `textPrimary` 17.88 / 14.81 ✓ |
| `inversePrimary` | `#B7B3FF` | `#3A33C9` | Android snackbar action | 7.01 on `#2E2E33` / 6.76 on `#E6E6EA` ✓ |

### 3.3 Color — status, verification, overlays

| Token | Light | Dark | Use | Contrast |
|---|---|---|---|---|
| `success` | `#1E7B34` | `#30D158` | Saved circle, success glyphs, "Back online" | 5.33 white · 4.78 canvas / 10.39 black · 8.42 card ✓ |
| `onSuccess` | `#FFFFFF` | `#000000` | Check drawn on the success circle | 5.33 / 10.39 ✓ |
| `successSubtle` | `#E6F4EA` | `#12301C` | Success tiles | Glyph 4.70 / 7.09 ✓ |
| `warning` | `#B25000` | `#FFB340` | "Needs attention" glyphs | 5.20 white · 4.66 canvas / 11.77 black · 9.54 card ✓ |
| `warningSubtle` | `#FFF1E0` | `#3A2A12` | Attention tiles | Glyph 4.68 / 7.75 ✓ |
| `danger` | `#D70015` | `#FF6961` | Destructive text (Delete, Clear) | 5.38 white · 4.83 canvas / 7.45 black · 6.03 card · 4.94 elevated ✓ |
| `dangerFill` | `#D70015` | `#D93036` | Filled destructive button (confirm dialogs on Android) | White 5.38 / 4.74 ✓ |
| `dangerSubtle` | `#FDECEC` | `#3B1A1A` | Reserved | Glyph 4.71 / 5.52 ✓ |
| `info` | `#0A63D6` | `#64B5FF` | Info glyphs, blue verification | 5.57 white · 4.99 canvas / 9.60 black · 7.77 card ✓ |
| `infoSubtle` | `#E6EFFB` | `#13263D` | Info tiles | 4.80 / 6.99 ✓ |
| `verifiedBlue` | = `info` | = `info` | Individual verification badge | ✓ |
| `verifiedGold` | `#9C7400` | `#E3C04F` | Business verification badge | 4.28 white · 3.83 canvas / 11.92 black · 9.66 card ✓ (non-text ≥3:1) |
| `verifiedGray` | `#808085` | `#8E8E93` | Government verification badge | 3.93 / 5.22 ✓ |
| `scrim` | `rgba(0,0,0,0.40)` | `rgba(0,0,0,0.60)` | Behind custom dialogs (system sheets dim themselves) | — |
| `mediaBadge` | `rgba(0,0,0,0.60)` | same | Duration and type badges on media | White text ≥5.74 even over pure white ✓ |
| `mediaScrimTop` | `rgba(0,0,0,0.45)` → `0` over 120 pt | same | Player top bar | — |
| `mediaScrimBottom` | `0` → `rgba(0,0,0,0.55)` over 200 pt | same | Player controls | White ≥4.74 worst case ✓ |
| `playerChromeFallback` | `rgba(0,0,0,0.45)` + blur | same | Player buttons where glass is unavailable | — |
| `skeletonBase` | `#ECECF0` | `#2C2C2E` | Skeleton blocks | — |
| `skeletonHighlight` | `#F7F7F9` | `#3A3A3C` | Shimmer band | — |
| `focusRing` | `#4B44F0` | `#8C87FF` | Keyboard and switch-access focus: 2 pt ring, 2 pt gap | 6.21 vs white / 7.02 vs black ✓ |
| `ripple` | `rgba(0,0,0,0.10)` | `rgba(255,255,255,0.12)` | Android ripple on neutral surfaces | — |
| `rippleOnAccent` | `rgba(255,255,255,0.24)` | same | Android ripple on accent | — |

**Increase Contrast** applies when iOS `AccessibilityInfo.isDarkerSystemColorsEnabled()` or Android `isHighTextContrastEnabled()` is on:

| Token | Normal | High contrast |
|---|---|---|
| `textSecondary` | `#636366` / `#98989F` | `#3A3A3C` / `#C7C7CC` |
| `separator` | `#C6C6C8` / `#38383A` | `#8E8E93` / `#636366` |
| `borderInput` | `#808085` / `#6E6E73` | `#48484A` / `#AEAEB2` |
| `accentText` | `#4B44F0` / `#8C87FF` | `#3A33C9` / `#ABA7FF` |
| Glass chrome | glass | solid `surfaceElevated` + 1 pt `separator` border |

### 3.4 Typography

**Families.** System fonts only: SF Pro on iOS (leave `fontFamily` unset and use numeric `fontWeight`), Roboto or the OEM default on Android. No fonts are loaded, so nothing delays the first frame and nothing licensed ships. SF applies its own optical sizes and tracking, so iOS styles **set no `letterSpacing`**. Android letter spacing below is in dp.

**Numerals.** Percentages, sizes, speeds, durations, counts, and times all use `fontVariant: ['tabular-nums']`, so digits don't jitter while they update.

| Role | iOS size/line · weight · `dynamicTypeRamp` | Android size/line · weight · tracking | Used for |
|---|---|---|---|
| `largeTitle` | 34/41 · 700 · `largeTitle` (native header) | 28/36 · 400 · 0 (expanded app bar) | Tab root titles |
| `navTitle` | 17/22 · 600 (native header) | 22/28 · 400 · 0 (collapsed or small app bar) | Collapsed titles, pushed screens |
| `title1` | 28/34 · 700 · `title1` | 28/36 · 500 · 0 | Onboarding title, crash title |
| `title2` | 22/28 · 700 · `title2` | 22/28 · 500 · 0 | Empty-state titles, sheet titles |
| `title3` | 20/25 · 600 · `title3` | 20/28 · 500 · 0 | ErrorCard titles |
| `headline` | 17/22 · 600 · `headline` | 16/24 · 500 · 0.15 | Author name, row titles, success title |
| `body` | 17/22 · 400 · `body` | 16/24 · 400 · 0.5 | Post text, input text, rows |
| `callout` | 16/21 · 400 · `callout` | 16/24 · 400 · 0.5 | ErrorCard body, onboarding subtitle |
| `subheadline` | 15/20 · 400 · `subheadline` | 14/20 · 400 · 0.25 | Handle and date, row subtitles, chips |
| `footnote` | 13/18 · 400 · `footnote` | 12/16 · 400 · 0.4 | Hints, progress details, section footers |
| `caption1` | 12/16 · 500 · `caption1` | 12/16 · 500 · 0.5 | Tags ("Best"), metadata |
| `caption2` | 11/13 · 600 · `caption2` | 11/16 · 500 · 0.5 | Media badges ("0:42", "GIF") |
| `buttonLarge` | 17/22 · 600 · `body` | 16/24 · 500 · 0.15 | Capsule labels |
| `buttonSmall` | 15/20 · 600 · `subheadline` | 14/20 · 500 · 0.1 | Secondary and tertiary buttons, chips |
| `percent` | 17/22 · 600 · `body` · tabular | 16/24 · 500 · tabular | Label inside the progress capsule |

**Dynamic Type and font scale.** These are written down here so §12 can test against them.
- Text scales by default (`allowFontScaling` stays on). On iOS, every `Text` passes the `dynamicTypeRamp` for its role, so it follows Apple's per-style scaling curves rather than one linear multiplier.
- `maxFontSizeMultiplier` caps:

  | Text | Cap |
  |---|---|
  | Capsule labels and progress details | 2.0 (meets PRODUCT.md's ≥200% with no clipping) |
  | Media badges on imagery | 1.4 (iOS Large Content Viewer covers the rest) |
  | Tab labels and native headers | System-managed |
  | Everything else | None |

- **Accessibility layouts** turn on when `PixelRatio.getFontScale() ≥ 1.6` (roughly iOS AX1 and Android 160%). Rows stack, button pairs stack, and badges move under thumbnails. See §12.3.

### 3.5 Spacing (4-pt grid)

| Token | 0 | 0.5 | 1 | 2 | 3 | 4 | 5 | 6 | 8 | 10 | 12 | 16 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Value | 0 | 2 | 4 | 8 | 12 | 16 | 20 | 24 | 32 | 40 | 48 | 64 |

Rules:

| Spacing | Value |
|---|---|
| Screen margin | 16 (iOS windows ≥414 pt wide: 20; Android windows ≥600 dp: 24) |
| Card padding | 16. ErrorCard 20. |
| Gap between cards | 16 |
| Gap between sections | 32 |
| Icon to label | 8 (6 for labels 15 pt or smaller) |
| Row vertical padding | 10–12 |
| Header to SmartInput | 8 |
| SmartInput to hint row | 6 |
| Hint row to next block | 16 |
| Touch targets | **44 × 44 pt on iOS, 48 × 48 dp on Android, always.** Smaller visuals get `hitSlop` to reach that. |

### 3.6 Radii

iOS uses continuous corners (`borderCurve: 'continuous'`). Android uses circular corners.

| Token | iOS | Android | Used by |
|---|---|---|---|
| `xs` | 6 | 4 | Media badges, tags |
| `sm` | 10 | 8 | Library thumbnails (64), square avatars (40 → 10), duration badges on thumbnails (4) |
| `md` | 12 | 12 | Icon tiles (32–44), quality tags |
| `group` | 10 (iOS <26) / 26 (iOS 26) | 0 (full-bleed lists) | Inset grouped sections. Match the native look; check against a real `insetGrouped` table during QA. |
| `card` | 24 | 20 | PostCard, ErrorCard, tips card |
| `suggestion` | 18 | 16 | ClipboardSuggestion |
| `dock` | 34 | 36 | Action Dock: capsule radius plus 8 padding, so the corners are concentric |
| `sheet` | system | 28 | Sheet top corners |
| `pill` | 999 | 999 | Capsule, SmartInput, secondary buttons, iOS toasts, chips, OfflinePill |

**Concentric rule:** inner radius = outer radius − inset, never below 4. For example, media inside a card at inset 0 uses the card's 24 on the top corners only.

### 3.7 Elevation

| Level | Light | Dark | Used by |
|---|---|---|---|
| 0 flat | none | none | Rows, canvas |
| 1 card | `boxShadow: '0 1px 2px rgba(0,0,0,0.04), 0 4px 16px rgba(0,0,0,0.06)'` | none (`#1C1C1E` on black is already distinct) | PostCard, ErrorCard, SmartInput, tips card |
| 2 raised | `'0 2px 6px rgba(0,0,0,0.06), 0 8px 24px rgba(0,0,0,0.12)'` | `surfaceElevated` + 0.5 pt border `rgba(255,255,255,0.10)` | Dock fallback, toast fallback, menus |
| 3 overlay | `'0 12px 40px rgba(0,0,0,0.18)'` | `surfaceElevated` + 0.5 pt border `rgba(255,255,255,0.12)` | Dialogs, Android snackbar |

React Native's `boxShadow` needs the New Architecture, which this project uses. On Android API < 28, use `elevation: 1 / 3 / 6` instead.

### 3.8 Glass and blur

**Glass is only for floating chrome:**
- the Action Dock
- iOS toasts
- player controls and top bar
- buttons over media (inline play and mute)
- the OfflinePill
- system headers and tab bar, which the system handles

**Never** use glass on content cards or lists, never on long text, and never glass on glass. Group adjacent glass buttons in a `GlassContainer` (`spacing={8}`) instead of nesting.

A single `<Chrome>` component picks the right material:

| Condition | Material |
|---|---|
| iOS 26+ (`isLiquidGlassAvailable()`) and Reduce Transparency **off** | `GlassView glassEffectStyle="regular"`; `"clear"` over media in the player. `isInteractive` on tappable glass. No `tintColor` on surfaces that hold text. |
| iOS 16.4–18 | `BlurView intensity={100}` `tint="systemChromeMaterial"` (dock, toasts, pill) or `"systemUltraThinMaterialDark"` (player chrome), `overflow: 'hidden'`, 0.5 pt border `rgba(255,255,255,0.40)` light / `rgba(255,255,255,0.12)` dark |
| Android (all) | Solid `rgba(255,255,255,0.94)` / `rgba(44,44,46,0.94)` with elevation 2. Optional P2 on API 31+: `BlurView blurMethod="dimezisBlurViewSdk31Plus"` with a `BlurTargetView`, off by default for performance. |
| Reduce Transparency on (iOS `isReduceTransparencyEnabled()`) or Increase Contrast | Solid `surfaceElevated` (100 %) + 1 pt `separator` border |

Glass rules:
- Never animate a `GlassView`'s own `opacity`. Animate a wrapper `Animated.View` instead and switch `glassEffectStyle` to `'none'` while it is hidden, or use `{ style, animate: true, animationDuration: 0.2 }`.
- The **primary capsule is always a solid `accent` fill**, even inside a glass dock. That guarantees label contrast.
- Text on glass uses `textPrimary`, `textOnGlassSecondary`, and `accentOnGlass`.

### 3.9 Iconography

**How icons render:** `SymbolView` from `expo-symbols`, written as `name={{ ios: '…', android: '…' }}`.

| | iOS | Android |
|---|---|---|
| Icon set | SF Symbols | Material Symbols **Outlined** |
| Weight | Matches the next label: `"semibold"` beside 600-weight text, `"regular"` otherwise | 400 (`expo-symbols/androidWeights/regular`); 500 (`medium`) for tab-bar and app-bar actions |
| Error and empty-state tiles | `type="hierarchical"` | — |
| Selected states | `.fill` variants | Outlined; the indicator pill shows selection |

`lucide-react-native` is the fallback (pass it as `fallback`, and use it on web and in tests). It is also the stroke-matching set for custom SVG work. Lucide settings: `strokeWidth={1.75}` at 20–24, `2` at 17 or smaller, `absoluteStrokeWidth`, round caps and joins.

| Size token | 13 | 17 | 20 | 22 | 24 | 28 | 34 | 44 |
|---|---|---|---|---|---|---|---|---|
| Use | Inline in footnote, badges | In buttons, input Clear | Row leading, input leading | Toolbar and nav (iOS) | App bar (Android), tabs | Onboarding feature glyphs | Empty-state tile glyph (in a 72 tile) | Crash and onboarding hero |

**Icon map.** Every name below was checked: SF Symbols ≤ 4.0 (works on iOS 16.4), `expo-symbols` Material list, and `lucide-react-native` 1.91. Avoid `arrow.down.circle.dotted`, `doc.questionmark`, `network.slash`, and `photo.badge.exclamationmark` (they need iOS 17+), and lucide `gif`, `github`, and `fingerprint` (they don't exist).

| Concept | SF Symbol | Material Symbol | lucide |
|---|---|---|---|
| Tab: Save | `arrow.down.circle` / `.fill` | `download` | `circle-arrow-down` |
| Tab: Library | `play.rectangle.on.rectangle` / `.fill` | `video_library` | `library` |
| Tab: Settings | `gearshape` / `.fill` | `settings` | `settings` |
| Input: link | `link` | `link` | `link` |
| Input: detected | `checkmark.circle.fill` | `check_circle` | `circle-check` |
| Input: clear | `xmark.circle.fill` | `cancel` | `circle-x` |
| Paste / clipboard | `doc.on.clipboard` | `content_paste` | `clipboard-paste` |
| Save action | `arrow.down.to.line` | `download` | `arrow-down-to-line` |
| Stop | `stop.fill` | `stop` | `square` |
| Play / pause | `play.fill` / `pause.fill` | `play_arrow` / `pause` | `play` / `pause` |
| Replay (ended) | `arrow.counterclockwise` | `replay` | `rotate-ccw` |
| Skip ±10 s | `gobackward.10` / `goforward.10` | `replay_10` / `forward_10` | `rotate-ccw` / `rotate-cw` |
| Mute / unmute | `speaker.slash.fill` / `speaker.wave.2.fill` | `volume_off` / `volume_up` | `volume-x` / `volume-2` |
| Picture in Picture | `pip.enter` | `picture_in_picture_alt` | `picture-in-picture-2` |
| Full screen | `arrow.up.left.and.arrow.down.right` | `fullscreen` | `maximize` |
| Share | `square.and.arrow.up` | `share` | `share` |
| Save to Photos | `square.and.arrow.down` | `add_to_photos` | `image-down` |
| Open in X (browser) | `arrow.up.forward.app` | `open_in_new` | `square-arrow-out-up-right` |
| Copy link | `link` | `content_copy` | `copy` |
| Delete | `trash` | `delete` | `trash-2` |
| More | `ellipsis.circle` (nav) / `ellipsis` | `more_vert` | `ellipsis-vertical` |
| Close | `xmark` | `close` | `x` |
| Undo | `arrow.uturn.backward` | `undo` | `undo-2` |
| Select / selected | `checkmark.circle` / `checkmark.circle.fill` | `radio_button_unchecked` / `check_circle` | `circle` / `circle-check` |
| List / grid view | `list.bullet` / `square.grid.2x2` | `view_list` / `grid_view` | `list` / `layout-grid` |
| Filter | `line.3.horizontal.decrease.circle` | `filter_list` | `list-filter` |
| Search | `magnifyingglass` | `search` | `search` |
| Video / GIF / photo / multiple | `film` / text badge "GIF" / `photo` / `photo.stack` | `movie` / `gif_box` / `image` / `photo_library` | `film` / text badge / `image` / `images` |
| Verified | `checkmark.seal.fill` | `verified` | `badge-check` |
| Likes / replies | `heart` / `bubble.left` | `favorite` / `chat_bubble` | `heart` / `message-circle` |
| Quoted post | `quote.bubble` | `format_quote` | `quote` |
| Sensitive | `eye.slash` | `visibility_off` | `eye-off` |
| Quality | `slider.horizontal.3` | `tune` | `sliders-horizontal` |
| Chevron right / down | `chevron.right` / `chevron.down` | `chevron_right` / `expand_more` | `chevron-right` / `chevron-down` |
| Info (inline hints) | `info.circle` | `info` | `info` |
| Offline / network | `wifi.slash` / `wifi.exclamationmark` | `wifi_off` / `signal_wifi_off` | `wifi-off` / `cloud-off` |
| Rate limited | `hourglass` | `hourglass_empty` | `hourglass` |
| Not found | `questionmark.circle` | `help` | `circle-help` |
| Unavailable / protected | `eye.slash` / `lock.fill` | `visibility_off` / `lock` | `eye-off` / `lock` |
| No media | `text.alignleft` | `notes` | `align-left` |
| Unsupported: profile / list / Space / broadcast / other | `person.crop.circle` / `list.bullet` / `mic` / `dot.radiowaves.left.and.right` / `link` | `person` / `list` / `mic` / `sensors` / `link_off` | `user-round` / `list` / `mic` / `radio-tower` / `unlink` |
| X changed | `wrench.and.screwdriver` | `build` | `wrench` |
| Download failed | `arrow.down.circle` | `downloading` | `circle-arrow-down` |
| Storage full | `externaldrive.fill.badge.exclamationmark` | `sd_card_alert` | `hard-drive` |
| Permission denied | `hand.raised` | `front_hand` | `hand` |
| Save failed | `photo.on.rectangle.angled` | `hide_image` | `image-off` |
| Unknown / crash | `exclamationmark.circle` / `exclamationmark.triangle` | `error` / `report_problem` | `circle-alert` / `triangle-alert` |
| Privacy | `lock.shield` | `privacy_tip` | `shield-check` |
| What's new | `sparkles` | `auto_awesome` | `sparkles` |
| Source code (no third-party logos) | `chevron.left.forwardslash.chevron.right` | `code` | `code-xml` |
| Licenses | `doc.text` | `description` | `file-text` |
| Storage | `internaldrive` | `storage` | `hard-drive` |

### 3.10 Layout grid

**Content column.** `columnWidth = min(windowWidth − 2 × margin, 560)`, centered. Every screen uses it except the player and preview, which are full-bleed. That covers tablets, foldables, landscape phones, and iPad Split View.

| Width class | Window | Margin | Library grid columns |
|---|---|---|---|
| Compact | < 600 | 16 (iOS ≥414 pt: 20) | 3 (column < 480) |
| Medium | 600–839 | 24 | 4 (column ≥ 480) |
| Expanded | ≥ 840 | 24, column capped at 560 | 4 |

**Vertical rhythm on Save.**
- Content starts under the large title, with the iOS 26 transparent header inset handled automatically.
- Order: SmartInput → hint row → (suggestion) → (In-progress rows) → card.
- The bottom content inset is `dockHeight + 16` while the dock is visible. This keeps the last line of the card readable above the dock.

**Safe areas.** Android is edge-to-edge: draw behind the system bars and use `useSafeAreaInsets()`. Place the Action Dock with `SafeAreaView` from `react-native-screens/experimental` (`edges={{ bottom: true }}`), which includes the native tab bar inset (NativeTabs can't be measured), plus an 8 pt gap.

---

## 4. Motion system

All motion code lives in `src/design/motion.ts`. Animations run on the UI thread (Reanimated 4 worklets). Never animate layout properties from JS on every frame.

### 4.1 Tokens

**Durations (ms):**

| Token | Value |
|---|---|
| `instant` | 100 |
| `fast` | 160 |
| `base` | 240 |
| `slow` | 360 |
| `slower` | 480 |
| `checkDraw` | 280 |
| `shimmer` | 1200 per loop |
| `chromeAutoHide` | 3000 |
| `toast` | 5000 |
| `undoToast` | 6000 (10000 while a screen reader is on) |
| `freshRing` | 400 delay + 1200 fade |

**Easings** (`Easing.bezier`):

| Token | Curve | Use |
|---|---|---|
| `standard` | (0.2, 0, 0, 1) | Most property changes |
| `enter` | (0, 0, 0, 1) | Things appearing |
| `exit` | (0.3, 0, 1, 1) | Things leaving |
| `draw` | (0.05, 0.7, 0.1, 1) | Check stroke |
| `linear` | — | Progress fill, shimmer, countdown rings, indeterminate spinners |

**Springs.** Mass is 1 for all. Settle and overshoot were simulated to 1 % of the distance.

| Name | `{ stiffness, damping }` | ζ | Settles | Overshoot | Use |
|---|---|---|---|---|---|
| `press` | 600, 40 | 0.82 | ~230 ms | 1 % | Press-in/out scale, toggles |
| `snappy` | 420, 36 | 0.88 | ~240 ms | 0.2 % | Glyph swaps, check circles, chips, stop button |
| `standard` | 260, 30 | 0.93 | ~350 ms | 0 | Layout changes, card and dock entrance, toasts, width morphs |
| `gentle` | 160, 26 | 1.03 | ~560 ms | 0 | Large surfaces, player drag settle |
| `pop` | 420, 28 | 0.68 | ~320 ms | 5 % | **Only** the success circle, once per save |

**Press feedback:**

| Element | iOS | Android |
|---|---|---|
| Capsule | scale 0.97 | ripple + scale 0.97 |
| Secondary buttons | scale 0.97 + `fillTertiary` | ripple |
| Icon buttons | scale 0.92, opacity 0.85 | ripple, borderless, radius 24 |
| Media tiles | scale 0.97 | scale 0.97 |
| Rows | Highlight `fillTertiary` (no scale) | Bounded ripple (no scale) |

All press animations use the `press` spring.

### 4.2 Choreography

Times are relative to the trigger (t0). Every sequence can be interrupted: a new state takes the current animated values as its starting point.

**A. App launch**

| t | What happens |
|---|---|
| 0 | Native splash (static glyph on `bgCanvas`, §13). JS starts. Settings load. The share intent is read. The Save screen renders its first frame behind the splash. |
| ready (≤600 ms cap) | `SplashScreen.hide()`, called from the root layout's `onLayout` once ready. iOS: `SplashScreen.setOptions({ duration: 250, fade: true })` crossfades into the finished screen. Android 12+: the system splash exits on its own (no custom animation). |
| +0 | **No content entrance animation.** The screen is already complete, so motion here would only add delay. |
| +300 | Clipboard suggestion (if any): opacity 0→1 and translateY 8→0 over `base` with `enter`. No haptic. |
| async | Recents thumbnails load with an `expo-image` 150 ms cross-dissolve. |
| First run | `/welcome` opens with `animation: 'fade'` (240 ms) right after the splash, so the first screen doesn't slide up. |

**B. Input focus and blur**

- **Focus:**
  - A 2 pt `accent` ring overlay fades in over `fast`. It is a separate absolutely positioned view, so nothing shifts.
  - The leading glyph tint goes from `textSecondary` to `accent` over `fast`.
  - The keyboard uses the system animation.
  - If the field would sit under the keyboard or header, the ScrollView scrolls it to 8 pt below the header.
  - Android only: the clipboard is checked on focus (§6.3). If there is a match, the suggestion appears with fade and translateY 4→0 over `fast`.
- **Blur:** the same animations reversed, over `fast`.

**C. Link detected (Link Lift)**

| t (ms) | Element | Change | Curve |
|---|---|---|---|
| 0 | — | Parse (<16 ms, local) | — |
| 0 | Haptic | `selectionAsync()` / `Segment_Tick` | — |
| 0–100 | Leading glyph `link` | scale 1→0.6, opacity 1→0 | `exit`, `instant` |
| 0–240 | Leading glyph `checkmark.circle.fill` (accent) | scale 0.6→1, opacity 0→1 | `snappy` |
| 0–100 | Input text | opacity 1→0 | `exit` |
| 40–280 | Chip ("Post by @NASA") | opacity 0→1, scale 0.96→1 | `snappy` |
| 0 | Keyboard | `Keyboard.dismiss()` if it is open | system |
| 50–210 | Hint row | crossfades to the check glyph + "Looks like an X post" | `fast`, `standard` |
| 16–100 | Recents block | opacity 1→0, then removed | `fast`, `exit` |
| ≤100 | Skeleton PostCard | opacity 0→1 (`base`, `enter`), translateY 12→0 and scale 0.98→1 | `standard` spring |

*Reduce Motion:* the glyph crossfades over 150 ms and the skeleton only fades over 150 ms. No translate, no scale.

**D. Resolving → ready**

| t | Element | Change |
|---|---|---|
| while resolving | Skeleton shimmer | A 40 %-wide highlight band moves left to right, `shimmer` 1200 ms, linear, looping. It pauses when off-screen or when the app is in the background. |
| while resolving | Status line in the skeleton | Timed messages (§9.2), crossfading over `fast` |
| tR | Real content layer | opacity 0→1 over `base` (`enter`) |
| tR+40 | Skeleton | opacity 1→0 over `fast` |
| tR | Card height | Animates to the real height: `LinearTransition.springify().stiffness(260).damping(30)` |
| tR+ | Media poster | `expo-image` `transition={{ duration: 200, effect: 'cross-dissolve' }}`. The skeleton block stays until the poster loads. |
| tR+60 | Action Dock | translateY 24→0 and opacity 0→1 (`standard`). The capsule label is already final. |
| tR+60 | Haptic | `impactAsync(Light)` / `Context_Click`, only if the user triggered this within the last 10 s |
| tR+60 | Accessibility | Announce "Post from NASA is ready. Video, 42 seconds." |

*Reduce Motion:* content crossfades over 150 ms and the dock fades in. No translate.

**E. Ready → downloading → saving → done (The Capsule)**

| t | Element | Change | Curve |
|---|---|---|---|
| press-in | Capsule | scale 0.97 | `press` |
| t0 (onPress) | Haptic | `impactAsync(Medium)` / `Virtual_Key` | — |
| 0–240 | Capsule background | `accent` → `capsuleTrack` | `base`, `standard` |
| 0–160 | Capsule label | "Save video" → "Starting…" (crossfade) | `fast` |
| 0–350 | Capsule width | full width → full width − 60 | `standard` |
| 60–300 | Stop button (52 pt circle, `fillSecondary`, `stop.fill` 15) | enters at the trailing edge: scale 0.6→1, opacity 0→1 | `snappy` |
| 0 → first byte | Indeterminate segment | A 30 %-wide fill slides across the track, 1200 ms, linear, looping | `linear` |
| first byte onward | Progress fill | Width eases to the latest sample: `withTiming(p, { duration: 250, easing: linear })`. Samples arrive at 4 Hz. | `linear` |
| first byte onward | Label | "41%", tabular. Two-layer text: `textPrimary` over the track, `onAccent` clipped over the fill | — |
| +200 | Details line under the capsule | "Starting…" until 1.5 s, then "12.4 of 31.0 MB · 2.1 MB/s · 9 s left", fading in over `fast` | `fast` |
| 100 % | Label | → "Saving to Photos…". Shimmer: a 30 %-wide band of `rgba(255,255,255,0.25)` over the fill, 1200 ms | `fast` + `linear` |
| 100 % | Stop button | scale 1→0.6, opacity →0. The capsule grows back to full width. | `snappy` / `standard` |
| 100 % | Details | "31.0 MB · 1080p" | — |
| saving | Minimum visible time | 350 ms, so the step never flickers past | — |
| tS (saved) | Label | opacity →0 | `instant` |
| tS → tS+300 | Capsule | Width shrinks to 52 (its height), centered. Fill crossfades `accent` → `success` over `fast`. | `standard` |
| tS+120 | Check (react-native-svg path, stroke 3.5, round caps) | strokeDashoffset from length to 0 | `checkDraw` 280, `draw` |
| tS+120 | Circle | scale 0.9→1 | `pop` |
| tS+120 | Haptic | `notificationAsync(Success)` / `Confirm` | — |
| tS+120 | Accessibility | Announce "Saved to Photos" | — |
| tS+640 → +900 | Dock | The circle moves to the leading edge and shrinks to 40 (`standard`). "Saved to Photos" and its metadata fade in and slide 8→0 from the right (`base`, `enter`). Play and Share fade in (+40 ms stagger). "Save another" fades in at the top right. | — |
| tS+640 | PostCard media | A 20 pt success badge (`checkmark.circle.fill` with a white 1.5 pt outline) fades in at the bottom right | `fast` |

*Reduce Motion:* no width morph, no draw, no pop. The capsule crossfades straight into the done layout (150 ms), and the check appears with a 150 ms fade. The haptic and announcement are unchanged.

*Multiple items:* one capsule shows overall progress. Tiles show their own rings (§6.9). The success choreography plays once, when the last item finishes.

**F. Cancel and resume**

**Stop pressed:**
1. Haptic: `impactAsync(Light)` / `Virtual_Key`.
2. The fill freezes.
3. Over `fast`, the capsule crossfades back to the ready look (`accent`, "Save video") and returns to full width (`standard`).
4. The stop button scales out.
5. Snackbar: "Download canceled" [Resume], 6 s.

**Resume:** goes back into E at the frozen percentage. There's no "Starting…" step if the paused task resumes.

**G. Errors appear and recover**

- **Inline hint:** the text crossfades over `fast`. No movement.
- **Resolve error:** the skeleton crossfades into the ErrorCard (`base`). Card height uses the `standard` spring. The leading glyph returns to `link` (`textSecondary`). Haptic per §8. The dock stays hidden.
- **Job error:**
  - The capsule's frozen fill crossfades over `fast` into the recovery capsule (`accent`), labeled "Retry", "Open Settings", "Share instead", or "Manage storage".
  - A compact ErrorCard slides in above the dock: translateY 8→0, opacity 0→1, `standard`.
- **Auto-retry countdown:** a ring around the tile glyph empties linearly over the countdown. Text "Retrying in 12 s" updates once a second. At 0 the card collapses and the skeleton (or progress) returns.
- **Recovery:** the ErrorCard fades out over `fast` while its height collapses to 0 (`standard`). The next state uses its normal entrance.

*Reduce Motion:* fades only (150 ms). The countdown shows numbers only, with a static ring.

**H. Sheets**

- Presentation and dismissal are native (form sheet). Content inside sheets has **no entrance animation**.
- Picking an option moves the check or radio (`snappy`) with `selectionAsync()`. The sheet closes **200 ms** after the pick, so the user sees the choice land.
- In "Ask every time" mode the sheet doesn't auto-close. It closes when the user taps its Save capsule.

**I. Library list insert and delete**

- **Insert (new save):** `entering={FadeIn.duration(240)}`. Siblings use `LinearTransition.springify().stiffness(260).damping(30)`. Fresh ring: a 2 pt `accent` border on the thumbnail, opacity 1→0 over 1200 ms starting 400 ms after the insert, `linear`.
- **Swipe delete:**
  - The row follows the finger.
  - Past 50 % of the row width (or a fling faster than 800 pt/s): haptic, then the row slides out to −width over 200 ms (`exit`) and its height collapses (`standard`).
  - Siblings close the gap.
  - Toast.
- **Undo:** the row's height grows back from 0 (`standard`) at its original index, and the content fades in over `fast`.
- **Bulk delete:** selected rows fade out together over `fast`, then collapse in one layout transition.
- **Search and filter changes:** `LinearTransition` + `FadeIn/FadeOut` 120 ms. No stagger.

*Reduce Motion:* Reanimated layout animations default to `ReduceMotion.System`. Inserts and removals become 150 ms fades, and siblings jump without animation.

**J. Toast and snackbar**

- **Enter:** translateY 16→0 and opacity 0→1, `standard`.
- **Exit:** opacity →0 and translateY →8, `fast`, `exit`.
- **Dismiss gestures:** iOS swipe down, Android swipe sideways.

**K. Player**

- **Open:**
  - iOS 18+: native zoom (`Link.AppleZoom` → `Link.AppleZoomTarget`).
  - Older iOS and Android: scale 0.92→1 + opacity 0→1, `base`, `enter`.
  - With `prefersCrossFadeTransitions` or Reduce Motion on: fade only.
- **Chrome:** fades in over 200 ms and out over 300 ms. Auto-hides 3 s after the last interaction while playing. It never auto-hides while paused or while VoiceOver/TalkBack is running.
- **Drag to dismiss (Android, and iOS without zoom):**
  - translateY follows the finger.
  - Scale goes 1→0.85 over 300 pt.
  - Background opacity goes 1→0.3.
  - Release past 120 pt or faster than 800 pt/s dismisses. Otherwise it springs back (`gentle`).

**L. Tabs and scroll**

All native. No custom tab transitions. The Android app bar collapse is tied to scroll offset (`useAnimatedScrollHandler`), not timed.

**M. Media selection toggle**

- **Select:** the check circle scales 0.6→1 and fills `accent` (`snappy`). The 3 pt inner `accent` border fades in over 120 ms. The unselected dim overlay fades out over 120 ms. Haptic `selectionAsync()`.
- **Deselect:** the reverse.

### 4.3 Reduce Motion summary

Read `useReducedMotion()` once, at the root, and provide it through context.

| Normally | With Reduce Motion |
|---|---|
| Translate, scale, or width morphs | 150 ms crossfade |
| Skeleton shimmer | Static `skeletonBase` (no pulse) |
| Indeterminate segment and spinners | Static ring at 25 % plus the text "Working…" |
| Check stroke draw + pop | Fade-in over 150 ms |
| GIF autoplay (cards, Library) | Poster + "GIF" badge + play glyph; tap to play |
| Player zoom or scale-in | Fade |
| Fresh ring fade | Static ring for 1.2 s, then removed |
| Toast slide | Fade |
| Progress fill easing | Value set directly; the 250 ms linear easing stays, because it is not motion through space |

Haptics and announcements are never reduced.

---

## 5. Haptics map

A single helper in `src/design/haptics.ts`, called as `haptic('saved')`:

- reads the **Settings › Haptics** switch (default on)
- throttles to one haptic per 80 ms
- does nothing while the app isn't active

Android uses `Haptics.performAndroidHapticsAsync(AndroidHaptics.X)`. On API < 30, where some constants don't exist, it falls back to:

| Android constant | Fallback |
|---|---|
| `Confirm` | `notificationAsync(Success)` |
| `Reject` | `notificationAsync(Error)` |
| `Segment_Tick`, `Toggle_*` | `selectionAsync()` |
| `Context_Click` | `impactAsync(Light)` |
| `Virtual_Key`, `Long_Press` | `impactAsync(Medium)` |

Haptics are never the only feedback for anything, because iOS silences them in Low Power Mode.

| Event | iOS | Android | Notes |
|---|---|---|---|
| Valid X link detected (paste, share, clipboard, Go) | `selectionAsync()` | `Segment_Tick` | Once per detection. Never while typing. |
| Post ready (user-initiated within 10 s) | `impactAsync(ImpactFeedbackStyle.Light)` | `Context_Click` | Not for background resolves |
| Save pressed (or auto-save starts) | `impactAsync(ImpactFeedbackStyle.Medium)` | `Virtual_Key` | |
| Stop pressed | `impactAsync(ImpactFeedbackStyle.Light)` | `Virtual_Key` | |
| Saved (job done) | `notificationAsync(NotificationFeedbackType.Success)` | `Confirm` | Once per job, in sync with the check draw |
| Partly saved (some items failed) | `notificationAsync(NotificationFeedbackType.Warning)` | `Reject` | Instead of Success |
| Error from a user action (resolve or job failure) | `notificationAsync(NotificationFeedbackType.Error)` | `Reject` | Per §8 |
| Attention (rate limited, permission denied, offline on action, invalid or not-X after paste/Go) | `notificationAsync(NotificationFeedbackType.Warning)` | `Reject` | |
| Media tile toggled | `selectionAsync()` | `Toggle_On` / `Toggle_Off` | |
| Quality or appearance option picked | `selectionAsync()` | `Segment_Tick` | |
| Settings switch toggled | none (UISwitch has its own) | `Toggle_On` / `Toggle_Off` | |
| Long-press → context menu (iOS) / select mode (Android) | none (system) | `Long_Press` | |
| Swipe-delete threshold crossed | `impactAsync(ImpactFeedbackStyle.Rigid)` | `Segment_Tick` | Once per crossing |
| Undo | `selectionAsync()` | `Segment_Tick` | |
| Scrubber drag start / reaches either end | `selectionAsync()` / `impactAsync(Light)` | `Drag_Start` / `Segment_Tick` | |
| Double-tap skip ±10 s | `impactAsync(ImpactFeedbackStyle.Soft)` | `Context_Click` | |
| Copy link / Copy details | `impactAsync(ImpactFeedbackStyle.Light)` | `Context_Click` | Paired with the toast "Link copied" / "Details copied" |
| Onboarding "Get Started" | `impactAsync(ImpactFeedbackStyle.Light)` | `Virtual_Key` | |
| Auto-retry fires, back online, toast appears, clipboard suggestion appears, scrolling, play/pause, tab switch | **none** | **none** | Things that happen without a user action stay silent |

---

## 6. Components

Every component spec below covers:
- **Anatomy** (ASCII; the outer box is the component bounds)
- **Metrics**
- **States:** default, pressed, disabled, loading, focused, error, as applicable
- **Accessibility:** label, role, hint, and announcements

Shared rules:
- Keyboard and switch-access focus always shows the 2 pt `focusRing` with a 2 pt gap.
- Disabled controls set `accessibilityState={{ disabled: true }}` and keep their size.
- Loading never changes a control's width; lock it before showing the spinner.

### 6.1 ActionDock (container)

A floating panel above the tab bar on the Save canvas. It's visible in the ready, downloading, saving, done, and job-error states. Its job is to hold the one primary action within thumb reach.

```
╭──────────────────────────────────────────────────╮  radius 34 | 36, padding 8
│ ╭──────────────────────────────────────────────╮ │
│ │            ⤓  Save video                     │ │  Capsule 52 | 56
│ ╰──────────────────────────────────────────────╯ │
╰──────────────────────────────────────────────────╯
```

- **Width:** column width. **Position:** 8 pt above the bottom safe edge (`react-native-screens/experimental` `SafeAreaView`, which includes the tab bar).
- **Material:** `<Chrome>` (§3.8), elevation 2 in light mode.
- **Height:** 68 | 72 when it holds only the capsule. In progress it grows to fit the details line: +22 = 90 | 94. In the done layout it grows to its content (≈132 | 140). All growth uses `LinearTransition` with the `standard` spring.
- **Keyboard:** when the keyboard opens on Save, the dock **hides**: it fades over `fast` and is unmounted from accessibility. It is never pushed above the keyboard; the keyboard's Go key is the action while typing.
- **Accessibility:** `accessibilityRole="toolbar"`, label "Actions". Focus order is the capsule, then any secondary controls.

### 6.2 SmartInput

```
╭────────────────────────────────────────────────────╮
│ (⚭ )  Paste an X post link             ( ⧉ Paste ) │   52 | 56
╰────────────────────────────────────────────────────╯
   ⓘ  Works with x.com and twitter.com post links       ← hint row, always reserved (18 | 16 line)
```

| Part | Spec |
|---|---|
| Container | Height 52 \| 56, `pill`, fill `surfaceCard`, 1 pt `borderInput`, elevation 1 (light). Width = column width. |
| Leading glyph | 20, inset 16, color `textSecondary` (focused: `accent`; detected: `accent` `checkmark.circle.fill`) |
| Text | `body` (17/22 \| 16/24), `textPrimary`. Placeholder "Paste an X post link" in `textSecondary`. Text starts at 46 (16 + 20 + 10). |
| TextInput props | `keyboardType="url"`, `inputMode="url"`, `autoCapitalize="none"`, `autoCorrect={false}`, `spellCheck={false}`, `textContentType="URL"` (iOS), `returnKeyType="go"`, `enterKeyHint="go"`, `submitBehavior="blurAndSubmit"`, single line, `selectionColor` = `accent` |
| Trailing, empty | **iOS:** `ClipboardPasteButton` (native UIPasteControl) with `acceptedContentTypes={['url', 'plain-text']}`, `displayMode="iconAndLabel"`, `cornerStyle="capsule"`, `backgroundColor` = `fillSecondary`, `foregroundColor` = `textPrimary`, style `{ width: 92, height: 36 }`, 8 from the edge. Hidden while the ClipboardSuggestion is showing, so there are never two paste controls. Check `isPasteButtonAvailable`; if false, show a text button "Paste" that calls `getStringAsync()` (the system may ask permission). **Android:** tonal text button `content_paste` 18 + "Paste", 36 tall, `fillSecondary`, 8 from the edge. Reads the clipboard on tap. |
| Trailing, with text | Clear: `xmark.circle.fill` 17 in `textTertiary`, 44 × 44 hit area |
| Detected chip (replaces the text) | `subheadline` 600 in `textPrimary`: "Post by @NASA". With no handle in the URL: "X post …4821" (last 4 digits of the id). After the post loads, it updates to the real handle. Tapping the chip turns it back into the full canonical URL, fully selected. Editing goes back to the typing state. |
| Hint row | 6 below the field, aligned with the text start. Glyph 13 + `footnote`. Always reserves its height, so the layout never jumps. |

**States:**

| State | Border / ring | Leading | Trailing | Hint row |
|---|---|---|---|---|
| Empty, idle | 1 pt `borderInput` | `link`, `textSecondary` | Paste | `info.circle` + "Works with x.com and twitter.com post links" (`textSecondary`) |
| Focused, empty | + 2 pt `accent` ring | `link`, `accent` | Paste | same |
| Typing | ring | `link`, `accent` | Clear | Helper text, until the user stops typing for 600 ms |
| Invalid (600 ms after typing stops, or on Go) | ring if focused, otherwise 1 pt `borderInput`. **Never red.** | `link` | Clear | `info.circle` + "Paste a post link from X. It looks like x.com/name/status/123…" |
| Not an X link | same | `link` | Clear | `info.circle` + "That's a YouTube link. X Video works with X posts only." (site named when known, §8) |
| Valid, typed (not pasted) | ring | `checkmark.circle.fill` `accent` | Clear | Check glyph + "Looks like an X post" + trailing tertiary button "Get video". Go does the same. |
| Detected (paste, share, clipboard: resolving starts automatically) | 1 pt `accent` | `checkmark.circle.fill` | Clear | Check glyph + "Looks like an X post", until ready |
| Ready, downloading, done | 1 pt `borderInput` | `checkmark.circle.fill` | Clear | Collapses to 0 height (`standard`) |
| Resolve error | 1 pt `borderInput` | `link` | Clear | Collapsed (the ErrorCard explains) |
| Disabled | Never disabled | | | |

**Accessibility:**
- **Field:** label "X post link", hint "Paste or type a link to an X post."
- **Clear:** "Clear link".
- **Chip:** role button, label "Link to a post by @NASA", hint "Double-tap to edit the link."
- **Hint row:** a polite live region (`accessibilityLiveRegion="polite"` on Android; `announceForAccessibility` on iOS). It announces only after paste or Go, never on every keystroke.
- **Hardware keyboard:** ⌘V / Ctrl+V pastes and detects; Return is Go.

### 6.3 ClipboardSuggestion

Shown under the SmartInput (12 gap) when there's a link to offer. It only shows when a link is actually available, and it never reveals clipboard contents the user didn't ask for.

**iOS** (no permission prompt; content is never read before the user taps Paste):

```
╭────────────────────────────────────────────────────╮
│ [⧉]  You copied a link                  (⧉ Paste) ✕│  56
│      Paste it to get the video                     │
╰────────────────────────────────────────────────────╯
```

- Container: 56 tall, radius `suggestion` 18, fill `accentSubtle`.
- Leading tile: 32, radius 10, `doc.on.clipboard` 17 in `accentText`.
- Text: title `subheadline` 600 `textPrimary`; subtitle `footnote` `textSecondary`.
- Paste: `ClipboardPasteButton` with `backgroundColor` = `accent`, `foregroundColor="#FFFFFF"`, `cornerStyle="capsule"`, `displayMode="iconAndLabel"`, `{ width: 92, height: 36 }`.
- Dismiss: `xmark` 13 semibold in `textSecondary`, 44 hit area.
- **When it shows:**
  - The app comes to the foreground (launch or return).
  - The setting is on.
  - `Clipboard.hasUrlAsync()` is true.
  - It isn't suppressed. Suppressed means: after a dismissal or a paste, hide it until `addClipboardListener` reports a change while the app is open. If the app was in the background, wait 30 min.
- **P1:** a 20-line local Expo module that exposes `UIPasteboard.general.changeCount` (it reads no content). With it, "never suggest the same copy twice" becomes exact.
- **Appears:** fade + rise (§4.2 A), no haptic. **Goes away:** when the user types, pastes, or dismisses it.

**Android** (the user focusing the field counts as asking):

```
╭────────────────────────────────────────────────────╮
│ [⧉]  Paste copied link                           ✕ │  64
│      x.com/NASA/status/…4821                       │
╰────────────────────────────────────────────────────╯
```

- The whole surface is a button with a ripple. Same colors as iOS. The subtitle shows the normalized short link.
- **Shows only after** all of these:
  1. The SmartInput gains focus.
  2. `hasStringAsync()` is true.
  3. `getStringAsync()` succeeds. Android 12+ shows its own "pasted" toast here, which is fine because the user asked.
  4. The local parser finds an **X post link**.
  5. That post id hasn't been offered before. Offered ids are hashed and stored; the last 50 are kept.
- Clipboard text that isn't an X link is never shown or kept.

**Accessibility:**
- **iOS:** container label "You copied a link. Use the Paste button to get the video." Dismiss: "Dismiss suggestion".
- **Android:** label "Paste copied link to a post by @NASA", hint "Pastes the link and gets the video."

### 6.4 Capsule (primary button) and its progress form

```
Ready      ╭──────────────────────────────────────────────╮
           │              ⤓  Save video                   │  accent / onAccent
           ╰──────────────────────────────────────────────╯
Progress   ╭────────────────────────────────────────╮ ╭────╮
           │██████████████████ 41%                  │ │ ■  │   track + fill, stop 52
           ╰────────────────────────────────────────╯ ╰────╯
           12.4 of 31.0 MB · 2.1 MB/s · 9 s left             ← details, footnote, centered
Saving     ╭──────────────────────────────────────────────╮
           │░▒▓ Saving to Photos… (shimmer) ▓▒░           │
           ╰──────────────────────────────────────────────╯
Saved      (✓)  → moves into the done layout (§6.13)
```

| Property | iOS | Android |
|---|---|---|
| Height | 52 (min, grows with text) | 56 |
| Radius | pill | pill |
| Horizontal padding | 24 | 24 |
| Label | `buttonLarge` 17/22 600 | 16/24 500 +0.15 |
| Leading glyph | `arrow.down.to.line` 17, semibold, 6 gap | `download` 18, 8 gap |
| Fill / label | `accent` / `onAccent` | same |
| Pressed | `accentPressed`, scale 0.97 | ripple `rippleOnAccent`, scale 0.97 |
| Disabled | `fillSecondary` / `textDisabled`, no glyph | same |
| Focus | `focusRing` around the capsule | same |

**Labels** (from PRODUCT.md D, in `en.ts`):
- one item: "Save video", "Save GIF", "Save photo"
- several items of one type: "Save 2 videos", "Save 3 photos", "Save 2 GIFs"
- mixed types: "Save 3 items"
- nothing selected: "Select something to save" (disabled)

**Recovery labels** (job errors): "Retry", "Open Settings", "Share instead", "Manage storage", "Resume".

**Progress form:**
- **Track:** `capsuleTrack`.
- **Fill:** `accent`, a rectangle clipped by the capsule shape (`overflow: 'hidden'`). Fill width = `p × trackWidth`.
- **Label:** two layers so it reads on both fill and track. Layer A: `textPrimary` "41%" centered over the whole capsule. Layer B: the same text in `onAccent`, inside the fill's clip container, positioned at the same absolute x. No MaskedView needed.
- **Stop button:** a separate 52 | 56 circle, `fillSecondary`, glyph `stop.fill` 15 in `textPrimary`, 8 gap from the capsule.
- **Indeterminate** (before the first byte, or total size unknown): a 30 %-wide fill segment slides across the track, 1200 ms, linear.

**Accessibility:**
- **Ready:** role button, label = the visible label, hint "Saves to Photos." When Photos saving is off: "Saves to your Library."
- **Progress:** role `progressbar`, `accessibilityValue={{ min: 0, max: 100, now: 41, text: '41 percent, 9 seconds left' }}`, label "Downloading video".
- **Stop:** role button, label "Stop download", hint "You can resume for a few minutes."
- **Announcements:** at 25, 50, and 75 %, then "Saving to Photos", then "Saved to Photos". Polite, at most one every 3 s.

### 6.5 Buttons: secondary, tertiary, destructive

| Variant | iOS | Android | Colors |
|---|---|---|---|
| Secondary | 44 tall, pill, padding 16, `buttonSmall` 15/20 600, glyph 17 | 48 tall, pill, padding 24, 14/20 500 +0.1, glyph 18 | `fillSecondary` / `textPrimary`; pressed `fillTertiary` (iOS) or ripple |
| Tertiary (text) | 44 hit area, no fill, 17/22 400 (`accentText`); in-line links 15/20 600 | 48 hit area, 14/20 500 | `accentText`; pressed opacity 0.6 (iOS) or ripple |
| Destructive, in a menu or row | text `danger`, `trash` glyph | text `danger` | — |
| Destructive, confirm | System `Alert.alert` with `style: 'destructive'` (red system button on iOS, `dangerFill` text button on Android) | | — |
| Secondary on glass | 44, `rgba(120,120,128,0.24)` fill over glass, `textPrimary` | 48, `fillSecondary` | — |

**States:**
- **Loading:** the label is replaced by a centered `ActivityIndicator size="small"` in the label color. Width is locked and the button stays focusable, with `accessibilityState={{ busy: true }}`.
- **Disabled:** label `textDisabled`, fill unchanged.

### 6.6 IconButton

| Variant | Visual | Hit area | Glyph | Material |
|---|---|---|---|---|
| Plain (headers, rows) | none | 44 \| 48 | 22 \| 24, `textPrimary` or `accentText` | — |
| Filled (on cards) | 36 circle `fillSecondary` | 44 \| 48 | 17 semibold, `textPrimary` | — |
| Glass (over media) | 44 circle | 44 | 20, white | `GlassView` `clear` / BlurView `systemUltraThinMaterialDark` / `rgba(0,0,0,0.45)` |
| Glass, large (player play/pause) | 72 circle | 72 | 30, white | same |

- **States:** pressed (scale 0.92 + opacity 0.85 on iOS; borderless ripple radius 24 on Android), disabled (glyph opacity 0.38), toggled (glyph swap: mute ⇄ unmute, play ⇄ pause), focus ring.
- **Accessibility:** every icon button has a label ("Close", "More actions", "Mute", "Unmute", "Play", "Pause", "Skip back 10 seconds", "Skip forward 10 seconds", "Picture in Picture", "Full screen", "Share"). On iOS, set `accessibilityShowsLargeContentViewer` and `accessibilityLargeContentTitle` on every icon-only button, so a long-press at large text sizes shows the label.

### 6.7 PostCard

Media comes **first**, edge to edge. Who posted it and what it says come second.

```
╭────────────────────────────────────────────────────╮ radius 24 | 20
│┌──────────────────────────────────────────────────┐│
││                                                  ││ Media (hero or grid, §6.8)
││                     (  ▷  )                      ││
││ 0:42                                     (◁×)    ││
│└──────────────────────────────────────────────────┘│
│  ❝ Video from @SpaceX's quoted post                │ only if the media comes from a quoted post
│  (◉)  NASA ✓                                  (⋯)  │ author row
│       @NASA · Dec 12, 2026                         │
│  Watch the moment Artemis II's crew lifts off from │ text ≤ 3 lines
│  Launch Complex 39B on the first crewed flight…    │
│  Show more                                         │
│  ♡ 12.4K    ◯ 1,024                                │ stats
│ ────────────────────────────────────────────────── │
│  Quality                       1080p · ~24 MB   › │ quality row (videos only)
╰────────────────────────────────────────────────────╯
```

| Part | Spec |
|---|---|
| Card | `surfaceCard`, radius `card`, elevation 1, `overflow: 'hidden'`, full column width |
| Quoted source | Height 32, padding 16, `quote.bubble` 13 + `footnote` `textSecondary` "Video from @SpaceX's quoted post" (also "GIF from…", "Photo from…", "Media from…") |
| Author row | Padding 16 horizontal, 14 top. Avatar 40: circle for people; rounded square (radius 10) when X marks the avatar square (organizations). Loaded as `_400x400` from `pbs.twimg.com`, `expo-image` `cachePolicy="memory-disk"`, placeholder `skeletonBase`. Gap 12. Name: `headline`, 1 line, tail-truncated. Badge 16 after a 4 gap. Line 2: `subheadline` `textSecondary` "@NASA · Dec 12, 2026"; the year is dropped for the current year. Trailing More button (Plain IconButton, `ellipsis`) opens a menu: "Open in X", "Copy link", "Share link". |
| Verification badge | `checkmark.seal.fill` \| `verified`, 16. Color by type: `verifiedBlue`, `verifiedGold`, `verifiedGray`. iOS `type="palette"` with `colors={[white, badgeColor]}`. |
| Text | `body`, `textPrimary`, at most 3 lines. If it overflows (`onTextLayout`), a "Show more" tertiary button (`subheadline` 600, `accentText`) expands it inline (`LinearTransition`, `standard`). Mentions, hashtags, and links show as **plain text**; t.co links show their display URL. Nothing in the text is a link. `writingDirection` comes from the post language. |
| Stats | `footnote` `textSecondary`, glyph 13, gap 16. Compact numbers from 10,000 up ("12.4K"). Likes and replies only. Hidden when missing. |
| Quality row | Videos only. Separator inset 16. Row 48: "Quality" in `body` `textPrimary`. Value in `body` `textSecondary`, tabular: "1080p · ~24 MB". Then `chevron.right` 13 \| `chevron_right` 24 in `textTertiary`. Opens `/quality`. With several videos: "Best for each" / "Data saver for each" / "Mixed". With "Ask every time": "Ask when saving". |
| Sensitive media | The media slot shows the poster with `blurRadius={40}`, a `rgba(0,0,0,0.35)` scrim, and centered `eye.slash` 22 white + "This post may contain sensitive media" (`subheadline` 600, white, 2 lines max) + a glass secondary button "Show". Once revealed, it stays revealed for this post. Saving works either way. |

**Variants:**
- media type: video, GIF, photo, or several (grid)
- quoted
- sensitive
- no text (the text block is left out)
- long text
- right-to-left text

**States:**
- **Skeleton:** §6.17.
- **Ready.**
- **In job:** the tiles show per-item rings; the card itself doesn't change.
- **Saved:** success badge on the media.
- **Job error:** the card stays and a compact ErrorCard appears below it.

**Accessibility:**
- **Media:** label "Video, 42 seconds" / "GIF" / "Photo". In a grid: "Video 2 of 3, 18 seconds".
- **Author row:** one element (`accessible`), label "NASA, verified account, @NASA, December 12, 2026". The More button is a separate element.
- **Stats:** one element, "12,400 likes, 1,024 replies".
- **Quality row:** role button, label "Quality, 1080p, about 24 megabytes", hint "Choose a different quality."

### 6.8 Media hero, grid, and carousel

**Hero (one item):**
- **Aspect:** `a = clamp(width / height, 4/5, 16/9)`. If the true aspect is inside that range, the media fills the slot (`contentFit="cover"`, which is an exact fit). If it's outside, the media sits `contain` on a **blurred, 30 %-darkened copy of its own poster**, so there are no gray bars.
- **Height:** `min(columnWidth / a, 0.55 × windowHeight)`.
- **Video:** poster, a center glass play button (56, `play.fill` 24), and a duration badge at the bottom left. Tapping play runs an **inline preview** of the smallest variant: `VideoView` with `nativeControls={false}`, starting **muted**, with a glass mute toggle (44) at the bottom right and a 2 pt `accent` progress hairline along the bottom edge. Tapping the video pauses and resumes it. The preview stops when the card leaves the screen or the download starts.
- **GIF:** autoplays muted and on loop (`player.loop = true`), with a "GIF" badge. With Reduce Motion it shows the poster, the badge, and a play glyph; tap to play.
- **Photo:** `expo-image` of `?name=large` from `pbs.twimg.com`, no badge.

**Grid (2–4 items), overall 16:9, 2 pt gutters, top corners match the card radius:**

```
2 items           3 items               4 items
┌──────┬──────┐   ┌──────┬──────┐       ┌──────┬──────┐
│      │      │   │      │  2   │       │  1   │  2   │
│  1   │  2   │   │  1   ├──────┤       ├──────┼──────┤
│      │      │   │      │  3   │       │  3   │  4   │
└──────┴──────┘   └──────┴──────┘       └──────┴──────┘
```

Each tile is a `MediaTile` (§6.9). Tap toggles selection. Long-press opens `/preview` at that index.

**Carousel (the `/preview` modal):**
- Horizontal paging `FlatList` over the post's media, full-bleed on black, with the player chrome from §6.20.
- Page dots: 6 pt, white at 100 % (current) or 40 %, 8 apart, 16 above the controls.
- The top bar shows "2 of 3" (`subheadline` 600, white) and a "Selected" toggle (`checkmark.circle.fill` or `circle`), kept in sync with the card.
- Accessibility: each page is labeled "Video 2 of 3". The pager uses `accessibilityRole="adjustable"` to move between pages.

### 6.9 MediaTile

```
┌────────────────────────────┐
│                       (✓)  │  selection check 24, inset 8 (hit 44)
│                            │
│         (progress)         │  per-item state ring 36 (during job)
│ ▷ 0:42                     │  badge: 22 tall, radius 6, padding 6, mediaBadge, caption2 white
└────────────────────────────┘
```

| State | Visual |
|---|---|
| Selected (the default) | Check circle filled `accent` with a white 1.5 pt outline and a white `checkmark` 12 bold. 3 pt inner `accent` border. |
| Not selected | Empty circle: 1.5 pt white outline + `rgba(0,0,0,0.25)` fill. Tile dimmed with `rgba(255,255,255,0.35)` (light) or `rgba(0,0,0,0.45)` (dark). |
| Pressed | Scale 0.97 |
| Poster loading | `skeletonBase` |
| Queued (in a job) | Center 36 glass circle with a track-only ring + `hourglass` 13 white |
| Downloading | Center 36 glass circle: ring track `rgba(255,255,255,0.35)`, progress `#FFFFFF`, stroke 3, round caps, starting at 12 o'clock and going clockwise |
| Saving | Same circle with an indeterminate 25 % arc turning every 1 s (Reduce Motion: static arc) |
| Done | `checkmark.circle.fill` 28 in `success` with a white outline |
| Failed | 36 circle `rgba(0,0,0,0.6)` + `exclamationmark.circle` 20 white. Tap retries that item. |
| GIF | "GIF" text badge. Photos have no badge. Videos show their duration ("0:42", "1:05:12"). |

During a job, tapping a tile does nothing, except on failed tiles.

**Accessibility:**
- `accessibilityRole="checkbox"` with `accessibilityState={{ checked }}`.
- Label "Video 1 of 3, 42 seconds". Hint "Double-tap to include or exclude. Long-press to preview."
- `accessibilityActions` adds `{ name: 'longpress', label: 'Preview' }`.
- During a job, the label adds "downloading, 41 percent" / "saved" / "failed, double-tap to retry".

### 6.10 QualityPicker (the `/quality` sheet)

```
                 ───                         grabber (iOS)
  Quality                                     title2 (sheet title, in content)
  ╭──────────────────────────────────────────╮
  │ 1080p        ~24 MB    [Best]        ✓   │  56 rows
  │ 720p         ~12 MB                      │
  │ 480p         ~5.1 MB                     │
  │ 360p         ~2.3 MB   [Data saver]      │
  ╰──────────────────────────────────────────╯
  Sizes are estimates.                          footnote, textSecondary
  ( ⤓ Save video · 1080p )                      only in "Ask every time" mode
```

- **Rows:** 56 tall.
  - Resolution: `body` 600, tabular.
  - Size: `body` `textSecondary`, tabular, right-aligned in a 72-wide column.
  - Tag: 22 tall, radius `xs`, padding 8, `caption1` 600. "Best" uses `accentSubtle` / `accentText`. "Data saver" uses `fillSecondary` / `textSecondary`.
  - Selected mark: iOS trailing `checkmark` 17 semibold in `accentText`. Android: a leading 20 dp radio button, `accent` when selected.
  - Layout: iOS inset grouped (radius `group`). Android full-bleed rows with 16 padding.
- **Several videos:** one section per video, headed "Video 1 · 0:42" (`footnote` `textSecondary`).
- **Resolution label:** taken from the short side (1280×720 → "720p"; 1080×1350 → "1080p"). If two variants get the same label, keep the one with the higher bitrate unless their sizes differ by 10 % or more; in that case keep both.
- **Size:** bitrate × duration ÷ 8, formatted per §9.4 with a "~" prefix. If the size is unknown: "Size unknown".
- **Behavior:** picking a row applies it and closes the sheet after 200 ms. In "Ask every time" mode the sheet has a footer Capsule "Save video · 1080p" and stays open until that's tapped. Android draws its own 32 × 4 drag handle (radius 2, `textTertiary` at 40 %) and puts the title in content.
- **Accessibility:** rows use `accessibilityRole="radio"` with `checked`. Label "1080p, about 24 megabytes, best quality". On pick, announce "1080p selected".

### 6.11 Progress primitives

| Primitive | Sizes | Track | Fill | Use |
|---|---|---|---|---|
| Capsule | 52 \| 56 | `capsuleTrack` | `accent` | Primary job progress (§6.4) |
| Bar | 4 tall, radius 2 | `fillSecondary` | `accent` | JobRow, Library re-download, multi-item detail |
| Ring | 20 / 28 / 36, stroke 2.5 / 3 / 3 | `fillSecondary` on surfaces, `rgba(255,255,255,0.35)` on media | `accent` on surfaces, `#FFFFFF` on media | Tiles, JobRow, BottomAccessory |
| Indeterminate | — | — | 30 % segment (bar or capsule) / 25 % arc (ring), 1 s or 1.2 s linear | Unknown progress |

Draw rings with `react-native-svg` `Circle` and `strokeDasharray` / `strokeDashoffset`. Animate them with Reanimated `useAnimatedProps`.

Number formats are in §9.4. Every progress primitive has `accessibilityRole="progressbar"` and an `accessibilityValue`.

### 6.12 DownloadCard (several items) and JobRow

**On the canvas (several items):**
- The PostCard grid tiles show per-item state (§6.9).
- The dock capsule shows the **overall** percentage. Overall = bytes done across items ÷ estimated total, where the estimate is bitrate × duration for videos and the HEAD or `Content-Length` once known.
- Details line: "Item 2 of 3 · 18.2 of 40.5 MB · 3.1 MB/s · 7 s left".
- When the job ends:
  - All saved: success.
  - Some failed: done layout with a warning-style title "Saved 2 of 3 items" and secondary actions "Retry 1 item" and "Play".
  - All failed: a job ErrorCard.

**JobRow** (In-progress list on Save, under the input, and at the top of Library):

```
┌──────────────────────────────────────────────────────┐
│ ┌────┐  3 items from @NASA                    ( ◔ ■ )│  64 tall
│ │ th │  ███████████████░░░░░░░░  64% · 7 s left     │
│ └────┘                                               │
└──────────────────────────────────────────────────────┘
```

- **Layout:** thumb 44 (radius 10). Title `subheadline` 600: "Video from @NASA" / "3 items from @NASA". 4 pt bar. Meta `footnote` `textSecondary`, tabular. Trailing: a 28 ring with `stop.fill` 9 in the center, which stops the job (44 hit area).
- **Meta text by state:**

  | State | Meta |
  |---|---|
  | Queued | "Waiting…" |
  | Downloading | "64% · 7 s left" |
  | Waiting for network | "Waiting for connection" |
  | Paused (canceled with resume available) | "Paused · Resume", with a tertiary "Resume" button replacing the ring |
  | Saving | "Saving to Photos…" |
  | Failed | "Couldn't finish · Retry", with a tertiary "Retry" button replacing the ring |
  | Done | `checkmark.circle.fill` `success` + "Saved". The row removes itself after 2 s (fade + collapse). |

- **Tapping the row** brings the job back to the canvas (Library rows switch to the Save tab).
- **Accessibility:** label "Saving 3 items from @NASA, 64 percent, 7 seconds left". Custom actions "Stop" / "Resume" / "Retry" and "Show".

### 6.13 SuccessRow (the done layout, in the dock)

```
╭────────────────────────────────────────────────────╮
│ (✓)  Saved to Photos                 Save another  │  circle 40, headline; tertiary top right
│      Video · 1080p · 24.1 MB                       │  footnote, tabular
│ ╭───────────────────────╮ ╭──────────────────────╮ │
│ │ ▷  Play               │ │ ⇪  Share             │ │  secondary 44 | 48, equal widths, 8 gap
│ ╰───────────────────────╯ ╰──────────────────────╯ │
╰────────────────────────────────────────────────────╯
```

| Variant | Title | Meta | Buttons |
|---|---|---|---|
| One item, Photos on | "Saved to Photos" | "Video · 1080p · 24.1 MB" / "GIF · 3.2 MB" / "Photo · 2.1 MB" | Play · Share |
| One item, Photos off | "Saved to Library" | same | Play · Save to Photos |
| Several, Photos on | "Saved 3 items to Photos" | "3 items · 48.2 MB" | Open Library · Share (shares the first item; the label reads "Share first") |
| Some failed | "Saved 2 of 3 items" (`warning` glyph instead of the check) | "1 item couldn't be saved" | Retry 1 item · Open Library |
| First-ever save, started by paste (one time only) | same + a `footnote` line under the buttons: "Next time, share straight from X. It's one tap." with a tertiary "Show me" (opens `/share-tips`) | | |

- **Visual:** check circle 40 in `success` with the `onSuccess` glyph. "Save another" is a tertiary button (`accentText`, `subheadline` 600) that resets the canvas to idle and, on iOS, brings back the paste control. Play opens `/player/[id]`. Share calls `Sharing.shareAsync(fileUri, { mimeType, UTI })`.
- **Accessibility:** announce "Saved to Photos. Video, 1080p, 24.1 megabytes." Don't move focus.

### 6.14 ErrorCard

**Tones:**
- **Neutral:** `fillSecondary` tile with a `textSecondary` glyph. For facts about the post or link.
- **Attention:** `warningSubtle` tile with a `warning` glyph. For conditions that need something done.

No error ever uses danger red; red is only for destructive actions.

**(a) Inline hint.** Lives in the SmartInput hint row (§6.2).

**(b) Resolve ErrorCard.** Replaces the PostCard; the dock is hidden, so this card holds the one primary action.

```
╭────────────────────────────────────────────────────╮ radius 24 | 20, padding 20
│ ┌────┐                                              │
│ │ ⧗ │  X needs a short break                        │ tile 44 (radius 12), title3
│ └────┘  Too many requests right now. We'll try     │ callout, textSecondary
│         again automatically.                        │
│                                                     │
│ ╭─────────────────────────────────────────────────╮ │
│ │                Retry now                        │ │ Capsule (primary)
│ ╰─────────────────────────────────────────────────╯ │
│            Retrying in 12 s                         │ footnote, tabular (auto-retry only)
│            Try another link                         │ tertiary (secondary action)
│            Details                                  │ tertiary, footnote; technical codes only
╰────────────────────────────────────────────────────╯
```

- **Metrics:** tile 44, radius 12, glyph 22 (hierarchical). Title `title3`. Body `callout` `textSecondary`. Gaps: tile → title 12, title → body 4, body → actions 20, between actions 4.
- **"Details"** appears only for `network`, `x_changed`, `download_failed`, `save_failed`, and `unknown`. It opens `/error-details?code=&ref=`.

**(c) Job ErrorCard (compact).** Sits under the PostCard. The recovery action is in the dock capsule.

```
╭────────────────────────────────────────────────────╮ radius 24 | 20, padding 16
│ [⤓]  Couldn't finish the download                   │ tile 32 (radius 10), headline
│      The connection dropped at 64%. Retry picks up   │ subheadline, textSecondary
│      where it stopped.                    Details   │ tertiary (when applicable)
╰────────────────────────────────────────────────────╯
```

**(d) Error-details sheet** (`/error-details`):
- Title "Error details".
- A monospace block (`Menlo` \| `monospace`, 13/18, `fillSecondary`, radius 12, padding 12, selectable) containing: code, a short message, app version, OS version, a timestamp, and the post id. **No URLs with query strings and no clipboard contents.**
- Actions: "Copy details" (Capsule) and "Report on GitHub" (tertiary).
- The GitHub link opens `https://github.com/<repo>/issues/new?title=<code>`. The body is **never** prefilled with anything the user didn't see in this sheet.

**Accessibility:**
- The card is a group. Its title has `accessibilityRole="header"`.
- On appear, announce "title. body": assertive when it follows a user action, polite for background updates.
- The countdown is announced only when it starts ("Retrying in 30 seconds") and at 0 ("Retrying now").

### 6.15 OfflinePill and banners

```
               ╭──────────────────────╮
               │ ⌀ You're offline     │   32 tall, pill, padding 12, glass (§3.8)
               ╰──────────────────────╯
```

- **Position:** centered under the header (sticky over the content), 8 below it. Only on Save and Library.
- **Content:** `wifi.slash` 13 + `footnote` 600 in `textPrimary`.
- **Appears** 1 s after `useNetworkState()` reports `isConnected === false` (or `isInternetReachable === false` on Android). The delay avoids flicker. Motion: slide 8 + fade, `base`.
- **On reconnect:** the glyph changes to `checkmark.circle.fill` (`success`) and the text to "Back online" for 1.5 s, then it fades out over `fast`.
- **Accessibility:** announce "You're offline" and "Back online" (polite).

### 6.16 Toast and snackbar

**iOS toast:**

```
     ╭───────────────────────────────────────────────╮
     │ (✓)  Deleted from Library              Undo   │   52 min, pill, glass, max width 420
     ╰───────────────────────────────────────────────╯
```

- 16 side margins, 8 above the dock or tab-bar safe edge.
- Leading glyph 17 (optional). Text `subheadline` 600 in `textPrimary`, up to 2 lines.
- Action: `headline` 600 in `accentOnGlass`, 44 hit area.
- Swipe down to dismiss.

**Android snackbar (Material 3):**
- 48 tall (one line) or 68 (two lines), radius 4, inverse surface (`#2E2E33` in light theme, `#E6E6EA` in dark).
- Text 14/20 in `textInverse`. Action 14/20 500 in `inversePrimary`.
- 16 side margins, 8 above the dock or nav bar, elevation 3. Swipe sideways to dismiss.

**Shared behavior:**
- One toast at a time. A new one replaces the old and commits the old one's undo.
- Visible for 5 s, 6 s with an action, 10 s while a screen reader is on.
- The timer pauses while the toast is touched or focused.

**Accessibility:** announce politely ("Deleted from Library. Undo available."). The action is focusable. Library rows also offer an "Undo delete" custom action while the toast is visible.

### 6.17 Skeletons

- **PostCard skeleton:** follows the ready layout.
  - Media block 16:9, or matching the `/video/n` and `/photo/n` hint if there is one.
  - Avatar circle 40.
  - Name bar 120 × 14 and handle bar 90 × 12.
  - Three text bars at 100 %, 92 %, and 60 % width, 12 tall, radius 6, 8 apart.
  - Quality bar 40 % × 12.
  - Inside the media block, at the bottom left: a small `ActivityIndicator` (13) and a status line (`footnote` `textSecondary`, §9.2).
- **Color:** blocks use `skeletonBase`. The shimmer is an `expo-linear-gradient` band (transparent → `skeletonHighlight` → transparent, 40 % width) inside an `Animated.View` that translates from −100 % to +100 % over 1200 ms, linear. Reduce Motion: no band.
- **Accessibility:** the container has label "Loading post" with `accessibilityState={{ busy: true }}`. The bars are hidden from assistive tech.

### 6.18 EmptyState

```
                 ┌──────────┐
                 │   ▷▭     │      tile 72, radius 20, fillSecondary; glyph 34 hierarchical
                 └──────────┘
              Nothing saved yet            title2
     Videos and GIFs you save show up      callout, textSecondary, centered, max width 320
     here, ready to watch offline.

     (⇪) Share from X                      feature rows: glyph 20 accentText + subheadline
     (⧉) Or paste a link

     ╭──────────────────────────────╮
     │         Paste a link          │     Capsule (switches to Save and focuses the input)
     ╰──────────────────────────────╯
           How to share from X              tertiary → /share-tips
```

| Variant | Glyph | Title | Body | Actions |
|---|---|---|---|---|
| Library empty | `play.rectangle.on.rectangle` | "Nothing saved yet" | "Videos and GIFs you save show up here, ready to watch offline." | Paste a link · How to share from X |
| Search, no results | `magnifyingglass` | "No results for “moon”" | "Try a name, an @handle, or words from the post." | — |
| Filter empty | `film` / `photo` / text "GIF" | "No GIFs yet" / "No videos yet" / "No photos yet" | "Saved GIFs show up here." | "Show all" (tertiary) |

Accessibility: the tile is hidden from assistive tech, and the title is a header.

### 6.19 LibraryRow and LibraryTile

**List row:**

```
┌─────────────────────────────────────────────────────────────┐
│ ┌────────┐  NASA ✓                                  Dec 12  │  min 84
│ │ thumb  │  Watch the moment Artemis II's crew lifts off…   │
│ │   0:42 │  Video · 1080p · 24.1 MB                         │
│ └────────┘                                                  │
└─────────────────────────────────────────────────────────────┘
   separator inset 92 (iOS only)
```

| Part | Spec |
|---|---|
| Row | Min 84, padding 10 vertical / 16 horizontal |
| Thumb | 64 × 64, radius `sm`, `contentFit="cover"`. `recyclingKey` = item id. Badge: duration at the bottom right (`caption2`, 16 tall, radius 4, padding 4, `mediaBadge`) or "GIF" |
| Line 1 | Name in `headline`, 1 line, + badge 14. Trailing date in `footnote` `textSecondary`, tabular ("Dec 12", "2h ago" under 24 h) |
| Line 2 | Post text, 1 line, `subheadline` `textSecondary`. When there's no text: "Video from @NASA" |
| Line 3 | `footnote` `textSecondary`, tabular: "Video · 1080p · 24.1 MB" (+ " · 2 of 3" when it came from a post with several items) |
| Pressed | iOS `fillTertiary` highlight; Android ripple |
| Fresh | 2 pt `accent` ring on the thumb, fading (§4.2 I) |
| Selected (select mode) | iOS: a 24 check circle slides in at the leading edge and the content shifts 40 (`standard`). Android: the thumb shows a check overlay and the row background becomes `accentSubtle`. |
| File removed | Thumb dimmed to 50 % with a center `arrow.down.circle` 20 white. Line 3: "File removed · Tap to download again". Tapping it re-downloads in place with the bar and percentage. |
| Re-downloading | Line 3 becomes a 4 pt bar + "41% · 9 s left" |
| No longer available | Line 3: "No longer available on X". Tapping shows the matching §8 message as a toast. The menu still has Delete. |

**Grid tile:** square, no radius, 2 pt gutters (Photos-style).
- Duration badge at the bottom right. "GIF" badge at the bottom left.
- Select mode: a 24 check at the top right.
- File removed: tile dimmed to 50 % with a center `arrow.down.circle`.
- Fresh: an inset 2 pt `accent` ring.

**Actions** (identical on both platforms): Play (tap) · Share · Save to Photos · Open in X · Copy link · Delete.
- **iOS:**
  - Long-press: `Link.Preview` of `/player/[id]` + `Link.Menu` with `Link.MenuAction`: "Share" `square.and.arrow.up`, "Save to Photos" `square.and.arrow.down`, "Open in X" `arrow.up.forward.app`, "Copy Link" `link`, "Delete from Library" `trash` (`destructive`). With a preview, the zoom target must be a modal, which `/player` is.
  - Swipe left: a red "Delete" action; a full swipe deletes.
- **Android:**
  - Trailing ⋮ (`more_vert` 24, 48 hit area) opens `MenuView` from `@expo/ui/community/menu`, with the same items in the same order and Delete in `danger`.
  - Long-press enters select mode with this item selected.
  - Swipe left to delete works too (`ReanimatedSwipeable`).

**Accessibility:**
- Row label: "NASA, verified. Watch the moment Artemis II's crew lifts off. Video, 42 seconds, 1080p, 24.1 megabytes. Saved December 12."
- Hint: "Double-tap to play."
- `accessibilityActions` lists Share, Save to Photos, Open in X, Copy link, Delete. Assistive-tech users never need swipes or long-presses.

### 6.20 PlayerChrome

```
┌────────────────────────────────────────────────────┐ black
│ (×)   NASA ✓ · Dec 12                         (⋯)  │ top bar: glass 44, title subheadline 600 white
│                                                    │ top scrim 120
│                                                    │
│                 ( «« )  (  ▷  )  ( »» )             │ 44 / 72 / 44 glass; skip only if ≥ 60 s
│                                                    │
│ 0:12 ━━━━━━━━━━━━●──────────────────────── −0:30   │ scrubber (44 hit area, 4 pt track)
│ (◁×)                          (⧉) (AirPlay) (⇪)    │ bottom row: 44 glass, GlassContainer spacing 8
└────────────────────────────────────────────────────┘ bottom scrim 200 + safe area
```

| Part | Spec |
|---|---|
| Video | `VideoView` with `nativeControls={false}`, `contentFit="contain"`, `allowsPictureInPicture` (iOS; needs the `expo-video` plugin `supportsPictureInPicture: true`). `player.timeUpdateEventInterval = 0.25`. Android: `surfaceType="textureView"` only if a SurfaceView layering problem shows up. |
| Top bar | Close `xmark` (left). Title "NASA" + badge + " · Dec 12" (`subheadline` 600, white, 1 line). More `ellipsis` opens a menu: "Save to Photos", "Open in X", "Copy link", "Delete from Library" (destructive). |
| Center | Play/pause 72 glass (`play.fill` / `pause.fill` 30). When the video ends: `arrow.counterclockwise` with label "Replay". ±10 s buttons (44) only when the duration is at least 60 s. |
| Scrubber | Track `rgba(255,255,255,0.35)` 4 pt (6 while dragging). Played part `#FFFFFF`. Thumb 14 white (20 while dragging). Times: `caption1` 600, white, tabular; elapsed on the left, "−remaining" on the right. While dragging, a time bubble (`title3`, tabular, glass) sits 12 above the thumb, and `player.currentTime` follows the finger (throttled to 30 Hz). |
| Bottom row | Mute toggle (left). On the right: PiP (`pip.enter`, iOS), `VideoAirPlayButton` (iOS, `tint="#FFFFFF"`), Full screen (`arrow.up.left.and.arrow.down.right` \| `fullscreen`: `enterFullscreen()`, the native player handles rotation), Share. |
| Gestures | Single tap toggles the chrome. Double-tap the left or right third skips ±10 s, with a "−10" or "+10" bubble that fades out over 600 ms (only for videos ≥30 s). Swipe down dismisses (§4.2 K). |
| GIF | Loops, muted, no scrubber, no mute, no skip. A "GIF" badge sits centered in the top bar. |
| Photo | `expo-image` `contentFit="contain"`. Pinch zooms 1–4×. Double-tap toggles 1× ⇄ 2.5× around the tap point. Pan works when zoomed. Built with GH3 `usePinchGesture`, `useTapGesture`, and `usePanGesture` composed through `useSimultaneousGestures`. No scrubber. |
| Visibility | Fades in 200 ms and out 300 ms. Hides automatically after 3 s while playing. Never hides while paused or while a screen reader is on. The iOS status bar hides along with the chrome. |

**Accessibility:**
- The video region is labeled "Video from NASA".
- The scrubber has `accessibilityRole="adjustable"`, increment/decrement of 5 s, and value "12 seconds of 42 seconds".
- The play/pause label tracks its state.
- Focus order: Close, title, More, play/pause, skip buttons, scrubber, mute, PiP, AirPlay, full screen, share.

### 6.21 Settings rows and sections

| Part | iOS (inset grouped, on `bgCanvas`) | Android (full-bleed, on `bgCanvas`) |
|---|---|---|
| Section header | `footnote` `textSecondary`, sentence case, padding 16 horizontal / 6 bottom, 24 above the section | 14/20 500 `accentText`, padding 16, 24 top / 8 bottom |
| Row | min 44 (one line) or 60 (with subtitle). Padding 16. Title `body`. Subtitle `footnote` `textSecondary`. | min 56 (one line) or 72 (two lines). Padding 16 horizontal. Title 16/24 `textPrimary`. Subtitle 14/20 `textSecondary`. |
| Value + disclosure | Value `body` `textSecondary` + `chevron.right` 13 semibold `textTertiary` | Value as the subtitle. No chevron. |
| Switch | Native UISwitch via RN `Switch` (`trackColor={{ true: accent }}`) or `@expo/ui` `Switch` | `@expo/ui` `Switch` (Material 3, `Host matchContents`) with the accent color. Fallback: RN `Switch`. |
| Destructive row | `body` in `danger`, left-aligned, no chevron | 16/24 in `danger` |
| Separators | Hairline, inset 16 | None inside sections. A full-width hairline between sections. |
| Footer | `footnote` `textSecondary`, padding 16 horizontal, 6 top | 14/20 `textSecondary`, 16 horizontal |
| Pressed | `fillTertiary` highlight | Ripple |
| Group radius | `group` (10, or 26 on iOS 26) | 0 |

Accessibility:
- Switch rows are one element: label = title, `accessibilityRole="switch"`, `accessibilityState={{ checked }}`, and the subtitle as the hint.
- Value rows read "Default quality, Best, button".

### 6.22 Onboarding page

```
  [safe top + 48]
                ┌────────┐
                │   ▼    │          app glyph 72 (the icon at small size, radius 16 continuous)
                │  ▬▬    │
                └────────┘
           Welcome to X Video            title1, centered
    Save videos and GIFs from X in a tap.   callout, textSecondary, centered

   (⇪)   Share from X                    glyph 28 accentText (hierarchical), column 44 wide
         In the X app, tap Share, then   headline / subheadline textSecondary
         X Video. Saving starts right away.
   (⧉)   Or paste a link
         Copy a post link and open X Video.
         We'll offer to paste it.
   (◈ )   Private by design
         No accounts, no sign-in, no tracking.
         Everything stays on your phone.

   Photos access is only asked for the first time you save.   footnote, textSecondary, centered
   ╭──────────────────────────────────────────╮
   │               Get Started                │   Capsule
   ╰──────────────────────────────────────────╯
              How to share from X                 tertiary → /share-tips
  [safe bottom + 16]
```

- **Container:** `bgPlain`, column ≤ 560.
- **Spacing:** title is 24 below the glyph. The feature list starts 40 below the subtitle, with 24 between rows.
- **Bottom block:** pinned to the bottom. The content above scrolls when it doesn't fit (accessibility sizes, small phones, landscape).
- **Accessibility:**
  - The title is a header.
  - Each feature row is one element ("Share from X. In the X app, tap Share, then X Video. Saving starts right away.").
  - Focus order runs top to bottom.
  - Android back counts as "Get Started".

---

## 7. Screens and states

Wireframes are drawn at a 393 pt phone width with light mode. Android has the same structure, using a Material 3 app bar and navigation bar (§11).

### 7.1 Save tab (`(tabs)/(save)/index.tsx`)

**Layout skeleton**, top to bottom:
1. Large title "Save"
2. SmartInput + hint row
3. ClipboardSuggestion (if any)
4. In-progress JobRows (if any)
5. Content: Tips card / Recents, **or** PostCard / ErrorCard
6. Bottom spacer equal to the dock's height
7. The ActionDock floats above the tab bar

One `ScrollView` with `contentInsetAdjustmentBehavior="automatic"` and `keyboardShouldPersistTaps="handled"` holds everything except the dock.

**State machine.** It lives in `features/save` as a pure reducer:

```
idle ─type→ typing ─(600ms idle | Go)→ invalid | notX | validTyped ─Go/Get video→ resolving
idle ─paste/share/clipboard/deeplink→ resolving            (unsupported X link → unsupportedCard)
resolving → ready | resolveError(code)
ready ─Save→ downloading ─100%→ saving → done
            downloading → jobError(code) | canceled(resumable) ; saving → jobError(code)
(ready | jobError | done | resolveError) ─Clear/Try another/Save another→ idle
```

**S0. First run, idle (no Library items)**

```
 Save
 ╭───────────────────────────────────────────────╮
 │ ⚭   Paste an X post link            (⧉ Paste) │
 ╰───────────────────────────────────────────────╯
   ⓘ Works with x.com and twitter.com post links

 ╭───────────────────────────────────────────────╮
 │ Two ways to save                              │  headline
 │ (⇪)  Share from X                             │  subheadline 600
 │      Tap Share on a post, then X Video.       │  footnote, textSecondary
 │ (⧉)  Paste a link                             │
 │      Copy a post link, then tap Paste.        │
 │ How to share from X                         › │  tertiary row
 ╰───────────────────────────────────────────────╯
   No accounts. No tracking. Your saves stay on this device.   footnote, centered
```

**S1. Idle with recents.** Same top. The tips card is replaced by:

```
 Recently saved                               See all
 ╭───────────────────────────────────────────────╮
 │ [th] NASA ✓                          2h ago   │  rows 60: thumb 44, headline + footnote meta
 │      Video · 0:42 · 24.1 MB                   │
 │ [th] Bloomberg                       Dec 11   │
 │      GIF · 3.2 MB                             │
 │ [th] Field Notes                     Dec 10   │
 │      Video · 1:12 · 48.0 MB                   │
 ╰───────────────────────────────────────────────╯
```

- Shows up to 3 items. The section header "Recently saved" is `footnote` `textSecondary`. "See all" is a tertiary button that opens the Library tab.
- Tapping a row opens the player.
- The privacy line stays at the bottom.

**S2. Clipboard suggestion.** S0 or S1 plus the §6.3 banner under the input. The input's own Paste control hides while it shows.

**S3. Typing.** Focus ring, Clear button, and the helper hint. The recents and tips **stay** below; the keyboard covers the lower part. The dock is hidden.

**S4. Invalid.** The hint row shows "Paste a post link from X. It looks like x.com/name/status/123…". Nothing else changes, and there's no haptic while typing. After a paste or Go: haptic Warning.

**S5. Not an X link.** The hint row shows "That's a YouTube link. X Video works with X posts only." The site name comes from a local table (YouTube, Instagram, TikTok, Facebook, Threads, Bluesky, Reddit, Vimeo, Twitch). Other sites get "X Video works with links to X posts only."

**S5b. Unsupported X link** (local detection: profile, list, Space, broadcast, community, search, hashtag, Grok, message). An ErrorCard (neutral) appears under the input, e.g. "That's a profile, not a post", with the Capsule "Try another link" (clears and focuses the input). See §8.

**S6. Valid but typed.** The hint shows the check + "Looks like an X post" and a trailing "Get video". The keyboard's Go does the same.

**S7. Resolving.** Chip, skeleton (§6.17), and timed status (§9.2). The dock is hidden. The Clear button cancels.

```
 Save
 ╭───────────────────────────────────────────────╮
 │ ✓  Post by @NASA                           ⊗  │
 ╰───────────────────────────────────────────────╯
   ✓ Looks like an X post
 ╭───────────────────────────────────────────────╮
 │ ░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░ │
 │ ░░░░░░░░░░░░░ (shimmer) ░░░░░░░░░░░░░░░░░░░░░ │
 │ ◌ Finding the post…                           │
 │ (●) ▬▬▬▬▬▬▬▬                                   │
 │     ▬▬▬▬▬▬                                    │
 │ ▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬           │
 │ ▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬                 │
 ╰───────────────────────────────────────────────╯
```

**S8. Ready, one video** (with GIF and photo variants)

```
 Save
 ╭───────────────────────────────────────────────╮
 │ ✓  Post by @NASA                           ⊗  │
 ╰───────────────────────────────────────────────╯
 ╭───────────────────────────────────────────────╮
 │┌─────────────────────────────────────────────┐│
 ││                 (  ▷  )                     ││  hero 16:9
 ││ 0:42                                        ││
 │└─────────────────────────────────────────────┘│
 │ (◉) NASA ✓                               (⋯)  │
 │     @NASA · Dec 12                            │
 │ Watch the moment Artemis II's crew lifts off  │
 │ from Launch Complex 39B…                      │
 │ Show more                                     │
 │ ♡ 12.4K   ◯ 1,024                             │
 │───────────────────────────────────────────────│
 │ Quality                    1080p · ~24 MB  › │
 ╰───────────────────────────────────────────────╯
 ╭─────────────────────────────────────────────────╮
 │╭───────────────────────────────────────────────╮│  ActionDock (glass)
 ││              ⤓  Save video                    ││
 │╰───────────────────────────────────────────────╯│
 ╰─────────────────────────────────────────────────╯
      [ Save ]        [ Library ]       [ Settings ]
```

- **GIF:** the card autoplays it, there's no quality row, and the capsule says "Save GIF".
- **Photo:** no quality row; the capsule says "Save photo".
- **Auto-save on and arrived by share:** the capsule goes straight to its progress form without a press (haptic Medium when it starts). The details line first reads "Saving automatically · Change in Settings" for 2 s. "Change in Settings" is a tertiary link to the Settings tab.

**S9. Ready, several items**

```
 │┌──────────┬──────────┐│
 ││ ▷ 0:18 ✓ │  ✓       ││   grid 2×2 (16:9); all selected by default
 ││          │ GIF      ││
 │├──────────┼──────────┤│
 ││        ✓ │        ○ ││   one item deselected → dimmed, empty circle
 ││          │          ││
 │└──────────┴──────────┘│
 ...
 Quality                         Best for each  ›
 ╭───────────────────────────────────────────────╮
 │           ⤓  Save 3 items                     │
 ╰───────────────────────────────────────────────╯
```

- 0 selected: the capsule is disabled with "Select something to save".
- Label rules are in §6.4.

**S10. Sensitive.** The media slot is blurred with "This post may contain sensitive media" [Show]. Everything else is ready as usual.

**S11. Quoted.** The "Video from @SpaceX's quoted post" line sits under the media. The author row shows the **quoting** post's author. Tapping the line does nothing (it's information only).

**S12. Ask every time.** Pressing "Save video" opens `/quality` with a footer Capsule "Save video · 1080p". The choice is used for this save only.

**S13. Downloading.** The PostCard stays. The dock shows the progress capsule, the stop button, and the details line. The Clear (×) in the chip is still there; tapping it sends the job to the background (JobRow) and resets the canvas.

```
 ╭─────────────────────────────────────────────────╮
 │╭────────────────────────────────────────╮╭────╮│
 ││██████████████████ 41%                  ││ ■  ││
 │╰────────────────────────────────────────╯╰────╯│
 │   12.4 of 31.0 MB · 2.1 MB/s · 9 s left         │
 ╰─────────────────────────────────────────────────╯
```

**S14. Saving.** The capsule is full with a shimmer and "Saving to Photos…" (or "Saving…" when Photos saving is off). Details: "31.0 MB · 1080p". No stop button.

**S15. Done.** The SuccessRow is in the dock (§6.13), and the success badge is on the media. The Clear (×) and "Save another" both reset to idle.

```
 ╭─────────────────────────────────────────────────╮
 │ (✓)  Saved to Photos              Save another  │
 │      Video · 1080p · 24.1 MB                    │
 │ ╭────────────────────╮ ╭──────────────────────╮ │
 │ │ ▷  Play            │ │ ⇪  Share             │ │
 │ ╰────────────────────╯ ╰──────────────────────╯ │
 ╰─────────────────────────────────────────────────╯
```

**S16. Canceled.** Back to the ready layout. Snackbar: "Download canceled" [Resume]. After 5 min, or when another job starts, the paused task is thrown away and Resume disappears.

**S17. Resolve error.** The ErrorCard replaces the PostCard. The dock is hidden. The chip stays, with its leading glyph back to `link`. The full catalog is in §8.

**S18. Job error.** The PostCard stays. A compact ErrorCard appears under it, and the dock capsule turns into the recovery action:

```
 ╭───────────────────────────────────────────────╮
 │ [⤓]  Couldn't finish the download              │
 │      The connection dropped at 64%. Retry      │
 │      picks up where it stopped.        Details │
 ╰───────────────────────────────────────────────╯
 ╭─────────────────────────────────────────────────╮
 │╭───────────────────────────────────────────────╮│
 ││                    Retry                      ││
 │╰───────────────────────────────────────────────╯│
 ╰─────────────────────────────────────────────────╯
```

**S19. Offline.** The OfflinePill shows. What happens next depends on the state:

| State | Offline behavior |
|---|---|
| Idle | No other change. |
| Paste while offline | Detection still works locally. The skeleton is replaced by an ErrorCard "You're offline" that resumes automatically on reconnect. |
| Resolving | The card turns into the offline card. Resolving resumes automatically on reconnect. |
| Downloading | Pauses. The capsule freezes and the details read "Waiting for connection". It resumes on its own. |
| Saving | Unaffected (it's local). |

**S20. Background jobs.** Up to 2 JobRows appear under the input with 8 gap, then "1 more in Library" (tertiary). They're above the tips, recents, or the current card.

### 7.2 Share-entry experience

| Scenario | What the user sees |
|---|---|
| **iOS cold start** | Tap Share in X → X Video. The app opens: splash (≤600 ms), then Save in **resolving** (chip + skeleton). Haptic selection after the first frame. The iOS status bar shows "◁ X" to go back. |
| **iOS warm start** | Same, but there's no splash. If the canvas was busy, the old job moves to a JobRow first, then the new chip and skeleton animate in (Link Lift). |
| **Android** | The share sheet opens X Video. The activity resumes because of `singleTask`. Same canvas behavior. System back returns to X. |
| **Auto-save on** (Settings: "Save automatically when shared from X") | Resolving → ready → the progress form starts **without a tap**. If quality is "Ask every time", the sheet opens automatically and auto-save waits for a choice. Several items: all of them are saved. |
| **Auto-save off** | It stops at ready. One tap on "Save video". |
| **First run via share** | No onboarding. Photos permission is requested at the first save (iOS system alert). The welcome screen is shown at the next normal launch. |
| **Shared text has several links** | The first X **post** link wins. Others are ignored silently. |
| **Shared text has no X link** | The input is prefilled with the shared text (truncated to 200 characters), and the hint shows the invalid or not-X message (S4 or S5). Haptic Warning. |
| **Shared while the player or a sheet is open** | Those close first (`router.dismissAll()`), then the Save tab shows. |
| **Shared while the same post is already done** | The same done state is shown again ("Saved to Photos"). Nothing is downloaded twice. |
| **Same post already in Library** | It goes to ready as usual, plus a `footnote` line above the capsule: "Already in your Library · Play". The capsule still works and saves again. |

### 7.3 Library tab (`(tabs)/library/index.tsx`)

**Header:**
- **iOS:**
  - Large title "Library".
  - `headerSearchBarOptions`: placeholder "Search saved posts", `hideWhenScrolling: true`. Search matches author name, @handle, and post text, locally and case-insensitively.
  - Right side: `Stack.Toolbar` with a **"Select"** button and an `ellipsis.circle` menu. The menu has "View as" with List ✓ / Grid, then "Show" with All ✓ / Videos / GIFs / Photos.
- **Android:**
  - Medium app bar "Library".
  - Actions: `search` (expands a search field in the bar), `grid_view`/`view_list` toggle, and `more_vert`. The overflow menu has Show (All/Videos/GIFs/Photos) and Select.

**Body:** one `FlatList` of `LibraryRow`s, or of `LibraryTile`s in a 3/4-column grid. Optional sections:
- "In progress" (JobRows), when jobs exist.
- "Today", "Yesterday", "Earlier" date headers (`footnote` `textSecondary`), shown only in list view once there are more than 12 items.

**States:**

| State | Spec |
|---|---|
| Empty (first run) | EmptyState "Nothing saved yet" (§6.18) |
| Populated, list | Rows, newest first |
| Populated, grid | Tiles, newest first. Badges as in §6.19. |
| Fresh item (just saved) | Inserted at the top with the fresh ring. The list scrolls to the top only if the user was already within 200 pt of the top. |
| Search active | Live results. No results → EmptyState (search). |
| Filter set | The header subtitle shows the filter, e.g. "Videos" (iOS: `headerLargeTitle` subtitle via a header item; Android: a subtitle line in the app bar). Empty → EmptyState (filter). |
| Select mode | Title becomes "Select Items" or "3 Selected". iOS: "Select All" (left) and "Done" (right), plus a bottom `Stack.Toolbar` with Share (shares the first item; disabled when more than one is selected), "Save to Photos", and Delete (`trash`, destructive). Android: a contextual app bar with `close`, "3 selected", `select_all`, `delete`, and `more_vert` (Save to Photos). |
| Item actions | §6.19 |
| Delete one (swipe or menu) | The row is removed (§4.2 I). Toast: "Deleted from Library" [Undo], 6 s. The copy in Photos is **not** touched, and no confirmation is needed. |
| Delete several | Toast: "3 items deleted" [Undo]. |
| File removed (after "Clear library files" or "Keep a copy in Library" off) | The row stays. "File removed · Tap to download again" (§6.19). |
| Re-download fails | The row shows "No longer available on X" or "Couldn't download · Retry". |
| Loading the database | Rows render from the cached index right away. No skeleton unless loading takes more than 150 ms; then 6 row skeletons. |
| Offline | OfflinePill. Local items play normally. "Tap to download again" shows the offline toast "You're offline. Try again when you're connected." |

**List wireframe** (iOS):

```
 Library                                   Select  (⋯)
 ╭ ⌕  Search saved posts ───────────────────────────╮
 In progress
 │[th] 3 items from @NASA              ◔ ■ │
 │     ███████████░░░░░  64% · 7 s left     │
 Today
 │[th] NASA ✓                       2h ago │
 │0:42 Watch the moment Artemis II's…      │
 │     Video · 1080p · 24.1 MB             │
 │[th] Bloomberg                    5h ago │
 │GIF  Markets close higher after…         │
 │     GIF · 3.2 MB                        │
 Earlier
 │[░░] Field Notes                  Dec 10 │
 │ ⤓   Morning light over the dunes…       │
 │     File removed · Tap to download again│
```

### 7.4 Player (`/player/[id]`)

| State | Spec |
|---|---|
| Opening | Zoom or scale-in (§4.2 K). The first frame comes from the local file. The poster stays visible until `onFirstFrameRender`. |
| Loading (only if slower than 300 ms) | A centered `ActivityIndicator` (large, white) over the poster |
| Playing | Chrome hidden after 3 s |
| Paused | Chrome visible, center shows play |
| Scrubbing | Time bubble, bigger thumb, haptics at the ends |
| Ended (video) | Center button becomes Replay. Chrome visible. The last frame stays on screen. |
| GIF | Loops forever. There's no ended state. |
| Photo | Zoom and pan. Chrome: close, More, Share. |
| PiP active (iOS) | The player shows a poster with `pip.enter` 34 and "Playing in Picture in Picture" (`subheadline` white). Closing the player is allowed and PiP keeps going. |
| File missing | Center: `externaldrive.badge.xmark` · `file_download_off` · `file-x` 34, "This file was removed" (`title3` white), "Download it again to watch it here." (`callout` 70 % white), Capsule "Download again". |
| File can't be played | "Couldn't play this file" + Capsule "Download again" + tertiary "Delete from Library" |
| From `/preview` (before saving) | Same chrome, but the media streams the smallest variant. The More menu has only "Open in X" and "Copy link". There's a "Selected" toggle and an "N of M" counter. No Delete. |

### 7.5 Settings tab (`(tabs)/settings/index.tsx`)

```
 Settings
 Saving
 ╭───────────────────────────────────────────────╮
 │ Default quality                     Best    › │
 │ Save to Photos automatically              (●) │
 │ Keep a copy in Library                    (●) │
 │ Save automatically when shared            ( ) │
 │   from X                                      │
 ╰───────────────────────────────────────────────╯
   Shared posts save as soon as they open. You can always cancel.
 Experience
 ╭───────────────────────────────────────────────╮
 │ Clipboard suggestions                     (●) │
 │ Haptics                                   (●) │
 │ Appearance                        System    › │
 ╰───────────────────────────────────────────────╯
   X Video only checks for a copied link. It never reads your clipboard until you paste.   (iOS)
   X Video checks your clipboard for a post link when you tap the link field.               (Android)
 Storage
 ╭───────────────────────────────────────────────╮
 │ Library size                       1.24 GB    │
 │ Clear library files                           │  danger
 │ Clear history                                 │  danger
 ╰───────────────────────────────────────────────╯
   Clearing doesn't remove anything from Photos.
 About
 ╭───────────────────────────────────────────────╮
 │ Version                   1.0.0 (12)          │
 │ What's new                                  › │
 │ Source code on GitHub                       ⇗ │
 │ Privacy promise                             › │
 │ Open-source licenses                        › │
 ╰───────────────────────────────────────────────╯
   No accounts. No tracking. Everything stays on this device.
   X Video isn't affiliated with X Corp.
```

| Row | Type | Values and behavior |
|---|---|---|
| Default quality | Push `/settings/quality` | Radio list. "Best" (subtitle "Highest available resolution"), "Data saver" ("Smallest available file"), "Ask every time" ("Choose before each save"). Picking pops back after 200 ms. |
| Save to Photos automatically | Switch, default on | When off, saves go to Library only and the success title is "Saved to Library". If both this and "Keep a copy in Library" are off, the other switch turns back on with a toast "X Video needs to keep the file somewhere." |
| Keep a copy in Library | Switch, default on | When off, the file is deleted after it's added to Photos. The history row stays as "File removed". The file is kept in cache until the app restarts, so Play on the success screen still works. |
| Save automatically when shared from X | Switch, default off | Footer explains it (above) |
| Clipboard suggestions | Switch, default on | Footer per platform (above) |
| Haptics | Switch, default on | Turning it **on** plays one `selectionAsync()` as a preview |
| Appearance | Push `/settings/appearance` | "System" ("Match your device"), "Light", "Dark". Applied with `Appearance.setColorScheme('light' \| 'dark' \| 'unspecified')` and saved. |
| Library size | Value | Calculated on focus. Shows "Calculating…" for up to 500 ms. Tabular. |
| Clear library files | Destructive, confirm | `Alert.alert("Clear library files?", "This removes 1.24 GB of saved files from X Video. Your history stays, and nothing in Photos is affected.", [Cancel, "Clear Files" destructive])`. Then the toast "Library files cleared". |
| Clear history | Destructive, confirm | `Alert.alert("Clear history?", "This removes every item and file from your Library. Nothing in Photos is affected.", [Cancel, "Clear History" destructive])`. Then the toast "History cleared". |
| Version | Value | `expo-application` `nativeApplicationVersion (nativeBuildVersion)`. Long-press copies it (toast "Version copied"). |
| What's new | formSheet `/whats-new` | Release notes for the current and previous versions |
| Source code on GitHub | External link | `WebBrowser.openBrowserAsync(repoUrl)`. Glyph `arrow.up.right.square` \| `open_in_new`. |
| Privacy promise | Push `/settings/privacy` | Copy in §10 |
| Open-source licenses | Push `/settings/licenses` | Searchable list: package name, version, license. Tapping a row shows the license text. |

The Settings tab has no empty, error, or loading states apart from "Library size" (calculating). Changes save immediately; there's no Save button.

### 7.6 Onboarding (`/welcome`)

| State | Spec |
|---|---|
| Default | §6.22. Shown once, on the first normal launch. |
| Accessibility text sizes / small phone | Content scrolls, the bottom block stays pinned, and the feature glyphs move above their text |
| Tablet or landscape | Centered 560 column. The pinned bottom block sits inside the column. |
| After "Get Started" | The modal fades out. The Save tab is idle. If there's a clipboard suggestion it appears 300 ms later. The keyboard is **not** auto-focused. |

### 7.7 Sheets

| Sheet | Content |
|---|---|
| `/quality` | §6.10 |
| `/share-tips` | Title "How to share from X". Three numbered steps, each with a 44 accent number tile and an SF/Material glyph: 1 "Open a post in the X app." 2 "Tap Share (⇪), then More (⋯) if X Video isn't in the first row." 3 "Choose X Video. Saving starts right away." Then a tip block: iOS "To pin X Video, tap More, then Edit, and add it to Favorites." Android "Long-press X Video in the share sheet and choose Pin." Closing action: Capsule "Got it". No screenshots of X's UI and no X logos; the illustrations use generic system glyphs only. |
| `/whats-new` | Title "What's new in 1.0". Feature rows in the same style as onboarding. Capsule "Continue". |
| `/error-details` | §6.14 (d) |

### 7.8 Global crash screen (root `ErrorBoundary`)

```
               ┌────────┐
               │  /!\   │                tile 88, radius 24, fillSecondary; glyph 44 textSecondary
               └────────┘
           Something went wrong          title1
   X Video hit an unexpected problem.   callout, textSecondary, centered
   Your saved videos are safe.
   ╭──────────────────────────────╮
   │          Restart             │      Capsule → retry() (re-mounts the tree)
   ╰──────────────────────────────╯
            Copy details                 tertiary → copies code, message, stack (first 20 frames), versions
            Report on GitHub             tertiary → opens issues/new with only the code in the title
```

- The background is `bgPlain`, with the column vertically centered.
- It's exported from `src/app/_layout.tsx` as `export function ErrorBoundary({ error, retry }: ErrorBoundaryProps)`. It uses only static styles and safe imports: no glass, no Reanimated. Colors come from `useColorScheme()`.
- If Restart crashes again within 10 s, the second Restart clears the in-memory caches and job state first. The Library index on disk is never touched.
- **Accessibility:** the title gets focus on mount.

### 7.9 Offline (global summary)

- The OfflinePill shows on Save and Library.
- Resolving and downloading pause and then resume automatically.
- Everything local keeps working: Library, the player, Settings.
- Detection keeps working because it's local.
- Nothing ever uses red or a modal for being offline.

---

## 8. Error catalog

Every error has:
- a **code** (shown only under Details)
- a calm **title**
- one or two sentences of **body**
- one **primary** action
- an optional **secondary** action
- copyable technical details where they help

Errors never blame the user and **never mention signing in, logging in, the user's own account, or following**. "Account" appears only when describing the poster's account, as in "suspended account".

**Placement:**
- **Inline:** the SmartInput hint row.
- **Resolve card:** replaces the PostCard, and the primary action is the card's own Capsule.
- **Job card:** a compact card under the PostCard, and the primary action becomes the dock Capsule.

**Haptic policy:**
- **Warning** when the link or post can't be used, or the user needs to do something.
- **Error** when the app or network failed partway through.
- Haptics fire only when the error follows a user action or a share.

**Tones:** neutral or attention (§6.14). Danger red is never used.

### 8.1 Catalog

| Code | Placement · tone | Icon (SF · Material · lucide) | Title | Body | Primary | Secondary | Auto-retry | Haptic |
|---|---|---|---|---|---|---|---|---|
| `invalid_link` | Inline | `info.circle` · `info` · `info` | — | "Paste a post link from X. It looks like x.com/name/status/123…" · from a share with no link: "We couldn't find a link in what you shared." · a number of the wrong length: "Post IDs are 15 to 20 digits long." | — (Clear is still there) | — | — | Warning after paste, Go, or share. None while typing. |
| `not_x_link` | Inline | `info.circle` · `info` · `info` | — | "That's a {Site} link. X Video works with X posts only." · unknown site: "X Video works with links to X posts only." | — | — | — | Warning (paste, Go, share) |
| `unsupported_x_link` | Resolve card · neutral | by type: `person.crop.circle` · `person` · `user-round` / `list.bullet` · `list` · `list` / `mic` · `mic` · `mic` / `dot.radiowaves.left.and.right` · `sensors` · `radio-tower` / `link` · `link_off` · `unlink` | **Profile:** "That's a profile, not a post" · **List:** "Lists aren't supported" · **Space:** "Spaces aren't supported" · **Broadcast:** "Live broadcasts aren't supported" · **Article:** "Articles aren't supported" · **Other:** "That's an X link, but not a post" | **Profile:** "Open a post from @{handle}, tap Share, and choose X Video. Or copy the post's link." · **List:** "X Video saves media from single posts. Open a post from the list and share it." · **Space:** "Live audio can't be saved. X Video works with videos, GIFs, and photos in posts." · **Broadcast:** "X Video works with videos in regular posts." · **Article:** "X Video saves videos, GIFs, and photos from posts." · **Other:** "Open a post in X, tap Share, and choose X Video. Or copy the post's link." | "Try another link" (clears and focuses the input) | "How to share from X" | — | Warning |
| `not_found` | Resolve card · neutral | `questionmark.circle` · `help` · `circle-help` | "This post doesn't exist anymore" | "It may have been deleted, or the link may be incomplete." | "Try another link" | "Open in X" | — | Warning |
| `unavailable` | Resolve card · neutral | Protected: `lock.fill` · `lock` · `lock`. Otherwise `eye.slash` · `visibility_off` · `eye-off` | By category (§8.3): "This account's posts are protected" / "This post is from a suspended account" / "This account doesn't exist anymore" / "This post is withheld in your region" / "This post broke X's rules" / "This post isn't available" | By category (§8.3). Example: "The account owner limits who can see their posts, so X Video can't get this one." A cleaned reason from X, when it adds something, goes under the body in `footnote` `textSecondary`: From X: “…” | "Try another link" | "Open in X" | — | Warning |
| `no_media` | Resolve card · neutral | `text.alignleft` · `notes` · `align-left` | "No video in this post" | By content: "This post only has text." / "This post links to a website but has no video, GIF, or photo." / "This post has a poll but no video, GIF, or photo." / "This post quotes another post, but neither has a video, GIF, or photo." | "Try another link" | "Open in X" | — | Warning |
| `rate_limited` | Resolve card, or job card · attention | `hourglass` · `hourglass_empty` · `hourglass` | "X needs a short break" | "Too many requests right now. We'll try again automatically." After the automatic attempts run out: "Try again in a minute." | "Retry now" | Resolve: "Try another link" · Job: — | Yes. Wait for `Retry-After` if X sends it, otherwise 15 s → 30 s → 60 s (3 tries). Ring and "Retrying in 12 s". | Warning (first appearance only) |
| `offline` | Resolve card (neutral), or a paused job (no card, the capsule freezes) | `wifi.slash` · `wifi_off` · `wifi-off` | "You're offline" | Resolve: "We'll continue when you're back online." · Job (compact card): "The download continues when you're back online." | Resolve: "Retry" · Job: — (the capsule stays as progress with Stop) | — | Yes, on the network listener: resumes 500 ms after `isConnected` is true | Warning, only when it blocks something the user just did |
| `network` | Resolve card · attention | `wifi.exclamationmark` · `signal_wifi_off` · `cloud-off` | "Couldn't reach X" | "The connection to X didn't go through. Check your connection and try again." | "Retry" | "Details" | One silent retry after 2 s before showing the card. Resolving times out after 20 s. | Error |
| `x_changed` | Resolve card · attention | `wrench.and.screwdriver` · `build` · `wrench` | "X changed something on their side" | "X Video can't read this post right now. An app update usually fixes this." | "Check for updates" (opens GitHub Releases in the browser) | "Report problem" (error-details) | — | Error |
| `download_failed` | Job card · attention (or a failed tile) | `arrow.down.circle` · `downloading` · `circle-arrow-down` | "Couldn't finish the download" | Can resume: "The connection dropped at {n}%. Retry picks up where it stopped." · Can't resume: "Something interrupted the download. Try again." | "Retry" | "Details" | One automatic resume after 3 s for temporary failures. An expired media URL (HTTP 403/410) is fetched again from X and the download restarts, without showing anything. | Error |
| `storage_full` | Job card · attention (checked **before** downloading too) | `externaldrive.fill.badge.exclamationmark` · `sd_card_alert` · `hard-drive` | "Not enough space" | "This video needs about {24 MB}, and your phone has {8 MB} free. Clear some Library files to make room." | "Manage storage" (Settings tab, scrolled to Storage, "Clear library files" highlighted with `accentSubtle` for 1.2 s) | "Save in {480p} (~{5.1 MB})" when a smaller version fits, otherwise "Share instead" (only if the file exists) | — | Error |
| `permission_denied` | Job card · attention | `hand.raised` · `front_hand` · `hand` | "X Video can't add to Photos" | iOS: "Photos access is off. In Settings, set Photos to “Add Photos Only” for X Video, or share the video instead." · Android 9 and earlier: "Storage access is off. Allow it in Settings, or share the video instead." | "Open Settings" (`Linking.openSettings()`) | "Share instead" | When the app becomes active again, it checks permission again. If granted, saving continues automatically to success. | Warning |
| `save_failed` | Job card · attention | `photo.on.rectangle.angled` · `hide_image` · `image-off` | "Couldn't save to Photos" | iOS: "The video downloaded, but Photos didn't accept it. You can share it or save it to Files instead." · Android: "The video downloaded, but your gallery didn't accept it. You can share it instead." | "Share instead" | "Try again" · "Details" | — | Error |
| `unknown` | Resolve or job card · attention | `exclamationmark.circle` · `error` · `circle-alert` | "Something went wrong" | "We're not sure what happened. Try again, and if it keeps happening, copy the details and report it." | "Try again" | "Copy details" | — | Error |

**Notes:**
- `save_failed` and `permission_denied` always keep the downloaded file in Library, even when "Keep a copy in Library" is off, so nothing is lost. When the problem resolves, the setting applies again.
- A save that partly worked (several items) is **not** an error. It's the "Saved 2 of 3 items" success variant (§6.13), and each failed tile can be retried.
- **Accessibility:** an error that follows a user action is announced assertively as "{title}. {body}". Auto-retry ticks are not announced.

### 8.2 Error-details content (`/error-details`)

```
Code       download_failed
Message    HTTP 503 after 12.4 of 31.0 MB
Post       1871234567890123456
App        X Video 1.0.0 (12) · expo 58.1
Device     iOS 26.1 · iPhone17,3
Time       2026-12-13 14:02:11 UTC
```

Actions: Capsule "Copy details". Tertiary "Report on GitHub" opens a new issue with `title=<code>`; the body isn't prefilled. The toast after copying says "Details copied".

### 8.3 Cleaning X's unavailable-post reasons (hard rule 2)

X's own reason text can contain sign-in prompts, and **they must never be shown.** `lib/tombstone.ts`:

1. Remove URLs, "Learn more" phrases, and anything in brackets.
2. Split into sentences. **Drop** every sentence that matches `/\b(log\s?-?in|sign\s?-?in|sign\s?-?up|create an account|your account|verify your age|age verification|follow(er|ers|ing)?)\b/i`.
3. Sort it into a category by keyword and use **our** title and body:

| Category | Keywords (case-insensitive) | Title | Body |
|---|---|---|---|
| protected | `protected` | "This account's posts are protected" | "The account owner limits who can see their posts, so X Video can't get this one." |
| suspended | `suspended` | "This post is from a suspended account" | "X no longer shows posts from this account." |
| deleted account | `doesn't exist`, `no longer exists`, `deactivated` | "This account doesn't exist anymore" | "Its posts aren't available on X." |
| withheld | `withheld` | "This post is withheld in your region" | "X doesn't show it where you are." |
| rules | `violated`, `rules` | "This post broke X's rules" | "X removed it, so its media isn't available." |
| restricted / adult | `age-restricted`, `adult`, `sensitive`, `restricted` | "This post isn't available" | "X limits who can see this post, so its media can't be saved here." |
| other | — | "This post isn't available" | "X isn't showing this post publicly right now." |

4. Show what's left of X's text (≤140 characters) as "From X: “…”" only if it isn't empty and isn't just the title reworded (word overlap < 60 %).
5. **Required CI tests:**
   - a fixture set of real tombstone strings
   - a test that fails if any rendered error text matches `/log ?-?in|sign ?-?(in|up)|your account|account to|follow(er|ing|s)?\b/i`
   - a test that scans `src/strings/en.ts` with the same pattern. The only allowed matches are the privacy promises: "no sign-in" (`welcome.private.body`) and "no sign-up and no sign-in" (privacy page).

### 8.4 Retry and backoff

| Situation | Policy |
|---|---|
| Resolve, temporary (5xx, timeout) | One silent retry after 2 s, then the `network` card. Manual Retry has no limit. |
| Resolve, 429 | `rate_limited` with a countdown (above) |
| Resolve, 404 / tombstone | No retry |
| Download, temporary | One automatic resume after 3 s, then `download_failed` |
| Download, 403 / 410 (expired URL) | Fetch the post again from X, pick the same quality, restart. Silent. If that fails, `download_failed`. |
| Network lost | Pause everything. Resume 500 ms after reconnecting. No retry count is used up. |

---

## 9. Loading catalog

### 9.1 Launch: splash to first frame

| Step | Budget | Spec |
|---|---|---|
| Native splash | until JS is ready | Static mark on `bgCanvas` (§13). No spinner, ever. |
| JS ready → first frame | ≤ 400 ms iOS / ≤ 800 ms mid-range Android (Pixel 6a class) | No fonts to load. Settings come from AsyncStorage (a few hundred bytes). The Library index loads in parallel and doesn't block. |
| Hide splash | first `onLayout` of the root, cap 600 ms after JS start | iOS fades over 250 ms. Android 12+ uses the system exit. |
| First frame content | complete | The input is ready to use. Recents show as soon as the index loads (≤100 ms after; until then, an empty block of the same height, so nothing shifts). |

### 9.2 Resolving (skeleton + timed status)

The skeleton appears ≤100 ms after detection. Once shown, it stays at least **250 ms** so it never flashes past. The status line sits inside the skeleton's media block:

| Time since request | Status line (`footnote`, `textSecondary`, with a 13 pt spinner) | Also |
|---|---|---|
| 0 – 1.5 s | "Finding the post…" | Shimmer |
| 1.5 – 6 s | "Loading media details…" | — |
| 6 – 12 s | "Still working. X is slow to respond." | — |
| 12 – 20 s | "This is taking longer than usual." | A tertiary "Cancel" appears under the line (same as Clear) |
| 20 s | — | Abort → `network` card ("Couldn't reach X"), after the one silent retry in §8.4 |

Status changes crossfade over 160 ms. Assistive tech hears "Loading post" when it starts, then only the 6 s message, as a polite announcement.

### 9.3 Media inside the card

| Media | Loading |
|---|---|
| Hero poster | `expo-image` `priority="high"`, cross-dissolve 200 ms. `skeletonBase` until it loads. |
| Grid posters | `priority="normal"` |
| Avatar | `priority="low"` |
| Inline preview | The smallest MP4 variant. If it isn't playing within 300 ms of tapping play, a spinner appears in the play button. |
| GIF | The poster first, then the loop starts when the first frame renders (`onFirstFrameRender`) |
| Load failure | A neutral tile with `photo` 22 in `textTertiary`. It doesn't block saving. |

### 9.4 Progress formats (`lib/format.ts`)

| Quantity | Rule | Examples |
|---|---|---|
| Bytes | Decimal units (1 KB = 1000 B), like the iOS and Android system UIs. Under 1 MB: whole KB. 1–99.9 MB: one decimal. 100–999 MB: whole numbers. 1 GB and up: two decimals. | "950 KB", "12.4 MB", "312 MB", "1.24 GB" |
| Estimates | Prefix "~" | "~24 MB", "~8.4 MB", "~950 KB" |
| Transferred / total | Unit written once when both share it | "12.4 of 31.0 MB", "950 KB of 1.2 MB" |
| Speed | EMA of 250 ms samples, α = 0.2. Hidden for the first 1.5 s. | "2.1 MB/s", "820 KB/s" |
| Time left | Remaining bytes ÷ EMA speed. Under 60 s: whole seconds rounded up, minimum 1. Under 60 min: minutes rounded up. Otherwise hours. Updates at most once a second and never jumps up by more than 20 % unless the speed has stayed low for more than 3 s. If the speed stays under 1 KB/s for 5 s: "Waiting for data…" | "9 s left", "3 min left", "About 1 h left" |
| Percent | Whole number, rounded down. Shows 100 % only once every byte is written. 0 % shows as "Starting…". | "41%" |
| Details line | Bytes · speed · time left | "12.4 of 31.0 MB · 2.1 MB/s · 9 s left" |
| Total unknown | Bytes · speed, with an indeterminate fill | "12.4 MB · 2.1 MB/s" |
| Several items | "Item i of n · " + details | "Item 2 of 3 · 18.2 of 40.5 MB · 3.1 MB/s · 7 s left" |
| Paused / waiting | — | "Paused at 41%", "Waiting for connection" |
| Saving | Size · quality | "31.0 MB · 1080p" |
| Durations | m:ss, or h:mm:ss from 1 hour | "0:42", "12:05", "1:05:12"; accessibility: "42 seconds", "1 hour, 5 minutes, 12 seconds" |
| Counts | `Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 })` from 10,000 up | "1,024", "12.4K", "1.2M" |
| Relative dates (Library) | Under 1 min "Just now", under 1 h "{n} min ago", under 24 h "{n} h ago", this year "Dec 12", older "Dec 12, 2025" | — |

### 9.5 Saving step

- **iOS:** `Asset.create(fileUri)` (the expo-media-library SDK 58 API; `saveToLibraryAsync` / `createAssetAsync` throw at runtime). Items land in Recents. iOS has no album step.
- **Android:** `Asset.create(fileUri, album)` into `Movies/X Video` or `Pictures/X Video`.
- "Saving to Photos…" shows for at least **350 ms**.
- If it takes more than 8 s, the details read "Still saving…".
- At 30 s it gives up with `save_failed`.
- First-time permission: on iOS, `requestPermissionsAsync(true)` (write-only) is called right before the first save, which shows the system alert. Android 10+ needs no permission. Android 7–9 needs storage permission, requested at the same moment.

### 9.6 Cancellation

- Stop reacts in under 100 ms no matter what the network is doing.
- Under the hood it's `task.pauseAsync()`, and the resume data is kept for 5 min. The snackbar offers "Resume".
- After 5 min, or when another job starts, the paused task is canceled (`cancel()`) and its partial file deleted.
- If the resume data turns out to be invalid, the download restarts from 0 silently ("Starting…").

### 9.7 Background continuation

- **iOS:** `File.createDownloadTask(url, dest, { sessionType: 'background', onProgress })` keeps going while the app is suspended. When the app becomes active again, the UI reads the task state.
  - If the download finished while the app was away, the Photos save runs as soon as the app is active, and the success choreography plays then, haptic included.
  - If the app was killed and the system relaunches it in the background, the save waits until the app is next opened. The JobRow shows "Ready to save" with a tertiary "Save".
- **Android:** downloads continue while the process is alive. If the OS kills the process, the JobRow shows "Paused · Resume" at the next launch. It resumes if resume data was saved, otherwise it restarts.
- v1 has no notifications, so the only permission the app ever asks for is Photos.

### 9.8 Library, Player, Settings

| Where | Behavior |
|---|---|
| Library index | In memory after launch. Thumbnails come from disk (`expo-image` disk cache, `recyclingKey`). Rows never show a spinner. |
| Player | Local files start instantly. A spinner appears only after 300 ms. |
| Settings, Library size | Calculated asynchronously, showing "Calculating…" meanwhile |
| Licenses | A bundled JSON file, no loading state |

---

## 10. Copy deck

All strings live in `src/strings/en.ts` (PRODUCT.md: English v1, one module). The keys below are the suggested object paths.

### 10.1 Voice and tone

| Rule | Example |
|---|---|
| Plain, warm, brief. One idea per sentence. | "Saved to Photos" |
| Sentence case everywhere: titles, buttons, menu items. iOS menus follow Apple's title case only where the system menu style expects it (context menu actions: "Copy Link", "Delete from Library"). | "Save another" |
| Contractions are fine | "That's a profile, not a post" |
| Never "Oops", "Uh-oh", "Error:", "Invalid", "Failed", or exclamation marks | ✗ "Invalid URL!" → ✓ "Paste a post link from X." |
| Never blame the user | ✗ "You entered a bad link" |
| **Never** sign in, log in, sign up, follow, or "your account". "Account" only describes the poster (as in "suspended account") or the privacy promise ("No accounts"). | ✗ "Log in to X to view" |
| Refer to the company and product as "X" and posts as "posts" ("tweet" only inside URL parsing) | "X post link" |
| Numbers as digits, units with a space, "~" for estimates, "…" (one character) for ellipses | "~24 MB", "Saving to Photos…" |
| Button labels are verbs or verb phrases | "Try another link", "Open Settings" |

### 10.2 Strings

**App and tabs**

| Key | String |
|---|---|
| `app.name` | "X Video" |
| `tabs.save` / `tabs.library` / `tabs.settings` | "Save" / "Library" / "Settings" |
| `ios.photoAddUsage` (`NSPhotoLibraryAddUsageDescription`) | "X Video adds the videos, GIFs, and photos you choose to your library." |
| `share.extensionName` (share sheet label) | "X Video" |

**Save canvas**

| Key | String |
|---|---|
| `save.title` | "Save" |
| `input.placeholder` | "Paste an X post link" |
| `input.helper` | "Works with x.com and twitter.com post links" |
| `input.paste` (Android button, iOS fallback) | "Paste" |
| `input.hint.invalid` | "Paste a post link from X. It looks like x.com/name/status/123…" |
| `input.hint.noLinkInShare` | "We couldn't find a link in what you shared." |
| `input.hint.badId` | "Post IDs are 15 to 20 digits long." |
| `input.hint.notX` | "That's a {site} link. X Video works with X posts only." |
| `input.hint.notXGeneric` | "X Video works with links to X posts only." |
| `input.hint.valid` | "Looks like an X post" |
| `input.getVideo` | "Get video" |
| `chip.byHandle` / `chip.byId` | "Post by @{handle}" / "X post …{last4}" |
| `clip.ios.title` / `clip.ios.subtitle` | "You copied a link" / "Paste it to get the video" |
| `clip.android.title` | "Paste copied link" |
| `tips.title` | "Two ways to save" |
| `tips.share.title` / `.body` | "Share from X" / "Tap Share on a post, then X Video." |
| `tips.paste.title` / `.body` | "Paste a link" / "Copy a post link, then tap Paste." |
| `tips.howTo` | "How to share from X" |
| `recents.title` / `recents.seeAll` | "Recently saved" / "See all" |
| `privacy.line` | "No accounts. No tracking. Your saves stay on this device." |
| `jobs.moreInLibrary` | "{n} more in Library" |
| `save.alreadyInLibrary` | "Already in your Library · Play" |
| `save.autoNote` | "Saving automatically · Change in Settings" |

**PostCard**

| Key | String |
|---|---|
| `post.showMore` / `post.showLess` | "Show more" / "Show less" |
| `post.quoted.video` / `.gif` / `.photo` / `.media` | "Video from @{handle}'s quoted post" / "GIF from @{handle}'s quoted post" / "Photo from @{handle}'s quoted post" / "Media from @{handle}'s quoted post" |
| `post.sensitive` / `post.sensitiveShow` | "This post may contain sensitive media" / "Show" |
| `post.quality` | "Quality" |
| `post.quality.value` | "{label} · ~{size}" (e.g. "1080p · ~24 MB") |
| `post.quality.eachBest` / `.eachSaver` / `.mixed` / `.ask` | "Best for each" / "Data saver for each" / "Mixed" / "Ask when saving" |
| `post.menu.openInX` / `.copyLink` / `.shareLink` | "Open in X" / "Copy link" / "Share link" |
| `badge.gif` | "GIF" |

**Actions and progress**

| Key | String |
|---|---|
| `cta.saveVideo` / `.saveGif` / `.savePhoto` | "Save video" / "Save GIF" / "Save photo" |
| `cta.saveNVideos` / `.saveNGifs` / `.saveNPhotos` / `.saveNItems` | "Save {n} videos" / "Save {n} GIFs" / "Save {n} photos" / "Save {n} items" |
| `cta.selectSomething` | "Select something to save" |
| `cta.saveWithQuality` | "Save video · {label}" |
| `progress.starting` | "Starting…" |
| `progress.details` | "{done} of {total} · {speed} · {eta}" |
| `progress.item` | "Item {i} of {n} · " |
| `progress.waitingNetwork` / `progress.waitingData` / `progress.paused` | "Waiting for connection" / "Waiting for data…" / "Paused at {p}%" |
| `progress.saving.photos` / `.library` / `.still` | "Saving to Photos…" / "Saving…" / "Still saving…" |
| `eta.seconds` / `.minutes` / `.hours` | "{n} s left" / "{n} min left" / "About {n} h left" |
| `done.photos` / `.library` / `.nPhotos` / `.partial` | "Saved to Photos" / "Saved to Library" / "Saved {n} items to Photos" / "Saved {k} of {n} items" |
| `done.partial.meta` | "{n} item couldn't be saved" / "{n} items couldn't be saved" |
| `done.meta` | "{Type} · {quality} · {size}" (e.g. "Video · 1080p · 24.1 MB") |
| `done.play` / `.share` / `.shareFirst` / `.saveToPhotos` / `.openLibrary` / `.retryN` / `.another` | "Play" / "Share" / "Share first" / "Save to Photos" / "Open Library" / "Retry {n} item" / "Save another" |
| `done.firstTip` / `done.firstTip.action` | "Next time, share straight from X. It's one tap." / "Show me" |
| `cancel.toast` / `cancel.resume` | "Download canceled" / "Resume" |
| `bg.toast` / `bg.view` | "Still saving in the background" / "View" |
| `stop.label` | "Stop download" |

**Quality sheet and Default quality**

| Key | String |
|---|---|
| `quality.title` | "Quality" |
| `quality.best` / `quality.saver` | "Best" / "Data saver" |
| `quality.footer` | "Sizes are estimates." |
| `quality.sizeUnknown` | "Size unknown" |
| `quality.section` | "Video {i} · {duration}" |
| `settings.quality.best` / `.sub` | "Best" / "Highest available resolution" |
| `settings.quality.saver` / `.sub` | "Data saver" / "Smallest available file" |
| `settings.quality.ask` / `.sub` | "Ask every time" / "Choose before each save" |

**Library**

| Key | String |
|---|---|
| `library.title` | "Library" |
| `library.search` | "Search saved posts" |
| `library.select` / `.done` / `.selectAll` / `.deselectAll` | "Select" / "Done" / "Select All" / "Deselect All" |
| `library.selectTitle` / `.nSelected` | "Select Items" / "{n} Selected" |
| `library.viewAs` / `.list` / `.grid` | "View as" / "List" / "Grid" |
| `library.show` / `.all` / `.videos` / `.gifs` / `.photos` | "Show" / "All" / "Videos" / "GIFs" / "Photos" |
| `library.section.inProgress` / `.today` / `.yesterday` / `.earlier` | "In progress" / "Today" / "Yesterday" / "Earlier" |
| `library.empty.title` / `.body` / `.cta` | "Nothing saved yet" / "Videos and GIFs you save show up here, ready to watch offline." / "Paste a link" |
| `library.noResults.title` / `.body` | "No results for “{q}”" / "Try a name, an @handle, or words from the post." |
| `library.filterEmpty.title` / `.body` / `.cta` | "No {GIFs} yet" / "Saved {GIFs} show up here." / "Show all" |
| `library.row.noText` | "{Type} from @{handle}" |
| `library.row.meta` | "{Type} · {quality} · {size}" (+ " · {i} of {n}") |
| `library.row.removed` | "File removed · Tap to download again" |
| `library.row.gone` | "No longer available on X" |
| `library.row.failed` | "Couldn't download · Retry" |
| `library.action.share` / `.savePhotos` / `.openInX` / `.copyLink` / `.delete` | "Share" / "Save to Photos" / "Open in X" / "Copy Link" (iOS) or "Copy link" (Android) / "Delete from Library" |
| `library.swipe.delete` | "Delete" |
| `toast.deleted` / `toast.deletedN` / `toast.undo` | "Deleted from Library" / "{n} items deleted" / "Undo" |
| `toast.linkCopied` / `toast.savedToPhotos` / `toast.offlineAction` | "Link copied" / "Saved to Photos" / "You're offline. Try again when you're connected." |
| `job.waiting` / `.paused` / `.failed` / `.saving` / `.saved` / `.readyToSave` | "Waiting…" / "Paused · Resume" / "Couldn't finish · Retry" / "Saving to Photos…" / "Saved" / "Ready to save" |
| `job.title.one` / `.many` | "{Type} from @{handle}" / "{n} items from @{handle}" |

**Player**

| Key | String |
|---|---|
| `player.removed.title` / `.body` / `.cta` | "This file was removed" / "Download it again to watch it here." / "Download again" |
| `player.broken.title` / `.delete` | "Couldn't play this file" / "Delete from Library" |
| `player.pip` | "Playing in Picture in Picture" |
| `player.counter` | "{i} of {n}" |
| `player.selected` | "Selected" |
| `player.skipBack` / `.skipForward` | "−10" / "+10" (bubble) |

**Settings**

| Key | String |
|---|---|
| `settings.title` | "Settings" |
| `settings.section.saving` / `.experience` / `.storage` / `.about` | "Saving" / "Experience" / "Storage" / "About" |
| `settings.defaultQuality` | "Default quality" |
| `settings.autoPhotos` | "Save to Photos automatically" |
| `settings.keepCopy` | "Keep a copy in Library" |
| `settings.autoShare` | "Save automatically when shared from X" |
| `settings.autoShare.footer` | "Shared posts save as soon as they open. You can always cancel." |
| `settings.clipboard` | "Clipboard suggestions" |
| `settings.clipboard.footer.ios` | "X Video only checks for a copied link. It never reads your clipboard until you paste." |
| `settings.clipboard.footer.android` | "X Video checks your clipboard for a post link when you tap the link field." |
| `settings.haptics` | "Haptics" |
| `settings.appearance` / `.system` / `.systemSub` / `.light` / `.dark` | "Appearance" / "System" / "Match your device" / "Light" / "Dark" |
| `settings.librarySize` / `.calculating` | "Library size" / "Calculating…" |
| `settings.clearFiles` | "Clear library files" |
| `settings.clearFiles.alertTitle` / `.alertBody` / `.confirm` / `.toast` | "Clear library files?" / "This removes {size} of saved files from X Video. Your history stays, and nothing in Photos is affected." / "Clear Files" / "Library files cleared" |
| `settings.clearHistory` | "Clear history" |
| `settings.clearHistory.alertTitle` / `.alertBody` / `.confirm` / `.toast` | "Clear history?" / "This removes every item and file from your Library. Nothing in Photos is affected." / "Clear History" / "History cleared" |
| `settings.storage.footer` | "Clearing doesn't remove anything from Photos." |
| `settings.version` / `.versionCopied` | "Version" / "Version copied" |
| `settings.whatsNew` / `.github` / `.privacy` / `.licenses` | "What's new" / "Source code on GitHub" / "Privacy promise" / "Open-source licenses" |
| `settings.footer.privacy` | "No accounts. No tracking. Everything stays on this device." |
| `settings.footer.affiliation` | "X Video isn't affiliated with X Corp." |
| `settings.bothOff.toast` | "X Video needs to keep the file somewhere." |
| `common.cancel` | "Cancel" |

**Onboarding, share tips, What's new**

| Key | String |
|---|---|
| `welcome.title` / `.subtitle` | "Welcome to X Video" / "Save videos and GIFs from X in a tap." |
| `welcome.share.title` / `.body` | "Share from X" / "In the X app, tap Share, then X Video. Saving starts right away." |
| `welcome.paste.title` / `.body` | "Or paste a link" / "Copy a post link and open X Video. We'll offer to paste it." |
| `welcome.private.title` / `.body` | "Private by design" / "No accounts, no sign-in, no tracking. Everything stays on your phone." |
| `welcome.photosNote` | "Photos access is only asked for the first time you save." |
| `welcome.cta` / `.howTo` | "Get Started" / "How to share from X" |
| `shareTips.title` | "How to share from X" |
| `shareTips.step1` / `.step2` / `.step3` | "Open a post in the X app." / "Tap Share, then More if X Video isn't in the first row." / "Choose X Video. Saving starts right away." |
| `shareTips.pin.ios` / `.pin.android` | "To keep X Video handy, tap More, then Edit, and add it to Favorites." / "Long-press X Video in the share sheet and choose Pin." |
| `shareTips.cta` | "Got it" |
| `whatsNew.title` / `.cta` | "What's new in {version}" / "Continue" |
| `whatsNew.v1` | "Save videos, GIFs, and photos from X posts." · "Share straight from the X app." · "A private Library you can watch offline." · "Light and dark appearance that matches your phone." |

**Privacy promise page** (`/settings/privacy`)

| Heading | Body |
|---|---|
| "No accounts, ever." | "X Video has no sign-up and no sign-in. It works without any profile at all." |
| "Nothing leaves your phone." | "Your Library, history, and settings stay on this device. There's no analytics, no ads, and no tracking." |
| "Only what's needed." | "To save a post, X Video asks X's public embed service for that one post and downloads its media from X's servers. Nothing else is sent anywhere." |
| "Your clipboard is yours." | iOS: "X Video only checks whether you copied a link. It reads the link only when you tap Paste." Android: "X Video looks for a post link only when you tap the link field, and only offers links to X posts." |
| "Photos access is add-only." | iOS: "X Video can add to your library but can't see your photos." Android: "Saved files go to Movies/X Video and Pictures/X Video." |
| "Open source." | "All of X Video's code is public on GitHub, so anyone can check these promises." |
| Footer (`footnote`) | "Network requests go only to cdn.syndication.twimg.com, video.twimg.com, and pbs.twimg.com." |

**Offline, toasts, crash, not found**

| Key | String |
|---|---|
| `offline.pill` / `.back` | "You're offline" / "Back online" |
| `crash.title` / `.body` | "Something went wrong" / "X Video hit an unexpected problem. Your saved videos are safe." |
| `crash.restart` / `.copy` / `.report` | "Restart" / "Copy details" / "Report on GitHub" |
| `details.title` / `.copy` / `.copied` | "Error details" / "Copy details" / "Details copied" |
| `notFound.toast` | "That link didn't open anything in X Video." |

Errors: §8.1 (titles and bodies there are final strings, keyed `error.<code>.title|body|primary|secondary`).

### 10.3 Accessibility strings

| Element | Label | Hint or value |
|---|---|---|
| SmartInput | "X post link" | "Paste or type a link to an X post." |
| Clear | "Clear link" | — |
| Chip | "Link to a post by @{handle}" | "Double-tap to edit the link." |
| iOS suggestion | "You copied a link. Use the Paste button to get the video." | — |
| Android suggestion | "Paste copied link to a post by @{handle}" | "Pastes the link and gets the video." |
| Dismiss suggestion | "Dismiss suggestion" | — |
| Capsule, ready | (visible label) | "Saves to Photos." / "Saves to your Library." |
| Capsule, progress | "Downloading {type}" | value "{p} percent, {eta}" |
| Stop | "Stop download" | "You can resume for a few minutes." |
| Media hero | "Video, {duration}" / "GIF" / "Photo" | "Double-tap to preview." |
| Media tile | "{Type} {i} of {n}, {duration}" | "Double-tap to include or exclude. Long-press to preview." · state "selected" / "not selected" |
| Author row | "{name}, {verified kind}, @{handle}, {date}" | — |
| Verified kinds | "verified account" / "verified organization" / "verified government account" | — |
| Stats | "{likes} likes, {replies} replies" | — |
| Quality row | "Quality, {label}, about {size}" | "Choose a different quality." |
| Quality option | "{label}, about {size}{, best quality \| , data saver}" | state "selected" |
| Library row | "{name}{, verified}. {text}. {Type}, {duration}, {quality}, {size}. Saved {date}." | "Double-tap to play." Actions: "Share", "Save to Photos", "Open in X", "Copy link", "Delete" |
| Removed row | "… File removed." | "Double-tap to download again." |
| Player scrubber | "Playback position" | value "{t} of {total}" · adjustable ±5 s |
| Player buttons | "Close", "More actions", "Play", "Pause", "Replay", "Skip back 10 seconds", "Skip forward 10 seconds", "Mute", "Unmute", "Picture in Picture", "Full screen", "Share" | — |
| Tabs | "Save", "Library", "Settings" (system adds "tab, 1 of 3") | Save tab with dot badge: "Save, download in progress" |
| OfflinePill | "You're offline" | — |

**Announcements** (`AccessibilityInfo.announceForAccessibility` on iOS, live regions on Android):

| Trigger | Text | Priority |
|---|---|---|
| Resolving starts | "Loading post" | Polite |
| 6 s slow | "Still working. X is slow to respond." | Polite |
| Ready | "Post from {name} is ready. {Type}, {duration}." | Polite |
| Download 25 / 50 / 75 % | "{p} percent" | Polite, at most every 3 s |
| Saving | "Saving to Photos" | Polite |
| Done | "Saved to Photos. {Type}, {quality}, {size}." | Assertive |
| Error (user action) | "{title}. {body}" | Assertive |
| Auto-retry starts / fires | "Retrying in {n} seconds" / "Retrying now" | Polite |
| Toast | "{message}. {action} available." | Polite |
| Offline / online | "You're offline" / "Back online" | Polite |

---

## 11. Platform adaptations

| Area | iOS | Android |
|---|---|---|
| Typography | SF Pro; `dynamicTypeRamp` per role; no letter spacing | Roboto/OEM; Material 3 sizes and tracking (§3.4); sp scaling |
| Icons | SF Symbols via `SymbolView`, weights match labels, `.fill` when selected | Material Symbols Outlined via `SymbolView`, weight 400 (500 in bars) |
| Tab bar | `NativeTabs`: Liquid Glass floating bar (iOS 26), standard translucent bar (<26) | `NativeTabs`: Material 3 navigation bar, `accentSubtle` pill indicator, labels always visible |
| Top of tab roots | Native large title; transparent glass header (26) or blur (<26) | Our `TopAppBar`: medium, 112 → 64 dp, collapses with scroll, title 28 → 22 sp, actions 48 dp |
| Pushed screens | Native back chevron + edge swipe | `arrow_back` in a 64 dp bar; system back |
| Sheets | `formSheet` with grabber and system radius (Liquid Glass sheet on 26); detents | `formSheet` as a Material bottom sheet: top radius 28, our own drag handle and title, at most 3 detents |
| Menus | `Link.Menu` (Library rows) and `MenuView` (SwiftUI `Menu`), with SF icons and a red destructive item | `MenuView` (Compose `DropdownMenu`) from ⋮; destructive item in `danger` text |
| Long-press | Context menu **with preview** (Library) | Enters **select mode** (Library); media tile long-press opens preview on both |
| Swipe actions | Swipe left to delete, full swipe commits | Swipe left to delete too (secondary path); main path is ⋮ or select mode |
| Paste | `ClipboardPasteButton` (no prompt), `hasUrlAsync()` suggestion on foreground | Text button "Paste" reads on tap; suggestion after the field gains focus; the system shows its own "pasted" toast (Android 12+) |
| Buttons | Capsule 52, secondary 44; highlight + scale on press | Capsule 56, secondary 48; ripple (+ scale on the capsule) |
| Switches | Native UISwitch (RN `Switch`, accent track) | Material 3 switch (`@expo/ui` `Switch`) |
| Toasts | Glass capsule above the dock, swipe down | Material 3 snackbar (inverse surface), swipe sideways |
| Confirmation | `Alert.alert` (UIAlertController, destructive in red) | `Alert.alert` (Material dialog) |
| Haptics | `impactAsync` / `notificationAsync` / `selectionAsync` | `performAndroidHapticsAsync` constants (Confirm, Reject, Segment_Tick, …) with API-level fallback |
| Back | Edge swipe, × buttons | System back and predictive gesture (predictive animation off in v1); the Save canvas intercepts back (§2.4) |
| Share entry | Hidden share extension opens the app; status bar "◁ X" to return | `ACTION_SEND` intent, `singleTask`; back returns to X |
| Saving location | Photos (Recents), add-only permission at first save; no albums (iOS can't create them with add-only access) | `Movies/X Video`, `Pictures/X Video`; no permission on 10+; runtime storage permission on 7–9 |
| Player extras | PiP, `VideoAirPlayButton`, zoom transition (18+) | Full screen via `enterFullscreen()`; no PiP button in v1 (P2: Android PiP) |
| Glass and blur | `GlassView` (26), `BlurView` system materials (<26) | Solid translucent surfaces; optional blur on API 31+ (P2) |
| Dark mode | `#000` canvas, `#1C1C1E` cards | Same tokens (consistent brand). Status and nav bar icons follow the theme. |
| Edge-to-edge | Safe areas from the system | Draw behind the system bars; nav bar background transparent; insets from `useSafeAreaInsets()` |
| Dynamic color | Not used | Not used (Iris everywhere, by design) |
| Text selection | Post text selectable (`selectable`) | Same |
| Large content | `accessibilityShowsLargeContentViewer` on icon-only buttons | (Not available) Labels and TalkBack handle it |
| Tablets | iPad: column 560, Split View safe; pointer hover adds `fillTertiary` on rows | Foldables and tablets: column 560, medium/expanded margins 24 |

---

## 12. Accessibility

**Targets:**
- WCAG 2.2 AA in both themes
- Complete VoiceOver and TalkBack support
- Dynamic Type up to iOS AX5 (about 310 %) and Android 200 % with no key action clipped
- Reduce Motion and Reduce Transparency honored
- Bold Text and Increase Contrast honored
- No information carried by color alone

### 12.1 System settings we listen to

One `AccessibilityProvider` at the root reads these once and then subscribes with `AccessibilityInfo.addEventListener`:

| Setting | Read / event | Effect |
|---|---|---|
| Screen reader | `isScreenReaderEnabled` / `'screenReaderChanged'` | Toasts last 10 s, player chrome never auto-hides, GIFs don't autoplay in cards |
| Reduce Motion | `useReducedMotion()` (Reanimated) / `'reduceMotionChanged'` | §4.3 |
| Cross-fade transitions (iOS) | `prefersCrossFadeTransitions` | Player opens with a fade |
| Reduce Transparency (iOS) | `isReduceTransparencyEnabled` / `'reduceTransparencyChanged'` | Solid chrome (§3.8) |
| Increase Contrast | iOS `isDarkerSystemColorsEnabled` / `'darkerSystemColorsChanged'`; Android `isHighTextContrastEnabled` / `'highTextContrastChanged'` | High-contrast tokens (§3.3), solid chrome |
| Bold Text (iOS) | `isBoldTextEnabled` / `'boldTextChanged'` | Every role's weight goes up one step (400→600, 500→600, 600→700). Text width is re-measured, never clipped. |
| Font scale | `PixelRatio.getFontScale()` (re-read on `Dimensions` change) | Accessibility layouts at ≥ 1.6 (§12.3) |

### 12.2 Screen reader structure and focus order

**Headers** (`accessibilityRole="header"`): screen titles (native ones are automatic), section headers ("Recently saved", "In progress", Settings sections), card titles (ErrorCard, EmptyState, Onboarding).

**Grouping:** one element each for the author row, stats, a Library row, a JobRow, a settings switch row, and an onboarding feature row. Interactive children inside a group (More, Stop) stay separate elements.

**Focus order:**

| Screen / state | Order |
|---|---|
| Save, idle | Title → SmartInput → Paste → (suggestion → Paste → Dismiss) → JobRows → Tips or Recents → privacy line → tab bar |
| Save, ready | Title → chip → Clear → media (tiles in reading order) → author row → More → text → Show more → stats → quality row → **dock capsule** → tab bar |
| Save, downloading | … → capsule (progress) → Stop → details text |
| Save, done | … → "Saved to Photos" group → Save another → Play → Share |
| Save, resolve error | Title → chip → Clear → error title → body → primary → secondary → Details |
| Library | Title → search → Select → More → section headers and rows in order |
| Player | Close → title → More → play/pause → skip → scrubber → mute → PiP → AirPlay → full screen → Share |
| Settings | Title → each section header followed by its rows → footers |
| Welcome | Glyph (hidden) → title → subtitle → three features → note → Get Started → How to share |

**Focus management:**
- When a sheet opens, focus moves to its title. When it closes, focus goes back to the control that opened it.
- After "Save another", focus moves to the SmartInput.
- After a delete with Undo, focus goes to the next row (or the previous one if it was last).
- The canvas never steals focus when content arrives on its own. Announcements are used instead (§10.3).

**Custom actions** (`accessibilityActions`) replace every gesture-only path:
- Library rows: Share, Save to Photos, Open in X, Copy link, Delete, and "Undo delete" while the toast is visible.
- Media tiles: Preview.
- JobRows: Stop / Resume / Retry, Show.
- Player: the scrubber is adjustable (±5 s).

**Alt text:** when X provides `ext_alt_text` for a media item, its label becomes "Photo: {alt text}" or "Video: {alt text}, 42 seconds".

### 12.3 Dynamic Type and large-text layouts

Layouts switch at font scale ≥ 1.6. Nothing is truncated that holds a key action; one-line truncation applies only to repeated metadata.

| Component | Default | Accessibility size |
|---|---|---|
| SmartInput | 52 \| 56, single line | Height grows with text (padding 14). The iOS paste control moves to a full-width row under the field (`ClipboardPasteButton` 44 tall). Android "Paste" moves to the same row. |
| Hint row | One line | Wraps, with no line limit |
| PostCard author row | Avatar on the left, two lines | Avatar above, name and handle each wrapping up to 2 lines |
| Stats | One line | Wraps |
| Quality row | Label on the left, value on the right | Label, then value under it, left-aligned |
| Capsule | 52 \| 56 | Grows with text (label capped at 2.0×). Label wraps to 2 lines instead of truncating. |
| Dock, progress | Capsule + stop side by side | Stop moves under the capsule as a full-width secondary button "Stop download" |
| Dock, done | Two buttons side by side, "Save another" at the top right | All buttons stack full-width: Play, Share, Save another |
| ErrorCard | Tile on the left of the text | Tile above the title |
| JobRow | Thumb + two lines + ring | Thumb above; title and meta wrap; the ring becomes a "Stop" text button |
| Library row | Thumb 64 + three lines | Thumb 64 above the text block; every line wraps (max 3 lines of post text) |
| Library grid | 3–4 columns | 2 columns; badges capped at 1.4× |
| Settings row | Value on the right | Value under the title |
| Toast | One or two lines | Up to 4 lines; the action moves under the text |
| Tab bar | System | System. iOS shows the Large Content Viewer on long-press, which is automatic for native tabs. |
| Player | Icons fixed size | Icons fixed; times capped at 1.6×; the title wraps to 2 lines |

### 12.4 Contrast and color

- Every text and essential-glyph pair in §3 is listed with its measured ratio, at AA or better.
- Text on media is always on a scrim or badge (`mediaBadge` 0.60 gives at least 5.74:1 even over white).
- Text on glass uses the "on glass" tokens, calculated for the worst case.
- **Never color alone:**
  - Selection = check glyph + border + checkbox state.
  - Errors = icon + title + body.
  - Success = check + "Saved" text.
  - Verification = badge + "verified" in the label.
  - Disabled = state, plus the label explains it ("Select something to save").
  - Focus = 2 pt ring.

### 12.5 Touch targets and spacing

- At least 44 × 44 pt on iOS and 48 × 48 dp on Android, using `hitSlop` where the visual is smaller (Clear, check circles, dismiss ×, player icons).
- At least 8 pt between neighboring targets. The stop button sits 8 from the capsule.

### 12.6 Timing

- Toasts stay 10 s while a screen reader is on, and pause while touched or focused.
- Undo is also available as a custom action on the row for as long as the toast is visible.
- Auto-retry never needs user action.
- Player chrome doesn't auto-hide while a screen reader is on.
- Nothing in the app depends on a time limit except the 5-min Resume, which is announced as "You can resume for a few minutes."

### 12.7 Keyboard and switch access

- Every control is focusable with a visible `focusRing`.
- Return submits the SmartInput.
- iPad/Android hardware keyboard shortcuts are P2: ⌘V / Ctrl+V paste and detect, Space plays and pauses in the player, ←/→ skip ±5 s, Esc closes sheets and the player. These need native key-command handling.

### 12.8 QA script (run before each release)

1. VoiceOver and TalkBack walk through flows A (share), B (clipboard), and C (paste), then the Library and player, without ever looking at the screen.
2. iOS AX5 and Android 200 %:
   - every screen
   - the capsule and dock actions are fully visible
   - no truncated buttons
3. Reduce Motion: no movement through space anywhere.
4. Reduce Transparency and Increase Contrast: all chrome is solid and readable.
5. Bold Text: no clipping.
6. Both themes, on iPhone SE (375 × 667), a Pro Max size, an iPad in Split View, Android 7 (API 24), Android 14+, and a foldable.

---

## 13. App icon and splash

### 13.1 Concept: "Play, turned into Save"

A rounded play triangle rotated 90° so it points **down** at a short Iris bar, like an arrow landing in a tray. It reads as video and saving at once.
- It is **not** an "X", contains no letters, and has no bird or any other reference to X Corp.'s marks.
- Neutral glyph on a deep graphite background.

### 13.2 Master geometry (1024 × 1024 canvas)

**Base glyph** (used as-is for the Android adaptive foreground and the splash; scaled for iOS):
- Triangle:
  - An equilateral triangle with side 360, corners rounded with radius 48, top edge at y = 326.
  - Unrounded vertices: (332, 326), (692, 326), (512, 637.8).
  - Each corner arc touches its two edges at 48 × √3 = 83.1 from the vertex.
- Bar: x 367–657, y 642–698, rx 28. It matches the triangle's visual width (290).
- Visual bounds: x 367–657, y 326–698, so the center is (512, 512). The rounded tip's arc is centered at (512, 541.8), so its lowest point is y = 589.8, leaving a 52 px gap above the bar. The side arcs are centered at (415.1, 374) and (608.9, 374), so the triangle's widest points are x = 367.1 and 656.9, lining up with the bar's ends.

```svg
<!-- base-glyph.svg : 1024×1024, transparent -->
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024">
  <defs>
    <linearGradient id="iris" x1="367" y1="0" x2="657" y2="0" gradientUnits="userSpaceOnUse">
      <stop offset="0" stop-color="#8C87FF"/>
      <stop offset="1" stop-color="#5A52F5"/>
    </linearGradient>
  </defs>
  <path fill="#FFFFFF" d="M415.1 326 H608.9 A48 48 0 0 1 650.4 398 L553.6 565.8 A48 48 0 0 1 470.4 565.8 L373.6 398 A48 48 0 0 1 415.1 326 Z"/>
  <rect x="367" y="642" width="290" height="56" rx="28" fill="url(#iris)"/>
</svg>
```

### 13.3 iOS icon (1024 × 1024, full bleed, no corner mask; the system applies it)

- **Background:** a vertical linear gradient from `#22222A` (y = 0) to `#0B0B0E` (y = 1024).
- **Glyph:** the base glyph scaled ×1.376 around (512, 512), so it fills half the icon's height. Absolute coordinates:

```svg
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="0" y2="1024" gradientUnits="userSpaceOnUse">
      <stop offset="0" stop-color="#22222A"/><stop offset="1" stop-color="#0B0B0E"/>
    </linearGradient>
    <linearGradient id="iris" x1="312.5" y1="0" x2="711.5" y2="0" gradientUnits="userSpaceOnUse">
      <stop offset="0" stop-color="#8C87FF"/><stop offset="1" stop-color="#5A52F5"/>
    </linearGradient>
  </defs>
  <rect width="1024" height="1024" fill="url(#bg)"/>
  <path fill="#FFFFFF" d="M378.67 256.06 H645.33 A66.05 66.05 0 0 1 702.44 355.14 L569.24 586.03 A66.05 66.05 0 0 1 454.76 586.03 L321.56 355.14 A66.05 66.05 0 0 1 378.67 256.06 Z"/>
  <rect x="312.48" y="690.88" width="399.04" height="77.06" rx="38.53" fill="url(#iris)"/>
</svg>
```

- **Icon Composer** (`assets/expo.icon`, already referenced by `ios.icon`) layers:
  1. Background fill: the gradient above, defined in Icon Composer (not an image).
  2. Group "Glyph" with two layers, `triangle.svg` (white) and `bar.svg` (Iris gradient). Liquid Glass on, specular on, translucency 0, neutral shadow.
- **Appearances:**
  - **Default:** as above.
  - **Dark:** background `#000000` → `#121216`, glyph unchanged.
  - **Tinted / clear:** triangle white at 100 %, bar white at 70 %; the system tints both.
- **Small sizes:** at 40 px the triangle is still 20 px tall. No detail is lost because the glyph has none.

### 13.4 Android adaptive icon

| Layer | Spec |
|---|---|
| Canvas | 108 × 108 dp (xxxhdpi export 432 × 432 px). The 1024 master maps to 108 dp. |
| Safe zone | Glyph inside the centered **66 dp** circle (radius 312.9 px on the master). The farthest glyph point (the bar's corners) is 236 px from the center ✓. |
| `foregroundImage` | The base glyph (§13.2), unscaled, on transparent. Height ≈ 39 dp of the 72 dp that stays visible after masking. |
| `backgroundImage` | The same vertical gradient, `#22222A` → `#0B0B0E`. `backgroundColor` fallback `#16161B`. |
| `monochromeImage` | The base glyph as one solid color (white, alpha only); the bar at full alpha. Android 13+ themed icons tint it. |
| Legacy (API < 26) | Generated from the iOS master by Expo |

Update `app.json`: replace the template's `#E6F4FE` background and the `android-icon-*` PNGs with these exports.

### 13.5 Splash

```json
["expo-splash-screen", {
  "backgroundColor": "#F2F2F7",
  "image": "./assets/images/splash-mark.png",
  "imageWidth": 144,
  "resizeMode": "contain",
  "dark": { "backgroundColor": "#000000", "image": "./assets/images/splash-mark-dark.png" }
}]
```

- `splash-mark.png`:
  - 720 × 720 px transparent, at 1×, 2×, and 3×.
  - Holds the base glyph translated to center: every triangle coordinate offset by (−152, −152), the bar at x 215, y 490, 290 × 56, rx 28.
  - Light version: triangle `#000000`, bar `#4B44F0`. Dark version: triangle `#FFFFFF`, bar `#8C87FF`.
  - At `imageWidth: 144` the glyph shows about 58 × 74 pt.
  - The farthest glyph point is 236 px from the center, which is 65.6 % of the half-width. That keeps it inside Android 12+'s circular icon mask (≈ 66.7 %).
- The splash background **matches `bgCanvas`**, so the hand-off is only the glyph fading out (iOS `SplashScreen.setOptions({ duration: 250, fade: true })`).
- No animated overlay and no spinner. Remove the template's `AnimatedSplashOverlay`.
- **Android 12+:** the system draws the image inside its splash icon area and masks it to a circle. Confirm on a device that the bar's ends aren't clipped. If they are, scale the glyph to 90 % within the same canvas.

### 13.6 In-app mark (`AppGlyph`)

An `react-native-svg` component that renders §13.3 at any size, for onboarding (72 pt), About, and crash. The corner radius is 22.37 % of the size (Apple's continuous curve, approximated with `borderCurve: 'continuous'` on a clipping view). Accessibility label "X Video app icon", or hidden next to the "X Video" title.

---

## 14. Implementation notes

### 14.1 Theme plumbing

- **Tokens:** `src/design/tokens.ts` exports `light`, `dark`, `lightHC`, and `darkHC` token objects with the same keys.
- **`useTheme()`:**
  - Returns the right set based on `useColorScheme()` and the high-contrast flag.
  - Wraps `ThemeProvider` from `expo-router` (`DefaultTheme` and `DarkTheme` with `colors.primary = accent`, `background = bgCanvas`, `card = surfaceCard`, `border = separator`).
- **Appearance override:** `Appearance.setColorScheme('light' | 'dark' | 'unspecified')`, persisted and applied before the first render. Keep `userInterfaceStyle: "automatic"` in `app.json`.
- **System background:** `expo-system-ui` `setBackgroundColorAsync(bgCanvas)` whenever the scheme changes. This prevents flashes behind the keyboard and during rotation.
- **Platform colors:** use only our tokens. The `Color.ios.*` and `Color.android.dynamic.*` APIs from expo-router are deliberately **not** used for brand surfaces, so both platforms render identical colors.

### 14.2 Effects and the APIs behind them

| Effect | API |
|---|---|
| Tabs, badge, iOS 26 accessory | `NativeTabs`, `NativeTabs.Trigger`, `.Trigger.Icon`/`.Label`/`.Badge`, `NativeTabs.BottomAccessory`, `usePlacement()` (`expo-router/native-tabs`) |
| Large titles, header search, toolbar | `Stack` options `headerLargeTitleEnabled`, `headerSearchBarOptions`, `Stack.Toolbar` (`placement="right"` / `"bottom"`), `Stack.Toolbar.Button`, `Stack.Toolbar.Menu` |
| Sheets | `presentation: 'formSheet'` + `sheetAllowedDetents`, `sheetGrabberVisible`, `sheetCornerRadius` (Android), `sheetExpandsWhenScrolledToEdge` |
| Zoom to Play (iOS 18+) | `<Link href={'/player/' + id} asChild><Link.AppleZoom><Thumb/></Link.AppleZoom></Link>` + `Link.AppleZoomTarget` around the video. Call `usePreventZoomTransitionDismissal()` while scrubbing or while a photo is zoomed in. |
| Library context menu (iOS) | `Link.Preview` + `Link.Menu` + `Link.MenuAction` (`destructive` for Delete) |
| Android overflow menus | `MenuView` from `@expo/ui/community/menu` |
| Switches | RN `Switch` (iOS) · `@expo/ui` `Switch` in `<Host matchContents>` (Android) |
| Glass | `GlassView`, `GlassContainer`, `isLiquidGlassAvailable()` (`expo-glass-effect`); fallback `BlurView` (`expo-blur`) |
| Gradients (shimmer, scrims, icon) | `expo-linear-gradient`; RN `experimental_backgroundImage` CSS gradients are fine for static scrims |
| Shadows | RN `boxShadow` (New Arch); `elevation` on API < 28 |
| Capsule morph | Reanimated shared values for `width`, `progress`, `phase`; `interpolateColor` for the fill; two-layer label clipped by an `overflow: 'hidden'` view whose width is the fill width |
| Check draw, rings | `react-native-svg` `Path` / `Circle` + `Animated.createAnimatedComponent` + `useAnimatedProps` (`strokeDashoffset`) |
| Layout animation | Reanimated `LinearTransition`, `FadeIn`, `FadeOut`, `entering` / `exiting`, `ReduceMotion.System` |
| Android collapsing app bar | `useAnimatedScrollHandler` → title font size and translate interpolation |
| Gestures | Gesture Handler 3 hooks: `usePanGesture` (player dismiss, scrubber), `usePinchGesture`, `useTapGesture` (single and double tap via `useExclusiveGestures`), `useLongPressGesture` (Android select mode), `ReanimatedSwipeable` (row delete) |
| Keyboard | `Keyboard` listeners hide the dock; `useAnimatedKeyboard` only if the dock ever needs to follow the keyboard (it doesn't in v1) |
| Haptics | `expo-haptics` through `src/design/haptics.ts` |
| Clipboard | `expo-clipboard`: `ClipboardPasteButton`, `isPasteButtonAvailable`, `hasUrlAsync` (iOS), `hasStringAsync`, `getStringAsync`, `addClipboardListener` |
| Network | `expo-network` `useNetworkState()` |
| Downloads | `expo-file-system` `File.createDownloadTask(url, dest, { onProgress, sessionType: 'background' })` → `downloadAsync`, `pauseAsync`, `resumeAsync`, `cancel`; free space from `Paths.availableDiskSpace` |
| Saving | `expo-media-library` `Asset.create(...)`, `requestPermissionsAsync(true)` / `usePermissions({ writeOnly: true })` |
| Share | `expo-sharing` `shareAsync(uri, { mimeType, UTI })` |
| Open in X | `Linking.openURL(canonicalPostUrl)`, which opens the X app if it's installed, otherwise the browser |
| GitHub, releases | `expo-web-browser` `openBrowserAsync` |
| Video | `expo-video` `useVideoPlayer`, `VideoView`, `VideoAirPlayButton`, `useEvent` (from `expo`) for `playingChange` / `statusChange` / `timeUpdate` |
| Images | `expo-image` (`cachePolicy`, `recyclingKey`, `priority`, `transition`, `blurRadius`, `placeholderContentFit` matching `contentFit`) |
| Symbols | `expo-symbols` `SymbolView` with `fallback={<LucideIcon/>}` |
| Splash | `expo-splash-screen` `preventAutoHideAsync()` at module scope, `hide()` after the first layout, `setOptions({ duration: 250, fade: true })` |
| Share entry | `expo-share-intent` `ShareIntentProvider`, `useShareIntentContext()`, `getShareExtensionKey()`; `+native-intent.tsx` |
| Version | `expo-application` |
| Accessibility | `AccessibilityInfo` (§12.1), `accessibilityShowsLargeContentViewer` / `accessibilityLargeContentTitle` (iOS), `accessibilityLiveRegion` (Android) |

### 14.3 Performance

- **Progress updates:**
  - `onProgress` writes to the job store at most 4 times a second.
  - Components use narrow zustand selectors, so a progress tick re-renders only the capsule label and the details text.
  - The fill animates on the UI thread with a 250 ms linear timing between samples, which is smooth at 60 and 120 Hz.
- **Animation:** all on the UI thread (worklets). Never set React state every frame. The React Compiler is on (`experiments.reactCompiler`), so keep components pure and props stable.
- **Library list:** `FlatList` with `getItemLayout` based on row height × font scale, `windowSize={7}`, `initialNumToRender={10}`, `maxToRenderPerBatch={8}`, `removeClippedSubviews` on Android. Thumbnails use `expo-image` with `recyclingKey`, `cachePolicy="disk"`, and `allowDownscaling`.
- **Image sizes:** ask `pbs.twimg.com` for what's needed (`?name=small` for thumbnails and the grid, `medium` or `large` for the hero by `width × scale`) and the `_400x400` avatar. Thumbnails are saved locally when the item is saved, so the Library never needs the network.
- **Glass and blur:** chrome only. One `GlassView` per floating element, never inside list cells. `BlurView` only on iOS < 26.
- **Shimmer:** one gradient per skeleton, paused off-screen or in the background.
- **GIFs:** they animate only on the Save card and in the player. Library grids and rows show still posters.
- **Video players:** one inline preview player at a time. `useVideoPlayer` releases it on unmount. The preview player stops when a download starts.
- **Startup:** the Library index and recents load after the first frame. Sheets and the player are separate routes, evaluated on demand.
- **Icons:** `lucide-react-native` is imported per icon (tree-shaken) and used only as a fallback.

### 14.4 Build-level checklist

| Item | Change |
|---|---|
| `app.json` `name` / `slug` / `scheme` | "X Video" / `x-video` / `xvideo` |
| iOS `infoPlist` | `NSPhotoLibraryAddUsageDescription` (§10.2) |
| `expo-media-library` plugin | Write-only usage (no read permission) |
| `expo-video` plugin | `supportsPictureInPicture: true`, `supportsBackgroundPlayback: false` |
| `expo-share-intent` plugin | iOS activation rules: one web URL plus text; Android filters: `text/*` |
| `expo-splash-screen` plugin | §13.5 |
| Icons | `ios.icon` (`expo.icon` layers per §13.3), `android.adaptiveIcon` per §13.4 |
| `predictiveBackGestureEnabled` | `false` (v1) |
| `ios.supportsTablet` | `true` (centered 560 column) |

### 14.5 How this spec meets PRODUCT.md's quality bar

| PRODUCT.md requirement | How it's met here |
|---|---|
| Link detection < 16 ms | Local parser, run in the same frame (§4.2 C) |
| Skeleton within 100 ms | §4.2 C, §9.2 |
| Haptic on every meaningful step | §5 |
| 60/120 fps UI thread | §14.3 |
| Reduce Motion | §4.3 |
| VoiceOver / TalkBack labels and hints | §10.3, §12.2 |
| Dynamic Type ≥ 200 % without clipping key actions | §3.4 caps, §12.3 |
| 44 × 44 targets | §3.5, §12.5 |
| WCAG AA in both themes | §3.1–3.3 measured ratios |
| Progress announced at milestones | §6.4, §10.3 |
| Light and dark first-class, following the system | §3, §14.1 |
| No layout jank | Reserved hint row, locked button widths, skeleton matches the final layout, dock height animates with the `standard` spring |
| No sign-in anywhere | Hard rules, §8.3 cleaner + CI tests, copy rules §10.1 |
| Private by design | Only the three X hosts; no analytics; clipboard rules §6.3 |
