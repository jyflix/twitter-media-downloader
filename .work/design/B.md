# X Video — Design Specification B · "Signature Expressive"

> **Direction name:** *Volt on Ink* · **Spec version** 1.0 · 2026-12-13
> **Platforms:** iOS 16.4+ and Android 7.0+ (API 24). Phones first; tablets get a centered column (max 560 pt).
> **Stack:** Expo SDK 58 · React Native 0.88 (New Architecture, Hermes) · React 19.3 · TypeScript · expo-router 58 · Reanimated 4.7 · Gesture Handler 3.3.
> **Source of truth for behavior:** `docs/PRODUCT.md`. This document decides how the app looks, moves, feels (haptics) and reads. If the two disagree on behavior, PRODUCT.md wins.

**Non-negotiables built into every screen**

1. X post links only. Every other link gets a kind, specific "not supported" message.
2. **No sign-in, login, accounts or cookies, anywhere, ever.** No string, button or hint suggests signing in, including for protected, age-restricted or sensitive posts. X's own reason text is cleaned before it is shown (§8.3).
3. Private by design. No analytics or tracking. Nothing leaves the phone except requests to X's public endpoints and media CDN.
4. Every state is designed (§7). There are no dead ends: every error has a primary way forward.
5. The brand never borrows X Corp's logo. The mark is "The Drop" (§13). The letter "X" appears only as plain text set in our own typeface.

Units: `pt` = iOS points = Android dp = React Native layout units. Colors are sRGB hex. Durations are in ms. "Volt" = the brand gradient `#D6FF3D → #2FEFE0`. "Ink" = the near-black neutral family.

---

## 0. One-page summary

| Topic | Decision |
|---|---|
| Concept | **Volt on Ink.** Near-black violet-ink canvas. One acid-lime→aqua charge (Volt) lights only the element that matters right now. A chunky display grotesque for headlines and numbers. |
| Signature moments | **A · The Morph**: the input grows into the post card. **B · The Charge**: the Save button fills with live liquid progress. **C · The Snap**: the button snaps into a Volt disc, a check draws itself, and the disc turns into Play · Share · Save another. |
| Navigation | Native tabs **Save · Library · Settings**. Save is one stateful screen (no pushes). Player = full-screen modal. Quality, item actions and error details = form sheets. Share-from-X lands on Save, already resolving. |
| Palette | Dark-first. Canvas `#0A0A0D`, surface `#121216`, text `#F4F4F7`, Volt `#D6FF3D→#2FEFE0`, ink-on-volt `#0A0A0D`. Light = "paper": canvas `#F3F3F6`, white cards, ink text `#0D0D12`. Rule: **Volt carries ink; on paper, thin things are ink.** |
| Type | **Bricolage Grotesque** 700/800 for display, buttons and big numerals (tabular). **Inter** 400/500/600/700 for text. Both OFL, embedded with the expo-font config plugin. Full Dynamic Type support. |
| Motion | 4 springs (snappy, smooth, bouncy, gentle) plus 1 special (snap). Everything runs on the UI thread. Each signature moment has a Reduce Motion crossfade version. |
| Icon | "The Drop": a liquid-filled, downward rounded triangle over a base bar, in Volt on ink. Abstract save glyph. Not an X logo. |

---

## 1. Concept

### 1.1 Direction: "Volt on Ink"

The canvas is a near-black ink with a faint violet cast. One charge of energy, Volt, lights up only the thing that matters right now. Bricolage Grotesque, a chunky display grotesque with ink traps, sets headlines and numbers. Inter sets everything you read. The app feels like a precision instrument with a pulse. It stays quiet until you hand it a link, then it reacts: the link *becomes* the post, the Save button fills like a battery, and the save lands with a crisp snap.

### 1.2 Principles

1. **One Volt at a time.** In any state, exactly one element carries a Volt fill or the Volt gradient: the next best action, or the live status. If two things glow, one of them is wrong. (Thin accents such as focus rings and text buttons don't count, and they stay sparse.)
2. **Motion is status.** Every animation reports a real event: a link was understood, bytes are arriving, a file was saved. Nothing loops for decoration, and nothing moves while idle.
3. **Never wait for the show.** Signature motion runs on the UI thread and never blocks input. The post can be used the frame it arrives. The success moment takes at most 1 s and can be interrupted.
4. **Calm ink, plain words.** Neutral surfaces, short sentences, no blame, no dark patterns, no sign-in. Errors say what happened and offer one way forward.
5. **Native bones, branded skin.** Tab bars, sheets, menus, share sheets, permission prompts and haptics are the system's own. Our expression lives inside the content: type, Volt, and three moments.

### 1.3 Mood

Nocturnal, electric, confident, a little playful. The reference is pro-audio hardware and night-time sports broadcast graphics, not social-media blue. The light theme is "paper": white cards, ink type, and Volt kept for big filled shapes.

- Mood words: *charged · precise · quick · warm in the details*.
- Avoid: *neon gamer, glitch, cute, corporate blue*.

### 1.4 Signature moments (full choreography in §4.4)

| # | Name | Trigger | What the user sees | What it tells them |
|---|---|---|---|---|
| A | **The Morph** | A valid X link is pasted, shared, picked from the clipboard or submitted | The input field grows into the post card. The link text shrinks into a chip at the top. Skeleton blocks rise inside, and a thin scanline sweeps while the post resolves. | "Got it: this link is that post." Nothing jumps to a new screen. |
| B | **The Charge** | Tapping Save, until all bytes arrive | The Save button drains to a sliver, then refills left to right with live Volt liquid. Its wave front moves faster when the download is faster. The label flips from light to ink as the liquid passes under it. | Real progress and real speed. A stalled download looks still. |
| C | **The Snap** | The file is saved | The full button snaps into a 56 pt Volt disc. A check draws itself, and two rings and eight sparks pop once. The disc then resolves into **Play · Share · Save another**. | Done and safe, plus what to do next. Total time ≤ 1 s. |

Optional P2 micro-moment, **Lift-off**: on a cold launch from the app icon, the splash mark flies into the top-left lockup (§4.4.1).

---

## 2. Information architecture and navigation

### 2.1 Structure at a glance

```
Root <Stack> (headerless, providers)
├── (tabs)  <NativeTabs>
│     ├── Save       index            One screen, many states: the whole save flow (§7.1)
│     ├── Library    library/         <Stack>: large title, search, filter chips, list/grid
│     └── Settings   settings/        <Stack>: settings + default quality, privacy, what's new, licenses
├── player/[id]      fullScreenModal  Video / GIF / photo viewer
├── quality          formSheet        Quality picker for the current post (pick or ask-every-time mode)
├── item/[id]        formSheet        Library item actions
├── error-details    formSheet        Technical details for the current error (copyable)
└── onboarding       fullScreenModal  First run only
```

**Why one stateful Save screen?** Saving is a single linear flow. A screen that morphs keeps the user's context (no push or pop), works the same when launched from the share sheet, and keeps back behavior simple. Library and Settings are browse surfaces, so they get native headers and stacks.

### 2.2 Route files (`src/app/`)

```
src/app/
├── _layout.tsx                 Root Stack. Providers: GestureHandlerRootView, SafeAreaProvider,
│                               ThemeProvider (tokens + Appearance override), share-intent provider,
│                               ErrorBoundary (crash screen §7.8), ToastHost, OfflineBanner, haptics.
├── +native-intent.tsx          Maps share-extension and deep-link URLs to routes (§2.6). Never throws.
├── +not-found.tsx              "This page doesn't exist" → "Go to Save".
├── (tabs)/
│   ├── _layout.tsx             <NativeTabs> (§2.4)
│   ├── index.tsx               Save (Home)
│   ├── library/
│   │   ├── _layout.tsx         <Stack> with large title + Stack.SearchBar
│   │   └── index.tsx           Library
│   └── settings/
│       ├── _layout.tsx         <Stack> with large title
│       ├── index.tsx           Settings
│       ├── quality.tsx         Default quality (radio list)
│       ├── privacy.tsx         Privacy promise
│       ├── whats-new.tsx       What's new
│       └── licenses.tsx        Open-source licenses
├── player/[id].tsx             ?index=<n> for multi-item posts
├── quality.tsx                 ?mode=pick|ask&media=<index>
├── item/[id].tsx
├── error-details.tsx
└── onboarding.tsx
```

Non-route code lives outside `src/app/`: `src/theme/` (tokens, fonts, motion, haptics), `src/components/`, `src/features/save/` (state machine, queue), `src/features/library/`, `src/strings/en.ts` (the single strings module PRODUCT.md requires), and `src/engine/` (link parsing and the X client, which already exists).

### 2.3 Navigator configuration

```tsx
// src/app/_layout.tsx (excerpt)
export const unstable_settings = { anchor: '(tabs)' }; // SDK 58: initialRouteName was removed

<Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: c.bg.canvas } }}>
  <Stack.Screen name="(tabs)" />
  <Stack.Screen name="player/[id]" options={{
    presentation: 'fullScreenModal', animation: 'fade', animationDuration: 220,
    autoHideHomeIndicator: true, statusBarStyle: 'light', contentStyle: { backgroundColor: '#000000' },
  }} />
  <Stack.Screen name="quality" options={{
    presentation: 'formSheet', sheetAllowedDetents: [0.62, 0.95], sheetInitialDetentIndex: 0,
    sheetGrabberVisible: true, sheetCornerRadius: 28, sheetExpandsWhenScrolledToEdge: true,
    contentStyle: { backgroundColor: c.bg.elevated },
  }} />
  <Stack.Screen name="item/[id]" options={{
    presentation: 'formSheet', sheetAllowedDetents: 'fitToContents',
    sheetGrabberVisible: true, sheetCornerRadius: 28, contentStyle: { backgroundColor: c.bg.elevated },
  }} />
  <Stack.Screen name="error-details" options={{
    presentation: 'formSheet', sheetAllowedDetents: [0.5, 0.95],
    sheetGrabberVisible: true, sheetCornerRadius: 28, contentStyle: { backgroundColor: c.bg.elevated },
  }} />
  <Stack.Screen name="onboarding" options={{
    presentation: 'fullScreenModal', animation: 'fade', gestureEnabled: false,
  }} />
</Stack>
```

- Android form sheets render **no native header**. Every sheet draws its own title row inside its content (§6.20), on both platforms, so they look the same.
- Library and Settings stacks: `headerLargeTitleEnabled: true` (iOS), `headerLargeTitleStyle: { fontFamily: Bricolage 800, fontSize: 34 }`, `headerTitleStyle: { fontFamily: Inter 600, fontSize: 17 }`, `headerTransparent` + `headerBlurEffect: 'systemChromeMaterial'` on iOS ≤ 18. On iOS 26 the system draws scroll-edge effects. On Android: solid `bg.canvas` header, no shadow, title in Bricolage 800 24.

### 2.4 Tabs

```tsx
// src/app/(tabs)/_layout.tsx (excerpt)
import { NativeTabs } from 'expo-router/native-tabs';
const iosTint = DynamicColorIOS({ dark: '#D6FF3D', light: '#0D0D12' });

<NativeTabs
  tintColor={Platform.OS === 'ios' ? iosTint : undefined}
  labelStyle={{ fontSize: 12, fontWeight: '600' }}            // system font on purpose
  iconColor={Platform.OS === 'android' ? { default: c.text.secondary, selected: '#0A0A0D' } : undefined} // Android: ink icon on the Volt pill
  indicatorColor="#D6FF3D"                                      // Android active pill, both themes
  rippleColor={c.state.ripple}
  backgroundColor={c.bg.surface}                                // Android, and iOS ≤ 18
  tabBarRespectsIMEInsets={false}                               // Android: keyboard covers the tab bar
>
  <NativeTabs.Trigger name="index">
    <NativeTabs.Trigger.Icon sf={{ default: 'arrow.down.circle', selected: 'arrow.down.circle.fill' }} md="download" />
    <NativeTabs.Trigger.Label>Save</NativeTabs.Trigger.Label>
    {saveBadge && <NativeTabs.Trigger.Badge />}
  </NativeTabs.Trigger>
  <NativeTabs.Trigger name="library" disableTransparentOnScrollEdge>
    <NativeTabs.Trigger.Icon sf={{ default: 'play.square.stack', selected: 'play.square.stack.fill' }} md="video_library" />
    <NativeTabs.Trigger.Label>Library</NativeTabs.Trigger.Label>
  </NativeTabs.Trigger>
  <NativeTabs.Trigger name="settings">
    <NativeTabs.Trigger.Icon sf={{ default: 'gearshape', selected: 'gearshape.fill' }} md="settings" />
    <NativeTabs.Trigger.Label>Settings</NativeTabs.Trigger.Label>
  </NativeTabs.Trigger>
</NativeTabs>
```

| Tab | Purpose | Badge rule | Re-tap behavior |
|---|---|---|---|
| **Save** | Home and the whole save flow | Dot (`<Trigger.Badge />` with no children) while a save is running or a finished save is unseen, and the user is on another tab. Cleared when Save is focused. | If idle: focus the input. Otherwise: no-op. |
| **Library** | Everything saved | None | Native scroll-to-top is unavailable with FlatList in NativeTabs (documented limitation). Accepted. |
| **Settings** | Preferences, storage, about | None | Native pop-to-root |

Notes:
- All tab screens render eagerly (NativeTabs behavior). Keep Library and Settings cheap on mount: read cached data, lazy-load thumbnails.
- `minimizeBehavior` is **not** used. FlatList (Library) does not support minimize-on-scroll, and a tab bar that minimizes only on some tabs feels inconsistent.
- iOS 26 `NativeTabs.BottomAccessory` hosts the **mini progress accessory** while a save runs and the user is on Library or Settings (§6.11.2). Its state lives outside the accessory, because two instances render (`regular` and `inline` placement).
- On iOS 26 the tab bar is Liquid Glass and `backgroundColor` is ignored (documented). On iOS ≤ 18 the tab bar is solid `bg.surface` with the system hairline.

### 2.5 Entry points

| # | Entry | Path | First thing the user sees |
|---|---|---|---|
| 1 | App icon, first run | `onboarding` modal over Save | Onboarding (§7.7). "Start saving" dismisses it to Save idle. |
| 2 | App icon, later | Save tab, last state restored if a save was running, otherwise idle | Save idle with Recently saved |
| 3 | **Share from X** (primary flow) | iOS share extension / Android `ACTION_SEND text/plain` → `+native-intent` → `/?source=share` | Save, already in the **resolving** state with the skeleton card. The first frame after the splash is the skeleton. |
| 4 | Clipboard | On foreground (§6.2) | Save idle plus a clipboard suggestion |
| 5 | Deep link | `xvideo://save?url=<encoded>` | Same as share, with `source=deeplink` |
| 6 | Library re-download | Tap a "File removed" item | Save resolving, with `source=library` |

- **First-ever launch via share skips onboarding.** The user came to do one job. Onboarding shows once on the next icon launch, condensed to its privacy row and the "Share from X" card.
- **Scheme:** set `"scheme": "xvideo"` in app config (it is currently the template's `tpl`). Universal links for x.com cannot be claimed and are not attempted.
- **Share while a modal is open:** call `router.dismissAll()`, then `router.navigate('/?source=share')`.
- **Share while another save is running:** the running job continues in the background queue. Save switches to the new post. A compact chip at the top of Save reads "1 save in progress" and links to Library (§7.1.18).

### 2.6 `+native-intent.tsx` mapping (library-agnostic; must never throw)

| Incoming URL | Example | Redirect to |
|---|---|---|
| expo-share-intent iOS extension | `xvideo://dataUrl=xvideoShareKey` | `/?source=share` |
| expo-sharing receive | any URL whose `new URL(path).hostname === 'expo-sharing'` | `/?source=share` |
| Android SEND intent | handled by the share library; the app opens with a share payload | `/?source=share` |
| Save deep link | `xvideo://save?url=https%3A%2F%2Fx.com%2Fnasa%2Fstatus%2F1` | `/?url=<decoded>&source=deeplink` |
| Raw X post URL (if delivered) | `https://x.com/nasa/status/1` | `/?url=<same>&source=deeplink` |
| `xvideo://library`, `xvideo://settings` | | `/library`, `/settings` |
| Anything else, or a parse failure | | `/` (fallback, no error UI) |

Save reads `source` and `url` once, then clears them with `router.setParams({ url: undefined, source: undefined })` so a re-render or back navigation never starts the flow again. For a share, it reads the payload (`text` + `webUrl`) from the share provider and runs the engine's link finder: the first X post link wins. If no X post link is found, Save shows the "no link" error card (§8, `invalid_link` share variant).

### 2.7 Back behavior

| Context | iOS | Android back (button or gesture) |
|---|---|---|
| Save · typing | Tap outside or scroll dismisses the keyboard | System closes the keyboard first |
| Save · resolving | "×" on the link chip cancels | Back cancels the resolve and reverse-morphs to idle. The link stays in the input. |
| Save · ready / error / done | "×" on the link chip resets (reverse morph) | Back resets to idle (reverse morph) |
| Save · downloading / saving | n/a | Back leaves the app as usual. The download continues and the badge dot appears. |
| Library / Settings sub-pages | Native edge swipe | Native back |
| Player | Swipe down, or the × button | Back closes |
| Sheets | Swipe down, or tap the dimmed area | Back closes the sheet |
| Onboarding | No swipe. Use "Start saving". | Back does the same as "Start saving" |

Implementation: on Save, register `BackHandler` in `useFocusEffect` and return `true` only in resolving, ready, error and done. `app.json` currently sets `predictiveBackGestureEnabled: false`. Keep it that way until custom back handling is verified with predictive back.

### 2.8 Save screen state machine

```
 idle ──type──▶ typing ──Go / return (valid link)──┐
  │ ▲             │  (inline hints only)            │
  │ └────clear────┘                                 │
  └── paste · share · clipboard · deep link ────────┤
                                                    ▼
                                               resolving ──fail──▶ error·resolve ──Retry──▶ resolving
                                                    │ ok
                                                    ▼
                                                  ready
                                                    │ Save  (or auto-save when shared, if enabled)
                                                    ▼
                                               downloading ──fail──▶ error·download ──Resume / auto-resume──▶ downloading
                                                    │ all bytes received
                                                    ▼
                                                 saving ──fail──▶ error·save ──Try again / Share instead
                                                    │ ok
                                                    ▼
                                                  done ──Save another──▶ idle

 Cancel while downloading ──▶ ready + toast "Download canceled · Undo"
                              (Undo within 6 s ──▶ downloading, resuming from the bytes already kept)
 From resolving, ready, error or done: "×" on the link chip, or Android Back ──▶ idle (reverse morph)
```

Model (for implementers):

```ts
type Phase = 'idle' | 'typing' | 'resolving' | 'ready' | 'downloading' | 'saving' | 'done' | 'error';
type Source = 'typed' | 'paste' | 'clipboard' | 'share' | 'deeplink' | 'library';
interface SaveSession {
  phase: Phase; source: Source; input: string; link?: ParsedLink; post?: Post;
  selection: number[];                 // media indexes, all selected by default
  quality: Record<number, VariantId>;  // per video
  progress?: { received: number; total: number | null; bps: number | null; etaS: number | null;
               items: { index: number; state: 'pending' | 'active' | 'done' | 'failed'; received: number; total: number | null }[] };
  error?: { code: ErrorCode; phase: 'resolve' | 'download' | 'save'; retryAt?: number; details: string };
  stalled: boolean; autoSave: boolean;
}
```

---

## 3. Design tokens

Dark is the default and the reference design. Light is first-class: every token has a light value, and every screen in §7 must be checked in both themes. The theme follows the system unless Settings → Appearance overrides it with `Appearance.setColorScheme('light' | 'dark' | 'auto')`. That call is verified in RN 0.88 and also flips native chrome. Also call `SystemUI.setBackgroundColorAsync(bg.canvas)` on every theme change so modal transitions never flash white.

### 3.1 Color primitives

| Primitive | Hex | Primitive | Hex |
|---|---|---|---|
| `volt` | `#D6FF3D` | `paper.50` | `#F4F4F7` |
| `aqua` | `#2FEFE0` | `paper.75` | `#F3F3F6` |
| `volt.pressed` | `#BEE237` (Volt + 12% ink) | `paper.100` | `#E9E9EE` |
| `ink.950` | `#0A0A0D` | `paper.150` | `#E2E2E8` |
| `ink.925` | `#0D0D12` | `paper.200` | `#DCDCE3` |
| `ink.900` | `#121216` | `paper.300` | `#C9C9D3` |
| `ink.875` | `#16161B` | `slate.600` | `#545463` |
| `ink.850` | `#1A1A20` | `slate.500` | `#6A6A7A` |
| `ink.825` | `#202028` | `amber` | `#FFB547` / deep `#9A5800` |
| `ink.800` | `#24242C` | `coral` | `#FF6B6B` / deep `#C42B2B` |
| `ink.750` | `#2A2A33` | `sky` | `#7DB5FF` / deep `#2456C7` |
| `ink.700` | `#363642` | `leaf` | `#1D7A34` |
| `ink.600` | `#60606E` | `white` | `#FFFFFF` |
| `ink.450` | `#868695` | `black` | `#000000` (player only) |
| `ink.350` | `#A9A9B7` | | |

### 3.2 Semantic color tokens

All contrast ratios were computed with the WCAG 2.x relative-luminance formula. **Every text token passes AA (≥ 4.5:1) at every size on its intended backgrounds in both themes.** Most pass AAA.

**Backgrounds**

| Token | Dark | Light | Use |
|---|---|---|---|
| `bg.canvas` | `#0A0A0D` | `#F3F3F6` | Screen background |
| `bg.surface` | `#121216` | `#FFFFFF` | Cards, list groups, Android tab bar |
| `bg.elevated` | `#1A1A20` | `#FFFFFF` | Sheets, menus, fallbacks for the dock and toasts |
| `bg.input` | `#16161B` | `#FFFFFF` | SmartInput |
| `bg.control` | `#202028` | `#E9E9EE` | Secondary buttons, chips, segmented track, the Charge track (dark) |
| `bg.controlPressed` | `#2A2A33` | `#DCDCE3` | Pressed controls |
| `bg.inverse` | `#F4F4F7` | `#0D0D12` | The Charge track (light), "Back online" pill (light) |

**Borders**

| Token | Dark | Light | Use · contrast |
|---|---|---|---|
| `border.subtle` | `#24242C` | `#E2E2E8` | 1 pt card edges, hairline separators (decorative) |
| `border.strong` | `#363642` | `#C9C9D3` | Unselected radio rings, outlined controls |
| `border.input` | `#60606E` | `#868695` | SmartInput at rest, 1.5 pt · **3.2:1** against the canvas in both themes (WCAG 1.4.11 ✓) |
| `border.onVolt` | none | `rgba(13,13,18,0.12)` | 1 pt hairline on every Volt fill in light |

**Text**

| Token | Dark | Light | Contrast (dark · light) |
|---|---|---|---|
| `text.primary` | `#F4F4F7` | `#0D0D12` | 17.0 on surface, 18.0 on canvas · 19.4 on white, 17.5 on canvas |
| `text.secondary` | `#A9A9B7` | `#545463` | 8.05 on surface, 6.97 on control · 7.43 on white, 6.14 on control |
| `text.tertiary` | `#868695` | `#6A6A7A` | 5.21 on surface, 4.83 on elevated · 5.31 on white, 4.79 on canvas. **Never on `bg.control` in light (4.39).** Use secondary there. |
| `text.disabled` | `#55555F` | `#A3A3B0` | Disabled labels only (WCAG-exempt). Always paired with a non-color cue. |
| `text.onVolt` | `#0A0A0D` | `#0D0D12` | 17.2 on `#D6FF3D`, 13.7 on `#2FEFE0`, 14.7 on the midpoint `#82F78E`, 13.3 on `#BEE237` |
| `text.onVoltMuted` | `rgba(10,10,13,0.70)` | same | Secondary text on Volt (e.g. the size in "Save video · 24 MB"): ≥ 6.4:1 on every gradient stop |
| `text.onInverse` | `#0D0D12` | `#FFFFFF` | 16.9+ |
| `text.onMedia` | `#FFFFFF` | `#FFFFFF` | ≥ 8.2 on `overlay.media` even over a pure-white frame |

**Accent (Volt)**

| Token | Dark | Light | Use |
|---|---|---|---|
| `accent.fill` | `#D6FF3D` | `#D6FF3D` + `border.onVolt` | Primary CTA, the Charge liquid, the Snap disc, media selection checks, Android tab indicator |
| `accent.fillPressed` | `#BEE237` | `#BEE237` | Pressed primary |
| `accent.gradient` | `#D6FF3D → #2FEFE0` | same | The Charge liquid, the Snap disc, dark focus ring, brand mark |
| `accent.ink` | `#D6FF3D` | `#0D0D12` | **Thin** accents: focus rings, radio dots, scanline, item progress strokes, tertiary button text, switch-on track, selected list icons |
| `accent.subtle` | `rgba(214,255,61,0.12)` ≈ `#2A2E1B` | `rgba(214,255,61,0.35)` ≈ `#F1FFBB` | "Best" tag, selected row tint, "Saved" chip. Text on it: `accent.ink` dark (12.1) / `text.primary` light (18.2) |
| `accent.selectedBg` / `Fg` | `#D6FF3D` / `#0A0A0D` | `#0D0D12` / `#FFFFFF` | Selected filter chip, segmented-control thumb |

**Status**

| Token | Dark fg · bg | Light fg · bg | Contrast fg on surface · fg on own bg |
|---|---|---|---|
| `success` | `#D6FF3D` · `#2A2E1B` | `#1D7A34` · `#E8F2EB` | 16.2 · 12.1 — 5.40 · 4.72 |
| `warning` | `#FFB547` · `#33291D` | `#9A5800` · `#FBF1E0` | 10.6 · 8.1 — 5.57 · 4.98 |
| `danger` | `#FF6B6B` · `#331E22` | `#C42B2B` · `#FAEEEE` | 6.73 · 5.61 — 5.63 · 4.97 |
| `info` | `#7DB5FF` · `#212937` | `#2456C7` · `#EDF1FB` | 8.83 · 6.91 — 6.50 · 5.75 |

Status color is never the only signal. Every status pairs color with an icon and words.

**Overlays, states, skeleton, focus**

| Token | Dark | Light | Use |
|---|---|---|---|
| `overlay.scrim` | `rgba(0,0,0,0.64)` | `rgba(13,13,18,0.40)` | Custom overlays only. Native sheets draw their own dimming. |
| `overlay.media` | `rgba(10,10,13,0.72)` | same | Badges and controls on top of media |
| `overlay.mediaDim` | `rgba(10,10,13,0.45)` | same | Unselected media tiles |
| `overlay.playerTop` / `Bottom` | `rgba(0,0,0,0.6) → 0`, 120 pt / `0 → rgba(0,0,0,0.6)`, 200 pt | same (the player is always dark) | Keeps chrome text ≥ 4.7:1 over bright frames |
| `state.pressed` | `rgba(244,244,247,0.08)` | `rgba(13,13,18,0.06)` | Pressed overlay on rows and cards |
| `state.ripple` | `rgba(214,255,61,0.18)` | `rgba(13,13,18,0.10)` | Android ripple |
| `skeleton.base` | `#18181E` | `#E6E6EC` | Skeleton blocks |
| `skeleton.highlight` | `#24242C` | `#F4F4F7` | Shimmer band |
| `focus.ring` | `#D6FF3D` | `#0D0D12` | 2 pt outline, 2 pt offset (`outlineWidth/outlineOffset/outlineColor`) · 17.2 / 17.5 vs canvas |

**Brand-recognizable verification colors** (our own badge glyph, see §6.6.3)

| Token | Dark | Light | Graphic contrast (dark surface · white) |
|---|---|---|---|
| `badge.blue` (individual) | `#1D9BF0` | `#1A8CD8` | 6.2 · 3.6 |
| `badge.gold` (organization) | `#E2B719` | `#A88400` | 9.8 · 3.5 |
| `badge.gray` (government) | `#829AAB` | `#6E8494` | 6.4 · 3.9 |

**Non-text contrast checks**: Charge liquid vs track: 14.0:1 (dark, Volt on `#202028`) and 16.8:1 (light, Volt on ink `#0D0D12`). Switch-on track vs canvas: 17.2 / 17.5. Radio selected ring: same as `accent.ink`.

### 3.3 Volt usage rules

1. **Volt carries ink.** Every Volt fill holds ink content (`text.onVolt`). Volt is never set as text on light backgrounds (1.04–1.15:1).
2. **On paper, thin things are ink.** In light theme every *thin* accent (text, icons, strokes ≤ 3 pt, rings, the scanline, focus rings, radio dots, switch tracks, sparks) uses `accent.ink` = `#0D0D12`.
3. In light theme, Volt fills get the `border.onVolt` hairline and the light e3 shadow instead of a glow.
4. **One Volt fill per state.** Thin `accent.ink` accents don't count. Allowed extra fills: media selection checks (they sit on imagery and mean "part of this save") and the Android tab indicator (system chrome).
5. The gradient always runs left to right at roughly 100°: `start {x: 0, y: 0.35}`, `end {x: 1, y: 0.65}`. It is never radial on UI, and its hue is never animated. Large areas (the Charge, the Snap disc) use 3 stops so the blend never turns muddy: `#D6FF3D 0` · `#82F78E 0.5` · `#2FEFE0 1`.
6. Glow (dark only) belongs to exactly two things: the primary CTA when the post is ready, and the Snap disc.

### 3.4 Gradients

| Token | Definition | Implementation |
|---|---|---|
| `gradient.volt` | `#D6FF3D → #82F78E (0.5) → #2FEFE0`, start (0, 0.35), end (1, 0.65) | `expo-linear-gradient` |
| `gradient.focus` | Same colors, used as a 2 pt ring | A LinearGradient behind the input, inset −2 pt. The input's own fill covers the middle. |
| `gradient.glow` (dark) | `radial-gradient(circle at 50% 60%, rgba(214,255,61,0.20), rgba(47,239,224,0.06) 55%, transparent)` | RN 0.88 `experimental_backgroundImage` on a non-interactive View. Opacity animated, never the gradient itself. |
| `gradient.shimmer` | `rgba(255,255,255,0) → rgba(255,255,255,0.22) → rgba(255,255,255,0)`, 48 pt band, skewed 20° | LinearGradient translated with `transform` |
| `gradient.player` | See `overlay.playerTop/Bottom` | LinearGradient |

### 3.5 Typography

**Families** (both SIL Open Font License; OFL text goes on the Licenses page):

- **Display: Bricolage Grotesque** 700 Bold, 800 ExtraBold. Chunky, slightly condensed, with ink traps. Used for the hero, large titles, card and error titles, primary button labels and big numerals. Verified: its GSUB has `tnum` (tabular figures), `lnum`, `case` and `frac`. Metrics: UPM 1000, ascender 930, descender −270, cap height 660, x-height ~525.
- **Text: Inter** 400, 500, 600, 700. Used for everything you read. Verified `tnum`, `zero`, `cv01–cv14`, `ss01–ss08` and `case`. UPM 2048, cap height 1490, x-height 1118.
- **System font** stays on native chrome: tab labels, alerts, share sheets and the iOS system paste control.

**Install and embed** (no runtime loading, so the splash never waits for fonts):

```bash
npx expo install @expo-google-fonts/bricolage-grotesque @expo-google-fonts/inter
```

```json
["expo-font", {
  "ios": { "fonts": [
    "node_modules/@expo-google-fonts/inter/400Regular/Inter_400Regular.ttf",
    "node_modules/@expo-google-fonts/inter/500Medium/Inter_500Medium.ttf",
    "node_modules/@expo-google-fonts/inter/600SemiBold/Inter_600SemiBold.ttf",
    "node_modules/@expo-google-fonts/inter/700Bold/Inter_700Bold.ttf",
    "node_modules/@expo-google-fonts/bricolage-grotesque/700Bold/BricolageGrotesque_700Bold.ttf",
    "node_modules/@expo-google-fonts/bricolage-grotesque/800ExtraBold/BricolageGrotesque_800ExtraBold.ttf"
  ] },
  "android": { "fonts": [
    { "fontFamily": "Inter", "fontDefinitions": [
      { "path": "node_modules/@expo-google-fonts/inter/400Regular/Inter_400Regular.ttf", "weight": 400 },
      { "path": "node_modules/@expo-google-fonts/inter/500Medium/Inter_500Medium.ttf", "weight": 500 },
      { "path": "node_modules/@expo-google-fonts/inter/600SemiBold/Inter_600SemiBold.ttf", "weight": 600 },
      { "path": "node_modules/@expo-google-fonts/inter/700Bold/Inter_700Bold.ttf", "weight": 700 } ] },
    { "fontFamily": "Bricolage Grotesque", "fontDefinitions": [
      { "path": "node_modules/@expo-google-fonts/bricolage-grotesque/700Bold/BricolageGrotesque_700Bold.ttf", "weight": 700 },
      { "path": "node_modules/@expo-google-fonts/bricolage-grotesque/800ExtraBold/BricolageGrotesque_800ExtraBold.ttf", "weight": 800 } ] }
  ] }
}]
```

**Font family names per platform** (centralize them in `src/theme/fonts.ts`):

| Face | iOS (`fontFamily`, PostScript name, no `fontWeight`) | Android (`fontFamily` + `fontWeight`) |
|---|---|---|
| Inter 400 | `Inter-Regular` | `'Inter'`, `'400'` |
| Inter 500 | `Inter-Medium` | `'Inter'`, `'500'` |
| Inter 600 | `Inter-SemiBold` | `'Inter'`, `'600'` |
| Inter 700 | `Inter-Bold` | `'Inter'`, `'700'` |
| Bricolage 700 | `BricolageGrotesque-Bold` | `'Bricolage Grotesque'`, `'700'` |
| Bricolage 800 | `BricolageGrotesque-ExtraBold` | `'Bricolage Grotesque'`, `'800'` |

Check the names once in a dev build with `Font.getLoadedFonts()`. The 400, 600, 700 and Bricolage names were verified from the font files; `Inter-Medium` follows the same pattern.

**Type roles**

| Role | Face | Size / line height (pt) | Tracking (pt) | iOS `dynamicTypeRamp` | `maxFontSizeMultiplier` | Used for |
|---|---|---|---|---|---|---|
| `display.hero` | Bricolage 800 | 40 / 44 | −1.0 | `largeTitle` | 1.5 | Save hero "Save any X video." |
| `display.title` | Bricolage 800 | 34 / 38 | −0.8 | `largeTitle` | 1.6 | Large titles (Library, Settings), onboarding, crash screen |
| `title.1` | Bricolage 700 | 28 / 32 | −0.5 | `title1` | 1.8 | Empty-state titles |
| `title.2` | Bricolage 700 | 22 / 26 | −0.3 | `title2` | 2.0 | Error card titles, sheet titles, success header |
| `title.3` | Inter 600 | 19 / 24 | −0.30 | `title3` | 2.2 | Onboarding card titles, sheet section titles |
| `headline` | Inter 600 | 17 / 22 | −0.22 | `headline` | 2.5 | Author name, list and row titles |
| `body` | Inter 400 | 17 / 24 | −0.22 | `body` | 3.0 | Post text, paragraphs, input text |
| `callout` | Inter 500 | 16 / 21 | −0.18 | `callout` | 3.0 | Settings rows, values |
| `subhead` | Inter 500 | 15 / 20 | −0.13 | `subheadline` | 3.0 | Hint line, toasts, list titles |
| `footnote` | Inter 400 | 13 / 18 | −0.04 | `footnote` | 3.0 | Meta, handles, progress meta |
| `caption` | Inter 500 | 12 / 16 | 0 | `caption1` | 2.5 | Stats, timestamps, legends |
| `micro` | Inter 700, UPPERCASE | 11 / 13 | +0.6 | `caption2` | 1.4 | Media badges (VIDEO · GIF · PHOTO), tags (BEST), eyebrows |
| `button.primary` | Bricolage 700 | 18 / 22 | −0.1 | `headline` | 2.0 | Primary CTA, the Charge label |
| `button.secondary` | Inter 600 | 16 / 20 | −0.18 | `callout` | 2.0 | Secondary and tertiary buttons |
| `numeral.xl` | Bricolage 800, tabular | 44 / 48 | −1.0 | `largeTitle` | 1.4 | Countdown, storage total |
| `numeral.m` | Bricolage 700, tabular | 20 / 24 | −0.2 | `title3` | 1.8 | Scrub time bubble, storage figures |

Rules:
- Inter tracking follows Inter's dynamic-metrics curve (tracking = −0.0223 + 0.185·e^(−0.1745·size) em). The table values are already in pt.
- Every number that changes (progress %, bytes, speed, time left, counters, durations) uses `fontVariant: ['tabular-nums']`, so digits never jitter.
- **iOS Bold Text** (`AccessibilityInfo.isBoldTextEnabled()`): move one weight step up. Inter 400→600, 500→600, 600→700. Bricolage 700→800.
- Android single-line labels inside pills: `includeFontPadding: false`, `textAlignVertical: 'center'`.
- Truncation: names truncate at the tail, links in the middle (`ellipsizeMode="middle"`), post text after 3 lines with "Show more".
- RTL post text (`lang` ∈ ar, fa, he, ur): `writingDirection: 'rtl'` on the post-text block only.

### 3.6 Spacing (4 pt grid)

| Token | pt | Token | pt |
|---|---|---|---|
| `space.0` | 0 | `space.6` | 20 |
| `space.1` | 2 | `space.7` | 24 |
| `space.2` | 4 | `space.8` | 32 |
| `space.3` | 8 | `space.9` | 40 |
| `space.4` | 12 | `space.10` | 48 |
| `space.5` | 16 | `space.11` | 64 |

Common spacing: screen margin 20 (16 below 375 pt width) · card padding 16 · gap between cards 12 · gap between sections 32 · hint line 20 tall · dock inset 12 from screen edges · list rows 12 vertical padding.

### 3.7 Radii

| Token | pt | Used for |
|---|---|---|
| `radius.xs` | 6 | Media badges, tags, grid tiles inside a card |
| `radius.sm` | 10 | Organization avatars (square shape), 32 pt thumbs, settings icon tiles (8 at 30 pt) |
| `radius.md` | 14 | Library thumbs and tiles |
| `radius.lg` | 20 | SmartInput at rest, media inside the card (28 − 8 inset), settings groups, banners, toasts |
| `radius.xl` | 28 | PostCard, sheets (`sheetCornerRadius: 28`), primary button (56 / 2) |
| `radius.2xl` | 36 | ActionDock (28 + 8 inset) |
| `radius.pill` | 999 | Chips, small buttons, progress bars |

Concentric rule: inner radius = outer radius − inset. iOS: `borderCurve: 'continuous'` on every view with radius ≥ 10.

### 3.8 Elevation

| Level | Dark | Light | Used for |
|---|---|---|---|
| e0 | none | none | Flat content |
| e1 | 1 pt `border.subtle`, no shadow | `boxShadow: '0 1px 2px rgba(13,13,18,0.05), 0 4px 16px rgba(13,13,18,0.06)'` | Cards, settings groups |
| e2 | `'0 12px 32px rgba(0,0,0,0.55), 0 2px 6px rgba(0,0,0,0.40)'` + 1 pt `rgba(255,255,255,0.06)` border | `'0 2px 6px rgba(13,13,18,0.08), 0 16px 40px rgba(13,13,18,0.14)'` | Dock and toast fallbacks, offline pill |
| e3 · Volt | `'0 8px 28px rgba(214,255,61,0.28), 0 2px 8px rgba(47,239,224,0.18)'` | `'0 6px 18px rgba(110,150,0,0.25), 0 1px 2px rgba(13,13,18,0.12)'` + `border.onVolt` | Primary CTA when ready, the Snap disc |

- RN 0.88 `boxShadow` renders on iOS and on Android 9+ (API 28+). On Android 7–8 the 1 pt border carries the edge. That is acceptable.
- Never animate `boxShadow`. To make a glow "breathe", put it on a separate layer and animate that layer's opacity.

### 3.9 Materials: glass and blur, with fallbacks

| Element | iOS 26+ (Liquid Glass available) | iOS 16.4–18 | Android | Reduce Transparency on |
|---|---|---|---|---|
| Tab bar | Native NativeTabs glass | Native UITabBar, solid `bg.surface` | Material 3 bottom bar, `bg.surface`, Volt pill indicator | System handles it |
| Library / Settings headers | Native large title + scroll-edge effect | `headerTransparent` + `headerBlurEffect: 'systemChromeMaterial'` | Solid `bg.canvas` | Solid |
| **ActionDock** (Save) | `GlassView` `glassEffectStyle="regular"`, `tintColor` dark `rgba(10,10,13,0.30)` / light `rgba(255,255,255,0.40)`, `colorScheme` = app scheme, radius 36 | `BlurView` intensity 80, tint `systemChromeMaterialDark` / `systemChromeMaterialLight`, `overflow: 'hidden'`, plus a 1 pt `rgba(255,255,255,0.08)` / `rgba(13,13,18,0.08)` border | Solid `bg.elevated` + e2 | Solid `bg.elevated` + e2 |
| Toast | `GlassView` `regular` | `BlurView` `systemThickMaterialDark/Light` | Solid `bg.elevated` (dark `#24242C`) + e2 | Solid |
| Player buttons (44 pt circles) | `GlassView` `clear`, `isInteractive` | `BlurView` `systemUltraThinMaterialDark` | Solid `rgba(10,10,13,0.60)` | Solid `rgba(10,10,13,0.85)` |
| Grouped player controls | `GlassContainer spacing={8}` | n/a | n/a | n/a |
| Badges on media | Never glass. Solid `overlay.media` (cheap in lists). | same | same | same |
| Sheets | Native form sheet, `bg.elevated` content | same | same | same |

Rules:
- Gate glass with `isGlassEffectAPIAvailable()`. Glass only when it is true **and** Reduce Transparency is off (`AccessibilityInfo.isReduceTransparencyEnabled()` plus its change event).
- Never animate a `GlassView`'s opacity below 1. To fade glass, animate a wrapper's opacity, or switch `glassEffectStyle` to `{ style: 'none', animate: true }`.
- Never stack glass on glass. Never put glass over text-heavy content where legibility drops; the dock sits over the bottom of the scroll view, which has 120 pt of bottom padding.
- `BlurView` with `borderRadius` needs `overflow: 'hidden'`, and it must render after the content it blurs. Android never uses `BlurView` here: it would need `BlurTargetView` wiring, and solid tonal surfaces look more native on Android.

### 3.10 Iconography

- Library: `lucide-react-native` 1.91 (stroke icons, 24 × 24 grid). Default size 24 with `strokeWidth` 2. Size 20 uses 2, size 16 uses 2.25, size 28 and above uses 1.75. `absoluteStrokeWidth` is off.
- Color comes from text tokens. Volt icons appear only as thin accents in dark theme (`accent.ink`).
- Tab bar icons are SF Symbols on iOS and Material Symbols on Android (§2.4).
- lucide has no brand icons (`github` is not in 1.91). Use `code-xml` for "Source code on GitHub". There is no `gif` icon; GIFs use the text badge "GIF" (`micro`).

Icon map (every name verified in lucide-react-native 1.91.0):

| Meaning | Icon | Meaning | Icon |
|---|---|---|---|
| Link / input | `link-2` | Unsupported link | `link-2-off` |
| Paste (Android, custom) | `clipboard-paste` | Clipboard setting | `clipboard` |
| Clear / close | `x` | Go | `arrow-right` |
| Valid / saved | `circle-check` | Saved before | `history` |
| Play / pause | `play` / `pause` | Preview play (large) | `play` (filled via `fill`) |
| Share (iOS) | `share` | Share (Android) | `share-2` |
| Save to Photos again | `arrow-down-to-line` | Download again | `cloud-download` |
| Quality | `gauge` | Multi-item | `layers` |
| Video type | `film` | Photo type | `image` |
| GIF type | text badge "GIF" | Quoted post | `corner-down-right` |
| Verified | custom badge (§6.6.3) | Likes / replies | `heart` / `message-circle` |
| Sensitive / unavailable | `eye-off` | Not found | `search-x` |
| Rate limited | `hourglass` | Offline | `wifi-off` |
| Network | `cloud-off` | X changed | `unplug` |
| Generic warning | `triangle-alert` | Hard failure | `octagon-alert` |
| Storage full | `hard-drive` | Photos permission | `lock-keyhole` |
| Unknown | `circle-help` | Retry / undo | `rotate-cw` / `undo-2` |
| Open in X (browser) | `external-link` | Copy link | `copy` |
| Delete | `trash-2` | More | `ellipsis` |
| Row disclosure | `chevron-right` | Grid / list view | `grid-2x2` / `rows-3` |
| Mute / unmute | `volume-x` / `volume-2` | AirPlay | `airplay` (or `VideoAirPlayButton`) |
| Privacy | `shield-check` | Appearance | `sun-moon` · `sun` · `moon` |
| Haptics | `vibrate` | Save to Photos setting | `images` |
| Keep copy in Library | `library-big` | Auto-save when shared | `zap` |
| Default quality | `gauge` | Storage | `database` |
| Clear files | `brush-cleaning` | Clear history | `list-x` |
| What's new | `gift` | Licenses | `scroll-text` |
| GitHub | `code-xml` | Version / about | `info` |
| Check for updates | `refresh-cw` | Pending item | `circle-dashed` |

### 3.11 Layout grid

- **Phone:** one column. Margin 20 (window ≥ 375 pt) or 16 (< 375). Content width = window − 2 × margin.
- **Tablets, landscape and large Android screens:** a centered content column with `maxWidth: 560`. The dock and toasts share that column. Library grid: 3 columns below 600 pt of content width, 4 at ≥ 600, 5 at ≥ 840.
- **Baseline:** 4 pt; all vertical spacing is a multiple of 4.
- **Touch targets:** at least 44 × 44 pt (iOS) and 48 × 48 dp (Android). Use 48 wherever space allows; smaller visuals get `hitSlop`.
- **Safe areas:** Save is a direct tab screen without a Stack, so it pads its top with `insets.top`. The dock sits 8 pt above the tab bar. NativeTabs adds automatic content insets to the first ScrollView on iOS and wraps the bottom inset on Android.
- **Keyboard:** the dock floats 8 pt above the keyboard (`useAnimatedKeyboard`). Content is a `ScrollView` with `keyboardShouldPersistTaps="handled"` and `keyboardDismissMode` `interactive` (iOS) / `on-drag` (Android).

### 3.12 Token module sketch

```ts
// src/theme/tokens.ts
export const space = { 0: 0, 1: 2, 2: 4, 3: 8, 4: 12, 5: 16, 6: 20, 7: 24, 8: 32, 9: 40, 10: 48, 11: 64 } as const;
export const radius = { xs: 6, sm: 10, md: 14, lg: 20, xl: 28, '2xl': 36, pill: 999 } as const;
export const voltStops = { colors: ['#D6FF3D', '#82F78E', '#2FEFE0'], locations: [0, 0.5, 1],
                           start: { x: 0, y: 0.35 }, end: { x: 1, y: 0.65 } } as const;
export const themes = {
  dark:  { bg: { canvas: '#0A0A0D', surface: '#121216', elevated: '#1A1A20', input: '#16161B', control: '#202028', controlPressed: '#2A2A33', inverse: '#F4F4F7' },
           text: { primary: '#F4F4F7', secondary: '#A9A9B7', tertiary: '#868695', disabled: '#55555F', onVolt: '#0A0A0D', onInverse: '#0D0D12' },
           border: { subtle: '#24242C', strong: '#363642', input: '#60606E', onVolt: 'transparent' },
           accent: { fill: '#D6FF3D', fillPressed: '#BEE237', ink: '#D6FF3D', subtle: 'rgba(214,255,61,0.12)', selectedBg: '#D6FF3D', selectedFg: '#0A0A0D' },
           success: { fg: '#D6FF3D', bg: '#2A2E1B' }, warning: { fg: '#FFB547', bg: '#33291D' },
           danger: { fg: '#FF6B6B', bg: '#331E22' }, info: { fg: '#7DB5FF', bg: '#212937' },
           skeleton: { base: '#18181E', highlight: '#24242C' }, focus: '#D6FF3D' },
  light: { bg: { canvas: '#F3F3F6', surface: '#FFFFFF', elevated: '#FFFFFF', input: '#FFFFFF', control: '#E9E9EE', controlPressed: '#DCDCE3', inverse: '#0D0D12' },
           text: { primary: '#0D0D12', secondary: '#545463', tertiary: '#6A6A7A', disabled: '#A3A3B0', onVolt: '#0D0D12', onInverse: '#FFFFFF' },
           border: { subtle: '#E2E2E8', strong: '#C9C9D3', input: '#868695', onVolt: 'rgba(13,13,18,0.12)' },
           accent: { fill: '#D6FF3D', fillPressed: '#BEE237', ink: '#0D0D12', subtle: 'rgba(214,255,61,0.35)', selectedBg: '#0D0D12', selectedFg: '#FFFFFF' },
           success: { fg: '#1D7A34', bg: '#E8F2EB' }, warning: { fg: '#9A5800', bg: '#FBF1E0' },
           danger: { fg: '#C42B2B', bg: '#FAEEEE' }, info: { fg: '#2456C7', bg: '#EDF1FB' },
           skeleton: { base: '#E6E6EC', highlight: '#F4F4F7' }, focus: '#0D0D12' },
} as const;
```

**High-contrast variant** (iOS `isDarkerSystemColorsEnabled()` / Android `isHighTextContrastEnabled()`): never reach for opacity tricks; swap to these solid values: dark `text.secondary #C4C4CF`, `text.tertiary #A9A9B7`, `border.subtle #363642`. Light `text.secondary #3D3D4A`, `text.tertiary #545463`, `border.subtle #C9C9D3`. The 1.5 pt input border becomes 2 pt.

---

## 4. Motion system

### 4.1 Rules

- **Springs** for anything that moves in space, **timing curves** for opacity and color, **linear** for loops and countdowns, and **ease-out timing** for progress, which must never overshoot.
- Everything can be interrupted. Springs retarget from their current value and velocity. No animation ever blocks a tap.
- Only `transform`, `opacity`, colors (`interpolateColor`) and SVG props animate per frame, on the UI thread (Reanimated worklets). Size changes use Reanimated layout animations, which are computed once per transition.
- Budget: feedback within 1 frame of a touch (pressed state); visible state change within 100 ms; no sequence longer than 1 s.

### 4.2 Durations and easing

| Token | ms | Use |
|---|---|---|
| `dur.instant` | 90 | Press-in, color snaps |
| `dur.fast` | 140 | Press-out, small crossfades, icon swaps, exits |
| `dur.base` | 200 | Standard fades, border and color changes |
| `dur.moderate` | 280 | Radius changes, toast exit with travel |
| `dur.slow` | 400 | Large surface fades |
| `dur.deliberate` | 600 | One-time "ready" glow pulse |
| `dur.scan` | 1100 | Resolving scanline loop |
| `dur.shimmer` | 1400 | Skeleton shimmer loop |
| `dur.chargeShimmer` | 1600 (900 while saving) | Liquid shimmer loop |
| `dur.wave` | 900–2400 | Meniscus period, mapped from download speed |
| `stagger.*` | 20 (content swap) · 30 (skeleton) · 40 (Snap tray) · 60 (onboarding cards) | |

| Easing | Definition | Use |
|---|---|---|
| `ease.standard` | `Easing.bezier(0.2, 0, 0, 1)` | Default for timing |
| `ease.enter` | `Easing.bezier(0.05, 0.7, 0.1, 1)` | Appearing elements, check draw, rings |
| `ease.exit` | `Easing.bezier(0.3, 0, 0.8, 0.15)` | Leaving elements |
| `ease.linear` | `Easing.linear` | Loops, countdown rings |
| `ease.progress` | `Easing.out(Easing.quad)`, 250 ms per update | The Charge following real progress |

### 4.3 Springs (Reanimated 4 physics configs)

Reanimated 4's default spring is mass 4, damping 120, stiffness 900. Never rely on it; always pass a preset.

```ts
// src/theme/motion.ts
export const springs = {
  snappy: { mass: 1, stiffness: 520, damping: 38 }, // ζ≈0.83, settles ≈210 ms. Presses, chips, toggles, radio dots, icon swaps
  smooth: { mass: 1, stiffness: 280, damping: 30 }, // ζ≈0.90, ≈270 ms. The Morph, layout changes, dock and toast in/out
  snap:   { mass: 1, stiffness: 420, damping: 30 }, // ζ≈0.73, ≈270 ms, ~3% overshoot. Pill → disc in The Snap
  bouncy: { mass: 1, stiffness: 380, damping: 18 }, // ζ≈0.46, ≈440 ms, ~20% overshoot. Snap disc pop ONLY
  gentle: { mass: 1, stiffness: 170, damping: 26 }, // ζ≈1.00, ≈310 ms, no overshoot. Large surfaces, list reflow
} as const;
export const layoutSmooth = LinearTransition.springify().mass(1).stiffness(280).damping(30);
export const layoutGentle = LinearTransition.springify().mass(1).stiffness(170).damping(26);
```

### 4.4 Choreography

#### 4.4.1 App launch

1. The native splash (§13.5) shows the mark centered on the canvas color. Call `SplashScreen.preventAutoHideAsync()` at module scope and `SplashScreen.setOptions({ fade: true, duration: 200 })` (the fade is iOS-only).
2. Hide the splash when theme, settings (AsyncStorage, ≤ 50 ms) and Save's first layout are ready. Fonts are embedded, so there is no font wait. Target: splash hidden ≤ 400 ms after JS starts.
3. **Icon launch:** content rises in. Hero headline: translateY 8→0 and opacity 0→1 over 280 ms `ease.enter`. SmartInput follows at +40 ms, the Recents strip or "How it works" at +80 ms. The brand mark scales 0.9→1 (`gentle`). Everything is settled within 360 ms. **The input is not auto-focused**: the keyboard would hide Recents, and the Paste button is already one tap away.
4. **Share or deep-link launch:** no hero stagger. The first frame already shows the resolving card (skeleton with its 30 ms stagger). The splash hides as soon as the skeleton is laid out.
5. **Lift-off (P2, icon launches only):** a JS overlay pixel-matches the native splash (canvas color, 96 pt-wide mark centered). On hide, the mark moves to the top-bar lockup position and scales 96→24 pt wide (`smooth`, ~420 ms) while the overlay background fades out (200 ms, delay 120). Skipped for share and deep-link launches and under Reduce Motion.

#### 4.4.2 Input focus and blur

- Focus: the border changes from 1.5 pt `border.input` to the 2 pt focus ring. Dark: the `gradient.focus` ring fades in over 140 ms and a glow layer behind the input fades 0→0.5. Light: a 2 pt ink border. No haptic.
- Small screens (window height < 740 pt): on focus, the hero subtitle fades out (140 ms) and its space collapses (`layoutSmooth`), so the input, hint and suggestions stay above the keyboard.
- Blur reverses the change (200 ms).

#### 4.4.3 Signature A: The Morph (link accepted → resolving)

t = 0 is when the parser accepts a link. Parsing is synchronous and takes < 16 ms after a paste, share or Go.

| t (ms) | Element | Change | Curve |
|---|---|---|---|
| 0 | Haptic | Light impact / `Segment_Tick` | — |
| 0 | Keyboard | `Keyboard.dismiss()` if open | system |
| 0 | Hint line | → "Looks like an X post" in `success.fg`; its check icon scales 0.6→1 | `snappy` |
| 0–140 | Hero headline + subtitle | opacity 1→0, translateY 0→−8 | `ease.exit` |
| 40 → ~310 | Hero height | Collapses, so the input slides up into the top position | `layoutSmooth` |
| 40 → ~310 | Input container → PostCard | Height 56 → skeleton height (layout). Radius 20→28 (280 ms). Background `bg.input`→`bg.surface` and border 1.5 pt `border.input`→1 pt `border.subtle` (200 ms) | `layoutSmooth` / `ease.standard` |
| 60–180 | Input text → LinkChip | The input's text fades out (120 ms). At t=100 the chip text (`footnote`, middle-truncated) fades in (160 ms) at the chip position | `ease.standard` |
| 60–220 | Trailing controls | Paste / Go fade out (120 ms). The "×" clear button fades in with scale 0.8→1 | `snappy` |
| 120–330 | Skeleton blocks | Avatar, name, handle, 2 text lines, media. Each fades in over 200 ms with translateY 6→0, 30 ms apart | `ease.enter` |
| 160 → | Scanline | A 2 pt line on the card's top inner edge, under the chip: a segment 30% of the card width in `accent.ink` sweeps left to right, 1100 ms, looping | `ease.linear` |
| 200 | Status line | "Finding the post…" fades in below the media skeleton (200 ms) | `ease.enter` |

Typed links start the same timeline on Go or return. The skeleton media block uses 16:9, or 1:1 when the link ends in `/photo/n`.

#### 4.4.4 Resolving → ready

| t (ms) | Element | Change |
|---|---|---|
| 0 | Haptic | Soft impact / `Segment_Frequent_Tick` |
| 0–200 | Scanline | Finishes its sweep at 2× speed, then fades out (120 ms) |
| 0–260 | Skeleton → content | For each block, top to bottom 20 ms apart: skeleton opacity 1→0 (120 ms), content opacity 0→1 (200 ms) |
| 0–270 | Media | Height springs to the real clamped aspect (`layoutSmooth`). The poster loads through `expo-image` `transition={{ duration: 200, effect: 'cross-dissolve' }}`, with the small poster as `placeholder` (`placeholderContentFit` = `contentFit`, so nothing flickers) |
| 80 | Status line | Fades out (120 ms) |
| 120–390 | ActionDock | Enters: translateY 24→0 and opacity 0→1 (`smooth`) |
| 120–720 | Save glow (dark) | The glow layer's opacity goes 0 → 1 → 0.6 over 600 ms, **once**. It says "this is your next step". |
| 0 | Accessibility | Announce "Post by {name} is ready. {media summary}." Move screen-reader focus to the author row. |

The Save button accepts taps from t = 0. It never waits for the animation.

#### 4.4.5 Signature B: The Charge (ready → downloading)

Structure of the button during download (see §6.3.2): **track** (`bg.control` dark / `bg.inverse` light) → **liquid** (`gradient.volt`, clipped to the progress width) → **meniscus** (wavy leading edge) → **shimmer** (clipped to the liquid) → **labels** (a light copy on the track, an ink copy inside the liquid).

| t (ms) | Element | Change | Curve |
|---|---|---|---|
| 0 | Haptic | Medium impact / `Context_Click` | — |
| 0–200 | Button | Press scale 0.97 → 1 | `snappy` |
| 0–220 | Liquid "drain" | The full Volt fill pulls back to a 4% sliver (clip translateX 0 → −0.96·W). The track color shows behind it. The glow layer fades to 0. | `ease.standard` 220 |
| 0–140 | Label | "Save video" → "Starting…" crossfade | `ease.standard` |
| 120–390 | Cancel button | The pill's width shrinks by 64 pt (layout). A 56 pt cancel circle appears: scale 0.8→1, opacity 0→1 | `layoutSmooth` / `snappy` |
| 160–360 | Progress meta line | Fades in above the pill: "Starting…" | `ease.enter` |
| first byte → | Liquid | Width = `max(0.04, received / total)`. Each update animates with `ease.progress` over 250 ms. It **never moves backwards**. | `ease.progress` |
| continuous | Meniscus | Wavy leading edge, 10 pt wide, as tall as the pill. Amplitude `A = clamp(2 + 0.75 × MB/s, 2, 5)` pt. Period `T = clamp(2400 − 300 × MB/s, 900, 2400)` ms. Phase loops `withRepeat(withTiming(2π, { duration: T, easing: linear }), -1)`. A and T are re-mapped every 1 s from the smoothed speed. | linear |
| continuous | Shimmer | A 48 pt band skewed 20° (`gradient.shimmer`) crosses the liquid every 1600 ms, clipped to it | linear |
| continuous | Label | "Downloading 40%" or, for several items, "Downloading 2 of 3 · 61%". Tabular figures, at most 10 updates per second. The ink copy shows wherever the liquid covers the text. | — |
| stalled ≥ 2 s | Whole button | Meniscus amplitude → 0 (400 ms), liquid opacity 1 → 0.7, shimmer pauses, label "Waiting for X…". It reverses in 200 ms when bytes flow again. | `ease.standard` |
| 25 / 50 / 75 % | Accessibility | Polite announcement "Downloading, 50 percent" | — |

**Cancel:** haptic Rigid / `Toggle_Off`. The liquid drains to 0 (300 ms `ease.exit`) and the cancel circle exits. The pill refills to a full Volt "Save video" (200 ms). A toast says "Download canceled" with **Undo** (6 s). Undo resumes from the bytes already kept (§14.4).

#### 4.4.6 Saving beat

| t (ms) | Element | Change |
|---|---|---|
| 0 | Haptic | Soft impact / `Gesture_End` |
| 0–200 | Liquid | At 100%. The meniscus flattens. The shimmer speeds up (1600 → 900 ms period), which signals work, not progress. |
| 0 | Label | "Saving to Photos…", "Saving to Library…" (Photos off), or "Saving…" |
| 0–140 | Cancel circle | Exits (scale 1→0.8, opacity →0). The pill re-expands (`layoutSmooth`). |
| +3000 | Label | If still saving: "Still saving…" |

#### 4.4.7 Signature C: The Snap (saved)

| t (ms) | Element | Change | Curve |
|---|---|---|---|
| 0 | Haptic | `notificationAsync(Success)` / `Confirm` | — |
| 0–100 | Label, shimmer | Fade out | `ease.exit` |
| 0–270 | Pill → disc | Width W → 56, centered in the dock. Height 56 and radius 28 stay. The 3-stop gradient stays. Dark: e3 glow on. | `snap` |
| 60–500 | Disc pop | Scale 1 → 1.08 → 1 | `bouncy` |
| 120–340 | Check | SVG polyline (17,29) (25,37) (40,21) in the 56 × 56 disc. 4 pt stroke, round caps and joins, `text.onVolt`. `strokeDasharray` 36, `strokeDashoffset` 36 → 0 | `ease.enter` 220 |
| 160–580 | Rings × 2 | Circles with radius 28 and a 2 pt stroke (`accent.ink`: Volt dark / Ink light). Scale 1 → 2.2, opacity 0.6 → 0. The second ring starts 80 ms later. | `ease.enter` 420 |
| 160–540 | Sparks × 8 | 2 × 8 pt rounded bars at 45° steps. Radial distance 34 → 56 pt, opacity 1 → 0, scaleY 1 → 0.5. Colors alternate Volt/Aqua (dark) or Ink/`#1D7A34` (light). | `ease.enter` 380 |
| 180–380 | Card success row | "Saved to Photos" row with `circle-check` drops in (translateY −6→0, opacity) | `ease.enter` 200 |
| 520–680 | Disc | Opacity 1 → 0, scale 1 → 0.9 | `ease.exit` 160 |
| 560–860 | Tray | **Play · Share · Save another** rise in (translateY 8→0, opacity), 200 ms each, 40 ms apart | `ease.enter` |
| ≤ 900 | Done | Fully settled. The tray accepts taps from t = 560. | — |
| 0 | Accessibility | Announce "Saved to Photos." Focus moves to **Play** when the tray appears. | — |

Interruptions: a tap anywhere on the dock during the Snap jumps straight to the final tray. A new paste or share during the Snap starts the reverse morph immediately.

#### 4.4.8 Reverse morph (back to idle)

Triggered by "×", Android Back, **Save another** or **Try another link**.

| t (ms) | Change |
|---|---|
| 0 | Haptic: Light / `Virtual_Key`, only for "Save another" |
| 0–140 | All card content fades out together (`ease.exit`) |
| 60–330 | The card collapses to 56 pt (`layoutSmooth`). Radius 28→20, background `bg.surface`→`bg.input`, border back to 1.5 pt `border.input` |
| 60–260 | The dock exits (translateY 0→24, opacity → 0, `ease.exit` 200) |
| 120–280 | Chip text → input. The input is empty after "×", "Save another" and "Try another link". After Back from resolving, it keeps the link so the user can fix it. |
| 160–360 | The hero rises back in (translateY −8→0, opacity), and its height expands (`layoutSmooth`) |
| 200–400 | The Recents strip fades in. A just-saved item enters at the front of the strip (FadeInLeft 200). |

The input is **not** focused afterwards. The Paste button is the next action, and it needs no keyboard.

#### 4.4.9 Errors appear and recover

- **Resolve-phase error:** the skeleton fades out (120 ms) and the scanline fades out. The ErrorCard content fades in (200 ms) while its icon tile pops in with scale 0.92→1 (`snappy`). The card height adapts (`layoutSmooth`) and its border fades to the severity color at 40% alpha (200 ms). The haptic per §8 fires at t = 0. No shake, ever.
- **Download-phase error:** the Charge freezes. A banner drops in above the dock (translateY −8→0, opacity, 200 ms). It contains a 4 pt mini bar showing the bytes kept. The pill crossfades back to a Volt CTA ("Resume" or "Try again", 200 ms).
- **Recover:** the banner fades out (160 ms). The pill drains to the kept progress, and the Charge continues from there.
- **Inline input hints:** text and icon crossfade (140 ms). No other motion.

#### 4.4.10 Sheets, lists, toasts, banners, skeletons, presses

- **Sheets:** native presentation and dismissal only. Inside: radio dots scale 0→1 (`snappy`) and selected rows tint over 140 ms.
- **Library insert** (a save finishes while Library is open): the new row uses `entering` = fade 200 + scale 0.96→1, and the others reflow with `itemLayoutAnimation={layoutGentle}` (Reanimated FlatList prop, verified).
- **Library delete:** `exiting={FadeOut.duration(160)}`, the others reflow (`layoutGentle`). Undo re-inserts with the entering animation at the original index.
- **Grid:** the same, with ZoomIn 0.92→1 (200 ms). Filter-chip changes crossfade the whole list (140 ms) with no per-item motion.
- **Toast:** enters with translateY 16→0 and opacity (`smooth`); exits with opacity → 0 and translateY → 8 (160 ms `ease.exit`). Swipe down follows the finger (rubber band 0.5 upward) and dismisses past 24 pt or 600 pt/s. A new toast replaces the old one: the old one exits fast, and the new one enters 60 ms later.
- **Offline pill:** slides down from under the status bar (translateY −40→0, `smooth`). After 4 s it collapses to a 36 × 36 icon-only pill (width `layoutSmooth`); tapping expands it. "Back online": the background crossfades to `accent.fill` (dark) / `bg.inverse` (light) over 200 ms, holds 1200 ms, then exits upward.
- **Skeleton shimmer:** one shared value `t` (0→1, 1400 ms, linear, repeat). Each block's highlight band (120 pt wide, skewed 15°) uses `translateX = t·(cardWidth + 240) − 120 − blockX`, where `blockX` is measured once in `onLayout`. All blocks share one continuous sweep.
- **Press feedback:** buttons scale 0.97 (`snappy`) and the primary fill turns `accent.fillPressed` (90 ms). Cards scale 0.985. Rows get the `state.pressed` overlay (90 ms in, 140 ms out). Icon buttons' background turns `bg.controlPressed` and the icon scales 0.92. Android adds `android_ripple={{ color: state.ripple, foreground: true }}`.
- **Player chrome:** shows in 200 ms and hides in 280 ms (`ease.standard`). It auto-hides 3000 ms after playback starts. Double-tap seek: a 120 pt circle at the tap point (opacity 0.25→0, scale 0.6→1.2, 400 ms) plus a "10 s" label with chevrons. Swipe-down dismiss: translateY follows the finger, scale = 1 − min(dy/800, 0.15), backdrop opacity = 1 − min(dy/400, 1). It dismisses past dy 120 or 800 pt/s; otherwise it springs back (`snappy`).

### 4.5 Reduce Motion

Read it with Reanimated's `useReducedMotion()`. iOS `AccessibilityInfo.prefersCrossFadeTransitions()` also selects the crossfade variants. Replacement fades are built with `.reduceMotion(ReduceMotion.Never)` so they still play. Every other animation uses `ReduceMotion.System`.

| Animation | Standard | With Reduce Motion |
|---|---|---|
| Launch | Rise + fade stagger | One 200 ms fade, no translation |
| Lift-off | Mark flies into the lockup | Skipped |
| **The Morph** | Card grows from the input; stagger; scanline | The old layout fades out (120 ms), the new one fades in (200 ms), with no growing. Skeleton blocks pulse opacity 0.55↔1 (1200 ms, ease in-out). No scanline; the status text carries the state. |
| Ready | Staggered swap, dock slides up | 200 ms crossfade; the dock fades in |
| **The Charge** | Drain, meniscus, shimmer | It is still a progress bar, because progress is information. The fill starts at 0 with no drain, has a flat edge and no shimmer, and moves with 250 ms `ease.progress`. |
| Saving | Faster shimmer | Label only |
| **The Snap** | Disc, check draw, rings, sparks, tray stagger | The pill crossfades (200 ms) into a static "✓ Saved" state, then the tray crossfades in (200 ms). Total ≤ 500 ms. The haptic stays. |
| Errors | Icon tile pop | Crossfade |
| Toasts, offline pill | Slide | Fade |
| Lists | Spring reflow | Fade, instant reflow |
| Player swipe-down | Follows the finger | Still follows the finger (direct manipulation), then fades on dismiss |
| Double-tap seek | Ripple | Static "10 s" label for 600 ms |

### 4.6 Performance rules

1. The Charge uses the counter-translate clip (§14.3), never a `width` animation.
2. Progress shared values are written from the download callback at most 10 times per second. Interpolation runs on the UI thread. React state for the text label is throttled to 10 Hz too.
3. Loops (shimmer, meniscus, scanline, countdown) are cancelled with `cancelAnimation` when the screen loses focus or `AppState` leaves `active`.
4. Lists never animate on scroll. Thumbnails use `expo-image` `recyclingKey`.
5. Acceptance: 60 fps during The Morph, The Charge and The Snap on a low-end Android device (2–3 GB RAM, Android 9) and on iPhone XS-class hardware. No dropped frames on 120 Hz ProMotion during the Snap.

---

## 5. Haptics map

`src/theme/haptics.ts` exports `haptic(event)`. It does nothing when Settings → Haptics is off. It enforces at least 60 ms between haptics and at most 3 per second. It never fires for typing, hint changes, scrolling, progress ticks, or while the app is not in the foreground. On Android it uses `Haptics.performAndroidHapticsAsync(Haptics.AndroidHaptics.X)`, which needs no VIBRATE permission. On iOS, haptics are silent in Low Power Mode; that is system behavior.

| Event | iOS | Android (`AndroidHaptics.`) |
|---|---|---|
| Custom Paste button pressed (Android, iOS < 16) | `impactAsync(Light)` | `Virtual_Key` |
| X link accepted (paste, share, clipboard, Go) | `impactAsync(Light)` | `Segment_Tick` |
| Post ready | `impactAsync(Soft)` | `Segment_Frequent_Tick` |
| Media tile toggled | `selectionAsync()` | `Toggle_On` / `Toggle_Off` |
| Select all / Deselect all | `selectionAsync()` | `Segment_Tick` |
| Quality changed (sheet radio) | `selectionAsync()` | `Segment_Tick` |
| Save tapped | `impactAsync(Medium)` | `Context_Click` |
| Bytes complete → saving | `impactAsync(Soft)` | `Gesture_End` |
| **Saved (The Snap)** | `notificationAsync(Success)` | `Confirm` |
| Partly saved ("Saved 2 of 3") | `notificationAsync(Warning)` | `Reject` |
| Download canceled | `impactAsync(Rigid)` | `Toggle_Off` |
| Undo | `impactAsync(Light)` | `Toggle_On` |
| Blocking error (not_found, unavailable, no_media, unsupported link from paste or share, x_changed, download_failed after auto-retries, storage_full, save_failed, unknown) | `notificationAsync(Error)` | `Reject` |
| Recoverable warning (rate_limited, offline, network, permission_denied) | `notificationAsync(Warning)` | `Context_Click` |
| Invalid text submitted with Go | `notificationAsync(Warning)` | `Reject` |
| Auto-retry or auto-resume starts | `impactAsync(Light)` | `Clock_Tick` |
| Back online while a job waits | `impactAsync(Light)` | `Segment_Tick` |
| Swipe action crosses its threshold | `impactAsync(Rigid)` | `Segment_Tick` |
| Item deleted | `impactAsync(Medium)` | `Context_Click` |
| Long-press on a tile (custom preview) | `impactAsync(Medium)` (native iOS context menus bring their own) | `Long_Press` |
| Switch toggled | `selectionAsync()` | `Toggle_On` / `Toggle_Off` |
| Segmented control changed | `selectionAsync()` | `Segment_Tick` |
| Scrub start / end | `selectionAsync()` / `selectionAsync()` | `Drag_Start` / `Gesture_End` |
| Double-tap seek | `impactAsync(Light)` | `Virtual_Key` |
| Player swipe-down passes the dismiss threshold | `impactAsync(Light)` | `Segment_Tick` |
| Copy link | `impactAsync(Light)` | `Virtual_Key` |
| "Start saving" (onboarding) | `impactAsync(Light)` | `Confirm` |
| Clear files / Clear history confirmed | `notificationAsync(Success)` | `Confirm` |

---

## 6. Components

Conventions: every pressable has `accessibilityRole`, `accessibilityLabel` (copy deck §10.9) and a hit area of at least 44 × 44 pt (48 on Android where possible). Sizes are at the default text size; every height marked "min" grows with Dynamic Type. Wireframe glyphs: 🔗 link · 📋 clipboard · ▶ play · ✕ close · → go · ✓ check · ⋯ more · ↗ share · ⤓ save · ≋ liquid edge.

### 6.1 SmartInput

```
╭──────────────────────────────────────────────────╮   min 56 · radius 20 · bg.input · 1.5 pt border.input
│ 🔗  Paste an X link                  ╭─────────╮ │   pad L 16 · R 8 · gap 12
│                                      │ 📋 Paste│ │   trailing control 100 × 40 (capsule)
│                                      ╰─────────╯ │
╰──────────────────────────────────────────────────╯
  ✓ Looks like an X post                               hint line · min 20 · 8 pt below · subhead
```

| Part | Spec |
|---|---|
| Container | `minHeight` 56, radius 20, `bg.input`, 1.5 pt `border.input`, padding 0/8/0/16. Focus: 2 pt ring (`gradient.focus` dark / ink light) plus a glow layer at 0.5 (dark). |
| Leading icon | `link-2` 20, `text.tertiary`. When the text is a valid link: `circle-check` 20 `success.fg` (crossfade 140). |
| Text field | `body` 17/22 single line, `text.primary`. Placeholder "Paste an X link" in `text.tertiary` (5.0:1). `selectionColor` and Android `cursorColor` = `accent.ink`. |
| Field props | `keyboardType="url"` `inputMode="url"` `textContentType="URL"` `autoCapitalize="none"` `autoCorrect={false}` `spellCheck={false}` `autoComplete="off"` `importantForAutofill="no"` `returnKeyType="go"` `enablesReturnKeyAutomatically` `submitBehavior="blurAndSubmit"` `maxLength={2048}` `clearButtonMode="never"` |
| Trailing (empty) · iOS 16+ | `<ClipboardPasteButton style={{ width: 100, height: 40 }} cornerStyle="capsule" displayMode="iconAndLabel" backgroundColor={accent.selectedBg} foregroundColor={accent.selectedFg} acceptedContentTypes={['url', 'plain-text']} onPress={({ text }) => accept(text, 'paste')} />`. Check `Clipboard.isPasteButtonAvailable` first. At font scale ≥ 1.35, use `displayMode="iconOnly"` at 44 × 44, because the system label does not follow our layout. No permission alert ever appears. |
| Trailing (empty) · Android, iOS < 16 | Custom pill, height 40, padding H 14, radius pill, `accent.selectedBg`. `clipboard-paste` 18 + "Paste" (`button.secondary`) in `accent.selectedFg`. On press: `Clipboard.getStringAsync()` → parser. Haptic `Virtual_Key`. |
| Trailing (text, not valid) | "✕" clear: 32 pt circle `bg.control`, `x` 16 `text.secondary`, 44 hit. |
| Trailing (typed, valid) | "✕" plus **Go**: 40 pt circle `accent.selectedBg` with `arrow-right` 20 `accent.selectedFg`. This is the one Volt element (dark) in that state. |
| Hint line | `minHeight` 20, always reserved (no layout jump). `subhead` 15/20 + optional 16 pt icon, gap 6. Variants: neutral (`text.secondary`, no icon), info (`info.fg` + `info`), success (`success.fg` + `circle-check`), warning (`warning.fg` + `triangle-alert`). Near-miss hints appear 600 ms after the last keystroke, or immediately after a paste. Typing hints are **never** danger red. |

States:

| State | Visual | Hint |
|---|---|---|
| Empty, rest | Border 1.5 `border.input`, Paste control | none (or the clipboard nudge, §6.2) |
| Empty, focused | Focus ring | none |
| Typing, incomplete (`x.com/nas`) | Focus ring, "✕" | none |
| Near miss: profile, Space, list, community, search, home | Focus ring, "✕" | info: "That's an X profile, not a post", etc. (§10.2) |
| Not an X link | Focus ring, "✕" | info: "Only X links are supported" (with the site name if known: "That's a YouTube link. X Video works with X posts only.") |
| Valid, typed | Focus ring, leading check, "✕" + Go | success: "Looks like an X post" |
| Valid, pasted / shared / clipboard | Immediately starts The Morph | success (briefly visible during the morph) |
| Invalid text submitted with Go | Border `warning.fg` 1.5 pt (200 ms), stays editable | warning: "That doesn't look like a link. Paste a link to an X post." |

Accessibility: field label "X post link", hint "Paste or type a link to a post on X." Clear button "Clear link". Go button "Find post". Custom Paste "Paste link". The iOS system paste control brings its own localized label. Hint changes are announced: Android `accessibilityLiveRegion="polite"`; iOS `announceForAccessibility`, debounced 600 ms.

### 6.2 ClipboardSuggestion

Shown only on Save idle with an empty input, and only when Settings → Clipboard suggestions is on (the default). Never more than once per clipboard item.

**iOS: a "nudge" that never reads the clipboard**

```
╭──────────────────────────────────────────────────╮  min 48 · radius 16 · accent.subtle (dark) / bg.surface + e1 (light)
│ 📋  Copied a link? Tap Paste to check it.     ✕  │  subhead text.primary · icon 18 accent.ink · ✕ 32 (44 hit)
╰──────────────────────────────────────────────────╯
```

- Trigger: the app becomes active → `Clipboard.hasUrlAsync()`. This shows no system prompt; it only checks whether a URL is present. If it returns true and the nudge is not suppressed, the nudge fades in under the input, and the input's Paste control gets a one-time focus-ring pulse (600 ms).
- The nudge has no action of its own. Pasting happens through the system paste control, so there is no alert and no content shown that the user didn't ask for.
- Suppression: "✕" hides it until both (a) a later foreground where `hasUrlAsync()` is true and (b) 10 minutes have passed or `addClipboardListener` reported a change. After a paste, suppress until the clipboard changes.

**Android: a suggestion that shows only the detected X link**

```
╭──────────────────────────────────────────────────╮  radius 20 · bg.surface · e1 · padding 12/16
│ COPIED FROM X                                  ✕ │  micro text.secondary · ✕ 32 (44 hit)
│ 🔗 x.com/nasa/status/1867…9012     ╭──────────╮  │  footnote text.primary, middle-truncated
│                                    │ Save it  │  │  primary S (36), Volt
╰────────────────────────────────────╰──────────╯──╯
```

- Trigger: window focus, ≥ 300 ms after `AppState` turns active (Android 10+ only lets the focused app read the clipboard). Then `hasStringAsync()` → `getStringAsync()` → the engine's link finder.
- Show it only if an **X post link** is found and its post ID hash differs from the last 20 offered, dismissed or saved hashes (persisted). Never show any other clipboard content.
- While the suggestion is visible, "Save it" is the single Volt element. The input's Paste pill turns secondary (`bg.control` / `text.primary`).
- "Save it": the card fades out (140 ms) and The Morph starts with `source = 'clipboard'`.
- Android 12+ shows its own "pasted from your clipboard" toast when we read. That is expected. The Settings row subtitle says so up front (§10.7).

Motion: FadeInDown 200 (translateY −6→0), exit fade 140. No haptic on appear. Accessibility: iOS label "Copied a link? Tap Paste to check it." Android label "Copied X link, x.com/nasa/status/…, Save it". Close button "Dismiss suggestion".

### 6.3 Buttons

| Size | Height | Radius | Padding H | Label | Icon | Use |
|---|---|---|---|---|---|---|
| **L** | 56 | 28 | 24 | `button.primary` 18 | 20 | Dock CTA, Snap tray, onboarding |
| **M** | 48 | 24 | 20 | `button.secondary` 16 | 20 | Error cards, empty states, sheets |
| **S** | 36 | 18 | 14 | Inter 600 15/20 | 16 | Inline (suggestion "Save it", "Show", "Retry now"); hit area extended to 44 |

#### 6.3.1 Primary (Volt)

- Fill `accent.fill`. Light theme adds the `border.onVolt` hairline. Label `text.onVolt`, centered. Optional leading icon 20.
- **Secondary meta inside the label** (e.g. the size): Inter 600 15, color `text.onVoltMuted` = `rgba(10,10,13,0.70)` (≥ 6.4:1 on every gradient stop). Example: **Save video** ·  24 MB.
- Pressed: `accent.fillPressed` + scale 0.97. Disabled: `bg.control` fill, `text.disabled` label, no glow, `accessibilityState={{ disabled: true }}`, and the label explains why ("Select something to save").
- Glow (dark): e3 on a separate layer, only in the ready state (§4.4.4).
- Focus (hardware keyboard, Switch Control): `focus.ring` 2 pt, offset 2.

#### 6.3.2 ChargeButton (the primary while downloading and saving)

```
╭────────────────────────────────────────────────╮ ╭──────╮
│▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓≋   Downloading 40%          │ │  ✕   │   56 · radius 28   |   cancel 56
╰────────────────────────────────────────────────╯ ╰──────╯
 └ track ┘└── liquid (gradient) ──┘≋ meniscus · shimmer (in liquid) · labels (light copy on track, ink copy in liquid)
```

| Layer | Dark | Light |
|---|---|---|
| Track | `bg.control` `#202028` | `bg.inverse` `#0D0D12` (ink) |
| Liquid | `gradient.volt` 3-stop, fixed to pill coordinates (counter-translate, §14.3) | same |
| Meniscus | 10 pt SVG wave on the leading edge, same gradient color as the liquid at that x | same |
| Shimmer | `gradient.shimmer`, clipped to the liquid | same |
| Label on track | `text.primary` `#F4F4F7` | `#FFFFFF` |
| Label in liquid | `text.onVolt` | `text.onVolt` |

Accessibility: a single element with `accessibilityRole="progressbar"`, label "Downloading", `accessibilityValue={{ min: 0, max: 100, now: 40, text: '40 percent. 12.4 of 31 megabytes. 9 seconds left.' }}`. The cancel button is a separate element: "Cancel download".

#### 6.3.3 Secondary

`bg.control`, label `text.primary`, icon `text.primary` 20. Pressed `bg.controlPressed`. Disabled: label `text.disabled`.

#### 6.3.4 Tertiary (text button)

No fill. Label `button.secondary` in `accent.ink` (Volt in dark, ink in light). Minimum 44 tall. Pressed: a `bg.control` pill fades in (90 ms).

#### 6.3.5 Destructive

Secondary shape, label and icon (`trash-2`) in `danger.fg`. Pressed background `danger.bg`. Irreversible bulk actions confirm with a native `Alert.alert` using the `'destructive'` button style. Single deletes use an Undo toast instead.

### 6.4 IconButton

| Variant | Visual | Hit | Icon | Use |
|---|---|---|---|---|
| Plain 40 | Transparent; pressed `bg.control` | 48 | 20 `text.primary` | "⋯" on rows, header actions |
| Small 32 | `bg.control` circle | 44 | 16 `text.secondary` | Clear (✕) in input and chip |
| Cancel 56 | `bg.control` circle | 56 | `x` 22 `text.primary` | Dock cancel |
| Volt 40 | `accent.selectedBg` circle | 48 | `arrow-right` 20 `accent.selectedFg` | Go |
| Glass 44 | §3.9 player material | 48 | 22 `#FFFFFF` | Player chrome |
| Glass 72 | §3.9, play/pause | 72 | 32 `#FFFFFF` (filled) | Player center |

### 6.5 ActionDock (Save tab)

```
 ╭────────────────────────────────────────────────────────╮  radius 36 · padding 8 · margin 12 from the column edges
 │          12.4 of 31.0 MB · 2.1 MB/s · 9 s left          │  meta row 20 (downloading only), footnote tabular
 │ ╭──────────────────────────────────────────╮ ╭──────╮  │
 │ │▓▓▓▓▓▓▓▓▓▓▓▓≋   Downloading 40%           │ │  ✕   │  │  L pill + 56 cancel, gap 8
 │ ╰──────────────────────────────────────────╯ ╰──────╯  │
 ╰────────────────────────────────────────────────────────╯
                     8 pt above the tab bar, or above the keyboard
```

- Placement: absolutely positioned at the bottom of the Save screen, inside a native `SafeAreaView edges={['bottom']}` from react-native-safe-area-context. Inside a tab child on iOS, that inset includes the tab bar height; on Android, tab content already sits above the navigation bar. Add an 8 pt margin. Verify on iOS 18 (docked tab bar) and iOS 26 (floating glass tab bar).
- Material per §3.9 (GlassView / BlurView / solid). The Save scroll view gets `paddingBottom` = dock height + 16, so content is never hidden.

| Save state | Dock content |
|---|---|
| idle, typing, resolving, error·resolve | Hidden (the card owns the actions) |
| ready | Primary L: "**Save video** · 24 MB" (label rules §10.4) |
| ready, nothing selected | Primary L disabled: "Select something to save" |
| ready, saved before | Primary L: "**Save again** · 24 MB" |
| ready, quality "Ask every time" | Primary L: "**Choose quality**" → quality sheet in ask mode |
| downloading | Meta row + ChargeButton + cancel |
| downloading, stalled or offline | Meta "Waiting for connection…" + stalled ChargeButton + cancel |
| saving | ChargeButton "Saving to Photos…" (cancel hidden) |
| done | Tray: [▶ Play] secondary L · [↗ Share] secondary L · [＋ Save another] primary L, gap 8. Play and Share hug their content (padding H 16, `button.secondary`); Save another fills the rest. Below a 360 pt column, or at font scale > 1.3, Play and Share become 56 pt icon-only circles (their labels stay in `accessibilityLabel`). |
| error·download | ErrorBanner above the dock + primary L "Resume" + secondary "Cancel" |
| error·save | ErrorBanner + primary L "Try again" + secondary "Share instead" |
| auto-save (shared, setting on) | ChargeButton immediately; label "Saving automatically…" until the first bytes |

At font scale ≥ 1.6, or a column narrower than 340 pt, the done tray leaves the dock and stacks vertically inside the card as full-width L buttons. The dock then hides.

### 6.6 PostCard

```
╭────────────────────────────────────────────────────╮  radius 28 · bg.surface · 1 pt border.subtle (dark) / e1 (light)
│ 🔗 x.com/nasa/status/1867…9012                (✕) │  LinkChip 44
│ ┌────┐ NASA ◈                             Dec 2    │  AuthorRow min 56 · avatar 40
│ │ 🛰 │ @NASA                                       │
│ └────┘                                             │
│ Liftoff! Watch the crew launch to the space        │  PostText · body 17/24 · 3 lines
│ station live from Kennedy Space Center…            │
│ Show more                                          │  tertiary · 44 hit
│ ↳ From @SpaceX's quoted post                       │  eyebrow (only for quoted media)
│╭──────────────────────────────────────────────────╮│  media inset 8 · radius 20
││                                                  ││
││                       (▶)                        ││  preview button 56
││ VIDEO · 1:12                              1080p  ││  badges
│╰──────────────────────────────────────────────────╯│
│ ◔ Quality                       1080p · ~24 MB   › │  QualityRow 52
│ ♥ 12.4K   💬 1,024                                 │  StatsRow 32
╰────────────────────────────────────────────────────╯
```

Card: radius 28, `bg.surface`, dark 1 pt `border.subtle` / light e1. Horizontal padding 16 for text rows; media inset 8. Vertical rhythm: chip 44 → author 56 → 8 → text → 12 → media → 4 → quality 52 → stats 32 → 8 bottom padding.

#### 6.6.1 LinkChip

Height 44, padding 0/6/0/16. `link-2` 16 `text.tertiary`, then the link without its scheme (`x.com/nasa/status/1867349012…`) in `footnote` `text.secondary`, `numberOfLines={1}`, `ellipsizeMode="middle"`. Trailing: Small IconButton "✕" (label "Clear link"). When `source = 'share'`, a 16 pt eyebrow "SHARED FROM X" (`micro`, `text.secondary`) sits above the chip.

#### 6.6.2 AuthorRow

Minimum height 56, padding H 16, gap 12.

- Avatar 40: a circle, or a rounded square (radius 10) when the API's avatar shape is "Square" (organizations). "Hexagon" falls back to a circle. `expo-image`, `cachePolicy="memory-disk"`, `transition={150}`. If the image fails: `bg.control` with the name's first letter in Bricolage 700 16 `text.secondary`.
- Name: `headline`, one line, tail truncation, then the verification badge 16 after a 4 pt gap.
- Handle: `footnote` `text.secondary`.
- Date, right-aligned: `footnote` `text.tertiary`, relative: "now", "5m", "3h", "Dec 2", or "Dec 2, 2024" when not this year.
- Not pressable. No profile navigation; that is out of scope by design.
- Accessibility: one element, "NASA, verified organization, @NASA, posted December 2".

#### 6.6.3 VerificationBadge (our own glyph)

16 × 16 SVG drawn from lucide `badge-check` geometry. The scalloped outline is **filled** with the badge color (no stroke); the check (`m9 12 2 2 4-4`) is stroked `#FFFFFF` at 2.25 with round caps, on the 24-unit grid scaled to 16. Colors: `badge.blue` (individuals), `badge.gold` (organizations), `badge.gray` (government). It is not X's asset. Accessibility text, merged into the author row: "verified account", "verified organization", "verified government account".

#### 6.6.4 PostText

`body` 17/24 `text.primary`, padding H 16. Collapsed to 3 lines. "Show more" / "Show less" appears only when `onTextLayout` reports more than 3 lines; it uses Inter 600 15 in `accent.ink`. Expand and collapse use `layoutSmooth`. Mentions, hashtags, cashtags and links render in weight 600 `text.primary` and are **not** tappable. Links show their display URL. Empty text hides the block. RTL languages get `writingDirection: 'rtl'`.

#### 6.6.5 StatsRow

`caption` `text.tertiary`, icons 14 (`heart`, `message-circle`), gap 16, height 32, padding H 16. Compact numbers via `Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 })` → "12.4K". The row is hidden when the counts are missing. Repost and view counts are not shown (usually unavailable). Accessibility: "12,400 likes, 1,024 replies".

#### 6.6.6 Eyebrows and chips inside the card

| Element | Spec |
|---|---|
| Quoted-media eyebrow | Height 28, padding H 16. `corner-down-right` 14 + "From @SpaceX's quoted post" in `footnote` `text.secondary` |
| Saved-before chip | Under the chip row. Pill 28 tall, `info.bg`, `history` 14 + "Saved before · Dec 2" in `caption` `info.fg`, then a tertiary "Open in Library" (caption 600) |
| Success row (done) | Height 44 under the chip row. `circle-check` 20 `success.fg` + "Saved to Photos" in `headline` `success.fg`. Right: tertiary "Library ›" (caption 600) |
| Partial-success row | `triangle-alert` 20 `warning.fg` + "Saved 2 of 3" in `headline` `text.primary`, then "1 item didn't download." `footnote` + tertiary "Retry 1 item" |

### 6.7 Media

#### 6.7.1 MediaHero (one item)

- Box: width = card width − 16. Aspect (height/width) = clamp(media aspect, 0.5625 for 16:9, 1.25 for 4:5). Height ≤ 55% of the window height; if capped, the width shrinks and the box centers.
- Layers, bottom to top: a backdrop (same poster, `contentFit="cover"`, `blurRadius={40}`, opacity 0.55), the poster (`contentFit="contain"`), a bottom gradient `rgba(10,10,13,0) → rgba(10,10,13,0.45)` 64 pt tall, the badges, then the preview button.
- Badges: bottom-left, 12 pt from the edges. Pill 22 tall, radius 6, padding H 8, `overlay.media`, `micro` in `text.onMedia`: "VIDEO · 1:12", "GIF", "PHOTO". Bottom-right for videos: the selected quality ("1080p").
- **Preview (P1):** a 56 pt center button (`overlay.media`; GlassView `clear` on iOS 26) with a filled `play` 24 `#FFFFFF`. Tap → inline `VideoView` streaming the **smallest** variant, muted, with a 32 pt mute toggle top-right. GIFs loop. The poster stays until `onFirstFrameRender`. Tap again to pause. The preview stops when Save is tapped, so the download gets the bandwidth.
- Photos: no preview button. Tap → the full-screen viewer.

#### 6.7.2 MediaGrid (2–4 items)

Container inset 8, radius 20, `overflow: 'hidden'`, gap 4. Inner tile corners `radius.xs` 6; the outer corners follow the container.

| Count | Layout | Container height (W = container width) |
|---|---|---|
| 2 | Two columns, tiles 4:5 | ((W − 4) / 2) × 1.25 |
| 3 | Left tile full height; right column holds two stacked tiles | W × 0.75 |
| 4 | 2 × 2, tiles 4:3 | ((W − 4) / 2) × 0.75 × 2 + 4 |

Below the grid: **SelectionBar**, height 40, padding H 16. "3 of 4 selected" (`footnote` `text.secondary`, tabular) on the left; tertiary "Select all" / "Deselect all" on the right. It is a polite live region.

#### 6.7.3 MediaTile

- Layers: poster (cover) → dim overlay (`overlay.mediaDim`, only when unselected) → badge (bottom-left) → selection indicator (top-right, inset 8) → item ring (replaces the indicator during download).
- Selection indicator, 28 visual / 44 hit. Selected: `accent.fill` circle + 2 pt `#FFFFFF` ring + 16 pt check (stroke 3, `text.onVolt`). Unselected: `rgba(10,10,13,0.35)` circle + 2 pt `#FFFFFF` ring. Shadow `0 1px 3px rgba(0,0,0,0.4)`.
- Tap toggles selection (haptic). Long-press opens the full-screen preview. All items start selected.
- States: selected · unselected · pressed (scale 0.97) · pending · active · done · failed (§6.9.2) · disabled while saving.
- Accessibility: `accessibilityRole="checkbox"`, label "Video 1 of 3, 42 seconds", `accessibilityState={{ checked }}`, hint "Double-tap to include or exclude. Long-press to preview."

#### 6.7.4 SensitiveCover

When the post is marked possibly sensitive, the poster gets `blurRadius={60}` plus a 0.35 `overlay.media` layer. Centered stack: `eye-off` 24 `#FFFFFF`, "Sensitive content" (`headline` `#FFFFFF`), "X marked this post as possibly sensitive." (`footnote` `rgba(255,255,255,0.8)`), and an S button "Show" (fill `rgba(255,255,255,0.16)`, label `#FFFFFF`). Show reveals it for this session (200 ms crossfade). **Save stays enabled.** The copy never mentions accounts, age checks or signing in.

### 6.8 Quality

#### 6.8.1 QualityRow (in the card)

Height 52, padding H 16, gap 12. `gauge` 20 `text.secondary` · "Quality" (`callout` `text.primary`) · spacer · value (`callout` 600 `text.primary`, tabular) · `chevron-right` 18 `text.tertiary`.

| Media | Value | Pressable |
|---|---|---|
| Video | "1080p · ~24 MB" | Yes → `quality?mode=pick` |
| Several videos | "Best for all · ~46 MB" | Yes |
| Default "Ask every time" | "Choose when saving" (`text.secondary`) | Yes |
| GIF | "GIF · loops · 3.2 MB" | No chevron, not pressable |
| Photo | "Original · 2048 × 1536" | No chevron, not pressable |

Accessibility: "Quality, 1080p, about 24 megabytes. Double-tap to change."

#### 6.8.2 QualityPicker sheet (`quality`)

```
                      ───                                  grabber (iOS)
  Quality                                           (✕)    title.2 · close 40
  Applies to this post.                                    footnote text.secondary
╭────────────────────────────────────────────────────╮
│ (◉)  1080p                                  BEST    │  row min 64 · radio 22
│      1920 × 1080 · ~24.1 MB                         │  footnote text.secondary, tabular
├────────────────────────────────────────────────────┤  hairline inset 54
│ ( )  720p                                           │
│      1280 × 720 · ~11.8 MB                          │
├────────────────────────────────────────────────────┤
│ ( )  480p                                           │
│      852 × 480 · ~5.2 MB                            │
├────────────────────────────────────────────────────┤
│ ( )  360p                             DATA SAVER    │
│      640 × 360 · ~2.6 MB                            │
╰────────────────────────────────────────────────────╯
  Change the default in Settings → Default quality.        footnote text.tertiary
╭────────────────────────────────────────────────────╮
│              Save 1080p video  ·  24 MB             │  ask mode only: primary L
╰────────────────────────────────────────────────────╯
```

- Radio: 22 pt ring, 2 pt `border.strong`. Selected: ring `accent.ink` + 10 pt dot `accent.ink` (`snappy` scale-in).
- Tags (`micro`): BEST on `accent.subtle` (text `accent.ink` dark / `text.primary` light); DATA SAVER on `bg.control` (`text.secondary`).
- Labels come from the **shorter** side: 1080 → "1080p", 720 → "720p", 480 → "480p", 360 or 320 → "360p". Vertical 720 × 1280 is "720p". If two variants share a label, add the bitrate: "720p · 2.2 Mbps".
- Size = bitrate × duration ÷ 8, shown as "~24.1 MB". Omitted when the bitrate is unknown.
- **Pick mode:** tap → select, haptic, auto-dismiss after 250 ms so the user sees the confirmation.
- **Ask mode** (default "Ask every time", or "Choose quality" on the dock): no auto-dismiss. CTA "Save {label} video · {size}". Swipe-down cancels.
- **Several videos:** a top segmented control "Best · Data saver" sets them all, then one section per video ("Video 1 · 0:42") with its own radios.
- Accessibility: a radio group. Each row: `accessibilityRole="radio"`, label "1080p, 1920 by 1080, about 24 megabytes, best quality", checked state.

### 6.9 Progress elements

#### 6.9.1 ProgressMeta

`footnote` 13/18, tabular, `text.secondary`, centered, one line (two lines allowed at large text sizes). Formats in §9.4.

#### 6.9.2 ItemRing (per item on tiles)

24 pt visual. Track: 2.5 pt `rgba(255,255,255,0.35)`. Progress arc: 2.5 pt `accent.fill`, round cap, clockwise from 12 o'clock. It sits on imagery, so it is always Volt. **Pending:** dashed ring (3 on / 3 off) in `#FFFFFF` at 60%. **Done:** solid `accent.fill` disc with a 12 pt check (`text.onVolt`). **Failed:** `danger.fg` disc with a white "!" (Inter 700 13).

#### 6.9.3 MiniBar

Height 4, radius 2, track `bg.control`. Fill: `gradient.volt` (dark) / ink `#0D0D12` (light). Used in DownloadCard, the iOS accessory and error banners (bytes kept).

#### 6.9.4 CountdownRing

20 pt. Track 2 pt `border.strong`. The arc (2 pt `accent.ink`) depletes linearly. The remaining seconds sit next to it in `caption` 600 tabular. Used for rate-limit and auto-retry waits.

### 6.10 SuccessState (done)

- Card: the success row (§6.6.6) appears under the chip row. Media tiles show the done check.
- Dock: the tray (§6.5).
- Copy variants (§10.5): "Saved to Photos" · "Saved to Library" (Photos off) · "Saved to Photos and Library" is **not** used, because the first line is enough · "Saved 3 items to Photos" · "Saved 2 of 3".
- **At least one destination is always on.** Settings will not let both "Save to Photos" and "Keep a copy in Library" be off; the second switch shows an inline note instead (§7.6).
- Photos permission denied during saving: the item is still saved in the Library, and the state becomes the `permission_denied` banner (§8).

### 6.11 Download status outside the Save card

#### 6.11.1 DownloadCard (top of Library, section "Saving now")

```
╭──────────────────────────────────────────────────╮  radius 20 · bg.surface · e1 · min 88
│ ┌──────┐  Downloading 2 of 3                 (✕) │  thumb 56 r12 · headline
│ │ thumb│  @NASA · 41.2 of 58.0 MB                │  footnote tabular text.secondary
│ └──────┘  ▓▓▓▓▓▓▓▓▓▓▓▓▓░░░░░░░░░         61%     │  MiniBar + caption tabular
╰──────────────────────────────────────────────────╯
```

States: downloading · waiting ("Waiting for connection…" with `wifi-off` 14 `warning.fg`) · saving ("Saving to Photos…", with the shimmer on the MiniBar) · failed ("Download interrupted" `danger.fg` + tertiary "Resume") · done (fades out 160 ms while the item enters the list). Tapping the card goes to the Save tab.

#### 6.11.2 iOS 26 bottom accessory (`NativeTabs.BottomAccessory`)

Rendered only while a save runs and the selected tab is Library or Settings.
- `regular` placement: 32 pt thumb (radius 8) + "Downloading 61%" (`subhead`) + a 2 pt MiniBar along the bottom. Tap → Save tab.
- `inline` placement: a 20 pt ring + "61%".
- The state lives in the save store, outside the accessory, because two instances render. Other platforms use the Save tab badge dot and the Library DownloadCard.

#### 6.11.3 "Save in progress" chip (on Save)

When Save shows a new post while an earlier job still runs: a 32 pt pill under the top bar with a 16 pt ring + "1 save in progress · 61%" (`caption` 600) + `chevron-right` 14. Tap → Library.

### 6.12 Error components

#### 6.12.1 ErrorCard (resolve phase; replaces the card body under the chip row)

```
╭────────────────────────────────────────────────────╮
│ 🔗 x.com/someone/status/1867…                 (✕) │
│                                                    │
│  ┌──────┐                                          │  icon tile 64 · radius 20 · severity bg
│  │  ⌛  │                                          │  icon 28 · stroke 1.75 · severity fg
│  └──────┘                                          │
│  X needs a short break                             │  title.2 text.primary
│  Too many requests right now. Trying again         │  body text.secondary
│  in 12 s.  ◔                                       │  CountdownRing inline
│                                                    │
│  ╭──────────────────╮   Cancel                     │  primary M + tertiary
│  │    Retry now     │                              │
│  ╰──────────────────╯                              │
│  Details                                           │  tertiary caption → error-details sheet
╰────────────────────────────────────────────────────╯
```

- Padding 16, left-aligned, gap 12 between blocks, 20 above the buttons.
- Severity sets the icon tile and a card border at 40% (dark) / 30% (light) alpha:
  - **neutral** (not_found, unavailable, no_media, unsupported_x_link): tile `bg.control`, icon `text.secondary`, no colored border.
  - **info** (not_x_link from a share or paste): `info`.
  - **warning** (rate_limited, offline, network, permission_denied): `warning`.
  - **danger** (x_changed, download_failed, storage_full, save_failed, unknown): `danger`.
- The title is always `text.primary`, never colored. One primary (Volt) action at most.
- "Details" appears only for codes with technical detail: network, x_changed, download_failed, save_failed, unknown.

#### 6.12.2 ErrorBanner (download and save phase; sits above the dock)

```
╭──────────────────────────────────────────────────╮  radius 20 · severity.bg · padding 12/16 · gap 4
│ ⚠  Download interrupted                          │  icon 20 severity.fg + subhead 600 text.primary
│    We kept 12.4 MB. Resuming in 3 s…             │  footnote text.secondary
│    ▓▓▓▓▓▓▓▓░░░░░░░░░░░░  40%                     │  MiniBar (bytes kept) + caption
╰──────────────────────────────────────────────────╯
```

`accessibilityRole="alert"`; announced when it appears.

#### 6.12.3 Error details sheet (`error-details`)

Title "Details". A selectable block in the system monospace font (`Menlo` / `monospace`, 13/18) showing: error code, HTTP status, host (never full request headers), time, app version and build, OS version, network type. **No personal data.** Actions: secondary "Copy details" (toast "Details copied") and tertiary "Report on GitHub", which opens the repository's new-issue page in the browser with the title and details prefilled. Nothing is sent automatically.

### 6.13 OfflinePill (global)

```
              ╭──────────────────────────────────────────────╮
              │ ⌁  You're offline · Saves resume when online │   36 tall · radius 18 · bg.elevated · e2 · padding H 14
              ╰──────────────────────────────────────────────╯
```

- `wifi-off` 16 `warning.fg` · "You're offline" (`subhead` 600 `text.primary`) · " · Saves resume when online" (`footnote` `text.secondary`).
- Placement: top center at `insets.top + 4` (iOS) / `+ 8` (Android), above all content, `pointerEvents="box-none"` around it. Mounted in the root layout, hidden in the player.
- After 4 s it collapses to a 36 × 36 icon-only pill; tapping expands it.
- "Back online": `wifi` 16 + "Back online" on `accent.fill` (dark, `text.onVolt`) / `bg.inverse` (light, `text.onInverse`), 1.2 s, then it exits.
- Source: `useNetworkState()`. Offline means `isConnected === false || isInternetReachable === false`. A `null` value means unknown: show nothing.
- Accessibility: `accessibilityRole="alert"` when it appears; "Back online" is announced politely.

### 6.14 Toast

```
 ╭──────────────────────────────────────────────────╮
 │ ✓  Link copied                                   │   min 52 · radius 20 · padding H 16 · gap 12
 ╰──────────────────────────────────────────────────╯
 ╭──────────────────────────────────────────────────╮
 │ 🗑  Deleted "Liftoff! Watch the crew…"     Undo  │   action: tertiary, 44 hit
 ╰──────────────────────────────────────────────────╯
```

- Icon 20 `text.primary` (optional). Message `subhead` `text.primary`, at most 2 lines. Action `button.secondary` 600 in `accent.ink`.
- Position: the bottom of the content column, 8 pt above the dock if visible, otherwise 8 pt above the tab bar. Width = column − 24.
- Duration: 4000 ms; 6000 ms with an action. With a screen reader on: at least 10 000 ms (Android: `AccessibilityInfo.getRecommendedTimeoutMillis`).
- One at a time; a new toast replaces the current one. Swipe down to dismiss. Material per §3.9.
- Accessibility: announced politely. The action is focusable and is also exposed as an `accessibilityActions` entry ("Undo").

### 6.15 Skeletons

- **PostCard skeleton:** the LinkChip is real, not a skeleton. Avatar circle 40 · name bar 12 × 120 (radius 6) · handle bar 10 × 80 · two text bars 12 tall at 100% and 72% width · media block radius 20, 16:9 (1:1 for `/photo/` links) · quality bar 12 × 160.
- Colors `skeleton.base`, with the shimmer band in `skeleton.highlight` (§4.4.10).
- Accessibility: the container is `accessibilityRole="progressbar"` with label "Loading post"; its children are hidden from assistive tech.
- Library and Settings read local data, so they almost never need skeletons. Exception: the storage figures show 10 × 80 bars for "Calculating…".

### 6.16 EmptyState (Library)

```
                 ┌────┐┌────┐┌────┐
                 │ ▼  ││    ││    │      illustration 96 × 96: three overlapping tilted tiles,
                 │ ▬  ││    ││    │      the front one shows the Drop in Volt (ink in light)
                 └────┘└────┘└────┘
                Nothing saved yet                   title.1 center
      Videos you save show up here, ready to        body text.secondary center · max width 320
      watch offline and share.
    ╭──────────────────────────────────────────╮
    │ ↗  Share from X                          │    how-to group · rows min 56
    │    In X, tap Share, then X Video.        │
    ├──────────────────────────────────────────┤
    │ 📋 Paste a link                          │
    │    Copy a post link, then tap Paste.     │
    ╰──────────────────────────────────────────╯
                    ╭──────────────╮
                    │ 📋 Paste      │                 iOS: ClipboardPasteButton · Android: primary M "Paste a link"
                    ╰──────────────╯
```

The Paste control here pastes straight away: it switches to the Save tab and starts The Morph with the pasted text. Other variants: **search empty** ("No matches for “{query}”" / "Try a name, @handle or words from the post."), **filter empty** ("No GIFs yet" / "No photos yet" / "No videos yet"), and **after Clear history** (the default empty state).

### 6.17 LibraryItem

**List row**

```
┌────────────────────────────────────────────────────┐
│ ┌────────┐  Liftoff! Watch the crew launch to   ⋯ │  min 88 · padding 8/16 · gap 16
│ │        │  the space station live from…           │  subhead 500 text.primary · 2 lines
│ │   1:12 │  @NASA · Dec 2 · 24.1 MB                │  footnote text.secondary · tabular
│ └────────┘                                         │
└────────────────────────────────────────────────────┘   hairline border.subtle inset 104
```

- Thumb 72 × 72, radius 14, from the **local poster file** (works offline). Badge bottom-right: duration (videos) or "GIF" / "PHOTO" (`micro` on `overlay.media`). Several items: a top-right pill with `layers` 12 + "3".
- Title: the first line of the post text, or a fallback: "Video from @NASA", "GIF from @NASA", "3 photos from @NASA".
- Trailing "⋯" Plain IconButton → the `item/[id]` sheet.
- **Not kept** (saved while "Keep a copy in Library" was off): normal thumb (the poster is always kept), meta "In Photos · not kept here". Tap → item sheet with "Download again".
- **File removed:** thumb at 0.4 opacity with a centered 32 pt `overlay.media` circle holding `cloud-download` 20 `#FFFFFF`. Meta line "File removed · Tap to download again" (`text.tertiary`). Tap → `router.navigate({ pathname: '/', params: { url, source: 'library' } })`.
- **Swipe** (`ReanimatedSwipeable`): swipe left reveals **Delete** (dark `#FF6B6B` with an ink `trash-2`, 7.1:1; light `#C42B2B` with a white icon, 5.6:1). A full swipe past 60% deletes. Swipe right reveals **Share** (`bg.control`). A haptic fires at each threshold.
- **Long-press:** iOS shows a native context menu (`Link.Menu` / `Link.MenuAction` with SF Symbols): Play · Share · Save to Photos again · Open post in X · Copy post link · Delete (destructive). Android opens the item sheet (haptic `Long_Press`).
- Accessibility: one element. Label "Liftoff! Watch the crew launch…, video, 1 minute 12 seconds, by @NASA, December 2, 24.1 megabytes". Default activation = Play. `accessibilityActions`: Share, Save to Photos again, Delete, More actions.

**Grid tile:** 1:1, radius 14, poster cover, badge bottom-left, multi-item count top-right, the file-removed overlay when needed. Tap → player. Same long-press and accessibility as the list row.

**Section headers:** "Today", "Yesterday", "This week", "This month", "Earlier". `footnote` 600 `text.secondary`, padding 20 above, 8 below, sticky (`stickyHeaderIndices`).

**FilterChip:** height 32, radius pill, padding H 14, `subhead` 500. Unselected: `bg.control` + `text.primary`. Selected: `accent.selectedBg` + `accent.selectedFg`. Chips: All · Videos · GIFs · Photos. `accessibilityRole="tab"`, selected state.

### 6.18 Player chrome

```
╭──────────────────────────────────────────────────╮  black · status bar follows chrome
│ (✕)                 2 / 3            (⎚)  (⋯)   │  glass 44 at insets.top + 8 · counter caption pill
│                                                  │
│                                                  │
│                     video                        │
│   «10                 (▶)               10»      │  center 72 glass · double-tap zones (thirds)
│                                                  │
│                    • ━ •                         │  page dots (several items)
│ 0:42 ━━━━━━━━━━━━━●──────────────────────  1:12  │  scrubber: track 4 (8 while scrubbing) · thumb 14 → 20
│ (🔇)                          (↗)        (⤓)    │  glass 44 · insets.bottom + 12
╰──────────────────────────────────────────────────╯
```

- **Top:** Close (`x` 22) at left 16. A centered counter "2 / 3" (`caption` 600 `#FFFFFF` on an `overlay.media` pill) for multi-item posts. Right: AirPlay on iOS (`VideoAirPlayButton`, tint `#FFFFFF`, 44) and More (`ellipsis` → item sheet).
- **Center:** Play/Pause 72 glass circle with a filled 32 pt icon. Visible while paused, or whenever the chrome shows.
- **Scrubber:** times in `caption` tabular `rgba(255,255,255,0.86)`. Track radius pill: unplayed `rgba(255,255,255,0.24)`, buffered `rgba(255,255,255,0.40)`, played `#FFFFFF`. White thumb with shadow. 44 pt touch height. While scrubbing, a bubble above the thumb shows "0:42" (`numeral.m` `#FFFFFF` on `overlay.media`, radius 12, padding 6/10). Scrubbing sets `player.currentTime` with scrubbing mode enabled (`scrubbingModeOptions`).
- **Bottom row:** Mute (`volume-2` / `volume-x`), spacer, Share (`share` iOS / `share-2` Android), Save to Photos (`arrow-down-to-line`).
- **Several items:** horizontal paging; dots are 6 pt with a gap of 6; the active one is a 16 × 6 pill `#FFFFFF`, inactive ones `rgba(255,255,255,0.4)`.
- **GIF:** muted, looping, no scrubber, no mute button, a "GIF" badge under the close button.
- **Photo:** pinch zoom 1–4×, double-tap zooms 2.5× at the touch point, pan while zoomed. Actions: Share and Save to Photos.
- **Can't play:** centered `triangle-alert` 28 `#FFFFFF`, "Can't play this file" (`headline`), "It may have been removed." (`footnote`), secondary "Download again".
- **Screen reader on:** the chrome never auto-hides. Double-tap seek is replaced by visible "Back 10 seconds" / "Forward 10 seconds" buttons (`rotate-ccw` / `rotate-cw` 44).

### 6.19 Settings components

| Component | Spec |
|---|---|
| Section header | `footnote` 600 `text.secondary`, sentence case. Padding 24 above, 8 below, inset 20. |
| Group | `bg.surface`, radius 20, dark 1 pt `border.subtle` / light e1, `overflow: 'hidden'`, margin H 16. |
| Row | Min 52, padding H 16, gap 12. Icon tile 30 × 30, radius 8, `bg.control`, icon 18 `text.primary`. Title `callout` `text.primary`. Optional subtitle `footnote` `text.secondary`, up to 3 lines. Trailing: Switch, value (`callout` `text.secondary`) + `chevron-right` 18 `text.tertiary`, or nothing. Hairline separators inset 58. |
| Destructive row | Title `danger.fg`. Icon tile `danger.bg` with the icon in `danger.fg`. |
| Switch | RN `Switch`. iOS: `trackColor={{ true: accent.ink }}`, system off-state. Android: `trackColor={{ false: dark '#4A4A57' / light '#B8B8C4', true: accent.ink }}`, `thumbColor` on dark `#0A0A0D` / light `#FFFFFF`, off dark `#D4D4DC` / light `#FFFFFF`. The label is the row title. |
| SegmentedControl | Height 40, radius 20, track `bg.control`, padding 3. The thumb (radius 17, `accent.selectedBg`) slides with `snappy`. Segments: 16 pt icon + `subhead` 500. Selected label `accent.selectedFg`, others `text.secondary`. Accessibility: a radio group with the label "Appearance". |
| StorageBar | 8 tall, radius 4, track `bg.control`. Segments: Videos (`gradient.volt` dark / ink light), GIFs and photos (`#2FEFE0` dark / `slate.500` light). Legend: 8 pt dots + `caption`. Total in `numeral.m` ("1.2 GB") + `caption` "used by X Video". |

### 6.20 Sheet scaffold

Every sheet uses the same scaffold on both platforms (Android form sheets have no native header):
- Top padding 8 below the iOS grabber, 16 on Android.
- Title row, height 56: `title.2` on the left; a 40 pt "✕" Plain IconButton on the right (label "Close"). It appears on both platforms for clarity.
- Body, then a bottom area with `insets.bottom + 16` padding.

**Item actions sheet (`item/[id]`):** a header row with a 56 pt thumb (radius 12), the title (`subhead` 500, 2 lines) and meta (`footnote`). Then 52 pt action rows with 20 pt icons: Play (`play`) · Share · Save to Photos again (`arrow-down-to-line`) · Open post in X (`external-link`) · Copy post link (`copy`) · Delete from Library (`trash-2`, destructive). For a removed file, **Download again** (`cloud-download`) replaces Play, Share and Save to Photos again.

### 6.21 Onboarding parts

- **StepCard:** radius 24, `bg.surface` (e1 light), padding 20. A 28 pt number disc (`accent.selectedBg`, numeral in Bricolage 700 15 `accent.selectedFg`), a `title.3` title, a `body` `text.secondary` description and a 120 pt illustration area.
- **Share illustration** (drawn with Views, no bitmaps, no X logo): a mock share-sheet row of four 52 pt rounded app tiles in neutral grays. The third tile is the X Video icon with a 2 pt `accent.ink` ring and a "X Video" label. On iOS, a "More ⋯" tile sits at the end.
- **PrivacyRow:** `shield-check` 20 `success.fg` + `subhead` `text.secondary`.

### 6.22 Brand lockup, RecentTile

- **Lockup** (Save top bar, height 52): the Drop mark (SVG, `viewBox="296 256 432 512"`, rendered 24 × 28) + 8 pt gap + "X Video" in Bricolage 800 20/24, −0.4 tracking, `text.primary`. Not pressable. Accessibility: header role, "X Video".
- **RecentTile:** 112 × 112, radius 14, poster cover, badge bottom-left. Tap → player. Long-press: iOS context menu / Android item sheet. The section header row "Recently saved" (`headline`) has a tertiary "See all" → Library. The strip shows up to 10 tiles, gap 8, horizontal and snapping.

---

## 7. Screens and every state

Wireframes are for a 393 × 852 pt phone (margin 20) in the dark theme. The light theme uses the same layout with light tokens. Status bar and home indicator are omitted unless relevant.

### 7.1 Save (Home) · `src/app/(tabs)/index.tsx`

**Vertical structure:** top bar 52 (lockup) → hero (collapses after a link is accepted) → SmartInput / PostCard (the same container) → hint line → context zone (clipboard suggestion, Recently saved or How it works) → bottom padding → ActionDock (floating) → tab bar. One `ScrollView`; `keyboardShouldPersistTaps="handled"`.

#### 7.1.1 First run (no saves yet)

```
┌──────────────────────────────────────────────┐
│ ▼ X Video                                    │  top bar 52
│                                              │
│ Save any                                     │  display.hero
│ X video.                                     │
│ Paste a post link, or share one from the     │  body text.secondary
│ X app.                                       │
│                                              │  24
│ ╭──────────────────────────────────────────╮ │
│ │ 🔗 Paste an X link           ╭─────────╮ │ │  SmartInput (Paste = the Volt element)
│ │                              │📋 Paste │ │ │
│ ╰──────────────────────────────╰─────────╯─╯ │
│                                              │  hint line (empty, reserved)
│ How it works                                 │  headline · 32 above
│ ╭───────────────────╮ ╭───────────────────╮  │  two tiles, gap 12, min 128 tall, radius 20, bg.surface
│ │ ↗                 │ │ 📋                │  │  icon 24 accent.ink
│ │ Share from X      │ │ Paste a link      │  │  headline
│ │ Tap Share on any  │ │ Copy a post link, │  │  footnote text.secondary
│ │ post, then        │ │ then tap Paste.   │  │
│ │ X Video.          │ │                   │  │
│ ╰───────────────────╯ ╰───────────────────╯  │
│ 🛡 No sign-in. No tracking. Your saves stay  │  PrivacyRow · footnote · 16 above
│   on this phone.                             │
├──────────────────────────────────────────────┤
│    ⬇ Save        ▣ Library       ⚙ Settings  │  NativeTabs
└──────────────────────────────────────────────┘
```

At accessibility text sizes the two tiles stack vertically.

#### 7.1.2 Idle with saves

"How it works" and the privacy row are replaced by **Recently saved**:

```
│ Recently saved                      See all  │  headline + tertiary
│ ╭────────╮ ╭────────╮ ╭────────╮ ╭───        │  RecentTile 112, gap 8, horizontal snap
│ │        │ │        │ │        │ │           │
│ │ 1:12   │ │ GIF    │ │ PHOTO  │ │           │
│ ╰────────╯ ╰────────╯ ╰────────╯ ╰───        │
```

#### 7.1.3 Clipboard suggestion

iOS shows the nudge row directly under the input: "📋 Copied a link? Tap Paste to check it. ✕". The Paste control pulses once. Android shows the "COPIED FROM X" card with **Save it** (§6.2). In both cases the suggestion sits between the hint line and the context zone and pushes it down (`layoutSmooth`).

#### 7.1.4 Focused and typing

The keyboard is open with the focus ring on. On windows shorter than 740 pt, the hero subtitle collapses. The context zone stays scrollable. The tab bar sits under the keyboard on Android. Return key = **Go**.

#### 7.1.5 Typing hints (inline, no card)

| Input | Hint (variant) |
|---|---|
| `x.com/nasa` | info: "That's an X profile, not a post. Open a post and copy its link." |
| `x.com/i/spaces/1…` | info: "That's an X Space. Only posts with video, GIFs or photos can be saved." |
| `x.com/i/lists/…`, `/communities/…`, `/search?…`, `/home` | info: "That's an X {list / community / search / home} link, not a post." |
| `youtube.com/watch?v=…` | info: "That's a YouTube link. X Video works with X posts only." |
| Unknown site | info: "Only X links are supported." |
| `hello` + Go | warning: "That doesn't look like a link. Paste a link to an X post." |
| Valid link | success: "Looks like an X post" |

#### 7.1.6 Detected (valid, typed, not yet submitted)

Leading icon becomes `circle-check`. The Go button (Volt) appears next to "✕". The hint reads "Looks like an X post". Go or return starts The Morph.

#### 7.1.7 Resolving

```
│ ▼ X Video                                    │
│ ╭──────────────────────────────────────────╮ │
│ │ SHARED FROM X                            │ │  (share only)
│ │ 🔗 x.com/nasa/status/1867…9012       (✕) │ │
│ │━━━━━━━━━━━──────────────────────────────│ │  scanline · 2 pt · moving
│ │ ◯  ▬▬▬▬▬▬▬▬▬                             │ │  skeleton (shimmer)
│ │    ▬▬▬▬▬                                 │ │
│ │ ▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬       │ │
│ │ ▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬                 │ │
│ │╭────────────────────────────────────────╮│ │
│ ││░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░││ │  media 16:9 (1:1 for /photo/)
│ ││░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░││ │
│ │╰────────────────────────────────────────╯│ │
│ │ ▬▬▬▬▬▬▬▬▬▬▬▬▬                            │ │
│ ╰──────────────────────────────────────────╯ │
│              Finding the post…               │  status · footnote text.secondary · center
│                                              │
│                   Cancel                     │  tertiary · appears at ≥ 7 s
```

The status text changes over time (§9.2). The dock is hidden. "✕" or Cancel aborts the request (AbortController) and reverse-morphs.

#### 7.1.8 Ready, one video

```
│ ╭──────────────────────────────────────────╮ │
│ │ 🔗 x.com/nasa/status/1867…9012       (✕) │ │
│ │ ◉  NASA ◈                         Dec 2  │ │
│ │    @NASA                                 │ │
│ │ Liftoff! Watch the crew launch to the    │ │
│ │ space station live from Kennedy Space…   │ │
│ │ Show more                                │ │
│ │╭────────────────────────────────────────╮│ │
│ ││                                        ││ │
│ ││                  (▶)                   ││ │
│ ││ VIDEO · 1:12                    1080p  ││ │
│ │╰────────────────────────────────────────╯│ │
│ │ ◔ Quality               1080p · ~24 MB › │ │
│ │ ♥ 12.4K   💬 1,024                       │ │
│ ╰──────────────────────────────────────────╯ │
│ ╭──────────────────────────────────────────╮ │  dock (glass)
│ │ ╭──────────────────────────────────────╮ │ │
│ │ │        Save video  ·  24 MB          │ │ │  Volt + one-time glow
│ │ ╰──────────────────────────────────────╯ │ │
│ ╰──────────────────────────────────────────╯ │
```

#### 7.1.9 Ready, one GIF or one photo

GIF: the hero shows the poster with the preview button; tapping it loops the GIF inline, muted (the same tiny file the user is about to save). The quality row reads "GIF · loops · 3.2 MB". The dock reads "**Save GIF** · 3.2 MB". Photo: no preview button; the quality row reads "Original · 2048 × 1536"; the dock reads "**Save photo** · 1.1 MB".

#### 7.1.10 Ready, several items (2–4)

```
│ │╭───────────────────╮╭──────────────────╮│ │
│ ││               (✓) ││              (✓) ││ │  selection 28 (44 hit)
│ ││                   ││                  ││ │
│ ││ VIDEO · 0:42      ││ PHOTO            ││ │
│ │╰───────────────────╯╰──────────────────╯│ │
│ │╭───────────────────╮╭──────────────────╮│ │
│ ││░░(dimmed)░░░░ ( ) ││              (✓) ││ │  unselected = dimmed
│ ││░░░░░░░░░░░░░░░░░░░││                  ││ │
│ ││ GIF               ││ VIDEO · 1:05     ││ │
│ │╰───────────────────╯╰──────────────────╯│ │
│ │ 3 of 4 selected               Select all │ │
│ │ ◔ Quality                Best for all ›  │ │
│ ╰──────────────────────────────────────────╯ │
│        [ Save 3 items  ·  41 MB ]            │  dock
```

With 0 selected, the dock is disabled: "Select something to save". If every selected item is the same type, the label names it: "Save 2 videos", "Save 3 photos".

#### 7.1.11 Ready: special cases

| Case | Change |
|---|---|
| Possibly sensitive | SensitiveCover on the media (§6.7.4). Save stays enabled. |
| Media from the quoted post | Eyebrow "↳ From @SpaceX's quoted post" above the media |
| Saved before | Info chip "Saved before · Dec 2 · Open in Library" under the chip row. Dock: "Save again · 24 MB". |
| `/video/2` or `/photo/3` in the link | Only that item is preselected; the rest are unselected. The SelectionBar explains: "1 of 4 selected · from your link". |
| Long post text | 3 lines + "Show more" |
| No post text | Text block hidden; media follows the author row |

#### 7.1.12 Downloading

```
│ │ ◔ Quality               1080p · ~24 MB › │ │  disabled (text.disabled), not pressable
│ ╰──────────────────────────────────────────╯ │
│ ╭──────────────────────────────────────────╮ │
│ │    12.4 of 31.0 MB · 2.1 MB/s · 9 s left  │ │  meta
│ │ ╭─────────────────────────────╮ ╭──────╮ │ │
│ │ │▓▓▓▓▓▓▓▓▓▓▓▓≋ Downloading 40%│ │  ✕   │ │ │  The Charge + cancel
│ │ ╰─────────────────────────────╯ ╰──────╯ │ │
│ ╰──────────────────────────────────────────╯ │
```

Several items: tiles show ItemRings (pending, active, done). Label "Downloading 2 of 3 · 61%". Meta "Item 2 of 3 · 41.2 of 58.0 MB · 3.4 MB/s · 5 s left". Items download one after another; the overall percentage is weighted by bytes. The "✕" in the chip row is hidden while downloading; cancel lives in the dock. Leaving the tab or the app does not stop the download (§9.6).

#### 7.1.13 Waiting (stalled or offline)

The meniscus is flat and the liquid at 70%. Label "Waiting for X…" (stalled 2 s or more while online), or "Waiting for connection…" when offline. The meta line keeps the byte count: "12.4 of 31.0 MB · Paused". When the connection returns, the download auto-resumes (haptic Light / `Clock_Tick`).

#### 7.1.14 Saving

Label "Saving to Photos…". **The first save ever** (with Save to Photos on) asks for Photos access here, with the system prompt only: iOS add-only (`NSPhotoLibraryAddUsageDescription`), Android 7–9 storage permission; Android 10+ needs none. The Charge holds at 100% with the faster shimmer while the prompt is up. Allowed → continue to done. Denied → the `permission_denied` banner (§8).

#### 7.1.15 Done

```
│ ╭──────────────────────────────────────────╮ │
│ │ 🔗 x.com/nasa/status/1867…9012       (✕) │ │
│ │ ✓ Saved to Photos              Library › │ │  success row (success.fg)
│ │ ◉  NASA ◈                         Dec 2  │ │
│ │ …                                        │ │
│ ╰──────────────────────────────────────────╯ │
│ ╭──────────────────────────────────────────╮ │
│ │ ╭────────╮ ╭─────────╮ ╭──────────────╮ │ │  tray: Play · Share · Save another
│ │ │ ▶ Play │ │ ↗ Share │ │ ＋ Save another│ │ │
│ │ ╰────────╯ ╰─────────╯ ╰──────────────╯ │ │
│ ╰──────────────────────────────────────────╯ │
```

| Variant | Success row | Notes |
|---|---|---|
| Single, Photos on | "Saved to Photos" | iOS lands in Recents; Android in `Movies/X Video` or `Pictures/X Video` |
| Single, Photos off | "Saved to Library" | |
| Several | "Saved 3 items to Photos" | |
| Partial | "Saved 2 of 3" + "1 item didn't download." + "Retry 1 item" | Haptic Warning instead of Success; the Snap is replaced by a neutral crossfade |
| Photos denied | "Saved to Library" + `permission_denied` banner | |

Play opens the player at the first saved item. Share opens the system share sheet with the local file(s) (`Sharing.shareAsync(fileUri, { mimeType, UTI })`). Save another reverse-morphs to idle. The just-saved item appears first in Recently saved.

#### 7.1.16 Errors

Resolve-phase errors replace the card body with an ErrorCard. Download and save errors show an ErrorBanner above the dock. Every code is specified in §8. Example (`not_found`):

```
│ ╭──────────────────────────────────────────╮ │
│ │ 🔗 x.com/someone/status/1867…        (✕) │ │
│ │  ┌──────┐                                │ │
│ │  │  ⌕✕  │                                │ │  search-x, neutral tile
│ │  └──────┘                                │ │
│ │  This post doesn't exist anymore         │ │  title.2
│ │  It may have been deleted, or the link   │ │  body text.secondary
│ │  has a typo.                             │ │
│ │  ╭──────────────────────╮                │ │
│ │  │   Try another link   │                │ │  primary M
│ │  ╰──────────────────────╯                │ │
│ ╰──────────────────────────────────────────╯ │
```

#### 7.1.17 Canceled

The Charge drains, the pill returns to "Save video", and a toast says "Download canceled" with **Undo** (6 s). Undo resumes from the kept bytes. Once the toast expires, the partial file is deleted.

#### 7.1.18 Another save still running

A new share or paste arrives while a save runs. The running job moves to the background queue. Save shows the new post with the chip "1 save in progress · 61%" under the top bar (§6.11.3). The tab badge and the Library "Saving now" card show the job too.

#### 7.1.19 Auto-save when shared (setting on)

Share → resolving → ready (dock slides in already charging, label "Saving automatically…") → downloading → saving → done. **Zero taps.** Cancel stays available throughout. When there are several items, all of them save. When quality is "Ask every time", auto-save uses **Best** and says so in the meta line ("Best quality · change in Settings").

### 7.2 Share entry

| # | Situation | What happens |
|---|---|---|
| S1 | First-ever launch from the share sheet | Splash → Save already resolving. Onboarding is deferred to the next icon launch. |
| S2 | App in the background, Save idle | The app comes forward on the Save tab. The Morph plays from the input (continuity). |
| S3 | App was on Library or Settings | Switch to the Save tab instantly, then The Morph. |
| S4 | A sheet, the player or onboarding is open | `router.dismissAll()`, then Save. |
| S5 | A save is running | Job continues in the background (§7.1.18). |
| S6 | Shared text has no link | Card error: "No link found" / "There's no link in what you shared. Share the post itself, or copy its link." Primary "Paste a link instead". |
| S7 | Shared link isn't X | Card error (info): "That's a {Site} link" / "X Video works with X posts only." Primary "Try another link". |
| S8 | Shared X link isn't a post (profile, Space…) | `unsupported_x_link` card (§8). |
| S9 | Auto-save on | §7.1.19 |

iOS share-sheet tip: when X Video isn't in the list, the onboarding card and the Library empty state say "Can't see X Video? Scroll the app row, tap More, and turn it on."

### 7.3 Library · `src/app/(tabs)/library/index.tsx`

**Header:** large title "Library" (Bricolage 800 34 on iOS, 24 on Android). Search bar "Search saved posts": iOS `headerSearchBarOptions` with `hideWhenScrolling: true`; Android, a search action button that expands the bar. Right action: the grid/list toggle (`grid-2x2` / `rows-3`, labels "Show as grid" / "Show as list"), persisted.

**List header (scrolls with content):** filter chips All · Videos · GIFs · Photos (gap 8, padding 4/20/12), then a "Saving now" DownloadCard when a job runs.

```
┌──────────────────────────────────────────────┐
│ Library                                 ⊞   │  large title + view toggle
│ ╭──────────────────────────────────────────╮ │
│ │ 🔍 Search saved posts                    │ │  native search
│ ╰──────────────────────────────────────────╯ │
│ (All) (Videos) (GIFs) (Photos)               │  filter chips
│ Saving now                                   │
│ ╭──────────────────────────────────────────╮ │
│ │ ▢ Downloading 2 of 3                (✕)  │ │  DownloadCard
│ │   @NASA · 41.2 of 58.0 MB                │ │
│ │   ▓▓▓▓▓▓▓▓▓▓▓▓░░░░░░░░░           61%    │ │
│ ╰──────────────────────────────────────────╯ │
│ Today                                        │  sticky section header
│ ▢ Liftoff! Watch the crew launch to …     ⋯ │  LibraryItem 88
│   @NASA · 9:41 AM · 24.1 MB                  │
│ ─────────────────────────────────────        │
│ ▢ GIF from @dog_rates                     ⋯ │
│   @dog_rates · 8:02 AM · 3.2 MB              │
│ Yesterday                                    │
│ ▢ (removed) File removed · Tap to download … │  file-removed row
└──────────────────────────────────────────────┘
```

| State | Spec |
|---|---|
| Empty | EmptyState (§6.16). The search bar is hidden and the chips are hidden. |
| Populated, list | `Animated.FlatList`, `getItemLayout` (fixed 88, but measured at large text sizes), `windowSize={7}`, `initialNumToRender={12}`, `removeClippedSubviews` on Android. Newest first. Sections: Today · Yesterday · This week · This month · Earlier. |
| Populated, grid | 3 columns (4 / 5 on wide columns), gap 6, square tiles radius 14. Same sections (headers span all columns). |
| Searching | Matches post text, author name and handle (case- and accent-insensitive), debounced 150 ms. Results keep the sections. Empty → "No matches for “{query}”". |
| Filtered | The list crossfades (140 ms). Empty → "No GIFs yet" etc. with the "How it works" link. |
| Saving now | DownloadCard on top. When it finishes, the card fades out and the item enters the list. |
| Item actions | "⋯", Android long-press or an accessibility action → `item/[id]` sheet. iOS long-press → native context menu. |
| Delete | Swipe or sheet → row exits → toast "Deleted “Liftoff! Watch…”" + **Undo** (6 s). The file and record are deleted only when the toast expires (soft delete). Photos copies are never touched. |
| File removed | Desaturated row (§6.17). Tap → Save, resolving with `source=library`. |
| Offline | Everything works except "Download again", which is disabled with the hint "Connect to the internet to download again." |

### 7.4 Player · `src/app/player/[id].tsx`

| State | Spec |
|---|---|
| Video, playing | Chrome visible for 3 s, then hidden; tap toggles it. `useVideoPlayer(localUri, p => { p.loop = false; p.timeUpdateEventInterval = 0.25; p.play(); })`. `VideoView` `contentFit="contain"`, `nativeControls={false}`, `allowsPictureInPicture` (optional P2, needs the expo-video config option). |
| Video, paused | Chrome stays. Big Play button. |
| Video, ended | Replay icon (`rotate-ccw` 32) in the center button; the scrubber stays at the end. |
| GIF | Loop, muted, no scrubber, "GIF" badge. |
| Photo | Zoom and pan (§6.18). |
| Several items | Horizontal paging. The counter and dots update. Only the visible page's player plays. |
| Loading | Local files reach the first frame in under 150 ms. Show the poster until `onFirstFrameRender`. |
| Can't play | §6.18 error state. |
| Dismiss | × · swipe down · Android Back. |

### 7.5 Sheets

Quality picker (§6.8.2), item actions (§6.20), error details (§6.12.3). All use detents and grabbers per §2.3.

### 7.6 Settings · `src/app/(tabs)/settings/index.tsx`

```
┌──────────────────────────────────────────────┐
│ Settings                                     │  large title
│ Saving                                       │
│ ╭──────────────────────────────────────────╮ │
│ │ ◔  Default quality             Best   › │ │
│ │ ▦  Save to Photos                  [●━] │ │  subtitle: "Also adds each save to your photo library."
│ │ ▤  Keep a copy in Library          [●━] │ │  subtitle: "Watch and share saves here, even offline."
│ │ ⚡  Save automatically when shared [━○] │ │  subtitle: "Skip the Save button when you share from X."
│ ╰──────────────────────────────────────────╯ │
│ Convenience                                  │
│ ╭──────────────────────────────────────────╮ │
│ │ 📋 Clipboard suggestions           [●━] │ │  subtitle per platform (§10.7)
│ │ 📳 Haptics                          [●━] │ │
│ ╰──────────────────────────────────────────╯ │
│ Appearance                                   │
│ ╭──────────────────────────────────────────╮ │
│ │ ( ◐ System )(  ☼ Light )(  ☾ Dark )      │ │  SegmentedControl
│ ╰──────────────────────────────────────────╯ │
│ Storage                                      │
│ ╭──────────────────────────────────────────╮ │
│ │ 1.2 GB  used by X Video                  │ │  numeral.m + caption
│ │ ▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▒▒▒▒▒░░░░░░░░░░░░░░   │ │  StorageBar
│ │ ● Videos 1.1 GB   ● GIFs & photos 96 MB  │ │
│ │──────────────────────────────────────────│ │
│ │ 🧹 Clear library files                    │ │  destructive
│ │ ☰✕ Clear history                         │ │  destructive
│ ╰──────────────────────────────────────────╯ │
│ About                                        │
│ ╭──────────────────────────────────────────╮ │
│ │ 🛡 Privacy promise                     › │ │
│ │ 🎁 What's new                          › │ │
│ │ ⟳  Check for updates                  ↗ │ │  opens GitHub Releases in the browser
│ │ </> Source code on GitHub              ↗ │ │
│ │ 📜 Open-source licenses                › │ │
│ │ ⓘ  Version                  1.0.0 (12)   │ │  long-press copies
│ ╰──────────────────────────────────────────╯ │
│ Made without trackers. No sign-in, ever.     │  footnote text.tertiary, centered
└──────────────────────────────────────────────┘
```

| Interaction / state | Spec |
|---|---|
| Default quality | Pushes `settings/quality`: three radio rows. **Best**: "Highest quality available. Bigger files." **Data saver**: "Smallest file that still looks good. Great on mobile data." **Ask every time**: "Choose before each save." |
| Destination guard | Turning off the last destination is refused: the switch springs back, haptic Warning, and an inline note under the row says "Keep at least one: Photos or Library." |
| Storage calculating | Numbers show skeleton bars (10 × 80) and "Calculating…". |
| Storage empty | "Nothing stored yet" and an empty bar. The clear rows are disabled. |
| Clear library files | Native alert. Title "Clear library files?" Message "This removes {1.2 GB} of saved files from X Video. Your history stays, so you can download anything again. Photos aren't affected." Buttons "Cancel" / "Clear files" (destructive). Then the toast "Library files cleared" and the storage figures update. |
| Clear history | Native alert. "Clear history?" / "This removes every item from your Library, including saved files. Photos aren't affected." Buttons "Cancel" / "Clear history" (destructive). Then the toast "History cleared". |
| Appearance | Applies instantly (`Appearance.setColorScheme`). No restart. |
| Privacy promise (`settings/privacy`) | Large title "Privacy". Five rows with icons: **No sign-in, ever.** "X Video never asks for an account, a password or cookies." · **Nothing tracked.** "No analytics, no ads, no tracking code." · **Only X sees the request.** "To fetch a post, X Video asks X's public servers for it, like a browser would. Nothing else leaves your phone." · **Your saves stay here.** "Files live on this phone. Delete them anytime." · **Open source.** "Read every line on GitHub." |
| What's new (`settings/whats-new`) | Cards per version (version as `title.3`, date as `footnote`, bullet list as `body`). |
| Licenses (`settings/licenses`) | Rows: package name (`callout`), version and license (`footnote`). Tap expands the full text (system monospace 12/16). Bricolage Grotesque and Inter (OFL) first. |

### 7.7 Onboarding · `src/app/onboarding.tsx` (one rich screen)

```
┌──────────────────────────────────────────────┐
│                                              │
│ ▼                                            │  Drop mark 40 tall
│ Keep the good stuff.                         │  display.title
│ Save videos, GIFs and photos from X posts,   │  body text.secondary
│ straight to your phone.                      │
│ ╭──────────────────────────────────────────╮ │
│ │ ①  Share from X                          │ │  StepCard
│ │    In any post, tap Share ⇪, then        │ │
│ │    X Video.                              │ │
│ │  ┌───┐ ┌───┐ ┌───┐ ┌───┐                 │ │  share-row illustration, X Video ringed
│ │  │   │ │   │ │ ▼ │ │ ⋯ │                 │ │
│ │  └───┘ └───┘ └───┘ └───┘                 │ │
│ │    Can't see X Video? Tap More and turn  │ │  iOS-only tip · footnote text.tertiary
│ │    it on.                                │ │
│ ╰──────────────────────────────────────────╯ │
│ ╭──────────────────────────────────────────╮ │
│ │ ②  Or paste a link                       │ │
│ │    Copy the post's link, open X Video,   │ │
│ │    tap Paste.                            │ │
│ ╰──────────────────────────────────────────╯ │
│ 🛡 No sign-in. No tracking. Your saves stay  │
│   on this phone.                             │
│ ╭──────────────────────────────────────────╮ │
│ │              Start saving                │ │  primary L, pinned to the bottom
│ ╰──────────────────────────────────────────╯ │
└──────────────────────────────────────────────┘
```

- Cards enter with a 60 ms stagger (FadeInDown 280). The share illustration's ring pulses **once** (2 s) and then rests. Reduce Motion: static.
- It asks for **no** permissions. Photos access is requested at the first save.
- Android copy: "In any post, tap Share, then X Video." No "More" tip.
- Shown once. Re-openable from Settings → What's new ("How X Video works").

### 7.8 Global crash screen (ErrorBoundary in the root layout)

```
┌──────────────────────────────────────────────┐
│                                              │
│  ┌──────┐                                    │  64 tile · danger.bg · triangle-alert
│  │  ⚠   │                                    │
│  └──────┘                                    │
│  Something broke on our side                 │  display.title
│  Your saved videos are safe. Restart the     │  body text.secondary
│  app to keep going.                          │
│                                              │
│  ╭──────────────────────────────────────╮    │
│  │               Restart                │    │  primary L: remount the tree + router.replace('/')
│  ╰──────────────────────────────────────╯    │
│  ╭──────────────────────────────────────╮    │
│  │            Copy details              │    │  secondary M → toast "Details copied"
│  ╰──────────────────────────────────────╯    │
│              Report on GitHub ↗              │  tertiary → issue page in the browser
│  ▸ Show details                              │  collapsible monospace block
└──────────────────────────────────────────────┘
```

It renders without depending on the router or the stores. It uses only theme tokens and fonts, so a broken store can't break the crash screen.

### 7.9 Offline (global)

| Where | Behavior |
|---|---|
| Everywhere except the player | OfflinePill (§6.13) |
| Save idle | Normal. A paste still runs The Morph, then shows the `offline` card with auto-resume. |
| Resolving | Becomes the `offline` card. When back online it retries automatically (haptic Light). |
| Downloading | Waiting state (§7.1.13), then auto-resume |
| Library | Fully usable; "Download again" disabled |
| Player | Plays local files normally |
| Settings | "Check for updates" and "Source code on GitHub" still open the browser (the browser handles being offline) |

### 7.10 Not found route (`+not-found.tsx`)

Centered: `search-x` tile, title "This page doesn't exist", body "The link that opened X Video didn't match anything.", primary M "Go to Save" → `router.replace('/')`.

### 7.11 Tablets and landscape

The content column is centered with `maxWidth: 560`. The dock and toasts align to the column. On iPad, sheets present as centered form sheets (system). The Library grid uses 4–5 columns. The player fills the screen and rotates; other screens follow the system orientation (`orientation: "default"` once tablets are verified; otherwise portrait).

---

## 8. Error catalog

### 8.1 Every error code

Where it shows: **inline** = the SmartInput hint line, no morph · **card** = replaces the PostCard body (resolve phase) · **banner** = above the dock (download/save phase). Haptics are written as iOS / Android. Titles and bodies are final copy.

| Code | When | Surface · severity · icon | Title | Body | Primary | Secondary | Automatic recovery | Haptic |
|---|---|---|---|---|---|---|---|---|
| `invalid_link` | Typed or pasted text has no link; shared content has no link | Typed/pasted: **inline** warning `triangle-alert`. Shared: **card** neutral `link-2-off` | (card) "No link found" | Inline: "That doesn't look like a link. Paste a link to an X post." Card: "There's no link in what you shared. Share the post itself, or copy its link." | Card: "Paste a link instead" (focuses the input) | — | — | Typed with Go: Warning / `Reject`. Shared: Error / `Reject`. Plain typing: none. |
| `not_x_link` | A link to another site | Typed/pasted: **inline** info. Shared: **card** info `link-2-off` | (card) "That's a {Site} link" (fallback "That's not an X link") | Inline: "That's a {Site} link. X Video works with X posts only." (fallback "Only X links are supported.") Card: "X Video works with X posts only. Share a post from the X app, or paste its link." | Card: "Try another link" | — | — | Shared: Error / `Reject`. Inline: none. |
| `unsupported_x_link` | An X link that isn't a post: profile, Space, list, community, broadcast, search, home | Typed/pasted: **inline** info. Shared or deep link: **card** neutral `link-2-off` | "That's not a post link" | Variant: "This link opens {@nasa's profile · an X Space · a list · a community · a live broadcast · X search}. Open a post with a video, GIF or photo and copy its link." | "Try another link" | "Open in X" | — | Card: Error / `Reject` |
| `not_found` | The post doesn't exist (deleted, or a bad ID) | **Card** neutral `search-x` | "This post doesn't exist anymore" | "It may have been deleted, or the link has a typo." | "Try another link" | "Open in X" | — | Error / `Reject` |
| `unavailable` | X withholds the post (protected account, suspended account, withheld in a country, restricted media) | **Card** neutral `eye-off`, with an "X says" quote block (§8.3) | "This post isn't available" | X says: “{cleaned reason}” — then: "X Video can only save posts that are public." | "Try another link" | "Open in X" | — | Error / `Reject` |
| `no_media` | The post has no video, GIF or photo (also checks the quoted post) | **Card** neutral `image-off`, above a mini preview (author row + 2 lines of text) | "No video in this post" | Text only: "This post only has text." Link card: "This post links to a website, but has no video, GIF or photo of its own." Poll: "This post has a poll, but no video, GIF or photo." | "Try another link" | "Open in X" | — | Error / `Reject` |
| `rate_limited` | HTTP 429, or the engine reports throttling | **Card** (resolve) / **banner** (download) · warning `hourglass` + CountdownRing | "X needs a short break" | "Too many requests right now. Trying again in {12} s." After 3 automatic tries: "X is still busy. Try again in a minute." | "Retry now" | "Cancel" | Wait for `Retry-After` (clamped to 5–120 s), otherwise 15 s → 30 s → 60 s; 3 tries max | Warning / `Context_Click` when shown; Light / `Clock_Tick` when a retry fires |
| `offline` | No connection when the request starts | **Card** (resolve) warning `wifi-off`. Download phase: the waiting state (§7.1.13), not an error. | "You're offline" | "We'll find the post as soon as you're back online." | "Retry" | "Cancel" | Retries on reconnect for as long as the screen is open | Warning / `Context_Click` |
| `network` | Timeout, DNS or TLS failure, connection reset, or X 5xx while online | **Card** / **banner** · warning `cloud-off` | "Couldn't reach X" | "The connection dropped or X didn't answer. Check your connection and try again." | "Retry" | "Details" | Resolve: 1 silent retry after 1 s before showing anything | Warning / `Context_Click` |
| `x_changed` | X's response can't be read (schema changed, unexpected shape) | **Card** danger `unplug` | "X changed something on their side" | "X Video can't read this post right now. An app update usually fixes this." | "Check for updates" (GitHub Releases in the browser) | "Report problem" (error-details sheet) | — | Error / `Reject` |
| `download_failed` | The media download breaks midway (network drop, CDN error, truncated file) | **Banner** · warning while auto-resuming, danger after · `cloud-off` / `octagon-alert` + MiniBar of bytes kept | Auto: "Download interrupted". Final: "Download failed" | Auto: "We kept {12.4 MB}. Resuming in {3} s…" Final: "We kept {12.4 MB}, so trying again picks up where it stopped." | "Resume" | "Cancel" | Resume after 1 s, 3 s, 9 s (3 tries). A 403/404 on the media URL triggers one silent re-resolve to get fresh URLs. | Light / `Clock_Tick` on each auto-resume; Error / `Reject` at the end |
| `storage_full` | Not enough space (checked before starting: needed + 200 MB headroom; or ENOSPC during the download) | **Banner** danger `hard-drive` | "Your phone is out of space" | "This save needs about {24 MB}. Free up some space, then try again." | "Try again" | "Manage storage" (Settings → Storage) | — | Error / `Reject` |
| `permission_denied` | Photos access denied (status denied, or `canAskAgain` false) | **Banner** warning `lock-keyhole` | "X Video can't add to Photos" | "Your {video} is safe in the Library. Allow access to Photos to save it there too." iOS adds: "Choose “Add Photos Only”." | "Open Settings" (`Linking.openSettings()`) | "Share instead" | When the app becomes active again and access is now granted, the save completes by itself (with the Snap) | Warning / `Context_Click` |
| `save_failed` | Adding to Photos failed for another reason (format, system error) | **Banner** danger `triangle-alert` | "Couldn't save to Photos" | "Your {video} is safe in the Library. You can share it to Photos instead." | "Share instead" | "Try again" | — | Error / `Reject` |
| `unknown` | Anything unclassified | **Card** / **banner** danger `circle-help` | "Something went wrong" | "That's on us, not you. Try again, and if it keeps happening, let us know." | "Try again" | "Copy details" | — | Error / `Reject` |

App-level states that are not engine codes:

| State | Where | Copy | Actions |
|---|---|---|---|
| File missing | Library row, player | "File removed · Tap to download again" / player "Can't play this file" · "It may have been removed." | "Download again" |
| Playback failed | Player | "Can't play this file" · "Your phone couldn't open it." | "Try again" · "Share" (another app may play it) |
| Sharing unavailable | Toast | "Sharing isn't available on this device." | — |
| Crash | Global screen (§7.8) | "Something broke on our side" · "Your saved videos are safe. Restart the app to keep going." | "Restart" · "Copy details" · "Report on GitHub" |

"Share instead" opens the system share sheet with the local file. On iOS the sheet's "Save Video" adds it to Photos without X Video's own permission, so this path always works.

### 8.2 Retry, resume and timeout policy

| Phase | Problem | Silent attempts | Visible automatic recovery | Limit |
|---|---|---|---|---|
| Resolve | Timeout, 5xx, connection error | 1 retry after 1 s | — | then the `network` card |
| Resolve | 429 | — | Countdown (`Retry-After`, else 15/30/60 s) | 3 |
| Resolve | Offline | — | On reconnect | while the screen is open |
| Download | Drop or CDN error | — | Resume at 1 s / 3 s / 9 s | 3, then the banner |
| Download | Offline | — | Waiting state, resume on reconnect | unlimited |
| Download | 403/404 on the media URL | Re-resolve the post once | — | 1 |
| Save | Photos permission | — | Completes on return from Settings if granted | 1 |

Timeouts: resolve request 12 s, the silent retry 8 s (≤ 20 s in total). Download stall: 2 s shows "Waiting for X…"; 30 s without bytes counts as a drop (auto-resume rules apply).

### 8.3 Cleaning X's reason text (never suggest signing in)

1. Take X's tombstone or reason text.
2. Remove every sentence that matches `/\b(log ?in|sign ?in|sign ?up|create an account|follow|request access|verify your age|age verification|settings|learn more)\b/i`.
3. Remove URLs and any trailing "Learn more".
4. Trim. If fewer than 12 characters remain, use our fallback for the reason category:
   - protected account: "This post is from an account that limits who can see its posts."
   - suspended account: "This post is from a suspended account."
   - withheld: "This post isn't available in your country."
   - restricted media and everything else: "X limits who can see this post."
5. Show it as a quote block: `bg.control`, radius 12, padding 12, a 2 pt left bar in `border.strong`, a `footnote` "X says" label, and the text in `subhead` `text.primary`, at most 3 lines.
6. Always follow it with "X Video can only save posts that are public." Never mention the user's account, signing in, following, age checks or "requesting access" (describing the *author's* account, as in the fallbacks above, is fine). Unit-test the cleaner with real tombstone strings.

### 8.4 Error writing rules

- Say what happened, then what to do. At most 2 sentences in the body; titles of 40 characters or fewer.
- No codes in titles, no "Oops", no exclamation marks, no blame ("You entered an invalid…" is not allowed).
- Every error has exactly one primary action. "Try another link" always resets to the input.
- Errors are kept in an in-memory ring buffer (the last 50) for "Copy details". Nothing is ever sent automatically.

---

## 9. Loading catalog

### 9.1 Launch

| Step | Target |
|---|---|
| Cold start (icon) → first frame | ≤ 1.2 s on a mid-range Android; ≤ 600 ms on iPhone 12-class hardware |
| JS start → splash hidden | ≤ 400 ms (fonts are embedded; only settings hydration is awaited) |
| Share launch → skeleton visible | The same frame the splash hides |
| Skeleton → post ready (good network) | p50 ≤ 900 ms |

No spinners at launch, ever. The native splash is the only launch visual (§13.5).

### 9.2 Resolving (skeleton within 100 ms; in practice the same frame)

| Elapsed | Status line (footnote, `text.secondary`) | Extra |
|---|---|---|
| 0–1.5 s | "Finding the post…" | Skeleton + scanline |
| 1.5–4 s | "Getting media details…" | |
| 4–7 s | "Still working on it…" | |
| 7–20 s | "X is slow right now. Hang tight." | **Cancel** appears; announced once to screen readers |
| 20 s | → the `network` card | (12 s request + 1 s + 8 s silent retry) |

Line changes crossfade (140 ms). The skeleton's media block uses the best guess for the shape (16:9, or 1:1 for `/photo/` links) and springs to the real aspect when the post arrives.

### 9.3 Images in the card

- Avatar: `expo-image`, `cachePolicy="memory-disk"`, `transition={150}`, `priority="high"`.
- Poster: `placeholder={{ uri: smallPoster }}`, `placeholderContentFit` = `contentFit`, `transition={{ duration: 200, effect: 'cross-dissolve' }}`, `priority="high"`, `recyclingKey={mediaKey}`.
- As soon as the post resolves, `Image.prefetch([avatar, ...posters])` runs in parallel with rendering.
- Grid tiles use `priority="normal"`. When saved, the poster is written to the app's own directory, so the Library works offline.

### 9.4 Progress formats

| Quantity | Rule | Examples |
|---|---|---|
| Bytes | Base 1000. < 1 MB → whole KB; < 100 MB → 1 decimal; < 1 GB → whole MB; ≥ 1 GB → 2 decimals | "840 KB" · "12.4 MB" · "312 MB" · "1.21 GB" |
| Pair | Both numbers in the total's unit | "12.4 of 31.0 MB" · "0.31 of 1.21 GB" |
| Speed | Exponential moving average (α 0.3, sampled every 500 ms). "—" during the first second. | "2.1 MB/s" · "840 KB/s" |
| Time left | Remaining bytes ÷ EMA speed. Updates only when it changes by ≥ 1 s or ≥ 10%. | "Calculating…" · "Almost done" (< 2 s) · "9 s left" · "1 min 20 s left" · "About 14 min left" (≥ 10 min) |
| Percent | Floor; capped at 99% until the last byte arrives | "Downloading 40%" |
| Full line | Size · speed · time | "12.4 of 31.0 MB · 2.1 MB/s · 9 s left" |
| Several items | Item counter first | "Item 2 of 3 · 41.2 of 58.0 MB · 3.4 MB/s · 5 s left"; label "Downloading 2 of 3 · 61%" |
| Unknown total (`totalBytes === -1`) | Indeterminate liquid: a segment 30% wide sweeps like the scanline (1400 ms) | Label "Downloading…" · meta "12.4 MB downloaded · 2.1 MB/s" |
| Stalled / offline | Keeps the bytes | "12.4 of 31.0 MB · Waiting for X…" · "12.4 of 31.0 MB · Waiting for connection…" |
| Screen reader | Spoken form | "40 percent. 12.4 of 31 megabytes. 9 seconds left." |

### 9.5 Saving

"Saving to Photos…" usually takes 100–600 ms. Over 3 s: "Still saving…". Over 15 s: `save_failed`. Several items: "Saving 2 of 3 to Photos…". Photos off: "Saving to Library…".

### 9.6 Background and relaunch

- iOS: download tasks use `sessionType: 'background'` (the default in SDK 58 expo-file-system), so transfers continue while the app is suspended. If iOS terminates the app, the JS task is gone. On the next launch the job shows in Library as "Download interrupted · Resume", which restarts it.
- Android: downloads continue while the process is alive. No foreground service or notification in v1. If the process is killed, the same "interrupted" recovery applies.
- Coming back with a finished job: Save shows the done state with a **short Snap** (check + tray, no rings or sparks). The Success haptic fires only if the app is in the foreground when the save completes.

### 9.7 Cancellation

- Resolve: an AbortController cancels the request; immediate reverse morph (Back keeps the link in the input).
- Download: `task.pauseAsync()` keeps the resume data; toast "Download canceled" + Undo (6 s). Undo → `resumeAsync()`. When the toast expires → `task.cancel()` and the partial file is deleted.
- Several items: items already finished are kept, and the toast says so: "Canceled. 1 item was already saved."
- Saving cannot be canceled (it is short and atomic), so the cancel button hides.

### 9.8 Other loading

- Library: local data, no spinner. Thumbnails come from local files (`transition={120}`).
- Settings → Storage: computed when the screen gains focus, cached for 60 s; "Calculating…" skeleton until then.
- Player: poster until the first frame.

---

## 10. Copy deck

All strings live in `src/strings/en.ts` (one module, as PRODUCT.md requires). `{braces}` are placeholders. Pluralize with `Intl.PluralRules`.

### 10.1 Voice and tone

- Plain, short, warm, confident. Second person, active voice, sentence case. Uppercase appears only in `micro` badges and eyebrows, and it comes from the style, not the string.
- Words: **post** (never "tweet"), **X** (never "Twitter"), **save** for the user's action, **download** only for the transfer itself.
- Digits for numbers, thousands separators ("1,024"), units "KB / MB / GB", "s", "min". No exclamation marks. No emoji in UI copy.
- Never suggest signing in, logging in, accounts, following or cookies. The only allowed mentions are the privacy negations ("No sign-in", "never asks for an account").

### 10.2 Save screen

| Key | String |
|---|---|
| `save.wordmark` | X Video |
| `save.hero.title` | Save any⏎X video. |
| `save.hero.subtitle` | Paste a post link, or share one from the X app. |
| `save.input.placeholder` | Paste an X link |
| `save.input.paste` | Paste |
| `save.hint.valid` | Looks like an X post |
| `save.hint.invalid` | That doesn't look like a link. Paste a link to an X post. |
| `save.hint.otherSite` | That's a {Site} link. X Video works with X posts only. |
| `save.hint.notX` | Only X links are supported. |
| `save.hint.profile` | That's an X profile, not a post. Open a post and copy its link. |
| `save.hint.space` | That's an X Space. Only posts with video, GIFs or photos can be saved. |
| `save.hint.list` | That's an X list, not a post. |
| `save.hint.community` | That's an X community, not a post. |
| `save.hint.search` | That's an X search, not a post. |
| `save.hint.home` | That's the X home page, not a post. |
| `save.hint.broadcast` | That's a live broadcast. Only posts can be saved. |
| `save.clip.ios` | Copied a link? Tap Paste to check it. |
| `save.clip.android.eyebrow` | Copied from X |
| `save.clip.android.action` | Save it |
| `save.howto.title` | How it works |
| `save.howto.share.title` · `.body` | Share from X · Tap Share on any post, then X Video. |
| `save.howto.paste.title` · `.body` | Paste a link · Copy a post link, then tap Paste. |
| `save.privacy` | No sign-in. No tracking. Your saves stay on this phone. |
| `save.recents.title` · `.all` | Recently saved · See all |
| `save.status.finding` | Finding the post… |
| `save.status.details` | Getting media details… |
| `save.status.working` | Still working on it… |
| `save.status.slow` | X is slow right now. Hang tight. |
| `save.cancel` | Cancel |
| `save.eyebrow.shared` | Shared from X |
| `save.inProgress` | {n} save in progress · {pct}% (plural: {n} saves in progress) |

Known site names for `{Site}`: YouTube, Instagram, TikTok, Facebook, Reddit, Threads, Bluesky, Twitch, Vimeo, Snapchat, LinkedIn, Pinterest. Anything else uses `save.hint.notX`.

### 10.3 Post card

| Key | String |
|---|---|
| `post.showMore` · `post.showLess` | Show more · Show less |
| `post.quoted` | From @{handle}'s quoted post |
| `post.savedBefore` · `post.openInLibrary` | Saved before · {date} · Open in Library |
| `post.sensitive.title` · `.body` · `.show` | Sensitive content · X marked this post as possibly sensitive. · Show |
| `post.badge.video` · `.gif` · `.photo` | Video · {m:ss} · GIF · Photo |
| `post.selection` | {n} of {total} selected |
| `post.selection.fromLink` | {n} of {total} selected · from your link |
| `post.selectAll` · `post.deselectAll` | Select all · Deselect all |
| `post.quality` | Quality |
| `post.quality.value` | {label} · ~{size} |
| `post.quality.all` | Best for all · ~{size} (or: Data saver for all · ~{size}) |
| `post.quality.ask` | Choose when saving |
| `post.quality.gif` | GIF · loops · {size} |
| `post.quality.photo` | Original · {w} × {h} |
| `post.date` | now · {m}m · {h}h · {MMM d} · {MMM d, yyyy} |
| `quality.title` · `quality.subtitle` | Quality · Applies to this post. |
| `quality.tag.best` · `quality.tag.saver` | Best · Data saver |
| `quality.row.sub` | {w} × {h} · ~{size} |
| `quality.footer` | Change the default in Settings → Default quality. |
| `quality.cta` | Save {label} video · {size} |

### 10.4 Primary button labels

| Situation | Label |
|---|---|
| One video · GIF · photo | **Save video** · {size} · **Save GIF** · {size} · **Save photo** · {size} |
| Several of one type | **Save {n} videos** · {size} (GIFs, photos likewise) |
| Several, mixed | **Save {n} items** · {size} |
| Nothing selected | Select something to save |
| Quality "Ask every time" | Choose quality |
| Saved before | **Save again** · {size} |
| Starting / downloading | Starting… → Downloading {pct}% → Downloading {i} of {n} · {pct}% |
| Unknown total | Downloading… |
| Stalled / offline | Waiting for X… / Waiting for connection… |
| Auto-save | Saving automatically… |
| Saving | Saving to Photos… · Saving to Library… · Saving {i} of {n} to Photos… · Still saving… |
| Download / save error | Resume · Try again |
| Done tray | Play · Share · Save another |

The size part is left out when it is unknown.

### 10.5 Success, toasts and progress

| Key | String |
|---|---|
| `done.photos` · `done.library` | Saved to Photos · Saved to Library |
| `done.many` | Saved {n} items to Photos |
| `done.partial` · `.body` · `.retry` | Saved {n} of {total} · {k} item didn't download. · Retry {k} item (plurals) |
| `done.libraryLink` | Library |
| `meta.full` | {received} of {total} · {speed} · {eta} |
| `meta.many` | Item {i} of {n} · {received} of {total} · {speed} · {eta} |
| `meta.unknownTotal` | {received} downloaded · {speed} |
| `meta.eta` | Calculating… · Almost done · {s} s left · {m} min {s} s left · About {m} min left |
| `meta.paused` | {received} of {total} · Paused |
| `meta.autoBest` | Best quality · change in Settings |
| `toast.canceled` · `.canceledPartial` | Download canceled · Canceled. {n} item was already saved. |
| `toast.undo` | Undo |
| `toast.linkCopied` · `toast.detailsCopied` · `toast.versionCopied` | Link copied · Details copied · Version copied |
| `toast.deleted` | Deleted “{title}” |
| `toast.filesCleared` · `toast.historyCleared` | Library files cleared · History cleared |
| `toast.savedAgain` | Saved to Photos again |
| `toast.shareUnavailable` | Sharing isn't available on this device. |

### 10.6 Library

| Key | String |
|---|---|
| `library.title` · `library.search` | Library · Search saved posts |
| `library.filter.*` | All · Videos · GIFs · Photos |
| `library.savingNow` | Saving now |
| `library.section.*` | Today · Yesterday · This week · This month · Earlier |
| `library.item.fallback.*` | Video from @{handle} · GIF from @{handle} · Photo from @{handle} · {n} photos from @{handle} · {n} items from @{handle} |
| `library.item.meta` | @{handle} · {date} · {size} |
| `library.item.removed` | File removed · Tap to download again |
| `library.empty.title` · `.body` | Nothing saved yet · Videos you save show up here, ready to watch offline and share. |
| `library.empty.share` | Share from X · In X, tap Share, then X Video. |
| `library.empty.paste` | Paste a link · Copy a post link, then tap Paste. |
| `library.empty.cta` | Paste a link |
| `library.empty.iosTip` | Can't see X Video? Scroll the app row, tap More, and turn it on. |
| `library.search.empty` · `.hint` | No matches for “{query}” · Try a name, @handle or words from the post. |
| `library.filter.empty.*` | No videos yet · No GIFs yet · No photos yet |
| `library.offline.redownload` | Connect to the internet to download again. |
| `library.view.grid` · `.list` | Show as grid · Show as list |
| `item.actions.*` | Play · Share · Save to Photos again · Open post in X · Copy post link · Delete from Library · Download again |
| `library.card.downloading` | Downloading {i} of {n} (single: Downloading) |
| `library.card.waiting` · `.saving` · `.failed` · `.resume` | Waiting for connection… · Saving to Photos… · Download interrupted · Resume |

### 10.7 Settings

| Key | String |
|---|---|
| Sections | Saving · Convenience · Appearance · Storage · About |
| `settings.quality` | Default quality → Best · Data saver · Ask every time |
| `settings.quality.best` | Highest quality available. Bigger files. |
| `settings.quality.saver` | Smallest file that still looks good. Great on mobile data. |
| `settings.quality.ask` | Choose before each save. |
| `settings.photos` · sub | Save to Photos · Also adds each save to your photo library. |
| `settings.keep` · sub | Keep a copy in Library · Watch and share saves here, even offline. |
| `settings.auto` · sub | Save automatically when shared · Skip the Save button when you share from X. |
| `settings.guard` | Keep at least one: Photos or Library. |
| `settings.clipboard` · sub (iOS) | Clipboard suggestions · Offers to check X links you copy. Your clipboard is only read when you tap Paste. |
| `settings.clipboard` · sub (Android) | Clipboard suggestions · Checks your clipboard for X links when you open the app. Android shows a notice when this happens. |
| `settings.haptics` | Haptics |
| `settings.appearance.*` | System · Light · Dark |
| `settings.storage.used` | {size} used by X Video |
| `settings.storage.legend` | Videos {size} · GIFs & photos {size} |
| `settings.storage.calculating` · `.empty` | Calculating… · Nothing stored yet |
| `settings.clearFiles` · sub | Clear library files · Keeps your history. You can download anything again. |
| `settings.clearHistory` · sub | Clear history · Removes every item and its file. |
| `alert.clearFiles.title` · `.message` | Clear library files? · This removes {size} of saved files from X Video. Your history stays, so you can download anything again. Photos aren't affected. |
| `alert.clearFiles.confirm` | Clear files |
| `alert.clearHistory.title` · `.message` | Clear history? · This removes every item from your Library, including saved files. Photos aren't affected. |
| `alert.clearHistory.confirm` · `alert.cancel` | Clear history · Cancel |
| About rows | Privacy promise · What's new · How X Video works · Check for updates · Source code on GitHub · Open-source licenses · Version |
| `settings.footer` | Made without trackers. No sign-in, ever. |
| `privacy.title` | Privacy |
| `privacy.1` | No sign-in, ever. · X Video never asks for an account, a password or cookies. |
| `privacy.2` | Nothing tracked. · No analytics, no ads, no tracking code. |
| `privacy.3` | Only X sees the request. · To fetch a post, X Video asks X's public servers for it, like a browser would. Nothing else leaves your phone. |
| `privacy.4` | Your saves stay here. · Files live on this phone. Delete them anytime. |
| `privacy.5` | Open source. · Read every line on GitHub. |

### 10.8 Onboarding, crash, system strings

| Key | String |
|---|---|
| `onboarding.title` · `.body` | Keep the good stuff. · Save videos, GIFs and photos from X posts, straight to your phone. |
| `onboarding.share.title` · `.body` | Share from X · In any post, tap Share, then X Video. |
| `onboarding.share.tip` (iOS) | Can't see X Video? Tap More and turn it on. |
| `onboarding.paste.title` · `.body` | Or paste a link · Copy the post's link, open X Video, tap Paste. |
| `onboarding.privacy` · `.cta` | No sign-in. No tracking. Your saves stay on this phone. · Start saving |
| `crash.title` · `.body` | Something broke on our side · Your saved videos are safe. Restart the app to keep going. |
| `crash.restart` · `.copy` · `.report` · `.show` | Restart · Copy details · Report on GitHub · Show details |
| `notFound.title` · `.body` · `.cta` | This page doesn't exist · The link that opened X Video didn't match anything. · Go to Save |
| `player.error.title` · `.removed` · `.failed` | Can't play this file · It may have been removed. · Your phone couldn't open it. |
| `player.redownload` | Download again |
| `details.title` | Details |
| iOS `NSPhotoLibraryAddUsageDescription` | X Video adds the videos, GIFs and photos you save to your library. |
| iOS `NSPhotoLibraryUsageDescription` (only if a plugin demands it) | X Video only adds items you save. It never reads your library. |
| iOS share extension name | X Video |
| Android share target label | Save with X Video |

### 10.9 Accessibility labels

| Element | `accessibilityLabel` | Hint / value / role |
|---|---|---|
| Lockup | X Video | role `header` |
| SmartInput | X post link | "Paste or type a link to a post on X." |
| Custom Paste · Clear · Go | Paste link · Clear link · Find post | |
| Clipboard nudge close | Dismiss suggestion | |
| Android suggestion | Copied X link, {short link} | button "Save it" |
| LinkChip clear | Clear link | "Starts over with a new link." |
| Author row | {name}, {verified account / verified organization / verified government account}, @{handle}, posted {date} | |
| Media hero | Video, {1 minute 12 seconds} · GIF · Photo | "Double-tap to preview." |
| Preview play / mute | Play preview / Pause preview · Mute / Unmute | |
| Media tile | {Video / GIF / Photo} {i} of {n}, {duration} | role `checkbox`, checked; "Double-tap to include or exclude. Long-press to preview." |
| Select all | Select all items / Deselect all items | |
| Quality row | Quality, {label}, about {size} | "Double-tap to change." |
| Quality radio | {label}, {w} by {h}, about {size}, {best quality / data saver} | role `radio` |
| Save button | Save video, {24 megabytes} (mirrors the visible label) | role `button` |
| ChargeButton | Downloading | role `progressbar`; value text "{pct} percent. {received} of {total} megabytes. {eta}." |
| Cancel | Cancel download | |
| Tray | Play saved video · Share saved video · Save another post | |
| Success row | Saved to Photos | announced |
| Error buttons | Use the visible labels | |
| Details | Show technical details | |
| Offline pill | You're offline. Saves resume when you're back online. / Back online | role `alert` |
| Toast action | Undo | also an `accessibilityActions` entry |
| Library row | {title}, {type}, {duration}, by @{handle}, {date}, {size} | actions: Play (default), Share, Save to Photos again, Delete, More actions |
| Row "⋯" | More actions for {title} | |
| View toggle | Show as grid / Show as list | |
| Filter chip | {Videos} | role `tab`, selected |
| DownloadCard | Saving {title}, {pct} percent | "Double-tap to open Save." |
| Player close · play/pause | Close player · Play / Pause | |
| Scrubber | Playback position | role `adjustable`; value "{0:42} of {1:12}"; increment/decrement 10 s |
| Back / forward 10 s | Back 10 seconds / Forward 10 seconds | |
| Player share / save / more | Share · Save to Photos · More actions | |
| Page counter | Item {i} of {n} | |
| Switch rows | {row title} | role `switch`, on/off |
| Segmented control | Appearance | options System, Light, Dark (role `radio`) |
| Storage bar | Storage: {total} used. Videos {a}, GIFs and photos {b}. | |
| Sheet close | Close | |

---

## 11. Platform adaptations

| Area | iOS | Android |
|---|---|---|
| Tab bar | NativeTabs (UITabBar). Liquid Glass on iOS 26. SF Symbols, `tintColor` `DynamicColorIOS({ dark: '#D6FF3D', light: '#0D0D12' })` | Material 3 bottom navigation. Material Symbols. Volt indicator pill with an ink icon in both themes. Ripple. |
| Headers | Large titles in Bricolage 800 34. Search in the header (`hideWhenScrolling`). Blur on iOS ≤ 18, scroll-edge effect on 26. | Solid `bg.canvas` header, title in Bricolage 800 24. Search as an action that expands. |
| Sheets | Form sheet with grabber, detents and swipe to dismiss | Form sheet (bottom sheet), no native header: our title row with "✕". Max 3 detents. Back closes. |
| Back | Edge swipe in stacks; "✕" on the chip in Save | System back and gesture; `BackHandler` on Save (§2.7) |
| Paste | `ClipboardPasteButton` (UIPasteControl): no permission alert | Custom Paste button + `getStringAsync()` (no prompt) |
| Clipboard suggestion | `hasUrlAsync()` nudge; never reads content | Reads on window focus; shows only a detected X post link; the system shows a "pasted" notice on Android 12+ |
| Share entry | Share extension (activation rule: URLs and text) | `ACTION_SEND` `text/plain` intent filter, label "Save with X Video" |
| Save destination | Photos (lands in Recents). Add-only permission at the first save. No albums. | MediaStore: `Movies/X Video` and `Pictures/X Video`. No permission on Android 10+; storage permission on 7–9. |
| Long-press | Native context menus (`Link.Menu` + `Link.MenuAction` with SF Symbols `play.fill`, `square.and.arrow.up`, `arrow.down.to.line`, `arrow.up.right.square`, `link`, `trash` (destructive)) | Opens the item sheet; haptic `Long_Press` |
| Haptics | `impactAsync` / `notificationAsync` / `selectionAsync` | `performAndroidHapticsAsync` constants (§5) |
| Materials | GlassView (26+), BlurView (≤ 18) | Solid tonal surfaces + shadows (API 28+) |
| Fonts | Embedded, PostScript names, `dynamicTypeRamp` per role | XML font families + `fontWeight`; `maxFontSizeMultiplier` caps |
| Switch | UISwitch; on-track `accent.ink` | Material switch; custom track and thumb colors (§6.19) |
| Alerts | UIAlertController (`Alert.alert`) | Material dialog (`Alert.alert`) |
| Toasts | Our Toast component | Our Toast component. Never `ToastAndroid` (it can't match the style or carry Undo). |
| System bars | Status bar style follows the theme; hidden in the player when the chrome hides; `autoHideHomeIndicator` in the player | Edge-to-edge. Status bar via `expo-status-bar` (auto). Navigation bar buttons follow the theme (`NavigationBar.setStyle`). The player hides the system bars while the chrome is hidden (`NavigationBar.setVisibilityAsync('hidden')`). |
| Player extras | AirPlay button; PiP optional (P2) | PiP optional (P2); no AirPlay |
| Keyboard | URL keyboard; return key "go" | URL keyboard; IME action "go"; the keyboard covers the tab bar |
| Overscroll | Bounce; large title collapses | Stretch overscroll |
| Press feedback | Highlight overlay + scale | Ripple + scale |
| "Open in X" | `Linking.openURL(postUrl)` opens the X app if it is installed (universal link), otherwise Safari. No in-app browser, so no cookies are shared with the app. | Same via App Links: the X app, else the browser |
| App icon | Icon Composer `.icon` (default, dark and tinted appearances) + 1024 PNG fallback | Adaptive icon (foreground + background) + monochrome (themed icons, Android 13+) |
| Splash | Storyboard; fade-out on hide | SplashScreen API (Android 12+ shows the icon inside a circle mask) |

---

## 12. Accessibility spec

### 12.1 Screen readers (VoiceOver, TalkBack)

- **Labels and roles:** §10.9. Labels repeat the visible words (Voice Control users say "Tap Save video").
- **Grouping:** the author row is one element. The post card is a container (not focusable itself). Each tile is a checkbox. A Library row is one element with custom actions.
- **Focus order, Save ready:** lockup → link chip text → Clear link → author → post text → Show more → media (or tiles in reading order) → SelectionBar → quality → stats → Save button → tab bar.
- **Focus order, Save idle:** lockup → hero title → input → Paste → hint → suggestion → Recently saved (title, See all, tiles) → tab bar.
- **Focus management:** on ready, move focus to the author row. On done, to Play. On a resolve error, to the error title. On a reverse morph, to the input. Use `AccessibilityInfo.setAccessibilityFocus` after layout (one frame later).
- **Announcements:**

| Event | Message | Politeness |
|---|---|---|
| Link accepted | "Link accepted. Finding the post." | polite |
| Slow (7 s) | "X is slow right now." | polite |
| Ready | "Post by {name} is ready. {1 video, 1 minute 12 seconds}." | polite |
| Progress | "Downloading, {25 / 50 / 75} percent" | polite (queued on iOS with `announceForAccessibilityWithOptions(…, { queue: true })`) |
| Saving | "Saving to Photos" | polite |
| Done | "Saved to Photos." / "Saved 2 of 3." | assertive |
| Error | "{title}. {body}" | assertive |
| Offline / online | "You're offline." / "Back online." | assertive / polite |
| Toast | The toast text | polite |

- **Modals:** sheets, onboarding and the crash screen use `accessibilityViewIsModal`. iOS escape gesture (two-finger Z, `onAccessibilityEscape`): on Save in ready, error or done it resets to idle; in the player it closes.
- **Magic Tap** (iOS two-finger double-tap, `onMagicTap`): on Save it runs the current primary action (Paste in idle, Save in ready, Cancel while downloading). In the player it plays or pauses.
- **Language:** post text gets `accessibilityLanguage={post.lang}` (iOS) so VoiceOver reads it in the right voice.
- **Media:** images and video use `accessibilityIgnoresInvertColors` so Smart Invert never inverts photos.

### 12.2 Dynamic Type and font scale (tested to 200%+ and iOS AX5)

| Component | Behavior at large sizes |
|---|---|
| Hero | Capped at 1.5×; wraps to up to 4 lines; still readable at AX5 |
| SmartInput | Grows in height. The paste control switches to icon-only at ≥ 1.35. Placeholder truncates at the tail. |
| Hint, status, meta lines | Wrap; never truncate |
| How it works tiles | Stack vertically at ≥ 1.3 |
| Author row | The date moves under the handle at ≥ 1.5; the name wraps to 2 lines |
| Quality row | The label sits above the value at ≥ 1.5 |
| Media badges | Capped at 1.4×; never cover more than 40% of a tile |
| Dock / ChargeButton | Min height grows to fit the label (2 lines allowed). The liquid fills the whole pill height. |
| Done tray | Icon-only Play and Share at > 1.3; vertical stack in the card at ≥ 1.6 |
| Library row | Grows. Thumb stays 72. Title up to 4 lines. Meta wraps. `getItemLayout` is turned off at scale > 1.3 (rows are measured instead). |
| Settings rows | Subtitles wrap; switches stay vertically centered on the title's first line |
| Tab labels | System behavior (iOS large content viewer on long-press) |

Rule: nothing that you need to act on is ever clipped or truncated. Long text scrolls; it does not shrink.

### 12.3 Contrast

Every text token meets WCAG AA in both themes (§3.2 lists the ratios). Non-text UI that you need to see (input border, focus ring, radio buttons, progress fill against its track, toggles, verification badges) is ≥ 3:1. Status always pairs color with an icon and words. Increase Contrast / high text contrast switches to the high-contrast token set (§3.12).

### 12.4 Motion, transparency, weight

- Reduce Motion: §4.5. Haptics stay on.
- Reduce Transparency: every GlassView and BlurView becomes solid (§3.9).
- Bold Text: one weight step up (§3.5).
- Grayscale: Volt and Ink still separate by luminance (17:1), so every state stays readable.

### 12.5 Touch targets and gesture alternatives

| Gesture | Alternative |
|---|---|
| Swipe to delete or share (Library) | "⋯" button, item sheet, accessibility actions |
| Long-press tile to preview | Tap the media (hero) or use the player |
| Double-tap to seek | Visible ±10 s buttons when a screen reader is on |
| Swipe down to close the player | "✕" button, Back, escape gesture |
| Pinch to zoom photos | Double-tap to zoom |

All targets ≥ 44 × 44 pt (iOS) and 48 × 48 dp where space allows (Android).

### 12.6 Keyboard, Switch Control, Voice Control

The focus ring (2 pt, offset 2, `focus.ring`) appears on every focusable element under keyboard or switch navigation. ⌘V / Ctrl+V pastes into the input; Return = Go. Visible labels and accessibility labels match.

### 12.7 Timing

Toasts last at least 10 s with a screen reader on (Android: `getRecommendedTimeoutMillis`). Player chrome never auto-hides with a screen reader on. Automatic retries never remove options: "Retry now" and "Cancel" stay available during every countdown.

### 12.8 Accessibility QA checklist

- [ ] Full save flow with VoiceOver and with TalkBack, eyes closed: paste → ready → save → done → play.
- [ ] Every state in §7 at 200% font scale (Android) and AX5 (iOS): no clipped actions.
- [ ] Both themes with Increase Contrast, Reduce Motion, Reduce Transparency, Bold Text and Grayscale.
- [ ] Hardware keyboard on iPad and Android: focus order and focus rings.
- [ ] Voice Control: "Tap Paste", "Tap Save video", "Tap Cancel download".

---

## 13. App icon and splash

### 13.1 Concept: "The Drop"

A downward-pointing rounded triangle (an arrowhead, or "play" turned down, meaning *save*) filled with Volt liquid up to a gentle wave, above a rounded base bar (*to the device*). It is the app's Charge moment frozen into a mark: liquid filling as a save completes. It is abstract and has **no relation to X Corp's logo**: no "X" letterform, no bird, no black-and-white "𝕏" glyph.

### 13.2 Master geometry (1024 × 1024 canvas)

| Element | Geometry | Paint |
|---|---|---|
| Background | Full square | `#0A0A0D` + radial glow: center (512, 590), r 500. Stops: 0 `#D6FF3D` @ 0.20 · 0.55 `#2FEFE0` @ 0.06 · 1 `#2FEFE0` @ 0 |
| Drop (rounded triangle) | Vertices A (268, 264.5), B (756, 264.5), C (512, 716.5). Corner radii 56 (A, B), 66 (C). Visual tip at y 643.5; visual width x 305.9–718.1 | Path below |
| Drop underlay ("empty") | The full drop | `gradient.volt` at 26% opacity (light variant: 38%) |
| Liquid | Wave line at y 378.2, amplitude 18 (quadratic control ±18), wavelength 236, clipped to the drop | `gradient.volt` 100%: linear, user space (268, 264.5) → (756, 716.5), `#D6FF3D → #2FEFE0` |
| Glint | Line (360, 424.2) → (418, 520.2), stroke 16, round caps, clipped to the drop | `#FFFFFF` @ 0.55 |
| Base bar | x 344, y 687.5, w 336, h 72, rx 36 (gap of 44 under the tip) | `#F4F4F7` (light variant: `#0D0D12`) |

The mark is optically centered (264.5 → 759.5 vertically) and takes ≈ 48% of the icon's width, which reads well from 1024 down to 29 pt (renders were checked at 1024, 180, 60 and 29 px).

**SVG source (iOS 1024, dark):**

```svg
<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">
  <defs>
    <linearGradient id="volt" gradientUnits="userSpaceOnUse" x1="268" y1="264.5" x2="756" y2="716.5">
      <stop offset="0" stop-color="#D6FF3D"/><stop offset="1" stop-color="#2FEFE0"/>
    </linearGradient>
    <radialGradient id="glow" gradientUnits="userSpaceOnUse" cx="512" cy="590" r="500">
      <stop offset="0" stop-color="#D6FF3D" stop-opacity="0.20"/>
      <stop offset="0.55" stop-color="#2FEFE0" stop-opacity="0.06"/>
      <stop offset="1" stop-color="#2FEFE0" stop-opacity="0"/>
    </radialGradient>
    <clipPath id="drop">
      <path d="M 361.9 264.5 L 662.1 264.5 A 56 56 0 0 1 711.4 347.1 L 570.1 608.9 A 66 66 0 0 1 453.9 608.9 L 312.6 347.1 A 56 56 0 0 1 361.9 264.5 Z"/>
    </clipPath>
  </defs>
  <rect width="1024" height="1024" fill="#0A0A0D"/>
  <rect width="1024" height="1024" fill="url(#glow)"/>
  <path d="M 361.9 264.5 L 662.1 264.5 A 56 56 0 0 1 711.4 347.1 L 570.1 608.9 A 66 66 0 0 1 453.9 608.9 L 312.6 347.1 A 56 56 0 0 1 361.9 264.5 Z" fill="url(#volt)" fill-opacity="0.26"/>
  <g clip-path="url(#drop)">
    <path d="M 128 378.2 Q 187 360.2 246 378.2 T 364 378.2 T 482 378.2 T 600 378.2 T 718 378.2 T 836 378.2 T 954 378.2 L 954 683.5 L 128 683.5 Z" fill="url(#volt)"/>
    <path d="M 360 424.2 L 418 520.2" stroke="#FFFFFF" stroke-opacity="0.55" stroke-width="16" stroke-linecap="round"/>
  </g>
  <rect x="344" y="687.5" width="336" height="72" rx="36" fill="#F4F4F7"/>
</svg>
```

### 13.3 iOS

- `assets/icon/ios.icon` (Icon Composer), replacing the template's `assets/expo.icon` in `ios.icon`. Layers: **Back** (ink fill + glow), **Drop** (underlay + liquid + glint; Liquid Glass specular on, translucency off), **Base** (bar). The system derives the dark, clear and tinted appearances; for **tinted**, the drop's underlay drops to 15% and the liquid takes the tint.
- Also export `assets/icon/icon-1024.png` (opaque, square, no rounded corners) from the SVG above as the legacy fallback.

### 13.4 Android

- **Adaptive foreground** `assets/icon/android-foreground.png` (1024², transparent): the mark (drop + liquid + glint + bar) scaled **0.68** around the center: `transform="translate(163.84 163.84) scale(0.68)"`. Its farthest point is 204 units from the center, well inside the 313-unit safe circle (66 of 108 dp).
- **Adaptive background** `assets/icon/android-background.png` (1024²): ink `#0A0A0D` + the same radial glow. Set `backgroundColor: "#0A0A0D"` too.
- **Monochrome** `assets/icon/android-monochrome.png` (1024², transparent, scaled 0.68): drop underlay `#FFFFFF` @ 0.45, liquid `#FFFFFF` @ 1, bar `#FFFFFF` @ 1. Themed icons tint it by alpha.

```json
"android": {
  "adaptiveIcon": {
    "foregroundImage": "./assets/icon/android-foreground.png",
    "backgroundImage": "./assets/icon/android-background.png",
    "monochromeImage": "./assets/icon/android-monochrome.png",
    "backgroundColor": "#0A0A0D"
  }
}
```

### 13.5 Splash (expo-splash-screen config plugin)

- Image: 1024² transparent, the mark scaled **0.9** around the center (`translate(51.2 51.2) scale(0.9)`). Its farthest point is 269 units from the center, inside the circle Android 12+ uses to mask the splash icon (radius ≈ 341). Two versions: dark (bar `#F4F4F7`, underlay 26%) and light (bar `#0D0D12`, underlay 38%).
- Rendered size: `imageWidth: 200`, so the mark itself is ≈ 86 pt wide.

```json
["expo-splash-screen", {
  "image": "./assets/splash/splash-light.png",
  "backgroundColor": "#F3F3F6",
  "dark": { "image": "./assets/splash/splash-dark.png", "backgroundColor": "#0A0A0D" },
  "imageWidth": 200,
  "resizeMode": "contain"
}]
```

Also set the root `backgroundColor` / `SystemUI.setBackgroundColorAsync` to the canvas color so there is no flash between the splash and the first frame.

### 13.6 In-app mark, wordmark and rules

- **In-app mark:** the same SVG without the background, `viewBox="296 256 432 512"` (the mark plus 10 units of padding). Default render 24 × 28 pt in the top bar; 40 tall in onboarding; 96 wide in the Lift-off overlay.
- **Wordmark:** "X Video" in Bricolage Grotesque 800, tracking −2%, plain text, set in the theme's `text.primary`. It is never drawn as a custom "X" glyph.
- **Clear space:** at least the base bar's height (72 units at 1024 scale) on every side.
- **Never:** recolor outside the tokens, add outlines or drop shadows, rotate, put the mark on Volt, or pair it with X's logo.

### 13.7 Export list

| File | Size | Notes |
|---|---|---|
| `assets/icon/ios.icon` | Icon Composer | Default, dark, tinted |
| `assets/icon/icon-1024.png` | 1024² | Opaque fallback |
| `assets/icon/android-foreground.png` | 1024² | Transparent, mark at 0.68 |
| `assets/icon/android-background.png` | 1024² | Ink + glow |
| `assets/icon/android-monochrome.png` | 1024² | White with alpha |
| `assets/splash/splash-dark.png` / `splash-light.png` | 1024² | Transparent, mark at 0.9 |
| `src/components/brand/DropMark.tsx` | SVG component | `react-native-svg`, props `size`, `variant: 'dark' \| 'light' \| 'mono'` |

---

## 14. Implementation notes

### 14.1 Dependencies

Only the fonts are new: `npx expo install @expo-google-fonts/bricolage-grotesque @expo-google-fonts/inter`. Everything else in this spec uses modules the tech brief lists as available (expo-glass-effect, expo-blur, expo-linear-gradient, expo-image, expo-video, expo-haptics, expo-clipboard, expo-symbols, lucide-react-native, react-native-svg, expo-sharing, expo-media-library, expo-network, expo-file-system, Reanimated 4, Gesture Handler 3). Check with `npx expo install --check`. **Not used:** Skia, Lottie, Rive, FlashList, MaskedView, keyboard-controller. Native modules need a development build, not Expo Go.

### 14.2 Effect → API map

| Effect | API |
|---|---|
| The Morph (container growth) | One `Animated.View` container that renders the input or the card, with `layout={layoutSmooth}`. Children use `entering` / `exiting` (FadeIn/FadeOut + custom translate). Radius, color and border are shared values (`withTiming`, `interpolateColor`). Wrap first render in `LayoutAnimationConfig skipEntering` so nothing animates on mount. |
| Scanline, shimmer, meniscus loops | `withRepeat(withTiming(…, { easing: Easing.linear }), -1)`, cancelled on blur / background |
| The Charge | §14.3 |
| The Snap | One shared value `snap` 0→1 over 900 ms (`withTiming`, linear). Every element derives its own curve with `interpolate` and `Extrapolation.CLAMP` (one timeline, cheap to cancel or skip to the end). The check is `Animated.createAnimatedComponent(Path)` + `useAnimatedProps` for `strokeDashoffset`. Rings and sparks are absolutely positioned Animated.Views. The pill → disc width uses a layout transition with the `snap` spring. |
| Focus ring | A LinearGradient behind the input (inset −2), opacity animated; `outline*` style props for keyboard focus |
| Glow | `boxShadow` on a separate layer, with only its opacity animated |
| Glass / blur | `GlassView` / `GlassContainer` (`expo-glass-effect`) gated by `isGlassEffectAPIAvailable()` and Reduce Transparency; `BlurView` (`expo-blur`) on iOS ≤ 18 |
| Gradients | `expo-linear-gradient`; radial glow via `experimental_backgroundImage` |
| Sheets | expo-router `presentation: 'formSheet'` + detents |
| Context menus (iOS) | `Link.Menu` / `Link.MenuAction` |
| Swipe rows | `react-native-gesture-handler/ReanimatedSwipeable` |
| Player gestures | RNGH 3 hooks: `usePanGesture` (dismiss, scrub), `useTapGesture` (numberOfTaps 2 for seek, 1 for chrome) via `useExclusiveGestures`, `usePinchGesture` (photos) |
| Keyboard-aware dock | `useAnimatedKeyboard()` → `translateY` |
| Haptics | `expo-haptics` through `haptic(event)` (§5) |
| Paste | `ClipboardPasteButton`, `getStringAsync`, `hasUrlAsync`, `addClipboardListener` |
| Network state | `useNetworkState()` (`expo-network`) |
| Video | `useVideoPlayer` + `VideoView`; `generateThumbnailsAsync` is not needed (the poster comes from X) |
| Save to Photos | SDK 58 `expo-media-library`: `requestPermissionsAsync(true)` (write-only) at the first save, then `Asset.create(fileUri)`. Android: put it in the "X Video" album (`Album.get` / `Album.create('X Video', [asset])`) so it lands in `Movies/X Video` or `Pictures/X Video`; verify the folder on device. The old `saveToLibraryAsync` / `createAssetAsync` throw unless imported from `expo-media-library/legacy`; don't use them. |
| Share a file | `Sharing.shareAsync(fileUri, { mimeType: 'video/mp4', UTI: 'public.mpeg-4' })` (images: `image/jpeg`, `public.jpeg`) |
| Open in X | `Linking.openURL(canonicalPostUrl)` |
| Settings deep link | `Linking.openSettings()` |
| Theme override | `Appearance.setColorScheme('light' \| 'dark' \| 'auto')` + `SystemUI.setBackgroundColorAsync` |

### 14.3 The Charge, step by step

```tsx
// W = pill width (onLayout). p = shared value 0..1 (progress, already eased with ease.progress).
const clipStyle = useAnimatedStyle(() => ({ transform: [{ translateX: -(1 - p.value) * W }] }));
const innerStyle = useAnimatedStyle(() => ({ transform: [{ translateX: (1 - p.value) * W }] }));
// <View style={{ overflow: 'hidden', borderRadius: 28 }}>                    ← pill
//   <Track />  <LabelLight />                                               ← light label on the track
//   <Animated.View style={[StyleSheet.absoluteFill, { overflow: 'hidden' }, clipStyle]}>   ← liquid window
//     <Animated.View style={[StyleSheet.absoluteFill, innerStyle]}>                        ← counter-translated
//       <LinearGradient {...voltStops} style={StyleSheet.absoluteFill} />
//       <Shimmer />  <LabelInk />                                           ← ink label, same position as the light one
//     </Animated.View>
//   </Animated.View>
//   <Meniscus style={{ left: p * W - 5 }} />                                ← SVG wave, animated `d` via useAnimatedProps
// </View>
```

- Both labels render the same text at the same coordinates. The liquid window reveals the ink copy only where the liquid is, so the label "inverts" exactly under the wave front.
- Only transforms change per frame; no layout. The meniscus path (10 × 56, 9 points) is rebuilt on the UI thread from `phase`, `A` and `p`.
- `p` updates from the download callback at most 10 times per second. Each update uses `withTiming(target, { duration: 250, easing: Easing.out(Easing.quad) })` and is clamped to stay monotonic.

### 14.4 Download, pause and resume

```ts
const task = File.createDownloadTask(variantUrl, new File(Paths.document, `media/${id}.mp4`), {
  onProgress: ({ bytesWritten, totalBytes }) => progress.report(bytesWritten, totalBytes), // totalBytes -1 = unknown
  sessionType: 'background',   // iOS: keeps going while suspended
});
await task.downloadAsync();     // resolves to the File, or null if paused
// Cancel with Undo: await task.pauseAsync(); …Undo → await task.resumeAsync(); …expired → task.cancel()
```

Store files in the app's document directory (`media/`, plus `posters/` for local posters), never in the cache (the OS may purge the cache). The Library index is a small JSON file in the document directory (or AsyncStorage for fewer than 1,000 items). It records the post ID, URL, author, text, media items, file paths, sizes, dates and saved-to-Photos state.

### 14.5 State

- `zustand` stores: `useSaveSession` (§2.8 model), `useQueue` (background jobs), `useLibrary` (index + derived sections), `useSettings` (persisted).
- Components subscribe with selectors, so a progress tick re-renders only the label (10 Hz) and never the card.
- Shared values for animation live in the components and are fed from store subscriptions (`useEffect` → `progress.value = …`).

### 14.6 Lists and images

- Library: `Animated.FlatList` with `keyExtractor` = item ID, `getItemLayout` at default text size (88 / tile size), `windowSize={7}`, `maxToRenderPerBatch={8}`, `removeClippedSubviews` on Android, memoized rows (`React.memo` + stable callbacks; the React Compiler is on).
- Thumbnails: `expo-image` with local file URIs, `recyclingKey={item.id}`, `cachePolicy="memory-disk"`, `contentFit="cover"`. Remote avatars and posters: `cachePolicy="memory-disk"`, prefetched on resolve.
- No shadows on list rows; hairlines only.
- Clearing caches: "Clear library files" deletes `media/` but keeps `posters/` and the index, so history rows still show thumbnails ("File removed").

### 14.7 Share intent wiring (library-agnostic)

`+native-intent.tsx` normalizes every incoming URL to `/?source=share` (§2.6). The root layout reads the payload from whichever library is configured (expo-share-intent's `useShareIntentContext()` → `{ hasShareIntent, shareIntent: { text, webUrl } }` then `resetShareIntent()`; or expo-sharing's `useIncomingShare()` → `resolvedSharedPayloads`, then `clearSharedPayloads()`). It hands `text + webUrl` to the save store's `acceptShared(payload)`. The Save screen reacts to the store, not to the library. Only one library should own the iOS share extension; the project currently has plugins for both, so pick one before building.

### 14.8 Test IDs (for E2E and screenshots)

`save.input`, `save.paste`, `save.go`, `save.clear`, `save.card`, `save.author`, `save.media.{i}`, `save.quality`, `save.primary`, `save.cancel`, `save.tray.play`, `save.tray.share`, `save.tray.another`, `error.card`, `error.primary`, `error.secondary`, `toast`, `toast.action`, `offline.pill`, `library.list`, `library.item.{id}`, `library.search`, `library.filter.{kind}`, `player.close`, `player.play`, `player.scrubber`, `settings.{key}`.

### 14.9 Acceptance criteria for the signature moments

| Moment | Must hold |
|---|---|
| The Morph | Starts ≤ 16 ms after a paste. Skeleton visible in the same frame. Settled ≤ 420 ms. 60 fps on the low-end Android reference. Reverse morph restores the idle layout pixel-for-pixel. Reduce Motion variant is a crossfade. |
| The Charge | The fill never moves backwards. The percentage never shows 100% before the last byte. Stalls show within 2 s. The label inversion stays exact at every progress value. No JS-thread work per frame. Accessibility value updates at least every 10%. |
| The Snap | Haptic at t = 0. Tray tappable by 560 ms, settled by 900 ms. A tap during the animation skips to the end. Reduce Motion version ≤ 500 ms. Light theme: rings and sparks in ink and green, never Volt on paper. |
| Global | No flash of white between splash, screens and modals in dark mode. No layout jump when hints appear (reserved line). Every string comes from `src/strings/en.ts`. No copy anywhere suggests signing in. |
