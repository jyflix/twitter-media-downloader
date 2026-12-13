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
