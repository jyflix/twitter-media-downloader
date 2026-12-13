# X Video — Design Specification (final)

| | |
|---|---|
| Status | **Final, v1.0.** This document replaces the three candidate specs and the judges' notes. Nothing else is needed to build the UI. |
| Date | 2026-12-13 |
| Product | X Video. Saves videos, GIFs and photos from X posts. Android 7+ and iOS 16.4+, phones and tablets. English only in v1. |
| Stack | Expo SDK 58, React Native 0.88 (New Architecture, Hermes), React 19.3, TypeScript, expo-router 58, Reanimated 4.7.1, react-native-gesture-handler 3.3 |
| Sources of truth | `docs/PRODUCT.md` (what), `docs/ARCHITECTURE.md` (layers), this file (how it looks, moves, reads and behaves) |

**Conventions**

- Sizes are in points. 1 pt on iOS equals 1 dp on Android.
- The reference phones are 393 × 852 pt (iPhone 15/16) and 412 × 915 dp (Pixel 8). Every layout number below is checked on both.
- Token names are written in code style (`bg.canvas`, `motion.spring.snappy`). Section 3 defines every token. Section 15.2 gives their TypeScript shape.
- Strings are written as they appear in the UI. Section 10 lists every key in `src/copy/strings.ts`.
- "Photos" in copy means the iOS Photos app. On Android every such string uses "Gallery" (section 10.3).
- Mock scenario IDs (1001, 4290, …) refer to `src/engine/mock.ts`. Section 16 maps each screenshot state to a scenario.

---

## 0. Decision record

### 0.1 Chosen direction

The two judges disagreed. The UX judge ranked the Speed-first spec first (C 83.5, B 82.5, A 82). The visual and feasibility judge ranked the Native Premium spec first (A 80, C 79, B 75). Combined, C and A are within half a point (162.5 and 162). **This spec builds on C's behavior and A's native system.** C's single Save screen, whose one primary action never leaves the thumb zone (the SaveDock), is the product's core promise: share from X in one tap, paste in two. It is also the hardest thing to retrofit later. A brings what makes that skeleton feel native and buildable: system tabs and sheets, gated Liquid Glass with real fallbacks, an Increase Contrast token set, recovery-first errors, pause-and-resume downloads, and a tombstone cleaner that guarantees no sign-in language ever reaches the screen. From B come its two strongest ideas. The first is the honest, transform-only progress fill with a visible stall state. The second is the liquid fill inside the app mark. Its louder visual language is left out, because the visual judge scored it lowest on restraint and feasibility. Where the specs conflicted, the resolution is the one written in this document. No alternatives remain open.

### 0.2 Hard rules (tested in CI where possible)

1. **No sign-in, ever.** No screen, string, error or hint mentions signing in, logging in, accounts, following or verifying age, even for protected or age-restricted posts. The single exception is the privacy promise, which says "No accounts". It is allow-listed by exact key in the copy test (section 8.3).
2. **X links only.** Other sites get a calm inline hint. Nothing else is resolved.
3. **Private by design.** No analytics, no accounts, no cloud. The clipboard is read only as section 6.3 describes. Network requests go to X's public endpoints and media hosts only.
4. **No X brand imitation.** No X logo, no X-like glyph, no `#1D9BF0`, no scalloped verification rosette. A post link is shown with the neutral `link` glyph or with our Drop mark.
5. **No Skia, Lottie or Rive.** All motion uses Reanimated, `react-native-svg`, views, `expo-linear-gradient`, `expo-blur` and `expo-glass-effect`.
6. **System fonts only.** SF Pro on iOS and Roboto on Android. No font files are bundled.
7. **No confirmation dialogs.** Destructive actions run immediately and offer Undo (section 6.21).

---

## 1. Concept

### 1.1 Name

**Express**, in **Ink & Volt.** Ink is a near-black (`#0B0C0F`) used for type and for the light theme's primary action. Volt is an electric yellow-green (`#C8F031`) used as a signal: progress, success, focus, and the dark theme's primary action. On light surfaces Volt never appears as a large fill; there it only shows up in small marks on dark ink (the progress sheen, the Undo action, the app icon).

### 1.2 Principles

1. **One spot, every state.** The next action always lives in the SaveDock, in the thumb zone. Its position and size never change between states; only its contents do.
2. **Honest motion.** Progress shows real bytes. It never moves backward, and it never animates faster than the data. A stall looks like a stall.
3. **Calm by default.** Facts about a post (deleted, protected, no video) are neutral, not errors. Warning color is for conditions the user can fix. Red is only for destroying things. Nothing shakes.
4. **Native first.** System tabs, sheets, menus, switches, paste control, fonts and haptics. Custom UI only where it earns its place: the Dock, the Charge, the Undo bar.
5. **Private by design.** The app has no accounts and no tracking, and says so plainly once, at the right moment.

### 1.3 Mood

A precise instrument. Paper-gray canvas, white cards and ink type in light mode. Graphite surfaces with Volt signals in dark mode. Numbers are tabular and never jitter. Motion is quick and springy but well damped (damping ratio 0.68 or higher), so it settles without wobble. Every number on screen is something the user can trust: sizes, speed, time left.

### 1.4 Signature moments

1. **Two taps, one spot.**
   - The thumb never travels. On iOS, the system Paste control *is* the Dock's primary button, so pasting raises no permission alert.
   - After a paste, the link lifts: the input shows a chip, "Post by @nasa", above the middle-truncated link (`x.com/nasa/status/1867…4512`).
   - The same button then becomes **Save video · 24 MB**.
   - Share from X goes straight to the preview, so saving takes one tap. With "Save automatically when shared" on, it takes zero.
2. **The Charge.**
   - While a save runs, the primary button itself fills from left to right with real bytes. Its label flips color exactly under the fill edge.
   - A soft sheen travels through the filled part. Its speed follows the download speed.
   - If no bytes arrive for 2 s, the sheen stops, the fill dims to 70% and the label says "Waiting for X…". The byte count stays visible.
   - At 100% the label becomes "Saving to Photos…". Within 1 s the button turns into a check disc with one expanding ring and a success haptic.
3. **The Undo bar.**
   - Every destructive action (delete, remove file, clear, cancel) happens instantly. An ink-colored bar slides up with an **Undo** button.
   - A 2 pt line drains across the bar's bottom edge, counting down the time left to undo.
   - There are no "Are you sure?" dialogs anywhere in the app.

---

## 2. Information architecture and navigation

### 2.1 Map

```
Root Stack (src/app/_layout.tsx)
├── (tabs)  NativeTabs
│   ├── index ............ Save      (one screen, internal state machine, owns the SaveDock)
│   ├── library/ (Stack)
│   │   └── index ........ Library   (large title, search, filter, list/grid)
│   └── settings/ (Stack)
│       ├── index ........ Settings  (large title)
│       ├── storage
│       ├── about
│       ├── whats-new
│       ├── privacy
│       └── licenses
├── player/[id] .......... Player          fullScreenModal
├── quality .............. Quality picker  formSheet
├── transfers ............ Transfers       formSheet
├── details/[id] ......... Item details    formSheet
└── share-help ........... How to share    formSheet
+native-intent.tsx (share and deep-link rewrite) · +not-found.tsx (silent redirect to Save)
```

Onboarding is not a route. It is the Save screen's `firstRun` state (section 7.6). The crash screens are error boundaries, not routes (section 7.7).

### 2.2 Route files (`src/app/`)

| File | Navigator or kind | Options and notes |
|---|---|---|
| `_layout.tsx` | Root `Stack` | `screenOptions={{ headerShown: false }}`. Wrap it in this order: `GestureHandlerRootView` › `KeyboardProvider` (react-native-keyboard-controller) › `ThemeProvider` from `expo-router` › `Stack`. Pass `DarkTheme` or `DefaultTheme`, with `colors.background = bg.canvas` and `colors.card = bg.surface`, so no white flashes behind tabs or modals. Keep the current splash logic, `initAppearance()`, `initDownloads()`, and `export { AppErrorScreen as ErrorBoundary }`. Export `unstable_settings = { anchor: '(tabs)', screenErrorBoundary: ScreenErrorScreen }`, so a deep-linked modal always has the tabs underneath. |
| `+native-intent.tsx` | System-path rewrite | Existing. Unchanged. |
| `+not-found.tsx` | Redirect | Existing. A silent `<Redirect href="/" />`. |
| `(tabs)/_layout.tsx` | `NativeTabs` from `expo-router/native-tabs` | Three triggers (section 2.3). `minimizeBehavior="never"`, so the Dock always has a stable tab bar beneath it. Do not set `anchor` here: native tabs only honor it with `backBehavior: 'initialRoute'`. Colors are in section 3.1.7. |
| `(tabs)/index.tsx` | Save | Params `shared` and `at` (existing). Set `disableAutomaticContentInsets` on its trigger. The screen root is `SafeAreaView` from `react-native-screens/experimental` with `edges={{ top: true, bottom: true }}`, so the Dock rests exactly above the tab bar on both platforms. |
| `(tabs)/library/_layout.tsx` | `Stack` | `index`: `<Stack.Title large>Library</Stack.Title>` plus the search bar (`headerSearchBarOptions`) and header actions (section 6.25). |
| `(tabs)/library/index.tsx` | Library | Param `highlight`: the item id to flash after the user taps the "Saved" notice. |
| `(tabs)/settings/_layout.tsx` | `Stack` | `index` gets a large title, "Settings". Sub-pages get standard titles. |
| `(tabs)/settings/index.tsx`, `storage.tsx`, `about.tsx`, `whats-new.tsx`, `privacy.tsx`, `licenses.tsx` | Screens | Standard push. |
| `player/[id].tsx` | Root modal | `presentation: 'fullScreenModal'`, `animation: 'fade'`, `gestureEnabled: false` (the Player has its own swipe-down), `contentStyle: { backgroundColor: '#000000' }`. Param `siblings=1` pages through the other saved items from the same post. |
| `quality.tsx` | Root modal | `presentation: 'formSheet'`, `sheetAllowedDetents: 'fitToContents'`, `sheetGrabberVisible: true`, `sheetCornerRadius: 28`. Params: `scope` (`post` or `batch`), `mode` (`pick` or `save`). |
| `transfers.tsx` | Root modal | formSheet, `sheetAllowedDetents: [0.5, 1]`, `sheetInitialDetentIndex: 0`, `sheetGrabberVisible: true`, `sheetCornerRadius: 28`, `sheetExpandsWhenScrolledToEdge: true`. |
| `details/[id].tsx` | Root modal | formSheet, `'fitToContents'`, grabber, radius 28. |
| `share-help.tsx` | Root modal | formSheet, `'fitToContents'`, grabber, radius 28. |

- The placeholder `src/app/index.tsx` moves to `src/app/(tabs)/index.tsx`. Groups do not appear in URLs, so `/` and `/?shared=…` keep working.
- Android formSheets render no native header, title or header buttons. Every sheet therefore draws its own 56 pt title row (section 6.19).

### 2.3 Tabs

| Trigger | Label | iOS icon (`sf`) | Android icon (`md`) | Badge |
|---|---|---|---|---|
| `index` | Save | `{ default: 'arrow.down.circle', selected: 'arrow.down.circle.fill' }` | `download` | A dot (`<NativeTabs.Trigger.Badge hidden={!dot} />`, no text) while a transfer runs and another tab is focused |
| `library` | Library | `{ default: 'square.stack', selected: 'square.stack.fill' }` | `video_library` | None |
| `settings` | Settings | `{ default: 'gearshape', selected: 'gearshape.fill' }` | `settings` | None |

- **The Save dot is the only badge in the app.** Library has no count badge.
- On Android the Material 3 indicator pill marks the selected tab. Both states use the same outlined symbol.
- **Re-tapping a tab:**
  - Library and Settings behave natively: scroll to top, then pop to root.
  - Re-tapping Save dismisses the keyboard if it is open. Otherwise it does nothing; it never resets work in progress.
- **iOS 26 bottom accessory:**
  - While a transfer runs and the user is on Library or Settings, `NativeTabs.BottomAccessory` shows a compact transfer row (section 6.20, "accessory" variant).
  - It is stateless. It reads the downloads store and never holds local state, because iOS renders two instances at once.
  - In the `inline` placement it shows only the 20 pt ring and the percentage.
  - The accessory is mounted only when `isLiquidGlassAvailable()` is true. On every other OS version the Save dot is the only cue.

### 2.4 Why tabs, one screen and sheets

- **Tabs.** Save, Library and Settings are peers that the user moves between constantly. Native tabs cost no JavaScript, look like the system, and get Liquid Glass on iOS 26.
- **Save is one screen with a state machine, not a stack.** States replace each other in place, so the thumb target never moves and Back stays predictable. Nothing is ever pushed onto the Save tab.
- **Sheets** hold short, interruptible choices: quality, details, help and transfers. The Save context stays visible behind them, and they close with a downward swipe.
- **The Player is a full-screen modal.** Media gets the whole screen, and a swipe down closes it.

### 2.5 Save state machine

```
                       paste · share · Paste link (Android)
   firstRun / idle ─────────────────────────────────────────┐
        │ type                                               ▼
        ▼                 Find post / Go               resolving ──► failedResolve
      typing ──────────────────────────────────────►      │    ▲          │ retry
        ▲  │ clear                                         ▼    └──────────┘
        │  └──────────────────────────────────►  ready.single | ready.multi
        │                                                  │ Save (or auto-save on share)
        │                                                  ▼
        │                       active.downloading ──► active.saving ──► done
        │                          │ Cancel   ▲ Undo                      │ Save another,
        │                          ▼          │                           │ new link
        │                       ready  (Undo bar "Download canceled")     ▼
        └──────────── failedTransfer · partial ── retry ──► active       idle
```

| State | Entered when | Notes |
|---|---|---|
| `firstRun` | Library is empty and `settings.onboarded` is false | `idle` with the onboarding canvas (section 7.6) |
| `idle` | Default | Canvas shows recents, or the empty teaching state |
| `typing` | The input has focus and text that has not been submitted | Live detection hint in the caption |
| `resolving` | A link arrived by paste, share, deep link or Find post | Skeleton within 100 ms |
| `ready.single` / `ready.multi` | The post resolved with 1 or 2–4 media items | All available items selected by default. A `/video/<n>` or `/photo/<n>` link preselects only item n |
| `active.downloading` / `active.saving` | Save pressed, or auto-save on share | The Charge |
| `active.paused` | Offline during a download, or the user canceled within the Undo window | Bytes kept (section 9.6) |
| `done` | Every selected item saved | Stays until the user acts (rules below) |
| `failedResolve` | The resolve failed (section 8) | Canvas ErrorCard. The primary action is in the Dock |
| `failedTransfer` | A download or save failed | Dock notice |
| `partial` | Some items saved, others failed | Dock notice |

**Rules**

- **A new link is accepted in every state.** If a transfer is running, a paste or share moves it to the background; the TransferPill (section 6.20) tracks it. The Save screen then switches to the new post.
- **`done` stays put.** It ends when the user taps Save another, brings a new link, or returns to the app with a newly copied link, provided `done` is at least 2 s old.
- **Errors never trap.** Every error puts a primary action in the Dock, and the input always stays editable.
- **"Ask every time" quality** inserts the quality sheet (mode `save`) between `ready` and `active`.
- **Model location.** The state machine lives in `src/features/save/machine.ts` as a pure reducer. The Dock's contents come from the pure function `dockModel(state, platform, context)` in `src/features/save/dock-model.ts`. The table in section 6.1 is its unit-test oracle: one test per row.

### 2.6 Entry points and deep links

| Entry | Mechanism | Lands in | Behavior |
|---|---|---|---|
| Launcher icon | — | `Save.idle` (or `firstRun`) | iOS: if `hasUrlAsync()` is true, the Dock shows the paste nudge. Android: if the clipboard holds a fresh X post link, the Dock shows the clipboard suggestion. **Nothing resolves until the user taps.** |
| Share from X (iOS) | Share extension opens `xvideo://expo-sharing?text=…` | `Save.resolving`, with no idle frame | `+native-intent` → `routeForSystemPath` → `/?shared=<link>&at=<ms>`. The `at` value makes a second share of the same link run again. |
| Share from X (Android) | `ACTION_SEND` `text/plain` via expo-sharing → `xvideo://expo-sharing` | Same | Same rewrite, payload read with `getSharedPayloads()` then cleared |
| Shared text with no usable link | Same | `Save.failedResolve` with a canvas card | The only case where `invalid_link` or `not_x_link` uses a card instead of an inline hint, because no input was typed (deviation from PRODUCT.md, by design) |
| Deep link with a link | `xvideo:///?shared=<encoded X link>` (optional `&at=<ms>`) | `Save.resolving` | Passes through `routeForSystemPath` unchanged and uses the same param as a share |
| Library | `xvideo:///library` | Library tab | — |
| Player | `xvideo:///player/<itemId>` | Player over the tabs (via `anchor`) | Unknown id: the Library tab plus the toast "That item isn't in your Library anymore" |
| Unknown path | `+not-found` | Save | Silent redirect |

The app does not use `expo-share-intent` or `expo-application`. The version number shown in About comes from `expo-constants` (`Constants.expoConfig?.version`).

### 2.7 Back behavior

| Where | iOS | Android (`predictiveBackGestureEnabled: false`) |
|---|---|---|
| Save, keyboard open | Tap the canvas, or Return | Back closes the keyboard |
| Save in `ready`, `failedResolve`, `failedTransfer`, `partial` or `done` | The input's ×, **Save another**, or **Try another link** | Back returns to `idle` (input cleared, recents visible). The next Back goes to the system. |
| Save in `active` | — | Back returns to `idle` and the transfer continues in the TransferPill. The next Back goes to the system. |
| Save in `done`, after a share | The system "‹ X" breadcrumb in the status bar returns to X | **Back to X** (Dock primary) and the system Back both call `BackHandler.exitApp()` and return to X. Shown only when no other transfer is running; otherwise the primary is **Save another** and the caption says "Another save is still running". |
| Library, select mode | **Done** | Back leaves select mode |
| Library, search active | **Cancel** | Back closes search |
| Any sheet | Swipe down, or tap the dimmed area | Back closes it |
| Player | Swipe down or × | Back closes it |
| Settings sub-pages | Edge swipe or the back button | Back |

- Share sessions never close the app by themselves. The user decides when to leave.
- `exitApp()` behaves differently by Android version. On Android 12+ it moves the task to the background. On Android 7–11 it finishes the activity, but the process and its native download tasks live on until the system reclaims them. The rule above (never offer Back to X while another transfer runs) makes both cases safe.
- QA must confirm on both Android 11 and Android 14 that a transfer started in another session survives a Back to X (section 16).

---

## 3. Design tokens

All tokens live in `src/theme/` (section 15.2). Components read them through `useTheme()`. Components never contain raw hex values, except in the fixed media and player tokens, which are themselves defined in `src/theme`.

### 3.1 Color

#### 3.1.1 Brand constants

| Name | Hex | Use |
|---|---|---|
| `brand.ink` | `#0B0C0F` | Light-theme primary fill, icon background base, type |
| `brand.volt` | `#C8F031` | Dark-theme primary fill, progress, success ring, focus (dark), icon mark |
| `brand.graphite` | `#1B1E24` | Top stop of the icon background gradient |

#### 3.1.2 Semantic colors

| Token | Light | Dark | Use |
|---|---|---|---|
| `bg.canvas` | `#F4F5F7` | `#0A0B0D` | Screen background, splash, tab content |
| `bg.surface` | `#FFFFFF` | `#141619` | Cards, rows, Dock (solid fallback, light) |
| `bg.elevated` | `#FFFFFF` | `#1C1F23` | Sheets, menus, Dock (solid fallback, dark) |
| `bg.field` | `#F1F2F4` | `#1E2125` | Input, secondary buttons, chips, neutral discs |
| `bg.pressed` | `#E9EBEE` | `#272B30` | Pressed rows and buttons (iOS), clear-button disc |
| `bg.inverse` | `#1C1F24` | `#F3F4F6` | Toast and Undo bar, offline pill |
| `bg.disabled` | `#EDEEF1` | `#24272C` | Disabled button fill |
| `line.separator` | `#E2E4E9` | `#262A2F` | Hairlines between rows (decorative) |
| `line.border` | `#D5D8DE` | `#33373E` | Card and tile outlines (decorative) |
| `line.strong` | `#848A93` | `#6A707A` | Essential boundaries: focused-input outline in High Contrast, unselected checkbox ring on surfaces (≥ 3:1) |
| `line.highlight` | `rgba(255,255,255,0)` | `rgba(255,255,255,0.06)` | 1 pt inner top edge on dark surfaces instead of shadows |
| `text.primary` | `#0B0C0F` | `#F3F4F6` | Body text, titles |
| `text.secondary` | `#4D525C` | `#A8ADB6` | Supporting text, icons in neutral discs |
| `text.tertiary` | `#646973` | `#8F959F` | Timestamps, placeholders, meta |
| `text.disabled` | `#767B84` | `#7D828B` | Disabled labels (exempt from contrast rules, kept ≥ 3:1 anyway) |
| `text.link` | `#2255D6` | `#8AB0FF` | Tappable inline links only (never mentions or hashtags) |
| `text.onInverse` | `#FFFFFF` | `#0B0C0F` | Text on `bg.inverse` |
| `text.onInverseSecondary` | `#B7BCC5` | `#4D525C` | Secondary text on `bg.inverse` |
| `accent.fill` | `#0B0C0F` | `#C8F031` | Primary button, Charge fill, selected checkbox, caret |
| `accent.pressed` | `#2A2D34` | `#B2DB1E` | Primary pressed |
| `accent.on` | `#FFFFFF` | `#0B0C0F` | Label and icon on `accent.fill` |
| `accent.soft` | `#EEF9C8` | `#2E3517` | Tag and suggestion backgrounds, highlight flash |
| `accent.text` | `#4A7300` | `#C8F031` | Accent-colored text and small marks on surfaces |
| `accent.spark` | `#C8F031` | `#F2FFC2` | Sheen highlight inside the Charge fill, success ring |
| `accent.onInverse` | `#C8F031` | `#3F6600` | Undo action and countdown line on `bg.inverse` |
| `progress.track` | `#E7E8EB` | `#31391D` | Charge track, thin bar and ring tracks |
| `progress.labelOnFill` | `#FFFFFF` | `#0B0C0F` | Charge label over the fill |
| `progress.frozen` | `#6B7079` | `#8FA33A` | Fill color while stalled or paused |
| `status.success` | `#237A3B` | `#5FD37A` | Success text and icons |
| `status.successContainer` | `#E6F6E9` | `#13301C` | Success notice background |
| `status.warning` | `#A15C00` | `#FFB547` | Conditions the user can fix |
| `status.warningContainer` | `#FFF3E0` | `#3A2A10` | Warning notice and disc |
| `status.danger` | `#C9302C` | `#FF6A5F` | Destructive actions, failed transfers |
| `status.dangerPressed` | `#A82420` | `#E5554B` | Destructive pressed |
| `status.onDanger` | `#FFFFFF` | `#0B0C0F` | Label on `status.danger` |
| `status.dangerContainer` | `#FDECEA` | `#3A1715` | Danger notice background |
| `status.info` | `#2255D6` | `#7FA6FF` | Info icon and text |
| `status.infoContainer` | `#E8EFFF` | `#172440` | Info notice background |
| `verified.blue` | `#2255D6` | `#7FA6FF` | Our verification disc (blue, legacy) |
| `verified.business` | `#A87700` | `#E8B53A` | Our verification disc (business) |
| `verified.government` | `#6B7079` | `#A8ADB6` | Our verification disc (government) |
| `verified.check` | `#FFFFFF` | `#0B0C0F` | Check mark inside the verification disc |
| `overlay.scrim` | `rgba(11,12,15,0.40)` | `rgba(0,0,0,0.60)` | Behind sheets (system-drawn where native) |
| `overlay.tileVeil` | `rgba(244,245,247,0.60)` | `rgba(10,11,13,0.60)` | Deselected tiles, removed-file thumbnails |
| `skeleton.base` | `#E8EAEE` | `#1A1D21` | Skeleton blocks |
| `skeleton.highlight` | `#F6F7F9` | `#252A30` | Shimmer band center |
| `focus.ring` | `#2255D6` | `#C8F031` | 2 pt keyboard and switch-control focus ring with a 2 pt gap |

**Fixed tokens** (same in both themes, for content on top of media):

| Token | Value | Use |
|---|---|---|
| `media.badge` | `rgba(11,12,15,0.62)` | Duration and type badges on thumbnails, white text |
| `media.gradient` | `transparent` → `rgba(0,0,0,0.45)` over the bottom 40% of a media item | Behind bottom badges |
| `media.transfer` | `rgba(0,0,0,0.35)` | Tile overlay during a transfer |
| `media.selectedRing` | `#FFFFFF` 2 pt, with an outer 1 pt `rgba(0,0,0,0.35)` stroke | Tile checkbox ring, visible on any image |
| `player.bg` | `#000000` | Player background |
| `player.scrim` | `rgba(0,0,0,0.70)` | Flat behind each chrome bar, then fading to 0 over 72 pt away from the edge |
| `player.button` | `rgba(28,31,36,0.56)` | Fallback disc behind player buttons where glass is unavailable |
| `player.track` | `rgba(255,255,255,0.24)` | Scrubber track |
| `player.buffered` | `rgba(255,255,255,0.40)` | Scrubber buffered range |
| `player.played` | `#C8F031` | Scrubber played range |
| `player.text` | `#FFFFFF` | Chrome titles and times |
| `player.textSecondary` | `rgba(255,255,255,0.72)` | Chrome secondary text |

#### 3.1.3 Increase Contrast sets

The app switches to `lightHC` or `darkHC` when iOS "Increase Contrast" (`AccessibilityInfo.isDarkerSystemColorsEnabled()`) or Android "High contrast text" (`AccessibilityInfo.isHighTextContrastEnabled()`) is on. Listen to `darkerSystemColorsChanged` and `highTextContrastChanged` and re-theme live. Tokens not listed keep their normal values.

| Token | Light HC | Dark HC |
|---|---|---|
| `bg.field` | `#E3E5E9` | `#1E2125` |
| `line.separator` | `#9AA0A9` | `#4A4F57` |
| `line.border` | `#6B7079` | `#7D838D` |
| `text.secondary` | `#3A3E46` | `#C9CDD4` |
| `text.tertiary` | `#4D525C` | `#A8ADB6` |
| `text.link`, `status.info`, `focus.ring` (light) | `#1A43A8` | `#A8C3FF` (`focus.ring` dark: `#D4F55A`) |
| `accent.text` | `#3A5C00` | `#D4F55A` |
| `status.success` | `#16572A` | `#86E39C` |
| `status.warning` | `#7A4500` | `#FFC873` |
| `status.danger` | `#971C19` | `#FF9389` |
| `verified.business` | `#8A6200` | `#E8B53A` |
| `overlay.tileVeil` | `rgba(244,245,247,0.72)` | `rgba(10,11,13,0.72)` |

In High Contrast mode, these also change:
- Inputs, secondary buttons and the Dock get a 1 pt `line.border` outline.
- All materials become solid (section 3.6).
- The Charge sheen is removed.

#### 3.1.4 Contrast (WCAG 2.2, relative luminance)

The ratios were computed with the relative-luminance formula. AA requires 4.5:1 for text, and 3:1 for large text (≥ 18.66 px bold or 24 px) and for non-text UI.

| Pair | Light | Dark |
|---|---|---|
| `text.primary` on `bg.canvas` | 17.93 | 17.89 |
| `text.secondary` on `bg.field` | 7.00 | 7.17 |
| `text.secondary` on `bg.pressed` | 6.57 | 6.32 |
| `text.tertiary` on `bg.field` (worst case) | 4.92 | 5.36 |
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
| `line.strong` on `bg.field` (non-text) | 3.10 | 3.24 |
| White on `media.badge` over a pure white frame (worst case) | 5.56 | 5.56 |
| `player.played` on `player.bg` | 15.96 | 15.96 |

- `line.separator` and `line.border` are decorative (1.43:1 and 1.52:1). They never carry meaning on their own.
- Any boundary the user needs in order to identify a control uses `line.strong`, or turns into a fill.
- Every HC pair for text reaches at least 7:1 (AAA). The lowest is `status.success` on its container in light HC, at 7.70.

#### 3.1.5 Usage rules

1. **Volt on light.** In the light theme, Volt appears only on dark ink: the Charge sheen, the success ring around the ink check disc, the Undo action on `bg.inverse`, and the app icon. It never fills a large area on a light surface, and Volt text never sits on white.
2. **One primary per region.** `accent.fill` marks exactly one action per screen region: the Dock, a sheet footer, or an empty state.
3. **Neutral facts, warm fixes, red for destruction.** These rules apply to errors:
   - Facts about the post or link (not found, protected, no media) use a neutral disc: `bg.field` with a `text.secondary` icon.
   - Conditions the user can fix (offline, rate limited, storage, permission) use `status.warning`.
   - `status.danger` is used only for destructive actions and for transfers that failed mid-way.
4. **Mentions, hashtags and cashtags** in post text use `text.primary`, because they are not tappable. `text.link` is reserved for things that respond to a tap.

#### 3.1.6 Navigation colors

| Element | iOS | Android |
|---|---|---|
| Tab bar tint (selected) | `DynamicColorIOS({ light: '#0B0C0F', dark: '#C8F031' })` | `tintColor` `#0B0C0F` / `#F3F4F6` |
| Tab icon (unselected) | System default | `iconColor` `#4D525C` / `#A8ADB6` |
| Tab bar background | System (Liquid Glass on iOS 26; `blurEffect: 'systemChromeMaterial'` on iOS ≤ 18) | `backgroundColor` `#FFFFFF` / `#141619` |
| Indicator | — | `indicatorColor` `#EEFAC1` / `#38421E` |
| Ripple | — | `rippleColor` `rgba(11,12,15,0.10)` / `rgba(255,255,255,0.10)` |
| Badge dot | `badgeBackgroundColor` `#4A7300` (light) / `#C8F031` (dark), set from `useColorScheme()` | Same |
| Stack header | Large title `text.primary`, background `bg.canvas`, `headerShadowVisible: false` | Same colors, title in `title3` weight |
| Content behind tabs | `contentStyle={{ backgroundColor: bg.canvas }}` on every trigger | Same |

Android colors switch with the theme through `useColorScheme()`. iOS uses `DynamicColorIOS` so that no re-render is needed.

### 3.2 Typography

**Family.** The system font only: SF Pro on iOS, Roboto on Android. Omit `fontFamily`, so the platform default applies. All numbers use `fontVariant: ['tabular-nums']`.

| Role | Size / line height | Weight | Tracking | iOS `dynamicTypeRamp` | Max scale | Use |
|---|---|---|---|---|---|---|
| `display` | 34 / 40 | 800 | −0.6 | `largeTitle` | 2.0 | Onboarding headline |
| `title1` | 28 / 34 | 700 | −0.4 | `title1` | 2.0 | Crash screen title |
| `title2` | 22 / 28 | 700 | −0.2 | `title2` | 2.0 | Empty-state titles |
| `title3` | 20 / 25 | 600 | −0.2 | `title3` | 2.0 | Error card and sheet titles |
| `headline` | 17 / 22 | 600 | −0.2 | `headline` | 2.0 | Dock primary label, list titles |
| `body` | 16 / 22 | 400 | 0 | `body` | none | Input text, body copy |
| `name` | 16 / 21 | 600 | 0 | `body` | 2.0 | Author name |
| `postText` | 15 / 21 | 400 | 0 | `callout` | none | Post text |
| `callout` | 15 / 20 | 500 | 0 | `callout` | 2.0 | Notices, toast, M-button labels (600) |
| `subhead` | 14 / 19 | 400 | 0 | `subheadline` | 2.0 | S-button labels (600), secondary rows |
| `footnote` | 13 / 18 | 400 | 0 | `footnote` | 2.0 | Captions, handles, section headers (600) |
| `caption` | 12 / 16 | 500 | 0 | `caption1` | 2.0 | Meta lines, tile labels |
| `micro` | 11 / 13 | 700 | +0.4, uppercase | `caption2` | 1.4 | Tags such as BEST and GIF badges |
| `numeric.l` | 17 / 22 | 700 | 0, tabular | `headline` | 2.0 | Charge percentage |
| `numeric.m` | 13 / 18 | 600 | 0, tabular | `footnote` | 2.0 | Sizes, speeds, quality chip |
| `numeric.s` | 11 / 13 | 700 | 0, tabular | `caption2` | 1.4 | Duration badges on media |
| `mono` | 12 / 17 | 400 | 0 | `caption1` | 2.0 | Error details (`fontFamily: 'Menlo'` on iOS, `'monospace'` on Android) |

**Dynamic Type and font scale**

- Every `Text` gets `maxFontSizeMultiplier` from its role (section 15.2, `type.<role>.maxScale`). `none` means uncapped, so body copy follows the system all the way.
- Badges drawn over media are capped at 1.4. Their values are always repeated in the parent's accessibility label, and the iOS Large Content Viewer shows them (`accessibilityShowsLargeContentViewer`).
- Containers never have fixed heights. Minimum heights grow with the text: a 56 pt button becomes `max(56, lineHeight × scale + 28)`.
- **iOS Bold Text** (`AccessibilityInfo.isBoldTextEnabled()`) raises every weight by one step (400 → 500 → 600 → 700 → 800 → 900).
- **Reflow thresholds** use `PixelRatio.getFontScale()`:

| Scale | Change |
|---|---|
| ≥ 1.3 | The Dock's side buttons move to their own row under the primary, still 56 tall. The offline pill wraps to two lines. |
| ≥ 1.5 | Media grids become MediaLists. Library grid view becomes list view. Post text shows 6 lines before "more". Stats wrap. The batch progress uses DownloadCard rows. |
| ≥ 2.0 | The Save header hides the "X Video" wordmark (the tile stays). Settings rows stack the value under the title. |

### 3.3 Spacing

The scale is 0, 2, 4, 6, 8, 12, 16, 20, 24, 32, 40, 48, 64. Nothing uses values outside it except component dimensions specified in section 6.

| Token | Value | Use |
|---|---|---|
| `layout.margin` | 16 if the window is under 400 pt wide, 20 from 400 | Screen side margins |
| `layout.dockInset` | 12 | Dock side inset and gap above the tab bar |
| `layout.cardGap` | 12 | Between cards on the canvas |
| `layout.sectionGap` | 24 | Between sections |
| `layout.maxContent` | 560 | Maximum content width on tablets and landscape |

### 3.4 Radii

| Token | Value | Use |
|---|---|---|
| `radius.xs` | 6 | Tags, media badges |
| `radius.sm` | 10 | Thumbnails, grid tiles, square avatars |
| `radius.md` | 14 | Media inside cards, small cards |
| `radius.lg` | 20 | Settings groups, toast, TransferPill, DownloadCard |
| `radius.xl` | 24 | Input, notices (concentric inside the Dock: 36 − 12) |
| `radius.card` | 26 | PostCard, ErrorCard |
| `radius.sheet` | 28 | Sheets (`sheetCornerRadius`) |
| `radius.dock` | 36 | SaveDock |
| `radius.pill` | 999 | Buttons, chips, pills |

**Concentricity rule.** A shape nested inside another uses inner radius = outer radius − padding. The input (24) sits inside the Dock (36) with 12 padding. Media (14) sits inside a card (26) with 12 padding.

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
- Card use: PostCard and ErrorCard e1, Dock e2 (solid fallback only), toast e2, menus e3 (system-drawn).

### 3.6 Materials, glass and blur

| Surface | iOS 26+ with Liquid Glass | iOS 16.4–25 | Android | Reduce Transparency or Increase Contrast |
|---|---|---|---|---|
| SaveDock | `GlassView`, `glassEffectStyle="regular"`, `colorScheme` from the app scheme, `isInteractive={false}` | `BlurView`, `tint="systemChromeMaterial"`, `intensity={100}`, `overflow: 'hidden'`, plus a 1 pt `line.separator` border | Solid: light `bg.surface` with e2; dark `bg.elevated` with `line.highlight` | Solid like Android, plus a 1 pt `line.border` outline |
| Player chrome buttons | `GlassView` circles in a `GlassContainer` with `spacing={8}` | `BlurView` `tint="systemUltraThinMaterialDark"`, `intensity={80}`, circle | Solid `player.button` disc | Solid `player.button` disc |
| Tab bar | System Liquid Glass | `blurEffect="systemChromeMaterial"` | Solid `backgroundColor` | System handles it |
| Sheets, menus, alerts | System | System | System | System |
| Toast, Undo bar, offline pill | Solid `bg.inverse` (never glass) | Same | Same | Same |

**Glass rules**

1. **Gate.** Render `GlassView` or `GlassContainer` only when all four are true:
   - `isLiquidGlassAvailable()`
   - `isGlassEffectAPIAvailable()`
   - `!isReduceTransparencyEnabled`
   - not Increase Contrast

   Compute the flag once in `src/ui/material/useMaterial.ts`. Re-evaluate it on `reduceTransparencyChanged`.
2. **Never animate the opacity** of a `GlassView`, a `GlassContainer`, or any of their ancestors.
   - To show or hide glass, pass `glassEffectStyle={{ style: visible ? 'regular' : 'none', animate: true, animationDuration: 0.2 }}`.
   - Animate the opacity of the glass view's own children (icons) separately.
3. **No glass over glass.** The Dock never overlaps the tab bar; it rests 12 pt above it.
4. **Android never blurs.** Solid surfaces are faster and match Material.
5. **BlurView clipping.** `BlurView` ignores `borderRadius` unless the view has `overflow: 'hidden'`. Always set both.

### 3.7 Iconography

- **Library:** `lucide-react-native` 1.91 through `react-native-svg`. Wrap it in `src/ui/icon.tsx`, which takes a name, a size and a color token. The default stroke width is 2. At 24 pt and above, use 1.75. Icons inside 56 pt error discs use 1.75 at 28 pt.
- **Sizes:** 14 (inline meta), 16 (captions, chips, chevrons), 20 (rows, notices, buttons), 24 (icon buttons, player), 28 (error discs, center play).
- **Native surfaces** use platform symbols. Tabs and iOS menus (`Link.MenuAction`, `MenuView` on iOS, `Stack.Toolbar`) use SF Symbols. Android tabs use Material Symbols names in `md`. Android `MenuView` items are text-only, because `@expo/material-symbols` is not installed.
- **Forbidden:** lucide `badge-check`, which looks like X's rosette. Also any X-like crossed-strokes glyph, any bird, and `#1D9BF0`.
- **The verification badge is our own** (section 6.8): a 16 pt filled circle with a check.

| Meaning | lucide name | Meaning | lucide name |
|---|---|---|---|
| Link (input idle) | `link` | Detected | `circle-check` |
| Near-miss or other site | `link-2-off` | Clear | `x` |
| Paste (Android) | `clipboard-paste` | Find post | `search` |
| Save | `arrow-down-to-line` | Cancel | `x` |
| Retry | `rotate-ccw` | Play / Pause | `play` / `pause` |
| Share (iOS) | `share` | Share (Android) | `share-2` |
| Open in X | `arrow-up-right` | Copy link | `copy` |
| Save to Photos | `image-down` | Delete | `trash-2` |
| Remove file | `file-x-2` | Download again | `cloud-download` |
| Quoted source | `quote` | Likes / replies | `heart` / `message-circle` |
| Not found | `search-x` | Protected | `lock-keyhole` |
| Suspended | `ban` | Rules violation | `gavel` |
| Sensitive or age-limited | `eye-off` | Withheld in country | `globe-lock` |
| Media removed | `image-off` | Text only | `text` |
| Live broadcast | `radio` | Space | `audio-lines` |
| Link card | `newspaper` | Poll | `vote` |
| Stream only | `cast` | Rate limited | `hourglass` |
| Offline | `wifi-off` | Back online | `wifi` |
| Network | `cloud-off` | X changed | `wrench` |
| Download failed | `circle-alert` | Storage full | `hard-drive` |
| Photos permission | `lock` | Save failed | `triangle-alert` |
| Unknown | `circle-help` | Waiting (queued) | `clock` |
| Loading | `loader-circle` | Undo | `undo-2` |
| Mute / unmute | `volume-x` / `volume-2` | Picture in picture | `picture-in-picture-2` |
| Full screen | `maximize-2` | More | `ellipsis` |
| List / grid view | `list` / `layout-grid` | Select | `list-checks` |
| Chevrons | `chevron-right` / `chevron-down` | Info | `info` |
| Default quality | `gauge` | Save to Photos (setting) | `image-down` |
| Keep in Library | `archive` | Auto-save on share | `zap` |
| Clipboard suggestions | `clipboard-paste` | Haptics | `vibrate` |
| Appearance | `sun-moon` | Storage | `hard-drive` |
| Clear history | `history` | What's new | `sparkles` |
| Source code (GitHub) | `code-xml` | Privacy | `shield-check` |
| Licenses | `scroll-text` | Selected check | `check` |

Every name above was checked against `node_modules/lucide-react-native/dist/esm/icons` (lucide 1.91). lucide 1.x has no brand icons, so GitHub uses `code-xml`.

### 3.8 Layout grid

- **Columns.** On phones, one column with `layout.margin` on each side. The Dock is `min(windowWidth − 24, 560)` wide and centered.
- **Tablets and landscape.**
  - All Save content, sheets and Settings are centered with a maximum width of 560.
  - Library list view also uses a centered 560 column.
  - Library grid view fills the window: tile size = `floor((width − 2 × margin − (n − 1) × 2) / n)`, where n = 3 under 600 pt, 4 from 600, 5 from 900 and 6 from 1200.
- **Safe areas.**
  - Save handles top and bottom itself through `SafeAreaView` from `react-native-screens/experimental`.
  - Library and Settings rely on the native large-title header and the tabs' automatic insets. On iOS, the list is the first child so `contentInsetAdjustmentBehavior="automatic"` applies. On Android, the tabs' automatic bottom `SafeAreaView` applies.
- **Hit targets.** At least 44 × 44 pt on iOS and 48 × 48 dp on Android. Smaller visuals extend their hit area with `hitSlop`.
- **Small phones** (under 360 pt wide or 700 pt tall):
  - The Dock caption row stays.
  - The canvas PostCard truncates its text at 2 lines and hides stats.
  - The hero's maximum height drops (section 6.9).

---

## 4. Motion

### 4.1 Principles

- Motion explains a change of state. It never decorates idle screens.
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
| `dur.slow` | 320 | Scroll-to-item, large non-spring changes |
| `dur.tween` | 130 | Progress value tween (linear) |
| `dur.shimmer` | 1200 | Skeleton sweep |
| `dur.sheenMin` / `dur.sheenMax` | 900 / 2400 | Charge sheen pass, scaled by speed (section 4.4) |
| `dur.sheenPause` | 400 | Pause between sheen passes |
| `dur.doneBudget` | 900 | Last byte → settled done state |
| `dur.toast` | 5000 / 8000 / 10000 / 2500 | Undo bar: single / bulk or batch / screen reader on / toast without action |
| `dur.backOnline` | 1500 | "Back online" hold |
| `dur.stall` | 2000 | No bytes for this long = stalled |

**Easings** (`Easing.bezier` from Reanimated)

| Token | Curve | Use |
|---|---|---|
| `ease.standard` | `(0.2, 0, 0, 1)` | Color and size changes in place |
| `ease.enter` | `(0.05, 0.7, 0.1, 1)` | Things appearing |
| `ease.exit` | `(0.3, 0, 0.8, 0.15)` | Things leaving |
| `ease.inOut` | `(0.45, 0, 0.55, 1)` | Loops: sheen, highlight flash |
| `ease.linear` | `Easing.linear` | Progress, countdowns, shimmer, spinners |

**Springs.** Reanimated 4 defaults to `mass: 4`, `damping: 120`, `stiffness: 900`. Always pass all three values explicitly.

| Token | stiffness | damping | mass | Damping ratio | Overshoot | Settles | Use |
|---|---|---|---|---|---|---|---|
| `spring.press` | 700 | 38 | 1 | 0.72 | 3.7% | ~250 ms | Press scale (iOS) |
| `spring.snappy` | 600 | 44 | 1 | 0.90 | 0.1% | ~210 ms | Width morphs, buttons entering, toast |
| `spring.smooth` | 380 | 38 | 1 | 0.97 | 0% | ~320 ms | Heights, notices, reflow, card translate |
| `spring.pop` | 420 | 28 | 1 | 0.68 | 5.3% | ~380 ms | Check disc, detected icon, checkbox, error disc |
| `spring.gentle` | 240 | 30 | 1 | 0.97 | 0% | ~400 ms | Player spring-back, photo zoom |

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
| 0 | The native splash (Drop mark on `bg.canvas`) stays while settings and the Library hydrate. The existing cap is 2500 ms; typical is under 300 ms. |
| first layout | `SplashScreen.hideAsync()` after the Save screen's first `onLayout`. iOS fades out over 250 ms (`SplashScreen.setOptions({ fade: true, duration: 250 })`). Android 12+ uses the system exit. |
| first frame | Fully laid out: header, recents (thumbnails from the memory and disk cache), Dock. No spinners, no entrance animation. |
| as decoded | Thumbnails that missed the cache fade in (`transition={{ duration: 150, skipOnCacheHit: 'all' }}`). Cache hits appear instantly. |
| hide + 250 | Clipboard notice (iOS nudge or Android suggestion) expands: height 0 → measured with `spring.smooth`; content fades in 160 after a 60 ms delay. |

- **Cold launch from a share.** `+native-intent` rewrites the URL before the first render, so the first frame is already `resolving` with the skeleton. There is never an idle flash.
- **Warm foreground** (AppState `active`). The clipboard is checked again 300 ms after activation, and the notice appears without the 250 ms delay. If the screen is in `done` (at least 2 s old) and a new link is offered, the notice appears; the canvas keeps the done state until the user taps.

#### Input focus and keyboard

| t | What happens |
|---|---|
| 0 | Input outline 0 → 1.5 pt `accent.fill` (`dur.fast`, `ease.standard`). Caret color `accent.fill`. |
| 0 | The Dock rides the keyboard frame for frame inside `KeyboardStickyView` (section 14.1). It settles with its bottom edge 8 pt above the keyboard. |
| 0 | A clipboard notice in the Dock collapses (reverse of its entrance), so the keyboard never covers content. Status notices stay. |
| blur | Reverse. The outline fades out over 160 ms. |

#### Link detected

Triggered by a paste, a share, a tap on Paste link (Android), or a valid typed link.

| t | Element | Change |
|---|---|---|
| 0 | Leading icon | `link` → `circle-check` in `status.success`: cross-fade 120, scale 0.6 → 1 (`spring.pop`) |
| 0 | Link Lift | The input content becomes two lines: a chip "Post by @nasa" (fades in, rises 4 pt, `dur.fast`, `ease.enter`) above the middle-truncated link. The handle comes from the link; a `/i/status/` link shows "X post" instead. |
| 0 | Caption | "Looks like an X post" fades in and rises 4 pt (`dur.fast`, `ease.enter`) |
| 0 | Haptic | `detected` |
| ≤ 16 | State | A paste, share or Paste link enters `resolving` in the same frame. Typed text waits for Find post or Go. |

#### Resolving → ready

| t | Element | Change |
|---|---|---|
| 0 | Canvas content (recents or teaching) | Fades out (120, `ease.exit`) |
| 60 | Skeleton (PostCard shape, 16:9 hero) | Fades in (160, `ease.enter`). Visible before 100 ms. |
| 0 | Primary | Label cross-fades to "Finding post…" with a spinner (out 120, in 160). Full width. |
| 4000 | Caption | "Still looking…" (cross-fade 160). Driven by the `slow` flag from `usePost`. |
| 7000 | Caption and skeleton | Caption: "Slow connection. Still trying…". A footnote fades in under the skeleton hero: "This is taking longer than usual. Your connection might be slow." |
| R (ready) | Skeleton → PostCard | Skeleton out (120); card in (220, `ease.enter`). The hero's height animates from 16:9 to its real height (`LinearTransition`, `spring.smooth`). Images cross-fade in over 150 ms as they decode. |
| R | Primary | "Finding post…" → "Save video · 24 MB" (out 120, in 160). The button narrows from full width to make room for the QualityChip (`spring.snappy`). |
| R + 40 | QualityChip | Scale 0.6 → 1 and fade in (`spring.snappy`) |
| R | Haptic | `select` |
| R | Screen reader | "Post ready. NASA. Save video, about 24 megabytes." |

All media tiles of a multi-item post appear together, without stagger.

#### The Charge: ready → downloading → saving → done (signature moment 2)

**Construction (transform-only, never animates `width`).**

```
Capsule (W × 56, radius 28, overflow hidden, background progress.track)
├── Base label layer        text.primary on track ("40%"  ……  "12.4 of 31.0 MB")
└── Fill clip (absolute, W × 56, radius 28, background accent.fill,
    │          translateX = −(W − v), where v = max(56, p × W))
    ├── Inverted label layer (progress.labelOnFill, translateX = +(W − v), so it lines up exactly with the base labels)
    └── Sheen band (72 × 56 gradient, clipped by the fill)
```

- `p` is the progress shared value (0–1). It is driven by `withTiming(target, { duration: 130, easing: Easing.linear })` on every progress event (about 8 per second).
- `v` keeps a 56 pt seed, so the leading edge is always a full semicircle.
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
| T0 | Fill | The 56 pt seed fades in (120) at the left |
| T0 | QualityChip → Cancel × | Chip scales 1 → 0.6 and fades (90). × scales 0.6 → 1 and fades in (`spring.snappy`, delay 60). Same 56 pt slot. |
| T0 + 90 | Labels | "0%" on the left and "Starting…" on the right fade in (120) |
| first bytes | Right label | "Starting…" → "0.4 of 31.0 MB" (cross-fade 120) |
| T0 + 400 | Sheen | A 72 pt band crosses the fill. On ink (light): `accent.spark` at 0 → 35% → 0. On volt (dark): white at 0 → 40% → 0. Pass duration `clamp(2400 − 300 × MBps, 900, 2400)` ms (`ease.inOut`), then a 400 ms pause, repeat. Speed is re-read at the start of each pass. |
| ETA stable ≥ 1.5 s | Caption | "2.1 MB/s · 9 s left". Text swaps with no animation; tabular digits don't jitter. |

**Stall (honest waiting).**

| Trigger | Change |
|---|---|
| No new bytes for 2000 ms | Sheen finishes its pass and stops. Fill opacity 1 → 0.7 (220). Right label → "Waiting for X…" (or "Waiting for connection…" when expo-network reports offline). The caption keeps the byte count: "12.4 of 31.0 MB · waiting". No haptic. |
| Bytes resume | Fill opacity back to 1 (200), labels restore, sheen resumes on the next cycle |

**Phase B: saving.** S = last byte.

| t | Element | Change |
|---|---|---|
| S | Fill | To 100% (130, linear) |
| S | Labels | Fade out (90). "Saving to Photos…" (Android: "Saving to Gallery…") fades in, centered (120, delay 60). |
| S | Cancel × | Opacity 0.4, disabled. A save to Photos can't be canceled. |
| S | Caption | "31.0 MB downloaded" |
| S … | Sheen | Continues. The saving beat lasts at least 300 ms, even if Photos finishes sooner. |

**Phase C: done** (success within 1 s). D = max(save finished, S + 300).

| t | Element | Change |
|---|---|---|
| D | Labels, sheen | Fade out (80) |
| D | Cancel × | Scale to 0.6, fade out (120, `ease.exit`) |
| D | Capsule | Collapses from W to a 56 pt disc around its center (`spring.snappy`, ~210 ms). It stays `accent.fill`. This one-off morph animates the capsule's `width` with Reanimated. The side buttons are absolutely positioned during the morph, so no sibling reflows. Continuous progress never animates `width`. |
| D + 140 | Check | 24 pt path, stroke 3, round caps, drawn with `strokeDashoffset` from 1 → 0 (220, `ease.enter`). Light: Volt check on ink. Dark: ink check on Volt. |
| D + 180 | Haptic | `success` |
| D + 180 | Disc | Scale 1 → 1.08 → 1 (`spring.pop`) |
| D + 180 | Ring | One ring: 2 pt stroke in `accent.spark`, radius 28 → 46, opacity 0.6 → 0 over 420 ms (`ease.enter`). No particles, no sparks. |
| D + 180 | Screen reader | "Saved to Photos" |
| D + 200 | Hero | "Saved" badge appears (fade 160, scale 0.8 → 1 `spring.pop`) |
| D + 200 | Notice | Success notice expands above the input (`spring.smooth`, content fades in 160 after a 60 ms delay) |
| D + 520 | Check | Fades out (120) |
| D + 520 | Disc → capsule | Expands to the done primary width (`spring.snappy`) |
| D + 600 | Label | "Save another" fades in (120, `ease.enter`) |
| D + 620 / 660 | Play, then Share | Scale 0.6 → 1 and fade in (`spring.snappy`) |
| D + 860 | — | Settled. Under the 900 ms budget. |

**Batches.**
- The three phases are the same. The right label reads "2 of 4 saved". The caption reads "54.2 of 118 MB · 3.1 MB/s · 21 s left".
- At T0, a 36 pt ProgressRing fades in (160) on every selected tile.
- When a tile finishes, its ring turns into a check (160 draw, `spring.pop`) with no haptic. Only the end of the batch gets the success haptic.

#### Cancel and Undo

| t | Element | Change |
|---|---|---|
| C | Haptic | `tap` |
| C | Download task | `pauseAsync()`. The bytes are kept. |
| C | Fill | Color → `progress.frozen` (160) and freezes. Left label: "Paused · 42%". |
| C | Undo bar | "Download canceled" with **Undo** enters (5 s; 8 s for a batch; 10 s with a screen reader) |
| C + 220 | Dock | The frozen Charge cross-fades (160) into the ready layout. The primary reads "Save video · 24 MB" again, and the Cancel × turns back into the QualityChip. |
| Undo | — | `start` haptic. `resumeAsync()`. The Charge reappears at the paused value (no seed animation) and continues. |
| expiry, replacement or app backgrounded | — | `cancel()`, the partial file is deleted, the job is removed. No visual change, because the Dock already shows ready. |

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
| F | Fill | Color → `progress.frozen` (220). Sheen fades (120). Left label: "Stopped at 42%". |
| F | Notice | Danger or warning notice expands above the input (`spring.smooth`). It includes a 4 pt mini bar showing the bytes kept (section 6.3). |
| F | Haptic | `error`, or `warning` for conditions the user can fix |
| F + 700 | Fill → primary | The frozen Charge cross-fades (160) into the error's primary ("Retry", "Save in 480p", "Open Settings", "Share instead"). The Cancel × becomes a dismiss ×. |

**Offline mid-download** is a pause, not a failure.
- The download task is paused with `pauseAsync()`. The fill turns `progress.frozen`. The right label reads "Waiting for connection…".
- The notice reads "You're offline · Your download continues when you're back".
- On reconnect: `resumeAsync()`. The fill returns to `accent.fill` (220) and continues. No haptic.

#### Sheets

- Presentation and dismissal are native.
- Sheet content has no entrance animation of its own, so it never animates twice. Rows are ready on the first frame.
- Inside the quality sheet, picking a row moves the check mark (cross-fade 120) and fires the `select` haptic. In `pick` mode the sheet closes 200 ms later.

#### List insert, delete and select (Library and recents)

| Event | Motion |
|---|---|
| New save at the top | `FadeIn.duration(220)` with `ease.enter`. Siblings reflow with `LinearTransition` (`spring.smooth`). |
| Arriving from the "Saved" notice | Scroll the item into view (animated, ~320 ms). Then its background flashes `accent.soft` → transparent over 1200 ms (`ease.inOut`), starting 300 ms after render. |
| Delete (menu, toolbar, swipe, Player) | `FadeOut.duration(140)`. Siblings close the gap (`LinearTransition`, `spring.smooth`). The Undo bar enters. |
| Undo delete | The row returns at its original index with `FadeIn.duration(220)` |
| Swipe | `ReanimatedSwipeable` with `renderRightActions`, `friction={1}`, `rightThreshold={36}`, `overshootRight={false}`. Revealing 72 pt shows the Delete action. Dragging past 60% of the row width arms a full-swipe delete: the action stretches to the row width and the `select` haptic fires once. Releasing while armed commits (the row slides out in 180 ms with `ease.exit`, then collapses). |
| Enter select mode | Checkboxes slide in (translateX −36 → 0 plus opacity, `spring.snappy`). Row content shifts (`LinearTransition`, `spring.snappy`). `select` haptic. Leaving reverses it. |
| Re-download finished | Ring → check (160 draw). After 600 ms the normal row cross-fades back (160). `success` haptic. |

#### Toast and Undo bar (signature moment 3)

| Event | Motion |
|---|---|
| Enter | translateY 24 → 0 (`spring.snappy`), opacity 0 → 1 (160) |
| Countdown | The 2 pt line drains right to left (`scaleX` 1 → 0 with the origin at the left edge, linear) over the duration |
| Press and hold, or screen-reader focus | Countdown pauses, then resumes from where it stopped |
| Undo | `tap` haptic. The content cross-fades (120) to "Restored", which holds 1200 ms with no line, then exits. |
| Exit | Opacity → 0 (160, `ease.exit`), translateY 0 → 12. A swipe down or sideways dismisses and commits. |
| Replaced | The old toast exits (120) and commits. The new one enters. |

#### OfflineBanner and TransferPill

| Element | Motion |
|---|---|
| OfflineBanner enter | translateY −8 → 0 plus fade (160, `ease.enter`). Content below reflows (`LinearTransition`, `spring.smooth`). |
| Back online | Content cross-fades (120) to `wifi` + "Back online", holds 1500, then exits (fade and −8, 160) |
| TransferPill enter | Fade (160) and scale 0.96 → 1 (`spring.snappy`) |
| TransferPill done | Ring → check (160 draw). "Saved 2 items" holds 2500, then fades out (160) and the content below reflows. |

#### Player

| Event | Motion |
|---|---|
| Open | Native `fullScreenModal` with `animation: 'fade'`. On mount, the media layer scales 0.92 → 1 over 240 ms (`ease.enter`), with the poster (thumbnail) on the first frame. The chrome fades in (160). The first video frame cross-fades over the poster (150) on `readyToPlay`. |
| Chrome visibility | Auto-hides 3 s into playback (fade 220). A tap toggles it (160). Glass buttons hide by animating `glassEffectStyle` to `'none'` while their icons fade. The chrome stays visible while paused, while scrubbing, and whenever a screen reader runs. |
| Swipe down to close | translateY follows the finger. Scale = 1 − min(0.12, dy / 1500). Background opacity = 1 − min(0.6, dy / 400). Release with dy > 140 or velocityY > 900: continue down (200, `ease.exit`), then `router.back()`. Otherwise spring back (`spring.gentle`). |
| Scrub | The thumb grows 14 → 22 pt (`spring.snappy`). `select` haptic when the scrub starts. |
| Photo zoom | Pinch 1–4×. Double-tap toggles 1× ↔ 2.5× around the tap point (`spring.gentle`). |
| Sibling paging | Native horizontal paging. The counter "2 of 4" cross-fades (120). |
| Zoom transition | `Link.AppleZoom` (iOS 18+, alpha API) stays behind the flag `features.appleZoom`, which is **off in v1**. When enabled, `usePreventZoomTransitionDismissal` is not usable, because the Player is a modal. |

### 4.4 Rules

1. **Scheduling.** Haptics and announcements fire from worklets with `scheduleOnRN` from `react-native-worklets` at the offsets above.
2. **Interruption.** A new state cancels the running choreography (`cancelAnimation`) and animates from the current values. Nothing waits for an animation to finish.
3. **Text swaps** cross-fade two absolutely positioned text layers. Font size is never animated.
4. **Shared clocks.**
   - One shimmer value per screen drives every skeleton block: `withRepeat(withTiming(1, { duration: 1200, easing: Easing.linear }), -1)`.
   - One sheen value per Charge.
5. **Glass.** Never animate the opacity of a `GlassView` or its ancestors (section 3.6).

### 4.5 Reduce Motion

Detected with `useReducedMotion()` from Reanimated. On iOS, `AccessibilityInfo.prefersCrossFadeTransitions()` gets the same treatment. Fallback animations below pass `reduceMotion: ReduceMotion.Never`, so they still run as short fades instead of jumping. Everything else uses `ReduceMotion.System`.

| Motion | Default | With Reduce Motion |
|---|---|---|
| Press feedback | Scale 0.97 | Background color only |
| Detected icon, Link Lift | Pop and rise | Cross-fade 150 |
| Skeleton | Shimmer | Static `skeleton.base` |
| Hero height and width morphs | Springs | Instant layout; content cross-fades 150 |
| Charge progress, countdown line, rate-limit ring | Animated | **Kept** (they carry information) |
| Sheen, spinners | On | Off. Spinners become a static `loader-circle` next to the text. |
| Done choreography | Collapse, draw, pop, ring, expand | One 200 ms cross-fade from the Charge to the done layout. The check shows without drawing. The haptic stays. |
| ErrorCard, notices | Translate and fade | Fade 150 |
| List insert and delete | Fade and spring reflow | Fade 150, instant reflow |
| Toast | Translate and fade | Fade 150 |
| Player open | Scale and fade | Fade only |
| Player swipe-down | Translate and scale | Translate only. The × is always available. |
| Highlight flash | 1200 ms flash | A 2 pt `focus.ring` outline held for 1500 ms |
| Tabs, sheets, modals | Native | Native (the system handles it) |

---

## 5. Haptics

All haptics go through `src/core/haptics.ts` (existing). It honors the Haptics setting, skips web, and maps each semantic word to a platform call. Never call expo-haptics directly from UI code. Change the existing module in two places:
- Add `toggleOff` (Android `Toggle_Off`).
- Add the API-level fallbacks below, checked with `Platform.Version`.

| Word | iOS | Android API 30+ | Android 24–29 fallback |
|---|---|---|---|
| `tap` | `impactAsync(ImpactFeedbackStyle.Light)` | `performAndroidHapticsAsync(AndroidHaptics.Virtual_Key)` | Same |
| `select` | `selectionAsync()` | `Segment_Tick` (API 34+), else `Clock_Tick` | `Clock_Tick` |
| `toggleOn` / `toggleOff` | `selectionAsync()` | `Toggle_On` / `Toggle_Off` (API 34+), else `Clock_Tick` | `Clock_Tick` |
| `detected` | `impactAsync(ImpactFeedbackStyle.Soft)` | `Clock_Tick` | `Clock_Tick` |
| `start` | `impactAsync(ImpactFeedbackStyle.Medium)` | `Context_Click` | `Context_Click` |
| `success` | `notificationAsync(NotificationFeedbackType.Success)` | `Confirm` | `Context_Click` |
| `warning` | `notificationAsync(NotificationFeedbackType.Warning)` | `Long_Press` | `Long_Press` |
| `error` | `notificationAsync(NotificationFeedbackType.Error)` | `Reject` | `Long_Press` |

**Event map**

| Event | Word |
|---|---|
| Link detected (paste, share, Paste link, valid typed link on Find post) | `detected` |
| Post ready | `select` |
| Save pressed, Undo of a cancel, Retry of a transfer | `start` |
| All items saved (single or batch end), re-download finished | `success` |
| Partial batch, offline pause, rate limited, storage full, permission denied | `warning` |
| Transfer failed (`download_failed`, `save_failed`), `x_changed`, `network`, `unknown` | `error` |
| Neutral resolve facts (`not_found`, `unavailable`, `no_media`, `unsupported_x_link`) | none |
| Inline hints (`invalid_link`, `not_x_link`, near-misses), typing or pasting | none |
| Tile toggled, quality row picked, filter changed, select mode entered, full swipe armed, scrub start | `select` |
| Settings toggle | `toggleOn` / `toggleOff` |
| Cancel pressed, Undo pressed, any toast action, Retry on a resolve error, notice × | `tap` |
| Tab change, sheet open and close, native menus | none (system) |
| Delete, Remove file, Clear | `tap` (the Undo bar is the feedback) |

There is never more than one haptic per 150 ms. The haptics module drops a second call inside that window, except `success` and `error`, which always play.

---

## 6. Components

Each component lists its anatomy, dimensions, states and accessibility. Shared rules, unless a component says otherwise:

| State | Look |
|---|---|
| Pressed | `bg.pressed` background. iOS scales to 0.97 (`spring.press`). Android ripple with `foreground: true`. |
| Focused (keyboard, switch control) | 2 pt `focus.ring` outline with a 2 pt gap, following the shape's radius |
| Disabled | `bg.disabled` fill and `text.disabled` label. Bare icons at 0.38 opacity. No press effect. `accessibilityState={{ disabled: true }}`. |
| Loading | A 20 pt `loader-circle` rotating (800 ms per turn, linear) replaces the icon. The loading label replaces the label. Width is kept. Presses are ignored. `accessibilityState={{ busy: true }}`. |
| Error | Defined per component |

UI primitives live in `src/ui/`. Feature components live in `src/features/<feature>/components/` (section 15.1).

### 6.1 SaveDock

The Save screen's control center.

```
╭─ Dock · radius 36 · padding 12 · gap 8 · material (3.6) ─────────╮
│ ╭ NoticeRow (optional) · min 44, or 56 with two lines · r24 ──╮ │
│ │ {icon}  Copied a link? Tap Paste to check it.           (×) │ │
│ ╰─────────────────────────────────────────────────────────────╯ │
│ ╭ SmartInput · 48 · r24 ──────────────────────────────────────╮ │
│ │ {link}  Paste an X link                                     │ │
│ ╰─────────────────────────────────────────────────────────────╯ │
│   Caption · 18 reserved: Copy a post's link in X, then tap Paste│
│ ╭ Primary · flex × 56 ──────────────────────────╮ ╭ Side 56 ╮   │
│ │  {arrow-down-to-line}  Save video · 24 MB     │ │  1080p  │   │
│ ╰───────────────────────────────────────────────╯ ╰─────────╯   │
╰──────────────────────────────────────────────────────────────────╯
```

**Geometry**

- **Width.** `min(windowWidth − 24, 560)`, centered. On the 393 pt reference phone the Dock is 369 wide and its inner width is 345.
- **Height.**
  - 162 with no notice: 12 + 48 + 8 + 18 + 8 + 56 + 12.
  - 214 with a one-line notice (44 + 8). 226 with a two-line notice (56 + 8).
  - The caption row always reserves 18 pt, so hints never make the Dock jump.
  - Height changes animate upward (`LinearTransition`, `spring.smooth`). The bottom edge never moves.
- **Action row.** The primary takes the remaining width. Side buttons are 56 × 56 with an 8 pt gap. Primary widths on the reference phone: 345 (no side buttons), 281 (one), 217 (two).
- **Font scale ≥ 1.3.** Side buttons move to a second row, right-aligned under the primary. The Dock grows by 64.
- **Position.** It is the last child of the Save screen's safe-area column, so it rests 12 pt above the tab bar.
- **Keyboard.**
  - The Dock is wrapped in `KeyboardStickyView` from react-native-keyboard-controller.
  - At rest, measure D, the distance from the Dock's bottom edge to the window's bottom (`measureInWindow` in `onLayout`).
  - Pass `offset={{ closed: 0, opened: D − 8 }}`, so the Dock rides the keyboard and settles 8 pt above it. In the library, a positive offset moves the view down.
  - QA verifies the 8 pt gap on both platforms (section 16).
- **Accessibility.**
  - The container has `accessibilityRole="toolbar"` and label "Save controls".
  - Focus order: notice → input → caption (only when it carries a hint or error) → primary → side buttons.
  - `onMagicTap` on the Save screen root runs the current primary action, except the iOS Paste control. The system must own that tap, so Magic Tap does nothing in iOS `idle`.

**Contract: Dock contents per state.** This is the unit-test oracle for `dockModel()`. "Photos" reads "Gallery" on Android.

| # | State | Notice row | Input | Caption | Primary | Side slot |
|---|---|---|---|---|---|---|
| 1 | `idle` / `firstRun`, iOS, `hasUrlAsync()` true and not dismissed | `nudge`: "Copied a link? Tap Paste to check it." with × | Empty. Placeholder "Paste an X link" | "Copy a post's link in X, then tap Paste" | System Paste control (`ClipboardPasteButton`) | — |
| 2 | `idle` / `firstRun`, iOS, otherwise | — | Same | Same | System Paste control (iOS dims it when nothing can be pasted) | — |
| 3 | `idle`, Android, fresh X post link on the clipboard | `suggestion`: eyebrow "COPIED FROM X", the middle-truncated link, × "Not now" | Same | "Tap Paste link to check this post" | `clipboard-paste` **Paste link** (uses the text already read; no second read) | — |
| 4 | `idle`, Android, otherwise | — | Same | "Copy a post's link in X, then tap Paste link" | `clipboard-paste` **Paste link** (reads the clipboard on tap) | — |
| 5 | `typing` | — | Focused, outlined, clear × | Live hint: "Looks like an X post", a near-miss hint, or the idle hint | `search` **Find post** (disabled while empty) | — |
| 6 | `resolving` | — | Link Lift (blurred) or text (focused). × cancels. | "Finding post…" → 4 s "Still looking…" → 7 s "Slow connection. Still trying…" | Loading: "Finding post…" ("Opening link…" for t.co) | — |
| 7 | `ready.single`, video | — | Same | "Best quality · Saves to Photos", or "Video from @nasa's quoted post" | `arrow-down-to-line` **Save video · 24 MB** | QualityChip "1080p" |
| 8 | `ready.single`, video already in Library | `dedupe`: "Already in your Library · Play" with › | Same | Same as 7 | **Save again · 24 MB** | QualityChip |
| 9 | `ready.single`, GIF | — | Same | "Saves to Photos as a looping video" | **Save GIF · 3.1 MB** | — |
| 10 | `ready.single`, photo | — | Same | "Full size · Saves to Photos" | **Save photo** (plus " · 2.4 MB" when the size is known) | — |
| 11 | `ready.multi` | — | Same | "4 of 4 selected · ~118 MB". From a `/video/2` link: "1 of 4 selected · from your link" | **Save 4 videos · ~118 MB** (label rules in section 10.3) | QualityChip "Best", "Saver" or "Mixed" (only when a video is selected) |
| 12 | `ready.multi`, nothing selected | — | Same | "Tap items to choose what to save" | Disabled **Select items to save** | QualityChip |
| 13 | `ready`, quality "Ask every time" | — | Same | "Pick a quality to save" | **Choose quality** (opens `/quality` in `save` mode) | — |
| 14 | `active.downloading` | — | Empty. Placeholder "Paste the next link" | "2.1 MB/s · 9 s left" | The Charge | Cancel × |
| 15 | `active.downloading`, stalled | — | Same | "12.4 of 31.0 MB · waiting" | The Charge, stalled ("Waiting for X…") | Cancel × |
| 16 | `active.saving` | — | Same | "31.0 MB downloaded" | The Charge: "Saving to Photos…" | Cancel ×, disabled |
| 17 | `active.paused`, offline | `warning`: "You're offline · Your download continues when you're back" | Same | "Paused at 42% · 12.4 of 31.0 MB" | The Charge, frozen | Cancel × |
| 18 | `done` | `success`: "Saved to Photos · 24 MB" with › | Placeholder "Paste the next link" | iOS: "In Photos › Recents". Android: "In Gallery › X Video" | **Save another** | Play, Share |
| 19 | `done`, no Library copy kept | `success`, no › | Same | Same | **Save another** | — |
| 20 | `done`, Save to Photos off | `success`: "Saved to Library · 24 MB" with › | Same | "In Library" | **Save another** | Play, Share |
| 21 | `done` after a share, Android, no other transfer running | `success` | Same | Same as 18 | **Back to X** | Play, Share |
| 22 | `done` after a share, Android, another transfer running | `success` | Same | "Another save is still running" | **Save another** | Play, Share |
| 23 | `failedResolve` | — | The link, with the leading icon from section 8 | Per section 8 (e.g. "Retrying in 24 s") | The error's primary (section 8) | — |
| 24 | `failedTransfer` | `danger` or `warning` with the bytes-kept mini bar (section 8) | Same | — | The error's primary | Dismiss × |
| 25 | `partial` | `warning`: "Saved 3 of 4 · 1 couldn't download" | Same | — | **Retry 1 item** | Dismiss × (keeps the 3 saves and goes to `done`) |

**The iOS Paste control as primary (rows 1–2)**

```tsx
<ClipboardPasteButton
  acceptedContentTypes={['url', 'plain-text']}
  displayMode="iconAndLabel"
  cornerStyle="capsule"
  backgroundColor={theme.accent.fill}
  foregroundColor={theme.accent.on}
  style={{ width: dockInnerWidth, height: 56 }}
  onPress={(data) => data.type === 'text' && onPaste(data.text)}
/>
```

- Render it only when `Clipboard.isPasteButtonAvailable` is true. Otherwise fall back to our own **Paste link** button, which calls `Clipboard.getStringAsync()` on tap.
- The style must carry an explicit width and height (≥ 44; ours is 56). Never set `backgroundColor`, `borderRadius` or `color` in the style; colors and corners go through the props above.
- The label "Paste" and the icon belong to the system and can't be changed.
- Under Increase Contrast, keep the same props: Ink and Volt fills already exceed 14:1.

### 6.2 SmartInput

- **Box.** Minimum height 48 (it grows with font scale), radius 24, `bg.field`. Padding 14 left, 6 right. Leading icon 20 pt with a 10 pt gap.
- **Text.**
  - Font: `body` in `text.primary`.
  - Placeholder: `text.tertiary`.
  - Caret and selection: `accent.fill`. On Android, `selectionColor` uses `accent.fill` at 40% for the highlight and `cursorColor` uses `accent.fill`.
- **Keyboard.**
  - `keyboardType="url"`, `inputMode="url"`, `textContentType="URL"`.
  - `autoCapitalize="none"`, `autoCorrect={false}`, `spellCheck={false}`.
  - `returnKeyType="go"`, `enterKeyHint="go"`, `submitBehavior="blurAndSubmit"`.
- **Leading icon.**
  - `link` in `text.tertiary` while idle or typing.
  - `circle-check` in `status.success` once a post is detected.
  - `link-2-off` in `text.secondary` for near-misses and other sites.
- **Clear button.** Shown whenever there is text: a 28 pt `bg.pressed` circle with a 16 pt `x` in `text.secondary`, inside a 44 × 44 hit area. During `resolving` it also cancels the request.
- **Link Lift (blurred, post detected).** An overlay replaces the raw text (TextInput can't truncate in the middle) and keeps the 48 pt height:
  - Line 1: "Post by @nasa" in `caption` 600, `text.primary`. A `/i/status/` link shows "X post".
  - Line 2: the normalized link (`x.com/nasa/status/1867…4512`) in `footnote`, `text.secondary`, with `numberOfLines={1}` and `ellipsizeMode="middle"`.
  - Focusing the input shows the real text again.

| State | Look |
|---|---|
| Default | `bg.field`, no outline |
| Focused | 1.5 pt `accent.fill` outline (`dur.fast`). High Contrast: 1.5 pt `focus.ring`. |
| Detected | The check icon pops. Caption "Looks like an X post" in `status.success`, with a 16 pt `circle-check`. |
| Near-miss or other site | `link-2-off` icon. Caption in `text.secondary` with a 16 pt `info` icon (copy in section 10.2). No haptic. |
| Invalid after Find post or Go | 1.5 pt `status.warning` outline. Caption "Paste a link to a post on X". No shake, no haptic. Screen readers announce the caption. |
| Disabled | Never. The input always accepts a new link. |

**Behavior**

- Detection runs synchronously on every change. `parseInput` is pure and takes under 1 ms, well inside the 16 ms budget.
- **Paste heuristic.** A single change that adds 8 or more characters, or adds a newline, counts as a paste. A pasted post auto-resolves. Typed text waits for Find post or Go.
- Pasting through the system edit menu is user-initiated, so iOS shows no paste alert.

**Accessibility**

- Label "X post link", hint "Paste or type a link to a post on X", value = the text.
- When a pasted post is detected, iOS announces "Looks like an X post". On Android the caption is a polite live region.
- The clear button is labeled "Clear link". During `resolving` it reads "Cancel".

### 6.3 NoticeRow, ClipboardSuggestion and the paste nudge

One row component with eight variants. It sits at the top of the Dock.

- **Anatomy.** `[icon 20] [title (callout 600) / optional body (footnote, text.secondary)] [trailing]`.
- **Size.** Minimum 44 (title only) or 56 (two lines). Radius 24. Padding 14 left, and 6 right when there's a × (14 otherwise). 10 pt between icon and text.
- **Trailing.** A 36 pt × IconButton (44 hit area), a 16 pt `chevron-right`, or nothing.
- **Mini bar (transfer errors only).** A 4 pt `ProgressBar` along the inner bottom edge, inset 14, showing the bytes kept (for example 42%), in `progress.frozen` on `progress.track`. This is how a failed transfer shows that nothing was lost.

| Variant | Background | Icon | Content | Trailing |
|---|---|---|---|---|
| `nudge` (iOS) | `accent.soft` | `clipboard-paste`, `text.primary` | "Copied a link? Tap Paste to check it." | × "Dismiss": quiet until the clipboard changes |
| `suggestion` (Android) | `bg.field` | `clipboard-paste`, `text.secondary` | Eyebrow "COPIED FROM X" (`micro`, `text.tertiary`) above the middle-truncated link (`footnote` 600, `text.primary`) | × "Not now": remembers the link |
| `dedupe` | `bg.field` | `circle-check`, `text.secondary` | "Already in your Library · Play" | › Opens the Player for that item |
| `success` | `status.successContainer` | `circle-check`, `status.success` | "Saved to Photos · 24 MB" | › when a Library copy exists. The whole row opens Library with `highlight`. |
| `warning` | `status.warningContainer` | Per section 8, `status.warning` | "Saved 3 of 4 · 1 couldn't download" | — |
| `danger` | `status.dangerContainer` | Per section 8, `status.danger` | "Download stopped at 42%" / "The connection to X dropped." | — |
| `info` | `status.infoContainer` | `info`, `status.info` | "Auto-save is on for shared links" (first auto-save only) | × |
| `privacy` | `bg.field` | `shield-check`, `status.success` | "Saved privately. No account, no tracking." (canvas line, see 6.17) | — |

**Clipboard rules**

| | iOS | Android |
|---|---|---|
| What the app may check | `Clipboard.hasUrlAsync()` only. It never reads the content, so the paste alert never appears. | `hasStringAsync()` → `getStringAsync()` (first 4000 characters) → `linkFromText()`. Runs 300 ms or more after the app becomes active or the window gains focus. |
| What it offers | The `nudge` notice, only when a URL is present and not dismissed | The `suggestion` notice, only for an X post link not offered before (the core remembers 50 keys) |
| What a tap does | The system Paste control reads the clipboard with no alert. The text goes through the paste path (auto-resolve). | **Paste link** reuses the text already read, then resolves. Two taps to Save, no auto-resolve, no network before the tap. |
| Dismissal | × holds until the clipboard changes (`addClipboardListener`). From P1, a local Expo module exposing `UIPasteboard.changeCount` makes this exact across launches. | × "Not now" remembers the link (`markOffered`) |
| Setting "Clipboard suggestions" off | No `hasUrlAsync()` calls. The Paste control still works. | No clipboard reads at all. **Paste link** still reads on tap, because the user asked. |
| Disclosure | — | Android 12+ shows a system toast ("X Video pasted from your clipboard") on every read. The Settings footnote says so (section 10). |

**Behavior.** A notice appears with height 0 → measured (`spring.smooth`) and its content fades in (160 after a 60 ms delay). It leaves in reverse (`ease.exit`). Only one notice shows at a time, in this priority: `danger` > `warning` > `success` > `dedupe` > `info` > `suggestion` > `nudge`.

**Accessibility**

- A tappable row has `accessibilityRole="button"`, labeled with its title and body. Otherwise it is plain text.
- `success`, `warning` and `danger` notices are announced: a polite live region on Android, `announceForAccessibilityWithOptions(message, { queue: true })` on iOS.
- The × is its own button, labeled "Dismiss suggestion" or "Not now".

### 6.4 Buttons

| Size | Height | Horizontal padding | Label | Icon | Gap | Used in |
|---|---|---|---|---|---|---|
| L | 56 | 20 | `headline` | 20 | 8 | The Dock, sheet footers |
| M | 48 | 18 | `callout` 600 | 20 | 8 | Empty states, ErrorCard, crash screen, sensitive cover |
| S | 36 (44 hit area) | 14 | `subhead` 600 | 16 | 6 | Inline actions in cards and rows |

All buttons are pills (`radius.pill`). Width hugs the content, with a minimum of 120 (M) or 88 (S). In the Dock, the primary is flex. Heights grow with font scale (section 3.2).

| Variant | Background | Label | Pressed | Rules |
|---|---|---|---|---|
| Primary | `accent.fill` | `accent.on` | `accent.pressed` | One per region |
| Secondary | `bg.field` (High Contrast adds a 1 pt `line.border` outline) | `text.primary` | `bg.pressed` | Side actions. On media: `rgba(255,255,255,0.18)` with a white label. |
| Tertiary (text) | none | `text.primary` 600. Inline links use `text.link`. | Opacity 0.6 | 44 × 44 minimum hit area. Optional trailing `chevron-right` or `arrow-up-right` 16. |
| Destructive | `status.danger` | `status.onDanger` | `status.dangerPressed` | Only "Delete" in the Details sheet. Elsewhere destructive actions are text rows in `status.danger`. |

- **Android ripple:**
  - On ink: `rgba(255,255,255,0.16)`.
  - On Volt: `rgba(11,12,15,0.12)`.
  - On `bg.field`: `rgba(11,12,15,0.10)` (light) / `rgba(255,255,255,0.10)` (dark).
- **Accessibility.** `accessibilityRole="button"`. The label is the visible text plus anything shown only visually: "Save video, about 24 megabytes".
- **Long-press.** Long-pressing the Dock's Save opens `/quality` in `pick` mode.

### 6.5 IconButton

| Size | Visual | Icon | Background | Used in |
|---|---|---|---|---|
| 56 | Circle | 24 | `bg.field` | Dock side buttons: Cancel, Play, Share, Dismiss |
| 44 | Bare | 24 | none (pressed: a `bg.pressed` circle) | Headers, PostCard `•••`, toolbars |
| 36 | Circle | 20 | none | Notice dismiss (44 hit area via `hitSlop`) |
| 44 | Glass or disc | 22 | Material (section 3.6) | Player chrome |

- **States.** Pressed (background, or 0.6 opacity when bare). Disabled (0.38). Toggled (the icon swaps, e.g. `volume-x` / `volume-2`). Focused (ring).
- **Label.** Required. No tooltips.
- **Android.** A borderless ripple with radius = size / 2.

### 6.6 QualityChip

- A 56 × 56 circle in `bg.field`. Text `numeric.m` in `text.primary`: "1080p", "720p", "2160p", or "Best" / "Saver" / "Mixed" for batches. A Data saver choice adds a 6 pt `accent.text` dot above the text.
- Tapping opens `/quality` in `pick` mode.
- Hidden for GIFs, photos, "Ask every time", and during transfers. During a transfer, its slot holds Cancel.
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
│ ( {quote} Video from @spacex's quoted post )       (optional, 28) │
│ ╭───────────────────────────────────────────────────────────────╮ │
│ │                    MEDIA (hero, grid or list)                 │ │  radius 14
│ ╰───────────────────────────────────────────────────────────────╯ │
│ {heart} 33.7K   {message-circle} 1.2K   · Mar 3                    │  18, optional
╰───────────────────────────────────────────────────────────────────╯
```

- **Avatar.** 40 pt. A circle for people; radius 10 for organizations (`avatarShape: 'square'`). expo-image with a `bg.field` placeholder.
- **Name.** `name` role, one line, followed by a 16 pt VerificationBadge with a 4 pt gap.
- **Handle and time.** `footnote` in `text.secondary`: "@nasa · 2h". Relative time: "now" (under 1 min), "5m", "2h" (under 24 h), "Mar 3" (this year), "Mar 3, 2024".
- **`•••` menu.** A 44 pt IconButton with `ellipsis` 20, using `MenuView` from `@expo/ui/community/menu`.
  - Items: Open in X, Copy link, Copy text, Share link.
  - iOS SF Symbols: `arrow.up.right.square`, `link`, `doc.on.doc`, `square.and.arrow.up`.
  - Android items are text-only.
- **Text.**
  - `postText` in `text.primary`, `numberOfLines` 3 (6 at font scale ≥ 1.5), with an inline "more" in `text.primary` 600. Tapping expands it (`LinearTransition`, `spring.smooth`).
  - **Mentions, hashtags, cashtags and links render in `text.primary`, like the rest of the text.** Nothing in the post text is tappable: nothing should pull the user away from saving.
  - If there is no text, the block and its gap disappear.
- **Quoted-source chip.** Height 28, radius 14, `bg.field`. `quote` 14 plus "Video from @handle's quoted post" (`footnote`, `text.secondary`). Shown when `post.mediaSource` is set. For GIFs it says "GIF", and for photos "Photo".
- **Stats row.**
  - Shows likes, replies and the absolute date: `numeric.m` in `text.tertiary`, with 14 pt icons, 12 pt apart.
  - Never shows reposts or views, even when present.
  - A missing value is omitted. If no stats are available, only the date shows.
  - The row wraps at font scale ≥ 1.5.
- **Small canvas** (under 700 pt tall): text truncates at 2 lines and the stats row hides.

**Accessibility**

- Header and text form one element: "NASA, verified account, at nasa, 2 hours ago. {text}". `accessibilityLanguage` is set from `post.lang` when it's known.
- `•••` is labeled "More options for this post".
- Media is focused separately (6.9, 6.12).
- Stats read "33,700 likes, 1,200 replies, posted March 3".

### 6.8 VerificationBadge

- **Our own mark,** drawn with `react-native-svg` in a 16 × 16 box. It is not X's rosette, and it never uses lucide `badge-check`.
  - `<Circle cx="8" cy="8" r="8" fill={color} />`
  - `<Path d="M4.6 8.3 L6.9 10.5 L11.4 5.9" stroke={verified.check} strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" fill="none" />`
- **Colors.** `verified.blue` (blue and legacy), `verified.business`, `verified.government`.
- **Accessibility.** Appended to the name: "verified account", "verified organization" or "government account".

### 6.9 MediaHero (one item)

- **Width.** Card width − 24.
- **Height.** The natural height is width / aspectRatio. Displayed height = `clamp(natural, 190, heroMax)`, where `heroMax = clamp(canvasHeight − cardChromeHeight, 190, 420)`. The whole card fits the canvas without scrolling.
- **Fit.**
  - If the natural height falls between 190 and heroMax, use `contentFit="cover"` at the exact aspect ratio.
  - Otherwise use `contentFit="contain"` over a backdrop: the same image with `blurRadius={24}`, scaled 1.2, under `media.transfer`.
- **Image settings:**
  - `source`: `thumbnail.large` (falls back to medium).
  - `placeholder`: `thumbnail.small`, with `placeholderContentFit="cover"`.
  - `transition={{ duration: 150, skipOnCacheHit: 'all' }}`, `cachePolicy="memory-disk"`, `priority="high"`, `recyclingKey={media.key}`.
- **Overlays.** All sit over `media.gradient`.
  - **Type badge** (bottom-left, inset 10): height 22, radius 6, `media.badge`, padding 6.
    - Video: filled `play` 12 plus "1:54" (`numeric.s`, white).
    - GIF: "GIF" (`micro`, white).
    - Photo: no badge.
  - **"Saved" badge after a save** (top-left): height 26, radius 13, `media.badge`. Contains `circle-check` 14 plus "Saved" (`caption` 600), both white.
- **Sensitive cover** (`post.sensitive` with media available):
  - The image is shown with `blurRadius={40}` under `rgba(11,12,15,0.55)`.
  - A centered column holds `eye-off` 24 (white), "Sensitive content" (`headline`, white), "X marked this post as sensitive" (`footnote`, white at 80%), and an S secondary-on-media button **Show**.
  - Show fades the cover out (220).
  - Saving works without revealing. The label stays "Save video".
- **Interaction.** Not interactive apart from Show. There is no preview playback before saving; Play appears right after the save.
- **Accessibility.**
  - `accessibilityRole="image"`, labeled "Video, 1 minute 54 seconds", "GIF" or "Photo". ", saved" is appended after a save.
  - `accessibilityIgnoresInvertColors` on all media.

### 6.10 MediaGrid (2–4 items)

W = inner card width; the gap g = 4. Tiles have radius 10. The grid container clips to radius 14, so the outer corners are 14 and the inner corners 10.

| Count | Layout | Height |
|---|---|---|
| 2 | Side by side, each `(W − g) / 2` wide | `min(heroMax, tileWidth × (all portrait ? 1.25 : 1.0))` |
| 3 | Left tile `round((W − g) × 0.6)` wide at full height; a right column of 2 stacked tiles, each `(H − g) / 2` | `H = min(heroMax, W × 0.75)` |
| 4 | 2 × 2 | `H = min(heroMax, W)`; each tile `(H − g) / 2` |

- Order follows the post: index 1 at top-left, then reading order.
- Tiles use `contentFit="cover"`.
- At font scale ≥ 1.5, or while a screen reader runs, a MediaList (6.13) replaces the grid.

### 6.11 MediaCarousel (Player siblings)

- Shown in the Player when the opened item has saved siblings from the same post (`siblings=1`).
- A horizontal `FlatList` with `pagingEnabled`, one page per saved item. Only the visible page holds a `VideoView`; neighbors show their poster.
- **Counter pill.** Top center, under the top bar: height 28, radius 14, `player.button`, `numeric.m` white, "2 of 4".
- **Page dots.** 6 pt, 6 pt apart, white at 40% / 100%, 12 pt above the scrubber.
- **Accessibility.** The pager is `accessibilityRole="adjustable"`. Swiping up or down changes the page, and each change announces "Video 2 of 4".

### 6.12 MediaTile (grid item)

Overlays are inset 8.
- **Checkbox** (top-right): a 26 pt circle.
  - Selected: `accent.fill`, ringed with `media.selectedRing`, holding a 14 pt `check` (stroke 3) in `accent.on`.
  - Unselected: `rgba(11,12,15,0.30)` with `media.selectedRing`.
- **Type badge** (bottom-left): same as the hero's.

| State | Look | Interaction |
|---|---|---|
| Selected (default) | Checkbox filled | Tap anywhere toggles. `select` haptic. Checkbox pops 0.85 → 1. |
| Deselected | `overlay.tileVeil` over the image, empty checkbox | Tap toggles |
| Pressed | Scale 0.97 (iOS) or ripple (Android) | — |
| Unavailable | Veil, centered `image-off` 24 in `text.secondary`, "Unavailable" (`micro`), no checkbox | Not selectable |
| Queued | `media.transfer`, `clock` 16 in white at 70% | — |
| Downloading | `media.transfer`, a 36 pt ProgressRing (white on `rgba(255,255,255,0.35)`) with "42%" inside (`numeric.s`) | — |
| Paused | Same ring, static, with `pause` 14 in the center | — |
| Saved | The ring becomes a 28 pt `accent.fill` disc with a check (`spring.pop`). The overlay fades after 600 ms, leaving a 20 pt check disc at top-right. | — |
| Failed | `media.transfer`, a 28 pt `status.danger` disc with `rotate-ccw` 16 | Tap retries this item |

**Accessibility**

- `accessibilityRole="checkbox"`, `accessibilityState={{ checked }}`.
- Label "Video 2 of 4, 1 minute 54 seconds" ("GIF 3 of 4", "Photo 4 of 4").
- Unavailable tiles read "Video 2 of 4, unavailable" and are disabled.
- During a transfer the value is "42 percent" or "Saved".

### 6.13 MediaList (large text and screen readers)

- Replaces the MediaGrid at font scale ≥ 1.5 or while a screen reader is on. Also used in the Transfers sheet.
- Rows are at least 64 pt tall:
  - a 56 pt thumbnail (radius 10) with its badge;
  - the label "Video 1 · 1:54" (`callout` 600);
  - the line "1080p · ~24 MB" (`numeric.m`, `text.secondary`);
  - a 26 pt checkbox at the trailing edge.
- The whole row toggles. During a transfer, a 20 pt ring sits at the trailing edge.
- Accessibility matches MediaTile.
