# X Downloader — Design Specification (final)

Section numbers are permanent, because code comments point to them. The numbers of removed sections are not reused, so a gap in the numbering is on purpose.

| | |
|---|---|
| Status | **Final, v1.0.** This document describes the app as it is built: how it looks, moves, reads and behaves. Nothing else is needed to build the UI. |
| Date | 2026-12-23 |
| Product | X Downloader. Saves videos, GIFs and photos from X posts. Android 7+ and iOS 16.4+, phones and tablets. English only in v1. |
| Stack | Expo SDK 58, React Native 0.88 (New Architecture, Hermes), React 19.3, TypeScript, expo-router 58, Reanimated 4.7.1, react-native-gesture-handler 3.3 |
| Sources of truth | `docs/PRODUCT.md` (what), `docs/ARCHITECTURE.md` (layers), this file (how it looks, moves, reads and behaves) |

**Conventions**

- Sizes are in points. 1 pt on iOS equals 1 dp on Android.
- The reference phones are 393 × 852 pt (iPhone 15/16) and 412 × 915 dp (Pixel 8). The layout numbers below are worked out for these two sizes.
- Token names are written in code style (`bg.canvas`, `motion.spring.snappy`). Section 3 defines every token. Section 15.2 gives their TypeScript shape.
- Strings are written as they appear in the UI. Section 10 lists every key in `src/copy/strings.ts`.
- "Photos" in copy means the iOS Photos app. On Android every such string uses "Gallery" (section 10.3).
- Mock scenario IDs (1001, 4290, …) refer to `src/engine/mock.ts`. Section 16 maps each screenshot state to a scenario.

---

## 0. Decision record

### 0.1 Chosen direction

One Save screen, whose one primary action never leaves the thumb zone (the SaveDock), is the product's core promise: share from X in one tap, paste in two. It is also the hardest thing to retrofit later. Around it the app stays native and buildable: system sheets and menus, gated Liquid Glass with real fallbacks, an Increase Contrast token set, recovery-first errors, downloads that pause offline and go on by themselves, and a tombstone cleaner that keeps sign-in language off the screen. Two ideas give it its character. The first is the honest, transform-only progress fill with a visible stall state. The second is the liquid fill inside the app mark. A louder visual language is left out: restraint and feasibility come first. No alternatives remain open.

### 0.2 Hard rules (tested in CI where possible)

1. **No sign-in, ever.** No screen, string, error, hint or accessibility label mentions signing in, logging in, signing up, accounts, following, requesting access or verifying age, even for protected or age-restricted posts. There are no exceptions (section 8.3).
2. **X links only.** Other sites get a calm inline hint. Nothing else is resolved.
3. **Private by design.** No analytics, no accounts, no cloud. The clipboard is read only as sections 6.3 and 11.4 describe. The app talks only to the hosts it needs to find a post and download it: FxTwitter's and VxTwitter's public APIs, X's own page for embedded posts (in a hidden web view, 2.2), X's short-link hosts, and X's media servers. FxTwitter and VxTwitter are independent services run by other people: like any website, they see the post's number and the phone's IP address.
4. **No X brand imitation.** No X logo, no X-like glyph, no `#1D9BF0`, no scalloped verification rosette. A post link is shown as plain text, with no logo beside it.
5. **No Skia, Lottie or Rive.** All motion uses Reanimated, `react-native-svg`, views, `expo-linear-gradient`, `expo-blur` and `expo-glass-effect`.
6. **System fonts only.** SF Pro on iOS and Roboto on Android. No font files are bundled.
7. **No confirmation dialogs.** Destructive actions run immediately and offer Undo (section 6.21).

---

## 1. Concept

### 1.1 Name

**Express**, in **Ink & Volt.** Ink is a near-black (`#0B0C0F`) used for type and for the light theme's primary action. Volt is an electric yellow-green (`#C8F031`) used as a signal: progress, success, focus, and the dark theme's primary action. On light surfaces Volt never appears as a large fill. There it shows up in small marks on dark ink (the progress sheen, the Undo action, the app icon) and as light (the glow behind the brand mark, the Dock's moving border).

### 1.2 Principles

1. **One spot, every state.** The next action always lives in the SaveDock, in the thumb zone. It keeps its place between states; only what it says and does changes.
2. **Honest motion.** Progress shows real bytes. It never moves backward, and it never animates faster than the data. A stall looks like a stall.
3. **Calm by default.** Facts about a post (deleted, protected, no video) are neutral, not errors. Warning color is for conditions the user can fix. Red is only for destroying things. Nothing shakes.
4. **Native first.** System sheets, menus, segmented control, paste control, fonts and haptics. Custom UI only where it earns its place: the Dock, the Charge, the Undo bar.
5. **Private by design.** The app has no accounts and no tracking, and the list of what was saved stays on the device.

### 1.3 Mood

A precise instrument. Paper-gray canvas, white cards and ink type in light mode. Graphite surfaces with Volt signals in dark mode. Numbers are tabular and never jitter. Motion is quick and springy but well damped (damping ratio 0.68 or higher), so it settles without wobble. Every number on screen is something the user can trust: sizes, speed, time left.

### 1.4 Signature moments

1. **Two taps, one spot.**
   - The thumb never travels. On iOS, the system Paste control *is* the Dock's primary button, so pasting raises no permission alert.
   - After a paste, the link lifts: the input shows "Post by @nasa" above the middle-truncated link (`x.com/nasa/status/1867…4512`).
   - The same button then becomes **Save video · 24 MB**.
   - Share from X goes straight to the preview, so saving takes one tap.
2. **The Charge.**
   - While a save runs, the primary button itself fills from left to right with real bytes. Its label flips color exactly under the fill edge.
   - A soft sheen travels through the filled part. Its speed tracks the download speed.
   - If no bytes arrive for 2 s, the sheen stops, the fill dims to 70% and the label says "Waiting for the file…". The byte count stays visible.
   - At 100% the label becomes "Saving to Photos…". Once the file is saved, the button turns into a check disc with one expanding ring and a success haptic, and then into the button for the next link.
3. **The Undo bar.**
   - Every destructive action (remove, clear, cancel) happens instantly. An ink-colored bar (light in dark mode) slides up with an **Undo** button.
   - A 2 pt line drains across the bar's bottom edge, counting down the time left to undo.
   - There are no "Are you sure?" dialogs anywhere in the app.

---

## 2. Information architecture and navigation

### 2.1 Map

```
Root Stack (src/app/_layout.tsx)
├── index ................ Save            the one screen: internal state machine, owns the SaveDock
└── quality .............. Quality picker  formSheet over Save
+native-intent.tsx (share and deep-link rewrite) · +not-found.tsx (silent redirect to Save)
```

Nothing else is a route. The downloads list is part of the Save screen's canvas (section 7.1). The tour takes the Save screen's place on the `index` route for a while (section 7.10). The crash screens are error boundaries (section 7.7).

### 2.2 Route files (`src/app/`)

| File | Navigator or kind | Options and notes |
|---|---|---|
| `_layout.tsx` | Root `Stack` | `screenOptions={{ headerShown: false }}`. The wrap order is `GestureHandlerRootView` › `KeyboardProvider` (react-native-keyboard-controller) › `AppThemeProvider` (`src/theme/theme-root.tsx`, 15.1) › `Stack`. `AppThemeProvider` holds expo-router's `ThemeProvider`, with `DarkTheme` or `DefaultTheme` as the base, `colors.background = bg.canvas` and `colors.card = bg.surface`, so nothing flashes white behind the sheet. Beside the `Stack` are the `StatusBar` (11.8), `HiddenPages` (the engine's hidden web views, `src/core/hidden-pages.ts`) and the `LiveAnnouncer` (12.2). The file also holds the splash logic (4.3), `startTour()` (7.10), `initDownloads()`, `removeLegacyKeys()`, and `export { AppErrorScreen as ErrorBoundary }`. It exports `unstable_settings = { anchor: 'index', screenErrorBoundary: ScreenErrorScreen }`, so a deep-linked sheet always has Save underneath. |
| `index.tsx` | Save | Params `shared`, `at` and `via` (section 11.9). The screen pads itself at the top with `useSafeAreaInsets()` (3.8). At the bottom it pads itself with `dockBottomSpace()` (6.1), so the Dock rests just above the home indicator or the navigation bar. At the first start the route shows the tour instead (7.10). |
| `quality.tsx` | Root modal | `presentation: 'formSheet'`, `sheetAllowedDetents: 'fitToContents'`, `sheetGrabberVisible: true`, `sheetCornerRadius: 28` (left unset on iOS 26 and later, section 6.19). Param: `scope` (`post` or `batch`). With no video to choose a quality for, the sheet closes itself onto Save. On the web the route is a transparent modal and draws its own sheet (11.14). |
| `+native-intent.tsx` | System-path rewrite | `routeForSystemPath()` in `src/core/share.ts` (2.6). A link that arrives while the quality sheet is open closes the sheet. On any failure the app opens Save. |
| `+not-found.tsx` | Redirect | A silent `<Redirect href="/" />`. |

- The options of the sheet are the plain functions `sheetOptions()` and `sheetBackground()` in `src/features/shell/route-options.ts`, so they are unit-tested.
- Android formSheets render no native header, title or header buttons. A sheet therefore draws its own 56 pt title row (section 6.19).

### 2.4 Why one screen and one sheet

- **Save is one screen with a state machine, not a stack.** States replace each other in place, so the thumb target never moves and Back stays predictable. Nothing is ever pushed.
- **What was saved stays where it was saved.** The downloads list takes the canvas whenever no post is on it (7.1), so a running or finished save never needs a place of its own.
- **The sheet** holds one short, interruptible choice: the quality. The Save context stays visible behind it, and it closes with a downward swipe.

### 2.5 Save state machine

```
                paste · share · deep link · Paste link
  idle ─────────────────────────────────────────────────┐
   ▲ │ type                                             ▼
   │ ▼                Find post / Go                resolving ──► failedResolve
   │ typing ─────────────────────────────────────────►  │   ▲          │ retry
   │ │ clear                                            ▼   └──────────┘
   └─┘                                                ready
                                                        │ Save
                                                        ▼
        active.paused ◄── offline ──► active.downloading ──► active.saving ──► done
                                        │ Cancel   ▲ Undo         │              │ new link
                                        ▼          │              ▼              ▼
                                      ready  (Undo bar      failedTransfer    resolving
                                      "Download canceled")  · partial
                                                              │ retry ──► active
                                                              │ Dismiss × ──► ready · done
```

| State | Entered when | Notes |
|---|---|---|
| `idle` | Default | Canvas shows the downloads list with the History (7.1), or the brand mark while both are empty. After Paste link found nothing usable, the caption says why (8.6) |
| `typing` | The input holds text that isn't on its way to a post: typed and not submitted, or submitted but not a post link | Live hint in the caption for near misses (10.2). The canvas is the same as in `idle` |
| `resolving` | A link arrived by paste, share, deep link or Find post, or a retry began | Skeleton within 100 ms |
| `ready` | The post resolved with 1 media item, with 2–4, or with text only (row 26) | All available items selected by default. A `/video/<n>` or `/photo/<n>` link preselects only item n |
| `active.downloading` / `active.saving` | Save pressed | The Charge. The canvas shows the downloads list |
| `active.paused` | Offline during a download | Bytes kept (section 9.6). A Cancel never comes here: it returns to `ready` with the batch held for its Undo window, as the diagram shows (9.6). |
| `done` | Every selected item saved | The Dock takes the next link (row 18, 21 or 22). Stays until the user acts (rules below) |
| `failedResolve` | The resolve failed (section 8), or shared text had no link to a post | Canvas ErrorCard. The primary action is in the Dock |
| `failedTransfer` | A download or save failed | Dock notice |
| `partial` | Some items saved, others failed | Dock notice |

**Rules**

- **A new link is accepted in every state.** If a transfer is running, a paste or share lets it go on: its rows stay on the downloads list (7.1). The Save screen then switches to the new post.
- **A share never saves by itself.** It opens the post, and the user taps Save.
- **`done` stays put.** It ends when the user brings a new link, types, goes Back on Android (2.7), or returns to the app with a newly copied link, provided `done` is at least 2 s old.
- **Errors never trap.** Every error puts a primary action in the Dock, and the input always stays editable.
- **Dismiss ×.** On a failed transfer it returns to `ready` with the same selection, and the bytes kept stay while the post is on screen (8.7). On a partial batch it keeps the saved items and goes to `done`.
- **Every new post starts at Best quality.** The QualityChip, or a long press on Save, changes it for that post (6.14).
- **Model location.** The state machine lives in `src/features/save/machine.ts` as a pure reducer; `useSaveFlow()` runs it. The Dock's contents come from the pure function `dockModel(state, side, context)` in `src/features/save/dock-model.ts`. The table in section 6.1 is its unit-test oracle: one test per row.

### 2.6 Entry points and deep links

| Entry | Mechanism | Lands in | Behavior |
|---|---|---|---|
| Launcher icon | — | `Save.idle`; at the first start the tour, then `Save.idle` (7.10) | iOS: if `hasUrlAsync()` is true, the Dock shows the paste nudge. Android: if the clipboard holds a post link it hasn't offered before, the Dock shows the clipboard suggestion. **Nothing resolves until the user taps.** |
| Share from X (iOS) | Share extension opens `xvideo://expo-sharing?text=…` | `Save.resolving`, with no idle frame | `+native-intent` → `routeForSystemPath` → `/?shared=<link>&at=<ms>&via=share`. The `at` value makes a second share of the same link run again. Only `via=share` turns on **Back to X** (Android, section 11.9). |
| Share from X (Android) | `ACTION_SEND` `text/plain` via expo-sharing → `xvideo://expo-sharing` | Same | Same rewrite, payload read with `getSharedPayloads()` and cleared once Save has it. A share that arrived while Android was restoring the app is still waiting there, so any other opening URL picks it up. |
| Shared text with no usable link | Same | `Save.failedResolve` with a canvas card | The first 500 characters of the text come along, so the card can say what was shared (8.5). The only case where `invalid_link` or `not_x_link` uses a card instead of an inline hint, because no input was typed (deviation from PRODUCT.md, by design) |
| Deep link with a link | `xvideo:///?shared=<encoded X link>` (optional `&at=<ms>`) | `Save.resolving` | Passes through `routeForSystemPath` unchanged, with no `via`. It acts like a paste: it resolves, then waits for **Save** (section 11.9). |
| Unknown path | `+not-found` | Save | Silent redirect |

The app does not use `expo-share-intent` or `expo-application`. The version in the crash details (7.7), the only place that shows it, comes from `expo-constants`:
- `{version}` is `Constants.expoConfig?.extra?.releaseVersion`, the whole version including any prerelease tag ("1.1.0-beta.1"). `Constants.expoConfig?.version` holds only x.y.z and is just the fallback.
- `{build}` is `Constants.expoConfig?.android?.versionCode` on Android and `Constants.expoConfig?.ios?.buildNumber` elsewhere.
- `app.config.ts` derives both build numbers from the version (major × 1,000,000 + minor × 1,000 + patch). So 1.0.0 reads "1.0.0 (1000000)", 1.4.2 reads "1.4.2 (1004002)", and a prerelease shares its release's build number: "1.1.0-beta.1 (1001000)".

### 2.7 Back behavior

| Where | iOS | Android (`predictiveBackGestureEnabled: false`) |
|---|---|---|
| Save, keyboard open | Tap or drag the canvas, or Return | Back closes the keyboard |
| Save in `idle` | — | Back goes to the system |
| Save in `typing`, `resolving`, `ready`, `failedResolve`, `failedTransfer` or `partial` | The input's ×, or **Try another link** | Back returns to `idle` (input cleared; the downloads list visible, or the brand mark while it's empty). The next Back goes to the system. |
| Save in `active` | — | Back returns to `idle` and the transfer goes on in the downloads list. The next Back goes to the system. |
| Save in `done` | Nothing to leave: the Dock already takes the next link | Back returns to `idle` |
| Save in `done`, after a share | The system "‹ X" breadcrumb in the status bar returns to X | **Back to X** (Dock primary, row 21) and the system Back both call `BackHandler.exitApp()` and return to X. Only when no other transfer is running; otherwise the primary is **Paste link**, the caption says "Another save is still running" (row 22), and Back returns to `idle`. |
| The quality sheet | Swipe down, or tap the dimmed area | Back closes it, as do a swipe down, a tap on the dimmed area and the × |
| The tour (7.10) | A swipe to the right | Back goes one step back, and leaves the tour from its first step |

- Share sessions never close the app by themselves. The user decides when to leave.
- `exitApp()` behaves differently by Android version. On Android 12+ it moves the task to the background. On Android 7–11 it finishes the activity, but the process and its native download tasks live on until the system reclaims them. The rule above (never offer Back to X while another transfer runs) makes both cases safe.
- QA must confirm on both Android 11 and Android 14 that a running transfer goes on after the app is left with Back (section 16).

---

## 3. Design tokens

All tokens live in `src/theme/` (section 15.2). Components read them through `useTheme()`. Components never contain raw hex values. The fixed tokens for content over media are defined in `src/theme` too.

### 3.1 Color

#### 3.1.1 Brand constants

| Name | Hex | Use |
|---|---|---|
| `brand.ink` | `#0B0C0F` | Light-theme primary fill, icon background base, type |
| `brand.volt` | `#C8F031` | Dark-theme primary fill, progress, success ring, focus (dark), icon mark, the glow behind the brand tile (7.1) |
| `brand.graphite` | `#1B1E24` | Top stop of the icon background gradient |
| `brand.tileStroke` | `rgba(255,255,255,0.12)` | 1 pt edge of the brand tile in dark mode |

#### 3.1.2 Semantic colors

| Token | Light | Dark | Use |
|---|---|---|---|
| `bg.canvas` | `#F4F5F7` | `#0A0B0D` | Screen background, splash |
| `bg.surface` | `#FFFFFF` | `#141619` | Cards (PostCard, ErrorCard, skeleton, rows of the downloads list), Dock (solid fallback, light) |
| `bg.elevated` | `#FFFFFF` | `#1C1F23` | The quality sheet, Dock (solid fallback, dark) |
| `bg.field` | `#F1F2F4` | `#282C31` | Input, secondary buttons, the QualityChip, neutral discs, avatars, media placeholders. Always a visible step from the surface under it (3.1.4) |
| `bg.pressed` | `#E9EBEE` | `#33373D` | Pressed rows and buttons, clear-button disc, the shapes in the tour's pictures (7.10) |
| `bg.inverse` | `#1C1F24` | `#F3F4F6` | Toast and Undo bar |
| `bg.disabled` | `#EDEEF1` | `#2C3035` | Disabled button fill |
| `line.separator` | `#E2E4E9` | `#262A2F` | Hairlines between rows, the blur Dock's border (decorative) |
| `line.border` | `#D5D8DE` | `#33373E` | Outlines of the Dock, the input and secondary buttons in High Contrast (decorative) |
| `line.strong` | `#848A93` | `#747A84` | Essential boundaries: the unselected checkbox ring on surfaces (≥ 3:1). The dots of the tour (7.10) |
| `line.highlight` | `rgba(255,255,255,0)` | `rgba(255,255,255,0.06)` | 1 pt edge on dark cards instead of shadows |
| `text.primary` | `#0B0C0F` | `#F3F4F6` | Body text, titles |
| `text.secondary` | `#4D525C` | `#A8ADB6` | Supporting text, icons in neutral discs |
| `text.tertiary` | `#646973` | `#8F959F` | Timestamps, placeholders, meta |
| `text.disabled` | `#767B84` | `#7D828B` | Disabled labels (exempt from contrast rules, kept ≥ 3:1 anyway) |
| `text.link` | `#2255D6` | `#8AB0FF` | Tappable inline links only (never mentions or hashtags) |
| `text.onInverse` | `#FFFFFF` | `#0B0C0F` | Text on `bg.inverse` |
| `text.onInverseSecondary` | `#B7BCC5` | `#4D525C` | Unused |
| `accent.fill` | `#0B0C0F` | `#C8F031` | Primary button, Charge fill, selected checkbox, caret, focused-input outline |
| `accent.pressed` | `#2A2D34` | `#B2DB1E` | Primary pressed |
| `accent.on` | `#FFFFFF` | `#0B0C0F` | Label and icon on `accent.fill` |
| `accent.soft` | `#EEF9C8` | `#2E3517` | Backgrounds of the paste nudge and of the BEST and DATA SAVER tags, the mark on Share in the tour's pictures (7.10) |
| `accent.text` | `#4A7300` | `#C8F031` | Accent-colored text and small marks on surfaces, the head of the Dock's moving border in light (6.1) |
| `accent.spark` | `#C8F031` | `#F2FFC2` | The light theme's Charge sheen on the ink fill (4.3; the dark sheen is white), success ring, the head of the Dock's moving border in dark (6.1) |
| `accent.onInverse` | `#C8F031` | `#3F6600` | Undo action and countdown line on `bg.inverse` |
| `progress.track` | `#E7E8EB` | `#31391D` | Charge track, thin bar and ring tracks |
| `progress.labelOnFill` | `#FFFFFF` | `#0B0C0F` | Charge label over the fill |
| `progress.frozen` | `#6B7079` | `#8FA33A` | Fill color while stalled or paused |
| `status.success` | `#237A3B` | `#5FD37A` | Success icons, "Back online" |
| `status.successContainer` | `#E6F6E9` | `#13301C` | Background of a success notice and of "Back online" |
| `status.warning` | `#A15C00` | `#FFB547` | Conditions the user can fix, "Offline" |
| `status.warningContainer` | `#FFF3E0` | `#3A2A10` | Warning notice and disc, offline status |
| `status.danger` | `#C9302C` | `#FF6A5F` | The swipe's Remove panel, failed transfers |
| `status.dangerPressed` | `#A82420` | `#E5554B` | Destructive pressed |
| `status.onDanger` | `#FFFFFF` | `#0B0C0F` | Label on `status.danger` |
| `status.dangerContainer` | `#FDECEA` | `#3A1715` | Danger notice background |
| `status.info` | `#2255D6` | `#7FA6FF` | Unused |
| `status.infoContainer` | `#E8EFFF` | `#172440` | Unused |
| `verified.blue` | `#2255D6` | `#7FA6FF` | Our verification disc (blue, legacy) |
| `verified.business` | `#A87700` | `#E8B53A` | Our verification disc (business) |
| `verified.government` | `#6B7079` | `#A8ADB6` | Our verification disc (government) |
| `verified.check` | `#FFFFFF` | `#0B0C0F` | Check mark inside the verification disc |
| `overlay.scrim` | `rgba(11,12,15,0.40)` | `rgba(0,0,0,0.60)` | Behind the sheet on the web (system-drawn on iOS and Android) |
| `overlay.tileVeil` | `rgba(244,245,247,0.60)` | `rgba(10,11,13,0.60)` | Deselected tiles, unavailable items |
| `skeleton.base` | `#E8EAEE` | `#1A1D21` | Skeleton blocks |
| `skeleton.highlight` | `#F6F7F9` | `#252A30` | Shimmer band center |
| `focus.ring` | `#2255D6` | `#C8F031` | 2 pt keyboard and switch-control focus ring with a 2 pt gap |

**Fixed tokens** (same in both themes, for content on top of media):

| Token | Value | Use |
|---|---|---|
| `media.badge` | `rgba(11,12,15,0.62)` | Duration and type badges on thumbnails, white text |
| `media.gradient` | `transparent` → `rgba(0,0,0,0.45)` over the bottom 40% of a media item | Behind bottom badges |
| `media.transfer` | `rgba(0,0,0,0.35)` | Over the blurred backdrop of a hero whose picture doesn't fill it (6.9) |
| `media.selectedRing` | `#FFFFFF` 2 pt, with an outer 1 pt `rgba(0,0,0,0.35)` stroke | Tile checkbox ring, visible on any image |
| `player.text` | `#FFFFFF` | Text and icons over media: the badges and the sensitive cover (section 6.9). Also the dark theme's Charge sheen, at 40% (4.3) |

#### 3.1.3 Increase Contrast sets

The app switches to `lightHC` or `darkHC` when iOS "Increase Contrast" (`AccessibilityInfo.isDarkerSystemColorsEnabled()`) or Android "High contrast text" (`AccessibilityInfo.isHighTextContrastEnabled()`) is on. Listen to `darkerSystemColorsChanged` and `highTextContrastChanged` and re-theme live. Tokens not listed keep their normal values.

| Token | Light HC | Dark HC |
|---|---|---|
| `bg.field` | `#E3E5E9` | (unchanged) |
| `line.separator` | `#9AA0A9` | `#4A4F57` |
| `line.border` | `#6B7079` | `#7D838D` |
| `line.strong` | `#7E838C` | (unchanged) |
| `text.secondary` | `#3A3E46` | `#C9CDD4` |
| `text.tertiary` | `#464A54` | `#B3B8C1` |
| `text.link`, `status.info`, `focus.ring` (light) | `#1A43A8` | `#A8C3FF` (`focus.ring` dark: `#D4F55A`) |
| `accent.text` | `#3A5C00` | `#D4F55A` |
| `accent.onInverse` | (unchanged) | `#3A5C00` |
| `status.success` | `#16572A` | `#86E39C` |
| `status.warning` | `#7A4500` | `#FFC873` |
| `status.danger` | `#971C19` | `#FF9389` |
| `verified.business` | `#8A6200` | `#E8B53A` |
| `overlay.tileVeil` | `rgba(244,245,247,0.72)` | `rgba(10,11,13,0.72)` |

Four values exist because the HC `bg.field` and 3.1.4's bars require them, each the smallest passing change: light HC `text.tertiary` `#464A54` (7.03:1 on `bg.field`; `#4D525C` gave 6.22), light HC `line.strong` `#7E838C` (3.02:1 on `bg.field`; the normal `#848A93` gave 2.76), dark HC `text.tertiary` `#B3B8C1` (7.05:1 on the dark `bg.field`, which HC keeps; `#A8ADB6` gave 6.23), and dark HC `accent.onInverse` `#3A5C00` (7.04:1 on `bg.inverse`; `#3F6600` gave 6.13). `src/theme/__tests__/contrast.test.ts` asserts every pair in all four palettes.

In High Contrast mode, these also change:
- The input, secondary buttons, the Dock's side buttons and the Dock get a 1 pt `line.border` outline.
- The focused input's outline is `focus.ring` instead of `accent.fill` (6.2).
- All materials become solid (section 3.6).
- The Charge sheen is removed.

#### 3.1.4 Contrast (WCAG 2.2, relative luminance)

The ratios were computed with the relative-luminance formula. AA requires 4.5:1 for text, and 3:1 for large text (≥ 18.66 px bold or 24 px) and for non-text UI.

| Pair | Light | Dark |
|---|---|---|
| `text.primary` on `bg.canvas` | 17.93 | 17.89 |
| `text.secondary` on `bg.field` | 7.00 | 6.23 |
| `text.secondary` on `bg.pressed` | 6.57 | 5.31 |
| `text.tertiary` on `bg.field` (worst case) | 4.92 | 4.66 |
| `text.tertiary` on `bg.elevated` | 5.51 | 5.49 |
| `text.link` on `bg.surface` | 6.29 | 8.40 |
| `accent.on` on `accent.fill` | 19.56 | 14.87 |
| `accent.on` on `accent.pressed` | 13.79 | 12.15 |
| `accent.text` on `bg.surface` | 5.61 | 13.78 |
| `accent.text` on `accent.soft` | 5.08 | 9.75 |
| `status.success` on its container | 4.78 | 7.56 |
| `status.warning` on its container | 4.73 | 7.87 |
| `status.danger` on its container | 4.66 | 5.69 |
| `status.onDanger` on `status.danger` | 5.33 | 6.97 |
| `status.info` on its container | 5.46 | 6.46 |
| `text.onInverse` on `bg.inverse` | 16.52 | 17.77 |
| `text.onInverseSecondary` on `bg.inverse` | 8.67 | 7.13 |
| `accent.onInverse` on `bg.inverse` (Undo) | 12.56 | 6.13 |
| Charge fill vs track (non-text) | 15.96 | 9.21 |
| `progress.frozen` vs track (non-text) | 4.06 | 4.31 |
| `progress.labelOnFill` on fill | 19.56 | 14.87 |
| Track label (`text.primary`) on track | 15.96 | 11.01 |
| `verified.check` on `verified.blue` / `business` / `government` | 6.29 / 3.96 / 4.98 | 8.20 / 10.34 / 8.68 |
| `focus.ring` on `bg.canvas` (non-text) | 5.77 | 14.97 |
| `line.strong` on `bg.field` (non-text) | 3.10 | 3.25 |
| White on `media.badge` over a pure white frame (worst case) | 5.56 | 5.56 |
| `text.primary` on `overlay.tileVeil` over any picture (worst case) | 6.35 | 4.71 |

- `line.separator` and `line.border` are decorative. They never carry meaning on their own. (`line.border` on `bg.surface` is 1.43:1 light and 1.52:1 dark; `line.separator` on `bg.surface` is 1.27 and 1.26.)
- Any boundary the user needs in order to identify a control uses `line.strong`, or turns into a fill.
- Every HC pair for text reaches at least 7:1 (AAA). The lowest are light HC `text.tertiary` on `bg.field` (7.03), dark HC `accent.onInverse` on `bg.inverse` (7.04) and dark HC `text.tertiary` on `bg.field` (7.05); `line.strong` on `bg.field` reaches 3.02 in light HC.
- **Field-colored shapes read on every surface under them.** The light `bg.field` sits 4.53 L* (CIE lightness; 1.12:1) below white, and reads clearly there. The dark `bg.field` stands at least 5 L* and 1.15:1 above everything a field-colored control sits on in dark mode, in both dark palettes: `bg.canvas`, `bg.surface` (cards), `bg.elevated` (the solid Dock of Android, Reduce Transparency and Increase Contrast, and sheets: 6.19 L*, 1.18:1) and the web preview's Dock blur (11.14). Above the Dock the dark ramp keeps the light theme's order, one visible step each: `bg.elevated` → `bg.field` → `bg.disabled` → `bg.pressed` (5.11 L* above the field). On iOS the blur and Liquid Glass Docks are system materials over this dark scene; QA checks the field on them on a device (16.4). `src/theme/__tests__/contrast.test.ts` asserts these steps.

#### 3.1.5 Usage rules

1. **Volt on light.** In the light theme, Volt sits on dark ink: the Charge sheen, the success ring around the ink check disc, the Undo action on `bg.inverse`, and the app's mark. Off the ink it appears only as light: the glow behind the brand tile (7.1), the tail of the Dock's moving border (6.1) and the ring of a tap in the tour's pictures (7.10). It never fills a large area on a light surface, and Volt text never sits on white.
2. **One primary per region.** `accent.fill` marks exactly one action per screen: the Dock's primary, the tour's button (7.10), or **Try again** on a crash screen (7.7). The tour's pictures draw the Dock's primary too, as a part of a picture. Every other button is secondary or tertiary (6.4).
3. **Neutral facts, warm fixes, red for destruction.** These rules apply to errors:
   - Facts about the post or link (not found, protected, no media) use a neutral disc: `bg.field` with a `text.secondary` icon.
   - Conditions the user can fix (offline, rate limited, storage, permission) use `status.warning`.
   - `status.danger` is used only for destructive actions and for transfers that failed mid-way.
4. **Mentions, hashtags and cashtags** in post text use `text.primary`, because they are not tappable. `text.link` is reserved for things that respond to a tap.
5. **Nothing `bg.field` sits on `bg.canvas`.** In the light theme the pair is about 1.03:1, so the shape disappears. A filled shape drawn directly on the canvas uses `bg.surface` with `elevation.e1`, like the cards. `bg.field` stays for shapes on `bg.surface`, `bg.elevated` or the Dock.

#### 3.1.6 Navigation colors

| Element | iOS | Android and web |
|---|---|---|
| `nav.tint` | `accent.fill`: `#0B0C0F` / `#C8F031` | `text.primary`: `#0B0C0F` / `#F3F4F6` |
| `nav.ripple` | — | Android's ripple on neutral surfaces: `rgba(11,12,15,0.10)` / `rgba(255,255,255,0.10)` |
| `nav.badge` | `accent.text`: `#4A7300` / `#C8F031` | Same |

- React Navigation's theme takes its colors from these and from the palette: `background` is `bg.canvas`, `card` is `bg.surface`, `text` is `text.primary`, `border` is `line.separator`, `primary` is `nav.tint` and `notification` is `nav.badge`. So nothing flashes white behind the sheet.
- They switch with the theme through `useColorScheme()`. Increase Contrast doesn't change them.
- The app has no tab bar and no navigation header, so nothing draws `nav.tint` or `nav.badge` today.

### 3.2 Typography

**Family.** The system font only: SF Pro on iOS, Roboto on Android. Omit `fontFamily`, so the platform default applies. The `numeric.*` roles use `fontVariant: ['tabular-nums']`, and so do the quality sheet's labels and the Dock's caption during a transfer, so changing numbers never jitter.

| Role | Size / line height | Weight | Tracking | iOS `dynamicTypeRamp` | Max scale | Use |
|---|---|---|---|---|---|---|
| `display` | 34 / 40 | 800 | −0.6 | `largeTitle` | 2.0 | Unused |
| `title1` | 28 / 34 | 700 | −0.4 | `title1` | 2.0 | Crash screen title |
| `title2` | 22 / 28 | 700 | −0.2 | `title2` | 2.0 | Titles of the tour's steps (7.10) |
| `title3` | 20 / 25 | 600 | −0.2 | `title3` | 2.0 | Dock primary label and the tour's button (700), error card and sheet titles |
| `headline` | 17 / 22 | 600 | −0.2 | `headline` | 2.0 | Wordmark, "Downloads", quality rows, the Charge's centered label |
| `body` | 16 / 22 | 400 | 0 | `body` | none | Input text, error text, the offline line, the tour's texts |
| `name` | 16 / 21 | 600 | 0 | `body` | 2.0 | Author name |
| `postText` | 15 / 21 | 400 | 0 | `callout` | none | Post text |
| `callout` | 15 / 20 | 500 | 0 | `callout` | 2.0 | Notices (600), toast, MediaList titles (600), M-button labels (600) |
| `subhead` | 14 / 19 | 400 | 0 | `subheadline` | 2.0 | S-button labels (600), names in the downloads list (600) |
| `footnote` | 13 / 18 | 400 | 0 | `footnote` | 2.0 | The Dock's caption, handles, links, stats, sheet subtitles, section headers (600), the small line of the tour's first step |
| `caption` | 12 / 16 | 500 | 0 | `caption1` | 2.0 | Meta lines, the Link Lift's first line (600) |
| `micro` | 11 / 13 | 700 | +0.4, uppercase | `caption2` | 1.4 | Tags such as BEST, GIF badges, eyebrows such as COPIED LINK |
| `numeric.l` | 17 / 22 | 700 | 0, tabular | `headline` | 2.0 | Charge percentage |
| `numeric.m` | 13 / 18 | 600 | 0, tabular | `footnote` | 2.0 | Sizes, speeds, percentages in the downloads list, quality chip |
| `numeric.s` | 11 / 13 | 700 | 0, tabular | `caption2` | 1.4 | Duration badges on media |
| `mono` | 12 / 17 | 400 | 0 | `caption1` | 2.0 | Unused (`fontFamily: 'Menlo'` on iOS, `'monospace'` elsewhere) |

**Dynamic Type and font scale**

- Every `Text` gets `maxFontSizeMultiplier` from its role (section 15.2, `type.<role>.maxScale`). `none` means uncapped, so body copy scales with the system all the way.
- Badges drawn over media are capped at 1.4. Their values are always repeated in the parent's accessibility label, and the iOS Large Content Viewer shows them (`accessibilityShowsLargeContentViewer`).
- Containers never have fixed heights. Minimum heights grow with the text: the Dock's 60 pt primary becomes `max(60, lineHeight × scale + 28)`.
- **iOS Bold Text** makes the system font bolder by itself (11.11).
- **Reflow thresholds** use the window's `fontScale` (`useWindowDimensions()`):

| Scale | Change |
|---|---|
| ≥ 1.3 | The Dock's side buttons move to their own row under the primary, still 56 tall (6.1). The offline status shows its icon alone (6.22). On the tour's last step the title's words hide (7.10). |
| ≥ 1.5 | Media grids become MediaLists (6.13). Post text shows 6 lines before "more". The stats row may wrap. In the quality sheet, the size moves under the label (6.14). |
| ≥ 2.0 | The Save header hides the "X Downloader" wordmark, and the tour's its title (the tile stays). |

### 3.3 Spacing

The scale is 0, 2, 4, 6, 8, 12, 16, 20, 24, 32, 40, 48, 64. Nothing uses values outside it except component dimensions specified in section 6.

| Token | Value | Use |
|---|---|---|
| `layout.margin` | 16 if the window is under 400 pt wide, 20 from 400 | Screen side margins |
| `layout.dockInset` | 12 | Dock side inset. The Dock reads it from its own geometry (6.1) |
| `layout.cardGap` | 12 | Unused |
| `layout.sectionGap` | 24 | Unused |
| `layout.maxContent` | 560 | Maximum content width on tablets and landscape |

### 3.4 Radii

| Token | Value | Use |
|---|---|---|
| `radius.xs` | 6 | Tags, media badges |
| `radius.sm` | 10 | Grid tiles, MediaList thumbnails, square avatars |
| `radius.md` | 14 | Media inside cards, thumbnails in the downloads list |
| `radius.lg` | 20 | Toast and Undo bar |
| `radius.xl` | 24 | Input, notices (concentric inside the Dock: 40 − 16) |
| `radius.card` | 26 | PostCard, ErrorCard, skeleton card, rows of the downloads list |
| `radius.sheet` | 28 | The quality sheet (`sheetCornerRadius`) |
| `radius.dock` | 40 | SaveDock |
| `radius.pill` | 999 | Buttons, the Charge |

**Concentricity rule.** A shape nested inside another uses inner radius = outer radius − padding. The input (24) sits inside the Dock (40) with 16 padding. Media (14) sits inside a card (26) with 12 padding.

### 3.5 Elevation

| Token | Light (`boxShadow`) | Dark |
|---|---|---|
| `elevation.e0` | none | none |
| `elevation.e1` | `0px 1px 2px rgba(16,18,24,0.06), 0px 1px 1px rgba(16,18,24,0.04)` | `bg.surface` plus a 1 pt `line.highlight` border |
| `elevation.e2` | `0px 4px 12px rgba(16,18,24,0.10)` | `bg.elevated` plus a 1 pt `line.highlight` border |
| `elevation.e3` | `0px 10px 30px rgba(16,18,24,0.14), 0px 2px 6px rgba(16,18,24,0.06)` | `bg.elevated` plus a 1 pt `line.highlight` border |

- Use the `boxShadow` style on iOS and on Android 9+ (API 28+).
- On Android 7–8, use `elevation` 1 / 3 / 6 instead.
- Dark mode never uses shadows; depth comes from surface steps.
- **Edges on the Dock.** The Dock's 1 pt edge, and the outline of 3.6, are drawn on a layer behind its content. They take no room from its rows, so the inner width is the same in every material (6.1).
- Use: PostCard, ErrorCard, the skeleton card and the rows of the downloads list e1. In the light theme, the toast and the brand tile on the canvas e2.
- **The Dock's lift.** In the light theme, the Dock casts e3's shadow in every material. In the dark theme it gives off a soft Volt glow instead: `0px 0px 28px`, Volt at 12%. Android 7–8 draw no glow.

### 3.6 Materials, glass and blur

| Surface | iOS 26+ with Liquid Glass | iOS 16.4–18 | Android | Reduce Transparency or Increase Contrast |
|---|---|---|---|---|
| SaveDock | `GlassView`, `glassEffectStyle="regular"`, `colorScheme` from the app scheme, `isInteractive={false}` | `BlurView`, `tint="systemChromeMaterial"`, `intensity={100}`, `overflow: 'hidden'`, plus a 1 pt `line.separator` border | Solid: light `bg.surface`; dark `bg.elevated` with a 1 pt `line.highlight` edge | Solid like Android, plus a 1 pt `line.border` outline |
| The quality sheet | The system's own glass: the content's background is transparent | `bg.elevated` | `bg.elevated` | `bg.elevated` |
| Menus | System | System | System | System |
| Toast, Undo bar | Solid `bg.inverse` (never glass) | Same | Same | Same |

The web preview follows the iPhone in an iPhone or iPad browser and Android elsewhere (11.14), so it draws the blur Dock or the solid one. In dark mode the blur Dock draws `bg.elevated` at 72% over the backdrop blur there, because expo-blur's dark chrome is almost black on the web.

**Glass rules**

1. **Gate.** Render `GlassView` only when all four are true:
   - `isLiquidGlassAvailable()`
   - `isGlassEffectAPIAvailable()`
   - Reduce Transparency is off
   - Increase Contrast is off

   `useMaterial()` in `src/ui/material/useMaterial.ts` answers it. It checks the first two once and follows the two settings live.
2. **Never animate the opacity** of a `GlassView` or of any of its ancestors. Fade the content on the glass instead.
3. **One glass surface.** The Dock is the only one the app draws itself, so glass never sits on glass.
4. **Android never blurs.** Solid surfaces are faster and match Material.
5. **BlurView clipping.** `BlurView` ignores `borderRadius` unless the view has `overflow: 'hidden'`. Always set both.

### 3.7 Iconography

- **Library:** `lucide-react-native` 1.91 through `react-native-svg`. Wrap it in `src/ui/icon.tsx`, which takes a name, a size and a color token. The default stroke width is 2. At 24 pt and above, use 1.75.
- **Sizes:** 14 (inline meta), 16 (captions, small buttons), 20 (notices, buttons, the toast), 22 (the Dock's primary, the downloads list's Share menu), 24 (icon buttons), 28 (error discs, the hero's fallback).
- **Native menus** (`MenuView`) use SF Symbols on iOS. On Android their items are text-only, because `@expo/material-symbols` is not installed.
- **Forbidden:** lucide `badge-check`, which looks like X's rosette. Also any X-like crossed-strokes glyph, any bird, and X's brand blue (hard rule 4, section 0.2).
- **The verification badge is our own** (section 6.8): a 16 pt filled circle with a check.

| Meaning | lucide name | Meaning | lucide name |
|---|---|---|---|
| Save | `arrow-down-to-line` | Paste link | `clipboard-paste` |
| Find post | `search` | Clear, cancel, dismiss, close | `x` |
| Retry | `rotate-ccw` | Save to Photos (a file that is already downloaded) | `image-down` |
| Share (iOS) | `share` | Share (Android) | `share-2` |
| Open in X | `arrow-up-right` | Copy text | `copy` |
| More | `ellipsis` | Inline hint | `info` |
| Selected check | `check` | Saved | `circle-check` |
| Waiting (queued) | `clock` | Loading | `loader-circle` |
| Video badge | `play` | Likes / replies | `heart` / `message-circle` |
| Video or GIF thumbnail fallback | `film` | Photo thumbnail fallback | `image` |
| Avatar fallback | `user` | Media removed, or not available | `image-off` |
| Not a link to a post | `link-2-off` | Not found | `search-x` |
| Protected | `lock-keyhole` | Suspended | `ban` |
| Rules violation | `gavel` | Withheld in country | `globe-lock` |
| Sensitive or restricted | `eye-off` | Post not available (other) | `circle-slash` |
| Text only | `text` | Link card | `newspaper` |
| Poll | `vote` | Live broadcast | `radio` |
| Space | `audio-lines` | Stream only | `cast` |
| Rate limited | `hourglass` | Offline | `wifi-off` |
| Back online, slow connection | `wifi` | Network | `cloud-off` |
| X changed | `wrench` | Unknown, How it works | `circle-help` |
| Download failed | `circle-alert` | Storage full | `hard-drive` |
| Photos permission, the History is private | `lock` | Save failed | `triangle-alert` |
| A link, in the tour's pictures | `link` | Opens the post (History) | `chevron-right` |

- `src/ui/icon.tsx` lists the glyphs the app bundles. Only `play` isn't in it, because it's drawn filled: the video badge and the tour's pictures draw their own.
- `circle-help` is lucide 1.x's alias of `circle-question-mark`; its import name (`CircleHelpIcon`) is exported.

### 3.8 Layout grid

- **Columns.** On phones, one column with `layout.margin` on each side. The Dock is `min(windowWidth − 24, 560)` wide and centered.
- **Tablets and landscape.** The canvas's content, the Dock, the toast and the web preview's sheet are centered with a maximum width of 560. The header spans the window.
- **Safe areas.** `useSafeAreaInsets()` keeps the top edge, and gives the bottom space to `dockBottomSpace()` (6.1). Not `SafeAreaView` from `react-native-screens/experimental`: on Android it asks for the insets before it's on the screen, so one that appears later gets none, like the Save screen after the tour (7.10).
- **Hit targets.** At least 44 × 44 pt on iOS and 48 × 48 dp on Android. Smaller visuals extend their hit area with `hitSlop`. The two native menu buttons (the PostCard's `•••`, 6.7, and Share on a list row with text, 7.1) are 44 × 44 on both.
- **Small phones and large text.** Nothing switches on the screen size. The Dock caption row collapses when it has no hint. The canvas content fits from measured space: the PostCard's fit ladder (6.7) with the hero budget (6.9), the brand mark's two sizes (7.1), and the tour's picture (7.10).

---

## 4. Motion

### 4.1 Principles

- Motion explains a change of state. Only three things move at rest, and only for a while: the light on the Dock's outline, while the Dock waits for a tap (6.1), the glow behind the brand tile (7.1), and each picture of the tour, which plays once (7.10). A screen left alone draws nothing, so it doesn't use up the battery.
- Everything runs on the UI thread through Reanimated shared values and worklets. React state never changes per frame.
- **Budgets.** Feedback within 1 frame of a touch. A skeleton within 100 ms of a link arriving. Success within 1 s of the last byte. No entrance animation on cold launch.

### 4.2 Tokens (`motion` in `src/theme/motion.ts`)

**Durations (ms)**

| Token | ms | Use |
|---|---|---|
| `dur.press` | 90 | Label fade-outs, press feedback |
| `dur.micro` | 120 | Cross-fades out, icon swaps |
| `dur.fast` | 160 | Fades in, focus ring, small entrances |
| `dur.base` | 220 | Card entrances, color changes |
| `dur.slow` | 320 | Larger non-spring changes, such as the brand glow coming and going |
| `dur.tween` | 130 | Progress value tween (linear) |
| `dur.shimmer` | 1200 | Skeleton sweep |
| `dur.sheenMin` / `dur.sheenMax` | 900 / 2400 | Charge sheen pass, scaled by speed (section 4.3) |
| `dur.sheenPause` | 400 | Pause between sheen passes |
| `dur.doneBudget` | 900 | Last byte → settled done state |
| `dur.toast` | 5000 / 8000 / 10000 / 2500 | Undo bar: single / batch or Clear / screen reader on / toast without action |
| `dur.backOnline` | 1500 | "Back online" hold |
| `dur.stall` | 2000 | No bytes for this long = stalled |

**Easings** (`Easing.bezier` from Reanimated)

| Token | Curve | Use |
|---|---|---|
| `ease.standard` | `(0.2, 0, 0, 1)` | Color and size changes in place |
| `ease.enter` | `(0.05, 0.7, 0.1, 1)` | Things appearing |
| `ease.exit` | `(0.3, 0, 0.8, 0.15)` | Things leaving |
| `ease.inOut` | `(0.45, 0, 0.55, 1)` | Loops: the sheen, the brand glow |
| `ease.linear` | `Easing.linear` | Progress, countdowns, shimmer, spinners |

**Springs.** Reanimated 4 defaults to `mass: 4`, `damping: 120`, `stiffness: 900`. Always pass all three values explicitly.

| Token | stiffness | damping | mass | Damping ratio | Overshoot | Settles | Use |
|---|---|---|---|---|---|---|---|
| `spring.press` | 700 | 38 | 1 | 0.72 | 3.7% | ~250 ms | Press scale (iOS) |
| `spring.snappy` | 600 | 44 | 1 | 0.90 | 0.1% | ~210 ms | Width morphs, buttons entering, toast |
| `spring.smooth` | 380 | 38 | 1 | 0.97 | 0% | ~320 ms | Heights, notices, reflow, card translate |
| `spring.pop` | 420 | 28 | 1 | 0.68 | 5.3% | ~380 ms | Check disc, checkbox, error disc |
| `spring.gentle` | 240 | 30 | 1 | 0.97 | 0% | ~400 ms | Unused |

- **Usage.** `withSpring(to, { ...motion.spring.snappy })`.
- **Layout reflow.** `LinearTransition.springify().stiffness(380).damping(38).mass(1)`.
- **Press feedback.**
  - iOS: scale 0.97 on press-in with `spring.press`, plus the `pressed` background.
  - Android: the ripple (`android_ripple`, `foreground: true`) plus the pressed background. No scale.

### 4.3 Choreography

Times are offsets in ms from the triggering event.

#### App launch

| t | What happens |
|---|---|
| 0 | The native splash (Drop mark on `bg.canvas`) stays. The storage is asked whether the tour was seen (7.10) and for the History (7.1). Until it has answered, the canvas is empty. The cap is 2500 ms. |
| first layout | `SplashScreen.hide()` in `src/app/_layout.tsx`, after the first `onLayout` of the Save screen, once the History has been read, or of the tour when that shows, and never before it's known which of them it is; at once when the app opens on the sheet (`canHideSplash()`, `src/features/save/screen/splash.ts`). iOS fades out over 250 ms (`SplashScreen.setOptions({ fade: true, duration: 250 })`). Android 12+ uses the system exit. |
| first frame | Fully laid out: header, canvas (the History, or the brand mark while there is none, 7.1), Dock. At the first start the tour, in place of all that. No spinners, no entrance animation. |
| as decoded | Pictures that missed the cache fade in (`transition={{ duration: 150, skipOnCacheHit: 'all' }}`). Cache hits appear instantly. |
| Save in front + 300 | The clipboard is checked (11.4). A notice (iOS nudge or Android suggestion) expands: height 0 → measured with `spring.smooth`; content fades in 160 after a 60 ms delay. |

- **Cold launch from a share.** `+native-intent` rewrites the URL before the first render, so the first frame is already `resolving` with the skeleton. There is never an idle flash.
- **Warm foreground** (AppState `active` on iOS, `focus` on Android, 11.4). The clipboard is checked again 300 ms after that event. If the screen is in `done` (at least 2 s old) and a new link is offered, the notice appears and Save goes back to `idle`; the canvas keeps the downloads list.

#### Input focus and keyboard

| t | What happens |
|---|---|
| 0 | Input outline 0 → 1.5 pt `accent.fill` (`dur.fast`, `ease.standard`). Caret color `accent.fill`. The brand mark fades out (160) once the keyboard is up. |
| 0 | The Dock rides the keyboard frame for frame inside `DockKeyboardView` (section 14.1). It settles with its bottom edge 8 pt above the keyboard. |
| 0 | A clipboard notice in the Dock collapses (reverse of its entrance), so the keyboard never covers content. Status notices stay. |
| blur | Reverse. The outline fades out over 160 ms. |

#### Link detected

Triggered by a paste, a share, a tap on Paste link, or a valid typed link.

| t | Element | Change |
|---|---|---|
| 0 | Link Lift | While the input is blurred, its content becomes two lines: "Post by @nasa" above the middle-truncated link. It fades in and rises 4 pt (`dur.fast`, `ease.enter`). The handle comes from the link; a `/i/status/` link or a short link shows "X post" instead. |
| 0 | Haptic | `detected` |
| ≤ 16 | State | A paste, share or Paste link enters `resolving` in the same frame. Typed text waits for Find post or Go. |

#### Resolving → ready

| t | Element | Change |
|---|---|---|
| 0 | Canvas content (the downloads list or the brand mark) | Fades out (120, `ease.exit`) |
| 60 | Skeleton (PostCard shape, 16:9 hero) | Fades in (160, `ease.enter`) |
| 0 | Primary | Label cross-fades to "Finding post…" with a spinner (out 120, in 160). Full width. |
| 4000 | Caption | "Still looking…" (cross-fade 160). Driven by the `slow` flag from `loadPost()` (`src/core/posts.ts`). |
| 7000 | Caption and skeleton | Caption: "Slow connection. Still trying…". A footnote with a `wifi` icon fades in under the skeleton hero: "This is taking longer than usual. Your connection might be slow." |
| R (ready) | Skeleton → PostCard | Skeleton out (120); card in (220, `ease.enter`). Images cross-fade in over 150 ms as they decode. While the Dock settles into its ready row, the card follows the canvas height (6.7) with `spring.smooth`. |
| R | Primary | "Finding post…" → "Save video · 24 MB" (out 120, in 160). The button narrows from full width to make room for the QualityChip (`spring.snappy`, clamped). |
| R + 40 | QualityChip | Scale 0.6 → 1 and fade in (`spring.snappy`) |
| R | Haptic | `select` |
| R | Screen reader | "Post ready. NASA. Save video, 24 megabytes." |

All media tiles of a multi-item post appear together, without stagger.

#### The Charge: ready → downloading → saving → done (signature moment 2)

**Construction (transform-only, never animates `width`).**

```
Capsule (W × 60, radius 30, overflow hidden, background progress.track)
├── Base label layer        text.primary on track ("62%"  ……  "14.9 of 24.0 MB")
└── Fill clip (absolute, W × 60, radius 30, background accent.fill,
    │          translateX = −(W − v), where v = max(60, p × W))
    ├── Inverted label layer (progress.labelOnFill, translateX = +(W − v), so it lines up exactly with the base labels)
    └── Sheen band (72 × 60 gradient, clipped by the fill)
```

- `p` is the progress shared value (0–1). It is driven by `withTiming(target, { duration: 130, easing: Easing.linear })` on every progress event (about 8 per second).
- `v` keeps a 60 pt seed, so the leading edge is always a full semicircle.
- The label flips color exactly at the fill edge, because the two label layers are pixel-aligned.
- `p` is monotonic within a run: a lower value is ignored.
- The displayed percentage is `floor`. It holds at 99% until the last byte arrives.
- Estimated sizes are capped at 0.95 by the downloads core until the real total is known.

**Phase A: start.** T0 = Save pressed.

| t | Element | Change |
|---|---|---|
| T0 | Haptic | `start` |
| T0 | Label "Save video · 24 MB" | Fades out (90) |
| T0 | Capsule background | `accent.fill` → `progress.track` (220, `ease.standard`) |
| T0 | Fill | The 60 pt seed fades in (120) at the left |
| T0 | QualityChip → Cancel × | Chip scales 1 → 0.6 and fades (90). × scales 0.6 → 1 and fades in (`spring.snappy`, delay 60). Same 56 pt slot. |
| T0 | Canvas | The PostCard fades out (120) and the downloads list fades in (220, `ease.enter`) with the new rows on top (7.1) |
| T0 + 90 | Labels | "0%" on the left and "Starting…" on the right fade in (120) |
| first bytes | Right label | "Starting…" → "0.4 of 24.0 MB" (cross-fade 120) |
| T0 + 400 | Sheen | A 72 pt band crosses the fill, clipped to it, slanted 14° (`transform: [{ skewX: '-14deg' }]`, so its top edge leads). The band is one horizontal `LinearGradient`. On ink (light): a bright core of `accent.spark` at 80% inside a soft glow at 18%, with alphas `[0, 0.18, 0.8, 0.18, 0]` at `locations` `[0, 0.36, 0.5, 0.64, 1]` (a core about 20 pt wide; 35% alone composites to olive `#4D5C1B` on ink). On volt (dark): white at 0 → 40% → 0 (`[0, 0.5, 1]`), with the same slant. Pass duration `clamp(2400 − 300 × MBps, 900, 2400)` ms (`ease.inOut`), then a 400 ms pause, repeat. Speed is re-read at the start of each pass. High Contrast has no sheen (3.1.3). |
| ETA stable ≥ 1.5 s | Caption | "2.1 MB/s · 5 s left" (at 14.9 of 24.0 MB). Text swaps with no animation; tabular digits don't jitter. |

**Stall (honest waiting).**

| Trigger | Change |
|---|---|
| No new bytes for 2000 ms | Sheen finishes its pass and stops. Fill opacity 1 → 0.7 (220). Right label → "Waiting for the file…" (or "Waiting for connection…" when expo-network reports offline). The caption keeps the byte count: "14.9 of 24.0 MB · waiting". No haptic. |
| Bytes resume | Fill opacity back to 1 (200), labels restore, the sheen starts again after its 400 ms pause |

**Phase B: saving.** S = last byte.

| t | Element | Change |
|---|---|---|
| S | Fill | To 100% (130, linear) |
| S | Labels | Fade out (90). "Saving to Photos…" (Android: "Saving to Gallery…") fades in, centered (120, delay 60). |
| S | Cancel × | Opacity 0.38, disabled. A save to Photos can't be canceled. |
| S | Caption | "24.0 MB downloaded" |
| S … | Sheen | Continues. The saving beat lasts at least 300 ms, even if Photos finishes sooner. |

**Phase C: done** (success within 1 s). D = max(save finished, S + 300).

| t | Element | Change |
|---|---|---|
| D | Labels, sheen | Fade out (80). The track turns back into `accent.fill` with them, so the collapsing capsule is one color. |
| D | Cancel × | Scale to 0.6, fade out (120, `ease.exit`) |
| D | Capsule | Collapses from W to a 60 pt disc around its center (`spring.snappy`, clamped, ~210 ms). It stays `accent.fill`. This one-off morph animates the capsule's `width` with Reanimated. The side buttons are absolutely positioned during the morph, so no sibling reflows. Continuous progress never animates `width`. |
| D | Canvas | The row in the downloads list reads "Saved to Photos · 23 MB", with Share where its × was (7.1) |
| D + 140 | Check | 24 pt path, stroke 3, round caps, drawn with `strokeDashoffset` from 1 → 0 (220, `ease.enter`). Light: Volt check on ink. Dark: ink check on Volt. |
| D + 180 | Haptic | `success` |
| D + 180 | Disc | Scale 1 → 1.08 → 1 (`spring.pop`). The pop belongs to the disc: it eases out as the disc expands at D + 520. |
| D + 180 | Ring | One ring: 2 pt stroke in `accent.spark`, radius 30 → 48, opacity 0.6 → 0 over 420 ms (`ease.enter`). No particles, no sparks. |
| D + 180 | Screen reader | "Saved to Photos" |
| D + 520 | Check | Fades out (120) |
| D + 520 | Disc → capsule | Expands to the next primary's width (`spring.snappy`, clamped, so it never reaches past its frame or the Dock's edge) |
| D + 600 | Label | The primary of the done row (18, 21 or 22, section 6.1) fades in (120, `ease.enter`), and takes taps from here on |
| D + 860 | — | Settled. Under the 900 ms budget. |

**Batches.** The three phases are the same. The right label reads "2 of 4 saved". The caption reads "54.2 of 118 MB · 3.1 MB/s · 21 s left". Each item has its own row in the downloads list (7.1). Only the end of the batch gets the success haptic.

#### Cancel and Undo

| t | Element | Change |
|---|---|---|
| C | Haptic | `tap` |
| C | Download task | `pauseAsync()`. The bytes are kept. |
| C | Fill | Color → `progress.frozen` (160) and freezes. Left label: "Paused · 62%". The right label hides. |
| C | Canvas | The downloads list fades out (120) and the PostCard fades back in (220) |
| C | Undo bar | "Download canceled" with **Undo** enters (5 s; 8 s for a batch; 10 s with a screen reader) |
| C + 220 | Dock | The frozen Charge cross-fades (160) into the ready layout. The primary reads "Save video · 24 MB" again, and the Cancel × turns back into the QualityChip. |
| Undo | — | `start` haptic. `resumeAsync()`. The whole Charge fades in (160) at the paused value, without the seed, and continues. The canvas goes back to the list. |
| expiry, replacement or app backgrounded | — | The download is canceled for good and its partial file deleted. No visual change, because the Dock already shows ready. |

#### Errors appearing and recovering

**Resolve error.** E = error received.

| t | Element | Change |
|---|---|---|
| E | Skeleton | Fades out (120) |
| E + 60 | ErrorCard | Opacity 0 → 1 (220, `ease.enter`), translateY 12 → 0 (`spring.smooth`). No shake, ever. |
| E + 120 | Icon disc | Scale 0.6 → 1 (`spring.pop`) |
| E + 60 | Haptic | Per section 8 (none for neutral facts) |
| E | Primary | Spinner and label cross-fade to the error's action (120 / 160). Full width. |
| E + 200 | Screen reader | "{title}. {body}" |
| countdown | Rate limit | The 64 pt ring around the icon disc drains linearly over the remaining time. "Retry now · 0:24" updates every second, without animation. |

**Recovery.** Tapping Retry fades the ErrorCard out (120) and the skeleton in (160, after a 60 ms delay). The primary returns to "Finding post…".

**Transfer error.** F = failure received.

| t | Element | Change |
|---|---|---|
| F | Fill | Color → `progress.frozen` (220). Sheen fades (120). Left label: "Stopped at 62%". The right label stays. |
| F | Notice | Danger or warning notice expands above the input (`spring.smooth`). When bytes were kept, it includes a 4 pt mini bar showing them (section 6.3). |
| F | Haptic | `error`, or `warning` for conditions the user can fix |
| F + 700 | Fill → primary | The frozen Charge cross-fades (160) into the error's primary ("Retry", "Save in 480p", "Allow access", "Share instead"). The Cancel × becomes a dismiss ×. |

**Offline mid-download** is a pause, not a failure.
- The download task is paused with `pauseAsync()`. The fill turns `progress.frozen` (220). The right label reads "Waiting for connection…". The `warning` haptic plays once.
- The `warning` notice has the title "You're offline" and the body "Your download continues when you're back" (row 17).
- On reconnect: `resumeAsync()`. The fill returns to `accent.fill` (220) and continues. No haptic.

#### Sheets

- Presentation and dismissal are native.
- Sheet content has no entrance animation of its own, so it never animates twice. Rows are ready on the first frame.
- Inside the quality sheet, picking a row moves the check mark (cross-fade 120) and fires the `select` haptic. For one video the sheet closes 200 ms later; for a batch it stays open.

#### The downloads list

| Event | Motion |
|---|---|
| The list takes the canvas | It fades in as one (220, `ease.enter`) while the old content fades out (120). Its rows play no entrance of their own. |
| A row comes back (Undo of a removal) | `FadeIn.duration(220)`. Siblings reflow with `LinearTransition` (`spring.smooth`). The web preview only fades. |
| Remove, Clear, Cancel on a row | `FadeOut.duration(120)`. Siblings close the gap (`LinearTransition`, `spring.smooth`). The Undo bar enters. |
| Swipe left on a finished row | `ReanimatedSwipeable` with `renderRightActions`, `friction={1.5}`, `rightThreshold={48}`, `overshootRight={false}`. It uncovers a 96 pt "Remove" panel in `status.danger`. Past the threshold it opens, and opening removes the row. |
| A row's state changes | The new state line fades in (160). Progress moves its bar and figure in place. |
| The History below it (7.1) | The same: rows, and days without any left, fade in and out, and what stays closes the gap. |

#### Toast and Undo bar (signature moment 3)

| Event | Motion |
|---|---|
| Enter | translateY 24 → 0 (`spring.snappy`), opacity 0 → 1 (160) |
| Countdown | The 2 pt line drains right to left (`scaleX` 1 → 0 with the origin at the left edge, linear) over the duration |
| Press and hold, or keyboard focus on its action | Countdown pauses, then resumes from where it stopped. React Native reports no screen-reader focus (6.21). |
| Undo | `tap` haptic (`start` for the Undo of a cancel). The content cross-fades (120) to "Restored", which holds 1200 ms with no line, then exits. |
| Exit | Opacity → 0 (160, `ease.exit`), translateY 0 → 12. A swipe dismisses and commits: 64 pt sideways, 32 pt down, or faster than 700 pt/s. |
| Replaced | The old toast exits (120) and commits; as it leaves it takes no touch or screen-reader focus. The new one enters. |

#### Offline status

| Event | Motion |
|---|---|
| Offline | The pill in the Save header (6.22) fades in (160) while it scales 0.8 → 1 (`ease.enter`). Nothing below it moves. |
| Back online | "Offline" cross-fades (120) into "Back online" and the width follows (`spring.snappy`). It holds 1500, then leaves: scale 0.8 and a fade (120, `ease.exit`). |

### 4.4 Rules

1. **Scheduling.** Haptics and announcements never wait for a worklet. The save flow (`src/features/save/use-save-flow.ts`) plays them with timers at the offsets above, and the ErrorCard times its own announcement.
2. **Interruption.** A new state replaces the running choreography and animates from the current values. Nothing waits for an animation to finish.
3. **Text swaps** cross-fade two absolutely positioned text layers. A text whose only change is its numbers updates in place. Font size is never animated.
4. **Shared clocks.**
   - One shimmer value per skeleton (`SkeletonGroup`) drives all its blocks: `withRepeat(withTiming(1, { duration: 1200, easing: Easing.linear }), -1)`.
   - One sheen clock per Charge, advanced once a frame.
5. **Glass.** Never animate the opacity of a `GlassView` or its ancestors (section 3.6).
6. **Entrances.** A view with an `entering` animation is an `EnteringView` (`src/ui/entering-view.tsx`), never an `Animated.View`; the lint checks it. On Android, Reanimated mounts such a view with opacity 0 and loses the last step of its animation when React updates the screen in the moment it ends. On a busy phone a short fade has hardly any other step, and the view would stay invisible. When the entrance is over, `EnteringView` sets the end state through React as well.

### 4.5 Reduce Motion

Read from the `useA11y` store (12.4): `motionReduced` is Reduce Motion or, on iOS, `prefersCrossFadeTransitions()`. Never from Reanimated's `useReducedMotion()`, which is read once and doesn't update. `AppThemeProvider` renders `<ReducedMotionConfig mode={motionReduced ? ReduceMotion.Always : ReduceMotion.Never} />`, so every animation left on the default `ReduceMotion.System` tracks the store live. Fallback animations below pass `reduceMotion: ReduceMotion.Never`, so they still run as short fades instead of jumping.

| Motion | Default | With Reduce Motion |
|---|---|---|
| Press feedback | Scale 0.97 | Background color only |
| Link Lift | Rises and fades | Fade 150 |
| Skeleton | Shimmer | Static `skeleton.base` |
| Height and width morphs | Springs | Instant layout; content cross-fades 150 |
| Charge progress, countdown line, rate-limit ring | Animated | **Kept** (they carry information) |
| Sheen, spinners | On | Off. Spinners become a static `loader-circle` next to the text. |
| Charge start and Undo | Seed, or fade in 160 | Fade 150 |
| Done choreography | Collapse, draw, pop, ring, expand | One 200 ms cross-fade from the Charge to the next primary, without the disc, check or ring. The haptic stays. |
| Light on the Dock's outline (6.1) | Laps the outline | A still 1.5 pt outline, fading 150 |
| Glow behind the brand tile (7.1) | Breathes | Still |
| The tour (7.10) | Its steps slide, its pictures play | The steps fade 150, and each picture is at its end from the start |
| ErrorCard, notices | Translate and fade | Fade 150 |
| Downloads list: rows in and out | Fade and spring reflow | Fade 150, instant reflow |
| Toast, offline status | Translate or scale, and fade | Fade 150 |
| Sheets, menus | Native | Native (the system handles it) |

---

## 5. Haptics

All haptics go through `src/core/haptics.ts`. They are always on: the app has no haptics setting, and web has no haptics. The module maps each semantic word to a platform call. Never call expo-haptics directly from UI code (14.7). Its words are `tap`, `select`, `toggle`, `detected`, `start`, `success`, `warning` and `error`.

| Word | iOS | Android API 34+ | Android API 30–33 | Android API 24–29 |
|---|---|---|---|---|
| `tap` | `impactAsync(ImpactFeedbackStyle.Light)` | `Virtual_Key` | `Virtual_Key` | `Virtual_Key` |
| `select` | `selectionAsync()` | `Segment_Tick` | `Clock_Tick` | `Clock_Tick` |
| `toggle` | `selectionAsync()` | `Toggle_On` | `Virtual_Key` | `Virtual_Key` |
| `detected` | `impactAsync(ImpactFeedbackStyle.Soft)` | `Clock_Tick` | `Clock_Tick` | `Clock_Tick` |
| `start` | `impactAsync(ImpactFeedbackStyle.Medium)` | `Context_Click` | `Context_Click` | `Context_Click` |
| `success` | `notificationAsync(NotificationFeedbackType.Success)` | `Confirm` | `Confirm` | `notificationAsync(NotificationFeedbackType.Success)` |
| `warning` | `notificationAsync(NotificationFeedbackType.Warning)` | `Long_Press` | `Long_Press` | `Long_Press` |
| `error` | `notificationAsync(NotificationFeedbackType.Error)` | `Reject` | `Reject` | `notificationAsync(NotificationFeedbackType.Error)` |

- A bare name in the Android columns means `performAndroidHapticsAsync(AndroidHaptics.<name>)`. expo-haptics rejects an effect the running version doesn't have: `Confirm` and `Reject` need API 30, and `Segment_Tick` and `Toggle_On` need API 34. The module picks by `Platform.Version`.
- On API 24–29, `success` and `error` call `notificationAsync()`, which plays a short vibration pattern through Android's `Vibrator`. It needs the `VIBRATE` permission that expo-haptics declares (11.5).
- `toggle` is for a switch, turned on or off. The app has no switch, so nothing plays it.

**Event map**

| Event | Word |
|---|---|
| Link detected (paste, share, Paste link, valid typed link on Find post) | `detected` |
| Post ready | `select`, unless the post came from the cache (rule below) |
| Save pressed, Undo of a cancel, Retry of a transfer, Save on a row that is ready to save | `start` |
| All items saved (single or batch end) | `success` |
| Partial batch, offline (resolve or pause), rate limited, storage full, permission denied | `warning` |
| Transfer failed (`download_failed`, `save_failed`), `x_changed`, `network`, `unknown` | `error` |
| Neutral resolve facts (`not_found`, `unavailable`, `no_media`, `unsupported_x_link`) | none |
| Inline hints (`invalid_link`, `not_x_link`, near-misses), typing | none |
| Item toggled, quality picked | `select` |
| Cancel pressed, Undo pressed (except the Undo of a cancel, which plays `start`), any toast action, Retry on a resolve error, a notice's × | `tap` |
| Copy link, Copy text | `tap` |
| How it works (6.30), and Next, Skip and Get started in the tour (7.10) | `tap` |
| Remove and Clear in the downloads list and the History | `tap` (the Undo bar is the feedback) |
| A row of the History opens its post | `detected`, from the Save flow, as for a link |
| Show more (7.1), Privacy policy (7.10) | `tap` |
| Sheet open and close, native menus, the share sheet | none (system) |

**Never more than one haptic per 150 ms.** The module has no gate. The save flow keeps the rule: it drops a word that comes within 150 ms of its last one.
- **Post ready from the cache.** A cached post (9.3) is ready in the same frame as the paste, so only `detected` plays.
- **Undo of a cancel** plays `start` alone, never `start` and `tap`.
- `success` and `error` always play.

---

## 6. Components

Each component lists its anatomy, dimensions, states and accessibility. Shared rules, unless a component says otherwise:

| State | Look |
|---|---|
| Pressed | A control with a fill swaps to its pressed fill, and on iOS scales to 0.97 (`spring.press`). One without a fill dims to 0.6. Android adds a ripple with `foreground: true`. |
| Focused (keyboard, switch control) | 2 pt `focus.ring` outline with a 2 pt gap, matching the shape's radius |
| Disabled | `bg.disabled` fill and `text.disabled` label. Icon buttons at 0.38 opacity. No press effect. Screen readers hear it (`aria-disabled`). |
| Loading | A `loader-circle` of the icon's size turns in the icon's place (800 ms per turn, linear). The loading label replaces the label. Presses are ignored. Screen readers hear it (`aria-busy`). |
| Error | Defined per component |

UI primitives live in `src/ui/`. Feature components live in `src/features/<feature>/components/` (section 15.1).

### 6.1 SaveDock

The Save screen's control center.

```
╭─ Dock · radius 40 · padding 16 · gap 8 · material (3.6) · lift ──╮
│ ╭ NoticeRow (optional) · min 44, or 56 with two lines · r24 ──╮ │
│ │ {icon}  Copied a link? Tap Paste.                       (×) │ │
│ ╰─────────────────────────────────────────────────────────────╯ │
│ ╭ SmartInput · 56 · r24 ──────────────────────────────────────╮ │
│ │   Paste an X link                                           │ │
│ ╰─────────────────────────────────────────────────────────────╯ │
│   Caption · 18 while it shows: Best quality · Saves to Photos   │
│ ╭ Primary · flex × 60 ──────────────────────────╮ ╭ Side 56 ╮   │
│ │  {arrow-down-to-line}  Save video · 24 MB     │ │  1080p  │   │
│ ╰───────────────────────────────────────────────╯ ╰─────────╯   │
╰─ Rim: hairline, and the moving border's light ───────────────────╯
```

**Geometry**

- **Width.** `min(windowWidth − 24, 560)`, centered. On the 393 pt reference phone the Dock is 369 wide and its inner width is 337.
- **Height.**
  - 164 at rest, with no notice and no caption: 16 + 56 + 16 + 60 + 16.
  - 182 with a caption: 16 + 56 + 8 + 18 + 8 + 60 + 16. The caption row is 18 pt while it shows and collapses without one, so the field and the primary sit 16 pt apart.
  - A one-line notice adds 52 (44 + 8), a two-line one 64 (56 + 8).
  - Height changes animate upward (`LinearTransition`, `spring.smooth`). The bottom edge never moves.
- **Action row.** The primary is 60 tall and takes the remaining width. Side buttons are 56 × 56, centered on it, with an 8 pt gap. Primary widths on the reference phone: 337 (no side buttons), 273 (one), 209 (two).
- **Primary.** Its label is `title3` 700 beside a 22 pt icon, with an 8 pt gap and 20 pt of padding at the sides. The label never truncates: the size goes first, then the label wraps and the button grows (10.3).
- **Side buttons.** 56 pt circles in `bg.field` (6.5) with a 24 pt icon at stroke 1.75 in `text.primary`: Cancel and Dismiss `x`, Share `share` on iOS and `share-2` on Android. The QualityChip (6.6) uses the same slot.
- **Caption row.** Left-aligned, never centered. Its text starts 20 pt from the Dock's inner edge, in line with the input's text. A hint puts a 16 pt icon there and starts the text 6 pt after it.
- **Font scale ≥ 1.3.** Side buttons move to a second row, right-aligned under the primary. The Dock grows by 64.
- **Position.** It is the last child of the Save screen's safe-area column. `dockBottomSpace()` (`src/features/save/screen/edges.ts`) says how far it rests above the window's bottom edge:
  - Android: 12 above the whole navigation bar, so it never covers the bar's buttons.
  - iOS: 10 into the home indicator's inset, so 24 above the edge on a phone with a 34 pt inset, and 12 on a phone without a home indicator.
- **Keyboard.**
  - The Dock is wrapped in `DockKeyboardView` (section 14.1), built on `useReanimatedKeyboardAnimation()` from react-native-keyboard-controller. `KeyboardStickyView` is not used: it has no clamp.
  - At rest, it measures D, the distance from the Dock's bottom edge to the window's bottom (`measureInWindow` on its untransformed outer view, in `onLayout` and on every window size change).
  - With a keyboard of height K, `translateY = min(0, −K + (D − 8))`: the Dock rides the keyboard frame for frame, settles 8 pt above it, and never drops below its rest position.
  - Up there it takes touches as it does at rest: the view that holds it reaches 800 above it (14.1).
  - QA checks the 8 pt gap on both platforms (section 16.4).
- **Accessibility.**
  - The container has `accessibilityRole="toolbar"` and label "Save controls".
  - Focus order: notice → input → caption (only when it carries a hint or error) → primary → side buttons.
  - VoiceOver's Magic Tap, anywhere on the Save screen, runs the current primary action. It does nothing while the primary is the iOS Paste control (the system must own that tap), the Charge, or a disabled or loading button. `MagicTapView` (`src/ui/a11y/magic-tap-view.tsx`) goes around the screen for it, because a plain View's `onMagicTap` never runs in React Native 0.88.

**Look and moving border**

- **Hero.** The Dock is the screen's hero, above the downloads list. Light lifts it with `elevation.e3`, deeper than the cards' e1. Dark casts no shadows (3.5), so it glows instead: Volt at 12%, blurred 28 around the card (`dockLift()`).
- **Rim.** A calm hairline on the card's edge: Ink at 8% in light, Volt at 16% in dark. None with Increase Contrast, where the surface draws its `line.border` outline. The rim and its light are drawn under the Dock's content, because iOS can refuse a tap on its Paste control when something lies over it.
- **Moving border.** While it runs, a light laps the card's rounded outline clockwise, once every 3.6 s at a constant speed, over the hairline. It is a 2 pt stroke inset 1 pt, so it follows the card's corners exactly: a bright head 3.5% of the outline long (`accent.text` in light, `accent.spark` in dark) and a tail that fades out 29% behind it in seven even steps. The tail is Volt; in light it deepens toward the head (up to 60% of the way to `accent.text`), so it reads on white. It is drawn as stacked react-native-svg dashes whose `strokeDashoffset` Reanimated moves on the UI thread. It fades in over 360 ms and out over 160, and keeps its place on the lap.
- **When it runs.** Only while the primary is Paste link (or the iOS Paste control) or Save, ready to tap, and for three laps: then it fades out, until the Dock offers something anew or the screen comes back to the front. It rests for every other primary (the Charge, Find post, Copy text, an error's action), during every Dock moment (the done morph, a cancel's or error's hold), behind the quality sheet, during the tour, and while the app is in the background. When the card's height changes, the light steps out and comes back on the new outline once the reflow settles.
- **Reduce Motion.** No light: a still 1.5 pt outline (`accent.text` in light, Volt at 70% in dark) in the same states.
- **Accessibility.** Decorative: hidden from screen readers, and touches pass through.

**Contract: Dock contents per state.** This is the unit-test oracle for `dockModel()`. "Photos" reads "Gallery" on Android. The numbers 8, 13, 19 and 20 are not used.

| # | State | Notice row | Input | Caption | Primary | Side slot |
|---|---|---|---|---|---|---|
| 1 | `idle`, iOS, `hasUrlAsync()` true and not dismissed | `nudge`: "Copied a link? Tap Paste." with × | Empty. Placeholder "Paste an X link" | — | System Paste control (`ClipboardPasteButton`) | — |
| 2 | `idle`, iOS, otherwise | — | Same | — | System Paste control (iOS dims it when nothing can be pasted). Without the control: `clipboard-paste` **Paste link** | — |
| 3 | `idle`, Android, an X post link on the clipboard that wasn't offered before | `suggestion`: eyebrow "COPIED LINK", the middle-truncated link, × "Not now" | Same | "Tap Paste link to check this post" | `clipboard-paste` **Paste link** (uses the text already read; no second read) | — |
| 4 | `idle`, Android, otherwise | — | Same | — | `clipboard-paste` **Paste link** (reads the clipboard on tap) | — |
| 5 | `typing` | — | The text as typed, with the clear × once there is some | A near-miss hint (6.2), otherwise none | `search` **Find post** (disabled while empty) | — |
| 6 | `resolving` | — | Link Lift (blurred) or text (focused). × cancels. | "Finding post…" → 4 s "Still looking…" → 7 s "Slow connection. Still trying…" | Loading: "Finding post…" ("Opening link…" while a short link is followed) | — |
| 7 | `ready`, one video | — | Same, but × clears | "Best quality · Saves to Photos" ("Data saver · …" or "720p · …" for another choice) | `arrow-down-to-line` **Save video · 24 MB** | QualityChip "1080p" |
| 9 | `ready`, one GIF | — | Same as 7 | "Saves to Photos as a looping video" | **Save GIF** (plus " · 3.1 MB" when the size is known) | — |
| 10 | `ready`, one photo | — | Same as 7 | "Full size · Saves to Photos" | **Save photo** (plus " · 2.4 MB" when the size is known) | — |
| 11 | `ready`, several items | — | Same as 7 | "4 of 4 selected · 118 MB". With no size known (photos rarely have one): "1 of 2 selected". From a `/video/2` link: "1 of 4 selected · from your link" | **Save 4 videos · 118 MB** (label rules in section 10.3) | QualityChip "Best", "Saver" or "Mixed" (only when a video is selected) |
| 12 | `ready`, several items, none selected | — | Same as 7 | "Tap items to choose what to save" | Disabled **Select items to save** | QualityChip "Best" or "Saver" (only when the post has a video) |
| 14 | `active.downloading` | — | Empty. Placeholder "Paste the next link" | "2.1 MB/s · 5 s left", once a speed is known. A batch: "54.2 of 118 MB · 3.1 MB/s · 21 s left". While it waits its turn: "Another save is still running" | The Charge | Cancel × |
| 15 | `active.downloading`, stalled | — | Same as 14 | "14.9 of 24.0 MB · waiting" | The Charge, stalled ("Waiting for the file…") | Cancel × |
| 16 | `active.saving` | — | Same as 14 | "24.0 MB downloaded" | The Charge: "Saving to Photos…" | Cancel ×, disabled |
| 17 | `active.paused`, offline | `warning` with `wifi-off`: title "You're offline", body "Your download continues when you're back" | Same as 14 | "Paused at 62% · 14.9 of 24.0 MB" | The Charge, frozen ("Waiting for connection…") | Cancel × |
| 18 | `done` | — | Same as 14 | — | The same as in `idle`: the Paste control, or **Paste link** | — |
| 21 | `done` after a share, Android, no other transfer running | — | Same as 14 | — | **Back to X** | — |
| 22 | `done` after a share, Android, another transfer running | — | Same as 14 | "Another save is still running" | **Paste link** | — |
| 23 | `failedResolve` | — | The link as text, with ×. Empty when the shared text had no link | Per section 8 (e.g. "Retrying in 24 s") | The error's primary (section 8) | — |
| 24 | `failedTransfer` | `danger` or `warning` (section 8), with the bytes-kept mini bar when some were kept | Same as 7 | — | The error's primary | Dismiss ×. Share before it when Photos refused a file that is kept (8.7) |
| 25 | `partial` | `warning`: "Saved 3 of 4 · 1 couldn't download" | Same as 7 | — | `rotate-ccw` **Retry 1 item** | Dismiss × (keeps the 3 saves and goes to `done`) |
| 26 | `ready`, a post of text only | — | Same as 7 | "Text only · Copies to your clipboard" | `copy` **Copy text** | Share (shares the text) |

- At rest there is no caption: the placeholder and the primary say enough. Rows 1, 2, 4 and 18 show one only after Paste link found nothing it can use: "No X link on your clipboard", "Couldn't read the clipboard", or the near-miss hint for what was there (6.2).
- What was saved, and its Share, are on the canvas (7.1), so `done` shows no notice and no side button.

**The iOS Paste control as primary (rows 1, 2 and 18)**

```tsx
<ClipboardPasteButton
  acceptedContentTypes={['url', 'plain-text']}
  displayMode="iconAndLabel"
  cornerStyle="capsule"
  backgroundColor={theme.colors.accent.fill}
  foregroundColor={theme.colors.accent.on}
  style={{ width: dockInnerWidth, height: 60 }}
  onPress={(data) => data.type === 'text' && onPaste(data.text)}
/>
```

- Render it only when `Clipboard.isPasteButtonAvailable` is true (iOS 16 and later). Otherwise, as in the web preview, fall back to our own **Paste link** button, which calls `Clipboard.getStringAsync()` on tap.
- The style must carry an explicit width and height (≥ 44; ours is the primary's 60). Never set `backgroundColor`, `borderRadius` or `color` in the style; colors and corners go through the props above.
- The label "Paste" and the icon belong to the system and can't be changed.
- Under Increase Contrast, keep the same props: Ink and Volt fills already exceed 14:1.

### 6.2 SmartInput

- **Box.** Minimum height 56 (it grows with font scale), radius 24, `bg.field`. Padding 20 left, 6 right: the text starts 20 in, in line with the caption. No leading icon.
- **Text.**
  - Font: `body` in `text.primary`.
  - Placeholder: `text.tertiary`.
  - Caret and selection: `accent.fill`. On Android, `selectionColor` uses `accent.fill` at 40% for the highlight and `cursorColor` uses `accent.fill`.
- **Keyboard.**
  - `keyboardType="url"`, `inputMode="url"`, `textContentType="URL"`.
  - `autoCapitalize="none"`, `autoCorrect={false}`, `spellCheck={false}`, `autoComplete="off"`.
  - `returnKeyType="go"`, `enterKeyHint="go"`, `submitBehavior="blurAndSubmit"`.
- **Clear button.** Shown whenever there is text: a 28 pt `bg.pressed` circle with a 16 pt `x` in `text.secondary`, inside a 44 × 44 hit area. During `resolving` it also cancels the request.
- **Link Lift (blurred, post detected).** Two lines cover the raw text (TextInput can't truncate in the middle), with 8 pt above and below. They fit the field's 56 pt, and make the box taller when the text is large:
  - Line 1: "Post by @nasa" in `caption` 600, `text.primary`. A `/i/status/` link or a short link shows "X post" until the post is found.
  - Line 2: the normalized link (`x.com/nasa/status/1867…4512`) in `footnote`, `text.secondary`, with `numberOfLines={1}` and `ellipsizeMode="middle"`.
  - The field keeps its own text under it, for screen readers and so a tap still lands there. That text is drawn in `UNSEEN_TEXT` (`src/ui/color.ts`): alpha 0, but not the number 0, which React Native on Android takes for "no color" and draws black. Android's high contrast text would draw any other alpha solid. In dark mode it's `UNSEEN_TEXT_ON_DARK`, because Android 16 also puts a box behind a field's characters that contrasts with their color.
  - Focusing the input shows the real text again.

| State | Look |
|---|---|
| Default | `bg.field`, no outline. High Contrast: a 1 pt `line.border` outline. |
| Focused | 1.5 pt `accent.fill` outline (`dur.fast`). High Contrast: 1.5 pt `focus.ring`. |
| A link to a post | No caption. Find post is ready. |
| Near-miss or other site | Caption in `text.secondary` with a 16 pt `info` icon: "That's a profile, not a post", "X Downloader can't open {site} links" (copy in section 10.2). No haptic. |
| Invalid after Find post or Go, or pasted | 1.5 pt `status.warning` outline. Caption "Paste a link to a post on X". No shake, no haptic. |
| Disabled | Never. The input always accepts a new link. |

**Behavior**

- Detection runs synchronously on every change. `parseInput` is pure and takes under 1 ms, well inside the 16 ms budget.
- **Paste heuristic.** A single change that adds 8 or more characters, or adds a newline, counts as a paste. A pasted post auto-resolves. Typed text waits for Find post or Go. Pasted text without a link to a post stays in the field, with its hint.
- Text that isn't a link gets no hint while it is typed, only once it is submitted.
- Pasting through the system edit menu is user-initiated, so iOS shows no paste alert.

**Accessibility**

- Label "X post link", hint "Paste or type a link to a post on X", value = the text. The Link Lift is hidden from screen readers.
- `announce()` (12.2) says the caption's hint when it appears or changes, at most once every 500 ms.
- The clear button is labeled "Clear link". During `resolving` it reads "Cancel".

### 6.3 NoticeRow, ClipboardSuggestion and the paste nudge

One row component with five variants. It sits at the top of the Dock.

- **Anatomy.** `[icon 20] [title (callout 600) / optional body (footnote, text.secondary)] [×]`.
- **Text colors.** The title is always `text.primary` and the body always `text.secondary`, in every variant. The tone shows only in the container and the icon.
- **Size.** Minimum 44 (title only) or 56 (two lines). Radius 24. Padding 14 left, and 6 right when there's a × (14 otherwise). 10 pt between icon and text.
- **Trailing.** A 36 pt × IconButton (44 hit area), or nothing. The row itself is never a button.
- **Mini bar (transfer errors only).** A 4 pt `ProgressBar` along the inner bottom edge, inset 14, showing the bytes kept (for example 62%), in `progress.frozen` on `progress.track`. This is how a failed transfer shows that nothing was lost.

| Variant | Background | Icon | Content | Trailing |
|---|---|---|---|---|
| `nudge` (iOS) | `accent.soft` | `clipboard-paste`, `text.primary` | "Copied a link? Tap Paste." | × "Dismiss suggestion": quiet until something new is copied |
| `suggestion` (Android) | `bg.field` | `clipboard-paste`, `text.secondary` | Eyebrow "COPIED LINK" (`micro`, `text.tertiary`) above the middle-truncated link (`footnote` 600, `text.primary`) | × "Not now" |
| `success` | `status.successContainer` | `circle-check`, `status.success` | No Dock row shows it today: a finished save shows on the canvas (7.1) | — |
| `warning` | `status.warningContainer` | Per section 8, `status.warning` | "Saved 3 of 4 · 1 couldn't download" | — |
| `danger` | `status.dangerContainer` | Per section 8, `status.danger` | "Download stopped at 62%" / "The connection dropped." | — |

**Clipboard rules**

| | iOS | Android |
|---|---|---|
| What the app may check | `Clipboard.hasUrlAsync()` only. It never reads the content, so the paste alert never appears. Runs 300 ms after Save's first layout and after AppState `active`, and at once when the clipboard changes while the app is active (11.4). | `hasStringAsync()` → `getStringAsync()` (first 4000 characters) → `linkFromText()`. Runs 300 ms after Save's first layout, after the window gains focus, and after the quality sheet closes, and only while Save is in front (11.4). |
| What it offers | The `nudge` notice, only when a URL is present and not dismissed | The `suggestion` notice, only for an X post link not offered before. The app remembers the last 50 links it offered or opened, on the phone (`xvideo.clipboard`). |
| What a tap does | The system Paste control reads the clipboard with no alert. The text goes through the paste path (auto-resolve). | **Paste link** reuses the text already read, then resolves. Two taps to Save, no auto-resolve, no network before the tap. |
| Dismissal | × holds until a check finds a link where the last one found none, or the clipboard changes while the app is active (`addClipboardListener`). expo-clipboard doesn't expose `UIPasteboard.changeCount`, so a link copied over another one in a different app looks the same as the first. | × "Not now" hides it. The link was remembered when it was offered, so it isn't offered again. |
| Links copied in the app | Copy link and Copy text don't bring the nudge back. | A link they copy is remembered, so it is never offered. |
| Disclosure | — | Android 12 and later show a system toast ("X Downloader pasted from your clipboard") when the app reads a clip another app copied: once per copied clip, not on every check. `hasStringAsync()` shows none (11.4). |

The check is always on: the app has no setting for it. The web preview never checks by itself.

**Behavior.** A notice appears with height 0 → measured (`spring.smooth`) and its content fades in (160 after a 60 ms delay). It leaves in reverse (`ease.exit`). The Dock shows one notice at a time, and its state decides which. `nudge` and `suggestion` step aside while the input has focus.

**Accessibility**

- The icon, title and body read as one text element. The × is its own button, labeled "Dismiss suggestion" or "Not now".
- `success`, `warning` and `danger` notices are announced once through `announce()` (12.2) as "{title}. {body}", and only while Save is in front.

### 6.4 Buttons

| Size | Height | Horizontal padding | Label | Icon | Gap | Used in |
|---|---|---|---|---|---|---|
| M | 48 | 18 | `callout` 600 | 20 | 8 | The ErrorCard's action (6.18), the crash screens (7.7) |
| S | 36 (44 hit area) | 14 | `subhead` 600 | 16 | 6 | The sensitive cover's **Show** (6.9), the header's **How it works** (6.30), the list's **Clear** and **Show more** (7.1), the tour's **Skip** and **Privacy policy** (7.10) |

All buttons are pills (`radius.pill`). Width hugs the content, with a minimum of 120 (M) or 88 (S). Heights grow with font scale (section 3.2). The Dock's primary has a size of its own (6.1), and so has the tour's button, which is as large (7.10).

| Variant | Background | Label | Pressed | Rules |
|---|---|---|---|---|
| Primary | `accent.fill` | `accent.on` | `accent.pressed` | One per region |
| Secondary | `bg.field` (High Contrast adds a 1 pt `line.border` outline). Directly on `bg.canvas`: `bg.surface` with `elevation.e1` (3.1.5). | `text.primary` | `bg.pressed` | Side actions. On media: `rgba(255,255,255,0.18)`, 0.28 while pressed, with a white label. |
| Tertiary (text) | none | `text.primary` 600. `text.secondary` for a quiet one, there for those who look for it: **How it works** (6.30) | Opacity 0.6 | 44 × 44 minimum hit area. Optional trailing `arrow-up-right` 16. |

- **Android ripple:**
  - On ink: `rgba(255,255,255,0.16)`.
  - On Volt: `rgba(11,12,15,0.12)`.
  - On `bg.field`: `rgba(11,12,15,0.10)` (light) / `rgba(255,255,255,0.10)` (dark).
- **Accessibility.** `accessibilityRole="button"`. The label is the visible text plus anything shown only visually: "Save video, 24 megabytes".
- **Long-press.** Long-pressing the Dock's Save opens the quality sheet (6.14) when a selected item is a video.

### 6.5 IconButton

| Size | Visual | Icon | Background | Used in |
|---|---|---|---|---|
| 56 | Circle | 24 | `bg.field` | Dock side buttons: Cancel, Share, Dismiss |
| 44 | Bare | 24 | none (pressed: a `bg.pressed` circle) | The sheet's close ×, the actions of the downloads list |
| 36 | Bare | 20 | none | Notice dismiss, the glyph of **How it works** (6.30). 44 hit area via `hitSlop` |

- **States.** Pressed (background, or 0.6 opacity for the 36). Disabled (0.38). Focused (ring).
- **Label.** Required. No tooltips.
- **Android.** A borderless ripple with radius = size / 2.

### 6.6 QualityChip

- A 56 × 56 circle in `bg.field`. Text `numeric.m` in `text.primary`: "1080p", "720p", "2160p", or "Best" / "Saver" / "Mixed" for several items. A Data saver choice adds a 6 pt `accent.text` dot above the text.
- "Saver" shows only when it changes something. When none of the selected videos has a smaller file, the chip says "Best".
- Tapping opens the quality sheet (6.14).
- Hidden for GIFs, photos and text-only posts, and during transfers. During a transfer, its slot holds Cancel.
- With `accessibilityShowsLargeContentViewer`, iOS shows the value in the Large Content Viewer when a user with large text long-presses it.
- **Accessibility.** Label "Quality: 1080p". Hint "Opens quality options".

### 6.7 PostCard

```
╭─ radius 26 · padding 12 · bg.surface · e1 ─────────────────────────╮
│ (avatar 40)  NASA (●✓)                                      [•••] │  40
│              @nasa · 2h                                           │
│                                                                   │  10
│ Replying to @esa                                  (optional)      │
│ Liftoff! Watch the full launch from pad 39A, including the        │  postText,
│ booster landing at the end … more                                 │  3 lines
│                                                                   │  10
│ ╭───────────────────────────────────────────────────────────────╮ │
│ │                    MEDIA (hero, grid or list)                 │ │  radius 14
│ ╰───────────────────────────────────────────────────────────────╯ │
│ {heart} 33.7K   {message-circle} 1.2K   · Mar 3                    │  18, optional
╰───────────────────────────────────────────────────────────────────╯
```

- **Avatar.** 40 pt. A circle for people; radius 10 for organizations (`avatarShape: 'square'`). expo-image with a `bg.field` placeholder. Avatars load only from `pbs.twimg.com`; `avatarUrl` is undefined for anything else (`src/engine/media.ts`), and then the monogram of 9.8 shows instead, with nothing requested.
- **Name.** `name` role, one line, then a 16 pt VerificationBadge after a 4 pt gap.
- **Handle and time.** `footnote` in `text.secondary`: "@nasa · 2h". Relative time: "now" (under 1 min), "5m", "2h" (under 24 h), "Mar 3" (this year), "Mar 3, 2024".
- **`•••` menu.** A 44 pt trigger with `ellipsis` 20 in `text.secondary`, using `MenuView` from `@expo/ui/community/menu`.
  - Items: Open in X, Copy link, Copy text, Share link, Share text. iOS shows them in title case ("Open in X", "Copy Link", "Copy Text", "Share Link", "Share Text"), as iOS menus do (10.1).
  - iOS SF Symbols: `arrow.up.right.square`, `link`, `doc.on.doc`, `square.and.arrow.up`, `text.bubble`.
  - Android items are text-only.
  - The keyboard goes down first (11.3). Copy text and Share text do nothing for a post without text.
  - A copy plays `tap` and shows "Link copied" or "Text copied", except on Android 13 and later, which confirms every copy itself (11.4).
- **Text.**
  - `postText` in `text.primary`, `numberOfLines` from the fit level below (3 at level 1, or 6 at font scale ≥ 1.5). When it is cut, "more" in `text.primary` 600 ends the last line, after a 24 pt fade and a 4 pt gap: at its right end, or at its left end in a right-to-left text (its first letter decides). Tapping expands it (`LinearTransition`, `spring.smooth`); the canvas may then scroll.
  - A post of text only shows all of its text. It has no "more", and the canvas scrolls when it's long. A post with a link card or a poll opens the same way when it has text (8.5).
  - **Mentions, hashtags, cashtags and links render in `text.primary`, like the rest of the text.** Nothing in the post text is tappable: nothing should pull the user away from saving.
  - If there is no text, the block and its gap disappear.
- **Stats row.**
  - Shows likes, replies and the absolute date: `numeric.m` in `text.tertiary`, with 14 pt icons, 12 pt apart.
  - The date shows only while the header's time is relative ("now", "5m", "2h"), which doesn't name the day. From 24 h old the header shows the date itself ("@SpaceX · Dec 7, 2023"), so the row leaves it out and the date never shows twice (`statsShowDate`).
  - Never shows reposts or views, even when present.
  - A missing value is omitted. If no stats are available, only the date shows, while it shows at all. With nothing left, the row and its gap disappear, and the fit ladder counts no stats row.
  - The row wraps at font scale ≥ 1.5.
- **Gaps.** Padding 12. Header 40, then 10 to the text, 10 from the text to the media, 10 from the media to the stats row, then 12. A post of text only has one 10 between its text and the stats row. "Replying to" adds its height plus 8.
  - The 12 is measured from the card's outer edge in every theme. Dark mode's e1 is a 1 pt edge (3.5), which takes layout room, so the padding inside it is 11 (`cardInset`). The chrome below, the first-frame media width and the skeleton (6.23) are then the same in light and dark.
- **Fit ladder.** The card shows only while the user chooses what to save, and it fits the canvas without scrolling. Its level comes from the canvas height at R (ready, 4.3), and follows that height while the post stays `ready`, because the Dock settles into its row then (`src/features/save/screen/fit.ts`).
  - V = the canvas viewport height. The canvas pads 8 on top and 16 at the bottom (7.1).
  - R0 = 64, room kept free under the card.
  - Budget B = V − 24 − R0. Chrome = the card's height without the media, at the level being tried.
  - Take the first level where B − chrome ≥ 190 (the hero's minimum, 6.9):
    1. Text at 3 lines (6 at font scale ≥ 1.5), "Replying to", stats row. Chrome 175 at font scale 1.0 for a post with text and stats.
    2. Text at 2 lines, everything else as level 1. Chrome 154.
    3. Text at 1 line. "Replying to" and the stats row hide. Chrome 105.
    4. Level 3, and the canvas scrolls; the hero takes 190.
  - Reference phone (393 × 852, with insets of 59 at the top and 34 at the bottom): V = 852 − 59 − 44 − 182 − 24 = 543, so B = 455: level 1 with a hero up to 280. A shorter canvas steps down: V = 492 gives level 1 with a hero up to 229, V = 448 level 2 up to 206, and V = 432 level 2 at 190.
  - A post of text only has no hero to make room for, so it stays at level 1.

**Accessibility**

- Header and text form one element: "NASA, verified, at nasa, 2 hours ago. {text}". `accessibilityLanguage` is set from `post.lang` when it's known.
- `•••` is labeled "More options for this post".
- Media is focused separately (6.9, 6.12).
- Stats read "33,700 likes, 1,200 replies, posted March 3" (`a11y.post.stats`). Without the date in the row, the clause goes too: "33,700 likes, 1,200 replies". The header's label already says the date.

### 6.8 VerificationBadge

- **Our own mark,** drawn with `react-native-svg` in a 16 × 16 box. It is not X's rosette, and it never uses lucide `badge-check`.
  - `<Circle cx="8" cy="8" r="8" fill={color} />`
  - `<Path d="M4.6 8.3 L6.9 10.5 L11.4 5.9" stroke={verified.check} strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" fill="none" />`
- **Colors.** `verified.blue` (blue and legacy), `verified.business`, `verified.government`.
- **Accessibility.** Appended to the name: "verified", "verified organization" or "government". These strings never use the word "account" (section 8.3).

### 6.9 MediaHero (one item)

- **Width.** Card width − 24.
- **Height.** The natural height is width / aspectRatio. Displayed height = `clamp(natural, 190, heroMax)`, where `heroMax = clamp(B − chrome, 190, 420)` with B and chrome from the PostCard fit ladder (6.7). The card then fits the canvas without scrolling.
- **Fit.**
  - If the natural height falls between 190 and heroMax, use `contentFit="cover"` at the exact aspect ratio.
  - If it misses that range by at most 8% (`HERO_CROP`), also use `cover`, cropped by that much. `contain` would leave strips of backdrop a few points thick, which read as a drawing fault. A 16:9 video is 189.6 tall on the 393 pt phone, 0.4 under the minimum.
  - Otherwise use `contentFit="contain"` over a backdrop: the same image with `blurRadius={24}`, scaled 1.2, under `media.transfer`.
- **Image settings:**
  - `source`: `thumbnail.medium` (falls back to large). It is up to 1200 px long, which is enough for a phone.
  - `placeholder`: `thumbnail.small`, with `placeholderContentFit` equal to the image's `contentFit`, so nothing jumps when the full image replaces it.
  - Thumbnails load only from `video.twimg.com` and `pbs.twimg.com`; the engine leaves a thumbnail empty (`''`) when X gave none there. An empty `source` or `placeholder` is left out, never passed to expo-image. With all three empty, the hero is `bg.field` at its usual height with the centered `film` or `image` 28 in `text.tertiary` (9.8), and the blurred backdrop is skipped.
  - `transition={{ duration: 150, skipOnCacheHit: 'all' }}`, `cachePolicy="memory-disk"`, `priority="high"`, `recyclingKey={media.key}`.
- **Overlays.** All sit over `media.gradient`.
  - **Type badge** (bottom-left, inset 10): height 22, radius 6, `media.badge`, padding 6.
    - Video: filled `play` 12 plus "1:27" (`numeric.s`, white).
    - GIF: "GIF" (`micro`, white).
    - Photo: no badge.
- **Sensitive cover**, for a post that X marks as sensitive while still giving its media (`post.sensitive`). Media that X withholds is an error instead (8.4).
  - The image is shown with `blurRadius={40}` (240 on iOS, which blurs the file before it makes it small) and without its placeholder, under `rgba(11,12,15,0.55)`.
  - A centered column holds `eye-off` 24 (white), "Sensitive content" (`headline`, white), "X marked this post as sensitive" (`footnote`, white at 80%), and an S secondary-on-media button **Show**.
  - Show fades the cover out (220).
  - Saving works without revealing. The label stays "Save video".
- **Interaction.** Not interactive apart from Show. The app plays nothing: the picture is a still.
- **Accessibility.**
  - `accessibilityRole="image"`, labeled "Video, 1 minute 27 seconds", "GIF" or "Photo".
  - The cover is one button: "Sensitive content. X marked this post as sensitive. Show". Its double tap runs Show: TalkBack's comes as the `activate` action, VoiceOver's as `onAccessibilityTap`.
  - `accessibilityIgnoresInvertColors` on all media.

### 6.10 MediaGrid (2–4 items)

W = inner card width; the gap g = 4. Tiles have radius 10. The grid container clips to radius 14, so the outer corners are 14 and the inner corners 10.

| Count | Layout | Height |
|---|---|---|
| 2 | Side by side, each `(W − g) / 2` wide | `min(heroMax, tileWidth × (all portrait ? 1.25 : 1.0))` |
| 3 | Left tile `round((W − g) × 0.6)` wide at full height; a right column of 2 stacked tiles, each `(H − g) / 2` | `H = min(heroMax, W × 0.75)` |
| 4 | 2 × 2 | `H = min(heroMax, W)`; each tile `(H − g) / 2` |

- Order matches the post: index 1 at top-left, then reading order.
- Tiles use `contentFit="cover"`.
- At font scale ≥ 1.5, or while a screen reader runs, a MediaList (6.13) replaces the grid.

### 6.12 MediaTile (grid item)

Overlays are inset 8.
- **Checkbox** (top-right): a 26 pt circle.
  - Selected: `accent.fill`, ringed with `media.selectedRing`, holding a 14 pt `check` (stroke 3) in `accent.on`.
  - Unselected: `rgba(11,12,15,0.30)` with `media.selectedRing`.
- **Type badge** (bottom-left): same as the hero's. It sits above the veil, which would wash its white text out in the light theme.

| State | Look | Interaction |
|---|---|---|
| Selected (default) | Checkbox filled | Tap anywhere toggles. `select` haptic. Checkbox pops 0.85 → 1. |
| Deselected | `overlay.tileVeil` over the image, empty checkbox | Tap toggles |
| Pressed | Scale 0.97 (iOS) or ripple (Android) | — |
| Unavailable | Veil, centered `image-off` 24 and "Unavailable" (`micro`), both in `text.primary`, no checkbox | Not selectable |

Tiles show no progress. From Save on, the downloads list shows how each item is doing (7.1).

**Accessibility**

- `accessibilityRole="checkbox"`, `aria-checked`.
- Label "Video 2 of 4, 31 seconds" ("GIF 3 of 4", "Photo 4 of 4").
- Unavailable tiles read "Video 2 of 4, unavailable" and are disabled.

### 6.13 MediaList (large text and screen readers)

- Replaces the MediaGrid at font scale ≥ 1.5 or while a screen reader is on. It takes the height it needs, and the canvas scrolls.
- Rows are at least 64 pt tall, 4 pt apart:
  - a 56 pt thumbnail (radius 10) with its badge, for a video the `play` glyph alone;
  - the label "Video 1 · 1:27" (`callout` 600);
  - the line "1080p · 24 MB" (`numeric.m`, `text.secondary`);
  - a 26 pt checkbox at the trailing edge: a 1.5 pt `line.strong` ring, filled with `accent.fill` and a 14 pt `check` in `accent.on` when selected.
- The whole row toggles.
- An unavailable item has a veiled thumbnail, the line "Unavailable" and no checkbox.
- The sensitive cover (6.9) stands above the rows as a solid block, and the thumbnails blur until Show. The rows stay usable.
- Accessibility matches MediaTile.

### 6.14 QualityPicker (`/quality` sheet)

**Picking a row only selects.** It never starts a save. Saving happens only through the Dock's Save.

**Single video** (`scope=post`):

```
                     ───── (grabber, iOS)
 Quality                                                     title3
 Video · 1:27                                                footnote, text.secondary
 ──────────────────────────────────────────────────────────
 1080p  [BEST]                                24 MB          row ≥ 60
 1920 × 1080 · 2.2 Mbps
 ──────────────────────────────────────────────────────────
 720p                                         12 MB     ✓
 1280 × 720 · 1.1 Mbps
 ──────────────────────────────────────────────────────────
 480p   [DATA SAVER]                           6 MB
 854 × 480 · 550 kbps
 ──────────────────────────────────────────────────────────
 320p                                          3 MB
 568 × 320 · 280 kbps
```

**Multi-video post** (`scope=batch`, two or more videos selected):

```
 Quality                                                     title3
 3 videos selected                                           footnote
 ╭ SegmentedControl: [ Best | Data saver ] ───────────────╮  applies to every video
 1 video set separately                                      footnote, only when overrides exist

 VIDEO 1 · 1:27   (thumb 40)                                 section header
 1080p [BEST] 24 MB ✓  ·  720p 12 MB  ·  480p [DATA SAVER] 6 MB …
 VIDEO 2 · 0:31   (thumb 40)
 720p [BEST] 4.3 MB  ·  480p [DATA SAVER] 2.1 MB ✓ …
```

- **Rows.**
  - Minimum height 60. The label uses `headline` with tabular figures.
  - The tag is 20 tall, radius 6, horizontal padding 6, `micro` text in `accent.text` on `accent.soft`. "BEST" marks the first variant. "DATA SAVER" marks the largest variant whose short side is ≤ 480.
  - The size uses `numeric.m` in `text.secondary`. A row whose size isn't known shows none (10.3).
  - The second line uses `caption` in `text.tertiary`: "1920 × 1080 · 2.2 Mbps".
  - The selected row has a trailing `check` 20 in `accent.text`. Rows sit directly on the sheet, with hairlines inset 16.
- **Picking.** A tap moves the check (cross-fade 120) with the `select` haptic.
  - For one video, the sheet closes 200 ms later. The Dock's label and chip update, for example to "Save video · 12 MB" and "720p".
  - For several videos, the sheet stays open, so each can be set on its own.
- **Batch control.** The SegmentedControl from `@expo/ui/community/segmented-control` applies Best or Data saver to every video, and each section's check updates. Choosing a row inside a section overrides that video only. Then the line "1 video set separately" appears, and the QualityChip can read "Mixed" (6.6). The control keeps showing the last value applied to all. It is left out when every selected video comes in one quality.
- **Defaults.** Every new post starts at Best. The sheet shows what the Dock would save at.
- **No picker** for GIFs and photos: they have a single file. With no video to choose for, the sheet closes itself.
- **Large text** (scale ≥ 1.5): the size moves under the label.
- **Scrolling.** The rows scroll past 60% of the window's height, so the title stays in view.
- **Accessibility.**
  - Each row is a radio button: `accessibilityRole="radio"`, `aria-checked`. Label: "1080p, best, 24 megabytes".
  - Sections are headers.
  - When the sheet closes, focus returns to the control that opened it (12.2).

### 6.15 Progress

**The Charge** (the Dock primary while active): construction and choreography are in section 4.3.
- **Labels:**
  - Left: "62%" (`numeric.l`).
  - Right: "14.9 of 24.0 MB" (`numeric.m`). For batches: "2 of 4 saved".
  - Saving: "Saving to Photos…" centered (`headline`).
  - Starting, before the first byte: right label "Starting…".
  - Stalled: right label "Waiting for the file…".
  - Frozen by Cancel, for 220 ms before the ready layout returns (4.3): left "Paused · 62%", right label hidden.
  - Paused offline (row 17): left "62%", right "Waiting for connection…".
  - Failed: left "Stopped at 62%", and the right label stays.
  - Horizontal padding 20. With less than 12 pt between the two labels, the right one steps aside.
- **Accessibility.**
  - `accessibilityRole="progressbar"`, label "Downloading video" (or "Saving 4 items").
  - `accessibilityValue={{ min: 0, max: 100, now: 62, text: '62 percent, 14.9 of 24 megabytes' }}`.
  - Milestone announcements are in section 12.5.

**ProgressBar (thin).**
- Height 4, radius 2, `progress.track` with an `accent.fill` fill.
- The fill is transform-only: a full-width bar translated by −(1 − p) × W inside a clipped track.
- The rows of the downloads list use it (6.16), and a failed transfer's notice for the bytes kept, in `progress.frozen` (6.3).
- Indeterminate: a 30% segment sweeps across (1200 ms, linear, looping). With Reduce Motion it is a static 30% segment.

**ProgressRing.** Two SVG `Circle`s rotated −90°, with `strokeLinecap="round"`. `strokeDashoffset` is driven by `useAnimatedProps`.

| Size | Stroke | Track | Fill | Center |
|---|---|---|---|---|
| 20 | 2.5 | `progress.track` | `accent.fill` | — |
| 32 | 3 | `progress.track` | `accent.fill` | optional `numeric.s` |
| 36 (on media) | 3 | `rgba(255,255,255,0.35)` | `#FFFFFF` | "62%" (`numeric.s`, white) |
| 64 (rate-limit disc) | 3 | `status.warningContainer` | `status.warning` | the icon |

- Indeterminate: a 25% arc rotating (900 ms per turn, linear).
- Done: the arc becomes a check (160 ms draw).
- The app shows only the 64 pt ring today, on the rate limit's card (6.18).

Number formats are in section 9.4.

### 6.16 Download row states

Every item that is saving or saved has a row in the downloads list (7.1). This is what the row's last line and its button show. The rules are `jobRow()` in `src/features/downloads/list.ts` and `transferRow()` in `src/features/transfers/rows.ts`.

| Row state | Last line | Button |
|---|---|---|
| Waiting for its turn (two items download at once, on iOS all that fit, 9.5) | `clock` 14 + "Waiting" (`text.tertiary`) | × Cancel |
| Downloading | The bar and "46%". Without a known size the bar sweeps, and the figure is the size so far | × Cancel |
| Stalled | The bar and "Waiting for the file…" | × Cancel |
| Paused offline | "Waiting for connection…" (`text.secondary`) | × Cancel |
| Saving | The full bar and "Saving…" | None. Its room stays empty, so the bar keeps its length |
| Saved | `circle-check` 14 (`status.success`) + "Saved to Photos · 23 MB" (`text.secondary`) | Share |
| Failed | "Failed" (`status.danger`) | `rotate-ccw` Retry |
| Ready to save (iOS finished it in the background, 9.7) | "Ready to save" (`text.secondary`) | `image-down` Save |

- **Type.** The bar is the thin ProgressBar (6.15). What stands beside it, a figure or words, is `numeric.m` in `text.secondary`. Every other line is `footnote`. The × is `text.secondary`, the other buttons `text.primary`.
- **Cancel** holds the item for the Undo window with its bytes kept, and shows "Download canceled" with **Undo** (9.6). A canceled item has no row.
- **Retry** runs the recovery that the Dock's primary would run (8.7). When only the user can fix the problem, a toast says what is needed: "Allow Photos access, then save again" (Android: "Allow storage access to save") with **Allow access**, or "Not enough space to save".
- **Accessibility.** The state is part of the row's label (7.1). The buttons are labeled "Cancel download", "Share video", "Retry photo 4" and "Save".

### 6.17 SuccessState

The `done` composite:
- **Canvas.** The item's row in the downloads list reads "Saved to Photos · 23 MB", with Share where its × was (6.16). Each saved item of a batch has its own row.
- **Dock.** Rows 18, 21 and 22 of the contract (6.1): it takes the next link, or offers **Back to X** after a share on Android. It shows no notice and no side button, so there is nothing to dismiss.
- **Share** opens the share sheet with the file the app still keeps, or else, on Android, with the saved file from the Gallery. On iOS the app may only add to Photos, so it can't look there. When there is no file, a toast says "Share it from Photos instead" (Android: "Can't find it in Gallery"). For a post with text, Share asks first whether to send the text along (7.1).
- **Accessibility.**
  - "Saved to Photos" is announced at D + 180.
  - On Android, focus stays on the Dock's primary, which now takes the next link. On iOS the system Paste control takes the primary's place.

### 6.18 ErrorCard (all variants)

| Variant | Where | Used for |
|---|---|---|
| A. Canvas card | Save canvas, in place of the PostCard | Every resolve error, and shared text without a usable link |
| B. Dock notice | NoticeRow `warning` / `danger`, with the mini bar | Transfer errors, partial batches, offline pauses |
| C. Inline hint | The caption row, with a 16 pt icon | `invalid_link`, `not_x_link`, near-misses, `unsupported_x_link` when typed or pasted |
| D. Toast | The bar of 6.21 without Undo, or with one action | A Retry in the downloads list that only the user can unblock, e.g. "Allow Photos access, then save again" with **Allow access** (6.16) |
| E. Full screen | Error boundaries | Crashes (section 7.7) |

**A. Canvas card**

```
╭─ radius 26 · padding 20 · bg.surface · e1 ──────────────────────╮
│ ╭──────╮                                                       │
│ │ {28} │  disc 56 (tone: neutral / warning)                    │
│ ╰──────╯                                                       │ 16
│ These posts are protected                                      │ title3, header
│ The author limits who can see their posts, so X Downloader     │ body, text.secondary
│ can't get this one.                                            │
│ ╭ FROM X ─────────────────────────────────────────────────────╮ │ optional: radius 14,
│ │ "…"                                                         │ │ bg.field, padding 12
│ ╰─────────────────────────────────────────────────────────────╯ │
│ Open in X {arrow-up-right}                                     │ tertiary, 12 above
╰─────────────────────────────────────────────────────────────────╯
```

- **Disc.** 56 pt, with a 28 pt icon at stroke 1.75.
  - Neutral tone (facts about the post or link): `bg.field` disc, `text.secondary` icon.
  - Warning tone (fixable conditions): `status.warningContainer` disc, `status.warning` icon.
  - Rate limit: a 64 pt disc with the 64 pt ProgressRing draining around it.
  - Red never appears on a resolve error.
- **Title** `title3`. **Body** `body` in `text.secondary`. Both left-aligned.
- **"From X" block.** Only when the cleaned tombstone text adds information (section 8.3). Label "FROM X" (`micro`, `text.tertiary`), then the cleaned text in quotes (`postText`, `text.primary`).
- **Mini preview** (`no_media`, 8.5): when the post was found but holds nothing the app can save, a compact author row (avatar 24, name, handle) and the first two lines of its text appear above the title. The user can see which post it was.
- **Secondary action.** An in-card tertiary button (M). **The primary action is always in the Dock.**
- **Accessibility.** The title and body are one element, a heading. The card is announced once through `announce()` (12.2), 200 ms after it appears and only while Save is in front, as "{title}. {body}".

**B. Dock notice.** Section 6.3: the `warning` and `danger` variants, with the bytes-kept mini bar when some were kept. The Dock primary becomes the recovery action. When Photos refused a file, the file is kept, and Share sits beside the Dismiss × (row 24).

**C. Inline hint.** The caption row: a 16 pt `info` icon and `footnote` text, both in `text.secondary`. No tone color, no haptic. Announced through `announce()` (12.2).

### 6.19 Sheet chrome

The app has one sheet, the quality sheet (6.14). `sheetOptions()` in `src/features/shell/route-options.ts` gives it these options.

- **Background** `bg.elevated` on Android, on iOS 16.4–18, and wherever the glass gate of 3.6 is off. On iOS 26 and later with the gate on, the sheet's root view is `transparent`, so the system Liquid Glass sheet shows and rows sit directly on it. Content padding 16 at the sides, 8 at the top.
- **iOS 26 presentation.** System-drawn, with the system's corner radius: X Downloader doesn't set `sheetCornerRadius` there (2.2).
- **Title row.** At least 56 pt: `title3` on the left, with an optional subtitle (`footnote`, `text.secondary`) below.
  - iOS: no close button. The grabber and a swipe close the sheet.
  - Android: always a 44 pt × on the right, labeled `a11y.sheet.close` ("Close"), because formSheets have no native header.
- **Bottom padding:** 16, and on Android and the web the safe-area inset with it. iOS adds the inset by itself to the height it is given (`sheetBottomSpace()`). The padding belongs to the scrolling content, so while they scroll the rows reach the sheet's edge, or on an iPhone the room for the home indicator.
- **Web.** A transparent modal that draws the sheet itself (11.14): the `overlay.scrim`, which closes it on a tap, and a `bg.elevated` panel at the bottom, at most 560 wide, with a top radius of 28 and padding 16. Escape closes it too.

### 6.20 Saves that go on off screen

When the user brings a new link while a save runs, the save goes on (2.5). The Dock and the canvas belong to the new post, and the save's rows wait in the downloads list, which comes back when no post is on the canvas (7.1).

- **While it runs.** Nothing on the new post's screen shows it. A new save that has to wait its turn says "Another save is still running" (row 14), and so does the Dock after a share on Android (row 22).
- **When it ends.** A screen reader hears one line: "Saved video", "Saved 2 items", or "1 save failed" (`src/features/transfers/transfer-announcer.ts`). The save flow speaks for the save on the Dock (12.5), and the Undo bar for a canceled one, so nothing is said twice.

### 6.21 Toast and Undo bar

```
╭─ radius 20 · bg.inverse · min 52 · padding 16 / 14 · e2 ────────╮
│ List cleared                                            Undo   │
│ ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━──────────── │  2 pt countdown
╰─────────────────────────────────────────────────────────────────╯
```

- **Position.** 12 pt above the Dock, and over the keyboard with it. Margins 16, maximum width 560. Never glass. It shows on Save only: one raised under the quality sheet appears when the sheet closes.
- **Content.**
  - An optional 20 pt icon in `text.onInverse`.
  - The message: `callout` 500 in `text.onInverse`, up to 2 lines.
  - The action: `callout` 600 in `accent.onInverse`, at least 44 × 44, padding 12.
- **Countdown line.** 2 pt tall, radius 1, inset 16 at the sides and 6 above the bottom edge, `accent.onInverse`. It drains right to left over the duration.
- **Durations.**
  - 5000 ms for single actions.
  - 8000 for the cancel of a batch, and for **Clear** in the downloads list and the History.
  - 10000 while a screen reader is on.
  - 2500 for toasts without an action (no line).
  - On Android, pass every duration through `AccessibilityInfo.getRecommendedTimeoutMillis()`, so the system "Time to take action" setting is honored.
- **Deferred commit.**
  - The destructive work runs when the toast expires, is swiped away or replaced by another toast, or the app goes to the background (AppState `background`).
  - Undo restores the previous state exactly. Until commit, no file is deleted. Entries of the History leave the storage at once, and Undo writes them back (7.1).
- **Behavior.**
  - Press-and-hold pauses the countdown.
  - A swipe down or sideways dismisses and commits.
  - Only one toast shows at a time.
  - One clock. A window with an Undo bar, such as the Save screen's cancel (9.6), runs on the toast's countdown, so holding the bar holds the window too, and the window closes when the toast commits.
- **Accessibility.**
  - Announced through `announce()` (12.2): "{message}. Undo available." (`a11y.toast.undoAvailable`) when it has Undo, otherwise its text.
  - For VoiceOver and TalkBack, which go by position, the toast comes between the canvas and the Dock; in a browser it comes last. Its timer pauses while its action has keyboard focus. React Native 0.88 reports no screen-reader focus, so VoiceOver and TalkBack focus can't pause it: the 10000 ms screen-reader duration (and Android's "Time to take action") stands in.
  - Actions are labeled "Undo cancel", "Undo clear" and "Undo remove".

### 6.22 Offline status

- **Place.** In the Save header (6.30), before **How it works** at its trailing edge, which then keeps only its glyph. The header's row is always 44 pt tall, so its coming and going never moves the canvas.
- **Offline.** A pill 28 pt tall, radius 14, on `status.warningContainer`: `wifi-off` 14, a 5 pt gap, and "Offline" (`footnote` 600), both in `status.warning`. Padding 9 left and 11 right.
- **Back online.** The same pill with `wifi` and "Back online" in `status.success` on `status.successContainer`. It holds 1500 ms, then leaves. Motion in section 4.3.
- **Trigger.** `useIsOffline()` from `src/core/network.ts`. An unknown state counts as online, and a launch that is online shows nothing.
- **Beside other offline messages.** The pill stays while the offline ErrorCard (8.2) or the offline pause notice (row 17) shows. Those say what waits for the connection; the pill says how the phone is.
- **Large text.** From font scale 1.3 it is a 28 × 28 circle with the glyph alone, so the header never crowds. On iOS the Large Content Viewer shows the words.
- **Accessibility.** One element, "Offline" or "Back online". Each change is announced once through `announce()` (12.2), only while Save is in front: "You're offline. Saves continue when you're back." / "Back online."

### 6.23 Skeletons

**PostCard skeleton.** Same frame as the PostCard: radius 26, padding 12, `bg.surface`, e1.

| Block | Size | Radius | Position |
|---|---|---|---|
| Avatar | 40 × 40 | circle | top-left |
| Name bar | 132 × 14 | 7 | x 52, y 4 |
| Handle bar | 84 × 12 | 6 | x 52, y 24 |
| Text bars | 100%, 92%, 64% wide × 12 | 6 | first at y 50, then every 21 pt |
| Hero | full width × max(190, W × 9 / 16) | 14 | 10 below the text |
| Stats bars | 2 × (44 × 12) | 6 | 10 below the hero, 12 apart |

- **Shimmer.** One shared value drives every block.
  - The band is a `LinearGradient` from expo-linear-gradient, 40% of the card wide: `skeleton.base` → `skeleton.highlight` → `skeleton.base`.
  - It moves by `translateX` from −40% to 140% over 1200 ms, linear, looping, clipped by each block.
  - With Reduce Motion it is static.
- **Slow footnote.** At 7 s, under the hero bar: "This is taking longer than usual. Your connection might be slow." (`footnote`, `text.secondary`, `wifi` 14 icon).
- **Accessibility.** The container is "Loading post" with `aria-busy`. Children are hidden from screen readers (`aria-hidden`). On the web the label is a `WebLabel` (12.1 rule 10).

### 6.30 Save header

- **Height** 44 below the safe area. Margins as in 3.3. Nothing sits above it.
- **Left:** a 28 pt brand tile (Drop mark, section 13, at radius 8), then "X Downloader" (`headline`) after an 8 pt gap. At font scale ≥ 2.0 the wordmark hides.
- **Right:** **How it works**, which opens the tour (7.10): a quiet tertiary S button (6.4) with the icon `circle-help`, whose label ends at the margin. It's there in every state. Before it stands the offline status (6.22), when there is one. Then, and wherever the title and the words don't fit side by side (a window narrower than 312 pt times the font scale, `tourLabelFits()` in `src/features/save/screen/header.ts`), only its glyph shows: a compact IconButton (6.5) with the same name.
- **Accessibility.** The tile and the wordmark are one header element, "X Downloader", which stays when the wordmark hides. Then come the offline status and the button.
- The tour has the same header, with a title and a button of its own (7.10). Both are `src/ui/screen-header.tsx`.

---

## 7. Screens and every state

### 7.1 Save

**Layout** (top to bottom, inside the safe-area column of 2.2):

1. Save header (6.30).
2. The canvas: a `ScrollView` with `keyboardDismissMode="interactive"` on iOS and `"on-drag"` on Android (`interactive` is iOS-only, 11.10), `keyboardShouldPersistTaps="handled"`, and margins from 3.3. It holds the state's content, at most 560 wide.
3. The SaveDock (6.1).

The toast (6.21) floats over the canvas, above the Dock.

**Vertical alignment.** Canvas content is top-aligned: it starts 8 pt below the header, with 16 pt of bottom padding. The brand mark is the exception: it sits in the middle of the canvas. New content starts at its top, except the list when it comes back after a look at a post or the tour: it goes on where it was (History, below). The canvas scrolls only when its content is taller than the viewport; for a post with a hero or a grid, the fit ladder (6.7) prevents that at font scale 1.0.

| State | Canvas | Dock row (6.1) | Wireframe |
|---|---|---|---|
| Idle, nothing listed | The brand mark (below): before the first save, and once every row has left the list | 1–4 | — |
| Idle, something listed | The downloads list and the History (below) | 1–4 | — |
| Typing | The same as in idle, so editing the link of an open post puts its card away. The brand mark hides while the keyboard is up. | 5 | — |
| Near-miss or invalid text | The same. The caption carries the hint (section 8, variant C). | 5 | — |
| Resolving | PostCard skeleton (6.23) | 6 | W3 |
| Ready, one item | PostCard with MediaHero | 7, 9, 10 | W4 |
| Ready, several items | PostCard with MediaGrid (or MediaList, 6.13); all available items selected, or only item n from a `/video/n` link | 11, 12 | W5 |
| Ready, text only | PostCard with all of its text and no media | 26 | — |
| Downloading | The downloads list takes the PostCard's place, with the new rows on top | 14, 15 | W6 |
| Saving | The same list. The row's bar is full. | 16 | — |
| Paused (offline) | The same list. The row says "Waiting for connection…". | 17 | — |
| Canceled | The PostCard again, with the Undo bar over it (9.6) | 7, 9–12 | — |
| Done | The same list. The row says "Saved to Photos · 23 MB" and offers Share (6.17). | 18, 21, 22 | W7 |
| Failed resolve | ErrorCard A in place of the skeleton (section 8) | 23 | W8 |
| Failed transfer | The same list. The row says "Failed" and offers Retry. | 24 | W9 |
| Partial | The same list. Each row says how its item ended. | 25 | — |

In short: with no post, skeleton or error to show, the canvas shows the downloads list with the History below, or the brand mark while both are empty (`canvasKind()` in `src/features/save/screen/canvas.ts`).

**The brand mark.** The calm canvas while nothing is listed: the Drop mark on its ink tile in the middle, and nothing else (`heroFor()` in `src/features/save/screen/hero.ts`).
- **Tile.** 64 pt, radius 16, the Volt mark 32 pt (13.5). Light: `elevation.e2`. Dark: a 1 pt `brand.tileStroke` edge.
- **Glow.** A round Volt gradient 184 pt wide behind the tile, at most 50% strong in light and 42% in dark. It breathes: scale 0.92 ↔ 1.06 and opacity 0.6 ↔ 1, over 3200 ms each way (`ease.inOut`), twice, and then rests in between. With Reduce Motion it is still.
- **Stepping back.** While the Dock offers a copied link (rows 1 and 3), the tile shrinks to 44 pt and the glow fades: the Dock is then the call to action. The small tile also stands in where the canvas is short. The full size needs 176 pt of height and the small one 76, and with less room nothing shows. The keyboard hides the mark (a 160 ms fade).
- **Offline.** Under the tile, 20 below it or 14 below the small one, a line says what still works: "You can still paste a link. X Downloader finds it when you're back online." (`body`, `text.secondary`, centered, at most 320 wide). It adds its height and that gap to the room needed. The glow rests. The line stays away while the Dock offers a link.
- **Accessibility.** The tile and the glow are hidden from screen readers. The line is plain text.

**Downloads list.** From the moment Save is tapped, the canvas lists every item saving, and saved in this visit to the app, one row each. The newest save is on top, and the items of one post keep their order (`src/features/downloads/list.ts`).

```
 Downloads                                                Clear
╭─ radius 26 · padding 12 · bg.surface · e1 ────────────────────╮
│ ╭──────╮ Kai Moreno @kai                                      │
│ │  64  │ x.com/kai/status/123…                            (×) │
│ ╰▶ 0:31╯ ▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓░░░░░░░░░░░░░░░░░░░░  46%          │
╰───────────────────────────────────────────────────────────────╯
```

- **Header.** "Downloads" (`headline`) in a row 44 tall. **Clear** (tertiary S) is at its trailing edge while a finished row is listed, and its label ends at the cards' edge.
- **Row.** A card at least 88 tall, 8 below the last one. A 64 pt thumbnail (radius 14) carries the type badge of 6.9, inset 4 and never wider than the thumbnail: a duration of hours, or a large one, stands there without the `play` glyph. Beside it: the author's name (`subhead` 600) and @handle (`footnote`, `text.tertiary`), which is left out where it doesn't fit beside the name, with no profile picture; the post's short link (`footnote`, `text.link`), which opens the post in X; and the state line. A 44 pt button ends the row, with 4 pt of padding after it. What the state line and the button show is in 6.16.
- **For this visit.** What was saved before it is listed under History instead (below). A visit begins at launch, or when the user comes back after half an hour or more (`src/features/downloads/visit.ts`), so no row changes its place while someone looks at it. The jobs live in memory only (9.7): what was running, waiting or had failed is gone once the app is killed.
- **Remove and Clear.** A row that has stopped (saved, failed, or ready to save) leaves with a swipe to the left (iOS and Android), a long press of 450 ms, or the screen reader's Remove action. **Clear** takes every such row. Both show the Undo bar ("Removed from the list", "List cleared", 0.2). Photos keeps the saved files, and the History doesn't bring the rows back. The swipe uncovers a 96 pt "Remove" panel in `status.danger`, drawn only while the row is being swiped. A removed row comes back if its item runs again: a new save of the same post continues a failed one.
- **Share** sends the file the app kept from the download. It stays in the app's caches while its row is listed, and goes once a removal's Undo window ends. When it's gone, Share falls back to the saved file in the Gallery on Android, and says "Can't find it in Gallery" when that's gone too. That file has to be in the app's album, or if it was moved, still have its name: should Android ever number its media anew, Share must not pick up someone's own photo (`savedFileUri()` in `src/core/saver.ts`). On iOS it says "Share it from Photos instead", because the app can't look into Photos. An item that Photos (Gallery) refused was never saved anywhere, so when its file is gone, Share downloads it again.
- **Share with the post's text.** For a post with text, Share opens a native menu first: **Share with text** sends the text along as the file's caption, and **Share video only** (or GIF, or photo) sends the file alone. iOS shows both in title case, with the SF Symbols `text.bubble` and `square.and.arrow.up`. Where Android can't send the two together, the app copies the text, shares the file alone and says "Text copied".
- **Accessibility.** The thumbnail and the text read as one element: "Video from Kai Moreno, 46 percent", or "Video 2 of 3 from Kai Moreno, Saved, 23 megabytes" for a post with several items. Its actions are Open in X and, once the row has stopped, Remove. The button is an element of its own, and so is the link on Android. iOS reaches nothing inside an element, so there the row itself is the link, and a double tap opens the post.

**History.** Below the downloads, or alone while there are none: what was saved before this visit, the newest save first (`src/features/downloads/history.ts`). It's still there after a restart of the app.

```
 History                                                  Clear
   Today
╭─ radius 26 · bg.surface · e1 ─────────────────────────────────╮
│ ╭────╮ Kai Moreno @kai                                        │
│ │ 48 │ Video · 0:31 · 23 MB                               (⇪) │
│ ╰────╯  ───────────────────────────────────────────────────── │
│ ╭────╮ Mina Park @minapark                                    │
│ │ 48 │ GIF · 1.2 MB                                       (⇪) │
│ ╰────╯                                                        │
╰───────────────────────────────────────────────────────────────╯
   Yesterday
╭───────────────────────────────────────────────────────────────╮
              {lock} Your history stays on this device
```

- **Header.** Like that of the downloads, with a **Clear** of its own.
- **A card for each day,** 12 apart, under the day's name: "Today", "Yesterday", "Monday" up to 6 days back, then "Dec 28" (`formatDay()`, 9.4), in `footnote` 600, `text.secondary`, 12 in from the card's edge.
- **Row.** At least 72 tall, with a hairline (`line.separator`) from the text's edge between two rows. A 48 pt thumbnail (radius 14) without a badge, the author's name and @handle as above, and what it is: type, length and size, as far as they're known (`footnote`, `text.secondary`). With large text that takes two lines, broken after a dot. The picture of a post that X marks as sensitive is blurred (6.9).
- **A tap opens the post again,** as a link to it would (2.6), with this item selected when the post has several. The pressed fill (`bg.pressed`) stays 4 inside the card. Whoever goes back from there finds the list as it was, with as many rows and scrolled as far (`src/features/downloads/place.ts`), because looking for something old takes several tries. After Save the list starts at its top.
- **Share** is there where a file is: on Android the one in the Gallery, on an iPhone, where the app can't look into Photos, the one it still has until it's closed. It works as on the downloads, with the post's text if there is one. Without a file a `chevron-right` 16 (`text.tertiary`) ends the row.
- **Saved again.** An item that is being saved once more, or failed to be, is still here with its last save. It makes way when the new one is done.
- **Remove and Clear.** As on the downloads, with the Undo bar ("Removed from the list", "History cleared", 0.2). The storage forgets the item at once, not only when Undo goes. Undo writes it back. Once nothing is left and Undo is gone, the app also deletes the pictures it has loaded (14.4).
- **What it remembers** (`xvideo.history`, `src/core/history.ts`): for the last 200 items the author, the post's link, its text (1,000 characters at most), the picture's address on X, type, length, size, the time of the save and whether X marks the post as sensitive, and on Android which file in the Gallery it is, by its id and name. No files. An item saved again moves up, so each is listed once. It stays on the device and out of its backups.
- **A long History** shows 20 rows. **Show more** (secondary S) adds 20, and a screen reader goes on at the first new one.
- **At its end** a line says "Your history stays on this device" (`lock` 14, `footnote`, `text.tertiary`).
- **Accessibility.** The days are headings. A row is a button, "Video from Kai Moreno, 31 seconds, 23 megabytes", with the hint "Opens the post again" and the actions Open in X and Remove. Share is an element of its own. The two Clear buttons are labeled "Clear downloads" and "Clear history".

**W3 — Resolving**

```
│ ╭ skeleton card ──────────────────────────╮ │
│ │ (●)  ▅▅▅▅▅▅▅▅                           │ │
│ │      ▅▅▅▅▅                              │ │
│ │ ▅▅▅▅▅▅▅▅▅▅▅▅▅▅▅▅▅▅▅▅▅▅▅▅▅▅              │ │
│ │ ▅▅▅▅▅▅▅▅▅▅▅▅▅▅▅▅▅▅▅▅▅▅                  │ │
│ │ ╭────────────── 16:9 ───────────────╮   │ │  shimmer
│ ╰─────────────────────────────────────────╯ │
│ Dock: Post by @nasa / x.com/nasa/st…12  (×) │  Link Lift
│       Finding post…                         │  caption
│       [ ◌ Finding post…                  ]  │  loading primary
```

**W4 — Ready, single video (light)**

```
│ ╭─────────────────────────────────────────╮ │
│ │ (av) NASA (●✓)                    [•••] │ │
│ │      @nasa · 2h                         │ │
│ │ Liftoff! Watch the full launch from …   │ │
│ │ ╭─────────────────────────────────────╮ │ │
│ │ │            hero 16:9                │ │ │
│ │ │ [▶ 1:27]                            │ │ │
│ │ ╰─────────────────────────────────────╯ │ │
│ │ ♡ 33.7K   ◯ 1.2K   · Dec 11            │ │
│ ╰─────────────────────────────────────────╯ │
│ Dock: Post by @nasa / x.com/…4512       (×) │
│       Best quality · Saves to Photos        │
│       [ ⤓ Save video · 24 MB ]  ( 1080p )   │  ink pill + chip
```

**W5 — Ready, four videos with one deselected**

```
│ │ ╭────────────────┬────────────────╮ │     2 × 2 grid, gap 4
│ │ │ [✓]    [▶ 1:27]│ [✓]    [▶ 0:31]│ │
│ │ ├────────────────┼────────────────┤ │
│ │ │ ░veil░  [ ]    │ [✓]    [▶ 0:47]│ │     deselected tile veiled (4:40, 77 MB)
│ │ ╰────────────────┴────────────────╯ │
│ Dock caption: 3 of 4 selected · 41 MB       │
│       [ ⤓ Save 3 videos · 41 MB ]  ( Best ) │
```

**W6 — Downloading, single (dark)**

```
│ Downloads                                   │
│ ╭─────────────────────────────────────────╮ │
│ │ [      ] NASA @nasa                     │ │
│ │ [ thumb] x.com/nasa/status/186…    (×)  │ │
│ │ [▶ 1:27] ▓▓▓▓▓▓▓▓▓▓▓▓▓░░░░░░░ 62%       │ │  thin bar
│ ╰─────────────────────────────────────────╯ │
│ Dock: Paste the next link                   │
│       2.1 MB/s · 5 s left                   │
│ [████████████░░░░░░░░ 62%   14.9 of 24.0 MB] (×)  Charge: volt fill, ink label over fill
```

**W7 — Done (light)**

```
│ Downloads                             Clear │
│ ╭─────────────────────────────────────────╮ │
│ │ [      ] NASA @nasa                     │ │
│ │ [ thumb] x.com/nasa/status/186…    (⇪)  │ │  Share
│ │ [▶ 1:27] ✓ Saved to Photos · 24 MB      │ │
│ ╰─────────────────────────────────────────╯ │
│ Dock: Paste the next link                   │
│       [ {clipboard} Paste              ]    │  as in idle; Android: Paste link
```

**W8 — Failed resolve: protected posts**

```
│ ╭─────────────────────────────────────────╮ │
│ │ ({lock-keyhole})                        │ │  neutral disc
│ │ These posts are protected               │ │
│ │ The author limits who can see their     │ │
│ │ posts, so X Downloader can't get this   │ │
│ │ one.                                    │ │
│ │ Open in X ↗                             │ │
│ ╰─────────────────────────────────────────╯ │
│ Dock: https://x.com/nasa/status/1867…   (×) │  plain text, no Link Lift
│       [ Try another link ]                  │
```

**W9 — Failed transfer, download stopped**

```
│ ╭─────────────────────────────────────────╮ │
│ │ [      ] NASA @nasa                     │ │
│ │ [ thumb] x.com/nasa/status/186…    (↻)  │ │  Retry
│ │ [▶ 1:27] Failed                         │ │
│ ╰─────────────────────────────────────────╯ │
│ Dock: ╭ {!} Download stopped at 62%       ╮ │  danger notice
│       │ The connection dropped.           │ │
│       │ ▓▓▓▓▓▓▓▓▓▓▓░░░░░░ (bytes kept)    │ │  mini bar, when bytes were kept (8.7)
│       ╰───────────────────────────────────╯ │
│       [ ↻ Retry ]                      (×)  │
```

### 7.2 Share-entry experience

| Situation | What the user sees |
|---|---|
| Share from X, app cold | The first frame is `resolving`, with the skeleton and Link Lift. There's no idle frame. Then `ready`. One tap on Save. |
| Share while another transfer runs | That transfer goes on, and its rows stay in the downloads list (6.20). The new post resolves. |
| Share at the first start, or while the tour is open | The post, without the tour (7.10). |
| Share of the same link twice | `at` differs, so it opens again, and it can be saved again. |
| Share of text without an X post link | ErrorCard A on the canvas: "No X link found" (section 8). The input is empty and ready for a paste. |
| Share of another site's link | ErrorCard A: "X Downloader only works with X" |
| Leaving after a save | iOS: the "‹ X" breadcrumb at the top-left of the status bar. Android: **Back to X** (Dock primary) or the system Back (2.7). |
| Offline | `failedResolve` offline. It resolves on reconnect, with no extra tap. |

### 7.7 Global crash screens

`src/components/app-error.tsx` stays theme-independent. It must not import tokens, stores or lucide, because any of them could be what crashed. Its colors and sizes are inlined from sections 3 and 6 (`src/components/crash.ts`).

```
┌─────────────────────────────────────────────┐
│                                             │
│                {circle-alert}               │  40 pt inline SVG, stroke 1.5
│            Something went wrong             │  28/34 700
│   X Downloader hit an unexpected problem.   │  16/22
│         Your saved videos are safe.         │
│              [   Try again   ]              │  M primary, minimum width 160
│             Copy error details              │  tertiary
│              Known problems ↗               │  tertiary
└─────────────────────────────────────────────┘
```

| Element | Light | Dark |
|---|---|---|
| Background | `#F4F5F7` | `#0A0B0D` |
| Icon | `#4D525C` | `#A8ADB6` |
| Title | `#0B0C0F` | `#F3F4F6` |
| Body | `#4D525C` | `#A8ADB6` |
| **Try again** | `#0B0C0F` fill, `#FFFFFF` label | `#C8F031` fill, `#0B0C0F` label |
| Tertiary actions | `#0B0C0F` 600 | `#F3F4F6` 600 |

- **Layout.** A centered column, at most 320 wide with 24 pt of padding: icon → 20 → title → 8 → body → 24 → **Try again** → 8 → the two tertiary buttons (minimum width 120). It scrolls when it doesn't fit.
- **Bodies.** App level (`AppErrorScreen`, when the root layout fails): "X Downloader hit an unexpected problem. Your saved videos are safe." Screen level (`ScreenErrorScreen`, when Save or the quality sheet fails): "This screen hit an unexpected problem. Your saved videos are safe." The screen level leaves the root running, so a sheet that failed still closes onto Save.
- **Copy error details** copies `X Downloader {version} ({build}) · {iOS|Android} {osVersion} · {error.name}: {error.message}`. Links, post IDs, email addresses, @handles and home folder names are taken out of the error first. The button reads "Copied" for 2 s, because the screen has no toast.
- **Known problems** opens `{repository}/issues` in the in-app browser (8.2), with `{repository}` read from `Constants.expoConfig?.extra?.repository`. Without a repository the button is left out, and when the browser can't open it reads "Couldn't open the link" for 2 s. It sends nothing. X Downloader never opens a page that needs an account, so it never opens GitHub's new-issue page, which asks a signed-out visitor to sign in.
- **Try again** calls `retry()` and hides the splash if it's still up.
- **Accessibility.** The title is a heading and takes screen-reader focus when the screen appears (12.2).

### 7.8 Offline

| Where | Behavior |
|---|---|
| Save header | The offline status (6.22), whatever the state |
| Save, idle or typing | The brand mark's line says what still works (7.1). Detection still works, because it's local. A paste or share goes to `failedResolve` with the offline code, and resolves by itself on reconnect. |
| Save, resolving | Becomes `failedResolve` offline |
| Save, active | `active.paused`: the Charge freezes, and the row in the downloads list says "Waiting for connection…". Both go on by themselves on reconnect (`resumeAsync`). |
| A save that goes on off screen (6.20) | Its row waits and goes on the same way |
| Share entry | Lands in `failedResolve` offline and finishes on reconnect without another tap |

### 7.9 Sheets

- **Quality** (`/quality`): 6.14. It is the app's only sheet, and its chrome is in 6.19.

### 7.10 The tour

"How it works" in three steps, each a small moving picture with a title and a line of text. On the first start people see a field and a button. What they can't see is the best way to use the app: sharing a post from X. The tour shows that in ten seconds, and never stands in the way of someone who already knows.

```
│ (tile) How it works                    Skip │  the header of 6.30
│                                             │
│    ╭───────────────────────────────────╮    │
│    │ (av) ▅▅▅▅▅▅▅▅                     │    │
│    │ ╭────────────── (▶) ────────────╮ │    │  the picture, as wide as the button
│    │ ♡ ▅▅▅  ◯ ▅▅                   {⇪} │    │
│ ╭──┴───────────────────────────────────┴──╮ │
│ │   (  )   [X Downloader]   (  )   (  )   │ │
│ ╰─────────────────────────────────────────╯ │
│            Share a video from X             │  title2
│          Tap Share under the post,          │  body, text.secondary
│          then choose X Downloader.          │
│    Not there? Tap Share via or More to …    │  footnote, text.tertiary
│                                             │
│                   ━━ ● ●                    │  the dots
│ [                   Next                  ] │  in the place of the Dock's primary
```

**When it shows** (`src/features/tour/store.ts`)

- **By itself once:** at the first start from the home screen, in its place, as the splash goes (4.3). Finished or skipped, it counts as seen. If the app is closed in the middle of it, it comes back at the next start, but only one more time.
- **Never with a post.** When a share or a link opens the app, the post shows. That counts as seen too: whoever shares into the app knows how it works. A post that comes in while the tour is open ends it in the same frame.
- **Again at any time** with **How it works** at the top right of the Save screen (6.30). What goes on there, goes on: a post that was loading shows when the tour closes. **Skip** lies where that button was, so a tap within 350 ms of opening the tour doesn't count as Skip.
- **Not on a phone that forgets.** The storage notes that the tour was started (`xvideo.tour`) before it shows. If the storage can't be read or written, or hasn't answered by the time the splash has to go, there is no tour: it would come at every start.
- **Not when it fails.** If the tour can't be drawn, the home screen shows, and the tour counts as seen (`src/features/tour/components/tour-host.tsx`).
- It works offline, needs no permission and asks for nothing.

**In the home screen's place.** Once the tour covers the screen, the Save screen isn't drawn at all (`src/app/index.tsx`). So nothing behind it can be reached by touch, keyboard or screen reader, the light on the Dock rests, and the app doesn't look at the clipboard, which Android would tell the user about (11.4). At launch, too, that waits until it's known that the tour doesn't show. A start without the tour doesn't pay for it: its code runs when it first shows.

**Layout**

- **Header.** 6.30 with the title "How it works". **Skip** (tertiary S) is at its trailing edge on the first two steps, and its label ends at the margin. On the last step it would do the same as the button, so **Privacy policy** (the same, quiet) stands there. It's wider, so there the title's words hide from font scale 1.3 (3.2). It opens the policy (`extra.privacy`, the repository's `PRIVACY.md`) in the browser: Google Play wants it to be found in the app.
- **Button.** The look, the place, the width and the height of the Dock's primary (6.1): **Next**, **Next**, **Get started**. When the tour goes, the button is where it was, under the thumb.
- **Dots.** 20 above the button: 8 pt in `line.strong`, 8 apart, and a 20 pt long one in `accent.fill` that moves along them with the finger.
- **Texts.** Centered under the picture, 28 below it, at most 320 wide, in lines of about the same length. iOS can't do that by itself, so there each text is broken at the space nearest to its middle, up to font scale 1.2 (`balancedOnIos()`). All three steps get the height of the longest text, so nothing moves up or down between them.
- **Picture.** In the middle of the room that is left. The sheet, the Dock and the saved row in it are as wide as the button below: 337 on an iPhone 15, 356 on a Pixel 8, and at most 468. In less height it is drawn smaller as a whole, and below 160 pt it goes. The texts never do: they scroll when they have to, and every step starts at its title.
- **Another text size.** When it's changed on Android while the tour is open, the system makes the app's screen anew, and the tour starts over at its first step.

**From step to step**

- **Next** or a swipe goes on (`spring.smooth`). A swipe to the right goes back, and so does Android's Back, which leaves the tour from its first step. A swipe turns the step from halfway, or earlier when it's fast. It never skips one, and past the first and the last step it gives way by a quarter. A swipe that Android takes away for its Back gesture leaves the step as it is, because Back follows by itself.
- **A double tap counts once.** For 350 ms after a step has come up, the button takes no tap. For as long after **Get started** the tour takes every touch, though it has faded out by then: the Dock's button lies in the same place, and would paste.
- Opened from the home screen, the tour fades in over 220 ms. It fades out over 220 ms, over the home screen that is there already.
- **Get started**, **Skip** and **Next** play `tap`.

**The pictures** (`src/features/tour/scene.ts`)

They are drawn from the app's own shapes and colors: the brand tile, the Dock with its field and button, the Charge, a row of the downloads list. Everything else is gray. Every picture starts from the same post in outline, and the row that is saved at the end has its picture as a thumbnail. No X logo, no X color, and no picture files. Their words don't grow with the text size.

A picture plays once when its step comes up, in 2.5 to 3.6 s, and again when the step comes back or the picture gets a tap: its buttons look as if they could be tapped. It rests on its last moment, which explains the step by itself. The first tap comes 750 ms after the step, when the eye has followed it in. At the first start the picture waits another 700 ms, so that people have seen what's there.

| ms | 1. Share, on Android |
|---|---|
| 750 | A tap on Share under the post (the icon the platform has, 3.7). It stays marked with a disc in `accent.soft` |
| 1000–1450 | The phone's sheet comes up (70 pt, `ease.enter`): round, empty places, and among them the X Downloader tile with its name, in full color |
| 1950 | A tap on the tile |

| ms | 1. Share, on the iPhone |
|---|---|
| 750 | The same tap on Share |
| 1000–1450 | X's own menu comes up, with Copy link, Share via and two empty places |
| 1850 | A tap on Share via |
| 2050–2420 | The apps of the phone's sheet take its place, square as they are there. X Downloader stands where Share via was, and at the end of the row is More, which the small line talks about |
| 2900 | A tap on the tile |

| ms | 2. Paste |
|---|---|
| 750 | A tap on Share under the post, which stays marked |
| 900–1150 | A chip comes out of it: Copy link |
| 1600 | A tap on the chip |
| 1750–1970 | It grows and turns into the link |
| 2450 | A tap on **Paste link** (iPhone: **Paste**) |
| 2650–3150 | The chip flies to the Dock's field (`ease.inOut`), where the placeholder makes way |
| 3150–3310 | It dissolves, and its words stay in the field |

| ms | 3. Save |
|---|---|
| 750 | A tap on **Save video** |
| 800–980 | The fill goes back to a disc at the left |
| 1020–1800 | It fills the button from left to right, and the label changes color at its edge, as on the Charge (4.3) |
| 1800–2260 | It shrinks to a disc of 44 pt at the right, while the button grows into a row of the downloads list around it: the thumbnail, and "Saved to Gallery" (iPhone: "Saved to Photos") |
| 2180–2440 | The check is drawn in the disc, as when the Charge is done: Volt on ink, and ink on Volt in the dark theme |

- **A tap** is a soft ring that grows and fades over 620 ms, while what it hits shrinks to 95% and comes back. The ring is Volt, with an edge halfway to `accent.text` in the light theme, and ink on the dark theme's Volt button. It lies under the words and icons it hits. On a wide button it's beside the label, and clipped to the pill like Android's ripple.
- **One clock** runs a picture, and everything in it is drawn from where the clock is. After its last moment nothing moves, so a screen left alone draws nothing (4.1).
- **Never scaled up.** The stage is 480 × 480, and everything on it 1.5 times as large as in the app. It's only ever scaled down, because phones blur a view that a transform makes larger.
- **Android 7 and 8**, which have no `boxShadow`, show an edge where a white card ends.
- **Reduce Motion.** Each picture is at its last moment from the start, and the steps cross-fade over 150 ms, for a swipe too. The tour itself fades in and out over 150.
- **Accessibility.** 12.1 and 12.2. The pictures and the dots are hidden from screen readers. A step is read as one, and the steps that aren't shown can't be reached. The escape gesture skips.

---

## 8. Error catalog

Every failure the user can see maps to exactly one `EngineErrorCode` from `src/engine/errors.ts`, plus an `UnavailableReason` for `unavailable` and a `NoMediaKind` for `no_media`. This section decides, for each one, the variant (6.18), tone, icon, title, body, actions, caption, automatic retry and haptic. Nothing else does: the engine's `message` and `detail` are never shown.

- The mapping is the pure function `errorView(error, context)` in `src/features/errors/error-view.ts`. It returns an `ErrorView`: `{ variant, tone, icon, title, body, caption, primary, secondary, dismiss, retry, haptic, announcement, fromX, … }`. The tables below are its unit-test oracle, one test per row, like `dockModel()` (6.1).
- `context` carries what the error alone doesn't: the phase (`resolve`, `input`, `transfer` or `batch`), how the link arrived (typed, pasted, shared), the parsed input, the platform, the media types, the bytes kept and the free space.
- Strings are quoted exactly as they appear. Their keys are in section 10.4, group `error`, unless noted. "Photos" reads "Gallery" on Android where the Android column of 10.4 says so.

### 8.1 Rules for every error

**Where an error shows.** The phase decides the variant.

| Phase | Variant (6.18) | Covers |
|---|---|---|
| Resolving a post (paste, share, deep link, Find post) | A. Canvas card. The primary sits in the Dock (6.1 row 23). | 8.2, 8.4, 8.5 |
| Typing or pasting text that isn't a post link | C. Inline hint in the caption row (6.1 row 5) | 8.6 |
| Downloading or saving the post on the Save screen | B. Dock notice (rows 24 and 25) | 8.7, 8.8 |
| Downloading or saving a post that isn't on screen | No notice. Its row in the downloads list reads "Failed" with a Retry button (7.1). | 8.7 |
| Retry and Share on a row of the downloads list | D. Toast, when the tap can't do its job by itself | 8.9 |
| A render crash | E. Full screen (7.7) | — |

**Copy.**
- The title says what happened, in 6 words or fewer. The body says why, or what X Downloader does next, in one or two sentences.
- No error codes, HTTP statuses, "error", "invalid", "failed to" or apologies. Section 10.1 has the voice rules.
- Error notice titles stay within 34 characters and bodies within 44. Error notices have no × of their own: a transfer error's **Dismiss ×** is a side-slot button beside the Dock's primary (rows 24 and 25, 8.7, 8.8), not part of the notice. So each line fits the Dock's 337 pt inner width on the 393 pt reference phone at font scale 1.0. On narrower phones and at larger sizes they wrap, and the Dock grows upward (6.1).
- Every string obeys the no-sign-in rule (8.3). It beats every other rule in this section.

**Tone and icon** (3.1.5).
- Facts about the post or the link: neutral disc (`bg.field`, `text.secondary` icon).
- Conditions the user can fix: `status.warning`.
- Transfers that stopped part-way, and saves that Photos refused: `status.danger`, in Dock notices only. Red never appears on a resolve error.
- Icons are the 3.7 names: 28 pt in the 56 pt disc, 20 pt in a notice, 20 pt in a toast.

**The input during `failedResolve`** (row 23).
- The SmartInput keeps the link as plain text, without the Link Lift (6.1 row 23, W8).
- The × clears the input and returns to `idle`. Android Back does the same (2.7).

**Actions.**
- The primary is always in the Dock, full width, with no side buttons on a resolve error.
- A card has at most one in-card secondary: a tertiary button (6.18).
- **Try another link** returns to `idle`: the input is cleared, the clipboard notice logic runs again (6.3) and the downloads list shows (the brand mark while it's empty). No haptic.
- **Retry** on a resolve error runs the Recovery choreography (4.3). Haptic `tap`.
- **Retry** on a transfer resumes from the kept bytes on Android and starts again from 0 on iOS, which keeps nothing from a failed download (8.7). Haptic `start`.
- **Open in X** opens the post's URL with `Linking.openURL`, so the X app opens when it's installed. The copy never describes what X will show there.
- When the phone can't open a link, the Save screen says nothing. Only the crash screens do (8.9).

**Haptics.**
- The section 5 word for the code fires once, when the error first appears: at E + 60 for a card, at F for a notice.
- An automatic retry that fails again with the same code within 2 minutes fires nothing.
- Countdown ticks never fire.
- An error that arrives while the app is in the background fires nothing, then or on return.

**Screen readers.**
- Cards: "{title}. {body}" at E + 200 (4.3).
- Dock notices: "{title}. {body}" through `announce()` (6.3, 12.2).
- Inline hints: the caption, through `announce()` (8.6).
- Countdown values are never announced. The primary's accessibility hint carries the time instead (8.2).

**Errors never trap** (2.5). A new link is accepted in every error state and replaces the error. The input always stays editable.

**Offline.** The Save header reads "Offline" for as long as the phone reports no connection, whatever else is on screen (6.22). The offline card (8.2) and the offline pause (row 17) add what is waiting for the connection.

### 8.2 Resolve errors (variant A)

Errors that aren't about the post itself. Section 8.4 covers `unavailable`, and 8.5 covers `no_media` and links that aren't posts.

**Which error shows.** A post is looked up with up to three sources: FxTwitter, X's own embed page in a hidden web view, and VxTwitter (`src/engine/sources/lookup.ts`, timing in 8.11). An Android phone that can't make a web view skips the second.
- The first full answer wins, so an error shows only when no source had the post.
- When X or the author decided that the post isn't shown, the lookup ends, and no other source is asked to get around it. That is every 8.4 reason except `other`, whichever source gives it. From X's own page it is `other` too.
- A sensitive post from FxTwitter or VxTwitter waits for X's own page, which decides whether it's shown and with which media. When the page can't be asked, the post is shown unless a source calls it unavailable.
- The 8.5 kinds `broadcast`, `space` and `stream_only` end the lookup as well.
- When every source fails, the failure that says most about the post shows: `no_media`, then `not_found`, `unavailable`, `rate_limited`, `network` and last `x_changed`.
- `not_found` and `unavailable` are `unsure` when X's own page didn't say the same. The other services answer that way too when they can't reach X, so **Retry** takes the Dock.
- An answer that lacks the post's media counts as a failure of that source (`x_changed`), so a video post never opens as text only.
- X's own page cuts long texts. When such a post has no media, its answer waits while the other sources are asked, and opens the post when none of them does better.
- The copy speaks of X whichever source failed.

**Copy**

| Code and condition | Mock | Tone · icon | Title | Body |
|---|---|---|---|---|
| `not_found` (HTTP 404, or an empty response) | 4040 | Neutral · `search-x` | "This post doesn't exist anymore" | "It may have been deleted, or the link may be incomplete." |
| `not_found`, but X itself couldn't be asked (`unsure`) | — | Neutral · `search-x` | "Couldn't find this post" | "It may have been deleted, or X may be having trouble. Try again in a moment." |
| `not_found` from a short link (broken t.co link, or more than 3 redirects) | `https://t.co/broken` | Neutral · `link-2-off` | "This link doesn't work" | "The short link doesn't open anything on X. Try copying the post's link again." |
| `rate_limited`, wait of 90 s or less | 4290 | Warning · `hourglass` in the 64 pt disc with its ring | "X needs a short break" | "X is limiting how often posts can load. X Downloader will try again by itself." |
| `rate_limited`, wait over 90 s, or after 3 automatic retries in a row hit the limit | 4291 | Same | "X needs a short break" | "X is limiting how often posts can load. Try again in a few minutes." |
| `offline` | 5004 | Warning · `wifi-off` | "You're offline" | "X Downloader will find this post as soon as you're back online." |
| `network`, connection error | 5000 | Warning · `cloud-off` | "Couldn't reach X" | "X didn't answer. Check your connection, then try again." |
| `network`, timeout (`detail: 'timeout'`, after at most about 21 s, 8.11) | 5013 | Warning · `cloud-off` | "Couldn't reach X" | "X took too long to answer. Try again in a moment." |
| `network`, HTTP 5xx | 5014 | Warning · `cloud-off` | "Couldn't reach X" | "X is having trouble right now. Try again in a moment." |
| `x_changed` (HTTP 400, 401 or 403, a response the app can't read, or one that lacks the post's media) | 5001 | Warning · `wrench` | "X changed something on their side" | "X Downloader can't read this post right now. If trying again doesn't help, an update usually does." |
| `unknown` | 5010 | Warning · `circle-help` | "Something went wrong" | "X Downloader couldn't load this post. Try again in a moment." |

**Behavior**

| Code | Dock primary | In-card secondary | Caption (row 23) | Automatic retry | Haptic |
|---|---|---|---|---|---|
| `not_found` | **Try another link** | — | — | None | None |
| `not_found`, `unsure` | **Retry** | **Try another link** | — | None | None |
| `rate_limited`, ≤ 90 s | **Retry now · 0:24** (m:ss, updated every second without animation) | — | "Retrying in 24 s" | When the countdown ends, up to 3 times in a row | `warning` |
| `rate_limited`, > 90 s | **Retry now · 2:45**, then **Retry** once the wait is over | — | "Try again in 3 min" (rounded up, updated each minute, hidden at 0). After 3 automatic retries, a wait of 90 s or less counts in seconds: "Try again in 24 s". | None | `warning` |
| `offline` | **Retry** | — | "Waiting for connection…" | On reconnect, 500 ms after expo-network reports a connection | `warning` |
| `network` | **Retry** | — | — | One silent retry before the card appears (8.11), then on reconnect | `error` |
| `x_changed` | **Retry** | **Check for updates** | — | None | `error` |
| `unknown` | **Try again** | **Known problems** | — | None | `error` |

**Rate limits**
- The wait is the engine's `retryAfterMs` (from `Retry-After` in seconds or as a date, else `x-rate-limit-reset`). Without one it is 30 s. The minimum is 1 s.
- The 64 pt ring drains linearly over the whole wait (4.3, 6.15). It keeps running with Reduce Motion, because it carries information.
- **Retry now** sends the request at once (haptic `tap`). A new 429 restarts the countdown with the new wait and fires no haptic.
- The primary's accessibility hint is "Tries again by itself in 24 seconds" (≤ 90 s). It updates silently and is never announced on its own.
- The countdown stops when the error leaves: a new link, **Try another link**, the × or Back.
- A new link during the countdown resolves at once. A source that reached its limit is asked last (8.11).

**Offline.** **Retry** checks `checkOffline()` first. If the phone is still offline, nothing is sent, the card stays and only the `tap` haptic plays.

**Known problems and Check for updates.**
- Both addresses come from `extra` in `app.config.ts`. The pages open in the in-app browser (`WebBrowser.openBrowserAsync`), except the app's page on Google Play, which opens in the Play Store (`openPage()` in `src/core/pages.ts`).
- **Check for updates** opens the page this build gets its updates from (`extra.updates`): `{repository}/releases/latest`, or for the app from Google Play its page there, because its rules allow no other way.
- **Known problems** opens `{repository}/issues`: the public list of reported problems, which anyone can read without signing in to anything. It sends nothing from the app.
- X Downloader never links to a page that needs an account. It never opens `{repository}/issues/new`, because GitHub sends a signed-out visitor from there to its sign-in page (hard rule 1, 0.2).

### 8.3 Copy rules: no sign-in, ever

#### 8.3.1 The rule

Hard rule 1 (0.2) applies to every word the app can show or speak: screens, buttons, captions, notices, toasts, errors, inline hints, accessibility labels, hints and announcements, the copied crash details, native strings in the app config, and text quoted from X. X Downloader also never opens a web page that asks for an account (8.2). No sign-in, login, accounts or cookies exist anywhere in the app, and no string suggests that one would help. That holds for protected and age-restricted posts too.

There are no exceptions. No string says "account" at all, not even to promise that X Downloader needs none.

#### 8.3.2 Forbidden terms

`src/copy/forbidden.ts` exports one case-insensitive pattern. The copy test (8.3.4) and the "From X" cleaner (8.3.6) both use it.

```ts
export const FORBIDDEN_COPY = new RegExp(
  [
    String.raw`\bsign(?:s|ed|ing)?[\s-]*(?:in|into|on|up|out)\b`,
    String.raw`\blog(?:s|ged|ging)?[\s-]*(?:in|into|on|out)\b`,
    String.raw`\b(?:login|logon|logout|signin|signup)s?\b`,
    String.raw`\baccounts?\b`,
    String.raw`\bfollow(?:s|ed|er|ers|ing)?\b`,
    String.raw`\b(?:request(?:s|ed|ing)?|ask(?:s|ed|ing)?\s+for)\s+access\b`,
    String.raw`\baccess\s+requests?\b`,
    String.raw`\b(?:verify|verifies|verified|verifying|confirm\w*|prove)\s+(?:your\s+|their\s+)?age\b`,
    String.raw`\bage\s+verification\b`,
    String.raw`\b(?:date\s+of\s+birth|birth\s*date|birthday)\b`,
    String.raw`\bjoin\s+(?:x|twitter)\b`,
    String.raw`\bcookies?\b`,
    String.raw`\b(?:passwords?|credentials?|authenticat\w*)\b`,
  ].join('|'),
  'i',
);
```

#### 8.3.4 The copy test

`src/copy/__tests__/copy.test.ts` runs in CI with the rest of the unit tests. It fails the build, printing the key or file and the matched words. Steps 2 and 3 sit beside the code they call, in `src/features/errors/__tests__/`.

1. **Every string.** It flattens `strings` from `src/copy/strings.ts`, including both sides of every platform pair and both plural forms, and runs `FORBIDDEN_COPY` on each value. A second check finds "account" nowhere, not even inside another word.
2. **Every rendered error.** It calls `errorView()` for every code, reason and kind, on both platforms, for every condition in 8.2–8.9 (short links, wait lengths, `canAskAgain`, bytes kept, batch or single, video, GIF or photo). It tests every output string: title, body, caption, primary, secondary, accessibility hint, announcement and the "From X" text. The `xReason` inputs are the fixtures and the synthetic list in step 3.
3. **X's own words.** It runs `fromXText()` (8.3.6) on every `src/engine/__fixtures__/tombstone-*.json` (4100–4103 and 4105–4107) and on this list, and asserts each result is empty or clean:
   - "You're unable to view this Post because this account owner limits who can view their Posts. Learn more"
   - "This Post is from an account that no longer exists. Learn more"
   - "Age-restricted adult content. This content might not be appropriate for people under 18 years old. To view this media, you'll need to log in to X. Learn more"
   - "Sign up for X to see this Post."
   - "Only approved followers can see this Post."
   - "Request to follow @nasa to see their Posts."
   - "You need to verify your age to view this content."
   - "This Post from @nasa has been withheld in Germany in response to a legal demand. Learn more"
   - "This media has been disabled in response to a report by the copyright owner."
4. **Formatter output.** It runs a sample of every 9.4 formatter (including the spoken forms) and tests the results.
5. **Strays in UI code.** UI code holds no copy; it reads `strings`. To catch strays, the test parses `src/app`, `src/features`, `src/ui` and `src/components` with the TypeScript compiler API and tests every string literal, template piece and JSX text.
6. **Native and developer-visible strings.** It tests the user-facing strings in `app.config.ts` (10.5), including the app description, and the `MOCK_SCENARIOS` labels in `src/engine/mock.ts`, such as "Protected posts" and "Suspended author".

#### 8.3.5 What to write instead

| Never write | Write |
|---|---|
| account, user or owner, meaning whoever posted | "the author", or "@handle" |
| "approved followers", "follow them to see", "request access" | "The author limits who can see their posts" |
| "suspended account" | "X has suspended the author" |
| "log in to see this", "verify your age" | "X doesn't share restricted media with other apps" |
| "change your settings to see sensitive media" | "X marked this media as sensitive" |
| "verified account" | "verified", "verified organization", "government" (6.8) |
| Tweet, retweet, Twitter | post, repost, X |
| "our servers", "we" | X Downloader has no servers and doesn't speak as "we" |

#### 8.3.6 The "From X" block

The card quotes X's own tombstone text only when it adds something our copy doesn't say (6.18). `fromXText(error, view)` in `src/features/errors/from-x.ts` decides:

1. **Reasons.** Only `withheld` and `other` can show the block. Every other reason has complete copy of its own, and X's text for them often breaks hard rule 1.
2. **Input.** `error.xReason`, already cleaned by the engine's `cleanTombstoneText()`: the trailing "Learn more" is gone, and sentences that break hard rule 1 are dropped.
3. **Sentences.** Split the text into sentences the same way `cleanTombstoneText()` does. Drop every sentence that matches `FORBIDDEN_COPY`, which catches "account", "follow" and anything else the engine keeps. Also drop sentences matching `/\b(?:learn|read|find out) more\b|\bhelp cent(?:er|re)\b/i`.
4. **Join** what's left with single spaces and trim it. X's wording and capitals ("Post") are kept, because it's a quote.
5. **Too short.** Hide the block if fewer than 12 characters are left.
6. **Too long.** Over 200 characters, cut after the last sentence that ends within 200. If none does, hide the block.
7. **Repeats the card.** Take the words of 4 or more letters in the result (lowercased, split on anything that isn't a letter). If 60% or more of them also appear in the card's title and body, hide the block.
8. **Show** it in curly quotes, as “{text}”, under the "FROM X" label.

| Fixture | Reason | Result |
|---|---|---|
| `tombstone-protected.json` (4100) | `protected` | Hidden: the reason never shows it, and its only sentence names an "account" |
| `tombstone-suspended.json` (4101) | `suspended` | Hidden |
| `tombstone-age-restricted.json` (4102) | `age_restricted` | Hidden. The engine has already dropped "To view this media, you'll need to log in to X." |
| `tombstone-violated.json` (4103) | `violated_rules` | Hidden |
| `tombstone-withheld.json` (4105): "This Post from @nasa has been withheld in Germany in response to a legal demand. Learn more" | `withheld` | Shown: “This Post from @nasa has been withheld in Germany in response to a legal demand.” (3 of its 10 long words are in the card) |
| `tombstone-other.json` (4107): "This media has been disabled in response to a report by the copyright owner." | `other` | Shown |
| "This Post is unavailable. Learn more" | `other` | Hidden: 2 of its 3 long words ("this", "post") are already in the card |

### 8.4 `unavailable` by reason (variant A)

Shared by every row: neutral tone, no haptic, no caption, no automatic retry. The Dock primary is **Try another link**. The in-card secondary is **Open in X**, except for `deleted`, where there's nothing left to open. For `other` without X's own word (`unsure`), the primary is **Retry**.

| Reason | Mock | Icon | Title | Body | "From X" block |
|---|---|---|---|---|---|
| `protected` | 4100 | `lock-keyhole` | "These posts are protected" | "The author limits who can see their posts, so X Downloader can't get this one." | Never |
| `suspended` | 4101 | `ban` | "The author is suspended" | "X has suspended the author, so this post and its media aren't available." | Never |
| `age_restricted` | 4102 | `eye-off` | "X restricts this media" | "X doesn't share restricted media with other apps, so X Downloader can't save it." | Never |
| `sensitive` (media hidden) | 4104 | `eye-off` | "X is hiding this media" | "X marked this media as sensitive and doesn't make it available, so X Downloader can't save it." | Never |
| `withheld` | 4105 | `globe-lock` | "Not available in your country" | "X withheld this post where you are, so X Downloader can't get it." | When it adds information (8.3.6) |
| `violated_rules` | 4103 | `gavel` | "X removed this post" | "X says it broke the X Rules, so its media isn't available anymore." | Never |
| `deleted` | 4106 | `search-x` | "This post was deleted" | "It isn't on X anymore, so there's nothing to save." | Never |
| `media_removed` (every item disabled) | 1009 | `image-off` | "X removed this media" | "X disabled the media in this post, usually after a copyright report. The post itself is still up." | Never |
| `other` | 4107 | `circle-slash` | "This post isn't available" | "X isn't showing this post right now, so X Downloader can't get it." | When it adds information |

- **Some items unavailable.** When at least one item is available, the post is `ready`, not an error. The other tiles show "Unavailable" (6.12), are never selected and never count toward totals or failures.
- **Sensitive with media.** A post X marks as sensitive but still serves is not an error. The MediaHero shows the sensitive cover (6.9), and saving works without revealing it.

### 8.5 `no_media` by kind, and links that aren't posts (variant A)

**`no_media`.** Shared by every row: neutral tone, no haptic, no caption, no automatic retry. Primary **Try another link**, in-card secondary **Open in X**. The no-media mini preview (6.18) sits above the title. It needs the post's author and text, so `normalizePost()` attaches `preview: { author, text }` to the `no_media` error. Without a preview the mini preview is left out.

| Kind | Mock | Icon | Title | Body |
|---|---|---|---|---|
| `text_only` | 4200 | `text` | "No video in this post" | "It's text only, so there's nothing to save." |
| `link_card` | 4202 | `newspaper` | "No video in this post" | "It shares a link preview, which X Downloader can't save." |
| `poll` | 4203 | `vote` | "No video in this post" | "It's a poll, so there's nothing to save." |
| `broadcast` | 4201 | `radio` | "Live broadcasts can't be saved" | "This post links to a live broadcast, which X doesn't offer as a file." |
| `space` | 4204 | `audio-lines` | "Spaces can't be saved" | "This post links to a Space. X Downloader saves videos, GIFs and photos." |
| `stream_only` | 4205 | `cast` | "This video can't be saved" | "X only streams it, so there's no file to download." |

A post of text, a link preview or a poll opens as a post when it has any text (row 26 in 6.1), as mocks 4200, 4202 and 4203 do. The first three rows are for one with no text.

**Links that aren't posts.** A card appears only when nothing was typed: a share, a deep link, or a short link that turned out to lead elsewhere while resolving. Text typed or pasted into the input gets an inline hint instead (8.6). All rows are neutral, with no haptic and no automatic retry.

| Case | Mock or QA step | Icon | Title | Body | Dock primary | In-card secondary |
|---|---|---|---|---|---|---|
| Shared text with no usable link (`invalid_link`). The input is empty, with its placeholder. | `xvideo:///?shared=hello%20world&at=1` | `link-2-off` | "No X link found" | "The shared text doesn't include a link to a post on X." | iOS: the system Paste control (row 2). Android: **Paste link** (row 4). | — |
| Another site's link (`not_x_link`): shared, or reached through a short link | `https://t.co/ext` | `link-2-off` | "X Downloader only works with X" | Known site: "This link opens YouTube. Try a link to a post on X instead." Unknown site: "This link opens another website. Try a link to a post on X instead." | **Try another link** | — |
| An X link that isn't a post (`unsupported_x_link`): shared, or reached through a short link | `https://t.co/profile` | `link-2-off` | "This link isn't a post" | "It opens a profile. Try a link to a post instead." ("a profile" comes from the `{thing}` list in 10.2) | **Try another link** | — |
| The same, for a Space, a live broadcast or an article | — | `audio-lines`, `radio` or `newspaper` | "Spaces can't be saved", "Live broadcasts can't be saved" or "Articles can't be saved" | "X Downloader saves videos, GIFs and photos from posts." | **Try another link** | — |

This is the one place where `invalid_link` and `not_x_link` use a card instead of an inline hint (2.6).

### 8.6 Inline hints (variant C)

- **Where.** The caption row of the Dock, with a 16 pt `info` icon, in `footnote` and `text.secondary` (6.18).
- **When.**
  - Detection hints are live while typing and appear at once after a paste.
  - "Paste a link to a post on X" appears only after **Find post**, Go, or a paste that holds no link. The input then gets the 1.5 pt `status.warning` outline (6.2).
  - Typing again removes the outline. Clearing the input removes the hint.
- **The Dock.** Row 5. **Find post** stays enabled for any non-empty text. On a non-post input it sends nothing and keeps the hint.
- **Haptic.** None. **Screen readers.** The caption is announced through `announce()` (12.2) when it changes, at most once per 500 ms while typing.
- **Android Paste link** (rows 3, 4 and 18) with nothing usable leads to `idle` with a hint:
  - No text, or text with no link: "No X link on your clipboard".
  - Another site's link: the other-site hint from 10.2.
  - An X link that isn't a post: the near-miss hint from 10.2.
  - The clipboard can't be read (the call throws): "Couldn't read the clipboard".
- **The iOS Paste control** with text that holds no link: the text goes into the input in `typing`, with "Paste a link to a post on X" and the warning outline, because a paste counts as submitting.
- The copy for every hint is in section 10.2.

### 8.7 Transfer errors (variant B)

**Rules**

- The notice takes the top of the Dock and wins over any other notice (priority in 6.3). The Charge freezes in `progress.frozen` with the left label "Stopped at 62%". At F + 700 it cross-fades into the error's primary (4.3). The side slot holds Dismiss × (row 24).
- **Mini bar** (6.3). It shows the bytes kept as a share of the total: 62% after the reference download stopped part-way on Android, 100% after a save-stage error, because the file is complete. It is hidden when nothing is kept, which is always the case after a download error on iOS.
- **Kept bytes (Android).** A download that stops part-way keeps its partial file while its row is in the downloads list (7.1). **Retry** continues it with `DownloadTask.fromSavable({ url, fileUri, isDirectory: false, resumeData })`, where `resumeData` is the partial file's size, and `resumeAsync()`, which sends a Range request. If X answers 200 instead of 206, the download starts from 0 (9.6).
- **Nothing kept (iOS).** A task that ends in an error rejects without resume data (expo-file-system's iOS `DownloadTask`), so its bytes are gone. **Retry** starts a new download from 0, and the Charge starts from the 56 pt seed. Only `pauseAsync()` on a running task produces resume data on iOS, which is what Cancel, the offline pause and the 20 s stall resume use (9.6).
- **Kept file.** After a save-stage error the downloaded file stays in the app's temporary folder while its row is in the downloads list, so sharing it, and saving it again, need no new download.
- **Dismiss ×** (`tap`) collapses the notice and returns to `ready` with the same selection. What was kept stays until the post leaves the Save screen or the app goes to the background. Pressing Save with the same quality and selection continues from it.
- **In the downloads list.** The failed item's row reads "Failed" with **Retry** (7.1), whether its post is on the Save screen or not. That **Retry** runs the recovery the Dock primary below has for one item. After `save_failed` the row has **Share** instead: the file is there, and Photos would refuse it again. When the recovery needs a decision (Photos access, a smaller version), it shows the matching toast from 8.9.
- **Off screen.** A transfer that isn't on the Save screen shows no notice: only its row says it failed.

**Copy**

| Condition | Mock | Tone · icon | Title | Body |
|---|---|---|---|---|
| `download_failed` after some bytes | 5002 | Danger · `circle-alert` | "Download stopped at 62%" | "The connection dropped." |
| `download_failed` before the first byte, with an HTTP status | 5015 | Danger · `circle-alert` | "Couldn't start the download" | "The file didn't come through." |
| `download_failed` before the first byte, connection error | — | Danger · `circle-alert` | "Couldn't start the download" | "The connection dropped." |
| `storage_full`, one item | 5005, 5006 | Warning · `hard-drive` | "Not enough space" | "Free up about 17 MB to save this video." ("this GIF", "this photo") |
| `storage_full`, a batch before anything saved | — | Warning · `hard-drive` | "Not enough space" | "Free up about 92 MB to save these items." |
| `storage_full`, a batch after some items saved | — | Warning · `hard-drive` | "Not enough space" | "Saved 2 of 4. Free up about 64 MB more." |
| `permission_denied`, blocked: iOS after a denial, Android 10 and older after "Don't ask again" | 5007 | Warning · `lock` | "X Downloader can't add to Photos" (Android: "X Downloader can't add to Gallery") | iOS: "Allow access, then save this post again." Android: "Saving continues once Storage access is on." |
| `permission_denied`, can ask again (Android 10 and older only) | — | Warning · `lock` | "X Downloader can't add to Gallery" | "X Downloader needs storage access to save." |
| `save_failed` | 5008 | Danger · `triangle-alert` | "Couldn't save to Photos" (Android: "Couldn't save to Gallery") | "You can still share the video." ("the GIF", "the photo"). A batch: "The downloads are kept for a retry." |
| `unknown` during a transfer: anything else `src/core/downloads.ts` catches | 5016 | Danger · `circle-help` | "Couldn't finish this save" | "X Downloader hit an unexpected problem." |

- The size in a `storage_full` body is the shortfall: what the download needs − free space (`checkSpace()` in `src/core/downloads.ts`). A download needs its remaining bytes × 1.1 + `SPACE_MARGIN_BYTES` (50 × 1024 × 1024 bytes), plus what other running downloads still need. The body uses `formatBytes` and never shows less than "1 MB". When no size is known, neither from the file server (10.3) nor from the download itself, the notice has no body. Example: the 1:27 reference video at 1080p (24 MB, 23.9 MB to be exact) with 62 MB free needs 23.9 × 1.1 + 52.4 = 78.7 MB, so the body reads "about 17 MB". Its 480p (6 MB) needs 59.0 MB and fits, so the primary is **Save in 480p**.
- A batch that stops with no item saved uses the batch's overall percentage in the title: 21.4 of 118 MB reads "Download stopped at 18%".
- Without Photos access, iOS and Android can't promise the same. iOS ends an app when its Photos access is changed in Settings, and nothing outlives the process (9.7). So the body says what is left to do before the user goes there.

**Behavior**

| Condition | Dock primary | Mini bar | Automatic retry | Haptic |
|---|---|---|---|---|
| `download_failed` after some bytes | **Retry** (`rotate-ccw`). Android: resumes from the kept bytes. iOS: starts again from 0. | Android: kept share. iOS: hidden. | Android: one silent resume 1500 ms after a connection error; while it runs, the Charge stays in its stall state ("Waiting for the file…"). iOS: none, because a silent restart would move the fill backward. On both, if the phone is offline, the download pauses instead (9.6). | `error` |
| `download_failed` before the first byte | **Retry** | Hidden | HTTP 403, 404 or 410: X Downloader fetches the post again (bypassing the cache), checks the space for the fresh file and starts once more. Connection error: one silent retry after 1500 ms. | `error` |
| `storage_full`, a smaller variant of a single video fits | **Save in 480p**: the largest variant that fits. It deletes the kept bytes of the bigger file and starts at once (`start`). | Kept share, or hidden | None. When the app returns to the foreground, space is checked again; if it's now enough, the primary becomes **Retry**. | `warning` |
| `storage_full`, nothing smaller fits, or a GIF, photo or batch | **Retry**, which measures the space again | Same | Same | `warning` |
| `permission_denied`, blocked | **Allow access**: opens the app's page in the system settings (`Linking.openSettings()`) | 100% | When the app returns to the foreground with access granted, the save runs by itself. On iOS it rarely gets that far: changing the access ends the app (9.7). | `warning` |
| `permission_denied`, can ask again | **Allow access**: the save runs again and asks with the system prompt | 100% | — | `warning` |
| `save_failed`, one item | **Share instead**: the system share sheet with the file (`shareAsync`, on Android with its MIME type) | 100% | One silent retry 1000 ms later, before the notice appears | `error` |
| `save_failed`, a batch where nothing was saved | **Retry** | 100% | Same | `error` |
| `unknown` | **Retry**. A finished download that's still on disk is reused, so only the remaining steps run. | 100% when the file is complete, otherwise hidden | None | `error` |

- **Share while access is off.** For one item blocked by `permission_denied`, the side slot holds Share before the ×. It sends the downloaded file meanwhile.
- **Save in 480p** shows the real label of the variant it picks ("Save in 720p", "Save in 320p"). For a variant without a resolution, the label is "Save smaller version".

**Not errors**

- **Stall.** The Charge waits honestly (4.3, 9.5). After 20 s with no bytes while online, the download is resumed once, silently. After 20 s more it stops with `download_failed` ("Download stopped at 62%").
- **Offline during a download.** A pause, not a failure (9.6, row 17).
- **iOS limited Photos access.** X Downloader asks only for add-only access (`requestPermissionsAsync(true)`), which is separate from the "Limited" library access other apps use. Saving works, so nothing shows.
- **The first save on iOS.** The system prompt shows the purpose string (10.5) while the Charge reads "Saving to Photos…". Android 10 and older ask at this point too.

### 8.8 Partial batches

A batch that ends with at least one saved item and at least one failed item enters `partial` (row 25).

| Element | Value |
|---|---|
| Notice | Warning · `circle-alert`, title only. "Saved 3 of 4 · 1 couldn't download" when every failure happened while downloading. "Saved 3 of 4 · 1 couldn't be saved" when any failure happened while saving. |
| Primary | **Retry 1 item** or **Retry 2 items**. Retries only the failed items: downloads resume from their kept bytes (Android) or start again (iOS), and saves retry from their kept files. Haptic `start`. |
| Side slot | Dismiss × goes to `done` and keeps the saves |
| Downloads list | Saved items read "Saved to Photos · 23 MB" with Share. Failed ones read "Failed" with **Retry** for that item alone (7.1, 8.7). |
| Haptic | `warning` |
| Screen reader | "Saved 3 of 4. 1 couldn't download." |
| Off screen | No notice. The rows say it. |
| Mock | 5009 |

- Unavailable items are never selected, so they never count as failures.
- A batch where nothing saved is not `partial`. It shows the 8.7 notice for its first failure, with **Retry**.
- `storage_full` and `permission_denied` stop the whole batch. Items already saved stay saved, and the 8.7 notice shows with its batch copy. These are never shown as `partial`.
- When **Retry** saves the rest, the batch ends in `done` as usual.

### 8.9 Toasts and app-level errors

| Situation | Where | Icon | Copy | Action | Duration | Haptic |
|---|---|---|---|---|---|---|
| **Retry** on a row whose save has no Photos access, and the system can't ask again | Toast | `lock` | "Allow Photos access, then save again" (Android: "Allow storage access to save") | **Allow access** (`Linking.openSettings()`) | 5000 | `warning` |
| **Retry** on a row that didn't fit, when a smaller version would. Only the Dock offers that one (8.7). | Toast | `hard-drive` | "Not enough space to save" | — | 2500 | `warning` |
| **Share** on a saved row when there is no file to share: the app doesn't keep it anymore, and it isn't in the Gallery, or on iOS, where the app can't look into Photos | Toast | `image-off` | "Share it from Photos instead" (Android: "Can't find it in Gallery") | — | 2500 | None |
| Sharing with the post's text where the phone can't send both. The file goes alone and the text is copied to paste. | Toast | — | "Text copied" | — | 2500 | None |
| **Known problems** on a crash screen can't open | In place of the button's label (7.7) | — | "Couldn't open the link" | — | 2000 | None |

- The first two come from `errorView()`, for a row's **Retry** whose recovery needs a decision (8.7). Every other **Retry** just runs.
- Durations are before the screen-reader and Android timeout adjustments of 6.21.
- **Cancel while saving to Photos** stays disabled in every state (4.3, 8.10).

### 8.10 Cancellation (no error UI)

`cancelled` is never shown. What the user sees instead:

| Action | Result |
|---|---|
| Cancel × during a download | `pauseAsync()`, then the Undo bar "Download canceled" (9.6). Haptic `tap`. |
| Cancel × on a batch | Every unfinished item pauses. Undo bar "Canceled 3 items", or "Canceled 2 items · 2 saved" when some items had already saved (8 s). |
| Cancel × on a row of the downloads list | That item pauses and its row leaves. Undo bar "Download canceled". Haptic `tap`. |
| Cancel × during `saving` | Disabled (4.3). A save to Photos can't be stopped. A row that is saving has no ×. |
| The input's × during `resolving` (labeled "Cancel") | The request is aborted and the screen returns to `idle`. Haptic `tap`. No toast. |
| A new link during `resolving` | The old request is aborted silently |
| A new link during a transfer | Nothing is canceled. The transfer goes on, and its rows are in the downloads list (2.5, 7.1). |
| The app going to the background | Running transfers go on (9.7). A cancel still in its Undo window becomes final. |

### 8.11 Retry and timeout policy

| Operation | Timeout | Silent retries (no UI change) | Automatic retries the user sees | Limits |
|---|---|---|---|---|
| Post lookup | 15 s per source, the engine default. The next source is asked as soon as one fails, or after 3 s without an answer, so a lookup nobody answers ends after about 21 s, as `network` with `detail: 'timeout'`. | One, 1500 ms later, for a lookup that ends in `network` within 10 s of its start (DNS failure, connection reset, HTTP 5xx). It asks every source again. Never for timeouts, 4xx, `x_changed` or `rate_limited`. The skeleton and the hint timeline keep running (9.3). When the app was left during the lookup, it runs again as soon as the app is back, after a timeout too: the system suspends the app, and the lookup's requests and time run out (9.7). | `rate_limited` ≤ 90 s when the countdown ends. `offline` and `network` on reconnect. | 3 automatic rate-limit retries in a row, then manual only |
| Short link (t.co, pic.x.com, pic.twitter.com) | 15 s per request, at most 3 hops. A hop is one request (`HEAD`), and a second one (`GET`) when the first is answered with a page or refused. | Same as the post lookup, per hop | Same | — |
| Media download | None overall. Stalled after 2 s without bytes (4.3). | One retry 1500 ms after a connection error: before the first byte on both platforms, part-way on Android only (iOS keeps no bytes after an error, 8.7). One resume after 20 s stalled while online (`pauseAsync()`, then `resumeAsync()`). Each return to the app allows both once more. One fresh fetch of the post and a restart for HTTP 403, 404 or 410 before the first byte. | Offline: paused, resumed 500 ms after reconnect (9.6) | Each budget is spent once per attempt. **Retry** starts a new attempt with a fresh budget. |
| Save to Photos | None | One, 1000 ms later, for `save_failed` | After **Allow access**, when the app returns with access granted (on iOS, changing the access ends the app, 9.7) | — |
| Images (avatars, thumbnails, posters) | expo-image defaults | expo-image's own | — | Fallback icons (9.8) |

- A source that took longer than 3 s, or that asked for a pause (`rate_limited`), is asked last for the next 2 minutes, or for its whole pause when that is longer. One that fails sooner keeps its place.
- A connection error counts as "offline" when expo-network reports no connection within 1000 ms of it. Then the offline rules apply instead of the error.
- Timers for automatic retries stop when their error leaves the screen. Nothing retries for a post the user has moved away from, except transfers, which belong to the downloads store.

### 8.12 QA scenarios

The Mock columns of 8.2–8.8 name the ID that shows a row: any post link with that ID, such as `https://x.com/demo/status/4040`, in the web preview and in builds with `EXPO_PUBLIC_ENGINE=mock`. The IDs come from `MOCK_SCENARIOS` in `src/engine/mock.ts`. Each is a fixture, a scripted error, or a fixture with a URL mark. URL marks work like `MOCK_SLOW_MARK`: `downloader.web.ts` and `saver.web.ts` read them, and so do the native downloader and saver in mock builds. In those builds the native downloader also handles `MOCK_FAIL_HOST` the way `downloader.web.ts` does: it fetches the same path from `video.twimg.com` and stops with a connection error at 42%, so 5002 and 5009 show the after-some-bytes notice ("Download stopped at 42%") on devices too. Without this, the `.invalid` host would fail before the first byte.

**Mock scenarios**

| ID | Label | Outcome |
|---|---|---|
| 4105 | Withheld in a country | Fixture `tombstone-withheld.json`: "This Post from @nasa has been withheld in Germany in response to a legal demand. Learn more" |
| 4106 | Deleted post | Fixture `tombstone-deleted.json`: "This Post was deleted by the Post author. Learn more" |
| 4107 | Post not available | Fixture `tombstone-other.json`: "This media has been disabled in response to a report by the copyright owner." |
| 4200 | Text only | Fixture with text and no media. It opens as a post of text (8.5). |
| 4201 | Live broadcast | Fixture with a broadcast card |
| 4202 | Link preview only | Fixture with a `summary_large_image` card and no media. It has text, so it opens like 4200. |
| 4203 | Poll | Fixture with a `poll2choice_text_only` card. It opens like 4200 too. |
| 4204 | Space | Fixture with an `audiospace` card |
| 4205 | Stream-only video | Fixture whose only video variant is HLS (`application/x-mpegURL`) |
| 4291 | Rate limited for 3 minutes | `rate_limited`, `retryAfterMs: 180_000` |
| 5005 | Not enough space, 360p fits | Post 1001 with the mark `#xvideo-mock-nospace`: the space check reports 70 MB free. Its 1080p needs 215.4 MB, 720p 86.6 MB and 360p 65.5 MB, so the body reads "Free up about 145 MB to save this video." and the primary is **Save in 360p**. |
| 5006 | Not enough space at all | Post 1001 with `#xvideo-mock-nospace-all`: 5 MB free |
| 5007 | Photos access off | Post 1001 with `#xvideo-mock-denied`: `permission_denied`, `detail: 'blocked'` |
| 5008 | Photos refuses the file | Post 1001 with `#xvideo-mock-savefail`: `save_failed`, also on the silent retry |
| 5009 | Four videos, one fails | Post 1007 with the third video on `MOCK_FAIL_HOST` |
| 5010 | Unknown error | `unknown` |
| 5011 | Download stalls, then continues | Post 1001 with `#xvideo-mock-stall`: no bytes from 30% for 6 s |
| 5012 | Slow resolve | Post 1001 with `latencyMs: 9000` (shows both hints of 9.3) |
| 5013 | Resolve times out | `network`, `detail: 'timeout'`, `latencyMs: 15000` |
| 5014 | X is having trouble | `network`, `status: 503` |
| 5015 | Download refused | Post 1001 with `#xvideo-mock-refused`: HTTP 403 before the first byte, also after the fresh fetch |
| 5016 | Transfer stops unexpectedly | Post 1001 with `#xvideo-mock-unknown`: once, after the last byte, `downloads.ts` throws a plain `Error`, which becomes `unknown`. **Retry** then saves the file it already has. |

**Device steps**

| State | How |
|---|---|
| Offline pause and resume | Save 5003. Turn on airplane mode at about 40%. Turn it off. |
| Offline resolve that finishes by itself | Turn on airplane mode, paste a link to 1001, turn airplane mode off |
| Shared text without a link | Open `xvideo:///?shared=hello%20world&at=1` |
| Another site's link, shared | Open `xvideo:///?shared=https%3A%2F%2Fyoutu.be%2Fabc&at=1` |
| Short links in mock mode | Paste `https://t.co/ext`, `https://t.co/profile` and `https://t.co/broken` |
| Inline hints | Type `x.com/nasa`, `youtube.com/watch?v=1` and `hello`, tapping Go after each |
| Cancel, Undo and commit | Save 5003, Cancel × at about 40%, Undo. Repeat and let the Undo bar expire. |
| Real Photos denial | iOS: Settings › X Downloader › Photos › None. Android 10: deny the prompt twice, the second time with "Don't ask again". |
| A kill, a cold start and return | Section 9.7, table "QA" |

---

## 9. Loading catalog

### 9.1 Rules

1. **Instant when cached.** A post resolved in the last 10 minutes (the cache in `src/core/posts.ts`, 40 entries) goes straight to `ready` in the frame the link arrives. No skeleton, no "Finding post…". An answer another source could improve on isn't kept (`Post.provisional`): a long text X's page cut short, or a post from VxTwitter, which gives one quality only.
2. **Shape first.** Anything slower shows the shape of what's coming: the PostCard skeleton from 60 ms. Spinners appear only inside the control that is busy.
3. **No flicker.** A post that arrives within 60 ms shows no skeleton. The skeleton has no minimum: it has the card's shape, so the swap reads as content arriving.
4. **Honest hints at fixed times.** Resolve hints change at 4 s and 7 s. Nothing shows a percentage that wasn't measured.
5. **Determinate only when measured.** Progress is determinate only with a total: the download's own (Content-Length), or the size the file server gave before (10.3), which is capped at 95% (4.3). Without either, progress is indeterminate.
6. **Loading never blocks.** The input accepts a new link during any wait, and the new link wins.
7. **Quiet for screen readers.** Busy controls and the skeleton set `aria-busy`. Only the 7 s hint and the result are announced.

**Thresholds** (`src/core/timings.ts`, shared by the core and the UI)

| Name | ms | Use |
|---|---|---|
| `skeletonDelay` | 60 | PostCard skeleton starts fading in (4.3) |
| `spinnerDelay` | 300 | A spinner for a wait that is often short appears after this long. Nothing needs it: the Dock's spinner starts with the lookup (9.3). |
| `spinnerMin` | 300 | Such a spinner would then stay at least this long |
| `stillLooking` | 4000 | "Still looking…" (9.3) |
| `slowConnection` | 7000 | "Slow connection. Still trying…" and the skeleton footnote |
| `requestTimeout` | 15000 | One source's answer for a post, or one request of a short link (engine default) |
| `fileSizes` | 400 | A found post waits this long for the sizes of its files (10.3) |
| `silentRetry` | 1500 | Delay before a silent retry (8.11) |
| `stall` | 2000 | No bytes for this long = stalled (`dur.stall`) |
| `stallResume` | 20000 | Stalled this long while online: one silent resume |
| `stallFail` | 40000 | Stalled this long while online: `download_failed` |
| `speedAfter` | 1000 | The speed appears in the caption after this much transfer time |
| `etaStable` | 1500 | The ETA appears once it has been stable this long |
| `savingMin` | 300 | Shortest saving beat (4.3) |
| `reconnectDelay` | 500 | Wait after a reconnect before resuming or retrying |
| `progressEvent` | 120 | Fastest progress event rate |

### 9.2 Launch

| Moment | What shows |
|---|---|
| Cold launch | The native splash until the Save screen's first layout, and until it's known whether the tour shows. The cap is 2500 ms. Then it fades over 250 ms (4.3). |
| Cold launch on a sheet (a deep link to `/quality`) | The splash goes at once |
| First frame | The Save screen, fully laid out, with the History, or the brand mark while there is none (7.1). The splash waits for the storage to say which. No spinners. |
| The very first start | The tour in place of the Save screen, fully laid out too (7.10) |
| Cold launch from a share | The first frame is `resolving`, with the skeleton already fully visible and no 60 ms fade (4.3) |
| Clipboard check | 300 ms after the app becomes active. Nothing shows unless a link is found (6.3). |
| Leftover cleanup (9.7) | Runs after the first frame, out of sight: deletes what the last run left on disk. |

### 9.3 Resolving a post

t = 0 is the moment the link arrives (paste, share, deep link, Find post or Go).

| t | Element | What happens |
|---|---|---|
| 0 | Input, haptic | Link Lift and the `detected` haptic (4.3) |
| 0 | Cache | A hit goes to `ready` in this frame (rule 1). A miss continues below. |
| 0 | Primary | Loading state: "Finding post…". For a t.co, pic.x.com or pic.twitter.com link it reads "Opening link…" until the short link resolves, then cross-fades to "Finding post…" (120 / 160). |
| 0 | Caption | "Finding post…" |
| 60 | Skeleton | The PostCard skeleton fades in (160, `ease.enter`) (6.23) |
| 4000 | Caption | "Still looking…" (cross-fade 160) |
| 7000 | Caption, skeleton | "Slow connection. Still trying…", and the footnote under the hero bar: "This is taking longer than usual. Your connection might be slow." Screen readers hear the caption once. |
| About 21000 | Lookup | Gives up when no source has answered: each has 15 s, and the next one joins in after 3 s (8.11). The `network` card shows next (8.2), with no silent retry. |
| R | PostCard | Ready (4.3). Images are never awaited: as soon as the post arrives, the avatar and the media thumbnails are prefetched with `Image.prefetch(urls, 'memory-disk')`, and each cross-fades in over 150 ms as it decodes. |

- **Short links** take up to 3 hops, with 15 s per request (8.11). The hint timeline runs from the original arrival and is never reset per hop.
- **A silent retry** (8.11) keeps the skeleton and the timeline running, with no reset.
- **Retry, Retry now and automatic retries** that the user sees restart the timeline at 0, with the skeleton (Recovery, 4.3).
- **Flags.** `loadPost()` in `src/core/posts.ts` reports `slow` at 4000 ms and `verySlow` at 7000 ms.
- **Reduce Motion.** The skeleton is static and spinners become a static `loader-circle` (4.5).
- **Mocks.** 1001 resolves after 900 ms. 5003 after 4000 ms, right at the "Still looking…" threshold, so that hint may not show. 5012 after 9000 ms shows both hints.

### 9.4 Number formats

All formatters live in `src/engine/format.ts`. They are pure and deterministic and don't use `Intl`: the app is English-only in v1, and `Intl` output differs between Hermes builds and OS versions. Numbers that update in place use tabular digits (the `numeric.*` type roles). Formatter output is copy too, so the copy test samples it (8.3.4).

**Sizes, times and counts**

| Function | Rule | Examples | Used for |
|---|---|---|---|
| `formatBytes(bytes)` | Decimal units (1000-based): B, KB, MB, GB, TB. Bytes as whole numbers. Under 10 in the unit: one decimal, with a trailing ".0" dropped. 10 and over: whole numbers. Rounding carries to the next unit. | 900 → "900 B"; 2_400_000 → "2.4 MB"; 24_117_248 → "24 MB"; 999_600 → "1 MB"; 3_400_000_000 → "3.4 GB" | Save labels, captions, notices, quality rows, the downloads list |
| `formatSpeed(bytesPerSecond)` | `formatBytes` + "/s". Empty at 0. | "2.1 MB/s", "850 KB/s" | Charge caption |
| `formatEta(seconds)` | Rounded up. Under 60 s: "{n} s left" (at least 1). Under 60 min: "{n} min left". Otherwise "{h} h {m} min left", or "{h} h left" on the hour. | "5 s left", "21 s left", "2 min left", "1 h 5 min left" | Charge caption |
| `formatDuration(ms)` | m:ss, or h:mm:ss from one hour | "0:05", "1:27", "1:02:03" | Type badges, quality subtitles |
| `formatCount(n)` | Under 1000 as is. Then K, M and B: one decimal under 100 ("12.8K"), whole from 100 ("128K"), trailing ".0" dropped | "999", "1.2K", "12.8K", "33.7K", "128K", "1.3M" | Stats row |
| `formatPercent(fraction)` | Rounded down, clamped to 0–100 | 0.6219 → "62%"; 0.999 → "99%" | The Charge, captions, "Stopped at 62%", the downloads list |

**Pairs, waits, dates and words**

| Function | Rule | Examples | Used for |
|---|---|---|---|
| `formatBytePair(done, total, { approximate })` | The unit comes from `total`. Each number gets one decimal under 100 in that unit and none from 100; a trailing ".0" is kept. `done` rounds down, so the pair never reads complete before the last byte. `total` rounds to nearest. `approximate` puts "~" before the total. | (14_930_000, 24_010_000) → "14.9 of 24.0 MB"; (400_000, 24_010_000) → "0.4 of 24.0 MB"; (54_200_000, 118_000_000) → "54.2 of 118 MB"; (412_000, 900_000) → "412 of 900 KB"; estimated total (14_930_000, 23_925_000) → "14.9 of ~23.9 MB" | The Charge's right label, the captions "14.9 of 24.0 MB · waiting" and "Paused at 62% · 14.9 of 24.0 MB", batch captions |
| `formatBytesPrecise(bytes)` | One number with the pair's rule | "24.0 MB", "4.3 MB", "118 MB", "3.4 GB" | "24.0 MB downloaded", the right label when there is no total ("14.9 MB") |
| `formatBitrate(bitsPerSecond)` | Decimal units. From 1,000,000 bits/s: Mbps with one decimal, a trailing ".0" dropped. Under that: whole kbps, rounded down, so it never reads "1000 kbps". Empty at 0 (GIF variants carry 0). | 2_200_000 → "2.2 Mbps"; 1_100_000 → "1.1 Mbps"; 550_000 → "550 kbps"; 280_000 → "280 kbps" | Quality rows, line 2 (6.14) |
| `formatCountdown(ms)` | Rounded up to whole seconds, as m:ss | 24_000 → "0:24"; 165_000 → "2:45"; 600_000 → "10:00" | "Retry now · 0:24" |
| `formatWait(ms)` | Rounded up. Up to 90 s: "{n} s". Over 90 s: "{n} min". | "24 s", "3 min" | "Retrying in 24 s", "Try again in 3 min" |
| `formatRelativeTime(date, now)` | Local time. Under 1 min, or up to 5 min in the future (clock skew): "now". Under 60 min: "{m}m". Under 24 h: "{h}h". Both rounded down. Same calendar year: "Mar 3". Earlier years: "Mar 3, 2024". | "now", "5m", "2h", "Mar 3", "Mar 3, 2024" | PostCard header |
| `formatDay(date, now)` | Local time, by the calendar: "Today" (also a date ahead of now), "Yesterday", the weekday up to 6 days back, then as `formatShortDate` | "Today", "Monday", "Mar 3", "Mar 3, 2024" | The days of the History (7.1) |
| `formatShortDate(date, now)` | "Mar 3" in the current year, "Mar 3, 2024" otherwise | "Mar 3", "Mar 3, 2024" | Stats row |
| `formatInteger(n)` | Whole number with comma thousands separators | 33_700 → "33,700" | Spoken stats, counts of 1000 or more ("1,204 items") |
| `plural(count, forms)` | `count === 1` picks `one`, anything else `other`. English only, no `Intl.PluralRules`. | — | Every `{ one, other }` key (10.4) |

- Month names are fixed English arrays: "Jan" to "Dec", and "January" to "December" in the spoken forms.
- Dates use the device's time zone (`Date` local time), for the day shown and for whether the year is the current one.

**Spoken forms** (`spoken*` functions next to the formatters that need one, for accessibility labels and values)

| Shown | Spoken |
|---|---|
| "24 MB" | "24 megabytes" |
| "14.9 of 24.0 MB" | "14.9 of 24 megabytes" (a trailing ".0" is dropped) |
| "900 B", "850 KB", "3.4 GB" | "900 bytes", "850 kilobytes", "3.4 gigabytes". Exactly 1 reads "1 megabyte". |
| "62%" | "62 percent" |
| "1:27", "1:02:03" | "1 minute 27 seconds", "1 hour 2 minutes 3 seconds" |
| "now", "5m", "2h", "Mar 3" | "just now", "5 minutes ago", "2 hours ago", "March 3" |
| "@nasa" | "at nasa" |

### 9.5 Transfer phases

The Charge (4.3, 6.15) shows these phases. The rows of the downloads list follow the same states with their own words (7.1).

| Phase | Trigger | Left label | Right label | Caption | Fill |
|---|---|---|---|---|---|
| Starting | Save pressed | "0%" | "Starting…" | — | The 56 pt seed |
| Waiting for a slot (on iOS: for space beside the others) | The save on screen starts behind 2 other running transfers | "0%" | "Starting…" | "Another save is still running" | Seed |
| First bytes | The response headers arrive | "1%" | "0.4 of 24.0 MB" | — | Real progress |
| Running | The speed is known after 1 s | "62%" | "14.9 of 24.0 MB" | "2.1 MB/s" | Real progress |
| ETA stable | ETA samples agree for 1.5 s | Same | Same | "2.1 MB/s · 5 s left" (9.1 MB at 2.1 MB/s is 4.3 s, rounded up) | Same |
| No Content-Length: the total is the size asked for before (10.3) | — | Percent of that size, held at "95%" at most | "14.9 of ~23.9 MB" | Speed only, no ETA | Capped at 0.95 |
| No total at all | — | Hidden | "14.9 MB" | Speed only | Seed, with the sheen still passing |
| Stalled | 2000 ms without bytes | Unchanged | "Waiting for the file…", or "Waiting for connection…" when offline | "14.9 of 24.0 MB · waiting" | Opacity 0.7 |
| Stalled 20 s, online | — | Same | Same | Same | One silent resume (8.11) |
| Stalled 40 s, online | — | "Stopped at 62%" | — | — | `download_failed` (8.7) |
| Saving to Photos | Last byte | Centered "Saving to Photos…" (Android: "Saving to Gallery…") | — | "24.0 MB downloaded" | 100% |
| Done | 4.3 Phase C | — | — | — | — |

- **Queue.** At most 2 transfers run at once (`MAX_CONCURRENT`). The save on the Save screen goes to the front of the queue but never stops one that's running. iOS gets all of them at once, except what wouldn't fit beside the others: it may put off a download that an app starts in the background, for example until the phone is charging and on Wi-Fi, and when the phone is locked there's no time left to start the rest.
- **Stalls** count only time in the app. iOS goes on with a download while it suspends the app, which hears of the bytes only on return. Android freezes an app that's left, and may cut its connections. So each return starts the 2, 20 and 40 s over. While more than 2 run on iOS, the 20 and 40 s count from the last byte any of them got, because iOS may load only some at a time.
- **Speed** is a moving average (0.7 old, 0.3 new) over progress events. It hides below 1 KB/s and while stalled.
- **ETA** is remaining bytes divided by the speed. It appears once three samples at least 500 ms apart agree within ±25%, recomputes once per second, and hides while stalled. The caption text swaps without animation (4.3).
- **Update rates.** Progress events arrive up to about 8 times per second, and the fill tweens over 130 ms (4.3). The labels update on each event. The caption changes at most once per second.
- **Batches.** The right label reads "2 of 4 saved". The caption reads "54.2 of 118 MB · 3.1 MB/s · 21 s left": the pair, speed and ETA across every selected item. Until the ETA settles, or with an estimated total, it keeps the pair: "54.2 of ~118 MB · 3.1 MB/s" (`progress.caption.batchSpeed`). A queued item's row reads "Waiting" (7.1).
- **The saving beat** lasts at least 300 ms (4.3). On iOS the first save can show the system Photos prompt during this phase. The Charge simply waits.

### 9.6 Pause and resume

**`DownloadTask` contract.** Every download is a `DownloadTask` from `expo-file-system` with `onProgress` and an abort signal. A `null` result from `downloadAsync()` or `resumeAsync()` means the task was paused, never a failure (`src/core/downloader.ts`).

| Pause | Trigger | Task | Dock | Labels | Haptic | Resume |
|---|---|---|---|---|---|---|
| Offline | expo-network reports no connection during a download, or a connection error arrives while it does (8.11) | `pauseAsync()` on each running task. Queued items stay queued. | Row 17: the warning notice with `wifi-off`, the frozen Charge, Cancel × enabled | Left "62%". Right "Waiting for connection…". Caption "Paused at 62% · 14.9 of 24.0 MB". | `warning`, once | 500 ms after expo-network reports a connection: `resumeAsync()` in queue order. The fill returns to `accent.fill` (220). No haptic. The Save header shows "Back online" for 1500 ms (6.22). |
| Cancel (the Undo window) | Cancel × | `pauseAsync()` | At C + 220 the ready layout (6.1), plus the Undo bar | "Paused · 62%" on the frozen Charge until the cross-fade | `tap` | **Undo**, or Save again with the same quality and selection: `resumeAsync()`, haptic `start` |

**The offline notice.** A `warning` NoticeRow with `wifi-off`, the title "You're offline" (`dock.notice.offlineTitle`) and the body "Your download continues when you're back" (`dock.notice.offlineBody`), as row 17 shows.

**Offline details**
- A save pressed while offline starts paused: left "0%", right "Waiting for connection…", and the row 17 notice.
- A task that can't resume restarts from 0. That happens when iOS produced no resume data (a pause before the first byte) or can't use it (what it kept can be gone by then), when the connection error reached an iOS task before expo-network reported the phone offline (the task failed and kept nothing, 8.7), or when the server answers 200 instead of 206. This is the only case where the fill may move backward: the Charge stays frozen while offline, then resets to the 56 pt seed (120 fade) when the download starts again and counts up.
- There is no time limit while offline. A paused download waits as long as the app keeps it, in the foreground or the background.
- Canceling during an offline pause uses the Undo flow below. **Undo** returns to the offline pause.

**The Undo window for a cancel**
- **Duration.** 5000 ms for one item. 8000 ms for a batch. 10000 ms while a screen reader is on. On Android every duration goes through `AccessibilityInfo.getRecommendedTimeoutMillis()` (6.21).
- **Messages.** "Download canceled" for one item. "Canceled 3 items" for a batch, counting the unfinished items. "Canceled 2 items · 2 saved" when some had already saved. Saved items are never undone.
- **During the window.** The job keeps its partial file and pause state. The Dock shows the ready layout. The job has no row in the downloads list. Press-and-hold or keyboard focus pauses the countdown (6.21).
- **Save during the window.** With the same quality and selection, it acts as **Undo**: the toast exits without committing and the Charge reappears at the paused value. With a different quality or selection, the cancel commits first and a new download starts.
- **Commit.** `cancel()`, the partial file is deleted and the job becomes `cancelled`, which no list shows. It happens when the window expires, when another toast replaces it, when the app goes to the background, when a different save starts (above), or when a new post replaces the Save screen. Nothing visible changes, because the Dock already shows `ready` (4.3).

### 9.7 Relaunch and return

**No download outlives the process.** `src/core/downloads.ts` keeps its jobs in memory only. When the app is killed, they go with it: a download it was in the middle of is simply gone, with no row to resume, retry or save, and nothing resumes by itself. What already reached Photos (Gallery) stays there, and the History (7.1) still lists it.

**Cleanup at launch.** After the first frame, `initDownloads()` deletes what the last run left: every folder and file in `caches/downloads` that no job of this run refers to (`clearTempDownloads()`), and what earlier versions kept in documents, their job records (`transfers.json`) and the Library (`removeLegacyFiles()`). The app opens on the History, or on the brand mark while there is none.

**Returning to a running app**

| Case | What happens |
|---|---|
| A transfer is still running | Nothing special. The Charge and the downloads list continue from the downloads store. On iOS the download went on while the app was suspended, and jumps to where it is. Where Android cut the connection, it goes on from the bytes it has (9.5). |
| iOS: a download finished while the app was in the background | Downloads use `deferBackgroundSessionCompletion: true`. On completion, JS notes the file and calls `acknowledgeBackgroundCompletionAsync()` in a `finally`, within the system's 25 s deadline. The save to Photos then runs at the next AppState `active`. It runs by itself when no permission prompt is needed (access already granted), or when the Save screen shows that post. Otherwise the job waits as **Ready to save**: its downloads list row offers **Save** (7.1). The tap saves, so the system prompt appears in context. Neither waits for a download's slot. |
| A post was still being looked up when the app was left | If the system cut the lookup off, it runs once more by itself (8.11). The skeleton stays. |
| iOS: Photos access was changed in Settings | iOS has ended the app, so this is a cold start: no post, and no downloads. The notice and the toast say before that the post has to be saved again (8.7, 8.9). |
| A transfer failed while the app was away | Its notice (on screen) and its row in the downloads list are already there on return. The haptic doesn't play (8.1). |
| An offline pause while away | It continues. The download resumes half a second after the app is back in front with a connection: Android's timers rest while the app is away, and iOS suspends the app. |
| An Undo window open when the app left | It committed at `background` (6.21) |
| `done` at least 2 s old, with a newly copied link | The clipboard notice appears (2.5) |

**QA**

| Scenario | Steps | Expected |
|---|---|---|
| Killed mid-download | Save 5003 and swipe X Downloader away at about 40% (Android: or `adb shell am kill com.jyflix.xvideo` while it's in the background). Reopen it. | Nothing resumes, and no row says anything about it. The app's caches hold no download. |
| Killed after saves | Save two links, swipe X Downloader away, reopen it | Both are under History, "Today", and still in Photos (Gallery). On Android, **Share** sends them. |
| iOS, left during a download | Save a long video on a real network, go home at 10%, return after a minute | It goes on from further ahead than 10%. Never "Download stopped", and no "Waiting for the file…" for longer than a moment. |
| iOS, left with several items | Save four long videos, go home, return once they had the time. Again, but lock the phone instead. | All four are saved, both times |
| iOS, finished in the background | Before X Downloader has Photos access, save a long video on a real network, go home at 10%, return after it finishes | The row "Ready to save" with **Save**. The tap shows the system prompt, then saves. With access already granted, the save runs by itself on return. |

### 9.8 Other loading states

| Where | While loading | Threshold | When it fails |
|---|---|---|---|
| Avatar (PostCard) | `bg.field` circle, or a rounded square for organizations: radius 10 at 40 pt | Fade 150 ms; cache hits are instant | `user` 20 in `text.tertiary` |
| Avatar in the no-media mini preview (8.5) | The same at 24 pt, with radius 6 for organizations | No fade | The monogram |
| Avatar with no URL (`avatarUrl` undefined: X Downloader loads avatars only from `pbs.twimg.com` and drops any other host) | The monogram at once, with no request and no fade | — | — |
| Thumbnails (tiles, MediaList, the quality sheet, the downloads list, the History) | `bg.field`, or `thumbnail.small` where the post provides one (tiles) | Fade 150 ms; cache hits are instant | `film` (video, GIF) or `image` (photo), 20 in `text.tertiary`, centered on the same fill |
| Empty thumbnail URL (`''`: X gave no image on `video.twimg.com` or `pbs.twimg.com`) | The failure look of the row above at once, with no request and no fade. MediaHero: 6.9. `Image.prefetch()` skips empty URLs. | — | — |
| MediaHero | `thumbnail.small` as the placeholder | Cross-fade 150 ms | `film` or `image` 28 on `bg.field` |
| Quality sheet | Ready on its first frame. The sizes were asked for with the post (10.3); one that comes late appears in its row. | — | — |
| Copy error details (crash screen) | "Copied" for 2 s (7.7) | — | — |

**Avatar monogram.** The fallback for an author with no usable avatar:
- The same shape and size as the avatar (circle, or for organizations radius 10 at 40 pt and 6 at 24 pt), filled `bg.field`.
- One character, centered: the first letter or digit of the display name, else of the handle, uppercased with `toLocaleUpperCase()`. `headline` (17 pt, 600) in the 40 pt avatar, `caption` (12 pt) in the 24 pt avatar, in `text.secondary`, with `allowFontScaling={false}` because the shape doesn't grow.
- When that character is "X", or when neither name nor handle has a letter or digit, the `user` icon (20, or 14 in the 24 pt avatar) shows instead, so no X-like glyph ever appears (0.2).
- It is decorative and hidden from screen readers; the header's label already carries the name (12.1).

---

## 10. Copy deck

### 10.1 Voice and tone

X Downloader talks like a calm, precise tool: short, plain and specific. It says what happened and what happens next, then gets out of the way.

1. **The no-sign-in rule comes first** (8.3). No string mentions signing in, logging in, signing up, accounts, following, requesting access, verifying age or cookies. There are no exceptions.
2. **Short.** Buttons are 1–3 words, plus an optional " · {size}". Captions and notice lines fit one line (8.1). Bodies are one or two sentences.
3. **Plain words.** No HTTP codes, "error", "invalid", "failed to", "URL", "request" or "server". "Failed" stands alone only as the status of a row in the downloads list (7.1), and otherwise appears only in counts ("1 save failed · Review"). "Error" appears only in the crash screen's "Copy error details" (7.7). The copied crash details (`crash.details`) are written for the developer, so they may hold codes and statuses. Rule 1 still applies to them.
4. **Facts without blame.** "The connection dropped", not "You lost your connection". "X needs a short break", not "Too many requests". Never "Sorry" and never "Oops".
5. **Who's who.** The app is "X Downloader", which always stays on one line, and never says "we", "us" or "our". The service is "X". Content is a "post". The person who posted is "the author" or "@handle". Never "Tweet", "Twitter" or "user".
6. **Sentence case** for every title, button, label and Android menu item. The exceptions are fixed: iOS menu items use title case, as iOS does ("Copy Link", "Share with Text"). The eyebrows "COPIED LINK" and "FROM X" and the tags "BEST" and "DATA SAVER" are all caps. The section headers in the quality sheet ("VIDEO 1 · 1:27") are all caps.
7. **Punctuation.**
   - A fragment has no period: titles, buttons, captions, toasts, notice titles ("Download canceled", "Not enough space").
   - A string with two or more sentences ends every sentence with a period ("Copied a link? Tap Paste.").
   - Bodies and footnotes are full sentences with periods. Three short lines have none: "Your download continues when you're back" (row 17), "X marked this post as sensitive" (6.9) and "Your history stays on this device" (7.1).
   - No exclamation marks, anywhere.
8. **Characters.** "…" (U+2026) only for something in progress ("Finding post…", "Saving…"). " · " (a middle dot with a space on each side) between facts, at most three facts in a row. "×" in dimensions ("1920 × 1080"). "~" directly before an estimated total ("14.9 of ~23.9 MB"). Apostrophes are straight ('), as in sections 0–7. Curly double quotes (“ ”) only around X's own words (8.3.6).
9. **Numbers** are digits, always ("1 item", "3 videos"), formatted by section 9.4. A space separates a number from its unit ("24 MB", "5 s left").
10. **Platform words.** "Photos" on iOS, "Gallery" on Android (10.3). The iOS paste button is the system's "Paste"; ours is "Paste link" (Android, and the iOS fallback).
11. **Tone by moment.** Success is quiet ("Saved to Photos"). Facts about a post are neutral. Fixable problems say how to fix them in the primary button. Nothing is urgent, and nothing is cute.
12. **Screen readers** hear full words: units spelled out ("24 megabytes", "62 percent"), "at nasa" for "@nasa", and a pause (", " or ". ") for " · ". Labels never repeat the role ("button") and never contain symbols.

### 10.2 Input hints

The live caption of the SmartInput (variant C, 6.2, 8.6). `parseInput()` decides the row. Keys are in 10.4, groups `input` and `error`. An empty input, a link to a post or a short link, and text that isn't a link while it is typed show no caption: the field carries no icon either.

| Parsed input | Caption icon | Caption | Key |
|---|---|---|---|
| `x_other`: profile | `info` | "That's a profile, not a post" | `input.hint.notPost` + `input.thing.profile` |
| `x_other`: list | `info` | "That's a list, not a post" | `input.thing.list` |
| `x_other`: community | `info` | "That's a community, not a post" | `input.thing.community` |
| `x_other`: search | `info` | "That's a search, not a post" | `input.thing.search` |
| `x_other`: hashtag | `info` | "That's a hashtag page, not a post" | `input.thing.hashtag` |
| `x_other`: messages | `info` | "That's Messages, not a post" | `input.thing.messages` |
| `x_other`: home | `info` | "That's X's home page, not a post" | `input.thing.home` |
| `x_other`: other | `info` | "That's an X page, not a post" | `input.thing.other` |
| `x_other`: space | `info` | "Spaces can't be saved" | `error.cantSave.space` |
| `x_other`: broadcast | `info` | "Live broadcasts can't be saved" | `error.cantSave.broadcast` |
| `x_other`: article | `info` | "Articles can't be saved" | `error.cantSave.article` |
| `other_site`, a known site | `info` | "X Downloader can't open YouTube links" | `input.hint.otherSite` |
| `other_site`, any other host | `info` | "X Downloader only works with X" | `input.hint.otherSiteUnknown` |
| `invalid`, after Find post, Go or a paste | `info` | "Paste a link to a post on X", with the `status.warning` outline | `input.hint.invalid` |
| Android Paste link, nothing usable | `info` | "No X link on your clipboard" | `input.hint.clipboardEmpty` |
| Android Paste link, the read failed | `info` | "Couldn't read the clipboard" | `input.hint.clipboardFailed` |

- **Site names** come from the known-site list in `src/engine/links.ts` and are used exactly as written there: YouTube, Instagram, TikTok, Facebook, Threads, Reddit, Bluesky, Vimeo, Twitch, LinkedIn, Snapchat, Pinterest, Dailymotion, Tumblr, Discord, Spotify, Telegram. The pattern needs no article, so "Instagram" reads as well as "YouTube".
- **`{thing}`** is shared with the card body "It opens {thing}. Try a link to a post instead." (8.5).
- **Length.** Every hint fits the caption row's one line at font scale 1.0 (46 characters at most). At larger sizes it wraps to two lines and the Dock grows upward.
- **Near-misses** are links to X that aren't posts (`x_other`). Text that isn't a link at all is `invalid`, and gets no hint until it is submitted.

### 10.3 Label rules

**Save button** (`dockModel`, rows 7 and 9–12)

| Selection | Label | Example |
|---|---|---|
| One video, GIF or photo | "Save video", "Save GIF", "Save photo" | **Save video · 24 MB** |
| Several items of one type | "Save {count} videos", "Save {count} GIFs", "Save {count} photos" | **Save 4 videos · 118 MB** |
| Several items of mixed types | "Save {count} items" | **Save 3 items · 41 MB** |
| Nothing selected (row 12) | "Select items to save", disabled | — |

- **Size suffix.** " · {size}" is added whenever the size of every selected item is known. A photo's never is, so it reads **Save photo**.
- **Where sizes come from.** X names a bitrate for each quality, but it's a ceiling: bitrate × duration comes out 2 to 12 times bigger than the file. So once the post is found, the app asks X's file server for the size of each video and GIF, without the file (`HEAD`, `src/engine/file-sizes.ts`). The post waits for the answers for 400 ms at most (`fileSizes`, 9.1). Each later one fills its size in where it belongs: in the label, the caption and the quality rows, and in a save that already runs (`learnSizes`). A size nobody tells stays unknown: the label, the caption and the quality rows go without it, and the free space isn't checked before the download.
- **"~" marks an estimated total** while a download runs whose response gave no Content-Length: "14.9 of ~23.9 MB". Every other size is exact, with neither "~" nor "about".
- **Counts** use the plural forms in 10.4 ("1 item", "2 items"). A count of 1 is never written for a Save label; it uses the type word instead.
- **Retry labels.** **Retry** for one item or a whole stopped transfer. **Retry 1 item** or **Retry {count} items** after a partial batch.
- **QualityChip** values are "1080p" (any variant label), or "Best", "Saver" or "Mixed" for batches (6.6). A batch with no smaller file to pick always reads "Best".

**Fitting**

- A label never truncates. When it doesn't fit on one line (font scale 1.3 and up, or a narrow phone), the visible " · {size}" is dropped first; the accessibility label keeps it. If it still doesn't fit, the label wraps to two lines and the button grows.
- Names and handles truncate at the end. Links truncate in the middle (6.2). Post text truncates by line count (6.7). Error titles, bodies and notices never truncate; they wrap.

**Photos and Gallery**

"Photos" means the iOS Photos app. On Android, every string that names it says "Gallery" instead. In `strings.ts` these strings are `{ ios, android }` pairs, so the difference is reviewed text, not a search-and-replace. The media type "photos" (lowercase) never changes. In the tour's sentence it's "your gallery", because Android has no one app of that name.

| Key | iOS | Android |
|---|---|---|
| `dock.caption.video` | "{quality} · Saves to Photos" | "{quality} · Saves to Gallery" |
| `dock.caption.gif` | "Saves to Photos as a looping video" | "Saves to Gallery as a looping video" |
| `dock.caption.photo` | "Full size · Saves to Photos" | "Full size · Saves to Gallery" |
| `progress.savingPhotos` | "Saving to Photos…" | "Saving to Gallery…" |
| `success.saved` | "Saved to Photos" | "Saved to Gallery" |
| `success.savedSize` | "Saved to Photos · {size}" | "Saved to Gallery · {size}" |
| `tour.save.text` | "Videos, photos and GIFs go to Photos, in the best quality X has." | "Videos, GIFs and photos go to your gallery, in the best quality X has." |
| `error.permission.title` | "X Downloader can't add to Photos" | "X Downloader can't add to Gallery" |
| `error.permission.bodyBlocked` | "Allow access, then save this post again." | "Saving continues once Storage access is on." |
| `error.saveFailed.title` | "Couldn't save to Photos" | "Couldn't save to Gallery" |
| `toast.fileGone` | "Share it from Photos instead" | "Can't find it in Gallery" |
| `toast.allowAccess` | "Allow Photos access, then save again" | "Allow storage access to save" |
| `a11y.dock.cancelDisabled` | "Saving to Photos can't be canceled" | "Saving to Gallery can't be canceled" |
| `a11y.progress.saving` | "Saving to Photos" | "Saving to Gallery" |
| `a11y.success.photos` | "Saved to Photos" | "Saved to Gallery" |

Other platform pairs (the menus, the tour) are marked in the Android column of 10.4.

### 10.4 Strings (`src/copy/strings.ts`)

**Format**

- `strings` is one `as const` object, grouped as below. A key is the dotted path to a string, a `{ ios, android }` pair or a `{ one, other }` pair. Plural pairs are listed here as two rows, `.one` and `.other`.
- `t(key, params)` fills `{placeholders}` and picks the platform side. `tp(key, count, params)` picks the plural form with `plural()` (9.4) and fills `{count}` with `formatInteger(count)`.
- Placeholders always receive formatted text: `{size}` is "24 MB", `{percent}` is "62%", `{pair}` is "14.9 of 24.0 MB", `{handle}` has no "@", `{time}` is "2h", `{bitrate}` is "2.2 Mbps" or "550 kbps" (`formatBitrate`, 9.4).
- The Android column is empty when Android uses the iOS text. "iOS only" and "Android only" mark strings that exist on one platform.
- Visible text lives in its area's group. Text that is only spoken lives in `a11y`.
- "—" under Where marks a string that nothing in the app shows or speaks.
- Every string here is covered by the copy test (8.3.4).
- No line ends inside "X Downloader", because "X" alone is the service, nor in the tour's texts inside the name of a button ("Share via", "Copy link", "Paste link") or after "In" (except in iOS's two largest text sizes, where the line has no room for both). `strings.ts` has a no-break space there (U+00A0), and this table a plain one. The one exception is `crash.details`, which gets pasted elsewhere.

#### save

| Key | Text | Android, when different | Where |
|---|---|---|---|
| `save.header.title` | "X Downloader" | | Save header wordmark (6.30) |
| `save.home.offline` | "You can still paste a link. X Downloader finds it when you're back online." | | The idle canvas's line while offline (7.1, 7.8) |

#### tour

The words of the tour (7.10).

| Key | Text | Android, when different | Where |
|---|---|---|---|
| `tour.title` | "How it works" | | The tour's header; the button in the Save header that opens it (6.30) |
| `tour.skip` | "Skip" | | The header, on the first two steps |
| `tour.next` | "Next" | | The button, on the first two steps |
| `tour.done` | "Get started" | | The button, on the last step |
| `tour.privacy` | "Privacy policy" | | The header, on the last step |
| `tour.share.title` | "Share a video from X" | | Step 1. The most common case. That GIFs and photos work too is in step 3 |
| `tour.share.text` | "Tap Share, then Share via, and choose X Downloader." | "Tap Share under the post, then choose X Downloader." | Step 1. On an iPhone, X's own menu comes first |
| `tour.share.hint` | "Not there? Tap More at the end of the row." | "Not there? Tap Share via or More to see every app." | The small line of step 1 |
| `tour.paste.title` | "Or copy its link" | | Step 2 |
| `tour.paste.text` | "Tap Share, then Copy link. In X Downloader, tap Paste." | "Tap Share, then Copy link. In X Downloader, tap Paste link." | Step 2 |
| `tour.save.title` | "Then tap Save" | | Step 3 |
| `tour.save.text` | "Videos, photos and GIFs go to Photos, in the best quality X has." | "Videos, GIFs and photos go to your gallery, in the best quality X has." | Step 3 |
| `tour.picture.copyLink` | "Copy link" | | X's name for it, in the picture of step 2, and on the iPhone in that of step 1 |
| `tour.picture.shareVia` | "Share via" | iOS only | X's name for the way to the phone's sheet, in the picture of step 1 |
| `tour.picture.link` | "x.com/name/status/1234567890" | | The link in the picture of step 2, cut off at the end of its chip |
| `tour.picture.paste` | "Paste" | "Paste link" | The button in the picture of step 2 |

#### dock

| Key | Text | Android, when different | Where |
|---|---|---|---|
| `dock.notice.nudge` | "Copied a link? Tap Paste." | iOS only | `nudge` notice (6.3, row 1) |
| `dock.notice.suggestionEyebrow` | "COPIED LINK" | Android only | `suggestion` notice (6.3, row 3) |
| `dock.notice.offlineTitle` | "You're offline" | | Row 17 notice title |
| `dock.notice.offlineBody` | "Your download continues when you're back" | | Row 17 notice body |
| `dock.primary.pasteLink` | "Paste link" | | Android primary (rows 3–4); the iOS fallback when the system Paste control isn't available (6.1) |
| `dock.primary.findPost` | "Find post" | | Row 5 |
| `dock.primary.findingPost` | "Finding post…" | | Row 6 loading label |
| `dock.primary.openingLink` | "Opening link…" | | Row 6, short links |
| `dock.primary.saveVideo.one` | "Save video" | | Rows 7, 11 (10.3) |
| `dock.primary.saveVideo.other` | "Save {count} videos" | | Row 11 |
| `dock.primary.saveGif.one` | "Save GIF" | | Row 9 |
| `dock.primary.saveGif.other` | "Save {count} GIFs" | | Row 11 |
| `dock.primary.savePhoto.one` | "Save photo" | | Row 10 |
| `dock.primary.savePhoto.other` | "Save {count} photos" | | Row 11 |
| `dock.primary.saveItems` | "Save {count} items" | | Row 11, mixed types (count is 2 or more) |
| `dock.primary.sizeSuffix` | " · {size}" | | Appended per 10.3: "Save video · 24 MB", "Save 4 videos · 118 MB" |
| `dock.primary.selectItems` | "Select items to save" | | Row 12, disabled |
| `dock.primary.copyText` | "Copy text" | | Row 26: a post of text only (copies its text) |
| `dock.primary.backToX` | "Back to X" | Android only | Row 21 |
| `dock.caption.suggestion` | "Tap Paste link to check this post" | Android only | Row 3 |
| `dock.caption.finding` | "Finding post…" | | Row 6 |
| `dock.caption.stillLooking` | "Still looking…" | | Row 6 at 4 s |
| `dock.caption.slow` | "Slow connection. Still trying…" | | Row 6 at 7 s |
| `dock.caption.video` | "{quality} · Saves to Photos" | "{quality} · Saves to Gallery" | Row 7: "Best quality · Saves to Photos" |
| `dock.caption.qualityBest` | "Best quality" | | `{quality}` for the best variant |
| `dock.caption.qualitySaver` | "Data saver" | | `{quality}` for the Data saver variant. Any other pick uses its label, such as "720p". |
| `dock.caption.gif` | "Saves to Photos as a looping video" | "Saves to Gallery as a looping video" | Row 9 |
| `dock.caption.photo` | "Full size · Saves to Photos" | "Full size · Saves to Gallery" | Row 10 |
| `dock.caption.selected` | "{selected} of {total} selected · {size}" | | Row 11: "4 of 4 selected · 118 MB" |
| `dock.caption.selectedCount` | "{selected} of {total} selected" | | Row 11 when no size is known (photos rarely have one): "3 of 4 selected" |
| `dock.caption.fromLink` | "{selected} of {total} selected · from your link" | | Row 11, from a `/video/2` link: "1 of 4 selected · from your link" |
| `dock.caption.selectHint` | "Tap items to choose what to save" | | Row 12 |
| `dock.caption.anotherRunning` | "Another save is still running" | | Row 22; a save waiting for a slot (9.5) |
| `dock.caption.textOnly` | "Text only · Copies to your clipboard" |  | Row 26 |

#### input

| Key | Text | Android, when different | Where |
|---|---|---|---|
| `input.placeholder` | "Paste an X link" | | Rows 1–4 |
| `input.placeholderNext` | "Paste the next link" | | Rows 14–22 |
| `input.lift.byHandle` | "Post by @{handle}" | | Link Lift line 1 (6.2): "Post by @nasa" |
| `input.lift.noHandle` | "X post" | | Link Lift for `/i/status/` links |
| `input.hint.invalid` | "Paste a link to a post on X" | | 10.2 |
| `input.hint.notPost` | "That's {thing}, not a post" | | 10.2 |
| `input.hint.otherSite` | "X Downloader can't open {site} links" | | 10.2 |
| `input.hint.otherSiteUnknown` | "X Downloader only works with X" | | 10.2 |
| `input.hint.clipboardEmpty` | "No X link on your clipboard" | Android only | 10.2 |
| `input.hint.clipboardFailed` | "Couldn't read the clipboard" | Android only | 10.2 |
| `input.thing.profile` | "a profile" | | `{thing}` |
| `input.thing.list` | "a list" | | `{thing}` |
| `input.thing.community` | "a community" | | `{thing}` |
| `input.thing.search` | "a search" | | `{thing}` |
| `input.thing.hashtag` | "a hashtag page" | | `{thing}` |
| `input.thing.messages` | "Messages" | | `{thing}` |
| `input.thing.home` | "X's home page" | | `{thing}` |
| `input.thing.other` | "an X page" | | `{thing}` |

#### post

| Key | Text | Android, when different | Where |
|---|---|---|---|
| `post.handleTime` | "@{handle} · {time}" | | PostCard header: "@nasa · 2h" (6.7) |
| `post.replyingTo` | "Replying to @{handle}" | | PostCard |
| `post.more` | "more" | | Inline text expander |
| `post.menu.openInX` | "Open in X" | | `•••` menu |
| `post.menu.copyLink` | "Copy Link" | "Copy link" | `•••` menu |
| `post.menu.copyText` | "Copy Text" | "Copy text" | `•••` menu |
| `post.menu.shareLink` | "Share Link" | "Share link" | `•••` menu |
| `post.menu.shareText` | "Share Text" | "Share text" | `•••` menu: shares the post's text |
| `post.badge.gif` | "GIF" | | Type badges (6.9, 6.12, 6.13), and the downloads list's thumbnails (7.1) |
| `post.tile.unavailable` | "Unavailable" | | MediaTile (6.12) |
| `post.list.video` | "Video {index} · {duration}" | | MediaList row label (6.13): "Video 1 · 1:27" |
| `post.list.gif` | "GIF {index}" | | MediaList row label: "GIF 3" |
| `post.list.photo` | "Photo {index}" | | MediaList row label: "Photo 4" |
| `post.list.detail` | "{quality} · {size}" | | MediaList line 2: "1080p · 24 MB". GIF and photo rows show just `{size}`, or nothing when it isn't known. |
| `post.sensitive.title` | "Sensitive content" | | Sensitive cover (6.9) |
| `post.sensitive.body` | "X marked this post as sensitive" | | Sensitive cover |
| `post.sensitive.show` | "Show" | | Sensitive cover button |
| `post.skeleton.slow` | "This is taking longer than usual. Your connection might be slow." | | Skeleton footnote at 7 s (6.23) |

#### quality

| Key | Text | Android, when different | Where |
|---|---|---|---|
| `quality.title` | "Quality" | | `/quality` sheet title (6.14) |
| `quality.subtitle.video` | "Video · {duration}" | | Single-video subtitle: "Video · 1:27" |
| `quality.subtitle.selected.one` | "1 video selected" | | Batch subtitle |
| `quality.subtitle.selected.other` | "{count} videos selected" | | Batch subtitle: "3 videos selected" |
| `quality.tag.best` | "BEST" | | Row tag |
| `quality.tag.dataSaver` | "DATA SAVER" | | Row tag |
| `quality.row.detail` | "{width} × {height} · {bitrate}" | | Row line 2: "1920 × 1080 · 2.2 Mbps", "854 × 480 · 550 kbps" |
| `quality.segment.best` | "Best" | | Batch control |
| `quality.segment.dataSaver` | "Data saver" | | Batch control |
| `quality.overrides.one` | "1 video set separately" | | Batch line |
| `quality.overrides.other` | "{count} videos set separately" | | Batch line |
| `quality.section` | "VIDEO {index} · {duration}" | | Batch section header: "VIDEO 1 · 1:27" |
| `quality.chip.best` | "Best" | | QualityChip, batch (6.6) |
| `quality.chip.saver` | "Saver" | | QualityChip, batch |
| `quality.chip.mixed` | "Mixed" | | QualityChip, batch |

#### progress

| Key | Text | Android, when different | Where |
|---|---|---|---|
| `progress.starting` | "Starting…" | | Charge right label (9.5) |
| `progress.waitingX` | "Waiting for the file…" | | Stalled (4.3), on the Charge and in the downloads list (7.1) |
| `progress.waitingConnection` | "Waiting for connection…" | | Stalled or paused offline, on the Charge and in the downloads list; the offline resolve caption (8.2) |
| `progress.savingPhotos` | "Saving to Photos…" | "Saving to Gallery…" | Saving phase |
| `progress.downloaded` | "{size} downloaded" | | Saving caption: "24.0 MB downloaded" |
| `progress.paused` | "Paused · {percent}" | | Cancel pause: "Paused · 62%" |
| `progress.stopped` | "Stopped at {percent}" | | Failed: "Stopped at 62%" |
| `progress.batchSaved` | "{saved} of {total} saved" | | Batch right label: "2 of 4 saved" |
| `progress.caption.speedEta` | "{speed} · {eta}" | | Row 14: "2.1 MB/s · 5 s left" |
| `progress.caption.batch` | "{pair} · {speed} · {eta}" | | "54.2 of 118 MB · 3.1 MB/s · 21 s left" |
| `progress.caption.batchSpeed` | "{pair} · {speed}" | | A batch before its ETA settles, or with an estimated total: "54.2 of ~118 MB · 3.1 MB/s" |
| `progress.caption.waiting` | "{pair} · waiting" | | Row 15: "14.9 of 24.0 MB · waiting" |
| `progress.caption.paused` | "Paused at {percent} · {pair}" | | Row 17: "Paused at 62% · 14.9 of 24.0 MB" |

The numbers themselves ("62%", "14.9 of 24.0 MB", "0.4 of 24.0 MB", "0%", "5 s left") come from the 9.4 formatters.

#### success

| Key | Text | Android, when different | Where |
|---|---|---|---|
| `success.saved` | "Saved to Photos" | "Saved to Gallery" | A saved row of the downloads list (7.1), when its size isn't known |
| `success.savedSize` | "Saved to Photos · {size}" | "Saved to Gallery · {size}" | A saved row, with the file's measured size: "Saved to Photos · 23 MB" |
| `success.shareTitle.video` | "Share video" | | Android share-sheet title (`dialogTitle`) for every Share of a file; the spoken label of a saved row's Share |
| `success.shareTitle.gif` | "Share GIF" | | Same |
| `success.shareTitle.photo` | "Share photo" | | Same |

#### error

Section 8 is the source for when each string shows.

| Key | Text | Android, when different | Where |
|---|---|---|---|
| `error.notFound.title` | "This post doesn't exist anymore" | | 8.2 |
| `error.notFound.body` | "It may have been deleted, or the link may be incomplete." | | 8.2 |
| `error.notFound.unsureTitle` | "Couldn't find this post" | | 8.2 |
| `error.notFound.unsureBody` | "It may have been deleted, or X may be having trouble. Try again in a moment." | | 8.2 |
| `error.brokenLink.title` | "This link doesn't work" | | 8.2 |
| `error.brokenLink.body` | "The short link doesn't open anything on X. Try copying the post's link again." | | 8.2 |
| `error.rateLimited.title` | "X needs a short break" | | 8.2 |
| `error.rateLimited.body` | "X is limiting how often posts can load. X Downloader will try again by itself." | | 8.2, wait ≤ 90 s |
| `error.rateLimited.bodyLong` | "X is limiting how often posts can load. Try again in a few minutes." | | 8.2, wait > 90 s |
| `error.rateLimited.caption` | "Retrying in {wait}" | | "Retrying in 24 s" |
| `error.rateLimited.captionLong` | "Try again in {wait}" | | "Try again in 3 min" |
| `error.rateLimited.retryNow` | "Retry now · {countdown}" | | "Retry now · 0:24" |
| `error.rateLimited.retryNowPlain` | "Retry now" | | Spoken label of the countdown primary |
| `error.offline.title` | "You're offline" | | 8.2 |
| `error.offline.body` | "X Downloader will find this post as soon as you're back online." | | 8.2 |
| `error.network.title` | "Couldn't reach X" | | 8.2 |
| `error.network.body` | "X didn't answer. Check your connection, then try again." | | 8.2 |
| `error.network.bodyTimeout` | "X took too long to answer. Try again in a moment." | | 8.2 |
| `error.network.bodyServer` | "X is having trouble right now. Try again in a moment." | | 8.2 |
| `error.xChanged.title` | "X changed something on their side" | | 8.2 |
| `error.xChanged.body` | "X Downloader can't read this post right now. If trying again doesn't help, an update usually does." | | 8.2 |
| `error.unknown.title` | "Something went wrong" | | 8.2 |
| `error.unknown.body` | "X Downloader couldn't load this post. Try again in a moment." | | 8.2 |
| `error.unavailable.protected.title` | "These posts are protected" | | 8.4 (W8) |
| `error.unavailable.protected.body` | "The author limits who can see their posts, so X Downloader can't get this one." | | 8.4 |
| `error.unavailable.suspended.title` | "The author is suspended" | | 8.4 |
| `error.unavailable.suspended.body` | "X has suspended the author, so this post and its media aren't available." | | 8.4 |
| `error.unavailable.ageRestricted.title` | "X restricts this media" | | 8.4 |
| `error.unavailable.ageRestricted.body` | "X doesn't share restricted media with other apps, so X Downloader can't save it." | | 8.4 |
| `error.unavailable.sensitive.title` | "X is hiding this media" | | 8.4 |
| `error.unavailable.sensitive.body` | "X marked this media as sensitive and doesn't make it available, so X Downloader can't save it." | | 8.4 |
| `error.unavailable.withheld.title` | "Not available in your country" | | 8.4 |
| `error.unavailable.withheld.body` | "X withheld this post where you are, so X Downloader can't get it." | | 8.4 |
| `error.unavailable.violatedRules.title` | "X removed this post" | | 8.4 |
| `error.unavailable.violatedRules.body` | "X says it broke the X Rules, so its media isn't available anymore." | | 8.4 |
| `error.unavailable.deleted.title` | "This post was deleted" | | 8.4 |
| `error.unavailable.deleted.body` | "It isn't on X anymore, so there's nothing to save." | | 8.4 |
| `error.unavailable.mediaRemoved.title` | "X removed this media" | | 8.4 |
| `error.unavailable.mediaRemoved.body` | "X disabled the media in this post, usually after a copyright report. The post itself is still up." | | 8.4 |
| `error.unavailable.other.title` | "This post isn't available" | | 8.4 |
| `error.unavailable.other.body` | "X isn't showing this post right now, so X Downloader can't get it." | | 8.4 |
| `error.fromX.label` | "FROM X" | | "From X" block label (6.18, 8.3.6) |
| `error.noMedia.title` | "No video in this post" | | 8.5: `text_only`, `link_card`, `poll` |
| `error.noMedia.textOnly` | "It's text only, so there's nothing to save." | | 8.5 |
| `error.noMedia.linkCard` | "It shares a link preview, which X Downloader can't save." | | 8.5 |
| `error.noMedia.poll` | "It's a poll, so there's nothing to save." | | 8.5 |
| `error.noMedia.broadcast` | "This post links to a live broadcast, which X doesn't offer as a file." | | 8.5 |
| `error.noMedia.space` | "This post links to a Space. X Downloader saves videos, GIFs and photos." | | 8.5 |
| `error.noMedia.streamOnlyTitle` | "This video can't be saved" | | 8.5 |
| `error.noMedia.streamOnly` | "X only streams it, so there's no file to download." | | 8.5 |
| `error.cantSave.space` | "Spaces can't be saved" | | 8.5 title; 10.2 hint |
| `error.cantSave.broadcast` | "Live broadcasts can't be saved" | | 8.5 title; 10.2 hint |
| `error.cantSave.article` | "Articles can't be saved" | | 8.5 title; 10.2 hint |
| `error.cantSave.body` | "X Downloader saves videos, GIFs and photos from posts." | | 8.5, links to Spaces, broadcasts and articles |
| `error.noLink.title` | "No X link found" | | 8.5 (7.2) |
| `error.noLink.body` | "The shared text doesn't include a link to a post on X." | | 8.5 |
| `error.otherSite.title` | "X Downloader only works with X" | | 8.5 (7.2) |
| `error.otherSite.body` | "This link opens {site}. Try a link to a post on X instead." | | 8.5 |
| `error.otherSite.bodyUnknown` | "This link opens another website. Try a link to a post on X instead." | | 8.5 |
| `error.notPost.title` | "This link isn't a post" | | 8.5 |
| `error.notPost.body` | "It opens {thing}. Try a link to a post instead." | | 8.5 |
| `error.downloadStopped.title` | "Download stopped at {percent}" | | 8.7 (W9): "Download stopped at 62%" |
| `error.downloadStopped.body` | "The connection dropped." | | 8.7 |
| `error.downloadNotStarted.title` | "Couldn't start the download" | | 8.7 |
| `error.downloadNotStarted.bodyRefused` | "The file didn't come through." | | 8.7 |
| `error.transferUnknown.title` | "Couldn't finish this save" | | 8.7, `unknown` during a transfer |
| `error.transferUnknown.body` | "X Downloader hit an unexpected problem." | | 8.7 |
| `error.storage.title` | "Not enough space" | | 8.7 |
| `error.storage.body.video` | "Free up about {size} to save this video." | | 8.7 |
| `error.storage.body.gif` | "Free up about {size} to save this GIF." | | 8.7 |
| `error.storage.body.photo` | "Free up about {size} to save this photo." | | 8.7 |
| `error.storage.body.batch` | "Free up about {size} to save these items." | | 8.7 |
| `error.storage.body.batchSome` | "Saved {saved} of {total}. Free up about {size} more." | | 8.7 |
| `error.permission.title` | "X Downloader can't add to Photos" | "X Downloader can't add to Gallery" | 8.7 |
| `error.permission.bodyBlocked` | "Allow access, then save this post again." | "Saving continues once Storage access is on." | 8.7. Android: the save runs by itself on return once access is on. iOS ends the app when the access changes |
| `error.permission.bodyAsk` | "X Downloader needs storage access to save." | Android only | 8.7, Android 10 and older |
| `error.saveFailed.title` | "Couldn't save to Photos" | "Couldn't save to Gallery" | 8.7 |
| `error.saveFailed.body.video` | "You can still share the video." | | 8.7, with Share instead |
| `error.saveFailed.body.gif` | "You can still share the GIF." | | 8.7, with Share instead |
| `error.saveFailed.body.photo` | "You can still share the photo." | | 8.7, with Share instead |
| `error.saveFailed.body.batch` | "The downloads are kept for a retry." | | 8.7, with Retry |
| `error.partial.download` | "Saved {saved} of {total} · {failed} couldn't download" | | 8.8: "Saved 3 of 4 · 1 couldn't download" |
| `error.partial.save` | "Saved {saved} of {total} · {failed} couldn't be saved" | | 8.8 |
| `error.action.tryAnotherLink` | "Try another link" | | Dock primary (W8) |
| `error.action.openInX` | "Open in X" | | Card secondary (W8, rendered with `arrow-up-right`) |
| `error.action.retry` | "Retry" | | Dock primary |
| `error.action.tryAgain` | "Try again" | | `unknown` (8.2) |
| `error.action.checkUpdates` | "Check for updates" | | `x_changed` card secondary (8.2) |
| `error.action.knownProblems` | "Known problems" | | `unknown` card secondary (8.2) |
| `error.action.allowAccess` | "Allow access" | | Permission notice and toast: the system settings (`Linking.openSettings()`), or the system prompt again where it can still ask (Android 10 and older) |
| `error.action.shareInstead` | "Share instead" | | `save_failed` notice (8.7) |
| `error.action.saveIn` | "Save in {label}" | | Storage notice: "Save in 480p" |
| `error.action.saveSmaller` | "Save smaller version" | | Storage notice, a variant without a resolution |
| `error.action.retryItems.one` | "Retry 1 item" | | Row 25 |
| `error.action.retryItems.other` | "Retry {count} items" | | Row 25 |

#### transfers

| Key | Text | Android, when different | Where |
|---|---|---|---|
| `transfers.list.title` | "Downloads" | | The downloads list's header on the Save canvas (7.1) |
| `transfers.list.clear` | "Clear" | | Tertiary in the list's header: clears every finished row, with Undo ("Undo clear") |
| `transfers.kind.video` | "Video {index} of {total}" | | Spoken only: the label of a downloads-list row of a post with several items, "Video 2 of 3" |
| `transfers.kind.gif` | "GIF {index} of {total}" | | Same |
| `transfers.kind.photo` | "Photo {index} of {total}" | | Same |
| `transfers.status.waiting` | "Waiting" | | A row's status in the downloads list (7.1) |
| `transfers.status.saving` | "Saving…" | | A row's status, over the full bar |
| `transfers.status.failed` | "Failed" | | A row's status |
| `transfers.status.readyToSave` | "Ready to save" | | A row's status: iOS finished the download in the background and it isn't saved yet (9.7) |
| `transfers.action.retry` | "Retry" | | — |
| `transfers.action.save` | "Save" | | The spoken label of a "Ready to save" row's button |
| `transfers.action.remove` | "Remove" | | A downloads-list row's swipe action and long-press action: takes it off the list, with Undo |
| `transfers.share.withText` | "Share with Text" | "Share with text" | Share menu of a downloads-list row whose post has text |
| `transfers.share.videoOnly` | "Share Video Only" | "Share video only" | The same menu, a video |
| `transfers.share.gifOnly` | "Share GIF Only" | "Share GIF only" | The same menu, a GIF |
| `transfers.share.photoOnly` | "Share Photo Only" | "Share photo only" | The same menu, a photo |
| `transfers.type.video` | "Video" | | Shown in the History's rows, "Video · 0:31 · 23 MB" (7.1), and as the quality sheet's subtitle when the video has no duration (6.14). Spoken: the item in a row of either list, and lowered in "Retry video 2" |
| `transfers.type.gif` | "GIF" | | The same; "Retry GIF 1" |
| `transfers.type.photo` | "Photo" | | The same; "Retry photo 4" |
| `transfers.pill.savedVideo` | "Saved video" | | Spoken only: a save that isn't on the Dock ended (12.2) |
| `transfers.pill.savedGif` | "Saved GIF" | | Same |
| `transfers.pill.savedPhoto` | "Saved photo" | | Same |
| `transfers.pill.savedItems` | "Saved {count} items" | | Same, a batch: "Saved 2 items" |
| `transfers.pill.failed.one` | "1 save failed" | | Spoken only: a save that isn't on the Dock failed (12.2) |
| `transfers.pill.failed.other` | "{count} saves failed" | | Same |

#### history

| Key | Text | Android, when different | Where |
|---|---|---|---|
| `history.title` | "History" | | The header of what was saved before this visit (7.1). Its Clear is `transfers.list.clear` |
| `history.showMore` | "Show more" | | Under the History, while it has older items |
| `history.private` | "Your history stays on this device" | | At the end of the History |

#### toast

| Key | Text | Android, when different | Where |
|---|---|---|---|
| `toast.undo` | "Undo" | | Undo bar action (6.21) |
| `toast.restored` | "Restored" | | After Undo (4.3) |
| `toast.downloadCanceled` | "Download canceled" | | Cancel (9.6) |
| `toast.canceledItems.one` | "Canceled 1 item" | | Batch cancel, one unfinished item |
| `toast.canceledItems.other` | "Canceled {count} items" | | Batch cancel |
| `toast.canceledItemsSaved.one` | "Canceled 1 item · {saved} saved" | | Batch cancel after some saves, one unfinished item |
| `toast.canceledItemsSaved.other` | "Canceled {count} items · {saved} saved" | | Batch cancel after some saves |
| `toast.listCleared` | "List cleared" | | Clear in the downloads list (7.1), with Undo ("Undo clear"); nothing leaves Photos |
| `toast.historyCleared` | "History cleared" | | Clear in the History (7.1), with Undo ("Undo clear"); nothing leaves Photos |
| `toast.rowRemoved` | "Removed from the list" | | A row of the downloads list or the History removed, with Undo ("Undo remove"); nothing leaves Photos |
| `toast.fileGone` | "Share it from Photos instead" | "Can't find it in Gallery" | 8.9: Share on a saved row with no file to share |
| `toast.linkCopied` | "Link copied" | | Copy link |
| `toast.textCopied` | "Text copied" | | Copy text; sharing with the post's text where the phone can't send both (8.9) |
| `toast.allowAccess` | "Allow Photos access, then save again" | "Allow storage access to save" | 8.9: Retry on a row whose save has no Photos access, with **Allow access** |
| `toast.noSpace` | "Not enough space to save" | | 8.9: Retry on a row that didn't fit |

Toast actions other than **Undo** reuse the `error.action.*` keys.

#### offline

| Key | Text | Android, when different | Where |
|---|---|---|---|
| `offline.status` | "Offline" | | The Save header's offline status (6.22) |
| `offline.back` | "Back online" | | The status once reconnected, held 1500 ms |

#### crash

`src/components/app-error.tsx` keeps this copy inline, because it must not import anything that could be what crashed (7.7). A unit test asserts that its inline copy equals these keys.

| Key | Text | Android, when different | Where |
|---|---|---|---|
| `crash.title` | "Something went wrong" | | 7.7 |
| `crash.appBody` | "X Downloader hit an unexpected problem. Your saved videos are safe." | | App-level boundary |
| `crash.screenBody` | "This screen hit an unexpected problem. Your saved videos are safe." | | Screen-level boundary |
| `crash.retry` | "Try again" | | M primary |
| `crash.copyDetails` | "Copy error details" | | Tertiary |
| `crash.copied` | "Copied" | | The button's label for 2 s after copying |
| `crash.knownProblems` | "Known problems" | | Tertiary, opens `{repository}/issues` (7.7) |
| `crash.linkFailed` | "Couldn't open the link" | | Known problems' label for 2 s when the browser can't open (7.7, 8.9) |
| `crash.details` | "X Downloader {version} ({build}) · {os} {osVersion} · {errorName}: {errorMessage}" | | Copied text |

`{os}` is "iOS" or "Android" ("Web" in the web preview, which has no build number or OS version: those parts are left out with their punctuation).

#### a11y

Spoken-only text: accessibility labels, hints, values and announcements. Visible text that is also spoken (button titles, captions) isn't repeated here. Units and times inside these strings use the spoken forms of 9.4.

| Key | Text | Android, when different | Where |
|---|---|---|---|
| `a11y.tour.step` | "Step {step} of {total}. {title}. {text}" | | A step of the tour, read as one and announced when it comes up (7.10): "Step 2 of 3. Or copy its link. Tap Share, then Copy link. In X Downloader, tap Paste." `{text}` includes the small line. |
| `a11y.dock.label` | "Save controls" | | Dock toolbar (6.1) |
| `a11y.dock.saveSize` | "{action}, {size}" | | Primary label: "Save video, 24 megabytes" (`{size}` spoken) |
| `a11y.dock.postReady` | "Post ready. {name}. {action}." | | Announcement at R (4.3): "Post ready. NASA. Save video, 24 megabytes." |
| `a11y.dock.cancel.one` | "Cancel download" | | Cancel × |
| `a11y.dock.cancel.other` | "Cancel downloads" | | Cancel × on a batch |
| `a11y.dock.cancelDisabled` | "Saving to Photos can't be canceled" | "Saving to Gallery can't be canceled" | Hint while Cancel is disabled |
| `a11y.dock.share` | "Share" | | Share side button of a save Photos refused (8.7) |
| `a11y.dock.shareText` | "Share text" |  | Share beside row 26's Copy text |
| `a11y.dock.dismiss` | "Dismiss" | | Error side button |
| `a11y.dock.retryIn.one` | "Tries again by itself in 1 second" | | Rate-limit primary hint (8.2), in the last second |
| `a11y.dock.retryIn.other` | "Tries again by itself in {count} seconds" | | Rate-limit primary hint (8.2): "Tries again by itself in 24 seconds" |
| `a11y.notice.dismissNudge` | "Dismiss suggestion" | iOS only | Nudge × (6.3) |
| `a11y.notice.notNow` | "Not now" | Android only | Suggestion × |
| `a11y.input.label` | "X post link" | | SmartInput (6.2) |
| `a11y.input.hint` | "Paste or type a link to a post on X" | | SmartInput |
| `a11y.input.clear` | "Clear link" | | Clear button |
| `a11y.input.cancel` | "Cancel" | | Clear button during `resolving` |
| `a11y.quality.chip` | "Quality: {label}" | | QualityChip: "Quality: 1080p" |
| `a11y.quality.chipHint` | "Opens quality options" | | QualityChip |
| `a11y.quality.row` | "{label}{tags}, {size}" | | "1080p, best, 24 megabytes" |
| `a11y.quality.tagBest` | ", best" | | `{tags}` |
| `a11y.quality.tagDataSaver` | ", data saver" | | `{tags}` |
| `a11y.post.header` | "{name}{badge}, at {handle}, {time}. {text}" | | "NASA, verified, at nasa, 2 hours ago. {text}" |
| `a11y.post.badgeVerified` | ", verified" | | `{badge}` (6.8) |
| `a11y.post.badgeOrganization` | ", verified organization" | | `{badge}` |
| `a11y.post.badgeGovernment` | ", government" | | `{badge}` |
| `a11y.post.more` | "More options for this post" | | `•••` |
| `a11y.post.stats` | "{likes}, {replies}, posted {date}" | | "33,700 likes, 1,200 replies, posted March 3". A missing value takes its clause with it; `{date}` only while the header's time is relative (6.7). |
| `a11y.post.likes.one` | "1 like" | | `{likes}` |
| `a11y.post.likes.other` | "{count} likes" | | `{likes}` |
| `a11y.post.replies.one` | "1 reply" | | `{replies}` |
| `a11y.post.replies.other` | "{count} replies" | | `{replies}` |
| `a11y.media.video` | "Video, {duration}" | | MediaHero: "Video, 1 minute 27 seconds" |
| `a11y.media.gif` | "GIF" | | MediaHero |
| `a11y.media.photo` | "Photo" | | MediaHero |
| `a11y.tile.video` | "Video {index} of {total}, {duration}" | | MediaTile: "Video 2 of 4, 31 seconds" |
| `a11y.tile.gif` | "GIF {index} of {total}" | | "GIF 3 of 4" |
| `a11y.tile.photo` | "Photo {index} of {total}" | | "Photo 4 of 4" |
| `a11y.tile.unavailable` | ", unavailable" | | "Video 2 of 4, unavailable" |
| `a11y.tile.percent` | "{percent} percent" | | A downloading row of the downloads list (7.1): "46 percent" |
| `a11y.tile.saved` | "Saved" | | A saved row when its size isn't known |
| `a11y.progress.video` | "Downloading video" | | The Charge (6.15) |
| `a11y.progress.gif` | "Downloading GIF" | | The Charge |
| `a11y.progress.photo` | "Downloading photo" | | The Charge |
| `a11y.progress.items` | "Saving {count} items" | | The Charge, batch: "Saving 4 items" |
| `a11y.progress.value` | "{percent} percent, {pair}" | | "62 percent, 14.9 of 24 megabytes" |
| `a11y.progress.milestone` | "{percent} percent" | | Milestone announcement (12.5): "50 percent" |
| `a11y.progress.milestoneBatch` | "{percent} percent, {saved} of {total} saved" | | Batch milestone (12.5): "50 percent, 2 of 4 saved" |
| `a11y.progress.stalled` | "Waiting for the file" | | Stall announcement after 5000 ms (12.5) |
| `a11y.progress.resumed` | "Download resumed" | | After an announced stall, an offline pause or an Undo (12.5) |
| `a11y.progress.saving` | "Saving to Photos" | "Saving to Gallery" | S + 1500 ms, if not done (12.5) |
| `a11y.card.retry` | "Retry {type} {index}" | | The Retry button of a failed row in the downloads list: "Retry photo 4" (`{type}` lowercase) |
| `a11y.toast.undoAvailable` | "{message}. Undo available." | | Toast announcement (6.21) |
| `a11y.toast.undoCancel` | "Undo cancel" | | Undo action label |
| `a11y.toast.undoClear` | "Undo clear" | | Undo action label |
| `a11y.toast.undoRemove` | "Undo remove" | | Undo action label |
| `a11y.list.row` | "{kind} from {name}, {status}" | | A downloads-list row: "Video from Kai Moreno, 46 percent" |
| `a11y.list.clear` | "Clear downloads" | | The label of Clear above the downloads (7.1) |
| `a11y.history.open` | "Opens the post again" | | The hint of a row of the History (7.1) |
| `a11y.history.clear` | "Clear history" | | The label of Clear above the History |
| `a11y.list.savedSize` | "Saved, {size}" | | A saved row's status: "Saved, 23 megabytes" |
| `a11y.offline.off` | "You're offline. Saves continue when you're back." | | Announcement of the Save header's offline status (6.22) |
| `a11y.offline.back` | "Back online." | | Same |
| `a11y.skeleton` | "Loading post" | | Skeleton container (6.23) |
| `a11y.success.photos` | "Saved to Photos" | "Saved to Gallery" | Done announcement at D + 180 |
| `a11y.partial.download` | "Saved {saved} of {total}. {failed} couldn't download." | | Partial announcement (8.8) |
| `a11y.partial.save` | "Saved {saved} of {total}. {failed} couldn't be saved." | | Partial announcement |
| `a11y.error.card` | "{title}. {body}" | | Card and notice announcement (6.18) |
| `a11y.sheet.close` | "Close" | | Every sheet's ×: always on Android, and on iOS at the full detent (6.19, 12.1) |

### 10.5 Strings outside `strings.ts`

| String | Where it lives | Text | Rule |
|---|---|---|---|
| iOS add-only Photos purpose string | `app.config.ts`, `savePhotosPermission` of the expo-media-library plugin | "X Downloader saves the videos, GIFs and photos you choose to your library." | Covered by the copy test |
| App name, share-extension name, Android share target | `app.config.ts`, `plugins/with-x-video.js` | "X Downloader" | Covered by the copy test |
| App description | `description` in `package.json`, which `app.config.ts` passes on, so it ships inside the app through `expo-constants` | "Save videos, GIFs and photos from public X posts to your phone." | Covered by the copy test |
| Variant labels | `src/engine/media.ts` | "1080p" and other `{short side}p` labels; "High", "Medium" and "Low" when X gives no size; "Original" for a single unsized variant; "GIF" | Engine data shown as-is. The copy test covers the fixed words. |
| Formatter words | `src/engine/format.ts` (9.4) | "of", "s left", "min left", "h", "now", "m", month names, and the spoken forms | Covered by the formatter sample in the copy test |
| Site names | `src/engine/links.ts` | YouTube, Instagram, TikTok and the rest (10.2) | Proper names, as written there |
| Crash screen copy | `src/components/app-error.tsx` | The `crash` group | Inline by design (7.7). A test keeps it equal to `strings.crash`. |
| Mock scenario labels | `src/engine/mock.ts` | Developer-facing | Covered by the copy test |
| System-owned text | iOS and Android | The iOS Paste control's "Paste", the Android 12+ clipboard toast ("X Downloader pasted from your clipboard"), the iOS "‹ X" breadcrumb, permission dialogs, share sheets | Not ours, and not tested. Our copy never quotes the permission dialogs. |

---

## 11. Platform adaptations (iOS vs Android)

X Downloader is one codebase that feels native on each platform. Sections 2–10 already state most platform differences where they come up. This section collects all of them in one list for implementers and QA, and settles the rules those sections leave open. "Android" means every supported version, from 7.0 (API 24) to 16 (API 36), unless a row names a version. The web build is a preview and test target only (11.14).

### 11.1 At a glance

| Area | iOS | Android | Details |
|---|---|---|---|
| The Quality sheet | formSheet with grabber, swipe down to close | formSheet as a Material bottom sheet. No grabber; 56 pt title row with ×; Back closes. | 2.2, 6.19, 11.3 |
| Paste | System Paste control (`ClipboardPasteButton`). The app only checks `hasUrlAsync()`. | **Paste link** button. The app reads the clipboard on focus to offer a suggestion; Android 12+ shows its own toast. | 6.1, 6.3, 11.4 |
| Haptics | Taptic generators | `performAndroidHapticsAsync` effects with API-level fallbacks; a vibration pattern for `success` and `error` only below API 30 | 5, 11.5 |
| Save destination | "Photos", Recents | "Gallery", `Pictures/X Downloader` | 10.3, 11.6 |
| Back | Swipe down on the sheet. Nothing else goes back. | System Back (gesture or button), predictive back off | 2.7, 11.7 |
| System bars | View-controller-based status bar | Edge-to-edge always; transparent bars | 11.8 |
| Share entry | Share extension (expo-sharing) | `ACTION_SEND` `text/plain` | 2.6, 11.9 |
| Returning to X | System "‹ X" breadcrumb | **Back to X** button (row 21) and system Back | 2.7, 11.9 |
| Keyboard dismiss | Interactive drag on the canvas | Dismiss on drag | 11.10 |
| Fonts | SF Pro; Dynamic Type ramps | Roboto (or the OEM system font); font scale; 600 → 500 weight map | 3.2, 11.11 |
| Icons in native menus | SF Symbols | None: menus are text-only | 3.7, 11.12 |
| Large screens | iPad: all orientations, Split View | Phones portrait; Android 16 rotates and resizes on screens 600 dp and wider | 3.8, 11.13 |

### 11.3 Sheets

There is one, Quality (`src/app/quality.tsx`). Its options come from `sheetOptions()` in `src/features/shell/route-options.ts`.

| Sheet | iOS | Android |
|---|---|---|
| `quality` | `fitToContents`, grabber, radius 28 (2.2); the system radius on iOS 26 and later (6.19) | `fitToContents`, radius 28, 56 pt title row with × (6.19) |

- **Closing.** iOS: swipe down, or tap the dimmed area. Android: swipe down, tap the scrim, or Back (2.7). The sheet's root sets `onAccessibilityEscape`, so the VoiceOver escape gesture (two-finger Z) closes it too.
- **A root of its own.** That root is `collapsable={false}`. iOS otherwise makes no view of it: the escape gesture would find nothing to ask, and react-native-screens would take the rows' ScrollView for the whole sheet and stretch it over the title.
- **Android options.**
  - `sheetGrabberVisible` is iOS-only, so the × in the title row is the visible close control.
  - `sheetElevation` stays at its default of 24.
  - Android sheets are always dimmed. iOS keeps the default, which dims every detent.
- **Keyboard.** The sheet has no text field. The QualityChip, the menus and everything that opens a share sheet call `Keyboard.dismiss()` first, so nothing opens over a raised keyboard.

### 11.4 Clipboard and paste

| | iOS | Android | Web |
|---|---|---|---|
| Primary in `idle` | The system Paste control (rows 1–2). It reads the clipboard with no alert. | **Paste link** (`dock.primary.pasteLink`, rows 3–4) | **Paste link**, laid out like the iOS fallback below |
| Automatic check | `hasUrlAsync()` only. It never reads the content. | `hasStringAsync()`, then `getStringAsync()` (first 4000 characters), then `linkFromText()` | None |
| When the check runs | 300 ms after Save's first layout; 300 ms after the app becomes `active` (4.3); on `addClipboardListener` events while active | 300 ms after Save's first layout; 300 ms after AppState `focus` while Save has no sheet above it; 300 ms after the sheet above it closes while the window has focus | — |
| One at a time | A newer trigger replaces a pending one. One that comes during a check runs another check after it. | A newer trigger replaces a pending one. A read in flight absorbs new triggers. | — |

- **Android uses `focus`, not `active`.** Since Android 10, only the app with window focus can read the clipboard. A read at `active` can come before focus and return nothing. AppState `focus` is Android-only and fires when the window gains focus.
- **Only with Save in front.** The Android check never runs while the sheet or the tour (7.10) is open, nor at launch before it's known that the tour doesn't show. A read there would show the system toast with nothing visible to explain it.
- **Always on.** No setting turns it off.
- **Offered once.** X Downloader remembers the last 50 links it offered, opened or copied itself (`xvideo.clipboard` in AsyncStorage). On Android it doesn't offer one of them again. It stores nothing else from the clipboard.
- **iOS fallback.** When `isPasteButtonAvailable` is false (in practice only the web build, because the control needs iOS 16 and X Downloader needs 16.4), row 2 shows **Paste link** in the control's place. A tap calls `getStringAsync()`.
- **The Android 12+ toast, exactly.** Android 12 and later show "X Downloader pasted from your clipboard" when an app reads (`getPrimaryClip`) a clip that another app placed. It appears once per copied clip, not on every read. `hasStringAsync()` reads only the clip description, which shows no toast. Android 7–11 show no toast.
  - The toast appears on Android 12+ when a newly copied clip is checked on focus. Switching back to X Downloader again with the same clip shows nothing.
- **Our own copies.** Copy link and Copy text (the `•••` menu, row 26) go through `writeClipboard()` in `src/core/clipboard.ts`, which remembers any link in the text before `Clipboard.setStringAsync()`, so a link the user copied from X Downloader never comes back as a suggestion. On iOS, the clipboard-change event caused by our own write is ignored and the write counts as dismissed, so the nudge doesn't appear for it.
- **What counts as new on iOS.** `hasUrlAsync()` can't tell one URL from another, and expo-clipboard exposes no change count. So the clipboard counts as changed only on an `addClipboardListener` event (which fires while X Downloader is active) or when a check finds a URL where the last check found none. Checking again never makes a dismissed nudge come back. A link copied over another link while X Downloader was in the background reads as the same clipboard (6.3).
- **Web.** No check and no listener: expo-clipboard's web module has no `addClipboardListener`, so the hook never subscribes there.
- **Copy feedback.** Android 13 (API 33) and later show their own confirmation whenever content is copied. There, Copy link and Copy text show no toast of their own (`toast.linkCopied`, `toast.textCopied`); the `tap` haptic still plays. iOS and Android 7–12 show the toast. The crash screen's `crash.copied` label isn't a toast and shows everywhere.

### 11.5 Haptics

Section 5 owns the table, and `src/core/haptics.ts` implements it. These rules explain it:

1. **Effects by API level.** `Platform.Version` picks the effect. `Confirm` and `Reject` need API 30; `Segment_Tick` and `Toggle_On` need API 34. Below those levels, `select` plays `Clock_Tick` and `toggle` plays `Virtual_Key`.
2. **Vibration below API 30.** On API 24–29, `success` and `error` call `notificationAsync()`, which plays a short vibration pattern through Android's `Vibrator`. No other word vibrates, and Android never calls `impactAsync()` or `selectionAsync()`.
3. **Keep `android.permission.VIBRATE`.** expo-haptics declares it in its own manifest, and the API 24–29 patterns need it. Never add it to `android.blockedPermissions`. The other effects go through `View.performHapticFeedback`, which needs no permission.
4. **No gate in the module.** The 150 ms rule is kept by its callers (section 5).
5. **Fire and forget.** Every call ends in `.catch(() => undefined)`. A rejected haptic is never an error.
6. **System settings.** The app has no haptics setting of its own. On Android, the effects honor the system "Touch feedback" setting. On iOS, the generators honor "System Haptics". Neither is checked in code.

A unit test runs every word at every API level from 24 to 36 with expo-haptics mocked (14.7). It asserts that each level gets only effects it has, that nothing plays on web, and that Android reaches `notificationAsync()` only for `success` and `error` below API 30.

### 11.6 Photos and Gallery

| | iOS | Android |
|---|---|---|
| Name in copy | "Photos" | "Gallery" (10.3) |
| Where files land | The Photos library, in Recents. Add-only access can't create albums. | `Pictures/X Downloader` through MediaStore |
| A saved row (7.1) | `success.savedSize`: "Saved to Photos · {size}" | "Saved to Gallery · {size}" |
| Permission prompt | At the first save: the add-only prompt with the `savePhotosPermission` purpose string (10.5) | Android 11 and later: none. Android 7–10: the storage prompt at the first save. |
| Access refused | The `permission_denied` notice (8.7), or `toast.allowAccess` for a row's Retry (8.9), with **Allow access** | Same, on Android 10 and older only |
| **Allow access** | `Linking.openSettings()` opens X Downloader's page in Settings. Changing the access there ends the app (9.7). | The system prompt again while it can still ask, else `Linking.openSettings()`, which opens X Downloader's App info |

`t()` picks the column from `platformSide()` (11.14). No component spells either word itself.

### 11.7 Back and predictive back

- **iOS has no system Back.** The sheet swipes down, and the tour's steps swipe back. Save is the only screen, so nothing else goes back.
- **Android keeps predictive back off.** `predictiveBackGestureEnabled: false` stays in `app.config.ts`, which sets `android:enableOnBackInvokedCallback="false"`.
  - X Downloader targets API 36. Android 16 turns predictive back on by default for such apps and stops sending `onBackPressed` and `KEYCODE_BACK`; the opt-out keeps both, so `BackHandler` works on every version.
  - The cost: no back-to-home preview animation when Back leaves the app. Accepted, because Back on Save must be able to return to `idle` first (2.7).
  - QA runs the whole 2.7 table on Android 16 as well as 11 and 14 (16.4).
- **Android Back order.** The first match wins:
  1. The keyboard closes (system).
  2. An open menu or popup closes (system).
  3. The sheet closes.
  4. The tour goes one step back, or closes from its first step (7.10).
  5. Save applies its 2.7 rows (a non-`idle` state returns to `idle`, row 21 exits to the sharing app). In `idle`, Back goes to the system.
- Save and the tour register `BackHandler.addEventListener('hardwareBackPress', …)` only while they are in front, and return `true` only when they handled the press.

### 11.8 System bars and edge-to-edge

- **iOS uses view-controller-based status bar appearance.** `ios.infoPlist` in `app.config.ts` sets `UIViewControllerBasedStatusBarAppearance` to `true`. Expo's template sets it to `false`.
  - Apps built with the iOS 27 SDK can't use the app-level status bar API that `false` relies on. React Native 0.88 then warns and the status bar never changes.
  - With `true`, `<StatusBar>` from expo-status-bar sets `RCTStatusBarAppearance`, which Expo's root view controller reports to iOS. The native-stack status bar options also need `true`.
- **Root.** `src/app/_layout.tsx` keeps `<StatusBar style="auto" verticalBarBehaviorIOS="disabled" />`: dark icons on light screens, light icons on dark ones.
  - An iPhone Duo (iOS 27.1) can move the status bar into a rail at the left or right edge, 84 pt wide. `verticalBarBehaviorIOS="disabled"` keeps it at the top, where every other phone has it: the screens leave no room at the sides. No other phone reads the prop.
- **Root background.** `SystemUI.setBackgroundColorAsync(bg.canvas)` runs at module scope in `src/app/_layout.tsx` with the startup scheme. `AppThemeProvider` runs it again whenever the resolved scheme or contrast changes. This color shows behind keyboard and modal transitions, so it must never flash white in dark mode.
- **Android is always edge-to-edge.** SDK 58 doesn't offer an opt-out, and Android 16 removes it. Both bars are transparent and content draws under them. Insets come from react-native-safe-area-context (3.8).
  - `KeyboardProvider` keeps the bars translucent (`statusBarTranslucent`, `navigationBarTranslucent`, `preserveEdgeToEdge`), so it changes nothing here.
- **Navigation bar.** No expo-navigation-bar. In gesture navigation, the handle adapts by itself. In 3-button navigation, Android draws its own translucent scrim behind the buttons. QA checks the buttons stay legible on `bg.canvas` in both schemes.
- **No status bar option on any route.** On Android, once one screen sets a native-stack status bar option, react-native-screens takes over the status bar for every screen and the root `<StatusBar>` stops working.
- **No immersive mode.** The navigation bar never hides.

### 11.9 Share entry and returning to X

| | iOS | Android |
|---|---|---|
| How a share arrives | X Downloader's share extension (expo-sharing, activation rule: text plus one web URL) opens `xvideo://expo-sharing?text=…` | `ACTION_SEND` with `text/plain`. `singleTask` launch: a share while the app runs arrives as a new intent. The text comes from `getSharedPayloads()`, which is cleared once Save has the share. |
| Route | `+native-intent` → `routeForSystemPath()` → `/?shared=<link>&at=<ms>&via=share` | Same |
| Returning | The system "‹ X" breadcrumb at the top left. No button. | **Back to X** (`dock.primary.backToX`, row 21) and system Back call `BackHandler.exitApp()` (2.7) |

- **`via=share`.** `shareRoute()` in `src/core/share.ts` appends `&via=share`. Deep links (`xvideo:///?shared=…`) pass through unchanged and have no `via`.
  - The Save machine's `SHARE` event carries `via: 'share' | 'link'`. Only `'share'` turns on row 21.
  - Otherwise both behave like a pasted link: resolve, then wait for a tap on the Save button. A link never saves by itself.
- **Where Back to X goes.** `exitApp()` returns to whichever app shared, which is X in the common case. Android doesn't tell the app which app shared, so the label stays `dock.primary.backToX`.
- **Repeat shares.** `at` makes a repeat share of the same link a new navigation. The machine accepts it in any state (2.5).

### 11.10 Keyboard

- **SmartInput** keeps the 6.2 props and adds `autoComplete="off"` and, on Android, `importantForAutofill="no"`, so Autofill never offers saved entries over the Dock.
- **The canvas ScrollView:**
  - iOS: `keyboardDismissMode="interactive"` (7.1). The Dock tracks the finger frame for frame (14.1).
  - Android: `keyboardDismissMode="on-drag"`. React Native's `interactive` is iOS-only.
  - Both: `keyboardShouldPersistTaps="handled"`, so canvas buttons (the downloads list's, **Try another link**) work with the keyboard up.
- **Hardware keyboards** (iPad, Chromebooks, Android with a keyboard): iOS reports only the shortcuts bar, and Android reports no IME inset. The clamp in 14.1 keeps the Dock at its rest position; it never drops below it.
- **Floating keyboards** (iPad floating or split keyboard, Gboard floating mode) report no docked height, so the Dock stays at rest.
- **Android 7–10** have no per-frame keyboard animation callbacks. There, the Dock reaches its final position when the keyboard has opened. QA checks the final position only (16.4).
- **Emoji and other keyboards** change the keyboard height while it is open. The Dock tracks each change, keeping the 8 pt gap.

### 11.11 Fonts and text

- **System fonts only.** iOS uses SF Pro. Android uses Roboto, or the OEM's system font where the phone replaces it. `fontFamily` is set only for the `mono` role (Menlo on iOS, `monospace` on Android) and for the Android medium weight below.
- **Android weights** (`src/ui/text.tsx`):

| Token weight | iOS | Android API 28+ | Android API 24–27 |
|---|---|---|---|
| 400 | 400 | 400 | `normal` |
| 500 | 500 | 500 | `fontFamily: 'sans-serif-medium'`, weight `normal` |
| 600 | 600 | 500 | `fontFamily: 'sans-serif-medium'`, weight `normal` |
| 700 | 700 | 700 | `bold` |
| 800 | 800 | 700 | `bold` |

  - Roboto has no 600 or 800, and Material's titles use 500. Below API 28, React Native renders any weight under 700 as regular, so the medium weight comes from the system `sans-serif-medium` family instead.
- **Bold Text.** Both systems see to it. iOS makes its own font bolder, whatever weight it is asked for, and Android 12+ all text. So the app never changes a weight for it: a step of its own would come on top. A running iPhone app follows the setting at its next start, because React Native keeps the fonts it has.
- **Metrics.** Android sets `includeFontPadding: false` on every Text, so the role's `lineHeight` is the real line height on both platforms. `numeric.*` roles set `fontVariant: ['tabular-nums']`.
- **Scaling.** `allowFontScaling` stays on everywhere. The caps come from `maxScale` (12.3).

### 11.12 Icons

- **In content**, both platforms use lucide through `src/ui/icon.tsx` (3.7). The same glyph on both platforms keeps screenshots comparable and the brand consistent.
- **In native menus**, SF Symbols on iOS. Android menus are text-only (3.7).
- `expo-symbols` is not installed: expo-router would load it at every start, with a font of 1 MB.

### 11.13 Tablets, foldables and orientation

- **iPhone: portrait only** (`orientation: 'portrait'`). An iPhone Duo keeps its status bar at the top (11.8).
- **iPad: every orientation, plus Split View, Slide Over and Stage Manager.** `ios.supportsTablet: true` without `requireFullScreen` makes Expo write all four orientations to `UISupportedInterfaceOrientations~ipad`, with `UIRequiresFullScreen` false.
- **Android phones: portrait.** On Android 16, apps that target API 36 can't restrict orientation or resizing on displays 600 dp and wider. Tablets and unfolded foldables therefore rotate and resize. Expo's `MainActivity` handles size and orientation changes in place (`android:configChanges`), so a rotation keeps all state.
- **Layout on large windows:**
  - The canvas's content and the Dock are centered and at most 560 wide (3.8).
  - The Dock re-measures its keyboard distance on every window size change (14.1).
  - Small windows get no mode of their own: the canvas fits from measured space (3.8), whatever the device.

### 11.14 Web (preview and test target)

The web build runs the mock engine (`src/core/client.web.ts`) and is used for screenshots and end-to-end tests. It isn't shipped.

- **`platformSide()`** in `src/ui/platform.ts` returns which platform's copy and Dock rows to use:
  - On iOS and Android it returns `Platform.OS`.
  - On web it returns `'ios'` when the user agent contains `iPhone` or `iPad`, and `'android'` otherwise.
  - The copy, `dockModel()` and `useMaterial()` follow it, never `Platform.OS`.
- **What differs on web:**
  - No Paste control. The `'ios'` side shows the fallback row 2 (11.4); the `'android'` side shows rows 3–4.
  - No automatic clipboard check.
  - No haptics.
  - No Liquid Glass: `useMaterial()` returns the blur or solid fallback.
  - The dark Dock blur: expo-blur's web `BlurView` paints `systemChromeMaterialDark` as 75% black, which makes the Dock almost black on the canvas. In dark mode the web Dock draws `bg.elevated` at 72% over the same backdrop blur (`saturate(180%) blur(20px)`) instead: `#17191D` on the canvas, as the dark mockup shows the chrome material. Light mode keeps the `BlurView`.
  - The sheet: expo-router 58 has no web modal, and a `formSheet` route renders as a plain page there. So on web `sheetOptions()` makes the route a `transparentModal` with no animation. Its content sits in `src/ui/web-sheet.tsx`, which on web draws the `overlay.scrim` backdrop (a tap or Escape closes the sheet) and a bottom-anchored `bg.elevated` panel: top radius 28, at most 560 wide, with the 6.19 title row. On iOS and Android, `WebSheet` returns its children unchanged.
  - Safe areas: `web.output` is `'single'` (`app.config.ts`), so Expo CLI builds `index.html` from `public/index.html`. That page has `viewport-fit=cover`, so it reaches under the notch and the home indicator, and `env(safe-area-inset-*)` gives the safe-area views real insets.
  - Sharing: links and text go to the browser's share sheet, or to the clipboard where it has none. The saved files are only demos, so sharing one opens nothing.
- **Playwright projects** (`playwright.config.ts`): `phone-light` and `phone-dark` (iPhone 15, the iOS side), `android` and `android-dark` (Pixel 7). Every spec runs in all four.

---

## 12. Accessibility

The bar for release is: a VoiceOver or TalkBack user can save a video from a share or a paste, hear progress, and know where it went, at the same speed as anyone else. The rules here apply to every screen. Section 16.5 lists the checks.

### 12.1 Roles, labels and focus order

**Rules for every screen**

1. Every control has a role and a label. A label **starts with the visible text**, so Voice Control and Voice Access ("Tap Save video") work. Spoken detail, such as the size or state, comes after it.
2. Hints come only from `a11y.*` hint keys, except the Dock primary's, which can be its caption. They never repeat the label.
3. Screen titles and section titles have `accessibilityRole="header"`.
4. One tap target is one element. A row's parts go into the row's label, not separate stops.
5. Decorative elements are hidden: the brand tile, the Drop mark, the glow behind it, the Link Lift, skeleton shapes, the Charge sheen, and the tour's pictures and dots. Use `accessible={false}` and `aria-hidden` (rule 9).
6. The avatars, the MediaHero, the MediaTiles and the MediaList's thumbnails set `accessibilityIgnoresInvertColors`, so Smart Invert leaves media alone.
7. Disabled controls stay focusable, with `aria-disabled` (rule 9) and a label that says why when 6.1 gives one.
8. Focus order is visual order: top to bottom, leading to trailing. The native sheet is modal for VoiceOver and TalkBack on its own; no `accessibilityViewIsModal` is added.
9. **States, values and hiding go through the `aria-*` props**: `aria-disabled`, `aria-busy`, `aria-checked`, `aria-selected`, `aria-valuemin`, `aria-valuemax`, `aria-valuenow`, `aria-valuetext` and `aria-hidden`. React Native maps them to `accessibilityState`, `accessibilityValue`, `accessibilityElementsHidden` and `importantForAccessibility`; React Native Web keeps them and drops those four. An `Svg` (icons, badges, the Drop mark) isn't a View, so React Native doesn't map its `aria-hidden`: it also sets `accessibilityElementsHidden` and `importantForAccessibility="no-hide-descendants"`.
10. **The web** (11.14) can't group: React Native Web drops a View's `accessible` and its `accessibilityLabel` reaches no screen reader. A group read as one label (the PostCard header and stats, the offline status, the skeleton) adds a `WebLabel` (`src/ui/a11y/web-label.tsx`), the label as visually hidden text, and hides its visible parts with `aria-hidden={WEB_HIDDEN}`; both do nothing on iOS and Android. A group that is a button there makes its own button the element on the web (the sensitive cover's **Show**, 6.9). Titles under the screen's add `aria-level={2}` (`{3}` for the quality sheet's sections), since a header with no level becomes an `h1`. A Pressable with `focusable={false}` leaves the tab order (`tabIndex` −1); so does a disabled one, so rule 7 holds on iOS and Android only: React Native Web draws a disabled button as a native disabled `<button>`, which nothing makes focusable, and screen readers still reach it by browsing. A web sheet's dialog is named by its `SheetHeader` title (`aria-labelledby`).

**Save, fixed elements**

| Order | Element | Role | Label | Hint, value, state |
|---|---|---|---|---|
| 1 | Header title | header | `save.header.title` | The 28 pt brand tile is hidden |
| 2 | Offline status, while there is one (6.22) | text | `offline.status`, or `offline.back` | |
| 3 | **How it works** (6.30) | button | `tour.title` | The same without its words |
| 4… | Canvas (below) | | | |
| Dock | Container | toolbar | `a11y.dock.label` | Order inside: notice → input → caption → primary → side (6.1) |
| D1 | Notice | text | `a11y.error.card` ("{title}. {body}") or the notice text | × buttons: `a11y.notice.dismissNudge` (iOS nudge), `a11y.notice.notNow` (Android suggestion). Other notices have none. |
| D2 | SmartInput | text field (system) | `a11y.input.label` | Hint `a11y.input.hint`. Clear ×: `a11y.input.clear`, or `a11y.input.cancel` in `resolving`. The Link Lift overlay is hidden; the field's value is the link. |
| D3 | Caption | text | Its visible text | In the focus order only when it carries a hint or an error (6.1). See below. |
| D4 | Primary slot | Depends on the row | See below | One persistent host view (12.2) |
| D5 | Side buttons | button | The QualityChip `a11y.quality.chip`; `a11y.dock.share`, `a11y.dock.shareText`, `a11y.dock.dismiss`, `a11y.dock.cancel.one` / `.other` | The chip: hint `a11y.quality.chipHint`. Cancel while saving: disabled, hint `a11y.dock.cancelDisabled`. |
| Before the Dock, on the web last | Toast, while there is one (6.21) | text, then its button | Its text; `a11y.toast.undoCancel`, `.undoClear` or `.undoRemove` for **Undo** | |

**Dock rows (6.1)**

| Rows | Primary | Caption |
|---|---|---|
| 1–2 (iOS `idle`) | The system Paste control. iOS supplies its role and "Paste" label; the app adds nothing. | No caption, unless Paste link found nothing usable (its hint, focusable) |
| 3–4 (Android `idle`) | Button `dock.primary.pasteLink` | `dock.caption.suggestion`, or Paste link's hint: focusable |
| 5 (`typing`) | Button `dock.primary.findPost`, disabled while empty | The live hint (`input.hint.*`): focusable |
| 6 (`resolving`) | Button with the loading label (`dock.primary.findingPost` or `dock.primary.openingLink`), `aria-busy` and `aria-disabled` | Hidden; the busy state says it. Only the 7 s hint is announced (9.1). |
| 7, 9–11 (`ready`) | Button. Label `a11y.dock.saveSize` ("Save video, 24 megabytes"). Its hint is the caption text ("Best quality · Saves to Photos"). | Hidden; it is the primary's hint |
| 12 (none selected) | Button `dock.primary.selectItems`, disabled | `dock.caption.selectHint`: focusable |
| 14–17 (`active`) | The Charge: `accessibilityRole="progressbar"`, label `a11y.progress.video` / `.gif` / `.photo` / `.items`, value `{ text: a11y.progress.value }` ("62 percent, 14.9 of 24 megabytes"). The value updates at most once a second. | Hidden; the value carries it. Row 17's notice is focusable. |
| 18 (`done`) | The same as in `idle`: rows 1–2 on iOS, 3–4 on Android | As in `idle` |
| 21 (Android, `done` after a share) | Button `dock.primary.backToX` | No caption |
| 22 (the same, with another save running) | Button `dock.primary.pasteLink` | `dock.caption.anotherRunning`: focusable |
| 23–25 (errors) | Button per section 8 (**Retry**, **Try another link**). The rate-limit primary's hint is `a11y.dock.retryIn`. | The error caption: focusable |
| 26 (a post of text) | Button `dock.primary.copyText`. Its hint is the caption text. | Hidden; it is the primary's hint |

**Save canvas by state**

| State | Canvas elements, in order |
|---|---|
| `idle`, `typing`, with nothing listed | Nothing: the brand mark is hidden. While offline, the line under it (`save.home.offline`), as text. |
| `idle`, `typing`, with something listed; `active`, `done`, `failedTransfer` and `partial` | The downloads' title (header) → **Clear** (`a11y.list.clear`), if shown → each row: one element (`a11y.list.row`, "Video from Kai Moreno, 46 percent"), on iOS a link (7.1), with the actions Open in X (what its link does) and, once finished, Remove; then its button (Cancel, Retry, Save or Share) → the History's title (header) → **Clear** (`a11y.history.clear`) → each day (header) and its rows: one button (`a11y.list.row`, hint `a11y.history.open`) with the actions Open in X and Remove, then Share where there's a file → **Show more**, if there is more → the line about privacy |
| `resolving` | The skeleton container: label `a11y.skeleton`, `aria-busy`. Its shapes are hidden. |
| `ready` | PostCard header and text: one element, `a11y.post.header` → `•••` (`a11y.post.more`) → MediaHero (image, `a11y.media.*`), or MediaGrid tiles (checkbox, `a11y.tile.*`, `aria-checked`), or the MediaList at font scale 1.5+ or with a screen reader (6.13) → stats, one element (`a11y.post.stats`). The sensitive cover is a button: `post.sensitive.title`, then `post.sensitive.body`, then `post.sensitive.show`. A post of text has no media element. |
| `failedResolve` | The ErrorCard: the no-media mini preview (8.5), if shown, as one element → title and body as one header, `a11y.error.card` → the "From X" block, if shown, as one element → its button |

**The Quality sheet**

Title (header) → its subtitle → × (Android; `a11y.sheet.close`, "Close") → with several videos, the Best / Data saver control (native, system role; for VoiceOver it's named `quality.title`) → for each video, its section title (header) → its rows: `radio` with `aria-checked`, label `a11y.quality.row` ("1080p, best, 24 megabytes").

**The tour (7.10)**: title (header, focused when it opens) → **Skip**, on the first two steps, or **Privacy policy** (link) on the last → the step, one element (`a11y.tour.step`) → **Next**, or **Get started**.

**Crash screens (7.7)**: title (header, focused on mount) → body → **Try again** → **Copy error details** → **Known problems**.

### 12.2 Announcements and focus

**One way to speak.** `announce(message)` in `src/ui/a11y/announce.ts`:
- **iOS:** `AccessibilityInfo.announceForAccessibilityWithOptions(message, { queue: true })`, so it never cuts off the element VoiceOver is reading.
- **Android and web:** the message goes to the top-most mounted `<LiveAnnouncer />`. `View.announceForAccessibility` is deprecated on Android 16, so the app never uses `AccessibilityInfo.announceForAccessibility` there.
- Natively, it does nothing unless `useA11y().screenReader` is true. On web it always writes, so end-to-end tests can read it.

**`<LiveAnnouncer />`** (`src/ui/a11y/live-announcer.tsx`):
- A `View` with `accessibilityLiveRegion="polite"`, absolutely positioned at left 0, bottom 0, 1 × 1 pt, `overflow: 'hidden'`, `pointerEvents="none"`. It holds one `Text` in `UNSEEN_TEXT` (`src/ui/color.ts`, see 6.2). Never use opacity 0 or `display: 'none'`, which TalkBack skips.
- When a message equals the current text, the announcer appends U+200B (alternating on and off), so the text changes and TalkBack reads it again.
- Messages go out first in, first out, at least 700 ms apart. The text clears 7000 ms after the last message.
- The root layout mounts one as the last child after the `Stack`. The sheet mounts its own as its last child, because a live region behind a modal window isn't read. `announce()` writes to the most recently mounted announcer.
- On iOS it draws nothing: `announce()` doesn't need it there, and VoiceOver would stop at the empty text.
- Visible elements never carry a live region of their own. 6.2, 6.3, 6.18, 6.21 and 6.22 speak through `announce()`.

**What is announced**

| Event | Message | Source |
|---|---|---|
| Inline hint appears (10.2) | The hint text | SmartInput |
| Slow resolve (7 s) | `dock.caption.slow` | Save flow |
| Post ready (R) | `a11y.dock.postReady` | Save flow |
| A `warning` or `danger` notice, or an ErrorCard, appears | `a11y.error.card` | NoticeRow, ErrorCard |
| Transfer progress | 12.5 | `src/features/save/progress-announcer.ts` |
| Done (D + 180) | `a11y.success.photos` | Save flow |
| Partial | `a11y.partial.download` or `a11y.partial.save` | Save flow |
| A save that isn't on the Dock ends | `transfers.pill.saved*` ("Saved 2 items"), `transfers.pill.failed.*` | `src/features/transfers/transfer-announcer.ts` |
| Toast | `a11y.toast.undoAvailable` when it has Undo, otherwise its text | Toast host |
| Offline, back online, while Save is in front | `a11y.offline.off`, `a11y.offline.back` | OfflineStatus (6.22) |
| Another step of the tour comes up | `a11y.tour.step` | Tour (7.10) |

- Each event has exactly one source.
- A notice already announced isn't announced again when it re-renders. The key is the notice's id.
- A NoticeRow speaks only while the app is active and its screen is focused. A notice that appears behind the sheet or in the background isn't announced, then or later; the reader finds it in place.

**Focus moves.** `focusOn(ref)` in `src/ui/a11y/focus.ts` calls `AccessibilityInfo.sendAccessibilityEvent(handle, 'focus')`. `setAccessibilityFocus` is deprecated. It runs only while a screen reader is on.

| Moment | Focus goes to |
|---|---|
| A share or deep link arrives (E = the navigation event) | The Dock primary slot, at E + 600 ms |
| The iOS Paste control is tapped and replaced | The primary slot, in the next animation frame |
| `ready` → `active` → `done` | Nowhere. The primary slot is one persistent host view whose content and label change, so focus stays on it. Only the iOS Paste control, which `done` brings back, is a view of its own. |
| ErrorCard appears | Nowhere. Focus stays; the card is announced. |
| The sheet closes | The element that opened it, 300 ms after the close. The opener's ref is stored when it opens. |
| The tour opens | Its title, after 300 ms, when it has faded in |
| The tour closes | The Dock's first element, the link field, after 300 ms |
| Show more in the History (7.1) | The first new row, after 300 ms, when it has faded in |
| Crash screen mounts | Its title |
| Toast appears | Nowhere. Toasts never take focus; the Undo bar is the last element of the screen (6.21). |

### 12.3 Text size and Large Content Viewer

- **`src/ui/text.tsx`** is the only Text. `<Text role="headline">` sets `maxFontSizeMultiplier={type[role].maxScale ?? 0}` (0 means uncapped) and, on iOS, `dynamicTypeRamp={type[role].ramp}`. Roles without a cap (`body`, `postText`) scale fully; the layout reflows at 1.3, 1.5 and 2.0 (3.2).
- **Lint.** Biome bans importing `Text` from `react-native` everywhere except `src/ui/text.tsx` and `src/components/app-error.tsx` (14.7). The crash screen keeps its own `Text` so it can't fail with the theme, and sets `maxFontSizeMultiplier={2}` inline.
- **TextInput.** SmartInput uses the `body` role's metrics and no cap. Its box grows with the font (6.2).
- **Large Content Viewer (iOS).** Elements whose text is capped, or that show only an icon, set `accessibilityShowsLargeContentViewer` and `accessibilityLargeContentTitle` (their label):
  - QualityChip;
  - IconButtons: the Dock's side buttons, a notice's ×, the buttons of the downloads list and the sheet's ×;
  - media badges (duration, GIF);
  - the header's offline status, when it shows its glyph alone.

  Android has no equivalent; there, the 2.0 reflow carries large text.

### 12.4 System settings

`useA11y` (`src/theme/a11y.ts`) is a zustand store that the whole app reads. It is filled at startup and kept current by events.

| Field | iOS | Android | Updates |
|---|---|---|---|
| `screenReader` | `isScreenReaderEnabled()` | Same | `screenReaderChanged` |
| `reduceMotion` | `isReduceMotionEnabled()` | Same (Remove animations) | `reduceMotionChanged` |
| `crossFade` | `prefersCrossFadeTransitions()` | Always `false` | No event exists; re-read on every AppState `active` |
| `reduceTransparency` | `isReduceTransparencyEnabled()` | `false` | `reduceTransparencyChanged` |
| `highContrast` | `isDarkerSystemColorsEnabled()` | `isHighTextContrastEnabled()` | `darkerSystemColorsChanged` / `highTextContrastChanged` |

`motionReduced` = `reduceMotion || crossFade`. Everything is read again whenever the app becomes active. The web only has Reduce Motion.

- **Reduce Motion is live.** Reanimated's `useReducedMotion()` is read once at startup and never updates. Instead:
  - `AppThemeProvider` renders `<ReducedMotionConfig mode={motionReduced ? ReduceMotion.Always : ReduceMotion.Never} />`. Every Reanimated animation left on the default `ReduceMotion.System` then obeys the store, even when the setting changes while the app runs. In development, Reanimated logs a warning when this config is set; that warning is expected.
  - Components pick their choreography from `useA11y().motionReduced`, never from `useReducedMotion()`.
  - The 4.5 fallback animations (the cross-fades that replace motion) set `reduceMotion: ReduceMotion.Never`, so they still play.
- **Increase Contrast** switches the theme to `lightHC` or `darkHC` (3.1.3).
- **Reduce Transparency** makes `useMaterial()` return solid surfaces (3.6).
- **Invert Colors** leaves media alone (12.1, rule 6).
- **Grayscale** changes nothing, because no status relies on color (12.7).
- **Bold Text**: 11.11.

| Other setting | Effect |
|---|---|
| Screen reader on | MediaList replaces MediaGrid (6.13). Every toast stays 10000 ms (6.21). |
| Android "Time to take action" | Toast durations go through `AccessibilityInfo.getRecommendedTimeoutMillis(base)` (6.21) |
| Voice Control, Voice Access | Rule 1 of 12.1: labels start with the visible text |
| Switch Control, Full Keyboard Access, D-pad, hardware keyboards | Every control is reachable in focus order. The 2 pt `focus.ring` shows on keyboard focus (section 6 shared states). Return in SmartInput submits. |

### 12.5 Progress milestone announcements

The Charge shows progress at 60 fps; a screen reader user hears a few calm lines instead. `nextAnnouncement(state, sample)` in `src/features/save/progress-announcer.ts` is a pure function: it takes the last state and a progress sample and returns `{ message, state, wakeAt }`. The save flow calls it on each progress event (at most every 120 ms, 9.1), and again at `wakeAt`, when a line comes due without new progress. It passes any message to `announce()`.

**Gate.** It speaks only when all of these are true:
- a screen reader is running;
- the app is `active`;
- Save is the focused route with nothing above it;
- the transfer is the one the Dock shows.

A save that isn't on the Dock says only how it ended, through the transfer announcer (12.2).

**Timeline** (T0 = Save pressed, S = last byte, D = done, 4.3)

| When | Message | Key |
|---|---|---|
| T0 + 400 ms, if still downloading | The Charge label: "Downloading video", "Downloading GIF", "Downloading photo", "Saving 4 items" | `a11y.progress.video` / `gif` / `photo` / `items` |
| Passing 25%, 50% and 75% | "50 percent". Batches: "50 percent, 2 of 4 saved". | `a11y.progress.milestone`, `a11y.progress.milestoneBatch` |
| Stalled for 5000 ms | "Waiting for the file" | `a11y.progress.stalled` |
| Bytes return after an announced stall or an offline pause | "Download resumed" | `a11y.progress.resumed` |
| S + 1500 ms, if not done | "Saving to Photos" (Android "Saving to Gallery") | `a11y.progress.saving` |
| D + 180 ms | "Saved to Photos" (Android "Saved to Gallery") | `a11y.success.photos`, spoken by the save flow |

**Rules**
1. Messages from this announcer are at least 5000 ms apart. If more milestones pass while it waits, only the highest is spoken; the lower ones count as spoken.
2. Pending milestones are dropped at S.
3. With no known total, there are no percentages. The start line, stall, resume, saving and done lines still play.
4. The estimated total is capped at 95% (9.5), so 75 is the last milestone.
5. A save that finishes before T0 + 400 skips the start line and goes straight to the done line.
6. **Undo of a cancel** resumes the transfer. "Download resumed" plays 400 ms after the Undo. Milestones already spoken stay spoken.
7. Offline pauses are announced by their notice (row 17) and the header's offline status (6.22), not here.
8. The announcer is silent on failure, partial and cancel. The Dock's notice and the toast speak for those.
9. Each milestone plays at most once per transfer.
10. `{percent}` is a bare number ("50", not "50%"), as in all spoken keys (10.4).

**Example.** The 24.0 MB reference video at 2.1 MB/s, about 11 s:
- T0 + 0.4 s "Downloading video";
- 5.4 s "25 percent" (reached at 2.9 s, held for the 5 s spacing);
- 10.4 s "75 percent" (50% passed at 5.7 s and 75% at 8.6 s while it waited; only the highest is spoken, rule 1);
- S at 11.4 s, done at 11.7 s, so the saving line never plays;
- 11.9 s "Saved to Photos".

### 12.6 Screen reader scripts

QA runs these word for word (16.5). The role words ("button", "heading", "dimmed") come from the screen reader and differ between VoiceOver and TalkBack. The script lists only our text.

Scripts A to D start with the tour seen.

**A. VoiceOver, iOS, paste and save (mock 1001)**
1. In Safari, copy `https://x.com/demo/status/1001`. Open X Downloader. The first element is "X Downloader", a heading. Swipe right: "How it works".
2. Swipe right: "Copied a link? Tap Paste."
3. Swipe right: "Dismiss suggestion".
4. Swipe right: "X post link", text field, with the hint "Paste or type a link to a post on X".
5. Swipe right: "Paste". Double-tap. Focus moves to the primary slot, which reads "Finding post…" and is busy.
6. Within about a second: "Post ready. SpaceX. Save video, 148 megabytes." (mock 1001's author and its 1080p size). Nothing else was spoken during the resolve.
7. Focus is still on the primary: "Save video, 148 megabytes", with the hint "Best quality · Saves to Photos". Double-tap.
8. "Downloading video", then milestones, at least 5 s apart (12.5).
9. "Saved to Photos". The Dock has the system Paste control again.
10. In the canvas, after "How it works": "Downloads", a heading, then "Clear downloads". Then "Video from SpaceX, Saved" with the file's size, a link with the actions Open in X and Remove. Then "Share video".
11. Paste the link again. Once the post is ready, a two-finger double-tap anywhere (Magic Tap) saves it.

**B. TalkBack, Android 16, share and Back to X (mock 1003)**
1. In Chrome, open `https://x.com/demo/status/1003`. Share it and choose X Downloader.
2. X Downloader opens in `resolving`. About 0.6 s later, focus is on the primary slot: "Finding post…".
3. "Post ready. Dev Mood. Save GIF." The mock has no size for its GIF, so the label has none either.
4. Double-tap. "Downloading GIF" if the save is still running after 400 ms (12.5, rule 5), then "Saved to Gallery".
5. Focus is on the primary: "Back to X". Double-tap. Chrome is in front again.
6. Repeat steps 1–4, then press system Back instead. Chrome is in front again.

**C. Protected post (mock 4100), either screen reader**
1. Type `x.com/demo/status/4100` and press Go.
2. Hear: "These posts are protected. The author limits who can see their posts, so X Downloader can't get this one."
3. The primary reads "Try another link". The card's button reads "Open in X".
4. Nothing spoken or shown suggests signing in, following or asking for access. The forbidden-term check (16.7) covers this state.

**D. Multi-video post with one item deselected (mock 1013), VoiceOver**
1. Copy `https://x.com/demo/status/1013` and paste it. With VoiceOver on, the MediaList replaces the grid (6.13).
2. Each row reads like "Video 2 of 4, 2 seconds", checkbox, checked.
3. Double-tap the second row: "not checked". The primary reads "Save 3 videos, 3.5 megabytes" (three times 720p).
4. Save. Hear "Saving 3 items", then batch milestones such as "50 percent, 1 of 3 saved", then "Saved to Photos".
5. In the list, each video has a row of its own: "Video 1 of 4 from Kai Moreno, Saved" with its size.

**E. The first start, either screen reader**
1. Install the app (Android: `adb shell pm clear com.jyflix.xvideo`) and open it from its icon. Focus is on "How it works", a heading.
2. Swipe right: "Skip". Swipe right: "Step 1 of 3. Share a video from X. Tap Share …", all in one, small line included. Swipe right: "Next". There is nothing else.
3. Double-tap: "Step 2 of 3. Or copy its link. …". Focus stays on "Next". Double-tap: "Step 3 of 3. Then tap Save. …". The button now reads "Get started".
4. Double-tap. Focus goes to "X post link", the text field.

### 12.7 Touch targets and status without color

- **Targets.** At least 44 × 44 pt on iOS and 48 × 48 dp on Android (3.8). A smaller visual extends its area with `hitSlop` up to that size:
  - Controls drawn 36 tall (the S buttons, a notice's ×) get 4 on iOS and 6 on Android.
  - The link in a downloads-list row, 18 tall, gets 13 above and below.
  - Expanded areas never overlap. Where two would, the visuals move apart instead.
- **Every gesture has a tap path.**
  - The swipe and the long press that take a row off the downloads list or the History: **Clear** in its header, and the row's Remove action (`accessibilityActions`).
  - A long press on Save, which opens the Quality sheet: the QualityChip.
  - The sheet's swipe down: a tap on the dimmed area, the × and Back (Android), or the escape gesture.
  - Swiping a toast away: it leaves by itself.
  - Swiping to another step of the tour: **Next**, and on Android Back. On an iPhone the way back is to open the tour again.
  - A tap on a picture of the tour, which plays it again, needs none: the text under it says the same.
- **Status never relies on color alone.**

| Status | Shape or text besides color |
|---|---|
| Saved | `circle-check` and text ("Saved to Photos · 24 MB") |
| Warning, partial | The icon section 8 names and text ("Saved 3 of 4 · 1 couldn't download") |
| Danger, failed | The icon section 8 names and text ("Download stopped at 62%"); in the downloads list "Failed", with Retry |
| Offline | `wifi-off` and text |
| Stalled, paused | Text in the Charge label ("Waiting for the file…", "Paused · 62%") |
| Selected tile | Filled checkbox. Deselected tiles also get the veil. |
| Progress | Number and bar together |
| Verified author | Badge shape plus the spoken ", verified" (6.8) |
| A row's link | It is written as an address ("x.com/kai/status/123…"); the color only styles it |
| Disabled | `bg.disabled` fill plus no press effect and the disabled state |
| Keyboard focus | 2 pt `focus.ring` outline with a 2 pt gap |

---

## 13. App icon and splash

### 13.1 The Drop mark

The mark is an equilateral drop, pointing down and filling with liquid, over a tray: the Charge frozen into a mark, in Ink & Volt.

It reads as *save down, into your phone*. It is original: no letters, no "X", no crossing diagonals, no bird, no rosette and no blue. Nothing in it echoes X's logo.

**Geometry** (1024 × 1024 canvas)

| Element | Geometry |
|---|---|
| Drop | Equilateral triangle pointing down, side 416. Sharp vertices at (304, 300), (720, 300) and (512, 660.27). All three corners have radius 52, so each corner's tangent points sit 90.07 from its vertex (52 × √3). Bounds: x 342.07–681.93, y 300–608.27. |
| Liquid | A wave clipped to the Drop. Crests at x 304, 512 and 720 (y 384); troughs at x 408 and 616 (y 400); mean level y 392. It fills 55% of the Drop's area. |
| Tray | Rectangle x 342, y 664, 340 × 64, rx 32. The gap under the Drop is 55.73. |
| Mark | x 342–682, y 300–728: 340 × 428, centered at (512, 514). Standalone viewBox: `342 300 340 428`. |

```svg
<!-- assets/brand/drop.svg: the volt variant -->
<svg xmlns="http://www.w3.org/2000/svg" viewBox="342 300 340 428" width="340" height="428">
  <defs>
    <clipPath id="drop">
      <path d="M394.07 300H629.93A52 52 0 0 1 674.97 378L557.03 582.27A52 52 0 0 1 466.97 582.27L349.03 378A52 52 0 0 1 394.07 300Z"/>
    </clipPath>
  </defs>
  <path d="M394.07 300H629.93A52 52 0 0 1 674.97 378L557.03 582.27A52 52 0 0 1 466.97 582.27L349.03 378A52 52 0 0 1 394.07 300Z" fill="#C8F031" fill-opacity="0.28"/>
  <path d="M252 392Q304 376 356 392T460 392T564 392T668 392T772 392V620H252Z" fill="#C8F031" clip-path="url(#drop)"/>
  <rect x="342" y="664" width="340" height="64" rx="32" fill="#C8F031"/>
</svg>
```

- Layers, bottom to top: the Drop underlay, the liquid (clipped), the tray. The mark has no glint, gradient or stroke.
- **Variants**

| Variant | Underlay | Liquid and tray | Used for |
|---|---|---|---|
| `volt` | `#C8F031` at 0.28. On ink it composites to about `#404C19`. | `#C8F031` | App icon, dark splash, adaptive foreground, the brand tiles (13.5) |
| `mono` | `color` at 0.32 | `color` | Light splash (ink) |
| `solid` | `color` at 1.0: the whole Drop is solid, so no liquid line shows | `color` | Anything under 20 px tall, such as the favicon |

- **Component.** `src/ui/brand/drop-mark.tsx`, built on react-native-svg:

```tsx
type DropMarkProps = {
  /** Height in pt. Width is size × 340 / 428, rounded up so that nothing is cut off. */
  size: number;
  variant?: 'volt' | 'mono' | 'solid'; // default 'volt'
  /** Required for mono and solid. */
  color?: ColorValue;
};
```

  - The `ClipPath` id comes from `useId()` with its colons removed, so two marks on one screen never share a clip.
  - The component is decorative: `accessibilityElementsHidden` and `importantForAccessibility="no-hide-descendants"`.
  - A unit test asserts that its path strings equal those in `assets/brand/drop.svg`.
- **Never** recolor the mark outside these variants. Never rotate it, outline it, add a glint, or set it next to X's logo. The X in the app's name beside it (6.30) is a letter of the system font like any other.

### 13.2 iOS icon

| File (1024 × 1024) | Content |
|---|---|
| `assets/images/icon.png` | Opaque and full bleed (iOS applies the mask). Background: a linear gradient, top to bottom, `#1B1E24` → `#0B0C0F`, plus a radial glow centered at (512, 470), radius 380, `#C8F031` easing from 0.12 to 0 (stops 0.12, 0.0864, 0.048, 0.0168, 0 at 0, 0.3, 0.55, 0.78, 1). The `volt` mark scaled 1.15 about (512, 512): 391 × 492, 48% of the icon's height, inside the central 52%. |
| `assets/images/icon-dark.png` | The `volt` mark, scaled as in `icon.png`, on a transparent background. iOS draws its own dark background behind it. |
| `assets/images/icon-tinted.png` | Opaque `#000000` background. Liquid and tray `#FFFFFF`; underlay `#FFFFFF` at 0.36. iOS turns it to grayscale and tints it. |

- **Why 1.15 and the eased glow.** At scale 1 the mark looked undersized in the masked tile and thin at 29–58 px. A linear glow from 0.18 tinted the whole center olive, muddied the underlay and bloomed around the mark at 29 px.

- `app.config.ts`: `ios.icon: { light: './assets/images/icon.png', dark: './assets/images/icon-dark.png', tinted: './assets/images/icon-tinted.png' }` (the `IOSIcons` shape of SDK 58's `@expo/config-types`). Prebuild writes all three into `AppIcon.appiconset`, dark and tinted with their `luminosity` appearances. The top-level `icon` stays `./assets/images/icon.png`.
- Expo flattens the light and tinted icons onto white. Their masters must therefore be fully opaque; a transparent pixel would turn white. Only the dark icon keeps transparency.
- No Icon Composer (`.icon`) file in v1.

### 13.3 Android adaptive icon

The canvas is 1024 × 1024 px for 108 dp. The launcher shows the center 72 dp (a radius of 341 px) through its mask. Content must stay inside the 66 dp safe circle: a radius of 312.9 px.

| Layer | File | Content |
|---|---|---|
| Foreground | `android-icon-foreground.png`, 512 × 512 | The `volt` mark at 0.78 of its size on the 1024 icon canvas, centered, on transparent. 0.78 gives the mark the same share of the visible tile as on iOS. Its farthest point is 21.6 dp from the center, inside the 33 dp safe radius. |
| Background | `android-icon-background.png`, 512 × 512, opaque | The iOS background, with the glow scaled to the visible area: centered at (512, 482), radius 274, with the same eased stops as 13.2 |
| Monochrome | `android-icon-monochrome.png`, 432 × 432 | The mark in `#FFFFFF` at the foreground's scale, underlay at 0.38. Android 13+ themed icons use its alpha only. |

- `adaptiveIcon.backgroundColor` is `BRAND.adaptiveIconBackground`, `#0B0C0F`.
- Android 7.0–7.1 (API 24–25) have no adaptive icons. Their legacy launcher icons come from the top-level `icon`. `android.icon` stays unset.
- Section 16.6 checks the icon in circle, squircle, rounded-square and teardrop masks, and as a themed icon.

### 13.4 Splash

| | Light | Dark |
|---|---|---|
| Background | `#F4F5F7` (`bg.canvas`) | `#0A0B0D` (`bg.canvas`) |
| Image | `splash-icon.png`: the `mono` mark in ink `#0B0C0F` (underlay 0.32) | `splash-icon-dark.png`: the `volt` mark, with its underlay drawn opaque in `#3F4B17` |

- Both images are 512 × 512 and transparent: the central 512 × 512 of the icon canvas (`viewBox="256 256 512 512"`), with the mark at scale 1.
- `imageWidth: 100` in the expo-splash-screen plugin. The mark shows at 66.4 × 83.6 pt.
  - The plugin resizes the image to `imageWidth` × 3 px on iOS and × 4 px on Android, so at 100 the 512 px image is only ever scaled down (to 300 and 400 px).
  - At 200 the mark would double and Android 12+ would clip it; `npm run brand` reports that as a failure.
- On Android 12+, the system draws the image in its 288 dp splash canvas and masks it to a 192 dp circle. The mark's farthest point is 51.3 dp from the center, inside the 96 dp radius.
- **The dark underlay is opaque.** `#3F4B17` is volt at 0.28 composited onto `#0A0B0D`. Without `sharp`, `expo prebuild` resizes splash images with Jimp, which multiplies a semi-transparent pixel's color by its alpha a second time, so a translucent underlay would render at about `#171B0D`, almost invisible. If `BRAND.splashDark` changes, recompute `#3F4B17` in `assets/brand/splash-dark.svg`. The light splash stays translucent: its ink underlay comes through within 3 levels. The adaptive icon layers go through a different resize without this problem.
- The native splash follows the device's appearance, as the app does.
- **`BRAND`** in `app.config.ts`:

```ts
/** Brand colors native surfaces use (splash, adaptive icon). They must equal the theme's. */
export const BRAND = {
  splashLight: '#F4F5F7', // colors.light.bg.canvas
  splashDark: '#0A0B0D', // colors.dark.bg.canvas
  adaptiveIconBackground: '#0B0C0F', // brand.ink
} as const;
```

  It is exported so `src/theme/__tests__/brand-sync.test.ts` can compare it with the theme.

### 13.5 Favicon and in-app marks

- **Favicon** (`assets/images/favicon.png`, web): 48 × 48 px. An ink `#0B0C0F` rounded square, radius 10, with the `solid` volt mark 24 px tall, centered.
- **The brand tile**, the `volt` mark on ink:

| Size | Radius | Mark | Where |
|---|---|---|---|
| 28 pt | 8 | 14 pt tall | Save header (6.30), as `BrandTile` (`src/ui/brand/brand-tile.tsx`) |
| 81 pt | 21 | 40 pt tall | The share sheet in the tour's first picture (7.10), as `BrandTile`. On a phone it's about 60 pt, once the picture is scaled down |
| 64 pt | 16 | 32 pt tall | The idle canvas (7.1). `HomeHero` draws it, because it scales down to 44 pt and sits in the glow. |

  - The background is ink `#0B0C0F` in both themes, with `borderCurve: 'continuous'`.
  - In dark mode, a 1 pt inside border in the fixed token `brand.tileStroke`, `rgba(255,255,255,0.12)`, separates the tile from the dark canvas.
  - The tile is decorative. The header's title carries the name (12.1).

### 13.6 Asset pipeline

- **Masters** live in `assets/brand/`: `drop.svg` (the 13.1 mark, verbatim), `icon.svg`, `icon-dark.svg`, `icon-tinted.svg`, `adaptive-foreground.svg`, `adaptive-background.svg`, `monochrome.svg`, `splash.svg`, `splash-dark.svg` and `favicon.svg`. Each draws the mark from the 13.1 geometry and has a `<title>`, which Biome's accessibility rules require.
- **`scripts/render-brand-assets.mjs`** (`npm run brand`) renders them with Playwright's Chromium at deviceScaleFactor 1, using the project's `@playwright/test` or else a global `playwright`. It then reads each PNG back and checks its size, color type, alpha and safe zone, and the splash framing at the `imageWidth` it reads from `app.config.ts`. Re-running produces identical bytes. `npm run brand -- --preview <dir>` also writes review sheets to `<dir>` (16.6).
- **Outputs** are committed, at these sizes:

| File | Size | Alpha |
|---|---|---|
| `icon.png` | 1024 × 1024 | None (RGB) |
| `icon-dark.png` | 1024 × 1024 | Transparent |
| `icon-tinted.png` | 1024 × 1024 | None (RGB) |
| `android-icon-foreground.png` | 512 × 512 | Transparent |
| `android-icon-background.png` | 512 × 512 | None (RGB) |
| `android-icon-monochrome.png` | 432 × 432 | Transparent |
| `splash-icon.png`, `splash-icon-dark.png` | 512 × 512 | Transparent |
| `favicon.png` | 48 × 48 | Transparent corners |

- CI never renders. A unit test checks each output's dimensions from its PNG header.
- Icons and the splash are native assets. A change ships only in a new build (`npx expo prebuild --clean`, then a build), never in an over-the-air update.

---

## 14. Implementation notes

### 14.1 Keyboard: react-native-keyboard-controller

**Package.** `react-native-keyboard-controller` 1.22.7, the version the SDK 58 docs recommend. It has native code. `package.json` also sets a static flag of Reanimated:

```json
"reanimated": {
  "staticFeatureFlags": {
    "DISABLE_COMMIT_PAUSING_MECHANISM": true
  }
}
```

The Podfile and the Gradle build read this key, so a change to it takes effect only in a new build (`npx expo prebuild --clean`).

**Provider.** `<KeyboardProvider>` with no props, in the 2.2 wrap order (`GestureHandlerRootView` › `KeyboardProvider` › `AppThemeProvider` › `ThemeProvider` › `Stack`).

**Checked in the 1.22.7 source:**

1. `KeyboardProvider`: `enabled` defaults to `true` and `preload` defaults to `true`. With Android edge-to-edge, it forces `statusBarTranslucent`, `navigationBarTranslucent` and `preserveEdgeToEdge`, which matches 11.8.
2. `useReanimatedKeyboardAnimation()` returns `{ height, progress }`, both Reanimated `SharedValue<number>`. `height` is 0 when closed and minus the keyboard height when open; `progress` goes from 0 to 1.
3. `KeyboardStickyView` sets `translateY = height + interpolate(progress, [0, 1], [closed, opened])`, with no clamp. A keyboard shorter than `opened` (the iPad shortcuts bar) would therefore push the Dock *below* its rest position.
4. The sticky view and `useReanimatedKeyboardAnimation()` move their views through Reanimated (`Reanimated.View` with `useAnimatedStyle`). In Reanimated 4.7.1, every React commit pauses Reanimated's own commits until React's tree mounts (`ReanimatedCommitHook` calls `pauseReanimatedCommits()`, `ReanimatedMountHook` resumes them), so a React state update right before a keyboard event holds back the keyboard frames that land in that window. `DISABLE_COMMIT_PAUSING_MECHANISM` turns the pause off (`UpdatesRegistryManager.cpp`). The Dock's own view below has the same exposure, so the flag is on. On-device checks 3 and 4 below are about it.
5. With the provider active on Android, its edge-to-edge root view adds no IME bottom padding. The window never resizes under the Dock.
6. On web, the bindings are no-ops: `height` and `progress` stay 0, so the Dock stays at rest.
7. Peer dependency: `react-native-reanimated` 3.0.0 or later (the app has 4.7.1).

**Never use:**
- `useAnimatedKeyboard` (deprecated in Reanimated 4.7);
- React Native's or keyboard-controller's `KeyboardAvoidingView`;
- `KeyboardStickyView` (item 3).

**`DockKeyboardView`** (`src/features/save/components/dock-keyboard-view.tsx`) wraps the Dock (6.1, 4.3).

```tsx
export function DockKeyboardView({ children, style, layout, shift }: DockKeyboardViewProps) {
  const { height, progress } = useReanimatedKeyboardAnimation();
  const lift = useSharedValue(0); // D − 8
  const outer = useRef<HostInstance>(null);
  const frame = useSafeAreaFrame();
  const measure = useCallback(() => {
    outer.current?.measureInWindow((_x, y, _width, h) => {
      // D: from the Dock's resting bottom edge to the bottom of the window.
      lift.set(Math.max(0, frame.height - (y + h) - 8));
    });
  }, [frame.height, lift]);
  useEffect(measure, [measure]);
  const offset = useDerivedValue(() => Math.min(0, height.get() + progress.get() * lift.get()));
  useAnimatedReaction(
    () => offset.get(),
    (value) => {
      shift?.set(value);
    },
  );
  const lifted = useAnimatedStyle(() => ({ transform: [{ translateY: offset.get() }] }));
  return (
    <Animated.View
      ref={outer}
      collapsable={false}
      pointerEvents="box-none"
      hitSlop={REACH.hitSlop} // REACH = liftReach(Platform.OS)
      onLayout={measure}
      layout={layout}
      style={[style, REACH.style]}
    >
      <Animated.View style={lifted}>{children}</Animated.View>
    </Animated.View>
  );
}
```

- **Why it works.** Open, `translateY = −K + (D − 8)`. That moves the Dock's bottom edge from D to K + 8: 8 pt above the keyboard, whatever the keyboard's height. `Math.min(0, …)` keeps it from ever going below rest.
- **Measuring.** `measureInWindow` runs on the outer, untransformed view, so the lift never measures itself. It runs again:
  - on every layout of the outer view (the Dock's height changes between rows and with font scale);
  - on every window size change (`useSafeAreaFrame()`: rotation, Split View, foldables).
- **The reach.** iOS and Android look for a touch only in views it is inside of, and the lift moves the Dock out of the view that holds it. So that view reaches 800 above the resting Dock, further than any keyboard lifts it (`liftReach()` in `src/features/save/dock/geometry.ts`). Otherwise a tap on the lifted Dock goes to the canvas behind it, which closes the keyboard. `pointerEvents="box-none"` lets everything beside the Dock through to the canvas.
  - iOS counts `hitSlop` as inside. The view itself stays where the Dock rests, because VoiceOver goes by position.
  - Android does so only for React Native's own touches. The text field gets its touches from Android, and TalkBack cuts the bounds of a control to those of the view around it. So there the view really is 800 taller: `paddingTop` adds it, and a negative `marginTop` takes the room back. 800 dp is a whole number of pixels at every density, so nothing moves by even one. TalkBack goes by position too: the header is a view of its own (`collapsable={false}`), or the Dock would come before the title.
- **`layout`** is the Dock's own transition. The outer view carries it too, so the Dock's bottom edge stays still while its height animates (6.1).
- **`shift`** hands the Dock's offset on, frame for frame. The toast above the Dock moves by the same value (6.21).
- **D at rest** is what `dockBottomSpace()` (`src/features/save/screen/edges.ts`) leaves under the Dock. On iOS that is the bottom inset minus 10, and at least 12: 24 on the 393 × 852 reference iPhone, whose inset is 34. On Android it is the navigation bar's inset plus 12.

**On-device checks** (part of 16.4):
1. iOS interactive dismiss: the Dock tracks the finger with no lag or jump.
2. Android, gesture and 3-button navigation: the keyboard's top edge sits exactly at `height` from the window bottom (the IME inset includes the navigation bar). The 8 pt gap holds in both modes.
3. iOS, with the flag on: focusing the input while a notice collapses (a state update right before the keyboard event) still animates the Dock.
4. The flag causes no regressions elsewhere: the Charge, the sheet's transitions and the downloads list's swipes run as before.

### 14.2 Lists

Nothing in the app is long enough to virtualize.

| List | Component | Notes |
|---|---|---|
| The downloads list and the History | Plain `View` rows in the canvas `ScrollView` | 7.1. The History draws 20 rows, and 20 more with each **Show more**, so a long one costs nothing at launch. While something downloads it isn't drawn again: it follows its own store. A finished row swipes with `ReanimatedSwipeable`, except on the web. Rows age on a one-second clock while the list is on screen, so a stalled download says so (9.5). |
| MediaGrid (2–4) | Plain `View` | 6.10 |
| MediaList (up to 4) | Plain `View` | 6.13 |
| Quality rows | Plain `View` rows in the sheet's `ScrollView` | 6.14. They scroll once they are taller than 60% of the window. |

### 14.4 Images (expo-image)

| Use | Props |
|---|---|
| MediaHero | `priority="high"`, `cachePolicy="memory-disk"`, `contentFit` per 6.9, `placeholderContentFit` equal to `contentFit` (no flicker), `transition={{ duration: 150, skipOnCacheHit: 'all' }}` (no transition with Reduce Motion) |
| MediaTile, and the thumbnails of the MediaList, the quality sheet, the downloads list and the History | `priority="normal"`, `cachePolicy="memory-disk"`, `recyclingKey` = the item's key, `transition={{ duration: 150, skipOnCacheHit: 'all' }}`, so a cached image shows at once |
| The PostCard's avatar | `cachePolicy="memory-disk"`, `recyclingKey` = the author handle, the same transition |

- **Prefetch.** As soon as a post arrives, `Image.prefetch(urls, 'memory-disk')` for its avatar and its media thumbnails (`postImageUrls()` in `src/core/posts.ts`).
- **Deleted.** Once nothing saved is listed any more and Undo is gone, `Image.clearDiskCache()` deletes all of them (`src/features/downloads/actions.ts`).
- **Failure.** Every image takes an `onError` fallback from 9.8: `film` (videos and GIFs) or `image` (photos) in `text.tertiary` on the placeholder fill, 20 pt (28 in the MediaHero), and `user` 20 for avatars. It never shows a broken-image glyph.
- **No URL, or another site's.** Only https URLs on X's media servers reach expo-image or `Image.prefetch()`, next to the web preview's own demo images. Without one, the same fallback, or the avatar monogram, renders directly (9.8).

### 14.5 State

| Store | File | Holds |
|---|---|---|
| `useFlow` | `src/features/save/use-save-flow.ts` | The Save machine's state, the lookup under way, the Undo window and the clock of the figures that tick. It is a module store, so the quality sheet reads the same state. |
| `useDownloads` | `src/core/downloads.ts` | Every save of this run: a batch per save, a job per item, with their progress and files (9.5–9.7) |
| `useHistory` | `src/core/history.ts` | What was saved, as the storage has it: the History (7.1) |
| `useVisit` | `src/features/downloads/visit.ts` | When this visit to the app began: what was saved before is the History's (7.1) |
| `useHiddenRows` | `src/features/downloads/use-list.ts` | The rows taken off the downloads list (7.1) |
| `useToast` | `src/features/toast/store.ts` | The current toast, its Undo, its timer (6.21) |
| `useTour` | `src/features/tour/store.ts` | Whether the tour is open, or coming or going (7.10) |
| `useA11y` | `src/theme/a11y.ts` | The system's accessibility settings (12.4) |
| `useHiddenPages` | `src/core/hidden-pages.ts` | The web pages open out of sight, for the lookup through X's own page (8.2) |

All of them live in memory and end with the process, except what `useHistory` holds. What stays on the phone is the History (`xvideo.history`, 7.1), the list of the last 50 links (`xvideo.clipboard`, 11.4), that the tour was seen (`xvideo.tour`, 7.10), the pictures expo-image cached (14.4) and, until the next launch deletes them, the files in the app's downloads cache (9.7).

**Save machine** (`src/features/save/machine.ts`). A pure reducer: `reduce(state, event)` returns the next state and the step's side effects as data, `{ state, commands }`. It imports nothing from React, React Native or `@/core`. The types in that file are the reference; in outline:

```ts
type Via = 'share' | 'link' | 'input'; // 'link' = deep link, 'input' = typed or pasted

type Arrival = { input: string; via: Via; at: number; rateLimitRetries: number }; // a link on its way to a post
type PostContext = { post: Post; via: Via; input: string; mediaIndex?: number; selected: number[]; quality: QualityChoice };

type SaveState =
  | { tag: 'idle'; hint?: HomeHint } // the hint: Paste link found nothing usable (8.6)
  | { tag: 'typing'; text: string; submitted: boolean }
  | (Arrival & { tag: 'resolving'; auto?: AutoRetryReason })
  | (Arrival & { tag: 'failedResolve'; error: EngineError; failedAt: number; quiet: boolean; shortLink?: boolean; retryAt?: number })
  | (PostContext & { tag: 'ready'; batch?: { id: string; held: boolean } })
  | (PostContext & { tag: 'active'; phase: 'downloading' | 'saving' | 'paused'; batchId: string; since: number })
  | (PostContext & { tag: 'done'; batchId: string; at: number })
  | (PostContext & { tag: 'failedTransfer'; batchId: string; error: EngineError; at: number })
  | (PostContext & { tag: 'partial'; batchId: string; saved: number; failed: number; total: number; at: number });

type SaveEvent =
  | { type: 'PASTE'; text: string; source: 'control' | 'clipboard' | 'field'; at: number }
  | { type: 'PASTE_FAILED' }
  | { type: 'SHARE'; text: string; via: 'share' | 'link'; at: number }
  | { type: 'TYPE'; text: string }
  | { type: 'SUBMIT'; at: number }
  | { type: 'CLEAR' }
  | { type: 'RESOLVED'; load: number; post: Post; mediaIndex?: number }
  | { type: 'RESOLVE_FAILED'; load: number; error: EngineError; at: number; background: boolean; shortLink?: boolean; retryAt?: number }
  | { type: 'RETRY'; at: number; auto?: AutoRetryReason; offline?: boolean }
  | { type: 'TOGGLE_ITEM'; index: number }
  | { type: 'OPEN_QUALITY' }
  | { type: 'PICK_QUALITY'; quality: QualityChoice }
  | { type: 'SAVE_PRESSED' }
  | { type: 'SAVE'; batchId: string; at: number }
  | { type: 'SAVE_SMALLER' }
  | { type: 'SAVING' | 'PAUSED' | 'RESUMED' | 'DONE'; batchId: string; at: number }
  | { type: 'FAILED'; batchId: string; error: EngineError; at: number }
  | { type: 'PARTIAL'; batchId: string; saved: number; failed: number; total: number; failedWhile: 'download' | 'save'; at: number }
  | { type: 'TRANSFER_CANCELED'; batchId: string; held: boolean }
  | { type: 'CANCEL' | 'UNDO_CANCEL' | 'DISMISS'; at: number }
  | { type: 'UNDO_EXPIRED' }
  | { type: 'BACK'; otherTransferRunning: boolean }
  | { type: 'APP_ACTIVE'; at: number; newClipboardLink: boolean };
```

- `ready.single` and `ready.multi` from 2.5 are `ready` with one or several media; `active.*` is `phase`. A `ready` whose `batch` is `held` is a cancel in its Undo window (9.6).
- Saving takes two steps. `SAVE_PRESSED` checks that something is selected and asks for the start; `SAVE` reports the batch that started.
- There are **no** `PROGRESS` or `STALL` events. Progress lives in `useDownloads`; stalls are derived from progress timestamps (9.5). The machine changes only when the Dock's row changes.
- **Effects** live in `useSaveFlow()` (`src/features/save/use-save-flow.ts`). It runs the commands (lookups, transfers, haptics, `announce()`, focus moves, the quality sheet) and turns what happens in the stores into events. It's the only place that does both.
- `SHARE`, and `PASTE` with a link, are accepted in every state (2.5). `APP_ACTIVE` ends `done` only when `newClipboardLink` is true and the done state is at least 2 s old (2.5).

**`dockModel(state, side, context)`** (`src/features/save/dock-model.ts`) is pure and returns everything the Dock draws. The 6.1 table is its test oracle. It calls `t()` and `tp()` for the side it is given (11.14), so every text in the model is final and the Dock only draws it. The types in that file are the reference; in outline:

```ts
type DockContext = {
  pasteButtonAvailable: boolean; // isPasteButtonAvailable
  clipboard: ClipboardOffer; // nothing, the iOS paste nudge, or Android's suggested link
  otherTransferRunning: boolean; // rows 21 and 22
  shareable: boolean; // a save Photos refused still has its file (8.7)
  offline: boolean;
  fontScale: number;
  inputFocused: boolean; // the raw text shows instead of the Link Lift (6.2)
  error: ErrorView | null; // errorFor(): an inline hint (8.6), a resolve error's card or a transfer notice (section 8)
  resolve?: ResolveProgress; // in `resolving`
  transfer?: TransferSnapshot; // the batch on screen, from `active` to `partial`
  transferEachSecond?: TransferSnapshot; // the once-a-second copy the speed caption and the Charge's value read
};

type DockModel = {
  row: DockRow; // the 6.1 table
  notice: DockNotice | null; // id, variant, title, body, eyebrow, icon, kept, dismiss, announcement
  input: DockInput; // mode 'empty' | 'text' | 'lift', value, placeholder, lift, clear, warning
  caption: DockCaption | null; // text, icon, focusable
  primary: { kind: 'pasteControl' } | DockButton | DockCharge; // a button's label, shortLabel and accessibility texts
  side: DockSideButton[]; // quality, share, cancel, dismiss
  sideOnSecondRow: boolean; // font scale ≥ 1.3 (6.1)
  magicTap: DockAction | null; // the primary's action (6.1)
};
```

**Progress to pixels.** A progress event reaches `useDownloads` at most every 120 ms (9.1), and the Dock and the row in the list render its numbers. The Charge tweens a Reanimated shared value to each new fraction over 130 ms (4.3), so its fill moves on the UI thread between events. The speed and ETA caption updates once a second, as does the Charge's accessibility value (12.1).

### 14.6 Performance budgets

| Measure | Budget | How it's measured |
|---|---|---|
| Cold start to Save's first frame, Android | ≤ 1500 ms on a Pixel 6a | `adb shell am start -W com.jyflix.xvideo/.MainActivity`: `TotalTime`, median of 5 runs after `adb shell am force-stop` |
| Cold start to Save's first frame, iOS | ≤ 1000 ms on an iPhone 12 | Instruments, App Launch template, median of 5 |
| Skeleton visible after a valid paste | ≤ 100 ms | A screen recording, frame by frame |
| `parseInput()` | Linear: under 200 ms for 100,000 characters | `src/engine/__tests__/links-linear.test.ts` |
| Done (last byte to "Saved to Photos") | ≤ 900 ms (`motion.dur.doneBudget`) | A unit test holds the animation to it (`src/features/save/dock/__tests__/timing.test.ts`); on a phone, a screen recording |
| The Charge | 60 fps, janky frames < 5% | `adb shell dumpsys gfxinfo com.jyflix.xvideo` over a 30 s download on a Pixel 6a; Instruments Animation Hitches on iOS |

Measurements use release builds of the mock engine (16.1), never development builds.

### 14.7 Testing

**Unit tests** (vitest, `npm test`)

| Area | What it asserts |
|---|---|
| `dockModel` | Every 6.1 row for `'ios'` and `'android'`, plus the iOS fallback (no Paste control). Each row's caption focusability (12.1). |
| Save machine | One test per arrow in the 2.5 diagram, plus: `SHARE` accepted in every state; errors never trap; `done` ends only by its exits |
| The lookup | Each source's answers, over fixtures; the order, the timing and which failure shows (8.2, 8.11), over scripted sources. No test uses the network. |
| Downloads | The queue, kept bytes, offline pauses, cancels, retries and the save to Photos (8.7, 9.5–9.7), with the file system, the network and Photos faked |
| The downloads list | Its rows, order, words and actions (7.1) |
| The History | What it keeps of a save, in which order, and that the storage always holds what it shows; its days, rows and actions; when a visit begins (7.1) |
| The tour | When it shows, whatever the storage does; its steps and swipes; that every picture ends in time (7.10) |
| Errors | `errorView()` against every table of section 8 |
| Copy | The 8.3 rules over `strings.ts`, and that file against 8.3.2, 10.2, 10.3 and 10.4 |
| Privacy | PRIVACY.md, README and SECURITY.md list exactly the hosts the app contacts and say what it remembers, and PRIVACY.md names everything the History keeps of a save. Short links are followed one hop at a time, without cookies and never off X (`src/__tests__/privacy-docs.test.ts`). |
| Forbidden tokens | Source scan of `src/`, `app.config.ts`, `plugins/` and `assets/brand/`: no X brand blue, the hex value hard rule 4 names (0.2), in any case; no `badge-check` or `BadgeCheck` import; no import from `@shopify/react-native-skia`, `lottie-react-native` or `rive-react-native`; no `fontFamily` outside `src/ui/text.tsx` and `src/theme/type.ts`; no font files |
| Contrast | Recomputes every pair in 3.1.4 from the token values: text 4.5:1, large text and non-text 3:1, and 7:1 in the high-contrast palettes for body text |
| Haptics | 11.5 |
| VoiceOver | A source scan for what it needs beyond TalkBack: `onAccessibilityTap` beside each `activate` action and on each element that holds a button or a link, a view of its own for each gesture, a name for the segmented control. `MagicTapView`, and whether React Native still needs it. |
| The Dock on a phone | What the view around it is given for touches on each platform (14.1), and that nothing is drawn over the Paste control (6.1) |
| Announcer | `announce()` routing per platform; U+200B alternation; FIFO spacing; the 7000 ms clear. `nextAnnouncement()` against every 12.5 rule. |
| Spoken formatters | The `spoken*` functions of 9.4 |
| Brand | `BRAND` equals the theme (13.4); `DropMark` paths equal `assets/brand/drop.svg`; PNG sizes (13.6) |
| Share routing | `shareRoute()` adds `via=share`; deep links pass through unchanged (11.9) |
| Native config and releases | `app.config.ts`, the config plugin's Android manifest and iOS share extension, the release scripts and the release workflow |

**Lint rules** (Biome `noRestrictedImports` overrides in `biome.json`)

| Files | Rule |
|---|---|
| All of `src/` except `src/ui/text.tsx` and `src/components/` | `react-native`: `importNames: ['Text']` is restricted ("Use Text from @/ui/text") |
| All of `src/` except `src/core/haptics.ts` | `expo-haptics` is restricted ("Use @/core/haptics") |
| `src/ui/**` | No `@/core`, `@/features` or `@/engine` imports: UI primitives stay presentational |
| `src/engine/**` | No `react-native`, `expo-*`, `@/core`, `@/ui` or `@/features` imports: the engine stays pure |
| `src/components/**`, the crash screens | No app layer (`@/theme`, `@/core`, `@/ui`, `@/features`, `@/engine`, `@/app`, `@/copy`) and no `lucide-react-native` (7.7) |
| Everywhere | No `@shopify/react-native-skia`, `lottie-react-native` or `rive-react-native` |

**End-to-end tests** (Playwright against the web build, four projects, 11.14)

| File | Covers |
|---|---|
| `e2e/smoke.spec.ts` | The web build starts |
| `e2e/save.spec.ts` | The empty screen, saving, the quality sheet, resolve and transfer errors, cancel and Undo, shares. It reads the live region for what is announced (12.2, 12.5). |
| `e2e/save-behavior.spec.ts` | A cold share's first frame, the downloads list, retrying one item, posts of text, when notices are announced, holding the Undo bar |
| `e2e/history.spec.ts` | The History (7.1): after a restart, opening a post again and the way back, both Clear buttons and Undo, a long press, Show more, its headings and labels, the way to the tour and the privacy policy |
| `e2e/tour.spec.ts` | The tour (7.10): the first start, every way through it and out of it, a post that opens the app or comes in meanwhile, a keyboard, a screen reader, Reduce Motion |
| `e2e/save-shots.spec.ts` | The screenshot catalog (16.3): one image per ID, only with `SAVE_SHOTS_DIR` set |

Every spec but the tour's starts with the tour seen (`e2e/support/save.ts`).

**Against the real services.** The checks above never leave the machine. Three others do, so they can fail for reasons outside this repository, and none of them runs on every push:
- `npm run check:x` looks real public posts up with the app's engine, and with each source on its own (`src/engine/__live__/x.live.ts`).
- `.github/workflows/check-android.yml` saves real posts with the real APK on an emulator, and `check-ios.yml` with the iPhone app in the simulator (16.7).

---

## 15. Implementation map

### 15.1 Folder structure

```
src/
  app/                              routes only (2.2)
    _layout.tsx                     root Stack, providers, HiddenPages, LiveAnnouncer, splash logic
    index.tsx                       Save, the one screen
    quality.tsx                     the Quality sheet
    +native-intent.tsx  +not-found.tsx
  theme/                            tokens (15.2)
    colors.ts  type.ts  space.ts  radius.ts  elevation.ts  motion.ts
    navigation.ts                   3.1.6 colors and the React Navigation theme
    a11y.ts                         useA11y (12.4)
    theme-root.tsx                  AppThemeProvider: scheme, contrast, ReducedMotionConfig, system background
    types.ts  index.ts              useTheme()
  ui/                               presentational primitives; never import @/core, @/features or @/engine
    text.tsx  icon.tsx  pressable.tsx  button.tsx  icon-button.tsx  spinner.tsx
    progress-ring.tsx  progress-bar.tsx  skeleton.tsx  skeleton-group.tsx  notice-row.tsx
    screen-header.tsx  sheet-header.tsx  web-sheet.tsx  sheet.ts  platform.ts  metrics.ts  looks.ts  color.ts  animation.ts
    material/                       useMaterial.ts  material.ts  dock-surface.tsx (3.6)
    brand/                          drop-mark.tsx  drop-paths.ts  brand-tile.tsx (13.5)
    a11y/                           announce.ts  live-queue.ts  live-announcer.tsx  focus.ts  web-label.tsx (12.2)
                                    magic-tap-view.tsx (6.1)
  features/
    save/                           machine.ts  dock-model.ts  use-save-flow.ts  progress-announcer.ts (14.5, 12.5)
      components/                   save-header  save-dock  dock-keyboard-view  dock-border  smart-input  link-lift
                                    paste-button  charge  home-hero  error-card
      dock/                         the Dock's geometry, looks, timing, labels and accessibility, as plain functions
      screen/                       what the canvas shows, the card's fit, the hero, the Dock's rest position, the splash
    post/                           labels.ts  layout.ts  media.ts  monogram.ts
      components/                   post-card  post-avatar  post-menu  post-skeleton  verification-badge  media-hero
                                    media-grid  media-tile  media-list  media-image  media-badge  tile-check
                                    sensitive-cover  quality-chip
    quality/                        rows.ts  store.ts
      components/                   quality-picker  quality-option
    downloads/                      list.ts  history.ts  use-list.ts  actions.ts  visit.ts  today.ts  place.ts (7.1)
      components/                   download-list  list-row  history-list  history-row  list-header  byline
                                    swipe-to-remove  share-menu
    transfers/                      rows.ts  actions.ts  clock.ts  transfer-announcer.ts (12.2)
      components/                   media-thumb
    errors/                         error-view.ts  from-x.ts (section 8)
    toast/                          store.ts  timing.ts  host.ts  spoken.ts (6.21)
      components/                   toast-host  undo-bar
    tour/                           store.ts  steps.ts  use-steps.ts  scene.ts (7.10)
      components/                   tour-host  tour  dots  picture  share-scene  paste-scene  save-scene  scene-parts
    shell/                          route-options.ts  offline-status.ts
      components/                   offline-status  hidden-pages
  copy/                             strings.ts  t.ts  side.ts  forbidden.ts (section 10, 8.3)
  core/                             what touches the phone: posts, downloads, history, downloader, saver, files, share,
                                    clipboard, network, haptics, persist, pages, hidden-pages, client, timings (9.1),
                                    dev-aids (16.2);
                                    `.web.ts` files stand in for the native ones on the web
  engine/                           links, lookup, post and media parsing, errors, formats, mock; pure TypeScript
    sources/                        fxtwitter  embed-page  vxtwitter  lookup (8.2)
    __fixtures__/                   the posts the mock engine and the tests use
    __live__/                       npm run check:x (14.7)
  components/                       app-error.tsx  crash.ts, the crash screens (7.7)
modules/                            the app's own native modules (Android): share-with-text, web-view-check
plugins/with-x-video.js             the config plugin
assets/brand/*.svg                  the masters (13.6), rendered by scripts/render-brand-assets.mjs to assets/images/
public/                             the web preview's page and demo images
e2e/                                the end-to-end tests (14.7)
```

- Unit tests sit in a `__tests__/` folder beside what they test.
- Component files are kebab-case `.tsx` and export one PascalCase component (`save-dock.tsx` exports `SaveDock`).
- Path aliases: `@/theme`, `@/ui`, `@/features/<name>`, `@/core`, `@/engine`, `@/copy`.
- Layering: `app` → `features` → `ui` and `theme` → nothing app-specific. `features` may import `@/core`, `@/engine` and `@/copy`. The lint rules in 14.7 guard `ui`, `engine` and the crash screens.

### 15.2 Theme tokens in TypeScript

```ts
// src/theme/types.ts
export type Scheme = 'light' | 'dark';
export type PaletteName = 'light' | 'dark' | 'lightHC' | 'darkHC';

export type ColorTokens = {
  bg: { canvas: string; surface: string; elevated: string; field: string; pressed: string; inverse: string; disabled: string };
  line: { separator: string; border: string; strong: string; highlight: string };
  text: {
    primary: string; secondary: string; tertiary: string; disabled: string;
    link: string; onInverse: string; onInverseSecondary: string;
  };
  accent: { fill: string; pressed: string; on: string; soft: string; text: string; spark: string; onInverse: string };
  progress: { track: string; labelOnFill: string; frozen: string };
  status: {
    success: string; successContainer: string;
    warning: string; warningContainer: string;
    danger: string; dangerPressed: string; onDanger: string; dangerContainer: string;
    info: string; infoContainer: string;
  };
  verified: { blue: string; business: string; government: string; check: string };
  overlay: { scrim: string; tileVeil: string };
  skeleton: { base: string; highlight: string };
  focus: { ring: string };
};

type DeepPartial<T> = { [K in keyof T]?: T[K] extends object ? DeepPartial<T[K]> : T[K] };
/** 3.1.3: only the tokens Increase Contrast changes. */
export type ContrastOverrides = DeepPartial<ColorTokens>;

/** 3.1.6, resolved for one scheme. */
export type NavigationColors = {
  tint: string; // React Navigation's primary
  ripple: string; // Android's ripple on bg.field
  badge: string; // React Navigation's notification
};

/** Values that don't change with the scheme (3.1.1, 3.1.2 fixed tokens). */
export type FixedTokens = {
  brand: { ink: '#0B0C0F'; volt: '#C8F031'; graphite: '#1B1E24'; tileStroke: 'rgba(255,255,255,0.12)' };
  media: {
    badge: string; // rgba(11,12,15,0.62)
    gradient: { colors: readonly [string, string]; locations: readonly [0.6, 1] }; // transparent → rgba(0,0,0,0.45)
    transfer: string;
    selectedRing: { color: '#FFFFFF'; width: 2; outerColor: 'rgba(0,0,0,0.35)'; outerWidth: 1 };
  };
  player: { text: '#FFFFFF' }; // white over media
};

export type TypeRole =
  | 'display' | 'title1' | 'title2' | 'title3' | 'headline' | 'body' | 'name' | 'postText'
  | 'callout' | 'subhead' | 'footnote' | 'caption' | 'micro'
  | 'numeric.l' | 'numeric.m' | 'numeric.s' | 'mono';

export type DynamicTypeRamp =
  | 'largeTitle' | 'title1' | 'title2' | 'title3' | 'headline' | 'body'
  | 'callout' | 'subheadline' | 'footnote' | 'caption1' | 'caption2';

export type TypeToken = {
  size: number;
  lineHeight: number;
  weight: 400 | 500 | 600 | 700 | 800; // text.tsx maps these per platform (11.11)
  tracking: number; // letterSpacing in pt
  ramp: DynamicTypeRamp; // iOS dynamicTypeRamp
  maxScale: number | null; // maxFontSizeMultiplier; null = uncapped (passed as 0)
  uppercase?: true;
  tabular?: true; // fontVariant: ['tabular-nums']
  family?: 'mono'; // Menlo (iOS) / monospace (Android)
};

export type Spring = { stiffness: number; damping: number; mass: number };
export type Bezier = readonly [number, number, number, number];

export type Theme = {
  scheme: Scheme;
  palette: PaletteName;
  colors: ColorTokens;
  nav: NavigationColors;
  fixed: FixedTokens;
  type: Record<TypeRole, TypeToken>;
  space: typeof space;
  layout: { margin: 16 | 20; dockInset: 12; cardGap: 12; sectionGap: 24; maxContent: 560 };
  radius: typeof radius;
  elevation: Record<'e0' | 'e1' | 'e2' | 'e3', ViewStyle>; // resolved for this platform and scheme (3.5)
  motion: typeof motion; // src/theme/motion.ts
};
```

```ts
// src/theme/type.ts (values from 3.2)
export const type = {
  display: { size: 34, lineHeight: 40, weight: 800, tracking: -0.6, ramp: 'largeTitle', maxScale: 2 },
  title1: { size: 28, lineHeight: 34, weight: 700, tracking: -0.4, ramp: 'title1', maxScale: 2 },
  title2: { size: 22, lineHeight: 28, weight: 700, tracking: -0.2, ramp: 'title2', maxScale: 2 },
  title3: { size: 20, lineHeight: 25, weight: 600, tracking: -0.2, ramp: 'title3', maxScale: 2 },
  headline: { size: 17, lineHeight: 22, weight: 600, tracking: -0.2, ramp: 'headline', maxScale: 2 },
  body: { size: 16, lineHeight: 22, weight: 400, tracking: 0, ramp: 'body', maxScale: null },
  name: { size: 16, lineHeight: 21, weight: 600, tracking: 0, ramp: 'body', maxScale: 2 },
  postText: { size: 15, lineHeight: 21, weight: 400, tracking: 0, ramp: 'callout', maxScale: null },
  callout: { size: 15, lineHeight: 20, weight: 500, tracking: 0, ramp: 'callout', maxScale: 2 },
  subhead: { size: 14, lineHeight: 19, weight: 400, tracking: 0, ramp: 'subheadline', maxScale: 2 },
  footnote: { size: 13, lineHeight: 18, weight: 400, tracking: 0, ramp: 'footnote', maxScale: 2 },
  caption: { size: 12, lineHeight: 16, weight: 500, tracking: 0, ramp: 'caption1', maxScale: 2 },
  micro: { size: 11, lineHeight: 13, weight: 700, tracking: 0.4, ramp: 'caption2', maxScale: 1.4, uppercase: true },
  'numeric.l': { size: 17, lineHeight: 22, weight: 700, tracking: 0, ramp: 'headline', maxScale: 2, tabular: true },
  'numeric.m': { size: 13, lineHeight: 18, weight: 600, tracking: 0, ramp: 'footnote', maxScale: 2, tabular: true },
  'numeric.s': { size: 11, lineHeight: 13, weight: 700, tracking: 0, ramp: 'caption2', maxScale: 1.4, tabular: true },
  mono: { size: 12, lineHeight: 17, weight: 400, tracking: 0, ramp: 'caption1', maxScale: 2, family: 'mono' },
} as const satisfies Record<TypeRole, TypeToken>;

// src/theme/space.ts and radius.ts (3.3, 3.4)
export const space = { 0: 0, 2: 2, 4: 4, 6: 6, 8: 8, 12: 12, 16: 16, 20: 20, 24: 24, 32: 32, 40: 40, 48: 48, 64: 64 } as const;
export const radius = { xs: 6, sm: 10, md: 14, lg: 20, xl: 24, card: 26, sheet: 28, dock: 40, pill: 999 } as const;

// src/theme/motion.ts (4.2)
export const motion = {
  dur: {
    press: 90, micro: 120, fast: 160, base: 220, slow: 320, tween: 130, shimmer: 1200,
    sheenMin: 900, sheenMax: 2400, sheenPause: 400, doneBudget: 900, backOnline: 1500, stall: 2000,
    toast: { single: 5000, bulk: 8000, screenReader: 10000, plain: 2500 },
  },
  ease: {
    standard: [0.2, 0, 0, 1], enter: [0.05, 0.7, 0.1, 1], exit: [0.3, 0, 0.8, 0.15], inOut: [0.45, 0, 0.55, 1],
  },
  spring: {
    press: { stiffness: 700, damping: 38, mass: 1 },
    snappy: { stiffness: 600, damping: 44, mass: 1 },
    smooth: { stiffness: 380, damping: 38, mass: 1 },
    pop: { stiffness: 420, damping: 28, mass: 1 },
    gentle: { stiffness: 240, damping: 30, mass: 1 },
  },
} as const satisfies { dur: object; ease: Record<string, Bezier>; spring: Record<string, Spring> };
```

- **Colors.** `src/theme/colors.ts` exports `palettes: Record<PaletteName, ColorTokens>`. `lightHC` and `darkHC` are built with a deep merge: `merge(light, lightHCOverrides)`, where the overrides are typed `ContrastOverrides`. It also exports `FIXED: FixedTokens`. The values are those of 3.1.
- **Elevation** is resolved once per platform and scheme into plain `ViewStyle`s:
  - iOS and Android API 28+, light: `{ boxShadow }`;
  - Android API 24–27, light: `{ elevation: 1 | 3 | 6 }`;
  - dark: `{ borderWidth: 1, borderColor: line.highlight }` plus the surface color (3.5).
- **`useTheme()`** returns the `Theme` for the resolved scheme and contrast. `layout.margin` depends on the window width (16 under 400 pt, else 20). Components read tokens only through it, never by importing palette objects, so the scheme and contrast switch live.

### 15.3 Screens and their components

| Screen | Components |
|---|---|
| Save (`index`) | SaveHeader (ScreenHeader with BrandTile, OfflineStatus, Button or IconButton) · canvas `ScrollView` with one of HomeHero (DropMark), DownloadList (ListHeader, ListRowView with Byline, MediaThumb, ProgressBar, IconButton or ShareMenu, SwipeToRemove) with HistoryList (ListHeader, HistoryRowView, Button), PostSkeleton, PostCard (PostAvatar, VerificationBadge, PostMenu, MediaHero, MediaGrid with MediaTile, MediaList, SensitiveCover) or ErrorCard · SaveDock (DockKeyboardView, DockSurface, DockBorder, NoticeRow, SmartInput with LinkLift, PasteButton, Charge, QualityChip, IconButton) · ToastHost with UndoBar, all in a MagicTapView (6.1) |
| The tour, in Save's place (`index`, 7.10) | TourHost with Tour: ScreenHeader with Button · Picture with ShareScene, PasteScene or SaveScene · Dots · Pressable |
| Quality (`quality`) | SheetHeader · QualityPicker (`@expo/ui` SegmentedControl, QualityOption rows, MediaThumb) · LiveAnnouncer · WebSheet |
| Crash (`AppErrorScreen`, `ScreenErrorScreen`) | `src/components/app-error.tsx` only, self-contained (7.7) |
| The root, around both | HiddenPages (web views nobody sees, 8.2) · LiveAnnouncer (12.2) |

### 15.4 Build order

The order the parts build on each other, for a rebuild or a large change. Each step ends with lint, typecheck and unit tests passing, and with the web preview still starting.

1. **Theme.** `src/theme/*`, `useTheme()`, `useA11y`, `AppThemeProvider`; the contrast and brand-sync tests.
2. **Root shell.** The two routes, `KeyboardProvider` with the static flag (14.1), `UIViewControllerBasedStatusBarAppearance` (11.8), `LiveAnnouncer`, `HiddenPages`. A development build on both platforms.
3. **UI primitives.** `src/ui/*`: Text with the weight map, Icon, Pressable, the buttons, progress, skeletons, NoticeRow, SheetHeader, WebSheet, `useMaterial`, the brand marks, `announce()`, `focusOn()`, `platformSide()`; the Biome rules (14.7).
4. **Copy.** `src/copy/*` from section 10, the copy and forbidden-token tests.
5. **Engine and core.** Links, the lookup's sources, `timings.ts` (9.1), haptics (11.5), the clipboard, sharing, the mock scenarios and dev aids (8.12, 16.2).
6. **Downloads.** The queue, pause and resume, the save to Photos, the cleanup at launch (9.5–9.7).
7. **Save logic.** The machine, `errorView()` and `dockModel` with their full test suites, `useSaveFlow()`, `nextAnnouncement()`.
8. **Save screen.** Header, Dock with `DockKeyboardView`, SmartInput, PasteButton, Charge, the PostCard family, ErrorCard, the downloads list. Then the 8 pt gap checks (16.4).
9. **Overlays.** The Quality sheet, the toast and Undo bar, the offline status, the tour.
10. **Brand assets.** The masters, `npm run brand`, `BRAND`, the icon variants and `imageWidth: 100` (section 13), then `npx expo prebuild --clean`.
11. **QA.** Section 16, start to finish.

---

## 16. Definition of done

A release candidate is done when every item in this section passes. The section is the goal, not a record: nobody has run its iPhone checks yet. Screenshots taken for it are named `<ID>_<device>_<scheme>.png`.

### 16.1 Devices, builds and tools

**Device matrix**

| Platform | Device | OS | Covers |
|---|---|---|---|
| iOS | iPhone 17 Pro simulator | iOS 27 | Primary screenshots; Liquid Glass; iOS 27 SDK status bar (11.8) |
| iOS | iPhone 16 simulator | iOS 26 | The first Liquid Glass release; the 393 × 852 reference iPhone, so the reference numbers of 6.1 and 6.7 are checked here |
| iOS | iPhone SE (3rd generation) simulator | iOS 17 | Small phone (375 × 667); pre-glass materials; no home indicator |
| iOS | iPhone 14 simulator | iOS 16.4 | Minimum version |
| iPadOS | iPad Air 11-inch simulator | iPadOS 27 | Rotation, Split View, hardware and floating keyboards |
| iOS | Physical iPhone 12, newest iOS it runs | — | VoiceOver, haptics, sharing from the X app, launch budget |
| Android | Pixel 8 emulator | 16 (API 36) | Primary screenshots; predictive-back defaults; enforced edge-to-edge |
| Android | Pixel 7 emulator | 14 (API 34) | Back to X (Android 12+ path); `Segment_Tick` and `Toggle_On` haptics |
| Android | Pixel 5 emulator | 11 (API 30) | Back to X (activity finishes); no clipboard toast; `Confirm` and `Reject` haptics |
| Android | "Small Phone" emulator (Android Studio's 360 × 640 dp profile) | 14 (API 34) | Small-phone fit (3.8, 6.7) |
| Android | Nexus 5X emulator | 8.1 (API 27) | Elevation fallback, `sans-serif-medium`, storage prompt |
| Android | Nexus 5X emulator | 7.0 (API 24) | Minimum version; legacy icon; haptic fallbacks |
| Android | Pixel Tablet emulator | 16 (API 36) | Large-screen rotation and resizing (11.13) |
| Android | Physical Pixel 6a, newest Android | — | TalkBack, haptics, sharing from the X app, frame and launch budgets |

Emulators use Google Play system images, so TalkBack and Chrome are available.

**Builds**

| Build | How | Used for |
|---|---|---|
| Mock release | `EXPO_PUBLIC_ENGINE=mock` with a release configuration: `npx expo run:android --variant release`, `npx expo run:ios --configuration Release` (add `--device` for the physical iPhone) | Screenshots, platform QA, accessibility, performance |
| Live release | The CI artifacts (`build-android.yml`, `build-ios.yml`); the physical iPhone uses a locally signed Release build | The final pass against real posts (16.9) |
| Web preview | `npm run export:web` | The end-to-end tests, and the web's share of the screenshots (16.3) |

**Tools**

| Task | iOS simulator | Android |
|---|---|---|
| Open a link | `xcrun simctl openurl booted "<url>"` | `adb shell am start -W -a android.intent.action.VIEW -d "<url>" com.jyflix.xvideo` |
| Simulate a share | Share from Safari in the simulator | `adb shell am start -a android.intent.action.SEND -t text/plain --es android.intent.extra.TEXT "https://x.com/demo/status/1003" com.jyflix.xvideo` |
| Light or dark | `xcrun simctl ui booted appearance light` / `dark` | `adb shell cmd uimode night no` / `yes` |
| Text size | `xcrun simctl ui booted content_size accessibility-extra-extra-extra-large` | `adb shell settings put system font_scale 2.0` |
| Increase contrast | `xcrun simctl ui booted increase_contrast enabled` | `adb shell settings put secure high_text_contrast_enabled 1` |
| Slow network | Network Link Conditioner, "Edge" profile | `adb emu network speed edge` |
| Offline | Network Link Conditioner, "100% Loss" | `adb shell cmd connectivity airplane-mode enable` |
| Full storage | — | `adb shell dd if=/dev/zero of=/sdcard/Download/fill bs=1048576 count=<MB>` |
| Navigation mode | — | `adb shell cmd overlay enable com.android.internal.systemui.navbar.threebutton` / `…navbar.gestural` |
| Screenshot | `xcrun simctl io booted screenshot <file>.png` | `adb exec-out screencap -p > <file>.png` |
| Recording | `xcrun simctl io booted recordVideo <file>.mp4` | `adb shell screenrecord /sdcard/<file>.mp4` |

**Web.** Timed states use Playwright's fake clock: `page.clock.install()` before `page.goto()`, then `page.clock.runFor(ms)` or `pauseAt()`. The mock engine's latencies run on that clock. Offline uses `context.setOffline(true)`.

### 16.2 Mock scenarios and dev aids

Section 8.12 owns the scenario list. `m<ID>` below means pasting `https://x.com/demo/status/<ID>`. These additions exist for screenshots and QA only:

| ID | Label | Outcome |
|---|---|---|
| 1010 | Sensitive video | `spacex`, transformed with `sensitive: true` |
| 1011 | One photo | `photos`, keeping only the first media item |
| 1012 | Two videos, one unavailable | `vertical`, with the second media item set to `available: false` |
| 1013 | Four slow videos | `multi4`, with `MOCK_SLOW_MARK` on every media URL |
| 9000 | Screen crash | `spacex`, with `#xvideo-mock-crash` appended to the post text |

**Dev aids** (all in `src/core/dev-aids.ts`; each does nothing unless `isMockEngine`)

| Aid | Behavior |
|---|---|
| Crash mark | `PostCard` calls `throwIfMockCrash(post)`, which throws when the text carries `#xvideo-mock-crash`. That shows the screen-level crash screen (mock 9000). |
| `xvideo:///?crash=app` (web `/?crash=app`) | The root layout renders a child that throws, which shows the app-level crash screen |

**How the mock posts look** (`src/engine/mock.ts`). People see these posts in screenshots, so each one looks real and agrees with itself:
- **Authors and text.** The demo posts have invented authors and texts: m1002 and m1012 are Inês Duarte (@inesonfoot), m1006 is Libby Marsh quoting Jonah Reyes, and m1007, m1013 and m5009 are Kai Moreno's four drone clips. The brands' own posts (SpaceX, Prime Video) keep their text.
- **Images (web).** The six square scenes in `public/demo` (`media-<1–6>.jpg`) also exist cut to every shape the fixtures' media have: `media-<n>-16x9.jpg`, `-9x16`, `-3x2`, `-2x3` and `-83x45` (the 498×270 GIF). Each item shows the cut of its own aspect ratio, so no hero is pillarboxed by a wrong image, and each post shows the scenes that fit its text (a launch glow for SpaceX, a sunset and the sea for "Golden hour over the harbor"), the same in every scenario. An author has one avatar everywhere, error previews included. `avatar-1.png` is never shown: its gradient starts at X's brand blue (0.2).
- **File sizes (web).** Every media URL carries `#xvideo-mock-bytes-<n>`: a video variant's size (bitrate × duration in mock builds), or a typical size for a GIF (4 bytes per pixel) or a photo (0.2 bytes per pixel). The web downloader's simulated file comes to that size, so m1001 saved in 1080p reads "Saved to Photos · 148 MB", as its Save button did. Native mock builds download X's real files and get no size marks.

### 16.3 Screenshot catalog

- **Every row** is captured in light and dark, on iOS (iPhone 17 Pro, iOS 27) and Android (Pixel 8, Android 16), unless it says otherwise.
- **Rows marked W** are also captured from the web preview, in all four web projects (11.14) unless the row names one side. `e2e/save-shots.spec.ts` writes one image per ID when `SAVE_SHOTS_DIR` is set, for a review by eye, and is skipped without it. There are no stored baselines, because fonts differ between machines. Each capture waits for its state first, so a state that no longer shows fails its test.
- Variants that change only a label, with no layout change, are covered by the `dockModel` and copy unit tests, not by screenshots.
- Missing numbers belonged to states the app no longer has.
- Every row but the tour's starts with the tour seen (7.10).

**SV: Save**

| ID | State | How |
|---|---|---|
| SV-01 | Home, nothing listed: the brand mark, and **How it works** at the top right (iOS row 2, Android row 4) | A cold start. The web preview has no Paste control, so its iOS side shows **Paste link** too · W |
| SV-02 | Home, link copied (iOS row 1 nudge, Android row 3 suggestion) | Copy m1001, then open |
| SV-03 | Home, small phone | SV-01 on iPhone SE and on the Small Phone emulator |
| SV-05 | Home with the downloads list | Save m1001, m1003 and m1004 · W |
| SV-06 | List cleared, with Undo | Save m1001, then **Clear** · W |
| HI-01 | Home with the History: several days, one post marked as sensitive, one item without a picture | Reopened after saves on several days · W |
| HI-02 | The end of the History | HI-01, scrolled down · W |
| HI-03 | A download over the History | HI-01, then m1002 · W |
| SV-07 | Typing, detected | Type `x.com/demo/status/1001` without submitting · W |
| SV-08 | Typing, near-miss hint | Type `x.com/nasa` · W |
| SV-09 | Typing, another site | Type `youtube.com/watch?v=1` · W |
| SV-10 | Typing, not a link | Type `hello`, press Go · W |
| SV-11 | Keyboard open (row 5) | Tap the input; the 8 pt gap is visible |
| SV-12 | Resolving, skeleton | m5012 at 1 s · W |
| SV-13 | Resolving, "Still looking…" | m5012 at 4.5 s · W |
| SV-14 | Resolving, slow connection | m5012 at 7.5 s · W |
| SV-15 | Opening a short link | `https://t.co/abc`, within the first second · W |
| SV-16 | Cold share, first frame | Force-stop, then share m1001 |
| SV-17 | Ready, single video (row 7) | m1001 · W |
| SV-18 | Ready, video in a quoted post | m1006 · W |
| SV-20 | Ready, GIF (row 9) | m1003 · W |
| SV-21 | Ready, one photo (row 10) | m1011 · W |
| SV-22 | Ready, four videos (row 11) | m1007 · W |
| SV-23 | Ready, one deselected (W5) | m1007, tap tile 2 · W |
| SV-24 | Ready, from a `/video/2` link | `https://x.com/demo/status/1007/video/2` · W |
| SV-25 | Ready, none selected (row 12) | m1007, deselect every tile · W |
| SV-27 | Ready, mixed media | m1005 · W |
| SV-28 | Ready, two vertical videos | m1002 · W |
| SV-29 | Ready, two photos | m1004 · W |
| SV-30 | Ready, two square videos | m1008 · W |
| SV-31 | Ready, sensitive cover | m1010 · W |
| SV-32 | Ready, one item unavailable | m1012 · W |
| SV-33 | Ready, MediaList at large text | m1007 at font scale 1.5 |
| SV-35 | Starting (before the first byte): the downloads list takes the post's place | m5003, right after **Save video** · W |
| SV-36 | Downloading (row 14, W6) | m5003, mid-download · W |
| SV-37 | Stalled (row 15) | m5011, 4 s after the bytes stop at 30% (row 15 shows from 2 s to 6 s) · W |
| SV-38 | Saving (row 16) | m1001, at the last byte; web: clock paused at S · W |
| SV-39 | Paused offline (row 17) | m5003, then offline · W |
| SV-40 | Several items saving: two rows running, two waiting | m1013, **Save 4 videos** · W |
| SV-41 | Cancel with Undo: the post is back | m5003, then Cancel · W |
| SV-42 | Saved, the row with Share (row 18) | m1001, **Save video** · W |
| SV-45 | Saved from a share, **Back to X** (row 21) | Android only: share m1001 from Chrome, then **Save video** · W |
| SV-46 | Saved from a share, another save running (row 22) | Android only: m5003 **Save video**, then share m1003 and **Save GIF** · W |
| SV-47 | Saved from a share, iOS breadcrumb | iOS only: share m1001 from Safari, then **Save video** |
| SV-50 | Several items saved | m1007, **Save 4 videos** · W |
| SV-51 – SV-60 | Every `failedResolve` card (these, SV-62 and SV-65 – SV-74), one ID each in this order | m4040, m4100, m4101, m4102, m4103, m4104, m4105, m4106, m4107, m1009 · W |
| SV-61 | Ready, text only (row 26) | m4200 · W |
| SV-62 | `failedResolve`, a live broadcast | m4201 · W |
| SV-63 | Ready, text with a link preview (row 26) | m4202 · W |
| SV-64 | Ready, text with a poll (row 26) | m4203 · W |
| SV-65 – SV-74 | The rest of the `failedResolve` cards, one ID each in this order | m4204, m4205, m4290, m4291, m5000, m5001, m5004, m5010, m5013, m5014 · W |
| SV-75 | Short link that breaks | `https://t.co/broken` · W |
| SV-76 | Short link to another site | `https://t.co/ext` · W |
| SV-77 | Short link to a profile | `https://t.co/profile` · W |
| SV-78 | Shared text with no link | `xvideo:///?shared=hello%20world&at=1` · W |
| SV-79 | Shared link to another site | `xvideo:///?shared=https%3A%2F%2Fyoutu.be%2Fabc&at=1` · W |
| SV-80 – SV-87 | Every `failedTransfer` and `partial` state, in this order | m5002 (row 24, W9), m5015, m5005, m5006, m5007, m5008, m5009 (row 25), m5016 · W |
| SV-88 | Downloading above an earlier save | m1003 **Save GIF**, then m5003 **Save video**, mid-download · W |
| SV-89 | A failed item among saved ones | SV-86, then **Dismiss** · W |

**QS: Quality sheet**

| ID | State | How |
|---|---|---|
| QS-01 | One video | m1001, tap the QualityChip · W |
| QS-03 | Several videos | m1007, tap the QualityChip · W |

**TR: The tour**

| ID | State | How |
|---|---|---|
| TR-01 – TR-03 | Its three steps, each at the end of its picture | SV-01, **How it works**, then **Next**; wait 4 s on each step · W |
| TR-04 | Step 1 on a small phone, and at the largest text size | TR-01 on iPhone SE and on the Small Phone emulator; then iOS AX5 and Android font scale 2.0 |
| TR-05 | The very first frame | Install the app, or `adb shell pm clear com.jyflix.xvideo`, and record its start: the splash gives way to the tour, with no flash of the home screen |

**CR, OF and TS: crashes, offline and toasts**

| ID | State | How |
|---|---|---|
| CR-01 | App-level crash | `xvideo:///?crash=app` · W |
| CR-02 | Screen-level crash | m9000 · W |
| CR-03 | "Copied" | CR-01, **Copy error details** · W |
| OF-01 | Offline, nothing listed: the header's pill and the line under the brand mark | SV-01, then offline · W |
| OF-02 | Back online | OF-01, then online (held 1500 ms) · W |
| TS-01 | Toast with Undo: a row removed | Save m1001 and m1003, then long-press the GIF's row · W |
| TS-02 | Plain toast | iOS and Android 11: m4200, **Copy text** · W |
| TS-03 | Toast with an action | Refuse Photos or storage access (m5007), **Dismiss**, clear the link, then Retry on the row · W |

### 16.4 Platform QA

**Back to X** (2.7). Run on Android 11 (Pixel 5), Android 14 (Pixel 7) and Android 16 (Pixel 8), with a mock release build:

1. Paste m1013 and **Save 4 videos**. Each download is slow, which leaves time for the next steps.
2. In Chrome, open `https://x.com/demo/status/1003`, share it to X Downloader and **Save GIF**. Expect row 22: **Paste link** and "Another save is still running".
3. Press system Back: Save returns to `idle`. Press Back again: X Downloader leaves.
   - `adb shell dumpsys activity activities | grep xvideo`: on Android 11 the activity is gone (finished); on 14 and 16 it is stopped.
   - `adb shell pidof com.jyflix.xvideo` prints a process id on all three.
4. Wait for the four downloads to finish, then open X Downloader from the launcher.
   - The downloads list shows the 5 items.
   - `adb shell "ls '/sdcard/Pictures/X Downloader'"` lists 5 new files.
5. With nothing running, share m1003 again from Chrome and **Save GIF**. Expect row 21, **Back to X**. Tap it: Chrome is in front.
6. Reopen X Downloader from Recents. Android 14 and 16 show the same screen as before. On Android 11 the activity starts again: with the downloads list while the process is alive, else with the saves under History. They stay in Gallery either way.
7. Repeat step 1, then `adb shell am kill com.jyflix.xvideo` while X Downloader is in the background. Reopen it: the finished saves are under History, and nothing resumes (9.7).

**The 8 pt Dock gap** (6.1, 14.1)
- **Measure** in a screenshot, from the Dock's bottom edge (its surface, not its shadow) to the top of the keyboard, including the suggestion strip.
- **Tolerance** is 8 ± 1 pt: 24 ± 3 px on a 3× iPhone, 16 ± 2 px on iPhone SE (2×), 21 ± 3 px on Pixel 8 (2.625×).
- **Recording.** Record every case. Step through the recording frame by frame for jumps.

| # | Case | Where |
|---|---|---|
| 1 | Idle, tap the input | Every device |
| 2 | A notice is showing (a link was copied) | iPhone 17 Pro, Pixel 8 |
| 3 | iOS predictive text on, then off | iPhone 17 Pro, physical iPhone |
| 4 | Switch to the emoji keyboard and back | iPhone 17 Pro, Pixel 8 |
| 5 | Hardware keyboard connected: the Dock stays at rest, never below it | iPhone simulator (I/O › Keyboard › Connect Hardware Keyboard), iPad, Pixel Tablet |
| 6 | Interactive dismiss: drag the canvas down slowly, then let go halfway | iPhone 17 Pro, physical iPhone |
| 7 | 3-button and gesture navigation | Pixel 8, Pixel 7 |
| 8 | Small screens | iPhone SE, Small Phone emulator |
| 9 | Font scale 1.3 (the Dock is 64 taller) | iPhone 17 Pro, Pixel 8 |
| 10 | iPad portrait and landscape; floating and split keyboards (Dock at rest) | iPad |
| 11 | Final position only | Android 8.1, Android 7.0 |
| 12 | Gboard floating mode (Dock at rest) | Pixel 8 |
| 13 | Rotate with the keyboard open | iPad, Pixel Tablet |

- **Pass:**
  - The settled gap is within tolerance.
  - The Dock never overlaps the keyboard in any frame.
  - The Dock never goes below its rest position.
  - There's no jump or lag against the keyboard.

**Other platform checks**

| Check | Where | Pass |
|---|---|---|
| The whole 2.7 table, with the Back button and with the gesture | Android 16 (11.7), and Android 11 and 14 | Each row behaves as written. In the tour a quick gesture from either edge goes back one step, not two |
| Cancel, then Undo | Android 8.1, 11, 14; iOS 27 | The download resumes from the byte count where it paused, not from zero (9.6) |
| Clipboard toast | Pixel 8, Pixel 5 | Android 16: a newly copied link shows the system toast once; returning again with the same clip shows none. Android 11: never. |
| Copy feedback | Pixel 8, Pixel 7, Pixel 5, iPhone 17 Pro | Android 14 and 16: no app toast. Android 11 and iOS: `toast.linkCopied`. |
| Status bar | iPhone 17 Pro, iPhone 16, Pixel 8 | Legible in both schemes, with the Quality sheet open too |
| Dark Dock fields | iPhone 16 (iOS 26, glass), iPhone 14 (iOS 16.4, blur), Pixel 8; dark mode, then Reduce Transparency, then Increase Contrast | The input, the side buttons, the QualityChip and the field-colored notices read clearly as shapes on the Dock, over a dark post and over a bright one (3.1.4) |
| 3-button navigation | Pixel 8 | Buttons legible on `bg.canvas` in both schemes |
| Haptics | Physical iPhone, Pixel 6a | Each event in section 5 plays its word. Nothing doubles within 150 ms. |
| Rotation | iPad, Pixel Tablet | State survives. Layout matches 3.8. The Dock re-measures. |
| Real share | Live build, physical iPhone and Pixel 6a | Sharing a public video post from the X app resolves and saves |
| The first start | A new install on iPhone 16, Pixel 8 and Pixel 5 | Opened from its icon, the app shows the tour (TR-05) and asks for nothing. Its button is exactly where the Dock's then is, and a double tap on **Get started** pastes nothing. Installed anew and opened by a share, it shows the post, and never the tour later. |
| What the tour says about X | The current X app on an iPhone and on an Android phone | The names in its texts and pictures are the ones X shows: Share via and Copy link, and on Android Share via or More |
| The Dock over the keyboard | iPhone 17 Pro, Pixel 8, right after the keyboard opens and again after typing | Paste (**Paste link**) pastes, a tap in a long link moves the cursor, holding the field offers Paste, × clears, and a tap beside the Dock closes the keyboard (14.1). With TalkBack, the order stays header, canvas, Dock. |
| The Dock at rest | iPhone 16, iPhone SE, Pixel 8 in both navigation modes | iPhone 16: 24 pt above the window's edge. iPhone SE: 12 pt. Android: 12 above the navigation bar (14.1). |
| Share a saved row | iPhone 17 Pro, Pixel 8 | The share sheet holds the file. For a post with text, **Share with Text** sends the text along (7.1). |

### 16.5 Accessibility checks

VoiceOver doesn't run in the iOS simulator, so VoiceOver checks use the physical iPhone. Simulators get an Accessibility Inspector audit. TalkBack runs on the Pixel 6a and on the Android 16 and 8.1 emulators.

| Check | How | Pass |
|---|---|---|
| Scripts A–E (12.6) | A and D with VoiceOver; B with TalkBack on Android 16; C and E with both | Every line is heard as written; nothing extra is spoken |
| Labels and focus order | Each screen in 12.1, swiping through every element | The order and text match the tables |
| Milestones | m5003, m5011 and m1013 with each screen reader | 12.5 rules, including spacing, the stall and resume lines (m5011) and Undo |
| Magic Tap and escape | Every row of 6.1 whose primary is a button of ours; the Quality sheet | The primary action runs; escape closes |
| Large Content Viewer | AX sizes, long-press each 12.3 element | The viewer shows its title |
| Largest text | iOS AX5, Android font scale 2.0, every SV and QS screen | Nothing clipped or overlapping; 3.2 reflows happen at 1.3, 1.5 and 2.0 |
| Bold Text | iOS, after a restart of the app | The app's body text is as bold as the system's at the same size |
| Increase Contrast | iOS and Android, toggled while the app runs | The high-contrast palette applies at once |
| Reduce Motion | Toggled while the app runs | The next transition uses the 4.5 fallback, with no relaunch |
| Reduce Transparency | iOS | The Dock is solid |
| Smart Invert | iOS | Media isn't inverted |
| Switch Control, Full Keyboard Access, D-pad | iPad with a keyboard; Android emulator D-pad | Every control is reachable; the focus ring shows |
| Voice Control, Voice Access | "Tap Save video", "Tap Paste link" | The command works |
| Targets | Accessibility Scanner (Android) and Accessibility Inspector (iOS) on SV-17, SV-42 and QS-01 | No target-size findings |
| Web | `e2e/save.spec.ts`, `e2e/save-behavior.spec.ts` | The live region text matches 12.2 and 12.5 |

### 16.6 Icon, splash and theme checks

- **Icon (iOS).** On the iOS 27 home screen in Default, Dark and Tinted modes: the mark is centered, nothing is clipped, and the tinted icon shows no white box.
- **Icon (Android).** `npm run brand -- --preview <dir>` writes review sheets to `<dir>` (never committed): the icon at 180–29 px on light and dark wallpapers, the adaptive layers through circle, squircle, rounded-square and teardrop masks, the themed icon in light and dark, both splash screens and the favicon. The mark stays inside every mask.
  - On Android 16 with Themed icons on, the monochrome icon renders.
  - On Android 7.0, the legacy icon shows.
- **Splash.** Cold start in light and dark on iOS 27, Android 16 and Android 11. The mark is centered at about 66 × 84 pt. There's no white flash before the first frame.
- **Themes.** Every 16.3 row exists in both schemes. SV-17, SV-42 and SV-52 are also captured with Increase Contrast on.
- **Brand rules.** No X logo or X-like glyph anywhere. The verified badge is the 6.8 shape, never a scalloped rosette. The forbidden-token test (14.7) is green.

### 16.7 Automated gates

On every push that changes more than Markdown (`ci.yml`):
1. `npm run lint` (Biome, with the 14.7 rules, then `expo lint`).
2. `npm run typecheck`.
3. `npm test` (every 14.7 unit test).
4. `npx expo-doctor`.
5. `npm run export:web`, then `npm run e2e` in all four projects (14.7).
6. The Android build (`build-android.yml`); the iOS build on `main` or on request (`build-ios.yml`).

**The forbidden-term check** is part of `npm test` (8.3.4). It runs `FORBIDDEN_COPY` (8.3.2) over every string, every text `errorView()` can return, for every error on both platforms, and every string literal in UI code. So whatever a failed state shows or speaks has been through it.

**Real posts on an emulator** (`check-android.yml`). "[emulator]" in the message of a commit on `main` or a manual run of CI starts it, because it needs X and can fail for reasons outside this repository. It installs the APK on an Android 14 emulator, shares links with the app, looks whether the post is on screen, taps Save and looks for the files in the gallery (`scripts/check-android.mjs`):
- the first start: the tour, a step back included, then the home screen, and no tour at the second start (7.10). The app's icon and name among the phone's apps;
- a video and a photo, with FxTwitter and VxTwitter out of reach, so that the post has to come from X's own page (8.2). Like every link shared with a closed app here, it opens one that has never been opened, which must show the post and not the tour;
- the same post with the phone's web view turned off as well: the app stays open and says "Couldn't reach X";
- a GIF behind a short link, with everything in reach, shared while the app is open. Then Share in the list, with the app's own copy of the file gone, so that it has to come from the gallery (7.1). Then a restart: the GIF is under History, can be shared from there as well, and a tap opens its post again. Once the History is cleared, it's empty after the next restart too;
- a post with seven photos, shared from the app with the app itself, through Android's share sheet;
- three photos behind a copied link: the app offers it when it's opened, and Paste link takes it. The link is copied from the app's own field, which has to take taps above the open keyboard (14.1);
- a video of 340 MB, with the app left and frozen for 50 s in the middle of the download (9.5).

**Real posts in the iPhone simulator** (`check-ios.yml`, `scripts/check-ios.mjs`). A manual run of CI with its simulator option does nearly the same with the iPhone app. It also shares a post with the app through its own share extension, and saves one with large, bold text (12.3). Pictures of every step, in light and in dark, are in the run's files.

A release tag runs lint, the types and the unit tests again before anything is built (`release.yml`).

### 16.8 Performance checks

Every 14.6 budget is measured on a mock release build:
- Cold starts: 5 runs each on the Pixel 6a and the physical iPhone 12, median.
- The Charge: m5003 on the Pixel 6a, `dumpsys gfxinfo` reset before **Save video** and read after done. On iOS, Instruments' Animation Hitches.
- Skeleton and done timing: count frames in a 60 fps screen recording. Skeleton: the tap on Paste to the first skeleton frame. Done: the Charge reaching 100% to the settled done state.

A budget missed by more than 10% blocks the release. A smaller miss is filed as an issue for the next release.

### 16.9 Exit criteria

A release ships when:
- every 16.7 gate is green on the release commit;
- every 16.3 screenshot exists in both schemes on its platforms, and design has reviewed and accepted each against sections 6–7;
- Back to X passes on Android 11, 14 and 16, and every 8 pt gap case passes on both platforms (16.4);
- every other 16.4 check, every 16.5 check and every 16.6 check passes;
- the 16.8 budgets are met;
- the live build saves a public video post shared from the X app, on one iPhone and one Pixel.
