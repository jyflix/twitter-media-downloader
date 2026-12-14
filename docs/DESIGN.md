# X Video — Design Specification (final)

| | |
|---|---|
| Status | **Final, v1.0.** Nothing else is needed to build the UI. |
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

One Save screen, whose one primary action never leaves the thumb zone (the SaveDock), is the product's core promise: share from X in one tap, paste in two.

### 0.2 Hard rules (tested in CI where possible)

1. **No sign-in, ever.** No screen, string, error, hint or accessibility label mentions signing in, logging in, signing up, accounts, following, requesting access or verifying age, even for protected or age-restricted posts. The only exception is the privacy promise ("No accounts" / "No account"), which lives in five `privacy.*` keys that are allow-listed by exact key in the copy test (section 8.3).
2. **X links only.** Other sites get a calm inline hint. Nothing else is resolved.
3. **Private by design.** No analytics, no accounts, no cloud. The clipboard is read only as sections 6.3 and 11.4 describe. Network requests go to X's public endpoints and media hosts only.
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
   - A soft sheen travels through the filled part. Its speed tracks the download speed.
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
| `_layout.tsx` | Root `Stack` | `screenOptions={{ headerShown: false }}`. Wrap it in this order: `GestureHandlerRootView` › `KeyboardProvider` (react-native-keyboard-controller) › `AppThemeProvider` (`src/theme/theme-root.tsx`, 15.1) › `ThemeProvider` from `expo-router` › `Stack`. Pass `DarkTheme` or `DefaultTheme`, with `colors.background = bg.canvas` and `colors.card = bg.surface`, so no white flashes behind tabs or modals. Keep the current splash logic, `initAppearance()`, `initDownloads()`, and `export { AppErrorScreen as ErrorBoundary }`. Export `unstable_settings = { anchor: '(tabs)', screenErrorBoundary: ScreenErrorScreen }`, so a deep-linked modal always has the tabs underneath. |
| `+native-intent.tsx` | System-path rewrite | Existing. Unchanged. |
| `+not-found.tsx` | Redirect | Existing. A silent `<Redirect href="/" />`. |
| `(tabs)/_layout.tsx` | `NativeTabs` from `expo-router/native-tabs` | Three triggers (section 2.3). `minimizeBehavior="never"`, so the Dock always has a stable tab bar beneath it. Do not set `anchor` here: native tabs only honor it with `backBehavior: 'initialRoute'`. Colors are in section 3.1.6. |
| `(tabs)/index.tsx` | Save | Params `shared` and `at` (existing), plus `via` (section 11.9). Set `disableAutomaticContentInsets` on its trigger. The screen root is `SafeAreaView` from `react-native-screens/experimental` with `edges={{ top: true, bottom: true }}`, so the Dock rests exactly above the tab bar on both platforms. |
| `(tabs)/library/_layout.tsx` | `Stack` | `index`: `<Stack.Title large>Library</Stack.Title>` plus the search bar (`headerSearchBarOptions`) and header actions (section 6.25). |
| `(tabs)/library/index.tsx` | Library | Param `highlight`: the item id to flash after the user taps the "Saved" notice. |
| `(tabs)/settings/_layout.tsx` | `Stack` | `index` gets a large title, "Settings". Sub-pages get standard titles. |
| `(tabs)/settings/index.tsx`, `storage.tsx`, `about.tsx`, `whats-new.tsx`, `privacy.tsx`, `licenses.tsx` | Screens | Standard push. |
| `player/[id].tsx` | Root modal | `presentation: 'fullScreenModal'`, `animation: 'fade'`, `gestureEnabled: false` (the Player has its own swipe-down), `contentStyle: { backgroundColor: '#000000' }`. Param `siblings=1` pages through the other saved items from the same post. |
| `quality.tsx` | Root modal | `presentation: 'formSheet'`, `sheetAllowedDetents: 'fitToContents'`, `sheetGrabberVisible: true`, `sheetCornerRadius: 28` (left unset on iOS 26 and later, section 6.19). Params: `scope` (`post` or `batch`), `mode` (`pick` or `save`). |
| `transfers.tsx` | Root modal | formSheet, `sheetAllowedDetents: [0.5, 1]`, `sheetInitialDetentIndex: 0`, `sheetGrabberVisible: true`, `sheetCornerRadius: 28` (left unset on iOS 26 and later), `sheetExpandsWhenScrolledToEdge: true`. |
| `details/[id].tsx` | Root modal | formSheet, `'fitToContents'`, grabber, radius 28 (system radius on iOS 26 and later). |
| `share-help.tsx` | Root modal | formSheet, `'fitToContents'`, grabber, radius 28 (system radius on iOS 26 and later). |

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
  - The accessory is mounted only when `isLiquidGlassAvailable()` is true. On every other OS version, and on Android and the web, Library and Settings show the TransferPill at the top of their content instead (6.20), next to the Save dot.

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
| `active.paused` | Offline during a download | Bytes kept (section 9.6). A Cancel never comes here: it returns to `ready` with the batch held for its Undo window, as the diagram shows (9.6). |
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
| Share from X (iOS) | Share extension opens `xvideo://expo-sharing?text=…` | `Save.resolving`, with no idle frame | `+native-intent` → `routeForSystemPath` → `/?shared=<link>&at=<ms>&via=share`. The `at` value makes a second share of the same link run again. Only `via=share` turns on auto-save, the one-time privacy line and **Back to X** (section 11.9). |
| Share from X (Android) | `ACTION_SEND` `text/plain` via expo-sharing → `xvideo://expo-sharing` | Same | Same rewrite, payload read with `getSharedPayloads()` then cleared |
| Shared text with no usable link | Same | `Save.failedResolve` with a canvas card | The only case where `invalid_link` or `not_x_link` uses a card instead of an inline hint, because no input was typed (deviation from PRODUCT.md, by design) |
| Deep link with a link | `xvideo:///?shared=<encoded X link>` (optional `&at=<ms>`) | `Save.resolving` | Passes through `routeForSystemPath` unchanged, with no `via`. It acts like a paste: it resolves, then waits for **Save** (section 11.9). |
| Library | `xvideo:///library` | Library tab | — |
| Player | `xvideo:///player/<itemId>` | Player over the tabs (via `anchor`) | Unknown id: the Library tab plus the toast "That item isn't in your Library anymore" |
| Unknown path | `+not-found` | Save | Silent redirect |

The app does not use `expo-share-intent` or `expo-application`. The version shown in About and in the crash details comes from `expo-constants`:
- `{version}` is `Constants.expoConfig?.extra?.releaseVersion`, the whole version including any prerelease tag ("1.1.0-beta.1"). `Constants.expoConfig?.version` holds only x.y.z and is never shown.
- `{build}` is `Constants.expoConfig?.android?.versionCode` on Android and `Constants.expoConfig?.ios?.buildNumber` elsewhere.
- `app.config.ts` derives both build numbers from the version (major × 1,000,000 + minor × 1,000 + patch). So 1.0.0 reads "1.0.0 (1000000)", 1.4.2 reads "1.4.2 (1004002)", and a prerelease shares its release's build number: "1.1.0-beta.1 (1001000)".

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
| `bg.field` | `#F1F2F4` | `#282C31` | Input, secondary buttons, chips, neutral discs. Always a visible step from the surface under it (3.1.4) |
| `bg.pressed` | `#E9EBEE` | `#33373D` | Pressed rows and buttons (iOS), clear-button disc |
| `bg.inverse` | `#1C1F24` | `#F3F4F6` | Toast and Undo bar, offline pill |
| `bg.disabled` | `#EDEEF1` | `#2C3035` | Disabled button fill |
| `line.separator` | `#E2E4E9` | `#262A2F` | Hairlines between rows (decorative) |
| `line.border` | `#D5D8DE` | `#33373E` | Card and tile outlines (decorative) |
| `line.strong` | `#848A93` | `#747A84` | Essential boundaries: focused-input outline in High Contrast, unselected checkbox ring on surfaces (≥ 3:1) |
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
| `accent.spark` | `#C8F031` | `#F2FFC2` | The light theme's Charge sheen on the ink fill (4.3; the dark sheen is white), success ring |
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
- Inputs, secondary buttons and the Dock get a 1 pt `line.border` outline.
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
| `player.played` on `player.bg` | 15.96 | 15.96 |

- `line.separator` and `line.border` are decorative. They never carry meaning on their own. (`line.border` on `bg.surface` is 1.43:1 light and 1.52:1 dark; `line.separator` on `bg.surface` is 1.27 and 1.26.)
- Any boundary the user needs in order to identify a control uses `line.strong`, or turns into a fill.
- Every HC pair for text reaches at least 7:1 (AAA). The lowest are light HC `text.tertiary` on `bg.field` (7.03), dark HC `accent.onInverse` on `bg.inverse` (7.04) and dark HC `text.tertiary` on `bg.field` (7.05); `line.strong` on `bg.field` reaches 3.02 in light HC.
- **Field-colored shapes read on every surface under them.** The light `bg.field` sits 4.53 L* (CIE lightness; 1.12:1) below white, and reads clearly there. The dark `bg.field` stands at least 5 L* and 1.15:1 above everything a field-colored control sits on in dark mode, in both dark palettes: `bg.canvas`, `bg.surface` (cards), `bg.elevated` (the solid Dock of Android, Reduce Transparency and Increase Contrast, and sheets: 6.19 L*, 1.18:1) and the web preview's Dock blur (11.14). Above the Dock the dark ramp keeps the light theme's order, one visible step each: `bg.elevated` → `bg.field` → `bg.disabled` → `bg.pressed` (5.11 L* above the field). On iOS the blur and Liquid Glass Docks are system materials over this dark scene; QA checks the field on them on a device (16.4). `src/theme/__tests__/contrast.test.ts` asserts these steps.

#### 3.1.5 Usage rules

1. **Volt on light.** In the light theme, Volt appears only on dark ink: the Charge sheen, the success ring around the ink check disc, the Undo action on `bg.inverse`, and the app icon. It never fills a large area on a light surface, and Volt text never sits on white.
2. **One primary per region.** `accent.fill` marks exactly one action per screen region: the Dock, a sheet footer, or an empty state.
3. **Neutral facts, warm fixes, red for destruction.** These rules apply to errors:
   - Facts about the post or link (not found, protected, no media) use a neutral disc: `bg.field` with a `text.secondary` icon.
   - Conditions the user can fix (offline, rate limited, storage, permission) use `status.warning`.
   - `status.danger` is used only for destructive actions and for transfers that failed mid-way.
4. **Mentions, hashtags and cashtags** in post text use `text.primary`, because they are not tappable. `text.link` is reserved for things that respond to a tap.
5. **Nothing `bg.field` sits on `bg.canvas`.** In the light theme the pair is about 1.03:1, so the shape disappears. A filled shape drawn directly on the canvas uses `bg.surface` with `elevation.e1`, like the cards: the share-row tiles and step discs of the first-run page (6.28) and of the idle teaching block (7.1), the one-time lines (6.17) and secondary buttons (6.4). The Library's grid tiles show `skeleton.base` until their image decodes (6.25, 9.8). `bg.field` stays for shapes on `bg.surface`, `bg.elevated` or the Dock.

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

- Every `Text` gets `maxFontSizeMultiplier` from its role (section 15.2, `type.<role>.maxScale`). `none` means uncapped, so body copy scales with the system all the way.
- Badges drawn over media are capped at 1.4. Their values are always repeated in the parent's accessibility label, and the iOS Large Content Viewer shows them (`accessibilityShowsLargeContentViewer`).
- Containers never have fixed heights. Minimum heights grow with the text: a 56 pt button becomes `max(56, lineHeight × scale + 28)`.
- **iOS Bold Text** (`AccessibilityInfo.isBoldTextEnabled()`) raises every weight by one step (400 → 500 → 600 → 700 → 800 → 900).
- **Reflow thresholds** use `PixelRatio.getFontScale()`:

| Scale | Change |
|---|---|
| ≥ 1.3 | The Dock's side buttons move to their own row under the primary, still 56 tall. The offline pill wraps to two lines. |
| ≥ 1.5 | Media grids become MediaLists. Library grid view becomes list view. Post text shows 6 lines before "more". Stats wrap. The batch progress uses DownloadCard rows (on Save, a DownloadCard under the PostCard, 6.16). |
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

| Surface | iOS 26+ with Liquid Glass | iOS 16.4–18 | Android | Reduce Transparency or Increase Contrast |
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
- **The web preview's tab bar** has no platform symbols, so it draws lucide stand-ins for the Android `md` symbols through the same `Icon`: `arrow-down-to-line`, `gallery-vertical-end` and `settings`, 24 pt (11.14).
- **Forbidden:** lucide `badge-check`, which looks like X's rosette. Also any X-like crossed-strokes glyph, any bird, and X's brand blue (hard rule 4, section 0.2).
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
| Sensitive or restricted | `eye-off` | Withheld in country | `globe-lock` |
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
| About X Video (setting) | `info` | How to save from X (setting) | `circle-help` |
| Clear library files | `file-x-2` | Known problems | `message-square-warning` |
| Post not available (other) | `circle-slash` | Avatar fallback | `user` |
| Video or GIF thumbnail fallback | `film` | Photo thumbnail fallback | `image` |
| Library tab (web preview) | `gallery-vertical-end` | Settings tab (web preview) | `settings` |

Every name above was checked against `node_modules/lucide-react-native/dist/esm/icons` (lucide 1.91). `circle-help` and `file-x-2` are lucide 1.x aliases of `circle-question-mark` and `file-x-corner`; both import names (`CircleHelp`, `FileX2`) are exported. lucide 1.x has no brand icons, so GitHub uses `code-xml`.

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
- **Small phones and large text.** Nothing switches on the screen size. The Dock caption row always stays. The canvas content fits from measured space: the PostCard fit ladder (6.7) with the hero budget (6.9), and the first-run levels (6.28).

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
| first layout | `SplashScreen.hide()` (the existing call in `src/app/_layout.tsx`) after the Save screen's first `onLayout`. iOS fades out over 250 ms (`SplashScreen.setOptions({ fade: true, duration: 250 })`). Android 12+ uses the system exit. |
| first frame | Fully laid out: header, recents (thumbnails from the memory and disk cache), Dock. No spinners, no entrance animation. |
| as decoded | Thumbnails that missed the cache fade in (`transition={{ duration: 150, skipOnCacheHit: 'all' }}`). Cache hits appear instantly. |
| hide + 250 | Clipboard notice (iOS nudge or Android suggestion) expands: height 0 → measured with `spring.smooth`; content fades in 160 after a 60 ms delay. |

- **Cold launch from a share.** `+native-intent` rewrites the URL before the first render, so the first frame is already `resolving` with the skeleton. There is never an idle flash.
- **Warm foreground** (AppState `active` on iOS, `focus` on Android, 11.4). The clipboard is checked again 300 ms after that event, and the notice appears without the 250 ms delay. If the screen is in `done` (at least 2 s old) and a new link is offered, the notice appears; the canvas keeps the done state until the user taps.

#### Input focus and keyboard

| t | What happens |
|---|---|
| 0 | Input outline 0 → 1.5 pt `accent.fill` (`dur.fast`, `ease.standard`). Caret color `accent.fill`. |
| 0 | The Dock rides the keyboard frame for frame inside `DockKeyboardView` (section 14.1). It settles with its bottom edge 8 pt above the keyboard. |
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
├── Base label layer        text.primary on track ("62%"  ……  "14.9 of 24.0 MB")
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
| first bytes | Right label | "Starting…" → "0.4 of 24.0 MB" (cross-fade 120) |
| T0 + 400 | Sheen | A 72 pt band crosses the fill, clipped to it, slanted 14° (`transform: [{ skewX: '-14deg' }]`, so its top edge leads). The band is one horizontal `LinearGradient`. On ink (light): a bright core of `accent.spark` at 80% inside a soft glow at 18%, with alphas `[0, 0.18, 0.8, 0.18, 0]` at `locations` `[0, 0.36, 0.5, 0.64, 1]` (a core about 20 pt wide; 35% alone composites to olive `#4D5C1B` on ink). On volt (dark): white at 0 → 40% → 0 (`[0, 0.5, 1]`), with the same slant. Pass duration `clamp(2400 − 300 × MBps, 900, 2400)` ms (`ease.inOut`), then a 400 ms pause, repeat. Speed is re-read at the start of each pass. |
| ETA stable ≥ 1.5 s | Caption | "2.1 MB/s · 5 s left" (at 14.9 of 24.0 MB). Text swaps with no animation; tabular digits don't jitter. |

**Stall (honest waiting).**

| Trigger | Change |
|---|---|
| No new bytes for 2000 ms | Sheen finishes its pass and stops. Fill opacity 1 → 0.7 (220). Right label → "Waiting for X…" (or "Waiting for connection…" when expo-network reports offline). The caption keeps the byte count: "14.9 of 24.0 MB · waiting". No haptic. |
| Bytes resume | Fill opacity back to 1 (200), labels restore, sheen resumes on the next cycle |

**Phase B: saving.** S = last byte.

| t | Element | Change |
|---|---|---|
| S | Fill | To 100% (130, linear) |
| S | Labels | Fade out (90). "Saving to Photos…" (Android: "Saving to Gallery…") fades in, centered (120, delay 60). |
| S | Cancel × | Opacity 0.4, disabled. A save to Photos can't be canceled. |
| S | Caption | "24.0 MB downloaded" |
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
| D + 200 | One-time line (6.17) | Fades in (160) under the PostCard, in the space the fit ladder kept for it at R (6.7) |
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
| C | Fill | Color → `progress.frozen` (160) and freezes. Left label: "Paused · 62%". |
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
| F | Fill | Color → `progress.frozen` (220). Sheen fades (120). Left label: "Stopped at 62%". |
| F | Notice | Danger or warning notice expands above the input (`spring.smooth`). It includes a 4 pt mini bar showing the bytes kept (section 6.3). |
| F | Haptic | `error`, or `warning` for conditions the user can fix |
| F + 700 | Fill → primary | The frozen Charge cross-fades (160) into the error's primary ("Retry", "Save in 480p", "Open Settings", "Share instead"). The Cancel × becomes a dismiss ×. |

**Offline mid-download** is a pause, not a failure.
- The download task is paused with `pauseAsync()`. The fill turns `progress.frozen`. The right label reads "Waiting for connection…".
- The `warning` notice has the title "You're offline" and the body "Your download continues when you're back" (row 17).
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
| Press and hold, or keyboard focus on its action | Countdown pauses, then resumes from where it stopped. React Native reports no screen-reader focus (6.21). |
| Undo | `tap` haptic. The content cross-fades (120) to "Restored", which holds 1200 ms with no line, then exits. |
| Exit | Opacity → 0 (160, `ease.exit`), translateY 0 → 12. A swipe down or sideways dismisses and commits. |
| Replaced | The old toast exits (120) and commits; as it leaves it takes no touch or screen-reader focus. The new one enters. |

#### OfflineBanner and TransferPill

| Element | Motion |
|---|---|
| OfflineBanner enter | translateY −8 → 0 plus fade (160, `ease.enter`). Content below reflows (`LinearTransition`, `spring.smooth`). |
| Back online | Content cross-fades (120) to `wifi` + "Back online", holds 1500, then exits (fade and −8, 160) |
| TransferPill enter | Fade (160) and scale 0.96 → 1 (`spring.snappy`) |
| TransferPill done | The ring cross-fades (120) into `circle-check` 16 in `status.success`, as every new lead does (6.20); nothing draws. "Saved 2 items" holds 2500, then fades out (160) and the content below reflows. |

#### Player

| Event | Motion |
|---|---|
| Open | Native `fullScreenModal` with `animation: 'fade'`. On mount, the media layer scales 0.92 → 1 over 240 ms (`ease.enter`), with the poster (thumbnail) on the first frame. The chrome fades in (160). The poster fades out over the first video frame (150) on `onFirstFrameRender` (14.3). |
| Chrome visibility | Auto-hides 3 s into playback (fade 220). A tap toggles it (160). Glass buttons hide by animating `glassEffectStyle` to `'none'` while their icons fade. The chrome stays visible while paused, while scrubbing, and whenever a screen reader runs. |
| Swipe down to close | translateY tracks the finger. Scale = 1 − min(0.12, dy / 1500). Background opacity = 1 − min(0.6, dy / 400). Release with dy > 140 or velocityY > 900: continue down (200, `ease.exit`), then `router.back()`. Otherwise spring back (`spring.gentle`). |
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

Read from the `useA11y` store (12.4): `motionReduced` is Reduce Motion or, on iOS, `prefersCrossFadeTransitions()`. Never from Reanimated's `useReducedMotion()`, which is read once and doesn't update. `AppThemeProvider` renders `<ReducedMotionConfig mode={motionReduced ? ReduceMotion.Always : ReduceMotion.Never} />`, so every animation left on the default `ReduceMotion.System` tracks the store live. Fallback animations below pass `reduceMotion: ReduceMotion.Never`, so they still run as short fades instead of jumping.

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

All haptics go through `src/core/haptics.ts` (existing). It honors the Haptics setting, skips web, and maps each semantic word to a platform call. Never call expo-haptics directly from UI code (14.7). The module is complete; this spec doesn't change it. Its words are `tap`, `select`, `toggle`, `detected`, `start`, `success`, `warning` and `error`.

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
- One `toggle` word serves both directions. A switch plays it when it turns on and when it turns off.

**Event map**

| Event | Word |
|---|---|
| Link detected (paste, share, Paste link, valid typed link on Find post) | `detected` |
| Post ready | `select`, unless the post came from the cache (rule below) |
| Save pressed, Undo of a cancel, Retry of a transfer | `start` |
| All items saved (single or batch end), re-download finished | `success` |
| Partial batch, offline (resolve or pause), rate limited, storage full, permission denied | `warning` |
| Transfer failed (`download_failed`, `save_failed`), `x_changed`, `network`, `unknown` | `error` |
| Neutral resolve facts (`not_found`, `unavailable`, `no_media`, `unsupported_x_link`) | none |
| Inline hints (`invalid_link`, `not_x_link`, near-misses), typing or pasting | none |
| Tile toggled, quality row picked, filter changed, select mode entered, full swipe armed, scrub start | `select` |
| Settings toggle, on or off | `toggle` |
| Cancel pressed, Undo pressed (except the Undo of a cancel, which plays `start`), any toast action, Retry on a resolve error, notice × | `tap` |
| Tab change, sheet open and close, native menus | none (system) |
| Delete, Remove file, Clear | `tap` (the Undo bar is the feedback) |

**Never more than one haptic per 150 ms.** The module has no gate; each caller keeps the rule:
- **Post ready from the cache.** The save flow plays `select` at R only when `detected` played 150 ms or more before. A cached post (9.3) is ready in the same frame as the paste, so only `detected` plays.
- **Undo of a cancel** plays `start` alone, never `start` and `tap`.
- **A full swipe** plays `select` when it arms and nothing when it deletes on release.
- `success` and `error` always play.

---

## 6. Components

Each component lists its anatomy, dimensions, states and accessibility. Shared rules, unless a component says otherwise:

| State | Look |
|---|---|
| Pressed | `bg.pressed` background. iOS scales to 0.97 (`spring.press`). Android ripple with `foreground: true`. |
| Focused (keyboard, switch control) | 2 pt `focus.ring` outline with a 2 pt gap, matching the shape's radius |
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
- **Side buttons.** 56 pt circles in `bg.field` (6.5) with a 24 pt icon at stroke 1.75 in `text.primary`: Cancel and Dismiss `x`, Play a filled `play`, Share `share` on iOS and `share-2` on Android. The QualityChip (6.6) uses the same slot.
- **Caption row.** Left-aligned, never centered. Its text starts 14 pt from the Dock's inner edge, in line with the input's leading icon. A caption with an icon (hints, the detected check) puts a 16 pt icon there and starts the text 6 pt after it.
- **Font scale ≥ 1.3.** Side buttons move to a second row, right-aligned under the primary. The Dock grows by 64.
- **Position.** It is the last child of the Save screen's safe-area column, so it rests 12 pt above the tab bar.
- **Keyboard.**
  - The Dock is wrapped in `DockKeyboardView` (section 14.1), built on `useReanimatedKeyboardAnimation()` from react-native-keyboard-controller. `KeyboardStickyView` is not used: it has no clamp.
  - At rest, it measures D, the distance from the Dock's bottom edge to the window's bottom (`measureInWindow` on its untransformed outer view, in `onLayout` and on every window size change).
  - With a keyboard of height K, `translateY = min(0, −K + (D − 8))`: the Dock rides the keyboard frame for frame, settles 8 pt above it, and never drops below its rest position.
  - QA checks the 8 pt gap on both platforms (section 16.4).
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
| 11 | `ready.multi` | — | Same | "4 of 4 selected · ~118 MB". With no size known (photos rarely have one): "1 of 2 selected". From a `/video/2` link: "1 of 4 selected · from your link" | **Save 4 videos · ~118 MB** (label rules in section 10.3) | QualityChip "Best", "Saver" or "Mixed" (only when a video is selected) |
| 12 | `ready.multi`, nothing selected | — | Same | "Tap items to choose what to save" | Disabled **Select items to save** | QualityChip |
| 13 | `ready`, quality "Ask every time" | — | Same | "Pick a quality to save" | **Choose quality** (opens `/quality` in `save` mode) | — |
| 14 | `active.downloading` | — | Empty. Placeholder "Paste the next link" | "2.1 MB/s · 5 s left" | The Charge | Cancel × |
| 15 | `active.downloading`, stalled | — | Same | "14.9 of 24.0 MB · waiting" | The Charge, stalled ("Waiting for X…") | Cancel × |
| 16 | `active.saving` | — | Same | "24.0 MB downloaded" | The Charge: "Saving to Photos…" | Cancel ×, disabled |
| 17 | `active.paused`, offline | `warning` with `wifi-off`: title "You're offline", body "Your download continues when you're back" | Same | "Paused at 62% · 14.9 of 24.0 MB" | The Charge, frozen | Cancel × |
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
  - After a resolve error (row 23): `link` in `text.tertiary`, or `link-2-off` for a link that isn't a post (section 8). The `circle-check` cross-fades to it (120). W8 shows `link`.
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
- When a pasted post is detected, `announce()` (12.2) says "Looks like an X post" on both platforms.
- The clear button is labeled "Clear link". During `resolving` it reads "Cancel".

### 6.3 NoticeRow, ClipboardSuggestion and the paste nudge

One row component with seven variants. It sits at the top of the Dock. (The one-time privacy line looks related but sits on the canvas; it is a separate component, 6.17.)

- **Anatomy.** `[icon 20] [title (callout 600) / optional body (footnote, text.secondary)] [trailing]`.
- **Text colors.** The title is always `text.primary` and the body always `text.secondary`, in every variant. The tone shows only in the container and the icon.
- **Size.** Minimum 44 (title only) or 56 (two lines). Radius 24. Padding 14 left, and 6 right when there's a × (14 otherwise). 10 pt between icon and text.
- **Trailing.** A 36 pt × IconButton (44 hit area), a 16 pt `chevron-right`, or nothing.
- **Mini bar (transfer errors only).** A 4 pt `ProgressBar` along the inner bottom edge, inset 14, showing the bytes kept (for example 62%), in `progress.frozen` on `progress.track`. This is how a failed transfer shows that nothing was lost.

| Variant | Background | Icon | Content | Trailing |
|---|---|---|---|---|
| `nudge` (iOS) | `accent.soft` | `clipboard-paste`, `text.primary` | "Copied a link? Tap Paste to check it." | × "Dismiss": quiet until the clipboard changes |
| `suggestion` (Android) | `bg.field` | `clipboard-paste`, `text.secondary` | Eyebrow "COPIED FROM X" (`micro`, `text.tertiary`) above the middle-truncated link (`footnote` 600, `text.primary`) | × "Not now": remembers the link |
| `dedupe` | `bg.field` | `circle-check`, `text.secondary` | "Already in your Library · Play" | › Opens the Player for that item |
| `success` | `status.successContainer` | `circle-check`, `status.success` | "Saved to Photos · 24 MB" | › when a Library copy exists. The whole row opens Library with `highlight`. |
| `warning` | `status.warningContainer` | Per section 8, `status.warning` | "Saved 3 of 4 · 1 couldn't download" | — |
| `danger` | `status.dangerContainer` | Per section 8, `status.danger` | "Download stopped at 62%" / "The connection to X dropped." | — |
| `info` | `status.infoContainer` | `info`, `status.info` | "Auto-save is on for shared links" (first auto-save only) | × |

**Clipboard rules**

| | iOS | Android |
|---|---|---|
| What the app may check | `Clipboard.hasUrlAsync()` only. It never reads the content, so the paste alert never appears. | `hasStringAsync()` → `getStringAsync()` (first 4000 characters) → `linkFromText()`. Runs 300 ms after Save's first layout, after AppState `focus` while Save is in front, and after the Save tab gains focus (11.4). |
| What it offers | The `nudge` notice, only when a URL is present and not dismissed | The `suggestion` notice, only for an X post link not offered before (the core remembers 50 keys) |
| What a tap does | The system Paste control reads the clipboard with no alert. The text goes through the paste path (auto-resolve). | **Paste link** reuses the text already read, then resolves. Two taps to Save, no auto-resolve, no network before the tap. |
| Dismissal | × holds until the clipboard changes (`addClipboardListener`). From P1, a local Expo module exposing `UIPasteboard.changeCount` makes this exact across launches. | × "Not now" remembers the link (`markOffered`) |
| Setting "Clipboard suggestions" off | No `hasUrlAsync()` calls. The Paste control still works. | No clipboard reads at all. **Paste link** still reads on tap, because the user asked. |
| Disclosure | — | Android 12 and later show a system toast ("X Video pasted from your clipboard") when the app reads a clip another app copied: once per copied clip, not on every check. `hasStringAsync()` shows none (11.4). The Settings footnote says so (section 10.4). |

**Behavior.** A notice appears with height 0 → measured (`spring.smooth`) and its content fades in (160 after a 60 ms delay). It leaves in reverse (`ease.exit`). Only one notice shows at a time, in this priority: `danger` > `warning` > `success` > `dedupe` > `info` > `suggestion` > `nudge`.

**Accessibility**

- A tappable row has `accessibilityRole="button"`, labeled with its title and body. Otherwise it is plain text.
- `success`, `warning` and `danger` notices are announced once through `announce()` (12.2) as "{title}. {body}".
- The × is its own button, labeled "Dismiss suggestion" or "Not now".

### 6.4 Buttons

| Size | Height | Horizontal padding | Label | Icon | Gap | Used in |
|---|---|---|---|---|---|---|
| L | 56 | 20 | `headline` | 20 | 8 | The Dock, sheet footers |
| M | 48 | 18 | `callout` 600 | 20 | 8 | Empty states, ErrorCard, crash screen |
| S | 36 (44 hit area) | 14 | `subhead` 600 | 16 | 6 | Inline actions in cards and rows, the sensitive cover's **Show** (6.9) |

All buttons are pills (`radius.pill`). Width hugs the content, with a minimum of 120 (M) or 88 (S). In the Dock, the primary is flex. Heights grow with font scale (section 3.2).

| Variant | Background | Label | Pressed | Rules |
|---|---|---|---|---|
| Primary | `accent.fill` | `accent.on` | `accent.pressed` | One per region |
| Secondary | `bg.field` (High Contrast adds a 1 pt `line.border` outline). Directly on `bg.canvas`: `bg.surface` with `elevation.e1` (3.1.5). | `text.primary` | `bg.pressed` | Side actions. On media: `rgba(255,255,255,0.18)` with a white label. |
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

- **Avatar.** 40 pt. A circle for people; radius 10 for organizations (`avatarShape: 'square'`). expo-image with a `bg.field` placeholder. Avatars load only from `pbs.twimg.com`; `avatarUrl` is undefined for anything else (`src/engine/media.ts`), and then the monogram of 9.8 shows instead, with nothing requested.
- **Name.** `name` role, one line, then a 16 pt VerificationBadge after a 4 pt gap.
- **Handle and time.** `footnote` in `text.secondary`: "@nasa · 2h". Relative time: "now" (under 1 min), "5m", "2h" (under 24 h), "Mar 3" (this year), "Mar 3, 2024".
- **`•••` menu.** A 44 pt IconButton with `ellipsis` 20, using `MenuView` from `@expo/ui/community/menu`.
  - Items: Open in X, Copy link, Copy text, Share link. iOS shows them in title case ("Open in X", "Copy Link", "Copy Text", "Share Link"), as iOS menus do (10.1).
  - iOS SF Symbols: `arrow.up.right.square`, `link`, `doc.on.doc`, `square.and.arrow.up`.
  - Android items are text-only.
- **Text.**
  - `postText` in `text.primary`, `numberOfLines` from the fit level below (3 at level 1, or 6 at font scale ≥ 1.5), with an inline "more" in `text.primary` 600. Tapping expands it (`LinearTransition`, `spring.smooth`); the canvas may then scroll.
  - **Mentions, hashtags, cashtags and links render in `text.primary`, like the rest of the text.** Nothing in the post text is tappable: nothing should pull the user away from saving.
  - If there is no text, the block and its gap disappear.
- **Quoted-source chip.** Height 28, radius 14, `bg.field`. `quote` 14 plus "Video from @handle's quoted post" (`footnote`, `text.secondary`). Shown when `post.mediaSource` is set. For GIFs it says "GIF", and for photos "Photo".
- **Stats row.**
  - Shows likes, replies and the absolute date: `numeric.m` in `text.tertiary`, with 14 pt icons, 12 pt apart.
  - The date shows only while the header's time is relative ("now", "5m", "2h"), which doesn't name the day. From 24 h old the header shows the date itself ("@SpaceX · Dec 7, 2023"), so the row leaves it out and the date never shows twice (`statsShowDate`).
  - Never shows reposts or views, even when present.
  - A missing value is omitted. If no stats are available, only the date shows, while it shows at all. With nothing left, the row and its gap disappear, and the fit ladder counts no stats row.
  - The row wraps at font scale ≥ 1.5.
- **Gaps.** Padding 12. Header 40, then 10 to the text, 10 from the text to the media, 10 from the media to the stats row, then 12. Optional rows ("Replying to", the quoted-source chip) add their height plus 8.
  - The 12 is measured from the card's outer edge in every theme. Dark mode's e1 is a 1 pt edge (3.5), which takes layout room, so the padding inside it is 11 (`cardInset`). The chrome below, the first-frame media width and the skeleton (6.23) are then the same in light and dark.
- **Fit ladder.** The card, the done state's notice and its one-time line must fit the canvas without scrolling. The level is chosen once per post at R (ready, 4.3), with the Dock at its `ready` height. It stays through `active` and `done`, so nothing reflows when notices come and go.
  - V = the canvas viewport height (the `ScrollView`'s `onLayout`). The canvas pads 8 on top and 16 at the bottom (7.1).
  - Reserve R0 = 64 when this save will show no one-time line (the tallest `done` or `partial` notice: 226 − 162). Otherwise 52 (a one-line success notice) + 12 + the line's height (6.17): 108 with the privacy line, 124 with the tip.
  - Budget B = V − 24 − R0. Chrome = the card's height without the media, at the level being tried.
  - Take the first level where B − chrome ≥ 190 (the hero's minimum, 6.9):
    1. Text at 3 lines (6 at font scale ≥ 1.5), "Replying to", quoted-source chip, stats row. Chrome 175 at font scale 1.0 for a post with text and stats.
    2. Text at 2 lines, everything else as level 1. Chrome 154.
    3. Text at 1 line. "Replying to" and the stats row hide; the quoted-source chip stays. Chrome 105.
    4. Level 3, and the canvas scrolls; the hero takes 190.
  - Reference phone (393 × 852, V = 492): a later save has B = 404, so level 1 with a hero up to 229. A first save from a share has B = 360: level 2, hero up to 206. A first save from a paste has B = 344: level 2, hero 190.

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
- **Height.** The natural height is width / aspectRatio. Displayed height = `clamp(natural, 190, heroMax)`, where `heroMax = clamp(B − chrome, 190, 420)` with B and chrome from the PostCard fit ladder (6.7). The card, the done notice and the one-time line then fit the canvas without scrolling.
- **Fit.**
  - If the natural height falls between 190 and heroMax, use `contentFit="cover"` at the exact aspect ratio.
  - Otherwise use `contentFit="contain"` over a backdrop: the same image with `blurRadius={24}`, scaled 1.2, under `media.transfer`.
- **Image settings:**
  - `source`: `thumbnail.large` (falls back to medium).
  - `placeholder`: `thumbnail.small`, with `placeholderContentFit` equal to the image's `contentFit`, so nothing jumps when the full image replaces it.
  - Thumbnails load only from `video.twimg.com` and `pbs.twimg.com`; the engine leaves a thumbnail empty (`''`) when X gave none there. An empty `source` or `placeholder` is left out, never passed to expo-image. With all three empty, the hero is `bg.field` at its usual height with the centered `film` or `image` 28 in `text.tertiary` (9.8), and the blurred backdrop is skipped.
  - `transition={{ duration: 150, skipOnCacheHit: 'all' }}`, `cachePolicy="memory-disk"`, `priority="high"`, `recyclingKey={media.key}`.
- **Overlays.** All sit over `media.gradient`.
  - **Type badge** (bottom-left, inset 10): height 22, radius 6, `media.badge`, padding 6.
    - Video: filled `play` 12 plus "1:27" (`numeric.s`, white).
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
  - `accessibilityRole="image"`, labeled "Video, 1 minute 27 seconds", "GIF" or "Photo". ", saved" is appended after a save.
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
| Downloading | `media.transfer`, a 36 pt ProgressRing (white on `rgba(255,255,255,0.35)`) with "62%" inside (`numeric.s`) | — |
| Paused | Same ring, static, with `pause` 14 in the center | — |
| Saved | The ring becomes a 28 pt `accent.fill` disc with a check (`spring.pop`). The overlay fades after 600 ms, leaving a 20 pt check disc at top-right. | — |
| Failed | `media.transfer`, a 28 pt `status.danger` disc with `rotate-ccw` 16 | Tap retries this item |

**Accessibility**

- `accessibilityRole="checkbox"`, `accessibilityState={{ checked }}`.
- Label "Video 2 of 4, 31 seconds" ("GIF 3 of 4", "Photo 4 of 4").
- Unavailable tiles read "Video 2 of 4, unavailable" and are disabled.
- During a transfer the value is "62 percent" or "Saved".

### 6.13 MediaList (large text and screen readers)

- Replaces the MediaGrid at font scale ≥ 1.5 or while a screen reader is on. Also used in the Transfers sheet.
- Rows are at least 64 pt tall:
  - a 56 pt thumbnail (radius 10) with its badge;
  - the label "Video 1 · 1:27" (`callout` 600);
  - the line "1080p · ~24 MB" (`numeric.m`, `text.secondary`);
  - a 26 pt checkbox at the trailing edge.
- The whole row toggles. During a transfer, a 20 pt ring sits at the trailing edge.
- Accessibility matches MediaTile.

### 6.14 QualityPicker (`/quality` sheet)

**Picking a row only selects.** It never starts a save. Saving happens only through a Save button: the Dock's, or the sheet footer's in `save` mode.

**Single video** (`scope=post`):

```
                     ───── (grabber, iOS)
 Quality                                                     title3
 Video · 1:27                                                footnote, text.secondary
 ──────────────────────────────────────────────────────────
 1080p  [BEST]                               ~24 MB          row ≥ 60
 1920 × 1080 · 2.2 Mbps
 ──────────────────────────────────────────────────────────
 720p                                        ~12 MB     ✓
 1280 × 720 · 1.1 Mbps
 ──────────────────────────────────────────────────────────
 480p   [DATA SAVER]                          ~6 MB
 854 × 480 · 550 kbps
 ──────────────────────────────────────────────────────────
 320p                                         ~3 MB
 568 × 320 · 280 kbps

 Sizes are estimates.                                        footnote, text.tertiary
 ╭───────────────── Save video · 12 MB ─────────────────╮   L primary, only in `save` mode
```

**Multi-video post** (`scope=batch`, two or more videos selected):

```
 Quality                                                     title3
 3 videos selected                                           footnote
 ╭ SegmentedControl: [ Best | Data saver ] ───────────────╮  applies to every video
 1 video set separately                                      footnote, only when overrides exist

 VIDEO 1 · 1:27   (thumb 40)                                 section header
 1080p [BEST] ~24 MB ✓  ·  720p ~12 MB  ·  480p [DATA SAVER] ~6 MB …
 VIDEO 2 · 0:31   (thumb 40)
 720p [BEST] ~4.3 MB  ·  480p [DATA SAVER] ~2.1 MB ✓ …
```

- **Rows.**
  - Minimum height 60. The label uses `headline` with tabular figures.
  - The tag is 20 tall, radius 6, horizontal padding 6, `micro` text in `accent.text` on `accent.soft`. "BEST" marks the first variant. "DATA SAVER" marks the largest variant whose short side is ≤ 480.
  - The size uses `numeric.m` in `text.secondary`, with "~" when estimated.
  - The second line uses `caption` in `text.tertiary`: "1920 × 1080 · 2.2 Mbps".
  - The selected row has a trailing `check` 20 in `accent.text`. Rows sit directly on the sheet, with hairlines inset 16.
- **Picking.** A tap moves the check (cross-fade 120) with the `select` haptic.
  - In `pick` mode (opened from the QualityChip or by long-pressing Save), the sheet closes 200 ms later. The Dock's label and chip update, for example to "Save video · 12 MB" and "720p".
  - In `save` mode ("Ask every time", or Save on a batch while the default is "Ask every time"), the sheet stays open. A footer L primary shows the live label, and tapping it closes the sheet and starts the Charge.
- **Batch control.** The SegmentedControl from `@expo/ui/community/segmented-control` applies Best or Data saver to every video, and each section's check updates. Choosing a row inside a section overrides that video only. Then the line "1 video set separately" appears, and the QualityChip reads "Mixed". The control keeps showing the last value applied to all.
- **Defaults.** The `settings.quality` preference (Best or Data saver) is preselected. "Ask every time" preselects Best.
- **No picker** for GIFs and photos: they have a single file.
- **Large text** (scale ≥ 1.5): the size moves under the label.
- **Accessibility.**
  - Each row is a radio button: `accessibilityRole="radio"`, `accessibilityState={{ checked }}`. Label: "1080p, best, about 24 megabytes".
  - Sections are headers.
  - The footer Save reads like the Dock primary.

### 6.15 Progress

**The Charge** (the Dock primary while active): construction and choreography are in section 4.3.
- **Labels:**
  - Left: "62%" (`numeric.l`).
  - Right: "14.9 of 24.0 MB" (`numeric.m`). For batches: "2 of 4 saved".
  - Saving: "Saving to Photos…" centered (`headline`).
  - Stalled: right label "Waiting for X…".
  - Paused by Cancel (the Undo window, 9.6): left "Paused · 62%", right label hidden.
  - Paused offline (row 17): left "62%", right "Waiting for connection…".
  - Failed: left "Stopped at 62%".
  - Horizontal padding 20.
- **Accessibility.**
  - `accessibilityRole="progressbar"`, label "Downloading video" (or "Saving 4 items").
  - `accessibilityValue={{ min: 0, max: 100, now: 62, text: '62 percent, 14.9 of 24 megabytes' }}`.
  - Milestone announcements are in section 12.5.

**ProgressBar (thin).**
- Height 4, radius 2, `progress.track` with an `accent.fill` fill.
- The fill is transform-only: a full-width bar translated by −(1 − p) × W inside a clipped track.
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

Number formats are in section 9.4.

### 6.16 DownloadCard (multi-item transfer)

Used in the Transfers sheet. On the Save canvas it is used for batches when font scale ≥ 1.5 or a screen reader is on:

- It shows for a post of two or more items, from Save on and on the kept done post (4.3). It sits 12 pt below the PostCard, at the card's width, and the one-time line (6.17) follows it.
- The PostCard's list rows (6.13) then leave the transfer out: no ring, saved check or retry disc, and no `a11y.tile.percent` or `a11y.tile.saved` value. Nothing is shown or read twice.
- There is no × "Cancel all", because the Dock has Cancel. A failed row's **Retry** retries that item alone through the Save flow, as a failed tile does (6.12, 8.8).
- A sensitive post's row thumbnails show their type glyph, because the PostCard keeps the media covered (6.9).

```
╭─ radius 20 · bg.surface · padding 12 · e1 ──────────────────────╮
│ (av 24) @nasa · 4 items                             46%    (×)  │ 24
│ ▓▓▓▓▓▓▓▓▓▓▓▓▓▓░░░░░░░░░░░░░░░░░░░░░░  ProgressBar 4, gap 8      │
│ [thumb 40] Video 1 · 1080p                     {check} Saved    │ 52
│ [thumb 40] Video 2 · 720p                      2.6 of 4.3 MB    │ 52
│ [thumb 40] GIF                                {clock} Waiting   │ 52
│ [thumb 40] Photo                            Failed · [Retry]    │ 52
╰─────────────────────────────────────────────────────────────────╯
```

- **Header.** 24 pt avatar, "@nasa · 4 items" (`callout` 600), and the overall percentage (`numeric.m`, `text.secondary`). In the Transfers sheet only: a 36 pt × "Cancel all".
- **Rows.** 52 pt tall. A 40 pt thumbnail (radius 8) carries a 20 pt ring while downloading. Label: `callout` 500. Trailing status (`numeric.m`):

| Row state | Trailing |
|---|---|
| Waiting | `clock` 14 + "Waiting" (`text.tertiary`) |
| Downloading | "2.6 of 4.3 MB" (`text.secondary`) |
| Stalled | "Waiting for X…" (`text.secondary`) |
| Paused | `pause` 14 + "Paused" |
| Saving | "Saving…" |
| Saved | `circle-check` 16 (`status.success`) + "Saved" |
| Failed | "Failed" (`status.danger`) + S tertiary **Retry** |
| Canceled | "Canceled" (`text.tertiary`) |
| Unavailable | "Unavailable" (`text.tertiary`) |
| Ready to save (relaunch) | S tertiary **Save** |
| Interrupted (relaunch) | "Interrupted" + S tertiary **Download again** |

- **Accessibility.**
  - The header reads "Saving 4 items from at nasa, 46 percent".
  - Rows read "Video 2, 2.6 of 4.3 megabytes".
  - Retry buttons are labeled "Retry photo 4".

### 6.17 SuccessState

The `done` composite:
- **Dock:** rows 18–22 of the contract (6.1).
- **Hero:** the "Saved" badge. In grids, each saved tile keeps a 20 pt check disc; failed tiles keep their retry disc.
- **One-time lines on the canvas** under the PostCard. Each is shown once ever (the settings flags `shownSharePrivacyLine` and `shownPasteTip`, 14.5), and never both in the same session. They share one layout, `OneTimeLine`:
  - 12 pt below the PostCard, at the card's width. `bg.surface` with `elevation.e1` (3.1.5), radius 20, padding 12 vertical and 14 horizontal, minimum height 44.
  - A 16 pt icon, a 10 pt gap, then `footnote` text in `text.secondary`, at most 2 lines. An optional S tertiary button sits at the trailing edge, centered vertically.
  - It appears with the success notice at D + 200 (fade 160, 4.3). The PostCard left room for it at R (6.7), so nothing moves or scrolls.

| Line | Shown after | Icon | Text | Trailing | Height (393 pt wide, scale 1.0) |
|---|---|---|---|---|---|
| Privacy | The first save from a share (`via=share`, 11.9) | `shield-check`, `status.success` | `privacy.savedPrivately`: "Saved privately. No account, no tracking." | — | 44 (one line) |
| Tip | The first save from a paste, a typed link or a deep link | `share` (iOS) or `share-2` (Android), `text.secondary` | `save.tip.text`: "Next time, share straight from X. It's one tap." | S tertiary `save.tip.action` **Show me**, opens `/share-help` | 60 (two lines) |

- **Variants:** no copy kept, Library only, Android share session (**Back to X**), another save still running, partial (6.1 rows 19–22 and 25).
- **Accessibility.**
  - "Saved to Photos" is announced at D + 180.
  - Focus stays on the Dock primary, which now reads "Save another".

### 6.18 ErrorCard (all variants)

| Variant | Where | Used for |
|---|---|---|
| A. Canvas card | Save canvas, in place of the PostCard | Every resolve error, and shared text without a usable link |
| B. Dock notice | NoticeRow `warning` / `danger`, with the mini bar | Transfer errors, partial batches, offline pauses |
| C. Inline hint | The caption row, with a 16 pt icon | `invalid_link`, `not_x_link`, near-misses, `unsupported_x_link` when typed or pasted |
| D. Toast | Undo bar without Undo (or with one action) | Non-blocking failures in Library and Player, e.g. "Couldn't save to Photos" with **Share instead** |
| E. Full screen | Error boundaries | Crashes (section 7.7) |

**A. Canvas card**

```
╭─ radius 26 · padding 20 · bg.surface · e1 ──────────────────────╮
│ ╭──────╮                                                       │
│ │ {28} │  disc 56 (tone: neutral / warning)                    │
│ ╰──────╯                                                       │ 16
│ These posts are protected                                      │ title3, header
│ The author limits who can see their posts, so X Video          │ body, text.secondary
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
- **Title** `title3`, with `accessibilityRole="header"`. **Body** `body` in `text.secondary`. Both left-aligned.
- **"From X" block.** Only when the cleaned tombstone text adds information (section 8.3). Label "FROM X" (`micro`, `text.tertiary`), then the cleaned text in quotes (`postText`, `text.primary`).
- **No-media mini preview** (`no_media`): when the post resolved but has no media, a compact author row (avatar 24, name, handle) and the first two lines of text appear above the title. The user can see which post it was.
- **Secondary action.** An in-card tertiary button. **The primary action is always in the Dock.**
- **Accessibility.** The card is announced once through `announce()` (12.2) when it appears, as "{title}. {body}". The title is a heading.

**B. Dock notice.** Section 6.3: `warning` and `danger` variants with the bytes-kept mini bar. The Dock primary becomes the recovery action.

**C. Inline hint.** The caption row: a 16 pt icon in `text.secondary` and `footnote` text in `text.secondary`. No tone color, no haptic. Announced through `announce()` (12.2).

### 6.19 Sheet chrome

- **Background** `bg.elevated` on Android, on iOS 16.4–18, and wherever the glass gate of 3.6 is off. On iOS 26 and later with the gate on, the sheet's root view is `transparent`, so the system Liquid Glass sheet shows and rows sit directly on it. Content padding 16. Maximum content width 560.
- **iOS 26 presentation.** System-drawn. At `fitToContents` and the 0.5 detent the sheet floats inside the screen edges with the system's corner radius; at the full detent it runs edge to edge. X Video doesn't set `sheetCornerRadius` there (2.2). Mockups draw the floating sheet 8 pt in from the sides and the bottom, with corners that match the display's.
- **Title row.** 56 pt: `title3` on the left, with an optional subtitle (`footnote`, `text.secondary`) below.
  - iOS: no close button. The grabber and a swipe close the sheet. A sheet expanded to full height gets a 44 pt × on the right, labeled `a11y.sheet.close` ("Close").
  - Android: always a 44 pt × on the right, labeled the same, because formSheets have no native header.
- **Bottom padding:** safe-area inset + 16.
- **Footer button:** L primary, full width, 16 from the edges.

### 6.20 TransferPill

Tracks transfers that aren't on screen: the user pasted a new link mid-download, or moved to another tab.

- **Pill.** Height 40, radius 20. Light: `bg.surface` with e2. Dark: `bg.elevated` with a `line.highlight` border. Padding 12.
- **Placement.** At the top of the Save canvas, the Library list and Settings. Where iOS 26's bottom accessory carries it (Liquid Glass, 2.3), Library and Settings draw none. Maximum width 560 − 32.
- **Content.** A 20 pt ProgressRing, "Saving 2 items · 46%" (`footnote` 600, tabular), and `chevron-right` 16 (`text.tertiary`). A tap opens `/transfers`.

| State | Content |
|---|---|
| Active, one item | Ring + "Saving video · 62%" |
| Active, several | Ring + "Saving 3 items · 46%" |
| Offline | `wifi-off` 16 + "Waiting for connection · 46%" |
| Paused (relaunch, Android) | `pause` 16 + "Paused · Resume" (the tap resumes) |
| Ready to save (a finished download wasn't saved yet: iOS finished it in the background, or the process stopped while saving, 9.7) | `image-down` 16 + "1 download ready · Save" (the tap saves) |
| Interrupted (relaunch, 9.7) | `circle-alert` 16 (`text.secondary`, because nothing failed) + "1 save interrupted · Review" (the tap opens `/transfers`) |
| Done | `circle-check` (`status.success`) + "Saved 2 items". Hides after 2500 ms (10000 ms while a screen reader is on, 12.4). |
| Failed | `circle-alert` (`status.danger`) + "1 save failed · Review". Stays until tapped or retried. |

- **Steady figures.** The count is every item of the running batches, those already saved or failed included (held and cancelled ones aren't), so it doesn't shrink as items finish. The percentage never moves backward while the same batches run: m1007 must not go from "Saving 4 items · 93%" to "Saving 2 items · 0%". Only a batch starting or ending beside another changes them.
- **Done once.** A batch whose done state the Save screen showed gets no Done pill: after **Save another**, the pill doesn't say "Saved video" for 2.5 s.
- **Accessory variant** (iOS 26 `NativeTabs.BottomAccessory`). Same content, stateless.
  - `regular` placement: ring + label + chevron.
  - `inline` placement: ring + "46%".
- **Accessibility.** Button "Transfers: saving 3 items, 46 percent. Opens transfers."

### 6.21 Toast and Undo bar

```
╭─ radius 20 · bg.inverse · min 52 · padding 16 / 14 · e2 ────────╮
│ {trash-2}  Deleted 3 items                              Undo   │
│ ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━──────────── │  2 pt countdown
╰─────────────────────────────────────────────────────────────────╯
```

- **Position.**
  - Save: 12 pt above the Dock.
  - Library select mode: 12 pt above the action bar or toolbar.
  - Elsewhere: 12 pt above the tab bar.
  - Margins 16, maximum width 560. Never glass.
- **Content.**
  - An optional 20 pt icon in `text.onInverse`.
  - The message: `callout` 500 in `text.onInverse`, up to 2 lines.
  - The action: `callout` 600 in `accent.onInverse`, at least 44 × 44, padding 12.
- **Countdown line.** 2 pt tall, radius 1, inset 16 from the bottom corners, `accent.onInverse`. It drains right to left over the duration.
- **Durations.**
  - 5000 ms for single actions.
  - 8000 for bulk actions, batch cancels, Clear finished (7.9), Clear library files and Clear history.
  - 10000 while a screen reader is on.
  - 2500 for toasts without an action (no line).
  - On Android, pass every duration through `AccessibilityInfo.getRecommendedTimeoutMillis()`, so the system "Time to take action" setting is honored.
- **Deferred commit.**
  - The destructive work runs when the toast expires, is replaced by another toast, or the app goes to the background (AppState `background`).
  - Undo restores the previous state exactly. Until commit, nothing is deleted on disk.
- **Behavior.**
  - Press-and-hold pauses the countdown.
  - A swipe down or sideways dismisses and commits.
  - Only one toast shows at a time.
  - One clock. A window with an Undo bar, such as the Save screen's cancel (9.6), runs on the toast's countdown, so holding the bar holds the window too, and the window closes when the toast commits.
- **Accessibility.**
  - Announced through `announce()` (12.2): "{message}. Undo available." (`a11y.toast.undoAvailable`) when it has Undo, otherwise its text.
  - The toast sits last in the focus order. Its timer pauses while its action has keyboard focus. React Native 0.88 reports no screen-reader focus, so VoiceOver and TalkBack focus can't pause it: the 10000 ms screen-reader duration (and Android's "Time to take action") stands in.
  - Actions are labeled "Undo delete", "Undo cancel" and so on.

### 6.22 OfflineBanner

- **Pill.** Height 32, radius 16, `bg.inverse`, padding 12. It sits in the flow at the top of the Save canvas or the Library list, centered, never floating. Maximum width 560 − 32.
- **Content.** `wifi-off` 16 (`text.onInverse`), "You're offline" (`footnote` 600, `text.onInverse`), then " · Saves continue when you're back" (`footnote`, `text.onInverseSecondary`). At font scale ≥ 1.3 the second part wraps and the pill grows.
- **Reconnected.** `wifi` 16 in `#5FD37A` (light theme: 8.72:1 on the inverse ink) or `#237A3B` (dark theme: 4.87:1 on the inverse light), plus "Back online". Holds 1500 ms.
- **Trigger.** `useIsOffline()` from `src/core/network.ts`. It is shown only on screens that need the network (Save, Library while re-downloading); the Player for local files never shows it.
- **One offline message per screen.** On Save it hides while the offline ErrorCard (8.2) or the offline pause notice (row 17) shows, and returns when they leave if the phone is still offline (8.1).
- **Accessibility.** Announced through `announce()` (12.2) on each change, only while the banner itself is visible: "You're offline. Saves continue when you're back." / "Back online."

### 6.23 Skeletons

**PostCard skeleton.** Same frame as the PostCard: radius 26, padding 12, `bg.surface`.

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
- **Library row skeleton.** A 56 pt thumbnail (radius 10) plus bars of 120 × 14, 200 × 12 and 96 × 10. Six rows. Shown only if hydration takes longer than 300 ms.
- **Accessibility.** The container is "Loading post" with `aria-busy`. Children are hidden from screen readers (`aria-hidden`). On the web the label is a `WebLabel` (12.1 rule 10).

### 6.24 EmptyState

- **Layout.** A centered column, maximum width 320, padding 24: illustration 120 × 120 → 20 → title (`title2`, centered) → 8 → body (`body`, `text.secondary`, centered) → 24 → actions (an M secondary button and an optional tertiary link).
- **Library illustration.** Three stacked cards, 88 × 64 each, radius 12, `skeleton.base` fill with a 1 pt `line.border`. Each is offset 8 pt down and right from the one behind. The front card carries the Drop mark at 28 pt in `text.primary`.

| Variant | Title | Body | Actions |
|---|---|---|---|
| Library, empty | "Nothing saved yet" | "Videos, GIFs and photos you save from X show up here." Then two numbered steps in `footnote`: "Share a post from X to X Video" and "Or copy its link and tap Paste" (Android: "Or copy its link and tap Paste link"). | **How to save from X** (secondary, opens `/share-help`), **Go to Save** (tertiary) |
| Library, filter empty | "No GIFs yet" (adapts to the filter) | "GIFs you save show up here." | **Show all** (tertiary) |
| Library, no search results | "No matches for “{query}”" | "Search looks at names, handles and post text." | — |
| Transfers, empty | "No transfers right now" | "Saves in progress show up here." | — |
| Library, couldn't open (8.9) | "Couldn't open your Library" | "Your saved files are still on this phone. Try again, or restart X Video." | **Try again** (secondary). `circle-alert` 40 in `text.secondary` replaces the illustration. |
| Library, needs a newer X Video (8.9) | "Your Library needs a newer X Video" | "A newer version of X Video saved it, and it's safe on this phone. Until you update, new saves stay in the Library only until X Video closes." | **Check for updates** (secondary). Same icon. |

### 6.25 Library header, filters and LibraryItem

**Header**

| Element | iOS | Android |
|---|---|---|
| Title | `<Stack.Title large>Library</Stack.Title>`, `headerLargeTitleEnabled` | Native header title "Library" |
| Search | `headerSearchBarOptions`: placeholder "Search by name or text", `hideWhenScrolling: true`, `placement: 'stacked'`, so the field stays under the large title on every iOS version and never moves into a toolbar. The system draws it; mockups show a 52 pt row with a 36 pt field. | `headerSearchBarOptions`, same placeholder. A `search` action in the native header; a tap expands the field across the header, so the list doesn't move. |
| View toggle | `Stack.Toolbar placement="right"` with `Stack.Toolbar.Button icon="square.grid.2x2"` / `"list.bullet"` | `headerRight`: 44 pt IconButton, `layout-grid` / `list` |
| Select | `Stack.Toolbar.Button` labeled "Select" | `headerRight`: IconButton `list-checks` |
| Select mode | Left "Select All" / "Deselect All", right "Done". A bottom `Stack.Toolbar` (inside the page component) with Share (`square.and.arrow.up`, only with exactly 1 selected), Save to Photos (`square.and.arrow.down`), Remove Files (`xmark.bin`), Delete (`trash`). The tab bar hides (`NativeTabs` `hidden`). | Title "{n} selected", left ×, right "Select all". The tab bar hides (`NativeTabs` `hidden`) and a 64 dp action bar appears (`bg.surface`, top hairline) with icon-over-label buttons: Share (`share-2`), Save (`image-down`), Remove files (`file-x-2`), Delete (`trash-2`, `status.danger`). |

- **Filter.** `SegmentedControl` from `@expo/ui/community/segmented-control` below the header: "All · Videos · GIFs · Photos", full width minus margins. The control keeps its native height (no height in its style); its row adds 8 above and 8 below. Mockups draw the control 32 pt tall on iOS and 40 dp on Android (Material 3 segmented buttons), so the row is 48 or 56. Hidden while the Library is empty. Changing it fires the `select` haptic.
- **Rows sit on `bg.surface`,** full bleed with no card, separated by `line.separator` hairlines inset 84. Section headers and the filter row sit on `bg.canvas`, so each day reads as a white run of rows. The grid view's tiles sit directly on `bg.canvas` with 2 pt gaps.
- **Summary line.** `footnote` in `text.tertiary` under the filter: "128 items · 3.4 GB on this phone". When every file has been removed: "128 items · no files on this phone".
- **Section headers.** "Today", "Yesterday", "Earlier this week", "December 2026". `footnote` 600 in `text.secondary`, height 32, `bg.canvas`, sticky on iOS.
- **Bulk Share** works only with exactly one item, because `expo-sharing` shares one file at a time.
- **Scroll to top.**
  - The list must be the screen's first child; if it's wrapped, the wrapper sets `collapsable={false}`.
  - Use `FlatList` with `windowSize={7}`, `removeClippedSubviews` at React Native's platform default, and `getItemLayout` fed by measured row heights (14.2).
  - Because native tabs support scroll-to-top only partially with `FlatList`, set `disableTransparentOnScrollEdge` on the Library trigger.
  - Re-tapping the tab (11.2): Android calls `scrollToOffset({ offset: 0, animated: true })` from the re-tap bus. iOS leaves it to the native effect, which also restores the large title and the search field, and calls the same `scrollToOffset` only as a fallback when the list is still scrolled 400 ms after the re-tap.

**List row (78 pt)**

```
│ ╭────────╮  NASA · 2h                                    {circle-check} │
│ │ thumb  │  Liftoff! Watch the full launch from pad 39A, includi…     │
│ │   1:27 │  Video · 1080p · 24 MB                                      │
│ ╰────────╯                                                             │
├──────────── separator, inset 84 ────────────────────────────────────────┤
```

- **Padding:** 16 horizontal, 11 vertical.
- **Thumbnail:** 56 × 56, radius 10, cover, `cachePolicy="memory-disk"`, `recyclingKey={item.id}`, `transition={{ duration: 150, skipOnCacheHit: 'all' }}`. Badge inside at bottom-right: height 16, radius 4, `media.badge`, `numeric.s`, reading "1:27" or "GIF". No badge for photos.
- **Line 1:** author name (`callout` 600, one line) + " · 2h" (`footnote`, `text.tertiary`). Trailing: `circle-check` 14 in `status.success` when the file is in Photos.
- **Line 2:** snippet (`footnote`, `text.secondary`), 1 line (2 at font scale ≥ 1.5).
- **Line 3:** meta (`caption`, `text.tertiary`, tabular): "Video · 1080p · 24 MB", plus " · 2 of 4" for multi-media posts.

| State | Look |
|---|---|
| Pressed | `bg.pressed` |
| Highlighted (from the done notice) | `accent.soft` flash (section 4.3) |
| Select mode | A 24 pt checkbox (6.29) slides in at the leading edge; content shifts 36 pt |
| File removed | Thumbnail under `overlay.tileVeil` with `cloud-download` 20 (`text.primary`) centered. Line 3: "File removed · ", then "Tap to download again" in `text.link`. |
| Re-downloading | 28 pt ring over the thumbnail. Line 3: "Downloading… 62%" |
| Re-download failed | Line 3: `circle-alert` 14 + "Couldn't download · Tap to retry" in `status.danger` |
| Pending delete (Undo window) | Removed from the list (it returns on Undo) |
| Swipe revealed | 72 pt Delete action on the trailing edge: `status.danger` background, `trash-2` 20 above "Delete" (`caption` 600, `status.onDanger`) |

**Interactions**

- **Tap** opens the Player, or starts a re-download if the file was removed.
- **Long-press, iOS:** `Link` with `Link.Trigger` (the row), `Link.Preview` (a poster preview 16:9 or the item's aspect ratio, `useIsPreview()` shows the still image, never a video) and `Link.Menu`:
  - Play (`play`)
  - Share (`square.and.arrow.up`)
  - Save to Photos Again (`square.and.arrow.down`)
  - Open Post in X (`arrow.up.right.square`)
  - Copy Link (`link`)
  - Details (`info.circle`)
  - Remove File (`xmark.bin`)
  - Delete (`trash`, `destructive`)
  - The `Pressable` sets `borderRadius: 0`, matching the row.
- **Long-press, Android:** enters select mode with this row selected. A trailing `ellipsis` IconButton (48 dp) on every row opens `MenuView` with the same actions as text.
- Actions that need the file (Play, Share, Save to Photos Again) are hidden when the file is gone.
- **Swipe** deletes on both platforms (`ReanimatedSwipeable`, section 4.3).

**Accessibility**

- Each row is one element. Label: "Video, 1 minute 27 seconds, by NASA, 2 hours ago. Liftoff! Watch the full launch… 24 megabytes, saved to Photos." Hint: "Opens the player".
- `accessibilityActions`: activate (Play), Share, Save to Photos again, Copy link, Open post in X, Remove file, Delete.

**Compact row (recents on Save, 64 pt).** A 48 pt thumbnail (radius 10). Line 1: author + time. Line 2: meta. No snippet. The rows sit in a `bg.surface` card (radius 20, e1) with separators inset 76. The card shows at most 5 rows plus a "See all in Library" tertiary row.

**Grid tile.**
- Square, cover, 2 pt gaps. Until the image decodes, the tile shows `skeleton.base`, because it sits on the canvas (3.1.5).
- A type or duration badge sits at bottom-left (height 16, radius 4). Nothing else overlays the image.
- File removed: veil plus a centered `cloud-download` 20.
- Select mode: a 24 pt checkbox at top-right, inset 6.
- Pressed: scale 0.97 (iOS) or ripple.
- Accessibility is the same as the row.

### 6.26 Player chrome

```
┌──────────────────────────────────────────────────────┐  player.bg
│ (×)            NASA · 2h          (vol) (pip) (•••)  │  44 pt buttons, safe top + 8
│                                                      │
│                        VIDEO                         │
│                      ( ▶ 64 )                        │  center play / pause
│                                                      │
│ 0:42 ━━━━━━━━━━━━━━━━━━━●────────────────────── 1:27 │  scrubber, 44 tall
│   {share}    {image-down}   {arrow-up-right}  {trash-2} │  toolbar, safe bottom + 8
└──────────────────────────────────────────────────────┘
```

- **VideoView setup.**
  - `nativeControls={false}`, `contentFit="contain"`, `allowsPictureInPicture`, `startsPictureInPictureAutomatically={false}`. Android: `surfaceType="surfaceView"`.
  - The player comes from `openPlayer(source, setup)` in `src/features/player/player-session.ts` (14.3), never from `useVideoPlayer`, whose release on unmount would end a PiP window. `setup` is `p => { p.loop = isGif; p.muted = isGif; p.timeUpdateEventInterval = 0.25; p.allowsExternalPlayback = true; p.play(); }`.
  - This needs `supportsPictureInPicture: true` in the expo-video config plugin (section 14.3).
- **Top bar.** Close × (44, glass or disc). Title "NASA" (`callout` 600, `player.text`) + " · 2h" (`player.textSecondary`), one line. On the right:
  - Mute: `volume-2` / `volume-x`.
  - Picture in picture: `picture-in-picture-2`, shown when `isPictureInPictureSupported()`; calls `startPictureInPicture()`.
  - AirPlay (iOS): a `VideoAirPlayButton` with `tint="#FFFFFF"` and `activeTint="#C8F031"`, 44 pt.
  - Full screen: `maximize-2`, only for landscape videos with aspect ratio > 1.2. It calls `enterFullscreen()`, which allows rotation even though the app is portrait.
  - `•••`: `MenuView` with Copy link, Details, Open post in X.
- **Center.** A 64 pt glass or disc button with a filled `play` / `pause` 28, visible while paused or while the chrome shows. When the video has ended: `rotate-ccw` with "Replay" (`caption` 600) below.
- **Scrubber.**
  - 44 pt hit area, margins 16.
  - Track 4 pt, radius 2, `player.track`. Buffered range `player.buffered`. Played range `player.played`.
  - White thumb, 14 pt (22 while dragging), with shadow `0px 1px 3px rgba(0,0,0,0.4)`.
  - Times in `numeric.m`, white: elapsed on the left, total on the right.
  - While dragging, set the `VideoPlayer` properties (they aren't `VideoView` props) `player.scrubbingModeOptions = { scrubbingModeEnabled: true }` and `player.seekTolerance = { toleranceBefore: 0.5, toleranceAfter: 0.5 }`, pause on iOS, and seek by setting `player.currentTime`. On release, set `scrubbingModeEnabled: false` (Android suppresses playback while it's on) and the default tolerance `{ toleranceBefore: 0, toleranceAfter: 0 }`, and resume if it was playing.
  - Built with `usePanGesture` and `GestureDetector` from gesture-handler 3.
- **Toolbar.** Four 44 pt buttons, evenly spread: Share, Save to Photos (`image-down`), Open in X (`arrow-up-right`), Delete (`trash-2`). Delete closes the Player and shows the Undo bar in the Library.
- **Scrims.** `player.scrim` behind the top and bottom bars.
- **GIF.** No scrubber, mute or PiP. A "GIF" badge comes after the title. Loops muted. A tap toggles pause.
- **Photo.** No scrubber, play, mute or PiP. Pinch and double-tap zoom (`usePinchGesture`, `useTapGesture` with `numberOfTaps: 2`).

| State | Look |
|---|---|
| Loading | Poster on screen. A 32 pt spinner appears only after 300 ms. |
| Playing | The chrome hides after 3 s |
| Paused | Chrome visible |
| Scrubbing | Thumb 22, time labels live |
| Ended | Center Replay |
| Can't play | Centered: `circle-alert` 28 white, "Can't play this file" (`headline`), "It may be damaged. Download it again to replace it." (`footnote`, `player.textSecondary`), M secondary-on-media **Download again** |
| File removed | Same layout with `cloud-download`: "This file was removed", "It's still in your history. Download it again to watch.", **Download again** |

**Accessibility**

- With a screen reader the chrome never hides. The first tap on the video shows the chrome instead of toggling playback.
- The video is labeled "Video by NASA, 1 minute 27 seconds".
- The scrubber is `adjustable`, with the value "0:42 of 1:27" (spoken "42 seconds of 1 minute 27 seconds") and steps of 5 s.
- `onAccessibilityEscape` (the two-finger Z gesture) closes the Player.

### 6.27 Settings rows and sections

- **Screen.** `bg.canvas`. Groups are `bg.surface` cards (radius 20, e1, horizontal margin 16) on both platforms.
- **Section header.** `footnote` 600 in `text.secondary`. 24 above, 8 below, inset 32 from the screen edge.
- **Rows.**
  - Minimum height 52 pt (one line) or 64 pt (with a subtitle), content centered vertically. Padding 16 horizontal and 11 vertical, so a title that wraps to two lines makes a 66 pt row (2 × 22 + 2 × 11), and a wrapped title with a subtitle an 84 pt row.
  - Leading icon 20 in `text.secondary`, then a 16 pt gap.
  - Title `body` in `text.primary`. Subtitle `footnote` in `text.secondary`.
  - Separators inset 52.
- **Footer note** under a group: `footnote` in `text.tertiary`, 32 horizontal padding, 8 above.
- **Groups and footnotes.** A footnote always closes a group and describes every row in it. When rows in one section need different footnotes, the section splits into consecutive groups under its one header, 16 pt apart (from the footnote's last line to the next group's top edge). 7.5 lists the groups.

| Row type | Trailing | Behavior |
|---|---|---|
| Toggle | `Switch` from `@expo/ui` inside `<Host matchContents>`. iOS keeps the system tint. Android: `Host seedColor="#4A7300"`. | Tapping the whole row toggles. `toggle` haptic, on and off (section 5). |
| Choice | Value (`text.secondary`) + `chevron-down` 16 | Opens a `MenuView` with the options; the current option carries a checkmark (iOS) or is listed first with "(current)" (Android) |
| Segmented | A `SegmentedControl` across the row below the title (row height 96) | Appearance only |
| Navigation | An optional value (`text.secondary`: "3.4 GB", "1.0.0 (1000000)"), then `chevron-right` 16 (`text.tertiary`) | Push |
| Action | — | Title in `text.primary`, or `status.danger` when destructive. Runs at once and shows Undo (6.21). |

- **Dependent state.** While "Save to Photos automatically" is off, "Keep a copy in Library" shows on and disabled, with the subtitle "Always on while Save to Photos is off".
- **Accessibility.**
  - Toggle rows have `accessibilityRole="switch"` and `accessibilityState={{ checked }}`. The inner native switch is hidden from screen readers (`accessibilityElementsHidden`, `importantForAccessibility="no-hide-descendants"`). Label = title, hint = subtitle.
  - Choice rows read "Default quality, Best. Button."

### 6.28 Onboarding page (`firstRun` canvas)

Shown on the Save canvas while the Library is empty and `onboarded` is false. Bottom-aligned, ending 24 pt above the Dock.

```
  Save X videos                                     display, 80
  in two taps
                                                    20
  ╭ share-row illustration ──────────────────────╮  4 tiles × 52, 12 apart
  │  [ ▢ ]  [ ▢ ]  [(◆)]  [ ▢ ]                   │  our tile ringed 2 pt accent.fill
  │                X Video                        │  caption, 4 below the tiles
  ╰──────────────────────────────────────────────╯  72
                                                    8
  Can't see X Video? Tap More.                      footnote, text.tertiary, 18
                                                    20
  (1)  In X, tap Share on a post                    rows 44, 8 apart: 148
  (2)  Choose X Video, or copy the link
       and tap Paste here
  (3)  It lands in Photos
                                                    20
  {shield-check} No accounts. No tracking.          footnote, text.secondary, 36
  Everything stays on your phone.
                                                    8
  How sharing works  ›                              tertiary, 20 (44 hit area) → /share-help
```

At font scale 1.0 the page is 450 pt: 80 + 20 + 72 + 8 + 18 + 20 + 148 + 20 + 36 + 8 + 20.

- **Share-row illustration.**
  - Four 52 pt tiles (radius 12) in `bg.surface` with `elevation.e1` (3.1.5), each with a 20 pt neutral glyph in `text.tertiary` (`message-circle`, `copy`, `ellipsis`).
  - Our tile: the Drop mark in `accent.fill` on `bg.surface`, ringed 2 pt in `accent.fill`, labeled "X Video" (`caption`) 4 pt underneath.
  - The same component (ShareRowIllustration) draws the share-help sheet's illustration (7.6) with the same tiles.
  - None of the glyphs imitates a real app's icon.
  - The illustration is decorative, so it is hidden from screen readers.
- **Platform tip.** iOS: "Can't see X Video? Tap More." Android: "Can't see X Video? Scroll the list of apps."
- **Steps.** Rows at least 44 pt, 8 pt apart. A 32 pt number disc (`bg.surface` with `elevation.e1`, `numeric.m` 600 in `text.primary`), a 12 pt gap, then `body` text. The disc lines up with the first line of text.
- **iOS with an empty clipboard.** The page leads with the share illustration. The input stays tappable for typing. The system Paste control below enables itself when something is copied.
- **Hand-off.** The first successful save sets `onboarded`; from then on, recents replace this page. A user who arrives by sharing from X skips the page and gets the one-time privacy line instead (6.17).
- **Fit.** Measured, never guessed from the screen size. V is the canvas viewport (the `ScrollView`'s height), read with `measure()` in `useLayoutEffect`, which is synchronous under the New Architecture, so the first frame already shows the chosen level:
  1. **Full** when the page + 24 ≤ V: 474 at font scale 1.0. The reference iPhone (393 × 852) has V = 492 with a 162 pt Dock.
  2. **Compact** otherwise: the illustration, the platform tip and the 20 pt gap below them hide, leaving 332 + 24 = 356. This covers a Dock with a notice, such as the paste nudge (V = 440 on the reference iPhone).
  3. **Scroll** when even compact doesn't fit (large text): the canvas scrolls, top-aligned, with 24 pt of bottom padding.
  - While the page is mounted, the level only moves toward compact. If a notice arrives and the page no longer fits, the illustration block collapses (height to 0 with `spring.smooth`, content fading out over 120 ms). It stays hidden until the page mounts again, so notices that come and go never make it flicker.
- **Accessibility.** The headline is a header. Steps read "Step 1 of 3. In X, tap Share on a post."

### 6.29 Checkbox (list select mode)

- **Size.** 24 pt circle, inside a 44 pt hit area.
- **Selected.** `accent.fill` with a 14 pt `check` (stroke 3) in `accent.on`.
- **Unselected.** A 1.5 pt `line.strong` ring.
- **Accessibility.** `accessibilityRole="checkbox"`. The row carries the label.

### 6.30 Save header

- **Height** 44 below the safe area. Margins as in 3.3.
- **Left:** a 28 pt brand tile (Drop mark, section 13, at radius 8), then "X Video" (`headline`). At font scale ≥ 2.0 the wordmark hides.
- **Right:** a 44 pt bare IconButton with `circle-help` 22, labeled "How to save from X". It opens `/share-help`.
- **Above it** in the flow: the OfflineBanner and TransferPill when present.

---

## 7. Screens and every state

### 7.1 Save

**Layout** (top to bottom, inside the safe-area column of 2.2):

1. Save header (6.30).
2. OfflineBanner and TransferPill when present.
3. The canvas: a `ScrollView` with `keyboardDismissMode="interactive"` on iOS and `"on-drag"` on Android (`interactive` is iOS-only, 11.10), `keyboardShouldPersistTaps="handled"`, and margins from 3.3. It holds the state's content.
4. The SaveDock.

**Vertical alignment.** Canvas content is top-aligned: it starts 8 pt below the header (or below the OfflineBanner and TransferPill), with 16 pt of bottom padding. The first-run page (6.28) and the idle teaching block are the exceptions: they are bottom-aligned and end 24 pt above the Dock. The canvas scrolls only when its content is taller than the viewport; the PostCard fit ladder (6.7) prevents that at font scale 1.0.

| State | Canvas | Dock row (6.1) | Wireframe |
|---|---|---|---|
| First run, iOS | Onboarding page (6.28) | 1 or 2 | W1 |
| First run, Android | Onboarding page. The step 2 copy says "tap Paste link". | 3 or 4 | — |
| Idle with recents | "Recent" (`footnote` 600, `text.secondary`) and the compact rows card (6.25): up to 5 rows, plus "See all in Library" | 1–4 | W2 |
| Idle, history empty (after onboarding) | A compact teaching block: `title2` "Save from X in two taps", the 3 steps (rows and discs as in 6.28, discs on `bg.surface` with `elevation.e1`), "How sharing works ›". Bottom-aligned, 24 pt above the Dock. | 1–4 | — |
| Typing | Unchanged (mostly under the keyboard) | 5 | — |
| Invalid or not-X hint | Unchanged. The caption carries the hint (section 8, variant C). | 5 | — |
| Detected | Unchanged. Link Lift in the input. | 6 | — |
| Resolving | PostCard skeleton (6.23) | 6 | W3 |
| Ready, single | PostCard with MediaHero | 7–10, 13 | W4 |
| Ready, multi | PostCard with MediaGrid; all available tiles selected, or only item n from a `/video/n` link | 11–13 | W5 |
| Downloading | PostCard unchanged. Multi: rings on the selected tiles. Single: the hero stays, and the Charge is the progress. | 14–15 | W6 |
| Saving | Same | 16 | — |
| Paused (offline) | Same, rings frozen | 17 | — |
| Done | PostCard with "Saved" badge or check discs, plus the one-time line (6.17) | 18–22 | W7 |
| Failed resolve | ErrorCard A in place of the PostCard (section 8) | 23 | W8 |
| Failed transfer | PostCard; the failed tile shows its retry disc | 24 | W9 |
| Partial | PostCard with check discs on saved tiles and retry discs on failed ones | 25 | — |

**W1 — First run, iOS, empty clipboard (light)**

```
┌─────────────────────────────────────────────┐
│ [◆] X Video                             (?) │  header 44
│                                             │
│ Save X videos                               │  display
│ in two taps                                 │
│ [ ▢ ] [ ▢ ] [(◆)] [ ▢ ]                     │  share-row illustration
│ Can't see X Video? Tap More.                │
│ (1) In X, tap Share on a post               │
│ (2) Choose X Video, or copy the link and    │
│     tap Paste here                          │
│ (3) It lands in Photos                      │
│ {shield} No accounts. No tracking.          │
│ How sharing works ›                         │
│ ╭─────────────────────────────────────────╮ │
│ │ {link} Paste an X link                  │ │  SmartInput
│ │ Copy a post's link in X, then tap Paste │ │  caption
│ │ ╭───────────── {clip} Paste ──────────╮ │ │  system Paste control (dimmed: nothing to paste)
│ ╰─────────────────────────────────────────╯ │
│      Save          Library        Settings  │  native tabs
└─────────────────────────────────────────────┘
```

**W2 — Idle with recents (dark, Android, copied link)**

```
┌─────────────────────────────────────────────┐
│ [◆] X Video                             (?) │
│ Recent                                      │
│ ╭─────────────────────────────────────────╮ │
│ │ [th] NASA · 2h          Video · 1:27 …  │ │  compact rows, 64
│ │ [th] SpaceX · 1d        GIF · 3.1 MB    │ │
│ │ See all in Library                    › │ │
│ ╰─────────────────────────────────────────╯ │
│ ╭─────────────────────────────────────────╮ │
│ │ COPIED FROM X                       (×) │ │  suggestion notice
│ │ x.com/nasa/status/1867…4512             │ │
│ │ {link} Paste an X link                  │ │
│ │ Tap Paste link to check this post       │ │
│ │ ╭──────────── {clip} Paste link ──────╮ │ │  volt fill, ink label
│ ╰─────────────────────────────────────────╯ │
└─────────────────────────────────────────────┘
```

**W3 — Resolving**

```
│ ╭ skeleton card ──────────────────────────╮ │
│ │ (●)  ▅▅▅▅▅▅▅▅                           │ │
│ │      ▅▅▅▅▅                              │ │
│ │ ▅▅▅▅▅▅▅▅▅▅▅▅▅▅▅▅▅▅▅▅▅▅▅▅▅▅              │ │
│ │ ▅▅▅▅▅▅▅▅▅▅▅▅▅▅▅▅▅▅▅▅▅▅                  │ │
│ │ ╭────────────── 16:9 ───────────────╮   │ │  shimmer
│ ╰─────────────────────────────────────────╯ │
│ Dock: {✓} Post by @nasa / x.com/nasa/st…12  │  Link Lift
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
│ Dock: {✓} Post by @nasa / x.com/…4512   (×) │
│       Best quality · Saves to Photos        │
│       [ ⤓ Save video · 24 MB ]  ( 1080p )   │  ink pill + chip
```

**W5 — Ready, four videos with one deselected**

```
│ │ ╭────────────────┬────────────────╮ │     2 × 2 grid, gap 4
│ │ │ [✓]    [▶ 1:27]│ [✓]    [▶ 0:31]│ │
│ │ ├────────────────┼────────────────┤ │
│ │ │ ░veil░  [ ]    │ [✓]    [▶ 0:47]│ │     deselected tile veiled (4:40, ~77 MB)
│ │ ╰────────────────┴────────────────╯ │
│ Dock caption: 3 of 4 selected · ~41 MB      │
│       [ ⤓ Save 3 videos · ~41 MB ]  ( Best )│
```

**W6 — Downloading, single (dark)**

```
│ Dock: Paste the next link                   │
│       2.1 MB/s · 5 s left                   │
│ [████████████░░░░░░░░ 62%   14.9 of 24.0 MB] (×)  Charge: volt fill, ink label over fill
```

**W7 — Done (light)**

```
│ │ hero with [✓ Saved] badge                │
│ {shield} Saved privately. No account, no tracking.   (first share-origin save only)
│ Dock: ╭ ✓ Saved to Photos · 24 MB      › ╮  success notice
│       Paste the next link                   │
│       In Photos › Recents                   │
│       [ Save another ]   (▶)  (⇪)          │
```

**W8 — Failed resolve: protected posts**

```
│ ╭─────────────────────────────────────────╮ │
│ │ ({lock-keyhole})                        │ │  neutral disc
│ │ These posts are protected               │ │
│ │ The author limits who can see their     │ │
│ │ posts, so X Video can't get this one.   │ │
│ │ Open in X ↗                             │ │
│ ╰─────────────────────────────────────────╯ │
│ Dock: {link} x.com/…/status/1867…   (×)     │
│       [ Try another link ]                  │
```

**W9 — Failed transfer, download stopped**

```
│ Dock: ╭ {!} Download stopped at 62%       ╮ │  danger notice
│       │ The connection to X dropped.      │ │
│       │ ▓▓▓▓▓▓▓▓▓▓▓░░░░░░ (bytes kept)    │ │  mini bar
│       ╰───────────────────────────────────╯ │
│       [ ↻ Retry ]                      (×)  │
```

### 7.2 Share-entry experience

| Situation | What the user sees |
|---|---|
| Share from X, app cold | The first frame is `resolving`, with the skeleton and Link Lift. There's no splash beyond hydration and no idle frame. Then `ready`. One tap on Save. |
| Share from X with "Save automatically when shared" on | When the post is ready, the Charge starts by itself, using the default quality. The first time only (the settings flag `shownAutoSaveNotice`, 14.5), an `info` notice reads "Auto-save is on for shared links", with ×. Cancel works as usual. |
| Share while another transfer runs | That transfer moves to the TransferPill. The new post resolves. |
| Share of the same link twice | `at` differs, so it runs again. If it's already saved, the `dedupe` notice appears. |
| Share of text without an X post link | ErrorCard A on the canvas: "No X link found" (section 8). The input is empty and ready for a paste. |
| Share of another site's link | ErrorCard A: "X Video works with X posts only" |
| Leaving after a save | iOS: the "‹ X" breadcrumb at the top-left of the status bar. Android: **Back to X** (Dock primary) or the system Back (2.7). |
| First save ever from a share | The privacy line (6.17) |
| Offline | `failedResolve` offline. It resolves on reconnect, with no extra tap. |

### 7.3 Library

**W10 — Library, populated (light, iOS)**

```
┌─────────────────────────────────────────────┐
│                                [▦]  Select  │  Stack.Toolbar
│ Library                                     │  large title
│ ⌕ Search by name or text                    │  search bar
│ [  All  | Videos |  GIFs  | Photos ]        │  SegmentedControl
│ 128 items · 3.4 GB on this phone            │  summary
│ ╭ TransferPill: ◔ Saving video · 62%  › ╮   │  only while active
│ Today                                       │  sticky header
│ [th 56] NASA · 2h                       ✓   │  78 pt rows
│         Liftoff! Watch the full launch…     │
│         Video · 1080p · 24 MB               │
│ ─────────────────────────────────────────── │
│ [th 56] SpaceX · 5h                         │
│ [░☁░ ]  File removed · Tap to download again│  removed file
│ Yesterday                                   │
│ …                                           │
│      Save          Library        Settings  │
└─────────────────────────────────────────────┘
```

| State | Behavior |
|---|---|
| Hydrating | Splash covers it. If hydration takes over 300 ms after the splash, 6 skeleton rows show. |
| Empty | EmptyState "Nothing saved yet" (6.24). Filter, search and summary are hidden. |
| Populated, list | Sections by date, newest first, 78 pt rows |
| Populated, grid | 3 columns under 600 pt (section 3.8), section headers kept. Font scale ≥ 1.5 forces the list. |
| Filtered, nothing matches | EmptyState "No GIFs yet" with **Show all** |
| Searching | Filters as the user types (name, @handle, post text; case- and accent-insensitive), 150 ms debounce. No results: EmptyState "No matches for “{query}”". |
| Select mode | 6.25 header row. Selection count in the title. Toolbar actions run on the selection. |
| Item actions | iOS: long-press preview + menu. Android: ⋮ menu, or a long-press to select. Both: swipe to delete. |
| Delete one | The row leaves (`FadeOut` 140). Undo bar "Deleted" + Undo (5 s). Commit removes the history item and its kept file. Nothing in Photos is touched. |
| Delete many | "Deleted 3 items" + Undo (8 s) |
| Remove file | Keeps the history item, which switches to the File removed state. Toast "File removed" + Undo. |
| File-removed item, tapped | Re-downloads at the saved quality: ring on the thumbnail, then "Saved" again. If the post is gone, the row shows "Couldn't download · Tap to retry"; tapping it then opens a toast with the error title and **Open in X**. |
| Save to Photos again | Toast "Saved to Photos" (2500 ms). Permission problems: the toast "Allow Photos access to save" with **Open Settings**. |
| Offline | OfflineBanner at the top. Local files play. Re-downloads wait with "Waiting for connection". |
| Arriving from the done notice | The item scrolls into view and flashes (4.3) |
| Item missing (deep link to a deleted id) | The Library shows the toast "That item isn't in your Library anymore" |
| Couldn't open (`loadFailed`, `loadError: 'unreadable'`) | With nothing saved since launch: the 8.9 block in the EmptyState layout (`circle-alert` 40, "Couldn't open your Library", its body, **Try again**). Filter, search, summary, view toggle and Select are hidden. With items saved since launch (the store keeps them): the 8.9 load card at the top of the list, then those items in the usual sections; filter, search, summary and Select stay hidden. **Try again** calls `retryLoad()`. On success, the stored items merge in below the newer ones and the card leaves (`FadeOut` 140). On another failure, nothing changes and no haptic plays. |
| Needs a newer X Video (`loadError: 'newer'`) | The same two layouts with "Your Library needs a newer X Video", its body and **Check for updates** (8.9). Nothing is ever saved over the stored Library. |
| While either of the two above shows | Delete, Remove file, swipe to delete, Select, Clear history and Clear library files are unavailable (8.9). Play, Share, Save to Photos again, Copy link and Open in X work on the items saved since launch. Saves keep working. |
| Started over (`libraryReset`) | The 8.9 card at the top of the list, or above the EmptyState when the new Library is empty, until its × calls `dismissReset()` |

### 7.4 Player

- **Entry.** From the Library, the done state's Play button, the `dedupe` notice, or `xvideo:///player/<id>`. It opens on the item, and `siblings=1` pages through the post's other saved items.
- **States.** Section 6.26: loading, playing, paused, scrubbing, ended, can't play, file removed.
- **GIFs** loop muted with no scrubber. **Photos** zoom.
- **Actions.**
  - **Share** opens the system share sheet (`shareAsync`; Android passes the `mimeType`).
  - **Save to Photos** shows the toast "Saved to Photos".
  - **Open in X** opens the post URL with `Linking.openURL`, so the X app opens if installed.
  - **Delete** closes the Player and shows the Undo bar in the Library.
- **Picture in picture.** Leaving the Player while PiP is active keeps the video playing in the PiP window. Starting a new Player stops the previous PiP.
- **Closing.** Swipe down, ×, Android Back, or the two-finger Z gesture (VoiceOver).

### 7.5 Settings

**Main screen** (large title "Settings"):

A footnote always closes its group (6.27), so a section whose rows need different footnotes is split into consecutive groups. The footnote is written on the group's last row.

| Section | Group | Row | Type | Default | Footnote after the group |
|---|---|---|---|---|---|
| Saving | 1 | Default quality | Choice: Best / Data saver / Ask every time | Best | "Best picks the highest quality X offers. Data saver picks 480p or lower." |
| | 2 | Save to Photos automatically (Android: "Save to Gallery automatically") | Toggle | On | — |
| | 2 | Keep a copy in Library | Toggle (on and disabled while Save to Photos is off) | On | "Lets you replay and share saves in X Video. Uses space on this phone." |
| | 3 | Save automatically when shared | Toggle | Off | "Posts you share to X Video start saving right away at your default quality. You can still cancel." |
| Experience | 1 | Clipboard suggestions | Toggle | On | iOS: "When you copy a link, X Video offers a Paste shortcut. It only checks whether a link was copied, and reads it only when you tap Paste." Android: "When you copy an X link, X Video offers it when you open the app. Android 12 and later show a short notice when it checks a new copy. Your clipboard never leaves your phone." |
| | 2 | Haptics | Toggle | On | — |
| | 2 | Appearance | Segmented: System / Light / Dark | System | — (no footnote) |
| Storage | 1 | Library storage | Navigation, value "3.4 GB" | — | — |
| | 1 | Clear library files | Action (destructive) | — | "Removes saved files from X Video. Your history stays, and nothing in Photos is touched." (Android: "Gallery") |
| | 2 | Clear history | Action (destructive) | — | "Removes every item from the Library, including its files." |
| About | 1 | About X Video | Navigation, value "1.0.0 (1000000)" from `expo-constants` (2.6). Pushes the About page. | — | — |
| | 1 | How to save from X | Opens `/share-help` | — | — (no footnote) |

- **Settings couldn't load** (`useSettings` `loadFailed`). The 8.9 load card sits at the top of the main page, 12 pt below the large title and above the first section header. Every control still works for this session, but nothing is saved (`guardWrites`). **Try again** calls `retryLoad()`; on success the stored values replace the defaults and the card leaves (`FadeOut` 140). With `loadError: 'newer'`, the card has the newer-version copy and **Check for updates** (8.9).
- **While the Library can't be read** (7.3), **Clear library files** and **Clear history** are disabled in the Storage section and on the Storage page: title in `text.disabled`, the subtitle "Available once your Library opens", and no footnote change.
- **Page footer.** `footnote`, `text.tertiary`, centered, 32 below the last group: "X Video is an independent app and isn't affiliated with X Corp." On a new line: "No accounts. No ads. No tracking."
- **Toggles** apply instantly.
- **Appearance** switches live through `Appearance.setColorScheme(preference === 'system' ? 'auto' : preference)`, which is the existing `src/core/appearance.ts`.
- **Clear library files** and **Clear history** run immediately, with the Undo bar for 8 s: "Library files cleared" / "History cleared". The deletion is deferred (6.21). Running transfers are untouched, and their results arrive as new items.
- **Storage page.**
  - Total: `display` "3.4 GB", with the caption "used by X Video on this phone". While computing: "Calculating…". A spinner never shows for less than 300 ms.
  - A stacked bar, 8 pt tall, radius 4: Videos (`accent.fill`), GIFs (`accent.fill` at 55%), Photos (`accent.fill` at 25%), on `progress.track`. A legend below has three rows: an 8 pt dot, the label and the size (`numeric.m`).
  - The two destructive rows, with their footnotes.
  - Empty: "0 bytes" and "Nothing stored yet", with no bar.
  - Note: "Files saved to Photos are managed in the Photos app." (Android: "Files saved to Gallery are managed in your gallery app.")
- **About page** (`settings/about`, title "About X Video").
  - A 64 pt icon tile, "X Video" (`title2`), "Version 1.0.0 (1000000)" (`footnote`; a long-press copies "1.0.0 (1000000)" and shows the toast "Copied"), and the tagline "Save videos from X. No accounts, no tracking."
  - One group of 6.27 rows with their 3.7 icons: What's new (push), Source code (opens the repository; trailing `arrow-up-right`), Known problems (opens the public issue list, 8.2; trailing `arrow-up-right`), Privacy (push), Open-source licenses (push).
  - The independence footer.
- **What's new.** Releases, newest first. Version (`headline`) + date (`footnote`), then bullets (`body`).
- **Privacy.** `body` text, maximum width 560. The copy is in section 10, key `privacy.body`.
- **Licenses.** A list of packages with their license names. A tap opens the license text in `mono`.

### 7.6 Onboarding and "How to save from X"

- **Onboarding** is the `firstRun` canvas (6.28). It is one rich screen, not a carousel. Permissions are never requested up front:
  - iOS asks for add-only Photos access at the first save. The system prompt shows the purpose string from the app config.
  - Android 10 and older asks once at the first save. Android 11+ needs no permission.
- **`/share-help` sheet** (fitToContents):
  - Title "How to save from X".
  - Section 1, "Share from X (fastest)": the share-row illustration plus steps.
    - iOS: "Tap Share on a post", "Tap X Video in the app row", "First time? Scroll to the end of the row, tap More, and turn on X Video".
    - Android: "Tap Share on a post", "Choose X Video", "Don't see it? Scroll the list of apps".
  - Section 2, "Copy the link": "Tap Share, then Copy link", "Open X Video and tap Paste" (Android: "Paste link").
  - Section 3, "Type or paste": "Any link to a post on X works, including x.com, twitter.com and t.co links".
  - Footer: the privacy promise (`privacy.promise` and `privacy.promiseDetail`, 10.4).

### 7.7 Global crash screens

`src/components/app-error.tsx` stays theme-independent. It must not import tokens, stores or lucide, because any of them could be what crashed. Its colors are inlined from section 3.

```
┌─────────────────────────────────────────────┐
│                                             │
│                {circle-alert}               │  40 pt inline SVG, stroke 1.5
│            Something went wrong             │  28/34 700
│   X Video hit an unexpected problem. Your   │  16/22
│           saved videos are safe.            │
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

- **Bodies.** App level: "X Video hit an unexpected problem. Your saved videos are safe." Screen level: "This screen hit an unexpected problem. Your saved videos are safe." The screen-level boundary keeps the tab bar usable.
- **Copy error details** copies `X Video {version} ({build}) · {iOS|Android} {osVersion} · {error.name}: {error.message}`. No URLs, no post IDs, no personal data. The button reads "Copied" for 2 s, because the boundary has no toast system.
- **Known problems** opens `{repository}/issues` in the browser (8.2), with `{repository}` read from `Constants.expoConfig?.extra?.repository`. It sends nothing. X Video never opens a page that needs an account, so it never opens GitHub's new-issue page, which asks a signed-out visitor to sign in.
- **Try again** calls `retry()` and hides the splash if it's still up. This is the existing behavior.

### 7.8 Offline

| Where | Behavior |
|---|---|
| Save, idle or typing | OfflineBanner. Detection still works, because it's local. A paste or share goes to `failedResolve` with the offline code, and resolves by itself on reconnect. |
| Save, resolving | Becomes `failedResolve` offline |
| Save, active | `active.paused`: the Charge freezes and resumes on reconnect (`resumeAsync`) |
| Library | Banner. Local files play. Re-downloads wait. |
| Player | Unchanged for local files. **Download again** waits. |
| Settings | No banner. External links open the browser, which handles its own offline state. |
| Share entry | Lands in `failedResolve` offline and finishes on reconnect without another tap |

### 7.9 Sheets

- **Quality** (`/quality`): 6.14.
- **Transfers** (`/transfers`, detents 0.5 and 1):
  - Title "Transfers".
  - "In progress": one DownloadCard per active batch, each with "Cancel all".
  - "Done": the last 10 finished batches from this session as compact rows ("4 items · Saved 2 min ago", or "1 failed · Retry").
  - A tertiary "Clear finished". Its rows leave at once, with the Undo bar "Finished transfers cleared" · **Undo** (`toast.transfersCleared`, labeled "Undo clear", 8000 ms as a bulk action). Their kept files are deleted only when it commits; Undo puts every row back as it was (0.2, rule 7).
  - Empty: EmptyState "No transfers right now".
  - Canceling and clearing here use the same Undo bar, shown inside the sheet 16 pt above its bottom edge.
  - Relaunch rows (section 9.7): "Paused" with **Resume** (Android, a partial file survived), "Ready to save" with **Save** (a finished download wasn't saved yet), or "Interrupted" with **Download again**.
- **Details** (`/details/[id]`): title "Details". A two-column list: labels in `footnote` `text.secondary`, values in `mono`, selectable. A row with no value is left out: a photo has no Quality or Duration row. "In Photos" always shows, as "Yes" or "No".

| Label | Example |
|---|---|
| Post | x.com/nasa/status/1867…0423 |
| Author | NASA (@nasa) |
| Posted | Dec 11, 2026, 14:02 |
| Saved | Dec 11, 2026, 14:05 |
| Type | Video (1 of 2 in the post) |
| Quality | 1080p · 2.2 Mbps |
| Dimensions | 1920 × 1080 |
| Duration | 1:27 |
| Size | 24.0 MB |
| File | x-video-nasa-1867…0423-1.mp4 |
| In Photos | Yes |

  Actions: **Copy link** (M secondary), **Open in X** (tertiary), **Delete** (M destructive; it closes the sheet and shows Undo).
- **How to save from X** (`/share-help`): 7.6.

---

## 8. Error catalog

Every failure the user can see maps to exactly one `EngineErrorCode` from `src/engine/errors.ts`, plus an `UnavailableReason` for `unavailable` and a `NoMediaKind` for `no_media`. This section decides, for each one, the variant (6.18), tone, icon, title, body, actions, caption, automatic retry and haptic. Nothing else does: the engine's `message` and `detail` are never shown.

- The mapping is the pure function `errorView(error, context)` in `src/features/errors/error-view.ts`. It returns `{ variant, tone, icon, title, body, caption, primary, secondary, retry, haptic, fromX }`. The tables below are its unit-test oracle, one test per row, like `dockModel()` (6.1).
- `context` carries what the error alone doesn't: the phase (resolve or transfer), how the link arrived (typed, pasted, shared), the parsed input, the platform, the media types, the bytes kept and the free space.
- Strings are quoted exactly as they appear. Their keys are in section 10.4, group `error`, unless noted. "Photos" reads "Gallery" on Android where the Android column of 10.4 says so.

### 8.1 Rules for every error

**Where an error shows.** The phase decides the variant.

| Phase | Variant (6.18) | Covers |
|---|---|---|
| Resolving a post (paste, share, deep link, Find post) | A. Canvas card. The primary sits in the Dock (6.1 row 23). | 8.2, 8.4, 8.5 |
| Typing or pasting text that isn't a post link | C. Inline hint in the caption row (6.1 row 5) | 8.6 |
| Downloading or saving the post on the Save screen | B. Dock notice (rows 24 and 25) | 8.7, 8.8 |
| Downloading or saving a post that isn't on screen | No notice. The TransferPill reads "1 save failed · Review" and the Transfers row shows the failure (6.16, 6.20). | 8.7 |
| Library and Player actions | D. Toast, a row state or a Player state | 8.9 |
| A render crash | E. Full screen (7.7) | — |

**Copy.**
- The title says what happened, in 6 words or fewer. The body says why, or what X Video does next, in one or two sentences.
- No error codes, HTTP statuses, "error", "invalid", "failed to" or apologies. Section 10.1 has the voice rules.
- Error notice titles stay within 34 characters and bodies within 44. Error notices have no × of their own: a transfer error's **Dismiss ×** is a side-slot button beside the Dock's primary (rows 24 and 25, 8.7, 8.8), not part of the notice. So each line fits the Dock's 345 pt inner width on the 393 pt reference phone at font scale 1.0. On narrower phones and at larger sizes they wrap, and the Dock grows upward (6.1).
- Every string obeys the no-sign-in rule (8.3). It beats every other rule in this section.

**Tone and icon** (3.1.5).
- Facts about the post or the link: neutral disc (`bg.field`, `text.secondary` icon).
- Conditions the user can fix: `status.warning`.
- Transfers that stopped part-way, and saves that Photos refused: `status.danger`, in Dock notices only. Red never appears on a resolve error.
- Icons are the 3.7 names: 28 pt in the 56 pt disc, 20 pt in a notice, 20 pt in a toast.

**The input during `failedResolve`** (row 23).
- The SmartInput keeps the link as plain text, without the Link Lift (6.1 row 23, W8).
- Its leading icon is `link` in `text.tertiary`, or `link-2-off` in `text.secondary` when the link itself is the problem: a broken short link, another site, or an X link that isn't a post.
- The × clears the input and returns to `idle`. Android Back does the same (2.7).

**Actions.**
- The primary is always in the Dock, full width, with no side buttons on a resolve error.
- A card has at most one in-card secondary: a tertiary button (6.18).
- **Try another link** returns to `idle`: the input is cleared, the clipboard notice logic runs again (6.3) and recents show. No haptic.
- **Retry** on a resolve error runs the Recovery choreography (4.3). Haptic `tap`.
- **Retry** on a transfer resumes from the kept bytes on Android and starts again from 0 on iOS, which keeps nothing from a failed download (8.7). Haptic `start`.
- **Open in X** opens the post's URL with `Linking.openURL`, so the X app opens when it's installed. The copy never describes what X will show there.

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

**One offline message per screen.** On Save, the OfflineBanner hides while the offline card (8.2) or the offline pause notice (row 17) is showing. It returns when they leave, if the phone is still offline.

### 8.2 Resolve errors (variant A)

Errors that aren't about the post itself. Section 8.4 covers `unavailable`, and 8.5 covers `no_media` and links that aren't posts.

**Copy**

| Code and condition | Mock | Tone · icon | Title | Body |
|---|---|---|---|---|
| `not_found` (HTTP 404, or an empty response) | 4040 | Neutral · `search-x` | "This post doesn't exist anymore" | "It may have been deleted, or the link may be incomplete." |
| `not_found` from a short link (broken t.co link, or more than 3 redirects) | `https://t.co/broken` | Neutral · `link-2-off` | "This link doesn't work" | "The short link doesn't open anything on X. Try copying the post's link again." |
| `rate_limited`, wait of 90 s or less | 4290 | Warning · `hourglass` in the 64 pt disc with its ring | "X needs a short break" | "X is limiting how often posts can load. X Video will try again by itself." |
| `rate_limited`, wait over 90 s, or after 3 automatic retries in a row hit the limit | 4291 | Same | "X needs a short break" | "X is limiting how often posts can load. Try again in a few minutes." |
| `offline` | 5004 | Warning · `wifi-off` | "You're offline" | "X Video will find this post as soon as you're back online." |
| `network`, connection error | 5000 | Warning · `cloud-off` | "Couldn't reach X" | "X didn't answer. Check your connection, then try again." |
| `network`, timeout (`detail: 'timeout'`, after 15 s) | 5013 | Warning · `cloud-off` | "Couldn't reach X" | "X took too long to answer. Try again in a moment." |
| `network`, HTTP 5xx | 5014 | Warning · `cloud-off` | "Couldn't reach X" | "X is having trouble right now. Try again in a moment." |
| `x_changed` (HTTP 400, 401 or 403, or a response X Video can't read) | 5001 | Warning · `wrench` | "X changed something on their side" | "X Video can't read this post right now. An update usually fixes this." |
| `unknown` | 5010 | Warning · `circle-help` | "Something went wrong" | "X Video couldn't load this post. Try again in a moment." |

**Behavior**

| Code | Dock primary | In-card secondary | Caption (row 23) | Automatic retry | Haptic |
|---|---|---|---|---|---|
| `not_found` | **Try another link** | — | — | None | None |
| `rate_limited`, ≤ 90 s | **Retry now · 0:24** (m:ss, updated every second without animation) | — | "Retrying in 24 s" | When the countdown ends, up to 3 times in a row | `warning` |
| `rate_limited`, > 90 s | **Retry now · 2:45**, then **Retry** once the wait is over | — | "Try again in 3 min" (rounded up, updated each minute, hidden at 0) | None | `warning` |
| `offline` | **Retry** | — | "Waiting for connection…" | On reconnect, 500 ms after expo-network reports a connection | `warning` |
| `network` | **Retry** | — | — | One silent retry before the card appears (8.11), then on reconnect | `error` |
| `x_changed` | **Check for updates** | **Known problems** | — | None | `error` |
| `unknown` | **Try again** | **Known problems** | — | None | `error` |

**Rate limits**
- The wait is the engine's `retryAfterMs` (from `Retry-After` in seconds or as a date, else `x-rate-limit-reset`). Without one it is 30 s. The minimum is 1 s.
- The 64 pt ring drains linearly over the whole wait (4.3, 6.15). It keeps running with Reduce Motion, because it carries information.
- **Retry now** sends the request at once (haptic `tap`). A new 429 restarts the countdown with the new wait and fires no haptic.
- The primary's accessibility hint is "Tries again by itself in 24 seconds" (≤ 90 s). It updates silently and is never announced on its own.
- The countdown stops when the error leaves: a new link, **Try another link**, the × or Back.
- A new link during the countdown resolves at once. X decides whether it's limited too.

**Offline.** **Retry** checks `checkOffline()` first. If the phone is still offline, nothing is sent, the card stays and only the `tap` haptic plays.

**Known problems and Check for updates.**
- Both build their link from `extra.repository` in `app.config.ts` (today `https://github.com/jyflix/x-insta-video-downloader`), the same value as Source code (7.5).
- **Check for updates** opens `{repository}/releases/latest` in the browser.
- **Known problems** opens `{repository}/issues` in the browser: the public list of reported problems, which anyone can read without signing in to anything. It sends nothing from the app.
- X Video never links to a page that needs an account. It never opens `{repository}/issues/new`, because GitHub sends a signed-out visitor from there to its sign-in page (hard rule 1, 0.2).

### 8.3 Copy rules: no sign-in, ever

#### 8.3.1 The rule

Hard rule 1 (0.2) applies to every word the app can show or speak: screens, buttons, captions, notices, toasts, errors, inline hints, accessibility labels, hints and announcements, the copied crash details, native strings in the app config, and text quoted from X. X Video also never opens a web page that asks for an account (8.2). No sign-in, login, accounts or cookies exist anywhere in the app, and no string suggests that one would help. That holds for protected and age-restricted posts too.

The only exception is the privacy promise, "No accounts" / "No account". It lives in exactly five keys, listed in 8.3.3.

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

#### 8.3.3 The five allow-listed keys

A key is the dotted path to a string, a `{ ios, android }` pair or a `{ one, other }` pair (10.4). The allow-list matches keys exactly.

| Key | Text | Where |
|---|---|---|
| `privacy.savedPrivately` | "Saved privately. No account, no tracking." | The one-time privacy line after the first save from a share (6.17) |
| `privacy.promise` | "No accounts. No tracking." | Onboarding (6.28), the share-help footer (7.6) |
| `privacy.footer` | "No accounts. No ads. No tracking." | Settings page footer, second line (7.5) |
| `privacy.tagline` | "Save videos from X. No accounts, no tracking." | About page (7.5) |
| `privacy.body` | Section 10.4, group `privacy` | Privacy page (7.5) |

- Inside these five keys, the test first deletes every match of `/\bno accounts?\b/gi`, then runs `FORBIDDEN_COPY` on what's left. "No account" and "No accounts" are therefore the only permitted forms. "Without an account", "account-free" and any mention of signing in still fail, even here.
- The test also asserts that each of the five keys contains "No account" or "No accounts" at least once, so the allow-list can't quietly cover other text.
- Adding a sixth key needs a change to this section first.

#### 8.3.4 The copy test

`src/copy/__tests__/copy.test.ts` runs in CI with the rest of the unit tests. It fails the build, printing the key or file and the matched words.

1. **Every string.** It flattens `strings` from `src/copy/strings.ts`, including both sides of every platform pair and both plural forms, and runs `FORBIDDEN_COPY` on each value. The five keys of 8.3.3 are checked as described there.
2. **Every rendered error.** It calls `errorView()` for every code, reason and kind, on both platforms, for every condition in 8.2–8.9 (short links, wait lengths, `canAskAgain`, bytes kept, batch or single, video, GIF or photo). It tests every output string: title, body, caption, primary, secondary, accessibility hint, announcement and the "From X" text. The `xReason` inputs are the fixtures and the synthetic list in step 3.
3. **X's own words.** It runs `fromXText()` (8.3.6) on every `src/engine/__fixtures__/tombstone-*.json` (including the new 4105–4107 fixtures) and on this list, and asserts each result is empty or clean:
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
6. **Native and developer-visible strings.** It tests the user-facing strings in `app.config.ts` (10.5), including the app description, and the `MOCK_SCENARIOS` labels, which the web preview and QA screenshots can show. Two labels in `src/engine/mock.ts` change for this: "Protected account" becomes "Protected posts", and "Suspended account" becomes "Suspended author".

#### 8.3.5 What to write instead

| Never write | Write |
|---|---|
| account, user or owner, meaning whoever posted | "the author", or "@handle" |
| "approved followers", "follow them to see", "request access" | "The author limits who can see their posts" |
| "suspended account" | "X has suspended the author" |
| "log in to see this", "verify your age" | "X doesn't share restricted media with other apps" |
| "change your settings to see sensitive media" | "X marked this media as sensitive" |
| "verified account" | "verified", "verified organization", "government" (6.8) |
| Tweet, retweet, Twitter | post, repost, X. Domain names such as "twitter.com" stay in share-help (7.6). |
| "our servers", "we" | X Video has no servers and doesn't speak as "we" |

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

Shared by every row: neutral tone, no haptic, no caption, no automatic retry. The input's leading icon is `link`. The Dock primary is **Try another link**. The in-card secondary is **Open in X**, except for `deleted`, where there's nothing left to open.

| Reason | Mock | Icon | Title | Body | "From X" block |
|---|---|---|---|---|---|
| `protected` | 4100 | `lock-keyhole` | "These posts are protected" | "The author limits who can see their posts, so X Video can't get this one." | Never |
| `suspended` | 4101 | `ban` | "The author is suspended" | "X has suspended the author, so this post and its media aren't available." | Never |
| `age_restricted` | 4102 | `eye-off` | "X restricts this media" | "X doesn't share restricted media with other apps, so X Video can't save it." | Never |
| `sensitive` (media hidden) | 4104 | `eye-off` | "X is hiding this media" | "X marked this media as sensitive and doesn't make it available, so X Video can't save it." | Never |
| `withheld` | 4105 | `globe-lock` | "Not available in your country" | "X withheld this post where you are, so X Video can't get it." | When it adds information (8.3.6) |
| `violated_rules` | 4103 | `gavel` | "X removed this post" | "X says it broke the X Rules, so its media isn't available anymore." | Never |
| `deleted` | 4106 | `search-x` | "This post was deleted" | "It isn't on X anymore, so there's nothing to save." | Never |
| `media_removed` (every item disabled) | 1009 | `image-off` | "X removed this media" | "X disabled the media in this post, usually after a copyright report. The post itself is still up." | Never |
| `other` | 4107 | `circle-slash` | "This post isn't available" | "X isn't showing this post right now, so X Video can't get it." | When it adds information |

- **Some items unavailable.** When at least one item is available, the post is `ready`, not an error. The other tiles show "Unavailable" (6.12), are never selected and never count toward totals or failures.
- **Sensitive with media.** A post X marks as sensitive but still serves is not an error. The MediaHero shows the sensitive cover (6.9), and saving works without revealing it.

### 8.5 `no_media` by kind, and links that aren't posts (variant A)

**`no_media`.** Shared by every row: neutral tone, no haptic, no caption, no automatic retry. Primary **Try another link**, in-card secondary **Open in X**. The no-media mini preview (6.18) sits above the title. It needs the post's author and text, so `normalizePost()` attaches `preview: { author, text }` to the `no_media` error. Without a preview the mini preview is left out.

| Kind | Mock | Icon | Title | Body |
|---|---|---|---|---|
| `text_only` | 4200 | `text` | "No video in this post" | "It's text only, so there's nothing to save." |
| `link_card` | 4202 | `newspaper` | "No video in this post" | "It shares a link preview, which X Video can't save." |
| `poll` | 4203 | `vote` | "No video in this post" | "It's a poll, so there's nothing to save." |
| `broadcast` | 4201 | `radio` | "Live broadcasts can't be saved" | "This post links to a live broadcast, which X doesn't offer as a file." |
| `space` | 4204 | `audio-lines` | "Spaces can't be saved" | "This post links to a Space. X Video saves videos, GIFs and photos." |
| `stream_only` | 4205 | `cast` | "This video can't be saved" | "X only streams it, so there's no file to download." |

**Links that aren't posts.** A card appears only when nothing was typed: a share, a deep link, or a short link that turned out to lead elsewhere while resolving. Text typed or pasted into the input gets an inline hint instead (8.6). All rows are neutral, with no haptic and no automatic retry.

| Case | Mock or QA step | Icon | Title | Body | Dock primary | In-card secondary |
|---|---|---|---|---|---|---|
| Shared text with no usable link (`invalid_link`). The input is empty, with its placeholder. | `xvideo:///?shared=hello%20world&at=1` | `link-2-off` | "No X link found" | "The shared text doesn't include a link to a post on X." | iOS: the system Paste control (row 2). Android: **Paste link** (row 4). | **How to save from X** |
| Another site's link (`not_x_link`): shared, or reached through a short link | `https://t.co/ext` | `link-2-off` | "X Video works with X posts only" | Known site: "This link opens YouTube. Try a link to a post on X instead." Unknown site: "This link opens another website. Try a link to a post on X instead." | **Try another link** | — |
| An X link that isn't a post (`unsupported_x_link`): shared, or reached through a short link | `https://t.co/profile` | `link-2-off` | "This link isn't a post" | "It opens a profile. Try a link to a post instead." ("a profile" comes from the `{thing}` list in 10.2) | **Try another link** | — |
| The same, for a Space, a live broadcast or an article | — | `audio-lines`, `radio` or `newspaper` | "Spaces can't be saved", "Live broadcasts can't be saved" or "Articles can't be saved" | "X Video saves videos, GIFs and photos from posts." | **Try another link** | — |

This is the one place where `invalid_link` and `not_x_link` use a card instead of an inline hint (2.6).

### 8.6 Inline hints (variant C)

- **Where.** The caption row of the Dock, with a 16 pt icon, in `footnote` and `text.secondary` (6.18). The input's leading icon is the one 6.2 specifies.
- **When.**
  - Detection hints are live while typing and appear at once after a paste.
  - "Paste a link to a post on X" appears only after **Find post**, Go, or a paste that holds no link. The input then gets the 1.5 pt `status.warning` outline (6.2).
  - Typing again removes the outline. Clearing the input brings back the idle hint.
- **The Dock.** Row 5. **Find post** stays enabled for any non-empty text. On a non-post input it sends nothing and keeps the hint.
- **Haptic.** None. **Screen readers.** The caption is announced through `announce()` (12.2) when it changes, at most once per 500 ms while typing.
- **Android Paste link** (rows 3 and 4) with nothing usable stays in `idle` and shows a hint:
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
- **Kept bytes (Android).** A download that stops part-way keeps its partial file: `src/core/downloader.ts` stops deleting it on failure (today it calls `discard()`), and the job records the file's size. **Retry** rebuilds the task with `DownloadTask.fromSavable({ url, fileUri, isDirectory: false, resumeData: String(partialSize) })` and calls `resumeAsync()`, which sends a Range request, as a relaunch does (9.7). If X answers 200 instead of 206, the download starts from 0 (9.6).
- **Nothing kept (iOS).** A task that ends in an error rejects without resume data (expo-file-system's iOS `DownloadTask`), so its bytes are gone. **Retry** starts a new download from 0, and the Charge starts from the 56 pt seed. Only `pauseAsync()` on a running task produces resume data on iOS, which is what Cancel, the offline pause and the 20 s stall resume use (9.6).
- **Kept file.** After a save-stage error the downloaded file always stays in the Library, even with Keep a copy off, so **Share instead** and a later Save to Photos Again work. The item is marked as not in Photos (no `circle-check` on its row).
- **Dismiss ×** (`tap`) collapses the notice and returns to `ready` with the same selection. Kept bytes (Android) stay until the post leaves the Save screen or the app goes to the background. Pressing Save with the same quality and selection resumes them.
- **Off screen.** A transfer that isn't on the Save screen shows no notice. The TransferPill reads "1 save failed · Review" and the Transfers row shows "Failed" with **Retry** (6.16). That **Retry** runs the same recovery as the Dock primary below. When the recovery needs a decision (Settings, storage), it shows the matching toast from 8.9.

**Copy**

| Condition | Mock | Tone · icon | Title | Body |
|---|---|---|---|---|
| `download_failed` after some bytes | 5002 | Danger · `circle-alert` | "Download stopped at 62%" | "The connection to X dropped." |
| `download_failed` before the first byte, with an HTTP status | 5015 | Danger · `circle-alert` | "Couldn't start the download" | "X didn't send the file." |
| `download_failed` before the first byte, connection error | — | Danger · `circle-alert` | "Couldn't start the download" | "The connection to X dropped." |
| `storage_full`, one item | 5005, 5006 | Warning · `hard-drive` | "Not enough space" | "Free up about 17 MB to save this video." ("this GIF", "this photo") |
| `storage_full`, a batch before anything saved | — | Warning · `hard-drive` | "Not enough space" | "Free up about 92 MB to save these items." |
| `storage_full`, a batch after some items saved | — | Warning · `hard-drive` | "Not enough space" | "Saved 2 of 4. Free up about 64 MB more." |
| `permission_denied`, blocked: iOS after a denial, Android 10 and older after "Don't ask again" | 5007 | Warning · `lock` | "X Video can't add to Photos" (Android: "X Video can't add to Gallery") | iOS: "Turn on Photos access in Settings." Android: "Turn on Storage access in Settings." |
| `permission_denied`, can ask again (Android 10 and older only) | — | Warning · `lock` | "X Video can't add to Gallery" | "X Video needs storage access to save." |
| `save_failed` | 5008 | Danger · `triangle-alert` | "Couldn't save to Photos" (Android: "Couldn't save to Gallery") | "The video is safe in your Library." ("The GIF is…", "The photo is…", "The items are safe in your Library.") |
| `unknown` during a transfer: anything else `src/core/downloads.ts` catches, such as the finished file failing to move into the Library (`moveToLibrary()`) | 5016 | Danger · `circle-help` | "Couldn't finish this save" | "X Video hit an unexpected problem." |

- The size in a `storage_full` body is the shortfall: expected size × 1.1 + `SPACE_MARGIN_BYTES` (50 × 1024 × 1024 bytes) − free space. That is the same test `ensureSpace` runs in `src/core/downloads.ts`. It uses `formatBytes` and never shows less than "1 MB". Example: the 1:27 reference video at 1080p (~24 MB, 23.9 MB estimated) with 62 MB free needs 23.9 × 1.1 + 52.4 = 78.7 MB, so the body reads "about 17 MB". Its 480p (~6 MB) needs 59.0 MB and fits, so the primary is **Save in 480p**.
- A batch that stops with no item saved uses the batch's overall percentage in the title: 21.4 of 118 MB reads "Download stopped at 18%".

**Behavior**

| Condition | Dock primary | Mini bar | Automatic retry | Haptic |
|---|---|---|---|---|
| `download_failed` after some bytes | **Retry** (`rotate-ccw`). Android: resumes from the kept bytes. iOS: starts again from 0. | Android: kept share. iOS: hidden. | Android: one silent resume 1500 ms after a connection error; while it runs, the Charge stays in its stall state ("Waiting for X…"). iOS: none, because a silent restart would move the fill backward. On both, if the phone is offline, the download pauses instead (9.6). | `error` |
| `download_failed` before the first byte | **Retry** | Hidden | HTTP 403, 404 or 410: X Video fetches the post again (bypassing the cache) and starts once more with the fresh media URL. Connection error: one silent retry after 1500 ms. | `error` |
| `storage_full`, a smaller variant of a single video fits | **Save in 480p**: the largest variant that fits. It deletes the kept bytes of the bigger file and starts at once (`start`). | Kept share, or hidden | None. When the app returns to the foreground, space is checked again; if it's now enough, the primary becomes **Retry**. | `warning` |
| `storage_full`, nothing smaller fits, or a GIF, photo or batch | **Manage storage** (pushes Settings › Library storage) when Library files take 50 MB or more; otherwise **Retry** | Same | Same | `warning` |
| `permission_denied`, blocked | **Open Settings** (`Linking.openSettings()`) | 100% | When the app returns to the foreground with access granted, the save runs by itself | `warning` |
| `permission_denied`, can ask again | **Allow access**: asks again with the system prompt | 100% | — | `warning` |
| `save_failed` | **Share instead**: the system share sheet with the file and its MIME type (`shareAsync`) | 100% | One silent retry 1000 ms later, before the notice appears | `error` |
| `unknown` | **Retry**. A finished download that's still on disk is reused, so only the remaining steps run. | 100% when the file is complete, otherwise hidden | None | `error` |

- Space is enough when free space ≥ expected size × 1.1 + `SPACE_MARGIN_BYTES`. Bytes held by a "Clear library files" or "Remove file" still in its Undo window count as free; **Retry** and **Save in 480p** commit that action first (its Undo bar exits).
- **Save in 480p** shows the real label of the variant it picks ("Save in 720p", "Save in 320p"). For a variant without a resolution, the label is "Save smaller version".

**Not errors**

- **Stall.** The Charge waits honestly (4.3, 9.5). After 20 s with no bytes while online, the download is resumed once, silently. After 20 s more it stops with `download_failed` ("Download stopped at 62%").
- **Offline during a download.** A pause, not a failure (9.6, row 17).
- **iOS limited Photos access.** X Video asks only for add-only access (`requestPermissionsAsync(true)`), which is separate from the "Limited" library access other apps use. Saving works, so nothing shows.
- **The first save on iOS.** The system prompt shows the purpose string (10.5) while the Charge reads "Saving to Photos…". Android 10 and older ask once at this point (7.6).

### 8.8 Partial batches

A batch that ends with at least one saved item and at least one failed item enters `partial` (row 25).

| Element | Value |
|---|---|
| Notice | Warning · `circle-alert`, title only. "Saved 3 of 4 · 1 couldn't download" when every failure happened while downloading. "Saved 3 of 4 · 1 couldn't be saved" when any failure happened while saving. |
| Primary | **Retry 1 item** or **Retry 2 items**. Retries only the failed items: downloads resume from their kept bytes (Android) or start again (iOS), and saves retry from their kept files. Haptic `start`. |
| Side slot | Dismiss × goes to `done` and keeps the saves |
| Tiles | Saved tiles keep their check disc. Failed tiles show the retry disc (6.12); a tap retries that item alone. |
| Haptic | `warning` |
| Screen reader | "Saved 3 of 4. 1 couldn't download." |
| Off screen | TransferPill "1 save failed · Review" |
| Mock | 5009 |

- Unavailable items are never selected, so they never count as failures.
- A batch where nothing saved is not `partial`. It shows the 8.7 notice for its first failure, with **Retry**.
- `storage_full` and `permission_denied` stop the whole batch. Items already saved stay saved, and the 8.7 notice shows with its batch copy. These are never shown as `partial`.
- When **Retry** saves the rest, the batch ends in `done` as usual, with the total size of every saved item.

### 8.9 Library, Player and app-level errors

| Situation | Where | Icon | Copy | Action | Duration | Haptic |
|---|---|---|---|---|---|---|
| Save to Photos Again: access is off | Toast | `lock` | "Allow Photos access to save" (Android: "Allow storage access to save") | **Open Settings** | 5000 | `warning` |
| Save to Photos Again: Photos refused the file | Toast | `triangle-alert` | "Couldn't save to Photos" (Android: "Couldn't save to Gallery") | **Share instead** | 5000 | `error` |
| Save to Photos Again, or a re-download: not enough space | Toast | `hard-drive` | "Not enough space to save" | **Manage storage** | 5000 | `warning` |
| Re-download of a removed file fails for a reason that won't change (`not_found`, `unavailable`, `no_media`) | Row line 3, then a toast when the row is tapped | `circle-alert` | Row: "Couldn't download · Tap to retry". Tap: a toast with the error's title from 8.2, 8.4 or 8.5, such as "These posts are protected" | **Open in X** | 5000 | None |
| Re-download fails for any other reason | Row line 3 | `circle-alert` | "Couldn't download · Tap to retry". A tap retries. | — | — | `error` |
| Re-download while offline | Row line 3 | — | "Waiting for connection". It starts by itself on reconnect. | — | — | None |
| The file won't play | Player state (6.26) | `circle-alert` | "Can't play this file" / "It may be damaged. Download it again to replace it." | **Download again** | — | None |
| The file is gone | Player state (6.26) | `cloud-download` | "This file was removed" / "It's still in your history. Download it again to watch." | **Download again** | — | None |
| Deep link to a missing item | Toast over the Library | — | "That item isn't in your Library anymore" | — | 2500 | None |
| Open in X, Source code, Known problems or Check for updates can't open | Toast | — | "Couldn't open the link" | — | 2500 | None |
| Sharing isn't available (`Sharing.isAvailableAsync()` is false) | Toast | — | "Sharing isn't available here" | — | 2500 | None |
| Bulk Save to Photos in the Library, some items refused | Toast | `triangle-alert` | "Saved 3 of 4 to Photos" (Android: "Saved 3 of 4 to Gallery") | — | 2500 | `warning` |
| The Library can't be read (`useLibrary` `loadFailed`, `loadError: 'unreadable'`) | The Library canvas (7.3): EmptyState layout with `circle-alert` 40 in place of the illustration; a load card at the top of the list instead when items were saved since launch | `circle-alert` | "Couldn't open your Library" / "Your saved files are still on this phone. Try again, or restart X Video." | **Try again** (M secondary in the EmptyState layout, S tertiary in the card; calls `retryLoad()`) | Until it loads | None |
| The Library was saved by a newer version of X Video (`loadFailed`, `loadError: 'newer'`, from `NewerDataError`). Nothing is saved over it, not even after a retry. | Same places | `circle-alert` | "Your Library needs a newer X Video" / "A newer version of X Video saved it, and it's safe on this phone. Until you update, new saves stay in the Library only until X Video closes." | **Check for updates** (same sizes; opens `{repository}/releases/latest`, 8.2). No **Try again**: a retry can't succeed before an update. | Until the app is updated | None |
| The Library was unreadable and started over (`libraryReset`) | A card at the top of the Library list, or above the EmptyState when the new Library is empty, styled like the 6.17 tip row | `info` | "Your Library couldn't be read, so X Video started a new one. Files in Photos aren't affected." (Android: "…Files in Gallery aren't affected.") | × "Dismiss" (calls `dismissReset()`) | Until dismissed; the flag isn't saved, so it never returns after a relaunch | None |
| Settings can't be read (`useSettings` `loadFailed`, `loadError: 'unreadable'`) | A load card at the top of the Settings main page | `info` | "Couldn't load your settings" / "X Video is using the defaults. Changes won't be kept until they load." | **Try again** (S tertiary, calls `retryLoad()`) | Until they load | None |
| Settings were saved by a newer version of X Video (`loadError: 'newer'`) | Same card | `info` | "Your settings need a newer X Video" / "A newer version of X Video saved them. Until you update, X Video uses the defaults and doesn't save changes." | **Check for updates** (S tertiary) | Until the app is updated | None |
| Delete, Remove file, Clear history or Clear library files while the Library can't be read (either `loadError`) | Each control | — | Disabled, never hidden (except Select and swipe, below). The two Clear rows (Settings' Storage section and the Storage page) show the subtitle "Available once your Library opens". Disabled buttons take the same text as their accessibility hint. | — | Until it loads | None |
| A deferred delete or clear fails on disk | Nothing | — | — | The next launch's reconcile removes what's left | — | — |

- **Load cards.** The 6.17 `OneTimeLine` surface (`bg.surface`, `elevation.e1`, radius 20, padding 12 vertical and 14 horizontal) at the list's width, 12 pt below the header. Inside: the 16 pt icon in `text.secondary`, a 10 pt gap, then a column with the title (`subhead` 600, `text.primary`), the body (`footnote`, `text.secondary`, no line limit) and the S tertiary button 4 pt below, leading-aligned. The `libraryReset` card has no title; its × is a 44 pt IconButton (`x` 16) at the trailing edge.
- **Why the destructive actions stop.** While `loadFailed`, the stored Library hasn't been read. `clearFiles()` would delete every file in the library folder, including the files of the unread entries, and `clearHistory()` or a delete would be undone when the stored Library loads and merges back. So every action that deletes waits until the Library opens:
  - Library rows: the Delete and Remove File menu items are disabled (`Link.MenuAction` `disabled` on iOS, `attributes: { disabled: true }` in `MenuView` on Android), `ReanimatedSwipeable` gets `enabled={false}`, and the row's `accessibilityActions` drop Remove file and Delete.
  - The Library header hides Select, so the select toolbar can't open.
  - The Player toolbar's Delete and the Details sheet's **Delete** are disabled.
  - Settings: **Clear library files** and **Clear history** are disabled in the Storage section and on the Library storage page (7.5).
- **Cancel while saving to Photos** stays disabled in every state (4.3, 8.10).

### 8.10 Cancellation (no error UI)

`cancelled` is never shown. What the user sees instead:

| Action | Result |
|---|---|
| Cancel × during a download | `pauseAsync()`, then the Undo bar "Download canceled" (9.6). Haptic `tap`. |
| Cancel × on a batch | Every unfinished item pauses. Undo bar "Canceled 3 items", or "Canceled 2 items · 2 saved" when some items had already saved (8 s). |
| Cancel all in the Transfers sheet | Same as a batch. The Undo bar shows inside the sheet (7.9). |
| Cancel × during `saving` | Disabled (4.3). A save to Photos can't be stopped. |
| The input's × during `resolving` (labeled "Cancel") | The request is aborted and the screen returns to `idle`. Haptic `tap`. No toast. |
| A new link during `resolving` | The old request is aborted silently |
| A new link during a transfer | Nothing is canceled. The transfer moves to the TransferPill (2.5). |
| Leaving the Save tab, or the app going to the background | Nothing is canceled |

### 8.11 Retry and timeout policy

| Operation | Timeout | Silent retries (no UI change) | Automatic retries the user sees | Limits |
|---|---|---|---|---|
| Post request (embed endpoint) | 15 s, the engine default. Then `network` with `detail: 'timeout'`. | One, 1500 ms later, for a `network` failure that arrives within 10 s of the request (DNS failure, connection reset, HTTP 5xx). Never for timeouts, 4xx, `x_changed` or `rate_limited`. The skeleton and the hint timeline keep running (9.3). | `rate_limited` ≤ 90 s when the countdown ends. `offline` and `network` on reconnect. | 3 automatic rate-limit retries in a row, then manual only |
| Short link (t.co, pic.x.com, pic.twitter.com) | 15 s per hop, at most 3 hops | Same as the post request, per hop | Same | — |
| Media download | None overall. Stalled after 2 s without bytes (4.3). | Android only: one resume 1500 ms after a connection error part-way (iOS keeps no bytes after an error, 8.7). Both: one resume after 20 s stalled while online (`pauseAsync()`, then `resumeAsync()`, on the running task). One fresh fetch of the post and a restart for HTTP 403, 404 or 410 before the first byte. | Offline: paused, resumed 500 ms after reconnect (9.6) | Each budget is spent once per attempt. **Retry** starts a new attempt with a fresh budget. |
| Save to Photos | None | One, 1000 ms later, for `save_failed` | After **Open Settings**, when the app returns with access granted | — |
| Images (avatars, thumbnails, posters) | expo-image defaults | expo-image's own | — | Fallback icons (9.8) |

- A connection error counts as "offline" when expo-network reports no connection within 1000 ms of it. Then the offline rules apply instead of the error.
- Timers for automatic retries stop when their error leaves the screen. Nothing retries for a post the user has moved away from, except transfers, which belong to the downloads store.

### 8.12 QA scenarios

Every row of 8.2–8.9 can be reached on demand. Existing mock IDs come from `src/engine/mock.ts`. The new IDs below are added there with the same pattern: a fixture, a scripted error, or a URL mark. URL marks work like `MOCK_SLOW_MARK`: `downloader.web.ts` and `saver.web.ts` read them, and so do the native downloader and saver, but only in builds with `EXPO_PUBLIC_ENGINE=mock`. In those builds the native downloader also handles `MOCK_FAIL_HOST` the way `downloader.web.ts` does: it fetches the same path from `video.twimg.com` and stops with a connection error at 42%, so 5002 and 5009 show the after-some-bytes notice ("Download stopped at 42%") on devices too. Without this, the `.invalid` host would fail before the first byte.

**New mock scenarios**

| ID | Label | Outcome |
|---|---|---|
| 4105 | Withheld in a country | Fixture `tombstone-withheld.json`: "This Post from @nasa has been withheld in Germany in response to a legal demand. Learn more" |
| 4106 | Deleted post | Fixture `tombstone-deleted.json`: "This Post was deleted by the Post author. Learn more" |
| 4107 | Post not available | Fixture `tombstone-other.json`: "This media has been disabled in response to a report by the copyright owner." |
| 4202 | Link preview only | Fixture with a `summary_large_image` card and no media |
| 4203 | Poll | Fixture with a `poll2choice_text_only` card |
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
| 5016 | Transfer stops unexpectedly | Post 1001 with `#xvideo-mock-unknown`: after the last byte, `downloads.ts` throws a plain `Error`, which becomes `unknown`, before the file moves into the Library. **Retry** then succeeds. |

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
| Real Photos denial | iOS: Settings › X Video › Photos › None. Android 10: deny the prompt twice, the second time with "Don't ask again". |
| Relaunch and return | Section 9.7, table "QA" |

---

## 9. Loading catalog

### 9.1 Rules

1. **Instant when cached.** A post resolved in the last 10 minutes (the `usePost` cache, 40 entries) goes straight to `ready` in the frame the link arrives. No skeleton, no "Finding post…".
2. **Shape first.** Anything slower shows the shape of what's coming: the PostCard skeleton from 60 ms, Library skeleton rows after 300 ms. Spinners appear only inside the control that is busy.
3. **No flicker.** A spinner that has appeared stays at least 300 ms. A wait that ends before a spinner's threshold shows nothing. The PostCard skeleton has no minimum: it has the card's shape, so the swap reads as content arriving.
4. **Honest hints at fixed times.** Resolve hints change at 4 s and 7 s. Nothing shows a percentage that wasn't measured.
5. **Determinate only when measured.** Progress is determinate only with a total: the real one from Content-Length, or the engine's estimate, which is capped at 95% (4.3). Without either, progress is indeterminate.
6. **Loading never blocks.** The input accepts a new link during any wait, and the new link wins.
7. **Quiet for screen readers.** Busy containers set `accessibilityState={{ busy: true }}`. Only the 7 s hint and the result are announced.

**Thresholds** (`src/core/timings.ts`, shared by the core and the UI)

| Name | ms | Use |
|---|---|---|
| `skeletonDelay` | 60 | PostCard skeleton starts fading in (4.3) |
| `spinnerDelay` | 300 | Player spinner, Library skeleton rows, the Storage spinner, slow Save to Photos Again |
| `spinnerMin` | 300 | A spinner that has appeared stays at least this long |
| `stillLooking` | 4000 | "Still looking…" (existing `SLOW_AFTER_MS` in `src/core/posts.ts`) |
| `slowConnection` | 7000 | "Slow connection. Still trying…" and the skeleton footnote |
| `requestTimeout` | 15000 | One embed or short-link request (engine default) |
| `silentRetry` | 1500 | Delay before a silent retry (8.11) |
| `stall` | 2000 | No bytes for this long = stalled (`dur.stall`) |
| `stallResume` | 20000 | Stalled this long while online: one silent resume |
| `stallFail` | 40000 | Stalled this long while online: `download_failed` |
| `speedAfter` | 1000 | The speed appears in the caption after this much transfer time |
| `etaStable` | 1500 | The ETA appears once it has been stable this long |
| `savingMin` | 300 | Shortest saving beat (4.3) |
| `reconnectDelay` | 500 | Wait after a reconnect before resuming or retrying |
| `progressEvent` | 120 | Fastest progress event rate (existing `PROGRESS_INTERVAL_MS`) |

### 9.2 Launch and hydration

| Moment | What shows |
|---|---|
| Cold launch | The native splash while settings and the Library hydrate. The cap is 2500 ms; typical is under 300 ms (4.3). |
| First frame | The Save screen, fully laid out. Recents use thumbnails from the memory and disk cache. No spinners. |
| Thumbnails that missed the cache | `bg.field` until decoded, then a 150 ms fade |
| A thumbnail that fails to load | Its fallback icon (9.8) |
| The Library tab before hydration ends | 6 skeleton rows once hydration has run 300 ms past the splash (6.23) |
| Cold launch from a share | The first frame is `resolving`, with the skeleton already fully visible and no 60 ms fade (4.3) |
| Clipboard check | 300 ms after the app becomes active. Nothing shows unless a link is found (6.3). |
| Transfer reconcile (9.7) | Runs after the first frame. The TransferPill fades in (160) when it finishes, if there is anything to show. |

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
| 15000 | Request | Times out. The `network` card shows next (8.2), with no silent retry (8.11). |
| R | PostCard | Ready (4.3). Images are never awaited: as soon as the post's JSON arrives, the avatar and the media thumbnails are prefetched with `Image.prefetch(urls, 'memory-disk')`, and each cross-fades in over 150 ms as it decodes. |

- **Short links** take up to 3 hops of 15 s each. The hint timeline runs from the original arrival and is never reset per hop.
- **A silent retry** (8.11) keeps the skeleton and the timeline running, with no reset.
- **Retry, Retry now and automatic retries** that the user sees restart the timeline at 0, with the skeleton (Recovery, 4.3).
- **Flags.** `usePost` already exposes `slow` at 4000 ms. It gains a second flag, `verySlow`, at 7000 ms.
- **Reduce Motion.** The skeleton is static and spinners become a static `loader-circle` (4.5).
- **Mocks.** 1001 resolves after 900 ms. 5003 after 4000 ms, right at the "Still looking…" threshold, so that hint may not show. 5012 after 9000 ms shows both hints.

### 9.4 Number formats

All formatters live in `src/engine/format.ts`. They are pure and deterministic and don't use `Intl`: the app is English-only in v1, and `Intl` output differs between Hermes builds and OS versions. Numbers that update in place use tabular digits (the `numeric.*` type roles). Formatter output is copy too, so the copy test samples it (8.3.4).

**Unchanged** (existing functions, current behavior)

| Function | Rule | Examples | Used for |
|---|---|---|---|
| `formatBytes(bytes, { approximate })` | Decimal units (1000-based): B, KB, MB, GB, TB. Bytes as whole numbers. Under 10 in the unit: one decimal, with a trailing ".0" dropped. 10 and over: whole numbers. Rounding carries to the next unit. `approximate` adds "~". | 900 → "900 B"; 2_400_000 → "2.4 MB"; 24_117_248 → "24 MB"; 999_600 → "1 MB"; 3_400_000_000 → "3.4 GB"; approximate → "~118 MB" | Save labels, captions, notices, the done notice, Library meta lines, the Library summary, Storage, quality rows |
| `formatSpeed(bytesPerSecond)` | `formatBytes` + "/s". Empty at 0. | "2.1 MB/s", "850 KB/s" | Charge caption |
| `formatEta(seconds)` | Rounded up. Under 60 s: "{n} s left" (at least 1). Under 60 min: "{n} min left". Otherwise "{h} h {m} min left", or "{h} h left" on the hour. | "5 s left", "21 s left", "2 min left", "1 h 5 min left" | Charge caption |
| `formatDuration(ms)` | m:ss, or h:mm:ss from one hour | "0:05", "1:27", "1:02:03" | Type badges, quality subtitles, the Player, Details |
| `formatCount(n)` | Under 1000 as is. Then K, M and B: one decimal under 100 ("12.8K"), whole from 100 ("128K"), trailing ".0" dropped | "999", "1.2K", "12.8K", "33.7K", "128K", "1.3M" | Stats row |
| `formatPercent(fraction)` | Rounded down, clamped to 0–100 | 0.6219 → "62%"; 0.999 → "99%" | The Charge, rings, the TransferPill, DownloadCard headers |

**New** (added to `src/engine/format.ts`; `formatBytes` itself doesn't change)

| Function | Rule | Examples | Used for |
|---|---|---|---|
| `formatBytePair(done, total, { approximate })` | The unit comes from `total`. Each number gets one decimal under 100 in that unit and none from 100; a trailing ".0" is kept. `done` rounds down, so the pair never reads complete before the last byte. `total` rounds to nearest. `approximate` puts "~" before the total. | (14_930_000, 24_010_000) → "14.9 of 24.0 MB"; (400_000, 24_010_000) → "0.4 of 24.0 MB"; (54_200_000, 118_000_000) → "54.2 of 118 MB"; (412_000, 900_000) → "412 of 900 KB"; estimated total (14_930_000, 23_925_000) → "14.9 of ~23.9 MB" | The Charge's right label, the captions "14.9 of 24.0 MB · waiting" and "Paused at 62% · 14.9 of 24.0 MB", batch captions, DownloadCard rows |
| `formatBytesPrecise(bytes)` | One number with the pair's rule | "24.0 MB", "4.3 MB", "118 MB", "3.4 GB" | "24.0 MB downloaded", the right label when there is no total ("14.9 MB"), Details "Size" |
| `formatBitrate(bitsPerSecond)` | Decimal units. From 1,000,000 bits/s: Mbps with one decimal, a trailing ".0" dropped. Under that: whole kbps, rounded down, so it never reads "1000 kbps". Empty at 0 (GIF variants carry 0). | 2_200_000 → "2.2 Mbps"; 1_100_000 → "1.1 Mbps"; 550_000 → "550 kbps"; 280_000 → "280 kbps" | Quality rows, line 2 (6.14); Details "Quality" (7.9) |
| `formatCountdown(ms)` | Rounded up to whole seconds, as m:ss | 24_000 → "0:24"; 165_000 → "2:45"; 600_000 → "10:00" | "Retry now · 0:24" |
| `formatWait(ms)` | Rounded up. Up to 90 s: "{n} s". Over 90 s: "{n} min". | "24 s", "3 min" | "Retrying in 24 s", "Try again in 3 min" |
| `formatRelativeTime(date, now)` | Local time. Under 1 min, or up to 5 min in the future (clock skew): "now". Under 60 min: "{m}m". Under 24 h: "{h}h". Both rounded down. Same calendar year: "Mar 3". Earlier years: "Mar 3, 2024". | "now", "5m", "2h", "Mar 3", "Mar 3, 2024" | PostCard header, Library rows, the Player title |
| `formatShortDate(date, now)` | "Mar 3" in the current year, "Mar 3, 2024" otherwise | "Mar 3", "Mar 3, 2024" | Stats row |
| `formatDateTime(date, uses24h)` | "Dec 11, 2026, 14:02" with a 24-hour clock, "Dec 11, 2026, 2:02 PM" with a 12-hour clock. The clock comes from `useCalendars()[0].uses24hourClock` (expo-localization), which re-renders when the setting changes. `null` means 24-hour. | "Dec 11, 2026, 14:02", "Dec 11, 2026, 2:02 PM" | Details "Posted" and "Saved" |
| `formatSectionTitle(date, now, firstWeekday)` | "Today", "Yesterday", then "Earlier this week" from the first day of the current week until the day before yesterday. The week starts on `useCalendars()[0].firstWeekday` (1 = Sunday; `null` means Monday). Anything older: the month and year. | "Today", "Yesterday", "Earlier this week", "December 2026" | Library section headers |
| `formatDate(date)` | Always with the year | "Dec 13, 2026" | What's new |
| `formatSavedAgo(date, now)` | "Saved just now" under 1 min, "Saved {n} min ago" under 60 min, "Saved {n} h ago" under 24 h, then "Saved Dec 11" | "Saved 2 min ago" | Transfers, "Done" rows |
| `formatInteger(n)` | Whole number with comma thousands separators | 33_700 → "33,700" | Spoken stats, counts of 1000 or more ("1,204 items") |
| `plural(count, forms)` | `count === 1` picks `one`, anything else `other`. English only, no `Intl.PluralRules`. | — | Every `{ one, other }` key (10.4) |

- Month names are fixed English arrays: "Jan" to "Dec", and "January" to "December".
- Dates use the device's time zone (`Date` local time). The relative and short forms always compare calendar days in local time.

**Spoken forms** (`spoken*` functions next to each formatter, for accessibility labels and values)

| Shown | Spoken |
|---|---|
| "24 MB", "~24 MB" | "24 megabytes", "about 24 megabytes" |
| "14.9 of 24.0 MB" | "14.9 of 24 megabytes" (a trailing ".0" is dropped) |
| "900 B", "850 KB", "3.4 GB" | "900 bytes", "850 kilobytes", "3.4 gigabytes". Exactly 1 reads "1 megabyte". |
| "62%" | "62 percent" |
| "1:27", "1:02:03" | "1 minute 27 seconds", "1 hour 2 minutes 3 seconds" |
| "now", "5m", "2h", "Mar 3" | "just now", "5 minutes ago", "2 hours ago", "March 3" |
| "33.7K" | "33,700" (from the exact count) |
| "2.1 MB/s · 5 s left" | "2.1 megabytes per second, 5 seconds left" |
| "2.2 Mbps", "550 kbps" | "2.2 megabits per second", "550 kilobits per second" |
| "0:24" (countdown) | "24 seconds" |
| "@nasa" | "at nasa" |

### 9.5 Transfer phases

The Charge (4.3, 6.15) and the batch rings show these phases.

| Phase | Trigger | Left label | Right label | Caption | Fill |
|---|---|---|---|---|---|
| Starting | Save pressed | "0%" | "Starting…" | — | The 56 pt seed |
| Waiting for a slot | The save on screen starts behind 2 other running transfers | "0%" | "Starting…" | "Another save is still running" | Seed |
| First bytes | The response headers arrive | "0%" | "0.4 of 24.0 MB" | — | Real progress |
| Running | The speed is known after 1 s | "62%" | "14.9 of 24.0 MB" | "2.1 MB/s" | Real progress |
| ETA stable | ETA samples agree for 1.5 s | Same | Same | "2.1 MB/s · 5 s left" (9.1 MB at 2.1 MB/s is 4.3 s, rounded up) | Same |
| Estimated total only (no Content-Length) | — | Percent of the estimate, held at "95%" at most | "14.9 of ~23.9 MB" | Speed only, no ETA | Capped at 0.95 |
| No total at all | — | Hidden | "14.9 MB" | Speed only | Seed, with the sheen still passing |
| Stalled | 2000 ms without bytes | Unchanged | "Waiting for X…", or "Waiting for connection…" when offline | "14.9 of 24.0 MB · waiting" | Opacity 0.7 |
| Stalled 20 s, online | — | Same | Same | Same | One silent resume (8.11) |
| Stalled 40 s, online | — | "Stopped at 62%" | — | — | `download_failed` (8.7) |
| Saving to Photos | Last byte | Centered "Saving to Photos…" (Android: "Saving to Gallery…") | — | "24.0 MB downloaded" | 100% |
| Saving to Library only (Save to Photos off) | Last byte | Centered "Saving to Library…" | — | "24.0 MB downloaded" | 100% |
| Done | 4.3 Phase C | — | — | — | — |

- **Queue.** At most 2 transfers run at once (`MAX_CONCURRENT`). The save on the Save screen goes to the front of the queue but never stops one that's running.
- **Speed** is the existing moving average (0.7 old, 0.3 new) over progress events. It hides below 1 KB/s and while stalled.
- **ETA** is remaining bytes divided by the speed. It appears once three samples at least 500 ms apart agree within ±25%, recomputes once per second, and hides while stalled. The caption text swaps without animation (4.3).
- **Update rates.** Progress events arrive up to about 8 times per second, and the fill tweens over 130 ms (4.3). The labels update on each event. The caption and the TransferPill text change at most once per second.
- **Batches.** The right label reads "2 of 4 saved". The caption reads "54.2 of 118 MB · 3.1 MB/s · 21 s left": the pair, speed and ETA across every selected item. Until the ETA settles, or with an estimated total, it keeps the pair: "54.2 of ~118 MB · 3.1 MB/s" (`progress.caption.batchSpeed`). Queued tiles show `clock` (6.12).
- **The saving beat** lasts at least 300 ms (4.3). On iOS the first save can show the system Photos prompt during this phase. The Charge simply waits.

### 9.6 Pause and resume

**`DownloadTask` contract.** Every download is a `DownloadTask` from `expo-file-system` with `onProgress` and an abort signal. A `null` result from `downloadAsync()` or `resumeAsync()` means the task was paused, never a failure. `src/core/downloader.ts` changes accordingly: today it turns `null` into `download_failed`.

| Pause | Trigger | Task | Dock | Labels | Haptic | Resume |
|---|---|---|---|---|---|---|
| Offline | expo-network reports no connection during a download, or a connection error arrives while it does (8.11) | `pauseAsync()` on each running task. Queued items stay queued. | Row 17: the warning notice with `wifi-off`, the frozen Charge, Cancel × enabled | Left "62%". Right "Waiting for connection…". Caption "Paused at 62% · 14.9 of 24.0 MB". | `warning`, once | 500 ms after expo-network reports a connection: `resumeAsync()` in queue order. The fill returns to `accent.fill` (220). No haptic. The OfflineBanner shows "Back online" for 1500 ms. |
| Cancel (the Undo window) | Cancel × | `pauseAsync()` | At C + 220 the ready layout (rows 7–13), plus the Undo bar | "Paused · 62%" on the frozen Charge until the cross-fade | `tap` | **Undo**, or Save again with the same quality and selection: `resumeAsync()`, haptic `start` |
| Relaunch (Android) | The process restarted while a partial file existed (9.7) | Rebuilt with `DownloadTask.fromSavable()` on tap | TransferPill "Paused · Resume" | Transfers row "Paused" with **Resume** | — | A tap |

**The offline notice.** A `warning` NoticeRow with `wifi-off`, the title "You're offline" (`dock.notice.offlineTitle`) and the body "Your download continues when you're back" (`dock.notice.offlineBody`), as row 17 shows.

**Offline details**
- A save pressed while offline starts paused: left "0%", right "Waiting for connection…", and the row 17 notice.
- A task that can't resume restarts from 0. That happens when iOS produced no resume data (a pause before the first byte) or rejects it, when the connection error reached an iOS task before expo-network reported the phone offline (the task failed and kept nothing, 8.7), or when the server answers 200 instead of 206. This is the only case where the fill may move backward: the Charge stays frozen while offline, then resets to the 56 pt seed (120 fade) when the download starts again and counts up.
- There is no time limit while offline. A paused download waits as long as the app keeps it, in the foreground or the background.
- Canceling during an offline pause uses the Undo flow below. **Undo** returns to the offline pause.

**The Undo window for a cancel**
- **Duration.** 5000 ms for one item. 8000 ms for a batch. 10000 ms while a screen reader is on. On Android every duration goes through `AccessibilityInfo.getRecommendedTimeoutMillis()` (6.21).
- **Messages.** "Download canceled" for one item. "Canceled 3 items" for a batch, counting the unfinished items. "Canceled 2 items · 2 saved" when some had already saved. Saved items are never undone.
- **During the window.** The job keeps its partial file and pause state. The Dock shows the ready layout. The TransferPill ignores the job. Press-and-hold or accessibility focus pauses the countdown (6.21).
- **Save during the window.** With the same quality and selection, it acts as **Undo**: the toast exits without committing and the Charge reappears at the paused value. With a different quality or selection, the cancel commits first and a new download starts.
- **Commit.** `cancel()`, the partial file is deleted and the job is removed. It happens when the window expires, when another toast replaces it, when the app goes to the background, when a different save starts (above), or when a new post replaces the Save screen. Nothing visible changes, because the Dock already shows `ready` (4.3).

### 9.7 Relaunch and return

**Job records.** `src/core/downloads.ts` writes every unfinished job to `Documents/transfers.json`: the job and batch IDs, the post ID and handle, the media key, the variant URL and label, the target `fileUri`, the total bytes, the stage, and `savable()` when paused. It writes on every status change and at most every 5 s during progress, through a temporary file and a move, so a crash never leaves half a file.

**Startup reconcile.** `initDownloads()` no longer calls `clearTempDownloads()` blindly. It calls `reconcileTransfers()` after the first frame:

| Found at launch | Android | iOS |
|---|---|---|
| An unfinished download whose partial file has more than 0 bytes | **Paused.** TransferPill "Paused · Resume"; Transfers row "Paused" with **Resume**. A tap rebuilds the task with `DownloadTask.fromSavable({ url, fileUri, isDirectory: false, resumeData: String(partialSize) })` and calls `resumeAsync()`, which sends a Range request. Nothing resumes without the tap: the process may have died because the user swiped X Video away. | **Interrupted.** The partial file is deleted. Resume data from a killed process can't be reused, and expo-file-system doesn't hand a background session's result to a new process. |
| An unfinished download with no partial file | **Interrupted** | **Interrupted** |
| A finished download that wasn't saved yet (the process died while saving) | **Ready to save**, below | **Ready to save** |
| A temporary file no job refers to | Deleted | Deleted |

- **Interrupted.** The Transfers row reads "Interrupted" with **Download again** (6.16). The TransferPill reads "1 save interrupted · Review" with `circle-alert` in `text.secondary`, because nothing failed: the app stopped. A tap opens `/transfers`.
- **Ready to save, already saved.** The process can stop after Photos took the file but before the job's record said so. Before saving such a row, the store checks the Library: an entry for the job's file that says "In Photos" and was made or updated after the job began means the save finished, so the row turns Saved without saving a second copy. Photos itself can't be asked (add-only access on iOS, no read access on Android, 11.6), so a save that finished as the process stopped, before the app heard back from Photos, still saves again.
- **Download again** fetches the post again with the cache bypassed, for fresh media URLs. It saves at the job's quality label, or the closest lower variant when that label is gone. It shows the usual Charge (on the Save screen) or ring (in the sheet and the pill). A resolve error turns the row into "Unavailable" for `not_found`, `unavailable` and `no_media`, and "Failed" with **Retry** for anything else.
- **A Library re-download** interrupted by a relaunch returns its row to "File removed · Tap to download again".
- **Retention.** Interrupted and Ready to save rows stay until the user acts on them, taps "Clear finished", or they're 7 days old. A Paused row's partial file is deleted with its row.

**Returning to a running app**

| Case | What happens |
|---|---|
| A transfer is still running | Nothing special. The Charge or the TransferPill continues from the downloads store. |
| iOS: a download finished while the app was in the background | Downloads use `deferBackgroundSessionCompletion: true`. On completion, JS moves the file into place and calls `acknowledgeBackgroundCompletionAsync()` in a `finally`, within the system's 25 s deadline. The save to Photos then runs at the next AppState `active`. It runs by itself when no permission prompt is needed (access already granted, or Save to Photos off), or when the Save screen shows that post. Otherwise the job waits as **Ready to save**: TransferPill "1 download ready · Save", Transfers row with **Save**. The tap saves, so the system prompt appears in context. |
| A transfer failed while the app was away | Its notice (on screen) or the TransferPill (off screen) is already there on return. The haptic doesn't play (8.1). |
| An offline pause while away | It continues. On Android the download resumes in the background when the connection returns, while the process lives. On iOS it resumes when the app is active again. |
| An Undo window open when the app left | It committed at `background` (6.21) |
| `done` at least 2 s old, with a newly copied link | The clipboard notice appears (2.5) |

**QA**

| Scenario | Steps | Expected |
|---|---|---|
| Android, swiped away | Save 5003 and swipe X Video away from Recents at about 40%. Reopen it. | TransferPill "Paused · Resume". The tap continues from about 40%. |
| Android, partial deleted | As above, then delete the app's cache in system settings before reopening | "1 save interrupted · Review", and the row "Interrupted" with **Download again** |
| iOS, killed | Save 5003, swipe X Video away at about 40%, reopen | "1 save interrupted · Review" |
| iOS, finished in the background | Before X Video has Photos access, save a long video on a real network, go home at 10%, return after it finishes | TransferPill "1 download ready · Save". The tap shows the system prompt, then saves. With access already granted, the save runs by itself on return. |

### 9.8 Other loading states

| Where | While loading | Threshold | When it fails |
|---|---|---|---|
| Avatars (PostCard, DownloadCard, the no-media mini preview) | `bg.field` circle, or a rounded square for organizations: radius 10 at 40 pt, 6 in the 24 pt avatars (the same quarter of the side) | Fade 150 ms; cache hits are instant | `user` 20 in `text.tertiary` (16 in the 24 pt avatars) |
| Avatar with no URL (`avatarUrl` undefined: X Video loads avatars only from `pbs.twimg.com` and drops any other host) | The monogram at once, with no request and no fade | — | — |
| Thumbnails (recents, Library, tiles, MediaList, DownloadCard) | `bg.field`, or `thumbnail.small` where the post provides one. Library grid tiles sit on the canvas, so they use `skeleton.base` instead (3.1.5). | Fade 150 ms; cache hits are instant | `film` (video, GIF) or `image` (photo), 20 in `text.tertiary`, centered on the same fill |
| Empty thumbnail URL (`''`: X gave no image on `video.twimg.com` or `pbs.twimg.com`; a Library item's `thumbnailUrl` can be `''` too) | The failure look of the row above at once, with no request and no fade. MediaHero: 6.9. The Player has no poster: `player.bg` until the first frame, with the usual spinner rule. Link.Preview (6.25) shows the same fallback on `bg.field` at the item's aspect ratio. `Image.prefetch()` skips empty URLs. | — | — |
| MediaHero | `thumbnail.small` as the placeholder | Cross-fade 150 ms | `film` or `image` 28 on `bg.field` |
| Player | The poster | A 32 pt spinner after 300 ms of loading or buffering; once shown, at least 300 ms | "Can't play this file" (8.9) |
| Storage page total | "Calculating…" | A spinner after 300 ms, then at least 300 ms (7.5) | The total reads "—", with the caption "Couldn't measure storage" |
| Library hydration | The splash, then 6 skeleton rows after 300 ms | 6.23 | "Couldn't open your Library" (8.9) |
| Library re-download | A 28 pt ring over the thumbnail and "Downloading… 62%" | At once | 8.9 |
| Library search | Results after a 150 ms debounce, computed locally | — | — |
| Save to Photos Again (Library row, Player toolbar) | Nothing under 300 ms; then the row's 28 pt ring (indeterminate) or the toolbar button's loading state | 300 ms | Toasts (8.9) |
| Quality sheet | Ready on its first frame. Sizes are the engine's estimates; nothing is requested. | — | — |
| Transfers, Details, Settings, share-help, What's new, Licenses | Ready on the first frame (local data) | — | — |
| Copy error details (crash screen) | "Copied" for 2 s (7.7) | — | — |
| Clear library files, Clear history, Delete, Remove file | Instant: the work is deferred (6.21) | — | Silent (8.9) |

**Avatar monogram.** The fallback for an author with no usable avatar:
- The same shape and size as the avatar (circle, or for organizations radius 10 at 40 pt and 6 at 24 pt), filled `bg.field`.
- One character, centered: the first letter or digit of the display name, else of the handle, uppercased with `toLocaleUpperCase()`. `headline` (17 pt, 600) in the 40 pt avatar, `caption` 600 (12 pt) in the 24 pt avatars, in `text.secondary`, with `allowFontScaling={false}` because the shape doesn't grow.
- When that character is "X", or when neither name nor handle has a letter or digit, the `user` icon (20, or 16 in 24 pt avatars) shows instead, so no X-like glyph ever appears (0.2).
- It is decorative and hidden from screen readers; the header's label already carries the name (12.1).

---

## 10. Copy deck

### 10.1 Voice and tone

X Video talks like a calm, precise tool: short, plain and specific. It says what happened and what happens next, then gets out of the way.

1. **The no-sign-in rule comes first** (8.3). No string mentions signing in, logging in, signing up, accounts, following, requesting access, verifying age or cookies. The five `privacy.*` keys in 8.3.3 are the only exception, and only for "No account" / "No accounts".
2. **Short.** Buttons are 1–3 words, plus an optional " · {size}". Captions and notice lines fit one line (8.1). Bodies are one or two sentences.
3. **Plain words.** No HTTP codes, "error", "invalid", "failed to", "URL", "request" or "server". "Failed" stands alone only as a DownloadCard status (6.16), and otherwise appears only in counts ("1 save failed · Review", "1 failed · Retry"). "Error" appears only in the crash screen's "Copy error details" (7.7). The copied crash details (`crash.details`) are written for the developer, so they may hold codes and statuses. Rule 1 still applies to them.
4. **Facts without blame.** "The connection to X dropped", not "You lost your connection". "X needs a short break", not "Too many requests". Never "Sorry" and never "Oops".
5. **Who's who.** The app is "X Video" and never says "we", "us" or "our". The service is "X". Content is a "post". The person who posted is "the author" or "@handle". Never "Tweet", "Twitter" (domain names excepted) or "user".
6. **Sentence case** for every title, button, label, menu item on Android and setting. The exceptions are fixed: iOS menu items and toolbar buttons use title case, as iOS does ("Save to Photos Again", "Remove Files", "Select All"). The eyebrows "COPIED FROM X" and "FROM X" and the tags "BEST" and "DATA SAVER" are all caps. The section headers in the quality sheet ("VIDEO 1 · 1:27") are all caps.
7. **Punctuation.**
   - A fragment has no period: titles, buttons, captions, toasts, notice titles ("Download canceled", "Looks like an X post").
   - A string with two or more sentences ends every sentence with a period ("Copied a link? Tap Paste to check it.").
   - Bodies, footnotes and privacy text are full sentences with periods.
   - No exclamation marks, anywhere.
8. **Characters.** "…" (U+2026) only for something in progress ("Finding post…", "Saving…"). " · " (a middle dot with a space on each side) between facts, at most three facts in a row. "›" for a place inside an app ("In Photos › Recents"). "×" in dimensions ("1920 × 1080"). "~" directly before an estimated size ("~24 MB"). Apostrophes are straight ('), as in sections 0–7. Curly double quotes (“ ”) only around quoted text: a search query or X's own words.
9. **Numbers** are digits, always ("1 item", "3 videos"), formatted by section 9.4. A space separates a number from its unit ("24 MB", "5 s left").
10. **Platform words.** "Photos" on iOS, "Gallery" on Android (10.3). The iOS paste button is the system's "Paste"; ours is "Paste link" (Android, and the iOS fallback). "Settings" on both.
11. **Tone by moment.** Success is quiet ("Saved to Photos"). Facts about a post are neutral. Fixable problems say how to fix them in the primary button. Nothing is urgent, and nothing is cute.
12. **Screen readers** hear full words: units spelled out ("about 24 megabytes", "62 percent"), "at nasa" for "@nasa", and a pause (", " or ". ") for " · ". Labels never repeat the role ("button") and never contain symbols.

### 10.2 Input hints

The live caption of the SmartInput (variant C, 6.2, 8.6). `parseInput()` decides the row. Keys are in 10.4, groups `input` and `error`.

| Parsed input | Input icon | Caption icon | Caption | Key |
|---|---|---|---|---|
| `empty` | `link` | — | iOS: "Copy a post's link in X, then tap Paste". Android: "Copy a post's link in X, then tap Paste link". | `dock.caption.idle` |
| `post` (x.com, twitter.com, mobile and mirror hosts, a bare post ID) | `circle-check` | `circle-check` (`status.success`) | "Looks like an X post" | `input.hint.detected` |
| `short_link` (t.co, pic.x.com, pic.twitter.com) | `circle-check` | `circle-check` | "Looks like an X link" | `input.hint.shortLink` |
| `x_other`: profile | `link-2-off` | `info` | "That's a profile, not a post" | `input.hint.notPost` + `input.thing.profile` |
| `x_other`: list | `link-2-off` | `info` | "That's a list, not a post" | `input.thing.list` |
| `x_other`: community | `link-2-off` | `info` | "That's a community, not a post" | `input.thing.community` |
| `x_other`: search | `link-2-off` | `info` | "That's a search, not a post" | `input.thing.search` |
| `x_other`: hashtag | `link-2-off` | `info` | "That's a hashtag page, not a post" | `input.thing.hashtag` |
| `x_other`: messages | `link-2-off` | `info` | "That's Messages, not a post" | `input.thing.messages` |
| `x_other`: home | `link-2-off` | `info` | "That's X's home page, not a post" | `input.thing.home` |
| `x_other`: other | `link-2-off` | `info` | "That's an X page, not a post" | `input.thing.other` |
| `x_other`: space | `link-2-off` | `info` | "Spaces can't be saved" | `error.cantSave.space` |
| `x_other`: broadcast | `link-2-off` | `info` | "Live broadcasts can't be saved" | `error.cantSave.broadcast` |
| `x_other`: article | `link-2-off` | `info` | "Articles can't be saved" | `error.cantSave.article` |
| `other_site`, a known site | `link-2-off` | `info` | "X Video can't open YouTube links" | `input.hint.otherSite` |
| `other_site`, any other host | `link-2-off` | `info` | "X Video works with X posts only" | `input.hint.otherSiteUnknown` |
| `invalid`, while typing | `link` | — | The idle caption | `dock.caption.idle` |
| `invalid`, after Find post, Go or a paste | `link` | `info` | "Paste a link to a post on X", with the `status.warning` outline | `input.hint.invalid` |
| Android Paste link, nothing usable | `link` | `info` | "No X link on your clipboard" | `input.hint.clipboardEmpty` |
| Android Paste link, the read failed | `link` | `info` | "Couldn't read the clipboard" | `input.hint.clipboardFailed` |

- **Site names** come from the known-site list in `src/engine/links.ts` and are used exactly as written there: YouTube, Instagram, TikTok, Facebook, Threads, Reddit, Bluesky, Vimeo, Twitch, LinkedIn, Snapchat, Pinterest, Dailymotion, Tumblr, Discord, Spotify. The pattern needs no article, so "Instagram" reads as well as "YouTube".
- **`{thing}`** is shared with the card body "It opens {thing}. Try a link to a post instead." (8.5).
- **Length.** Every hint fits the caption row's one line at font scale 1.0 (46 characters at most). At larger sizes it wraps to two lines and the Dock grows upward.
- **Near-misses** are links to X that aren't posts (`x_other`). Text that isn't a link at all is `invalid`, and gets no hint until it is submitted.

### 10.3 Label rules

**Save button** (`dockModel`, rows 7–13)

| Selection | Label | Example |
|---|---|---|
| One video, GIF or photo | "Save video", "Save GIF", "Save photo" | **Save video · 24 MB** |
| Several items of one type | "Save {count} videos", "Save {count} GIFs", "Save {count} photos" | **Save 4 videos · ~118 MB** |
| Several items of mixed types | "Save {count} items" | **Save 3 items · ~41 MB** |
| One video already in the Library (row 8) | "Save again" | **Save again · 24 MB** |
| Nothing selected (row 12) | "Select items to save", disabled | — |
| Quality "Ask every time" (row 13) | "Choose quality", no size | — |

- **Size suffix.** " · {size}" is added whenever the size of every selected item is known or estimated. A photo usually has neither, so it reads **Save photo**, plus " · 2.4 MB" only when the size is known, such as from the item in the Library.
- **"~" marks an estimate** (the engine's `estimateBytes`, from bitrate × duration) in lists, captions, chips and multi-item totals: "4 of 4 selected · ~118 MB", "1080p · ~24 MB", **Save 4 videos · ~118 MB**.
- **The one-item Save label drops the "~"** to stay short: **Save video · 24 MB**, **Save GIF · 3.1 MB**, and the quality sheet's footer **Save video · 12 MB**. Its spoken label still says "about" whenever the size is an estimate: "Save video, about 24 megabytes".
- **Measured sizes** never carry "~" or "about": the done notice ("Saved to Photos · 24 MB"), Library meta lines, Details ("24.0 MB"), and progress pairs once Content-Length is known.
- **Counts** use the plural forms in 10.4 ("1 item", "2 items"). A count of 1 is never written for a Save label; it uses the type word instead.
- **Retry labels.** **Retry** for one item or a whole stopped transfer. **Retry 1 item** or **Retry {count} items** after a partial batch.
- **The TransferPill** works the same way: "Saving video · 62%" for one item, "Saving 3 items · 46%" for several, whatever their types (6.20).
- **QualityChip** values are "1080p" (any variant label), or "Best", "Saver" or "Mixed" for batches (6.6).

**Fitting**

- A label never truncates. When it doesn't fit on one line (font scale 1.3 and up, or a narrow phone), the visible " · {size}" is dropped first; the accessibility label keeps it. If it still doesn't fit, the label wraps to two lines and the button grows.
- Names and handles truncate at the end. Links truncate in the middle (6.2). Post text truncates by line count (6.7). Error titles, bodies and notices never truncate; they wrap.

**Photos and Gallery**

"Photos" means the iOS Photos app. On Android, every string that names it says "Gallery" instead. In `strings.ts` these strings are `{ ios, android }` pairs, so the difference is reviewed text, not a search-and-replace. The media type "photos" (lowercase, and the Library filter "Photos") never changes.

| Key | iOS | Android |
|---|---|---|
| `dock.caption.video` | "{quality} · Saves to Photos" | "{quality} · Saves to Gallery" |
| `dock.caption.gif` | "Saves to Photos as a looping video" | "Saves to Gallery as a looping video" |
| `dock.caption.photo` | "Full size · Saves to Photos" | "Full size · Saves to Gallery" |
| `progress.savingPhotos` | "Saving to Photos…" | "Saving to Gallery…" |
| `success.notice.photos` | "Saved to Photos · {size}" | "Saved to Gallery · {size}" |
| `success.caption.photos` | "In Photos › Recents" | "In Gallery › X Video" |
| `onboarding.step3` | "It lands in Photos" | "It lands in Gallery" |
| `settings.saveToPhotos.title` | "Save to Photos automatically" | "Save to Gallery automatically" |
| `settings.keepCopy.locked` | "Always on while Save to Photos is off" | "Always on while Save to Gallery is off" |
| `settings.clearFiles.footnote` | "Removes saved files from X Video. Your history stays, and nothing in Photos is touched." | "Removes saved files from X Video. Your history stays, and nothing in Gallery is touched." |
| `settings.storagePage.note` | "Files saved to Photos are managed in the Photos app." | "Files saved to Gallery are managed in your gallery app." |
| `error.permission.title` | "X Video can't add to Photos" | "X Video can't add to Gallery" |
| `error.permission.bodyBlocked` | "Saving continues once Photos access is on." | "Saving continues once Storage access is on." |
| `error.saveFailed.title` | "Couldn't save to Photos" | "Couldn't save to Gallery" |
| `error.library.reset` | "Your Library couldn't be read, so X Video started a new one. Files in Photos aren't affected." | "Your Library couldn't be read, so X Video started a new one. Files in Gallery aren't affected." |
| `toast.savedToPhotos` | "Saved to Photos" | "Saved to Gallery" |
| `toast.savedItemsToPhotos` | "Saved {count} items to Photos" | "Saved {count} items to Gallery" |
| `toast.savedSomeToPhotos` | "Saved {saved} of {total} to Photos" | "Saved {saved} of {total} to Gallery" |
| `toast.allowAccess` | "Allow Photos access to save" | "Allow storage access to save" |
| `toast.saveFailed` | "Couldn't save to Photos" | "Couldn't save to Gallery" |
| `library.toolbar.saveToPhotos` | "Save to Photos" | "Save" |
| `library.menu.saveAgain` | "Save to Photos Again" | "Save to Gallery again" |
| `details.label.inPhotos` | "In Photos" | "In Gallery" |
| `privacy.body` | Mentions Photos | Mentions Gallery and Pictures › X Video |
| `a11y.dock.cancelDisabled` | "Saving to Photos can't be canceled" | "Saving to Gallery can't be canceled" |
| `a11y.progress.saving` | "Saving to Photos" | "Saving to Gallery" |
| `a11y.success.photos` | "Saved to Photos" | "Saved to Gallery" |
| `a11y.library.inPhotos` | ", saved to Photos" | ", saved to Gallery" |
| `a11y.library.action.saveAgain` | "Save to Photos again" | "Save to Gallery again" |
| `a11y.player.save` | "Save to Photos" | "Save to Gallery" |

Other platform pairs (the paste wording, menus, clipboard footnotes, share-help steps) are marked in the Android column of 10.4.

### 10.4 Strings (`src/copy/strings.ts`)

**Format**

- `strings` is one `as const` object, grouped as below. A key is the dotted path to a string, a `{ ios, android }` pair or a `{ one, other }` pair. Plural pairs are listed here as two rows, `.one` and `.other`.
- `t(key, params)` fills `{placeholders}` and picks the platform side. `tp(key, count, params)` picks the plural form with `plural()` (9.4) and fills `{count}` with `formatInteger(count)`.
- Placeholders always receive formatted text: `{size}` is "24 MB" or "~118 MB", `{percent}` is "62%", `{pair}` is "14.9 of 24.0 MB" (a DownloadCard row shows the bare pair, such as "2.6 of 4.3 MB"), `{handle}` has no "@", `{time}` is "2h", `{bitrate}` is "2.2 Mbps" or "550 kbps" (`formatBitrate`, 9.4).
- The Android column is empty when Android uses the iOS text. "iOS only" and "Android only" mark strings that exist on one platform.
- Visible text lives in its area's group. Text that is only spoken lives in `a11y`.
- Every string here is covered by the copy test (8.3.4).

#### save

| Key | Text | Android, when different | Where |
|---|---|---|---|
| `save.tab` | "Save" | | Tab label (2.3) |
| `save.header.title` | "X Video" | | Save header wordmark (6.30) |
| `save.recents.title` | "Recent" | | Idle canvas (7.1) |
| `save.recents.seeAll` | "See all in Library" | | Compact rows card (6.25) |
| `save.teach.title` | "Save from X in two taps" | | Idle canvas, history empty (7.1) |
| `save.teach.link` | "How sharing works" | | Idle teaching block (7.1): tertiary with a trailing `chevron-right` 16, read as "How sharing works ›". The first-run page uses `onboarding.howSharingWorks` (6.28). |
| `save.tip.text` | "Next time, share straight from X. It's one tap." | | One-time tip after the first save from a paste (6.17) |
| `save.tip.action` | "Show me" | | Opens `/share-help` (6.17) |

#### dock

| Key | Text | Android, when different | Where |
|---|---|---|---|
| `dock.notice.nudge` | "Copied a link? Tap Paste to check it." | iOS only | `nudge` notice (6.3, row 1) |
| `dock.notice.suggestionEyebrow` | "COPIED FROM X" | Android only | `suggestion` notice (6.3, row 3) |
| `dock.notice.dedupe` | "Already in your Library · Play" | | `dedupe` notice (row 8) |
| `dock.notice.autoSave` | "Auto-save is on for shared links" | | `info` notice, first auto-save (7.2) |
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
| `dock.primary.sizeSuffix` | " · {size}" | | Appended per 10.3: "Save video · 24 MB", "Save 4 videos · ~118 MB" |
| `dock.primary.saveAgain` | "Save again" | | Row 8: "Save again · 24 MB" |
| `dock.primary.selectItems` | "Select items to save" | | Row 12, disabled |
| `dock.primary.chooseQuality` | "Choose quality" | | Row 13 |
| `dock.primary.saveAnother` | "Save another" | | Rows 18–22 |
| `dock.primary.backToX` | "Back to X" | Android only | Row 21 |
| `dock.caption.idle` | "Copy a post's link in X, then tap Paste" | "Copy a post's link in X, then tap Paste link" | Rows 1–4 |
| `dock.caption.suggestion` | "Tap Paste link to check this post" | Android only | Row 3 |
| `dock.caption.finding` | "Finding post…" | | Row 6 |
| `dock.caption.stillLooking` | "Still looking…" | | Row 6 at 4 s |
| `dock.caption.slow` | "Slow connection. Still trying…" | | Row 6 at 7 s |
| `dock.caption.video` | "{quality} · Saves to Photos" | "{quality} · Saves to Gallery" | Row 7: "Best quality · Saves to Photos". A quoted post's video uses `post.quoted.video` instead. |
| `dock.caption.videoLibrary` | "{quality} · Saves to Library" | | Row 7 with Save to Photos off |
| `dock.caption.qualityBest` | "Best quality" | | `{quality}` for the best variant |
| `dock.caption.qualitySaver` | "Data saver" | | `{quality}` for the Data saver variant. Any other pick uses its label, such as "720p". |
| `dock.caption.gif` | "Saves to Photos as a looping video" | "Saves to Gallery as a looping video" | Row 9 |
| `dock.caption.gifLibrary` | "Saves to Library as a looping video" | | Row 9 with Save to Photos off |
| `dock.caption.photo` | "Full size · Saves to Photos" | "Full size · Saves to Gallery" | Row 10 |
| `dock.caption.photoLibrary` | "Full size · Saves to Library" | | Row 10 with Save to Photos off |
| `dock.caption.selected` | "{selected} of {total} selected · {size}" | | Row 11: "4 of 4 selected · ~118 MB" |
| `dock.caption.selectedCount` | "{selected} of {total} selected" | | Row 11 when no size is known (photos rarely have one): "3 of 4 selected" |
| `dock.caption.fromLink` | "{selected} of {total} selected · from your link" | | Row 11, from a `/video/2` link: "1 of 4 selected · from your link" |
| `dock.caption.selectHint` | "Tap items to choose what to save" | | Row 12 |
| `dock.caption.askQuality` | "Pick a quality to save" | | Row 13 |
| `dock.caption.anotherRunning` | "Another save is still running" | | Row 22; a save waiting for a slot (9.5) |

#### input

| Key | Text | Android, when different | Where |
|---|---|---|---|
| `input.placeholder` | "Paste an X link" | | Rows 1–4 |
| `input.placeholderNext` | "Paste the next link" | | Rows 14–22 |
| `input.lift.byHandle` | "Post by @{handle}" | | Link Lift line 1 (6.2): "Post by @nasa" |
| `input.lift.noHandle` | "X post" | | Link Lift for `/i/status/` links |
| `input.hint.detected` | "Looks like an X post" | | 10.2 |
| `input.hint.shortLink` | "Looks like an X link" | | 10.2 |
| `input.hint.invalid` | "Paste a link to a post on X" | | 10.2 |
| `input.hint.notPost` | "That's {thing}, not a post" | | 10.2 |
| `input.hint.otherSite` | "X Video can't open {site} links" | | 10.2 |
| `input.hint.otherSiteUnknown` | "X Video works with X posts only" | | 10.2 |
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
| `post.quoted.video` | "Video from @{handle}'s quoted post" | | Quoted-source chip (6.7 writes it "Video from @handle's quoted post") and the row 7 caption: "Video from @nasa's quoted post" |
| `post.quoted.gif` | "GIF from @{handle}'s quoted post" | | Same, for a GIF |
| `post.quoted.photo` | "Photo from @{handle}'s quoted post" | | Same, for a photo |
| `post.menu.openInX` | "Open in X" | | `•••` menu |
| `post.menu.copyLink` | "Copy Link" | "Copy link" | `•••` menu |
| `post.menu.copyText` | "Copy Text" | "Copy text" | `•••` menu |
| `post.menu.shareLink` | "Share Link" | "Share link" | `•••` menu |
| `post.badge.gif` | "GIF" | | Type badges (6.9, 6.25, 6.26) |
| `post.badge.saved` | "Saved" | | Hero badge after a save (6.9) |
| `post.tile.unavailable` | "Unavailable" | | MediaTile (6.12) |
| `post.list.video` | "Video {index} · {duration}" | | MediaList row label (6.13): "Video 1 · 1:27" |
| `post.list.gif` | "GIF {index}" | | MediaList row label: "GIF 3" |
| `post.list.photo` | "Photo {index}" | | MediaList row label: "Photo 4" |
| `post.list.detail` | "{quality} · {size}" | | MediaList line 2: "1080p · ~24 MB". GIF and photo rows show just `{size}`, or nothing when it isn't known. |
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
| `quality.footnote` | "Sizes are estimates." | | Sheet footnote |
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
| `progress.waitingX` | "Waiting for X…" | | Stalled (4.3); DownloadCard stalled row |
| `progress.waitingConnection` | "Waiting for connection…" | | Stalled or paused offline; the offline resolve caption (8.2) |
| `progress.savingPhotos` | "Saving to Photos…" | "Saving to Gallery…" | Saving phase |
| `progress.savingLibrary` | "Saving to Library…" | | Saving phase, Save to Photos off |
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
| `success.notice.photos` | "Saved to Photos · {size}" | "Saved to Gallery · {size}" | Row 18: "Saved to Photos · 24 MB" |
| `success.notice.library` | "Saved to Library · {size}" | | Row 20: "Saved to Library · 24 MB" |
| `success.caption.photos` | "In Photos › Recents" | "In Gallery › X Video" | Rows 18, 19, 21 |
| `success.caption.library` | "In Library" | | Row 20 |
| `success.shareTitle.video` | "Share video" | | Android share-sheet title (`dialogTitle`) for every Share of a file |
| `success.shareTitle.gif` | "Share GIF" | | Same |
| `success.shareTitle.photo` | "Share photo" | | Same |

#### error

Section 8 is the source for when each string shows.

| Key | Text | Android, when different | Where |
|---|---|---|---|
| `error.notFound.title` | "This post doesn't exist anymore" | | 8.2 |
| `error.notFound.body` | "It may have been deleted, or the link may be incomplete." | | 8.2 |
| `error.brokenLink.title` | "This link doesn't work" | | 8.2 |
| `error.brokenLink.body` | "The short link doesn't open anything on X. Try copying the post's link again." | | 8.2 |
| `error.rateLimited.title` | "X needs a short break" | | 8.2 |
| `error.rateLimited.body` | "X is limiting how often posts can load. X Video will try again by itself." | | 8.2, wait ≤ 90 s |
| `error.rateLimited.bodyLong` | "X is limiting how often posts can load. Try again in a few minutes." | | 8.2, wait > 90 s |
| `error.rateLimited.caption` | "Retrying in {wait}" | | "Retrying in 24 s" |
| `error.rateLimited.captionLong` | "Try again in {wait}" | | "Try again in 3 min" |
| `error.rateLimited.retryNow` | "Retry now · {countdown}" | | "Retry now · 0:24" |
| `error.rateLimited.retryNowPlain` | "Retry now" | | Spoken label of the countdown primary |
| `error.offline.title` | "You're offline" | | 8.2 |
| `error.offline.body` | "X Video will find this post as soon as you're back online." | | 8.2 |
| `error.network.title` | "Couldn't reach X" | | 8.2 |
| `error.network.body` | "X didn't answer. Check your connection, then try again." | | 8.2 |
| `error.network.bodyTimeout` | "X took too long to answer. Try again in a moment." | | 8.2 |
| `error.network.bodyServer` | "X is having trouble right now. Try again in a moment." | | 8.2 |
| `error.xChanged.title` | "X changed something on their side" | | 8.2 |
| `error.xChanged.body` | "X Video can't read this post right now. An update usually fixes this." | | 8.2 |
| `error.unknown.title` | "Something went wrong" | | 8.2 |
| `error.unknown.body` | "X Video couldn't load this post. Try again in a moment." | | 8.2 |
| `error.unavailable.protected.title` | "These posts are protected" | | 8.4 (W8) |
| `error.unavailable.protected.body` | "The author limits who can see their posts, so X Video can't get this one." | | 8.4 |
| `error.unavailable.suspended.title` | "The author is suspended" | | 8.4 |
| `error.unavailable.suspended.body` | "X has suspended the author, so this post and its media aren't available." | | 8.4 |
| `error.unavailable.ageRestricted.title` | "X restricts this media" | | 8.4 |
| `error.unavailable.ageRestricted.body` | "X doesn't share restricted media with other apps, so X Video can't save it." | | 8.4 |
| `error.unavailable.sensitive.title` | "X is hiding this media" | | 8.4 |
| `error.unavailable.sensitive.body` | "X marked this media as sensitive and doesn't make it available, so X Video can't save it." | | 8.4 |
| `error.unavailable.withheld.title` | "Not available in your country" | | 8.4 |
| `error.unavailable.withheld.body` | "X withheld this post where you are, so X Video can't get it." | | 8.4 |
| `error.unavailable.violatedRules.title` | "X removed this post" | | 8.4 |
| `error.unavailable.violatedRules.body` | "X says it broke the X Rules, so its media isn't available anymore." | | 8.4 |
| `error.unavailable.deleted.title` | "This post was deleted" | | 8.4 |
| `error.unavailable.deleted.body` | "It isn't on X anymore, so there's nothing to save." | | 8.4 |
| `error.unavailable.mediaRemoved.title` | "X removed this media" | | 8.4 |
| `error.unavailable.mediaRemoved.body` | "X disabled the media in this post, usually after a copyright report. The post itself is still up." | | 8.4 |
| `error.unavailable.other.title` | "This post isn't available" | | 8.4 |
| `error.unavailable.other.body` | "X isn't showing this post right now, so X Video can't get it." | | 8.4 |
| `error.fromX.label` | "FROM X" | | "From X" block label (6.18, 8.3.6) |
| `error.noMedia.title` | "No video in this post" | | 8.5: `text_only`, `link_card`, `poll` |
| `error.noMedia.textOnly` | "It's text only, so there's nothing to save." | | 8.5 |
| `error.noMedia.linkCard` | "It shares a link preview, which X Video can't save." | | 8.5 |
| `error.noMedia.poll` | "It's a poll, so there's nothing to save." | | 8.5 |
| `error.noMedia.broadcast` | "This post links to a live broadcast, which X doesn't offer as a file." | | 8.5 |
| `error.noMedia.space` | "This post links to a Space. X Video saves videos, GIFs and photos." | | 8.5 |
| `error.noMedia.streamOnlyTitle` | "This video can't be saved" | | 8.5 |
| `error.noMedia.streamOnly` | "X only streams it, so there's no file to download." | | 8.5 |
| `error.cantSave.space` | "Spaces can't be saved" | | 8.5 title; 10.2 hint |
| `error.cantSave.broadcast` | "Live broadcasts can't be saved" | | 8.5 title; 10.2 hint |
| `error.cantSave.article` | "Articles can't be saved" | | 8.5 title; 10.2 hint |
| `error.cantSave.body` | "X Video saves videos, GIFs and photos from posts." | | 8.5, links to Spaces, broadcasts and articles |
| `error.noLink.title` | "No X link found" | | 8.5 (7.2) |
| `error.noLink.body` | "The shared text doesn't include a link to a post on X." | | 8.5 |
| `error.otherSite.title` | "X Video works with X posts only" | | 8.5 (7.2) |
| `error.otherSite.body` | "This link opens {site}. Try a link to a post on X instead." | | 8.5 |
| `error.otherSite.bodyUnknown` | "This link opens another website. Try a link to a post on X instead." | | 8.5 |
| `error.notPost.title` | "This link isn't a post" | | 8.5 |
| `error.notPost.body` | "It opens {thing}. Try a link to a post instead." | | 8.5 |
| `error.downloadStopped.title` | "Download stopped at {percent}" | | 8.7 (W9): "Download stopped at 62%" |
| `error.downloadStopped.body` | "The connection to X dropped." | | 8.7 |
| `error.downloadNotStarted.title` | "Couldn't start the download" | | 8.7 |
| `error.downloadNotStarted.bodyRefused` | "X didn't send the file." | | 8.7 |
| `error.transferUnknown.title` | "Couldn't finish this save" | | 8.7, `unknown` during a transfer |
| `error.transferUnknown.body` | "X Video hit an unexpected problem." | | 8.7 |
| `error.storage.title` | "Not enough space" | | 8.7 |
| `error.storage.body.video` | "Free up about {size} to save this video." | | 8.7 |
| `error.storage.body.gif` | "Free up about {size} to save this GIF." | | 8.7 |
| `error.storage.body.photo` | "Free up about {size} to save this photo." | | 8.7 |
| `error.storage.body.batch` | "Free up about {size} to save these items." | | 8.7 |
| `error.storage.body.batchSome` | "Saved {saved} of {total}. Free up about {size} more." | | 8.7 |
| `error.permission.title` | "X Video can't add to Photos" | "X Video can't add to Gallery" | 8.7 |
| `error.permission.bodyBlocked` | "Saving continues once Photos access is on." | "Saving continues once Storage access is on." | 8.7: the save runs by itself on return once access is on |
| `error.permission.bodyAsk` | "X Video needs storage access to save." | Android only | 8.7, Android 10 and older |
| `error.saveFailed.title` | "Couldn't save to Photos" | "Couldn't save to Gallery" | 8.7 |
| `error.saveFailed.body.video` | "You can still share the video." | | 8.7, with Share instead |
| `error.saveFailed.body.gif` | "You can still share the GIF." | | 8.7, with Share instead |
| `error.saveFailed.body.photo` | "You can still share the photo." | | 8.7, with Share instead |
| `error.saveFailed.body.batch` | "The downloads are kept for a retry." | | 8.7, with Retry |
| `error.partial.download` | "Saved {saved} of {total} · {failed} couldn't download" | | 8.8: "Saved 3 of 4 · 1 couldn't download" |
| `error.partial.save` | "Saved {saved} of {total} · {failed} couldn't be saved" | | 8.8 |
| `error.action.tryAnotherLink` | "Try another link" | | Dock primary (W8) |
| `error.action.openInX` | "Open in X" | | Card secondary (W8, rendered with `arrow-up-right`); toast action (8.9) |
| `error.action.retry` | "Retry" | | Dock primary; DownloadCard; Transfers |
| `error.action.tryAgain` | "Try again" | | `unknown`; load failures (8.9) |
| `error.action.checkUpdates` | "Check for updates" | | `x_changed`; the newer-version load cards (8.9) |
| `error.action.knownProblems` | "Known problems" | | `x_changed`, `unknown` card secondary (8.2) |
| `error.action.howToSave` | "How to save from X" | | "No X link found" card |
| `error.action.allowAccess` | "Allow access" | | Permission notice and toast: the system settings (`Linking.openSettings()`), or the system prompt again where it can still ask (Android 10 and older) |
| `error.action.shareInstead` | "Share instead" | | `save_failed` notice and Transfers row |
| `error.action.saveIn` | "Save in {label}" | | Storage notice: "Save in 480p" |
| `error.action.saveSmaller` | "Save smaller version" | | Storage notice, a variant without a resolution |
| `error.action.retryItems.one` | "Retry 1 item" | | Row 25 |
| `error.action.retryItems.other` | "Retry {count} items" | | Row 25 |
| `error.library.loadTitle` | "Couldn't open your Library" | | 8.9 |
| `error.library.loadBody` | "Your saved files are still on this phone. Try again, or restart X Video." | | 8.9 |
| `error.library.reset` | "Your Library couldn't be read, so X Video started a new one. Files in Photos aren't affected." | "Your Library couldn't be read, so X Video started a new one. Files in Gallery aren't affected." | 8.9 |
| `error.settings.loadTitle` | "Couldn't load your settings" | | 8.9 |
| `error.settings.loadBody` | "X Video is using the defaults. Changes won't be kept until they load." | | 8.9 |
| `error.library.newerTitle` | "Your Library needs a newer X Video" | | 8.9, `loadError: 'newer'` |
| `error.library.newerBody` | "A newer version of X Video saved it, and it's safe on this phone. Until you update, new saves stay in the Library only until X Video closes." | | 8.9 |
| `error.settings.newerTitle` | "Your settings need a newer X Video" | | 8.9, `loadError: 'newer'` |
| `error.settings.newerBody` | "A newer version of X Video saved them. Until you update, X Video uses the defaults and doesn't save changes." | | 8.9 |
| `error.library.actionsUnavailable` | "Available once your Library opens" | | Subtitle of the disabled Clear rows (7.5); hint of every disabled Delete or Remove file button while `loadFailed` (8.9) |

#### library

| Key | Text | Android, when different | Where |
|---|---|---|---|
| `library.tab` | "Library" | | Tab label (2.3) |
| `library.title` | "Library" | | Large title (6.25) |
| `library.search` | "Search by name or text" | | Search placeholder |
| `library.select` | "Select" | iOS only | Toolbar button. Android uses the `list-checks` icon (label in `a11y`). |
| `library.selectAll` | "Select All" | "Select all" | Select mode |
| `library.deselectAll` | "Deselect All" | iOS only | Select mode |
| `library.done` | "Done" | iOS only | Select mode |
| `library.selectedCount` | "{count} selected" | Android only | Select mode title, written "{n} selected" in 6.25: "3 selected" |
| `library.toolbar.share` | "Share" | | Select-mode toolbar and action bar |
| `library.toolbar.saveToPhotos` | "Save to Photos" | "Save" | Same |
| `library.toolbar.removeFiles` | "Remove Files" | "Remove files" | Same |
| `library.toolbar.delete` | "Delete" | | Same |
| `library.filter.all` | "All" | | Filter |
| `library.filter.videos` | "Videos" | | Filter |
| `library.filter.gifs` | "GIFs" | | Filter |
| `library.filter.photos` | "Photos" | | Filter. The media type: never "Gallery". |
| `library.summary.one` | "1 item · {size} on this phone" | | Summary line |
| `library.summary.other` | "{count} items · {size} on this phone" | | "128 items · 3.4 GB on this phone" |
| `library.summaryNoFiles.one` | "1 item · no files on this phone" | | Summary line |
| `library.summaryNoFiles.other` | "{count} items · no files on this phone" | | "128 items · no files on this phone" |
| `library.section.today` | "Today" | | Section header (9.4) |
| `library.section.yesterday` | "Yesterday" | | Section header |
| `library.section.thisWeek` | "Earlier this week" | | Section header |
| `library.section.month` | "{month} {year}" | | "December 2026" |
| `library.row.time` | " · {time}" | | After the author name: "NASA · 2h" |
| `library.row.meta.video` | "Video · {quality} · {size}" | | "Video · 1080p · 24 MB" |
| `library.row.meta.gif` | "GIF · {size}" | | Meta line |
| `library.row.meta.photo` | "Photo · {size}" | | Meta line |
| `library.row.meta.position` | " · {index} of {total}" | | Appended for multi-media posts: " · 2 of 4" |
| `library.row.fileRemoved` | "File removed · " | | Comes before `library.row.downloadAgain` in `text.link` |
| `library.row.downloadAgain` | "Tap to download again" | | File removed row |
| `library.row.downloading` | "Downloading… {percent}" | | "Downloading… 62%" |
| `library.row.failed` | "Couldn't download · Tap to retry" | | Re-download failed (8.9) |
| `library.row.waiting` | "Waiting for connection" | | Re-download while offline (7.3) |
| `library.row.swipeDelete` | "Delete" | | Swipe action |
| `library.menu.play` | "Play" | | Long-press menu (iOS) and ⋮ menu (Android) |
| `library.menu.share` | "Share" | | Same |
| `library.menu.saveAgain` | "Save to Photos Again" | "Save to Gallery again" | Same |
| `library.menu.openPost` | "Open Post in X" | "Open post in X" | Same |
| `library.menu.copyLink` | "Copy Link" | "Copy link" | Same |
| `library.menu.details` | "Details" | | Same |
| `library.menu.removeFile` | "Remove File" | "Remove file" | Same |
| `library.menu.delete` | "Delete" | | Same |
| `library.empty.title` | "Nothing saved yet" | | EmptyState (6.24) |
| `library.empty.body` | "Videos, GIFs and photos you save from X show up here." | | EmptyState |
| `library.empty.step1` | "Share a post from X to X Video" | | EmptyState step |
| `library.empty.step2` | "Or copy its link and tap Paste" | "Or copy its link and tap Paste link" | EmptyState step |
| `library.empty.howTo` | "How to save from X" | | EmptyState secondary |
| `library.empty.goToSave` | "Go to Save" | | EmptyState tertiary |
| `library.filterEmpty.videos.title` | "No videos yet" | | Filter empty |
| `library.filterEmpty.videos.body` | "Videos you save show up here." | | Filter empty |
| `library.filterEmpty.gifs.title` | "No GIFs yet" | | Filter empty |
| `library.filterEmpty.gifs.body` | "GIFs you save show up here." | | Filter empty |
| `library.filterEmpty.photos.title` | "No photos yet" | | Filter empty |
| `library.filterEmpty.photos.body` | "Photos you save show up here." | | Filter empty |
| `library.filterEmpty.showAll` | "Show all" | | Filter empty action |
| `library.noResults.title` | "No matches for “{query}”" | | Search empty |
| `library.noResults.body` | "Search looks at names, handles and post text." | | Search empty |

#### player

| Key | Text | Android, when different | Where |
|---|---|---|---|
| `player.time` | " · {time}" | | Top bar, after the author name: "NASA · 2h" |
| `player.replay` | "Replay" | | Ended state |
| `player.cantPlay.title` | "Can't play this file" | | 6.26, 8.9 |
| `player.cantPlay.body` | "It may be damaged. Download it again to replace it." | | 6.26 |
| `player.removed.title` | "This file was removed" | | 6.26 |
| `player.removed.body` | "It's still in your history. Download it again to watch." | | 6.26 |
| `player.downloadAgain` | "Download again" | | Both states above |
| `player.counter` | "{index} of {total}" | | Sibling counter: "2 of 4" |
| `player.menu.copyLink` | "Copy Link" | "Copy link" | `•••` menu |
| `player.menu.details` | "Details" | | `•••` menu |
| `player.menu.openPost` | "Open Post in X" | "Open post in X" | `•••` menu |

#### settings

| Key | Text | Android, when different | Where |
|---|---|---|---|
| `settings.tab` | "Settings" | | Tab label (2.3) |
| `settings.title` | "Settings" | | Large title |
| `settings.section.saving` | "Saving" | | Section header (7.5) |
| `settings.section.experience` | "Experience" | | Section header |
| `settings.section.storage` | "Storage" | | Section header |
| `settings.section.about` | "About" | | Section header |
| `settings.quality.title` | "Default quality" | | Choice row |
| `settings.quality.best` | "Best" | | Option |
| `settings.quality.dataSaver` | "Data saver" | | Option |
| `settings.quality.ask` | "Ask every time" | | Option |
| `settings.quality.footnote` | "Best picks the highest quality X offers. Data saver picks 480p or lower." | | Footnote |
| `settings.current` | " (current)" | Android only | Appended to the current option in a choice menu |
| `settings.saveToPhotos.title` | "Save to Photos automatically" | "Save to Gallery automatically" | Toggle |
| `settings.keepCopy.title` | "Keep a copy in Library" | | Toggle |
| `settings.keepCopy.locked` | "Always on while Save to Photos is off" | "Always on while Save to Gallery is off" | Subtitle while locked (6.27) |
| `settings.keepCopy.footnote` | "Lets you replay and share saves in X Video. Uses space on this phone." | | Footnote |
| `settings.autoSave.title` | "Save automatically when shared" | | Toggle |
| `settings.autoSave.footnote` | "Posts you share to X Video start saving right away at your default quality. You can still cancel." | | Footnote |
| `settings.clipboard.title` | "Clipboard suggestions" | | Toggle |
| `settings.clipboard.footnote` | "When you copy a link, X Video offers a Paste shortcut. It only checks whether a link was copied, and reads it only when you tap Paste." | "When you copy an X link, X Video offers it when you open the app. Android 12 and later show a short notice when it checks a new copy. Your clipboard never leaves your phone." | Footnote |
| `settings.haptics.title` | "Haptics" | | Toggle |
| `settings.appearance.title` | "Appearance" | | Segmented row |
| `settings.appearance.system` | "System" | | Segment |
| `settings.appearance.light` | "Light" | | Segment |
| `settings.appearance.dark` | "Dark" | | Segment |
| `settings.storage.title` | "Library storage" | | Navigation row and the Storage page title |
| `settings.clearFiles.title` | "Clear library files" | | Destructive action |
| `settings.clearFiles.footnote` | "Removes saved files from X Video. Your history stays, and nothing in Photos is touched." | "Removes saved files from X Video. Your history stays, and nothing in Gallery is touched." | Footnote |
| `settings.clearHistory.title` | "Clear history" | | Destructive action |
| `settings.clearHistory.footnote` | "Removes every item from the Library, including its files." | | Footnote |
| `settings.about.title` | "About X Video" | | Settings row and the About page title |
| `settings.version.value` | "{version} ({build})" | | Value of the About X Video row, and what a long-press on the About page's version line copies: "1.0.0 (1000000)" (2.6) |
| `settings.whatsNew.title` | "What's new" | | Row and page title |
| `settings.howToSave.title` | "How to save from X" | | Row |
| `settings.sourceCode.title` | "Source code" | | Row |
| `settings.privacy.title` | "Privacy" | | Row and page title |
| `settings.licenses.title` | "Open-source licenses" | | Row and page title |
| `settings.knownProblems.title` | "Known problems" | | About page row (opens `{repository}/issues`, 8.2) |
| `settings.footer` | "X Video is an independent app and isn't affiliated with X Corp." | | Page footer, line 1. Line 2 is `privacy.footer`. |
| `settings.storagePage.caption` | "used by X Video on this phone" | | Under the total: "3.4 GB" |
| `settings.storagePage.calculating` | "Calculating…" | | While measuring |
| `settings.storagePage.unknown` | "—" | | The total when measuring fails (9.8) |
| `settings.storagePage.failed` | "Couldn't measure storage" | | Caption when measuring fails (9.8) |
| `settings.storagePage.videos` | "Videos" | | Legend |
| `settings.storagePage.gifs` | "GIFs" | | Legend |
| `settings.storagePage.photos` | "Photos" | | Legend. The media type: never "Gallery". |
| `settings.storagePage.zero` | "0 bytes" | | Empty total |
| `settings.storagePage.empty` | "Nothing stored yet" | | Empty caption |
| `settings.storagePage.note` | "Files saved to Photos are managed in the Photos app." | "Files saved to Gallery are managed in your gallery app." | Storage page note |
| `settings.about.name` | "X Video" | | About page |
| `settings.about.version` | "Version {version} ({build})" | | "Version 1.0.0 (1000000)" |
| `settings.whatsNew.version` | "Version {version}" | | What's new entry heading, with the `formatDate` date under it |
| `settings.whatsNew.v1_0_0.1` | "Save videos, GIFs and photos from public posts on X." | | What's new, 1.0.0 |
| `settings.whatsNew.v1_0_0.2` | "Share a post from X to X Video, or paste its link." | | What's new, 1.0.0 |
| `settings.whatsNew.v1_0_0.3` | "Choose a quality for each video, or let X Video pick." | | What's new, 1.0.0 |
| `settings.whatsNew.v1_0_0.4` | "Replay, share and manage your saves in the Library." | | What's new, 1.0.0 |
| `settings.whatsNew.v1_0_0.5` | "Downloads pause when you're offline and continue when you're back." | | What's new, 1.0.0 |

#### privacy

| Key | Text | Android, when different | Where |
|---|---|---|---|
| `privacy.savedPrivately` | "Saved privately. No account, no tracking." | | Allow-listed (8.3.3). The one-time privacy line (6.17). |
| `privacy.promise` | "No accounts. No tracking." | | Allow-listed. Onboarding (6.28), share-help footer (7.6). |
| `privacy.promiseDetail` | "Everything stays on your phone." | | Second line under `privacy.promise` |
| `privacy.footer` | "No accounts. No ads. No tracking." | | Allow-listed. Settings page footer, line 2. |
| `privacy.tagline` | "Save videos from X. No accounts, no tracking." | | Allow-listed. About page. |
| `privacy.title` | "Privacy" | | Privacy page title |
| `privacy.body` | Below | Below | Allow-listed. Privacy page (7.5). Paragraphs are separated by a blank line. |

`privacy.body`, iOS:

> No accounts. X Video never asks who you are, and it has no ads, no analytics and no tracking.
>
> X Video talks only to X. When you share or paste a post, it asks X's public embed service for that post, then downloads the media from X's servers. Nothing is uploaded, and nothing about you is sent anywhere else.
>
> Your Library, history and settings stay on this phone. You can clear the Library and its history in Settings › Library storage.
>
> Clipboard: X Video only checks whether a link was copied, and reads it only when you tap Paste. You can turn this off with Clipboard suggestions in Settings.
>
> Photos: X Video can only add files to Photos. It can't see the photos and videos already there.
>
> Known problems opens X Video's public list of reported problems on GitHub, in your browser. X Video sends nothing with it.

`privacy.body`, Android:

> No accounts. X Video never asks who you are, and it has no ads, no analytics and no tracking.
>
> X Video talks only to X. When you share or paste a post, it asks X's public embed service for that post, then downloads the media from X's servers. Nothing is uploaded, and nothing about you is sent anywhere else.
>
> Your Library, history and settings stay on this phone. You can clear the Library and its history in Settings › Library storage.
>
> Clipboard: when you open X Video, it checks the clipboard for a copied X link so it can offer it. Android 12 and later show a short notice when it checks a new copy. Your clipboard never leaves your phone. You can turn this off with Clipboard suggestions in Settings.
>
> Gallery: X Video saves files to Pictures › X Video. On Android 10 and older, it asks once for storage access to do this.
>
> Known problems opens X Video's public list of reported problems on GitHub, in your browser. X Video sends nothing with it.

#### onboarding

| Key | Text | Android, when different | Where |
|---|---|---|---|
| `onboarding.headline` | "Save X videos in two taps" | | `display` headline (6.28), wraps as "Save X videos / in two taps" |
| `onboarding.tileLabel` | "X Video" | | Under our tile in the illustration (hidden from screen readers) |
| `onboarding.tip` | "Can't see X Video? Tap More." | "Can't see X Video? Scroll the list of apps." | Platform tip |
| `onboarding.step1` | "In X, tap Share on a post" | | Step 1; also the idle teaching block (7.1) |
| `onboarding.step2` | "Choose X Video, or copy the link and tap Paste here" | "Choose X Video, or copy the link and tap Paste link here" | Step 2 (7.1: Android says "tap Paste link") |
| `onboarding.step3` | "It lands in Photos" | "It lands in Gallery" | Step 3 |
| `onboarding.howSharingWorks` | "How sharing works" | | Tertiary with `chevron-right`, read as "How sharing works ›" |

#### shareHelp

| Key | Text | Android, when different | Where |
|---|---|---|---|
| `shareHelp.title` | "How to save from X" | | Sheet title (6.28, 7.6) |
| `shareHelp.stepLabel` | "Step {index} of {total}. {text}." | | Screen reader label of each numbered step (12.1). `{text}` is the step |
| `shareHelp.save` | "Tap Save, and find it in Photos" | "Tap Save, and find it in Gallery" | The last step of every way |
| `shareHelp.share.title` | "Share from X" | | Way 1 header |
| `shareHelp.share.tag` | "Fastest" | | Tag after the way 1 header |
| `shareHelp.share.step1` | "Tap Share on a post" | | Way 1, step 1 |
| `shareHelp.share.step2` | "Tap X Video in the app row" | "Choose X Video" | Way 1, step 2 |
| `shareHelp.share.tip` | "Can't see X Video? Tap More at the end of the row." | "Can't see X Video? Scroll the list of apps." | Footnote under way 1 |
| `shareHelp.copy.title` | "Copy the link" | | Way 2 header |
| `shareHelp.copy.step1` | "Tap Share, then Copy link" | | Way 2, step 1 |
| `shareHelp.copy.step2` | "Open X Video and tap Paste" | "Open X Video and tap Paste link" | Way 2, step 2 |
| `shareHelp.type.title` | "Type or paste" | | Way 3 header |
| `shareHelp.type.step1` | "Type or paste a link in X Video" | | Way 3, step 1 |
| `shareHelp.type.tip` | "Works with x.com, twitter.com and t.co links." | | Footnote under way 3 |
| `shareHelp.version` | "X Video {version}" | | Footer, under the privacy promise. `{version}` is the release version (`extra.releaseVersion`) |
| `shareHelp.demo.app` | "X Video" | | Illustration (6.28.1): the label under X Video's tile in the share row |
| `shareHelp.demo.copyLink` | "Copy link" | | Illustration: X's Copy link row |
| `shareHelp.demo.paste` | "Paste" | "Paste link" | Illustration: the Dock's button before the paste. Then it shows `dock.primary.saveVideo` |

The footer is `privacy.promise` and `privacy.promiseDetail`, then `shareHelp.version`. Screen readers skip the illustration's words.

#### transfers

| Key | Text | Android, when different | Where |
|---|---|---|---|
| `transfers.title` | "Transfers" | | Sheet title (7.9) |
| `transfers.inProgress` | "In progress" | | Section header |
| `transfers.done` | "Done" | | Section header |
| `transfers.doneRow.one` | "1 item · {savedAgo}" | | Done row |
| `transfers.doneRow.other` | "{count} items · {savedAgo}" | | "4 items · Saved 2 min ago" |
| `transfers.failedRow` | "{count} failed" | | Done row, before an S tertiary `transfers.action.retry`: "1 failed · Retry" |
| `transfers.clearFinished` | "Clear finished" | | Tertiary |
| `transfers.empty.title` | "No transfers right now" | | EmptyState (6.24) |
| `transfers.empty.body` | "Saves in progress show up here." | | EmptyState |
| `transfers.card.header.one` | "@{handle} · 1 item" | | DownloadCard header (6.16) |
| `transfers.card.header.other` | "@{handle} · {count} items" | | "@nasa · 4 items" |
| `transfers.card.cancelAll` | "Cancel all" | | Label of the card's 36 pt × |
| `transfers.row.video` | "Video {index} · {quality}" | | "Video 1 · 1080p" |
| `transfers.row.videoSingle` | "Video · {quality}" | | One-video posts |
| `transfers.row.gif` | "GIF" | | Row label |
| `transfers.row.photo` | "Photo" | | Row label |
| `transfers.status.waiting` | "Waiting" | | Row status |
| `transfers.status.paused` | "Paused" | | Row status |
| `transfers.status.saving` | "Saving…" | | Row status |
| `transfers.status.saved` | "Saved" | | Row status |
| `transfers.status.failed` | "Failed" | | Row status |
| `transfers.status.canceled` | "Canceled" | | Row status |
| `transfers.status.unavailable` | "Unavailable" | | Row status |
| `transfers.status.interrupted` | "Interrupted" | | Relaunch row: "Interrupted · Download again" (9.7) |
| `transfers.status.readyToSave` | "Ready to save" | | Relaunch row (9.7) |
| `transfers.action.retry` | "Retry" | | Row button |
| `transfers.action.save` | "Save" | | Ready to save row |
| `transfers.action.downloadAgain` | "Download again" | | Interrupted row |
| `transfers.action.resume` | "Resume" | | Paused row after a relaunch (Android, 9.7) |
| `transfers.pill.savingVideo` | "Saving video · {percent}" | | TransferPill: "Saving video · 62%" |
| `transfers.pill.savingGif` | "Saving GIF · {percent}" | | TransferPill |
| `transfers.pill.savingPhoto` | "Saving photo · {percent}" | | TransferPill |
| `transfers.pill.savingItems` | "Saving {count} items · {percent}" | | "Saving 2 items · 46%" (6.20) |
| `transfers.pill.offline` | "Waiting for connection · {percent}" | | "Waiting for connection · 46%" |
| `transfers.pill.paused` | "Paused · Resume" | Android only | Relaunch (9.7) |
| `transfers.pill.ready.one` | "1 download ready · Save" | | iOS return (9.7) |
| `transfers.pill.ready.other` | "{count} downloads ready · Save" | | Same |
| `transfers.pill.savedVideo` | "Saved video" | | Done, one item |
| `transfers.pill.savedGif` | "Saved GIF" | | Done, one item |
| `transfers.pill.savedPhoto` | "Saved photo" | | Done, one item |
| `transfers.pill.savedItems` | "Saved {count} items" | | "Saved 2 items" |
| `transfers.pill.failed.one` | "1 save failed · Review" | | Failed |
| `transfers.pill.failed.other` | "{count} saves failed · Review" | | Failed |
| `transfers.pill.interrupted.one` | "1 save interrupted · Review" | | Relaunch (9.7) |
| `transfers.pill.interrupted.other` | "{count} saves interrupted · Review" | | Relaunch |

#### details

| Key | Text | Android, when different | Where |
|---|---|---|---|
| `details.title` | "Details" | | Sheet title (7.9) |
| `details.label.post` | "Post" | | Label |
| `details.label.author` | "Author" | | Label |
| `details.label.posted` | "Posted" | | Label |
| `details.label.saved` | "Saved" | | Label |
| `details.label.type` | "Type" | | Label |
| `details.label.quality` | "Quality" | | Label |
| `details.label.dimensions` | "Dimensions" | | Label |
| `details.label.duration` | "Duration" | | Label |
| `details.label.size` | "Size" | | Label |
| `details.label.file` | "File" | | Label |
| `details.label.inPhotos` | "In Photos" | "In Gallery" | Label |
| `details.value.author` | "{name} (@{handle})" | | "NASA (@nasa)" |
| `details.value.type` | "{type} ({index} of {total} in the post)" | | "Video (1 of 2 in the post)". A one-item post shows just "{type}". |
| `details.value.video` | "Video" | | `{type}` |
| `details.value.gif` | "GIF" | | `{type}` |
| `details.value.photo` | "Photo" | | `{type}` |
| `details.value.quality` | "{label} · {bitrate}" | | "1080p · 2.2 Mbps". A GIF (bitrate 0) shows just "{label}". |
| `details.value.dimensions` | "{width} × {height}" | | "1920 × 1080" |
| `details.value.yes` | "Yes" | | In Photos |
| `details.value.no` | "No" | | In Photos |
| `details.copyLink` | "Copy link" | | M secondary |
| `details.openInX` | "Open in X" | | Tertiary |
| `details.delete` | "Delete" | | M destructive |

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
| `toast.deleted` | "Deleted" | | Delete one (7.3) |
| `toast.deletedItems` | "Deleted {count} items" | | "Deleted 3 items" |
| `toast.fileRemoved` | "File removed" | | Remove file |
| `toast.filesRemoved` | "{count} files removed" | | Remove files, several |
| `toast.libraryFilesCleared` | "Library files cleared" | | Settings (7.5) |
| `toast.historyCleared` | "History cleared" | | Settings |
| `toast.transfersCleared` | "Finished transfers cleared" | | Clear finished in Transfers (7.9), with Undo ("Undo clear") |
| `toast.copied` | "Copied" | | The About page's version line (7.5) |
| `toast.linkCopied` | "Link copied" | | Copy link |
| `toast.textCopied` | "Text copied" | | Copy text |
| `toast.savedToPhotos` | "Saved to Photos" | "Saved to Gallery" | Save to Photos Again (7.3, 7.4) |
| `toast.savedItemsToPhotos` | "Saved {count} items to Photos" | "Saved {count} items to Gallery" | Bulk save |
| `toast.savedSomeToPhotos` | "Saved {saved} of {total} to Photos" | "Saved {saved} of {total} to Gallery" | Bulk save, some refused (8.9) |
| `toast.allowAccess` | "Allow Photos access to save" | "Allow storage access to save" | 8.9, with **Open Settings** |
| `toast.saveFailed` | "Couldn't save to Photos" | "Couldn't save to Gallery" | 8.9, with **Share instead** |
| `toast.noSpace` | "Not enough space to save" | | 8.9, with **Manage storage** |
| `toast.itemMissing` | "That item isn't in your Library anymore" | | Deep link to a missing item (2.6) |
| `toast.linkFailed` | "Couldn't open the link" | | 8.9 |
| `toast.shareUnavailable` | "Sharing isn't available here" | | 8.9 |

Toast actions other than **Undo** reuse the `error.action.*` keys.

#### offline

| Key | Text | Android, when different | Where |
|---|---|---|---|
| `offline.title` | "You're offline" | | OfflineBanner (6.22) |
| `offline.detail` | " · Saves continue when you're back" | | OfflineBanner, second part |
| `offline.back` | "Back online" | | Reconnected, held 1500 ms |

#### crash

`src/components/app-error.tsx` keeps this copy inline, because it must not import anything that could be what crashed (7.7). A unit test asserts that its inline copy equals these keys.

| Key | Text | Android, when different | Where |
|---|---|---|---|
| `crash.title` | "Something went wrong" | | 7.7 |
| `crash.appBody` | "X Video hit an unexpected problem. Your saved videos are safe." | | App-level boundary |
| `crash.screenBody` | "This screen hit an unexpected problem. Your saved videos are safe." | | Screen-level boundary |
| `crash.retry` | "Try again" | | M primary |
| `crash.copyDetails` | "Copy error details" | | Tertiary |
| `crash.copied` | "Copied" | | The button's label for 2 s after copying |
| `crash.knownProblems` | "Known problems" | | Tertiary, opens `{repository}/issues` (7.7) |
| `crash.details` | "X Video {version} ({build}) · {os} {osVersion} · {errorName}: {errorMessage}" | | Copied text |

`{os}` is "iOS" or "Android".

#### a11y

Spoken-only text: accessibility labels, hints, values and announcements. Visible text that is also spoken (button titles, captions) isn't repeated here. Units and times inside these strings use the spoken forms of 9.4.

| Key | Text | Android, when different | Where |
|---|---|---|---|
| `a11y.save.help` | "How to save from X" | | Save header help button (6.30) |
| `a11y.dock.label` | "Save controls" | | Dock toolbar (6.1) |
| `a11y.dock.saveSize` | "{action}, {size}" | | Primary label: "Save video, about 24 megabytes" (`{size}` spoken, with "about" for estimates) |
| `a11y.dock.postReady` | "Post ready. {name}. {action}." | | Announcement at R (4.3): "Post ready. NASA. Save video, about 24 megabytes." |
| `a11y.dock.cancel.one` | "Cancel download" | | Cancel × |
| `a11y.dock.cancel.other` | "Cancel downloads" | | Cancel × on a batch |
| `a11y.dock.cancelDisabled` | "Saving to Photos can't be canceled" | "Saving to Gallery can't be canceled" | Hint while Cancel is disabled |
| `a11y.dock.play` | "Play" | | Done side button |
| `a11y.dock.share` | "Share" | | Done side button |
| `a11y.dock.dismiss` | "Dismiss" | | Error side button |
| `a11y.dock.retryIn.one` | "Tries again by itself in 1 second" | | Rate-limit primary hint (8.2), in the last second |
| `a11y.dock.retryIn.other` | "Tries again by itself in {count} seconds" | | Rate-limit primary hint (8.2): "Tries again by itself in 24 seconds" |
| `a11y.notice.dismissNudge` | "Dismiss suggestion" | iOS only | Nudge × (6.3) |
| `a11y.notice.notNow` | "Not now" | Android only | Suggestion × |
| `a11y.notice.dismiss` | "Dismiss" | | Any other notice ×, the Library reset card × |
| `a11y.input.label` | "X post link" | | SmartInput (6.2) |
| `a11y.input.hint` | "Paste or type a link to a post on X" | | SmartInput |
| `a11y.input.clear` | "Clear link" | | Clear button |
| `a11y.input.cancel` | "Cancel" | | Clear button during `resolving` |
| `a11y.quality.chip` | "Quality: {label}" | | QualityChip: "Quality: 1080p" |
| `a11y.quality.chipHint` | "Opens quality options" | | QualityChip |
| `a11y.quality.row` | "{label}{tags}, {size}" | | "1080p, best, about 24 megabytes" |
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
| `a11y.media.saved` | ", saved" | | Appended after a save |
| `a11y.tile.video` | "Video {index} of {total}, {duration}" | | MediaTile: "Video 2 of 4, 31 seconds" |
| `a11y.tile.gif` | "GIF {index} of {total}" | | "GIF 3 of 4" |
| `a11y.tile.photo` | "Photo {index} of {total}" | | "Photo 4 of 4" |
| `a11y.tile.unavailable` | ", unavailable" | | "Video 2 of 4, unavailable" |
| `a11y.tile.percent` | "{percent} percent" | | Value during a transfer: "62 percent" |
| `a11y.tile.saved` | "Saved" | | Value after a save |
| `a11y.carousel.page` | "{type} {index} of {total}" | | Player pager: "Video 2 of 4" |
| `a11y.progress.video` | "Downloading video" | | The Charge (6.15) |
| `a11y.progress.gif` | "Downloading GIF" | | The Charge |
| `a11y.progress.photo` | "Downloading photo" | | The Charge |
| `a11y.progress.items` | "Saving {count} items" | | The Charge, batch: "Saving 4 items" |
| `a11y.progress.value` | "{percent} percent, {pair}" | | "62 percent, 14.9 of 24 megabytes" |
| `a11y.progress.milestone` | "{percent} percent" | | Milestone announcement (12.5): "50 percent" |
| `a11y.progress.milestoneBatch` | "{percent} percent, {saved} of {total} saved" | | Batch milestone (12.5): "50 percent, 2 of 4 saved" |
| `a11y.progress.stalled` | "Waiting for X" | | Stall announcement after 5000 ms (12.5) |
| `a11y.progress.resumed` | "Download resumed" | | After an announced stall, an offline pause or an Undo (12.5) |
| `a11y.progress.saving` | "Saving to Photos" | "Saving to Gallery" | S + 1500 ms, if not done (12.5) |
| `a11y.progress.savingLibrary` | "Saving to Library" | | Same, with Save to Photos off |
| `a11y.card.header.one` | "Saving 1 item from at {handle}, {percent} percent" | | DownloadCard, one item |
| `a11y.card.header.other` | "Saving {count} items from at {handle}, {percent} percent" | | DownloadCard: "Saving 4 items from at nasa, 46 percent" |
| `a11y.card.row` | "{label}, {status}" | | "Video 2, 2.6 of 4.3 megabytes" |
| `a11y.card.retry` | "Retry {type} {index}" | | "Retry photo 4" (`{type}` lowercase) |
| `a11y.pill.saving.one` | "Transfers: saving {type}, {percent} percent. Opens transfers." | | TransferPill, one item |
| `a11y.pill.saving.other` | "Transfers: saving {count} items, {percent} percent. Opens transfers." | | "Transfers: saving 3 items, 46 percent. Opens transfers." |
| `a11y.pill.hintOpen` | "Opens transfers" | | Hint for the other pill states, whose label is their visible text |
| `a11y.pill.hintResume` | "Resumes the download" | Android only | "Paused · Resume" |
| `a11y.pill.hintSave` | "Saves the download" | | "1 download ready · Save" |
| `a11y.toast.undoAvailable` | "{message}. Undo available." | | Toast announcement (6.21) |
| `a11y.toast.undoDelete` | "Undo delete" | | Undo action label |
| `a11y.toast.undoCancel` | "Undo cancel" | | Undo action label |
| `a11y.toast.undoRemove` | "Undo remove" | | Undo action label |
| `a11y.toast.undoClear` | "Undo clear" | | Undo action label |
| `a11y.offline.off` | "You're offline. Saves continue when you're back." | | OfflineBanner announcement |
| `a11y.offline.back` | "Back online." | | OfflineBanner announcement |
| `a11y.skeleton` | "Loading post" | | Skeleton container (6.23) |
| `a11y.success.photos` | "Saved to Photos" | "Saved to Gallery" | Done announcement at D + 180 |
| `a11y.success.library` | "Saved to Library" | | Done announcement, Save to Photos off |
| `a11y.partial.download` | "Saved {saved} of {total}. {failed} couldn't download." | | Partial announcement (8.8) |
| `a11y.partial.save` | "Saved {saved} of {total}. {failed} couldn't be saved." | | Partial announcement |
| `a11y.error.card` | "{title}. {body}" | | Card and notice announcement (6.18) |
| `a11y.library.row` | "{media}, by {name}, {time}. {snippet} {size}{inPhotos}." | | "Video, 1 minute 27 seconds, by NASA, 2 hours ago. Liftoff! Watch the full launch… 24 megabytes, saved to Photos." |
| `a11y.library.inPhotos` | ", saved to Photos" | ", saved to Gallery" | `{inPhotos}` |
| `a11y.library.rowHint` | "Opens the player" | | Row hint |
| `a11y.library.rowHintRemoved` | "Downloads it again" | | Row hint, file removed |
| `a11y.library.action.share` | "Share" | | `accessibilityActions` (6.25) |
| `a11y.library.action.saveAgain` | "Save to Photos again" | "Save to Gallery again" | `accessibilityActions` |
| `a11y.library.action.copyLink` | "Copy link" | | `accessibilityActions` |
| `a11y.library.action.openPost` | "Open post in X" | | `accessibilityActions` |
| `a11y.library.action.removeFile` | "Remove file" | | `accessibilityActions` |
| `a11y.library.action.delete` | "Delete" | | `accessibilityActions` |
| `a11y.library.viewGrid` | "Show as grid" | | View toggle |
| `a11y.library.viewList` | "Show as list" | | View toggle |
| `a11y.library.select` | "Select" | Android only | `list-checks` button |
| `a11y.library.closeSelect` | "Done" | Android only | Select-mode × |
| `a11y.player.video` | "Video by {name}, {duration}" | | "Video by NASA, 1 minute 27 seconds" |
| `a11y.player.gif` | "GIF by {name}" | | Player |
| `a11y.player.photo` | "Photo by {name}" | | Player |
| `a11y.player.scrubber` | "{elapsed} of {total}" | | Scrubber value, spoken forms: "42 seconds of 1 minute 27 seconds" for "0:42 of 1:27" |
| `a11y.player.close` | "Close" | | Top bar |
| `a11y.player.mute` | "Mute" | | Top bar |
| `a11y.player.unmute` | "Unmute" | | Top bar |
| `a11y.player.pip` | "Picture in picture" | | Top bar |
| `a11y.player.fullScreen` | "Full screen" | | Top bar |
| `a11y.player.more` | "More options" | | Top bar `•••` |
| `a11y.player.play` | "Play" | | Center button |
| `a11y.player.pause` | "Pause" | | Center button |
| `a11y.player.share` | "Share" | | Toolbar |
| `a11y.player.save` | "Save to Photos" | "Save to Gallery" | Toolbar |
| `a11y.player.openInX` | "Open in X" | | Toolbar |
| `a11y.player.delete` | "Delete" | | Toolbar |
| `a11y.settings.choice` | "{title}, {value}" | | Choice rows; the screen reader adds the role: "Default quality, Best. Button." |
| `a11y.onboarding.step` | "Step {index} of 3. {text}." | | "Step 1 of 3. In X, tap Share on a post." |
| `a11y.tab.saveBusy` | "Save, transfer in progress" | | The Save tab's label while the Save dot shows (12.1) |
| `a11y.sheet.close` | "Close" | | Every sheet's ×: always on Android, and on iOS at the full detent (6.19, 12.1) |

### 10.5 Strings outside `strings.ts`

| String | Where it lives | Text | Rule |
|---|---|---|---|
| iOS add-only Photos purpose string | `app.config.ts`, `savePhotosPermission` of the expo-media-library plugin | "X Video saves the videos, GIFs and photos you choose to your library." | Unchanged. Covered by the copy test. |
| App name, share-extension name, Android share target | `app.config.ts`, `plugins/with-x-video.js` | "X Video" | Covered by the copy test |
| App description | `description` in `package.json`, which `app.config.ts` passes on, so it ships inside the app through `expo-constants` | "Save videos, GIFs and photos from public X posts to your phone." | Replaces the current text, which ends "No accounts, no sign-in." and fails rule 1. Covered by the copy test. |
| Variant labels | `src/engine/media.ts` | "1080p" and other `{short side}p` labels; "High", "Medium" and "Low" when X gives no size; "Original" for a single unsized variant; "GIF" | Engine data shown as-is. The copy test covers the fixed words. |
| Formatter words | `src/engine/format.ts` (9.4) | "of", "s left", "min left", "h", "now", "m", month names, "Saved just now", "Saved {n} min ago", and the spoken forms | Covered by the formatter sample in the copy test |
| Site names | `src/engine/links.ts` | YouTube, Instagram, TikTok and the rest (10.2) | Proper names, as written there |
| Crash screen copy | `src/components/app-error.tsx` | The `crash` group | Inline by design (7.7). A test keeps it equal to `strings.crash`. |
| Mock scenario labels | `src/engine/mock.ts` | Developer-facing | Covered by the copy test after the two renames in 8.3.4 |
| System-owned text | iOS and Android | The iOS Paste control's "Paste", the Android 12+ clipboard toast ("X Video pasted from your clipboard"), the iOS "‹ X" breadcrumb, permission dialogs, share sheets | Not ours, and not tested. Our copy never quotes the permission dialogs. |

---

## 11. Platform adaptations (iOS vs Android)

X Video is one codebase that feels native on each platform. Sections 2–10 already state most platform differences where they come up. This section collects all of them in one list for implementers and QA, and settles the rules those sections leave open. "Android" means every supported version, from 7.0 (API 24) to 16 (API 36), unless a row names a version. The web build is a preview and test target only (11.14).

### 11.1 At a glance

| Area | iOS | Android | Details |
|---|---|---|---|
| Tab bar | `NativeTabs`. Liquid Glass on iOS 26 and later; `systemChromeMaterial` blur on iOS 16.4–18. BottomAccessory on Liquid Glass only. | `NativeTabs` as a Material 3 bottom navigation bar with the indicator pill, labels always shown | 2.3, 3.1.6, 11.2 |
| Sheets | formSheet with grabber, swipe down to close | formSheet as a Material bottom sheet. No grabber; 56 pt title row with ×; Back closes. | 2.2, 6.19, 11.3 |
| Paste | System Paste control (`ClipboardPasteButton`). The app only checks `hasUrlAsync()`. | **Paste link** button. The app reads the clipboard on focus to offer a suggestion; Android 12+ shows its own toast. | 6.1, 6.3, 11.4 |
| Haptics | Taptic generators | `performAndroidHapticsAsync` effects with API-level fallbacks; a vibration pattern for `success` and `error` only below API 30 | 5, 11.5 |
| Save destination | "Photos", Recents | "Gallery", `Pictures/X Video` | 10.3, 11.6 |
| Back | Edge swipe in stacks, swipe down on sheets and the Player | System Back (gesture or button), predictive back off | 2.7, 11.7 |
| System bars | View-controller-based status bar; Player hides it with its chrome | Edge-to-edge always; transparent bars; Player uses expo-status-bar | 11.8 |
| Share entry | Share extension (expo-sharing) | `ACTION_SEND` `text/plain` | 2.6, 11.9 |
| Returning to X | System "‹ X" breadcrumb | **Back to X** button (row 21) and system Back | 2.7, 11.9 |
| Keyboard dismiss | Interactive drag on the canvas | Dismiss on drag | 11.10 |
| Fonts | SF Pro; Dynamic Type ramps; Bold Text raises weights | Roboto (or the OEM system font); font scale; 600 → 500 weight map | 3.2, 11.11 |
| Icons on native surfaces | SF Symbols | Material Symbols; menus are text-only | 3.7, 11.12 |
| Large screens | iPad: all orientations, Split View | Phones portrait; Android 16 rotates and resizes on screens 600 dp and wider | 3.8, 11.13 |

### 11.2 Tab bar

`src/app/(tabs)/_layout.tsx` renders `NativeTabs` from `expo-router/native-tabs`:

| Prop | Value | Why |
|---|---|---|
| `minimizeBehavior` | `"never"` | 2.2 |
| `labelVisibilityMode` | `"labeled"` | Android shows all three labels in every state, as the 2.3 table draws them |
| `backBehavior` | Not set (default `'initialRoute'`) | System Back on Library or Settings goes to Save (2.7) |
| `tabBarRespectsIMEInsets` | Not set (default `false`) | The keyboard covers the tab bar instead of lifting it, so only the Dock moves (14.1) |
| `sidebarAdaptable` | Not set | iPad keeps the tab bar. No sidebar. |
| `preferredPlacement`, `prominent` | Not set | iOS 27 options. The system default placement stays, and no tab is prominent. |

**Re-tap.** 2.3 sets the behavior; this is how it's built.

| Trigger | Props | Re-tap result |
|---|---|---|
| `index` (Save) | `disableScrollToTop`, `disablePopToTop`, plus `disableAutomaticContentInsets` (2.2) | `Keyboard.dismiss()`. Nothing else, so work in progress never moves. |
| `library` | Native effects on (defaults) | iOS: the native scroll to top, which restores the large title and the search field, plus a fallback below. Android: the native effect, plus `scrollToOffset({ offset: 0, animated: true })` from the re-tap bus. |
| `settings` | Native effects on | Native pop to root, then scroll to top, on both platforms |

- expo-router documents `disableScrollToTop` and `disablePopToTop` as iOS props. They map to react-native-screens' `specialEffects.repeatedTabSelection`, which its Android tabs also read, so they apply on both platforms.
- The re-tap bus is `src/features/shell/tab-retap.ts`: `emitTabRetap(tab)` and `useTabRetap(tab, run)`. Screens inside the Library and Settings stacks can't reach the tab navigator's events directly, so the layout forwards them:

```tsx
<NativeTabs.Trigger
  name="library"
  listeners={({ navigation }) => ({
    tabPress: () => {
      if (navigation.isFocused()) emitTabRetap('library');
    },
  })}
>
```

- `tabPress` fires on every tap. `navigation.isFocused()` is true only for a re-tap, so a tab switch never emits.
- **The iOS fallback.** expo-router documents scroll-to-top as unsupported for `FlatList` inside native tabs, while react-native-screens finds the first scroll view down the screen's first-child chain, which the Library keeps intact (6.25). So the Library doesn't call `scrollToOffset` at once on iOS: an offset of 0 stops under the large title and the search field, and an immediate call would race the native effect. Instead, 400 ms after the re-tap it reads the last `onScroll` offset (`scrollEventThrottle={16}`). At the top with the large title expanded that offset is negative (the adjusted inset), so a native scroll that worked never triggers it. Only an offset above 0 calls `scrollToOffset({ offset: 0, animated: true })`. QA checks which path ran on every iOS version in the device matrix (16.1, 16.4).

**iOS**
- iOS 26 and later: the system draws the Liquid Glass bar. `NativeTabs.BottomAccessory` behaves as 2.3 describes and is mounted only when `isLiquidGlassAvailable()`.
- iOS 16.4–18: an opaque bar with `blurEffect: 'systemChromeMaterial'` (3.1.6).
- **Geometry and the bottom inset.** expo-router can't report the tab bar's height, so nothing measures or hard-codes it. Every tab screen ends at the system's bottom safe-area inset, which includes the tab bar on every iOS version: Save through its `SafeAreaView` (2.2), with the Dock 12 pt above it (6.1); Library and Settings through automatic content insets, so their lists scroll under the bar. On iOS 26 and later the visible bar is a floating Liquid Glass capsule inside that inset. Mockups and the reference numbers in 6.7, 6.28 and 14.1 use an 83 pt inset on the 393 × 852 iPhone for every iOS version, and draw the iOS 26 bar as a 62 pt capsule, 21 pt in from the sides and 21 pt above the bottom edge. The layout reads the measured canvas height (V), so a different real inset changes only V. QA records the real inset on iOS 26 and 27 (16.4).
- With Reduce Transparency or Increase Contrast on, the system draws the bar opaque. The app does nothing extra.
- iPad, regular width (iPadOS 18 and later): the system floats the tab bar at the top. The Dock keeps its 6.1 position above the bottom safe area. In compact width (Slide Over, a narrow Split View), the tab bar returns to the bottom.

**Android**
- The react-native-screens Material 3 bottom navigation: 80 dp plus the navigation-bar inset. Colors, indicator and ripple come from 3.1.6.
- The Save dot is `NativeTabs.Trigger.Badge` with no text, which renders as the Material small badge.
- Tab changes play no haptic on either platform (section 5).

### 11.3 Sheets

| Sheet | iOS | Android |
|---|---|---|
| `quality` | `fitToContents`, grabber, radius 28 (2.2); the system radius on iOS 26 and later (6.19) | `fitToContents`, radius 28, 56 pt title row with × (6.19) |
| `transfers` | Detents `[0.5, 1]`, starts at 0.5, grabber. `sheetExpandsWhenScrolledToEdge`: scrolling the list past its top grows the sheet. | Detents `[0.5, 1]`, starts at 0.5. The list scrolls inside the half detent; dragging the title row expands the sheet. |
| `details/[id]`, `share-help` | `fitToContents`, grabber, radius 28; the system radius on iOS 26 and later | `fitToContents`, radius 28, title row with × |

- **Closing.** iOS: swipe down, or tap the dimmed area. Android: swipe down, tap the scrim, or Back (2.7). Every sheet root sets `onAccessibilityEscape={() => router.back()}`, so the VoiceOver escape gesture (two-finger Z) closes it too.
- **Android options.**
  - `sheetGrabberVisible` is iOS-only, so the × in the title row is the visible close control.
  - `sheetElevation` stays at its default of 24.
  - `sheetShouldOverflowTopInset` stays `false`, so the full detent of `transfers` stops below the status bar.
  - Android sheets are always dimmed. iOS keeps the default, which dims every detent.
- **Keyboard.** No sheet has a text field. Every action on Save that opens a sheet (help, QualityChip, `•••`, TransferPill) calls `Keyboard.dismiss()` first, so a sheet never opens over a raised keyboard.

### 11.4 Clipboard and paste

| | iOS | Android | Web |
|---|---|---|---|
| Primary in `idle` | The system Paste control (rows 1–2). It reads the clipboard with no alert. | **Paste link** (`dock.primary.pasteLink`, rows 3–4) | **Paste link**, laid out like the iOS fallback below |
| Automatic check | `hasUrlAsync()` only. It never reads the content. | `hasStringAsync()`, then `getStringAsync()` (first 4000 characters), then `linkFromText()` | None |
| When the check runs | 300 ms after Save's first layout; 300 ms after the app becomes `active` (4.3); on `addClipboardListener` events while active | 300 ms after Save's first layout on a cold start; 300 ms after AppState `focus` while Save is the focused tab with nothing above it; 300 ms after the Save tab gains focus while the window has focus | — |
| One at a time | A newer trigger replaces a pending one | A newer trigger replaces a pending one. A read in flight absorbs new triggers. | — |
| Setting off | No `hasUrlAsync()` calls | No reads. **Paste link** still reads on tap. | — |

- **Android uses `focus`, not `active`.** Since Android 10, only the app with window focus can read the clipboard. A read at `active` can come before focus and return nothing. AppState `focus` is Android-only and fires when the window gains focus.
- **Only on Save.** The Android check never runs while Library, Settings, a sheet or the Player is in front. A read there would show the system toast with nothing visible to explain it.
- **iOS fallback.** When `isPasteButtonAvailable` is false (in practice only the web build, because the control needs iOS 16 and X Video needs 16.4), row 2 shows **Paste link** in the control's place, with the Android caption wording (`dock.caption.idle`, Android text). A tap calls `getStringAsync()`.
- **The Android 12+ toast, exactly.** Android 12 and later show "X Video pasted from your clipboard" when an app reads (`getPrimaryClip`) a clip that another app placed. It appears once per copied clip, not on every read. `hasStringAsync()` reads only the clip description, which shows no toast. Android 7–11 show no toast.
  - The toast appears on Android 12+ when a newly copied clip is checked on focus. Switching back to X Video again with the same clip shows nothing.
  - 6.3, the Android `settings.clipboard.footnote` and the Android `privacy.body` (10.4) describe it this way: "Android 12 and later show a short notice when it checks a new copy."
- **Our own copies.** Copy link and Copy text (menus, Details, Player `•••`) go through `writeClipboard()` in `src/core/clipboard.ts`, which remembers any link in the text before `Clipboard.setStringAsync()`, so a link the user copied from X Video never comes back as a suggestion. On iOS, the clipboard-change event caused by our own write is ignored and the write counts as dismissed, so the nudge doesn't appear for it.
- **What counts as new on iOS.** `hasUrlAsync()` can't tell one URL from another, and expo-clipboard exposes no change count. So the clipboard counts as changed only on an `addClipboardListener` event (which fires while X Video is active) or when a check finds a URL where the last check found none. Checking again never makes a dismissed nudge come back. A link copied over another link while X Video was in the background reads as the same clipboard, until the P1 module (6.3).
- **Web.** No check and no listener: expo-clipboard's web module has no `addClipboardListener`, so the hook never subscribes there.
- **Copy feedback.** Android 13 (API 33) and later show their own confirmation whenever content is copied. There, X Video skips `toast.copied`, `toast.linkCopied` and `toast.textCopied`; the `tap` haptic still plays. iOS and Android 7–12 show the toast. The crash screen's `crash.copied` label isn't a toast and shows everywhere.

### 11.5 Haptics

Section 5 owns the table. `src/core/haptics.ts` already implements it; these rules explain it and must stay true:

1. **Effects by API level.** `Platform.Version` picks the effect. `Confirm` and `Reject` need API 30; `Segment_Tick` and `Toggle_On` need API 34. Below those levels, `select` plays `Clock_Tick` and `toggle` plays `Virtual_Key`.
2. **Vibration below API 30.** On API 24–29, `success` and `error` call `notificationAsync()`, which plays a short vibration pattern through Android's `Vibrator`. No other word vibrates, and Android never calls `impactAsync()` or `selectionAsync()`.
3. **Keep `android.permission.VIBRATE`.** expo-haptics declares it in its own manifest, and the API 24–29 patterns need it. Never add it to `android.blockedPermissions`. The other effects go through `View.performHapticFeedback`, which needs no permission.
4. **No gate in the module.** The 150 ms rule is kept by its callers (section 5).
5. **Fire and forget.** Every call ends in `.catch(() => undefined)`. A rejected haptic is never an error.
6. **System settings.** The in-app Haptics setting gates both platforms. On Android, the effects also honor the system "Touch feedback" setting. On iOS, the generators honor "System Haptics". Neither is checked in code.

A unit test runs every word at API 24, 29, 30, 33, 34 and 36 with expo-haptics mocked (14.7). It asserts the call from section 5 for each, that nothing plays with the Haptics setting off or on web, and that Android reaches `notificationAsync()` only for `success` and `error` below API 30.

### 11.6 Photos and Gallery

| | iOS | Android |
|---|---|---|
| Name in copy | "Photos" | "Gallery" (10.3) |
| Where files land | The Photos library, in Recents. Add-only access can't create albums. | `Pictures/X Video` through MediaStore |
| Done caption | `success.caption.photos`: "In Photos › Recents" | "In Gallery › X Video" |
| Permission prompt | At the first save: the add-only prompt with the `savePhotosPermission` purpose string (10.5) | Android 11 and later: none. Android 7–10: the storage prompt at the first save. |
| Access refused | `toast.allowAccess` ("Allow Photos access to save") with **Open Settings** | "Allow storage access to save" with **Open Settings** |
| Open Settings | `Linking.openSettings()` opens X Video's page in Settings | `Linking.openSettings()` opens X Video's App info |
| Library-copy setting | Save to Photos | Save to Gallery (10.3) |

`t()` picks the column from `platformSide()` (11.14). No component spells either word itself.

### 11.7 Back and predictive back

- **iOS has no system Back.** Settings sub-pages swipe from the left edge. Sheets swipe down. The Player closes with its own swipe down or × (2.2 turns the system gesture off).
- **Android keeps predictive back off.** `predictiveBackGestureEnabled: false` stays in `app.config.ts`, which sets `android:enableOnBackInvokedCallback="false"`.
  - X Video targets API 36. Android 16 turns predictive back on by default for such apps and stops sending `onBackPressed` and `KEYCODE_BACK`; the opt-out keeps both, so `BackHandler` works on every version.
  - The cost: no back-to-home preview animation when Back leaves the app. Accepted, because Back on Save must be able to return to `idle` first (2.7).
  - QA runs the whole 2.7 table on Android 16 as well as 11 and 14 (16.4).
- **Android Back order.** The first match wins:
  1. The keyboard closes (system).
  2. An open menu or popup closes (system).
  3. The top sheet closes.
  4. The Player: the native full-screen view exits first (expo-video handles Back there), then the Player closes.
  5. Library select mode ends.
  6. Library search closes.
  7. A Settings sub-page pops.
  8. Library or Settings goes to Save (`backBehavior`).
  9. Save applies its 2.7 rows (a non-`idle` state returns to `idle`, row 21 exits to the sharing app). In `idle`, Back goes to the system.
- Each screen registers `BackHandler.addEventListener('hardwareBackPress', …)` only while focused (`useFocusEffect`) and returns `true` only when it handled the press.

### 11.8 System bars and edge-to-edge

- **iOS uses view-controller-based status bar appearance.** Add `UIViewControllerBasedStatusBarAppearance: true` to `ios.infoPlist` in `app.config.ts`. Expo's template sets it to `false`.
  - Apps built with the iOS 27 SDK can't use the app-level status bar API that `false` relies on. React Native 0.88 then warns and the status bar never changes.
  - With `true`, `<StatusBar>` from expo-status-bar sets `RCTStatusBarAppearance`, which Expo's root view controller reports to iOS. The native-stack status bar options also need `true`.
- **Root.** `src/app/_layout.tsx` keeps `<StatusBar style="auto" />`: dark icons on light screens, light icons on dark ones.
- **Root background.** `SystemUI.setBackgroundColorAsync(bg.canvas)` runs at module scope in `src/app/_layout.tsx` with the startup scheme. `AppThemeProvider` runs it again whenever the resolved scheme or contrast changes. This color shows behind keyboard and modal transitions, so it must never flash white in dark mode.
- **Android is always edge-to-edge.** SDK 58 doesn't offer an opt-out, and Android 16 removes it. Both bars are transparent and content draws under them. Insets come from react-native-safe-area-context and the tabs' `SafeAreaView` (2.2, 3.8).
  - `KeyboardProvider` keeps the bars translucent (`statusBarTranslucent`, `navigationBarTranslucent`, `preserveEdgeToEdge`), so it changes nothing here.
- **Navigation bar.** No expo-navigation-bar. In gesture navigation, the handle adapts by itself. In 3-button navigation, Android draws its own translucent scrim behind the buttons. QA checks the buttons stay legible on `bg.canvas` in both schemes, including when Appearance in Settings differs from the system's.
- **Player.** The Player always shows light status bar content. It hides the status bar with its chrome.

| | iOS | Android |
|---|---|---|
| Route options (`player/[id]`) | `statusBarStyle: 'light'`, `autoHideHomeIndicator: true` | None |
| Inside the Player | `<Stack.Screen options={{ statusBarHidden: !chromeVisible, statusBarAnimation: 'fade' }} />` | `<StatusBar style="light" hidden={!chromeVisible} animated />` from expo-status-bar |

  - On iOS, the full-screen modal answers status bar questions for itself. The root `<StatusBar>` can't style it, so it needs the route options.
  - On Android, never set a native-stack status bar option on any screen. Once one screen sets one, react-native-screens takes over the status bar for every screen and the root `<StatusBar>` stops working. The Player's expo-status-bar element sits on top of the root one while mounted and reverts when the Player closes.
- **No immersive mode.** The navigation bar never hides, except inside expo-video's native full-screen view (`enterFullscreen()`), which manages the bars itself.

### 11.9 Share entry and returning to X

| | iOS | Android |
|---|---|---|
| How a share arrives | X Video's share extension (expo-sharing, activation rule: text plus one web URL) opens `xvideo://expo-sharing?text=…` | `ACTION_SEND` with `text/plain`. `singleTask` launch: a share while the app runs arrives as a new intent; a cold start reads `getSharedPayloads()`. |
| Route | `+native-intent` → `routeForSystemPath()` → `/?shared=<link>&at=<ms>&via=share` | Same |
| Returning | The system "‹ X" breadcrumb at the top left. No button. | **Back to X** (`dock.primary.backToX`, row 21) and system Back call `BackHandler.exitApp()` (2.7) |

- **`via=share`.** `shareRoute()` in `src/core/share.ts` appends `&via=share`. Deep links (`xvideo:///?shared=…`) pass through unchanged and have no `via`.
  - The Save machine's `SHARE` event carries `via: 'share' | 'link'`. Only `'share'` turns on auto-save (7.2), the one-time privacy line (6.17) and row 21.
  - A deep link behaves like a pasted link: resolve, then wait for a tap on the Save button (rows 7–13).
  - `via` is new: today's `shareRoute()` doesn't add it.
- **Where Back to X goes.** `exitApp()` returns to whichever app shared, which is X in the common case. Android doesn't tell the app which app shared, so the label stays `dock.primary.backToX`.
- **Repeat shares.** `at` makes a repeat share of the same link a new navigation (existing). The machine accepts it in any state (2.5).

### 11.10 Keyboard

- **SmartInput** keeps the 6.2 props and adds `autoComplete="off"` and, on Android, `importantForAutofill="no"`, so Autofill never offers saved entries over the Dock.
- **The canvas ScrollView:**
  - iOS: `keyboardDismissMode="interactive"` (7.1). The Dock tracks the finger frame for frame (14.1).
  - Android: `keyboardDismissMode="on-drag"`. React Native's `interactive` is iOS-only.
  - Both: `keyboardShouldPersistTaps="handled"`, so canvas buttons (recents, **Try another link**) work with the keyboard up.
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
- **Bold Text.** On iOS, `text.tsx` raises each weight one step when `useA11y().boldText` is true (3.2). Android 12+ applies its own Bold text setting to all text, so `text.tsx` does nothing there.
- **Metrics.** Android sets `includeFontPadding: false` on every Text, so the role's `lineHeight` is the real line height on both platforms. `numeric.*` roles set `fontVariant: ['tabular-nums']`.
- **Scaling.** `allowFontScaling` stays on everywhere. The caps come from `maxScale` (12.3).

### 11.12 Icons

- **In content**, both platforms use lucide through `src/ui/icon.tsx` (3.7). The same glyph on both platforms keeps screenshots comparable and the brand consistent.
- **On native surfaces**, the platform's own set: SF Symbols in the iOS tab bar and iOS menus, Material Symbols in the Android tab bar (2.3). Android menus are text-only (3.7).
- `expo-symbols` (`SymbolView`) is never used inside content.

### 11.13 Tablets, foldables and orientation

- **iPhone: portrait only** (`orientation: 'portrait'`).
- **iPad: every orientation, plus Split View, Slide Over and Stage Manager.** `ios.supportsTablet: true` without `requireFullScreen` makes Expo write all four orientations to `UISupportedInterfaceOrientations~ipad`, with `UIRequiresFullScreen` false.
- **Android phones: portrait.** On Android 16, apps that target API 36 can't restrict orientation or resizing on displays 600 dp and wider. Tablets and unfolded foldables therefore rotate and resize. Expo's `MainActivity` handles size and orientation changes in place (`android:configChanges`), so a rotation keeps all state.
- **Layout on large windows:**
  - Content columns, sheets and Settings are centered and at most 560 wide; the Library grid fills the window (3.8).
  - The Dock re-measures its keyboard distance on every window size change (14.1).
  - Small windows get no mode of their own: the canvas fits from measured space (3.8), whatever the device.
- **Player.** On phones, it stays portrait. Rotation happens only in `enterFullscreen()`; `fullscreenOptions={{ enable: true, orientation: 'landscape' }}` opens landscape videos in landscape (6.26 offers full screen only for aspect ratios over 1.2). On tablets the Player rotates with the window.

### 11.14 Web (preview and test target)

The web build runs the mock engine (`src/core/client.web.ts`) and is used for screenshots and end-to-end tests. It isn't shipped.

- **`platformSide()`** in `src/ui/platform.ts` returns which platform's copy and Dock rows to use:
  - On iOS and Android it returns `Platform.OS`.
  - On web it returns `'ios'` when the user agent contains `iPhone` or `iPad`, and `'android'` otherwise.
  - `t()`, `dockModel()` and `useMaterial()` call it, never `Platform.OS`.
- **What differs on web:**
  - No Paste control. The `'ios'` side shows the fallback row 2 (11.4); the `'android'` side shows rows 3–4.
  - No automatic clipboard check.
  - No haptics.
  - No Liquid Glass: `useMaterial()` returns the blur or solid fallback.
  - The dark Dock blur: expo-blur's web `BlurView` paints `systemChromeMaterialDark` as 75% black, which makes the Dock almost black on the canvas. In dark mode the web Dock draws `bg.elevated` at 72% over the same backdrop blur (`saturate(180%) blur(20px)`) instead: `#17191D` on the canvas, as the dark mockup shows the chrome material. Light mode keeps the `BlurView`.
  - Sheets: expo-router 58 has no web modal, and a `formSheet` route renders as a plain page there. Each sheet route sets `presentation: Platform.select({ web: 'transparentModal', default: 'formSheet' })` and `animation: Platform.select({ web: 'none' })`. Its content sits in `src/ui/web-sheet.tsx`, which on web draws the `overlay.scrim` backdrop (a tap calls `router.back()`) and a bottom-anchored `bg.elevated` panel: top radius 28, at most 560 wide, with the 6.19 title row. On iOS and Android, `WebSheet` returns its children unchanged.
  - Safe areas: `src/app/+html.tsx` is Expo Router's default root HTML with `viewport-fit=cover`, so the page reaches under the notch and the home indicator and `env(safe-area-inset-*)` gives the safe-area views real insets. Expo Router uses it for `web.output: 'static'` and `'server'` only. With `'single'` (`app.config.ts`), Expo CLI builds `index.html` from `public/index.html` when there is one, else from its own template, which has no `viewport-fit=cover`; until one of those changes, the insets read 0 in mobile Safari.
- **Playwright projects** (`playwright.config.ts`): keep `phone-light` and `phone-dark` (iPhone 15, iOS side) and `android` (Pixel 7, light). Add `android-dark` (Pixel 7, `colorScheme: 'dark'`). Every screenshot test runs in all four.

---

## 12. Accessibility

The bar for release is: a VoiceOver or TalkBack user can save a video from a share or a paste, hear progress, and know where it went, at the same speed as anyone else. The rules here apply to every screen. Section 16.5 lists the checks.

### 12.1 Roles, labels and focus order

**Rules for every screen**

1. Every control has a role and a label. A label **starts with the visible text**, so Voice Control and Voice Access ("Tap Save video") work. Spoken detail, such as the size or state, comes after it.
2. Hints come only from `a11y.*` hint keys and never repeat the label.
3. Screen titles and section titles have `accessibilityRole="header"`.
4. One tap target is one element. A row's parts go into the row's label, not separate stops.
5. Decorative elements are hidden: the brand tile, the Drop mark, illustrations, the Link Lift, skeleton shapes and the Charge sheen. Use `accessible={false}` and `aria-hidden` (rule 9).
6. Every thumbnail, avatar, MediaHero, MediaTile, `VideoView` and photo view sets `accessibilityIgnoresInvertColors`, so Smart Invert leaves media alone.
7. Disabled controls stay focusable, with `aria-disabled` (rule 9) and a label that says why when 6.1 gives one.
8. Focus order is visual order: top to bottom, leading to trailing. Native sheets and the Player are modal for VoiceOver and TalkBack on their own; no `accessibilityViewIsModal` is added.
9. **States, values and hiding go through the `aria-*` props**: `aria-disabled`, `aria-busy`, `aria-checked`, `aria-selected`, `aria-valuemin`, `aria-valuemax`, `aria-valuenow`, `aria-valuetext` and `aria-hidden`. React Native maps them to `accessibilityState`, `accessibilityValue`, `accessibilityElementsHidden` and `importantForAccessibility`; React Native Web keeps them and drops those four. Where this spec writes `accessibilityState={{ busy: true }}` and the like, the code sets the `aria-*` prop. An `Svg` (icons, badges, the Drop mark) isn't a View, so React Native doesn't map its `aria-hidden`: it also sets `accessibilityElementsHidden` and `importantForAccessibility="no-hide-descendants"`.
10. **The web** (11.14) can't group: React Native Web drops a View's `accessible` and its `accessibilityLabel` reaches no screen reader. A group read as one label (the PostCard header and stats, the onboarding and teaching steps, the skeleton) adds a `WebLabel` (`src/ui/a11y/web-label.tsx`), the label as visually hidden text, and hides its visible parts with `aria-hidden={WEB_HIDDEN}`; both do nothing on iOS and Android. A group that is a button there makes its own button the element on the web (the sensitive cover's **Show**, 6.9). Section titles add `aria-level={2}`, since a header with no level becomes an `h1`. A Pressable with `focusable={false}` leaves the tab order (`tabIndex` −1); so does a disabled one, so rule 7 holds on iOS and Android only: React Native Web draws a disabled button as a native disabled `<button>`, which nothing makes focusable, and screen readers still reach it by browsing. A tile is a checkbox or a button, not a range, so on the web its value (`a11y.tile.percent`, `a11y.tile.saved`) ends its label instead ("Video 2 of 4, 31 seconds, 62 percent", `tileLabelWithValue`); iOS and Android keep it as the `accessibilityValue`. A web sheet's dialog is named by its `SheetHeader` title (`aria-labelledby`).

**Save, fixed elements**

| Order | Element | Role | Label | Hint, value, state |
|---|---|---|---|---|
| 1 | Header title | header | `save.header.title` | The 28 pt brand tile is hidden |
| 2 | Help | button | `a11y.save.help` | Large Content Viewer (12.3) |
| 3… | Canvas (below) | | | |
| Dock | Container | toolbar | `a11y.dock.label` | Order inside: notice → input → caption → primary → side (6.1) |
| D1 | Notice | button when tappable, otherwise text | `a11y.error.card` ("{title}. {body}") or the notice text | × buttons: `a11y.notice.dismissNudge` (iOS nudge), `a11y.notice.notNow` (Android suggestion), `a11y.notice.dismiss` (others) |
| D2 | SmartInput | text field (system) | `a11y.input.label` | Hint `a11y.input.hint`. Clear ×: `a11y.input.clear`, or `a11y.input.cancel` in `resolving`. The Link Lift overlay is hidden; the field's value is the link. |
| D3 | Caption | text | Its visible text | In the focus order only when it carries a hint or an error (6.1). See below. |
| D4 | Primary slot | Depends on the row | See below | One persistent host view (12.2) |
| D5 | Side buttons | button | `a11y.dock.play`, `a11y.dock.share`, `a11y.dock.dismiss`, `a11y.dock.cancel.one` / `.other` | Cancel while saving: disabled, hint `a11y.dock.cancelDisabled` |
| — | Tab bar | system | Tab labels | While the Save dot shows, the Save trigger's `accessibilityLabel` is new `a11y.tab.saveBusy` ("Save, transfer in progress") |

**Dock rows (6.1)**

| Rows | Primary | Caption |
|---|---|---|
| 1–2 (iOS `idle`) | The system Paste control. iOS supplies its role and "Paste" label; the app adds nothing. | `dock.caption.idle`: focusable (a hint) |
| 3–4 (Android `idle`) | Button `dock.primary.pasteLink` | `dock.caption.idle` or `dock.caption.suggestion`: focusable |
| 5 (`typing`) | Button `dock.primary.findPost`, disabled while empty | The live hint (`input.hint.*`): focusable |
| 6 (`resolving`) | Button with the loading label (`dock.primary.findingPost` or `dock.primary.openingLink`), `accessibilityState={{ busy: true, disabled: true }}` | Hidden; the busy state says it. Only the 7 s hint is announced (9.1). |
| 7–11 (`ready`) | Button. Label `a11y.dock.saveSize` ("Save video, about 24 megabytes"). Its hint is the caption text ("Best quality · Saves to Photos"). | Hidden; it is the primary's hint |
| 8 (dedupe) | Button `a11y.dock.saveSize` with `dock.primary.saveAgain` as the action | The `dedupe` notice is a button ("Already in your Library · Play") |
| 12 (none selected) | Button `dock.primary.selectItems`, disabled | `dock.caption.selectHint`: focusable |
| 13 (Ask) | Button `dock.primary.chooseQuality` | `dock.caption.askQuality`: focusable |
| 14–17 (`active`) | The Charge: `accessibilityRole="progressbar"`, label `a11y.progress.video` / `.gif` / `.photo` / `.items`, value `{ text: a11y.progress.value }` ("62 percent, 14.9 of 24 megabytes"). The value updates at most once a second. | Hidden; the value carries it. Row 17's notice is focusable. |
| 18–21 (`done`) | Button `dock.primary.saveAnother`, or `dock.primary.backToX` (row 21) | Hidden; the success notice (D1) carries "Saved to Photos · 24 MB" |
| 22 | Button `dock.primary.saveAnother` | `dock.caption.anotherRunning`: focusable |
| 23–25 (errors) | Button per section 8 (**Try again**, **Try another link**). The rate-limit primary's hint is `a11y.dock.retryIn`. | The error caption: focusable |

**Save canvas by state**

| State | Canvas elements, in order |
|---|---|
| `firstRun` | `onboarding.headline` (header) → the platform tip → three steps, each one element read as `a11y.onboarding.step` ("Step 1 of 3. In X, tap Share on a post.") → the privacy promise and its detail, one element → `onboarding.howSharingWorks` (button). The share-row illustration is hidden (6.28). |
| `idle` | Recents title (header) → each recent row (button, label `a11y.library.row`) → the teaching block, if shown (text) |
| `typing` | Same as `idle` |
| `resolving` | The skeleton container: label `a11y.skeleton`, `accessibilityState={{ busy: true }}`. Its shapes are hidden. |
| `ready`, `active`, `done` | PostCard header: one element, `a11y.post.header` → `•••` (`a11y.post.more`) → MediaHero (image, `a11y.media.*`), or MediaGrid tiles (checkbox, `a11y.tile.*`, `checked`), or the MediaList at font scale 1.5+ or with a screen reader (6.13) → QualityChip (button, `a11y.quality.chip`, hint `a11y.quality.chipHint`) → stats, one element (`a11y.post.stats`). During a transfer, tiles take the value `a11y.tile.percent`; after it, `a11y.tile.saved`. With the MediaList, a batch's DownloadCard follows the PostCard instead (6.16): its header, then each row and its **Retry**. The sensitive cover is a button: `post.sensitive.title`, then `post.sensitive.body`, then `post.sensitive.show`. |
| `failedResolve` | The ErrorCard: one element labeled `a11y.error.card`, then its buttons |
| `done` | As `ready`, then the one-time line (6.17), if shown: its text as one element, then **Show me** (button) when it's the tip |
| `failedTransfer`, `partial` | PostCard as in `ready`, with failed tiles labeled "…, unavailable" (`a11y.tile.unavailable`) or carrying their error state |

**Library**

| Order | Element | Role | Label | Hint, actions |
|---|---|---|---|---|
| 1 | Large title | header (native) | "Library" | |
| 2 | Search field | search (native) | System | |
| 3 | View toggle, Select | button | `a11y.library.viewGrid` / `viewList`; Select ("Select" on iOS, `a11y.library.select` on Android) | Large Content Viewer |
| 4 | Filter | Native segmented control | Each segment's text | System role and selection |
| 5 | Summary line | text | Visible text | |
| 6 | Section header | header | "Today", "Yesterday", … | |
| 7 | Row or grid tile | button | `a11y.library.row` | Hint `a11y.library.rowHint`, or `rowHintRemoved` for a removed file. `accessibilityActions`: Share, Save to Photos again, Copy link, Open post in X, Remove file, Delete (`a11y.library.action.*`). |
| — | Row in select mode | checkbox | `a11y.library.row` | `checked`. No actions. The toolbar buttons are buttons with their visible text. |
| — | Load card or reset card (8.9), first after the header | text, then its button | `a11y.error.card` ("{title}. {body}"); the reset card reads its body alone | **Try again** or **Check for updates**: button with its visible text. The reset card's ×: button, `a11y.notice.dismiss`. In the EmptyState layout, the title is a header. |
| — | Delete and Remove file while `loadFailed` (8.9) | button (Player, Details) or menu item | Visible text | `accessibilityState={{ disabled: true }}`, hint `error.library.actionsUnavailable`. Native menus show the item dimmed and add nothing. |

**EmptyState** (6.24, Library and Transfers): the illustration or icon is hidden (rule 5) → the title (header) → the body, with its numbered steps, as one element → the buttons in order.

**Player**

Order: Close (`a11y.player.close`) → Mute / Unmute → Picture in picture → Full screen → More (`a11y.player.more`) → the media (`a11y.player.video` / `gif` / `photo`, `accessibilityIgnoresInvertColors`) → Play / Pause → scrubber → Share → Save to Photos → Open in X → Delete → pager position (`a11y.carousel.page`).
- The scrubber is `accessibilityRole="adjustable"` with value `a11y.player.scrubber` ("0:42 of 1:27", spoken form). Increment and decrement move 5 s.
- `onMagicTap` on the Player root toggles play and pause. `onAccessibilityEscape` closes the Player.
- The chrome never auto-hides while a screen reader runs (6.26).

**Settings**

Section titles are headers. Toggle rows are one element with `accessibilityRole="switch"` and `accessibilityState={{ checked }}`; their label is the row title, and the footnote is the hint. Choice rows are buttons labeled `a11y.settings.choice` ("Default quality, Best"). Footnotes not attached to a row are plain text. Sub-page titles are headers. The load card (8.9) is the first element after the large title: one element read as `a11y.error.card`, then its button. While the Library can't be read, the two Clear rows stay focusable with `accessibilityState={{ disabled: true }}`, and their subtitle (`error.library.actionsUnavailable`) is the hint.

**Sheets**

| Sheet | Order |
|---|---|
| `quality` | Title (header) → × (Android; `a11y.sheet.close`, "Close", which every sheet's × uses) → rows → Save button in `mode: 'save'`. In `pick` mode, rows are `radio` with `checked`. In `save` mode, rows are buttons. Both use the label `a11y.quality.row` ("1080p, best, about 24 megabytes"). |
| `transfers` | Title → section headers → each DownloadCard header (`a11y.card.header`) → rows (`a11y.card.row`) → Retry (`a11y.card.retry`) and Cancel buttons → **Clear finished** |
| `details/[id]` | Title → label and value rows, each one element read as the label, then the value's spoken form (9.4): "Quality, 1080p, 2.2 megabits per second", "Duration, 1 minute 27 seconds" → **Copy link** → **Open in X** → **Delete** (7.9) |
| `share-help` | Title → steps (`a11y.onboarding.step` wording) → footer. Illustrations are hidden. |

**Crash screens (7.7)**: title (header, focused on mount) → body → **Try again** → **Copy error details** → **Known problems**.

### 12.2 Announcements and focus

**One way to speak.** `announce(message)` in `src/ui/a11y/announce.ts`:
- **iOS:** `AccessibilityInfo.announceForAccessibilityWithOptions(message, { queue: true })`, so it never cuts off the element VoiceOver is reading.
- **Android and web:** the message goes to the top-most mounted `<LiveAnnouncer />`. `View.announceForAccessibility` is deprecated on Android 16, so the app never uses `AccessibilityInfo.announceForAccessibility` there.
- Natively, it does nothing unless `useA11y().screenReader` is true. On web it always writes, so end-to-end tests can read it.

**`<LiveAnnouncer />`** (`src/ui/a11y/live-announcer.tsx`):
- A `View` with `accessibilityLiveRegion="polite"`, absolutely positioned at left 0, bottom 0, 1 × 1 pt, `overflow: 'hidden'`, `pointerEvents="none"`. It holds one `Text` with `color: 'transparent'`. Never use opacity 0 or `display: 'none'`, which TalkBack skips.
- When a message equals the current text, the announcer appends U+200B (alternating on and off), so the text changes and TalkBack reads it again.
- Messages go out first in, first out, at least 700 ms apart. The text clears 7000 ms after the last message.
- The root layout mounts one as the last child after the `Stack`. Each sheet root and the Player mount their own as their last child, because a live region behind a modal window isn't read. `announce()` writes to the most recently mounted announcer.
- Visible elements never carry a live region of their own. 6.2, 6.3, 6.18, 6.21 and 6.22 speak through `announce()`.

**What is announced**

| Event | Message | Source |
|---|---|---|
| Valid link typed or pasted (6.2) | `input.hint.detected` ("Looks like an X post") | SmartInput |
| Inline hint appears (10.2) | The hint text | SmartInput |
| Slow resolve (7 s) | `dock.caption.slow` | Save flow |
| Post ready (R) | `a11y.dock.postReady` | Save flow |
| Notice or ErrorCard appears | `a11y.error.card` | NoticeRow, ErrorCard |
| Transfer progress | 12.5 | `src/features/save/progress-announcer.ts` |
| Done (D + 180) | `a11y.success.photos` or `a11y.success.library` | Save flow |
| Partial | `a11y.partial.download` or `a11y.partial.save` | Save flow |
| Transfer started on Save finishes or fails while another tab is in front | The pill text: `transfers.pill.saved*`, `transfers.pill.failed.*` | `src/features/transfers/transfer-announcer.ts` |
| Toast | `a11y.toast.undoAvailable` when it has Undo, otherwise its text | Toast host |
| Offline, back online | `a11y.offline.off`, `a11y.offline.back` | OfflineBanner |

- Each event has exactly one source. In particular, the iOS bottom accessory (rendered twice by iOS, 2.3) and the TransferPill never announce.
- A notice already announced isn't announced again when it re-renders. The key is the notice's id.
- A NoticeRow speaks only while the app is active and its screen is focused. A notice that appears behind a sheet, on a tab that isn't in front, or in the background isn't announced, then or later; the reader finds it in place.

**Focus moves.** `focusOn(ref)` in `src/ui/a11y/focus.ts` calls `AccessibilityInfo.sendAccessibilityEvent(handle, 'focus')`. `setAccessibilityFocus` is deprecated. It runs only while a screen reader is on.

| Moment | Focus goes to |
|---|---|
| A share or deep link arrives (E = the navigation event) | The Dock primary slot, at E + 600 ms |
| The iOS Paste control is tapped and replaced | The primary slot, in the next animation frame |
| `ready` → `active` → `done` | Nowhere. The primary slot is one persistent host view whose content and label change, so focus stays on it. |
| **Save another** | iOS: the Paste control. Android: **Paste link**. |
| ErrorCard appears | Nowhere. Focus stays; the card is announced. |
| A sheet or the Player closes | The element that opened it, 300 ms after the close. The opener's ref is stored when it opens. |
| Crash screen mounts | Its title |
| Toast appears | Nowhere. Toasts never take focus; the Undo bar is the last element of the screen (6.21). |

### 12.3 Text size and Large Content Viewer

- **`src/ui/text.tsx`** is the only Text. `<Text role="headline">` sets `maxFontSizeMultiplier={type[role].maxScale ?? 0}` (0 means uncapped) and, on iOS, `dynamicTypeRamp={type[role].ramp}`. Roles without a cap (`body`, `postText`) scale fully; the layout reflows at 1.3, 1.5 and 2.0 (3.2).
- **Lint.** Biome bans importing `Text` from `react-native` everywhere except `src/ui/text.tsx` and `src/components/app-error.tsx` (14.7). The crash screen keeps its own `Text` so it can't fail with the theme, and sets `maxFontSizeMultiplier={2}` inline.
- **TextInput.** SmartInput uses the `body` role's metrics and no cap. Its box grows with the font (6.2).
- **Large Content Viewer (iOS).** Elements whose text is capped, or that show only an icon, set `accessibilityShowsLargeContentViewer` and `accessibilityLargeContentTitle` (their label):
  - QualityChip;
  - Dock side buttons;
  - Player top bar and toolbar buttons;
  - header IconButtons (help, view toggle, Select);
  - media badges (duration, GIF, "2 of 4").

  The tab bar has it natively. Android has no equivalent; there, the 2.0 reflow carries large text.

### 12.4 System settings

`useA11y` (`src/theme/a11y.ts`) is a zustand store that the whole app reads. It is filled at startup and kept current by events.

| Field | iOS | Android | Updates |
|---|---|---|---|
| `screenReader` | `isScreenReaderEnabled()` | Same | `screenReaderChanged` |
| `reduceMotion` | `isReduceMotionEnabled()` | Same (Remove animations) | `reduceMotionChanged` |
| `crossFade` | `prefersCrossFadeTransitions()` | Always `false` | No event exists; re-read on every AppState `active` |
| `boldText` | `isBoldTextEnabled()` | `false` (the system applies its own) | `boldTextChanged` |
| `reduceTransparency` | `isReduceTransparencyEnabled()` | `false` | `reduceTransparencyChanged` |
| `highContrast` | `isDarkerSystemColorsEnabled()` | `isHighTextContrastEnabled()` | `darkerSystemColorsChanged` / `highTextContrastChanged` |
| `invertColors` | `isInvertColorsEnabled()` | Same | `invertColorsChanged` |
| `grayscale` | `isGrayscaleEnabled()` | Same | `grayscaleChanged` |

`motionReduced` = `reduceMotion || crossFade`.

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
| Screen reader on | MediaList replaces MediaGrid (6.13). The Player chrome stays (6.26). The TransferPill's done state holds 10000 ms instead of 2500. |
| Android "Time to take action" | Toast and TransferPill durations go through `AccessibilityInfo.getRecommendedTimeoutMillis(base)` (6.21) |
| Voice Control, Voice Access | Rule 1 of 12.1: labels start with the visible text |
| Switch Control, Full Keyboard Access, D-pad, hardware keyboards | Every control is reachable in focus order. Custom pressables set `focusable` on Android. The 2 pt `focus.ring` shows on keyboard focus (section 6 shared states). Return in SmartInput submits. |

### 12.5 Progress milestone announcements

The Charge shows progress at 60 fps; a screen reader user hears a few calm lines instead. `nextAnnouncement(state, sample)` in `src/features/save/progress-announcer.ts` is a pure function: it takes the last state and a progress sample and returns `{ message, state }`. A hook calls it on each progress event (at most every 120 ms, 9.1) and passes any message to `announce()`.

**Gate.** It speaks only when all of these are true:
- a screen reader is running;
- the app is `active`;
- Save is the focused route with nothing above it;
- the transfer is the one the Dock shows.

Transfers shown only in the TransferPill use the transfer announcer (12.2).

**Timeline** (T0 = Save pressed, S = last byte, D = done, 4.3)

| When | Message | Key |
|---|---|---|
| T0 + 400 ms, if still downloading | The Charge label: "Downloading video", "Downloading GIF", "Downloading photo", "Saving 4 items" | `a11y.progress.video` / `gif` / `photo` / `items` |
| Passing 25%, 50% and 75% | "50 percent". Batches: "50 percent, 2 of 4 saved". | New `a11y.progress.milestone`, new `a11y.progress.milestoneBatch` |
| Stalled for 5000 ms | "Waiting for X" | New `a11y.progress.stalled` |
| Bytes return after an announced stall or an offline pause | "Download resumed" | New `a11y.progress.resumed` |
| S + 1500 ms, if not done | "Saving to Photos" (Android "Saving to Gallery"), or "Saving to Library" with Save to Photos off | New `a11y.progress.saving`, new `a11y.progress.savingLibrary` |
| D + 180 ms | "Saved to Photos" / "Saved to Library" | `a11y.success.*`, spoken by the save flow |

**Rules**
1. Messages from this announcer are at least 5000 ms apart. If more milestones pass while it waits, only the highest is spoken; the lower ones count as spoken.
2. Pending milestones are dropped at S.
3. With no known total, there are no percentages. The start line, stall, resume, saving and done lines still play.
4. The estimated total is capped at 95% (9.5), so 75 is the last milestone.
5. A save that finishes before T0 + 400 skips the start line and goes straight to the done line.
6. **Undo of a cancel** resumes the transfer. "Download resumed" plays 400 ms after the Undo. Milestones already spoken stay spoken.
7. Offline pauses are announced by their notice (row 17), not here. The OfflineBanner stays hidden while that notice shows (6.22).
8. The announcer is silent on failure, partial and cancel. The ErrorCard, the partial line and the toast speak for those.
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

**A. VoiceOver, iOS, paste and save (mock 1001)**
1. In Safari, copy `https://x.com/demo/status/1001`. Open X Video. The first element is "X Video", a heading.
2. Swipe right: "How to save from X".
3. Swipe right through the canvas until the Dock: "Copied a link? Tap Paste to check it."
4. Swipe right: "Dismiss suggestion".
5. Swipe right: "X post link", text field, with the hint "Paste or type a link to a post on X".
6. Swipe right: "Copy a post's link in X, then tap Paste".
7. Swipe right: "Paste". Double-tap. Focus moves to the primary slot, which reads "Finding post…" and is busy.
8. Within about a second: "Post ready. SpaceX. Save video, about 148 megabytes." (mock 1001's author and its 1080p estimate). Nothing else was spoken during the resolve.
9. Focus is still on the primary: "Save video, about 148 megabytes", with the hint "Best quality · Saves to Photos". Double-tap.
10. "Downloading video", then milestones, at least 5 s apart (12.5).
11. "Saved to Photos". Focus is still on the same slot, now "Save another".
12. Two-finger double-tap (Magic Tap): back to `idle`. Focus lands on "Paste".

**B. TalkBack, Android 16, share and Back to X (mock 1003, Save automatically when shared off)**
1. In Chrome, open `https://x.com/demo/status/1003`. Share it and choose X Video.
2. X Video opens in `resolving`. About 0.6 s later, focus is on the primary slot: "Finding post…".
3. "Post ready. Dev Mood. Save GIF." The GIF has no size estimate, so the label has no size.
4. Double-tap. "Downloading GIF" if the save is still running after 400 ms (12.5, rule 5), then "Saved to Gallery".
5. Focus is on the primary: "Back to X". Double-tap. Chrome is in front again.
6. Repeat steps 1–4, then press system Back instead. Chrome is in front again.

**C. Protected post (mock 4100), either screen reader**
1. Type `x.com/demo/status/4100` and press Go.
2. Hear: "These posts are protected. The author limits who can see their posts, so X Video can't get this one."
3. Focus stays on the primary, which now reads **Try another link**.
4. Nothing spoken or shown on the screen asks the user to do anything with X itself. The forbidden-term check (16.7) runs on this state.

**D. Multi-video post with one item deselected (mock 1013), VoiceOver**
1. Copy `https://x.com/demo/status/1013` and paste it. With VoiceOver on, the MediaList replaces the grid (6.13).
2. Each row reads like "Video 2 of 4, 2 seconds", checkbox, checked.
3. Double-tap the second row: "not checked". The primary reads "Save 3 videos, about 3.5 megabytes" (three 720p estimates).
4. Save. Hear "Saving 3 items", then batch milestones such as "50 percent, 1 of 3 saved", then "Saved to Photos".

### 12.7 Touch targets and status without color

- **Targets.** At least 44 × 44 pt on iOS and 48 × 48 dp on Android (3.8). A smaller visual extends its area with `hitSlop` up to that size:
  - The TransferPill (40 tall) gets `hitSlop` 2 on iOS and 4 on Android.
  - IconButtons drawn at 36 get 4 (iOS) or 6 (Android).
  - Expanded areas never overlap. Where two would, the visuals move apart instead.
- **Every gesture has a tap path.**
  - Library swipe actions: `accessibilityActions` and the `•••` menu.
  - The Player's swipe down: the × button.
  - Pager swipes: `a11y.carousel.page` with `accessibilityActions` increment and decrement.
  - Long press: the same items exist in `•••`.
- **Status never relies on color alone.**

| Status | Shape or text besides color |
|---|---|
| Success | The notice icon (6.3) and text ("Saved to Photos · 24 MB") |
| Warning, partial | The icon section 8 names and text ("Saved 3 of 4 · 1 couldn't download") |
| Danger, failed | The icon section 8 names and text ("Download stopped at 62%") |
| Offline | `wifi-off` and text |
| Stalled, paused | Text in the Charge label ("Waiting for X…", "Paused · 62%") |
| Selected tile | Filled checkbox. Deselected tiles also get the veil. |
| Progress | Number and ring or bar together |
| Verified author | Badge shape plus the spoken ", verified" (6.8) |
| Selected tab | Filled symbol (iOS) or indicator pill (Android) |
| Link text ("Tap to download again") | The whole row is the button and its label says so; the color only styles it |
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
| `volt` | `#C8F031` at 0.28. On ink it composites to about `#404C19`. | `#C8F031` | App icon, dark splash, adaptive foreground, the brand tile |
| `mono` | `color` at 0.32 | `color` | Light splash (ink), Library EmptyState (`text.primary`), onboarding tile (`accent.fill`) |
| `solid` | `color` at 1.0: the whole Drop is solid, so no liquid line shows | `color` | Anything under 20 px tall, such as the favicon |

- **Component.** `src/ui/brand/drop-mark.tsx`, built on react-native-svg:

```tsx
type DropMarkProps = {
  /** Height in pt. Width is size × 340 / 428. */
  size: number;
  variant?: 'volt' | 'mono' | 'solid'; // default 'volt'
  /** Required for mono and solid. */
  color?: ColorValue;
};
```

  - The `ClipPath` id comes from `useId()` with its colons removed, so two marks on one screen never share a clip.
  - The component is decorative: `accessibilityElementsHidden` and `importantForAccessibility="no-hide-descendants"`.
  - A unit test asserts that its path strings equal those in `assets/brand/drop.svg`.
- **Never** recolor the mark outside these variants. Never rotate it, outline it, add a glint, or set it next to an X glyph.

### 13.2 iOS icon

| File (1024 × 1024) | Content |
|---|---|
| `assets/images/icon.png` | Opaque and full bleed (iOS applies the mask). Background: a linear gradient, top to bottom, `#1B1E24` → `#0B0C0F`, plus a radial glow centered at (512, 470), radius 380, `#C8F031` easing from 0.12 to 0 (stops 0.12, 0.0864, 0.048, 0.0168, 0 at 0, 0.3, 0.55, 0.78, 1). The `volt` mark scaled 1.15 about (512, 512): 391 × 492, 48% of the icon's height, inside the central 52%. |
| `assets/images/icon-dark.png` | *Not made yet (build step 13).* The `volt` mark, scaled as in `icon.png`, on a transparent background. iOS draws its own dark background behind it. |
| `assets/images/icon-tinted.png` | *Not made yet (build step 13).* Opaque `#000000` background. Liquid and tray `#FFFFFF`; underlay `#FFFFFF` at 0.36. iOS turns it to grayscale and tints it. |

- **Why 1.15 and the eased glow.** At scale 1 the mark looked undersized in the masked tile and thin at 29–58 px. A linear glow from 0.18 tinted the whole center olive, muddied the underlay and bloomed around the mark at 29 px.

- `app.config.ts`, once both variants exist: `ios.icon: { light: './assets/images/icon.png', dark: './assets/images/icon-dark.png', tinted: './assets/images/icon-tinted.png' }`. Until then `ios.icon` stays `./assets/images/icon.png`. The top-level `icon` stays `./assets/images/icon.png`.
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
- The native splash uses the device's appearance, not X Video's Appearance setting, because it shows before any JavaScript runs. Accepted. 4.3's launch fade covers the change of canvas color when the two differ.
- **`BRAND`** in `app.config.ts` (done):

```ts
/** Brand colors native surfaces use (splash, adaptive icon). A test keeps them equal to src/theme. */
export const BRAND = {
  splashLight: '#F4F5F7', // colors.light.bg.canvas
  splashDark: '#0A0B0D', // colors.dark.bg.canvas
  adaptiveIconBackground: '#0B0C0F', // FIXED.brand.ink
} as const;
```

  It is exported so `src/theme/__tests__/brand-sync.test.ts` can compare it with the theme.

### 13.5 Favicon and in-app marks

- **Favicon** (`assets/images/favicon.png`, web): 48 × 48 px. An ink `#0B0C0F` rounded square, radius 10, with the `solid` volt mark 24 px tall, centered.
- **BrandTile** (`src/ui/brand/brand-tile.tsx`, `{ size: 28 | 64 }`):

| Size | Radius | Mark | Where |
|---|---|---|---|
| 28 pt | 8 | `volt`, 14 pt tall | Save header (6.30) |
| 64 pt | 14 | `volt`, 32 pt tall | About (7.5) |

  - The background is ink `#0B0C0F` in both themes, with `borderCurve: 'continuous'`.
  - In dark mode, a 1 pt inside border in new fixed token `brand.tileStroke`, `rgba(255,255,255,0.12)`, separates the tile from the dark canvas.
  - The tile is decorative. The "X Video" text beside it carries the name.
- **Library EmptyState** (6.24): `DropMark` `mono`, 28 pt, `text.primary`.
- **Onboarding tile** (6.28): `DropMark` `mono`, 24 pt, `accent.fill`, inside the 52 pt tile.

### 13.6 Asset pipeline

- **Masters** live in `assets/brand/`: `drop.svg` (the 13.1 mark, verbatim), `icon.svg`, `adaptive-foreground.svg`, `adaptive-background.svg`, `monochrome.svg`, `splash.svg`, `splash-dark.svg` and `favicon.svg`. Build step 13 adds `icon-dark.svg` and `icon-tinted.svg`. Each draws the mark from the 13.1 geometry and has a `<title>`, which Biome's accessibility rules require.
- **`scripts/render-brand-assets.mjs`** (`npm run brand`) renders them with Playwright's Chromium at deviceScaleFactor 1, using the project's `@playwright/test` or else a global `playwright`. It then reads each PNG back and checks its size, color type, alpha and safe zone, and the splash framing at the `imageWidth` it reads from `app.config.ts`. Re-running produces identical bytes. `npm run brand -- --preview <dir>` also writes review sheets to `<dir>` (16.6).
- **Outputs** are committed, at these sizes:

| File | Size | Alpha |
|---|---|---|
| `icon.png` | 1024 × 1024 | None (RGB) |
| `android-icon-foreground.png` | 512 × 512 | Transparent |
| `android-icon-background.png` | 512 × 512 | None (RGB) |
| `android-icon-monochrome.png` | 432 × 432 | Transparent |
| `splash-icon.png`, `splash-icon-dark.png` | 512 × 512 | Transparent |
| `favicon.png` | 48 × 48 | Transparent corners |
| `icon-dark.png` (step 13) | 1024 × 1024 | Transparent |
| `icon-tinted.png` (step 13) | 1024 × 1024 | None (RGB) |
- CI never renders. A unit test checks each output's dimensions from its PNG header.
- Icons and the splash are native assets. A change ships only in a new build (`npx expo prebuild --clean`, then a build), never in an over-the-air update.

---

## 14. Implementation notes

### 14.1 Keyboard: react-native-keyboard-controller

**Install.** `npx expo install react-native-keyboard-controller`. The SDK 58 docs recommend 1.22.7. It has native code, so the app needs a new development build. Then add Reanimated's static flag to `package.json`:

```json
"reanimated": {
  "staticFeatureFlags": {
    "DISABLE_COMMIT_PAUSING_MECHANISM": true
  }
}
```

The Podfile and the Gradle build read this key, so it also takes effect only in a new build (`npx expo prebuild --clean`).

**Provider.** `<KeyboardProvider>` with no props, in the 2.2 wrap order (`GestureHandlerRootView` › `KeyboardProvider` › `AppThemeProvider` › `ThemeProvider` › `Stack`).

**Checked in the 1.22.7 source:**

1. `KeyboardProvider`: `enabled` defaults to `true` and `preload` defaults to `true`. With Android edge-to-edge, it forces `statusBarTranslucent`, `navigationBarTranslucent` and `preserveEdgeToEdge`, which matches 11.8.
2. `useReanimatedKeyboardAnimation()` returns `{ height, progress }`, both Reanimated `SharedValue<number>`. `height` is 0 when closed and minus the keyboard height when open; `progress` goes from 0 to 1.
3. `KeyboardStickyView` sets `translateY = height + interpolate(progress, [0, 1], [closed, opened])`, with no clamp. A keyboard shorter than `opened` (the iPad shortcuts bar) would therefore push the Dock *below* its rest position, onto the tab bar.
4. The sticky view and `useReanimatedKeyboardAnimation()` move their views through Reanimated (`Reanimated.View` with `useAnimatedStyle`). In Reanimated 4.7.1, every React commit pauses Reanimated's own commits until React's tree mounts (`ReanimatedCommitHook` calls `pauseReanimatedCommits()`, `ReanimatedMountHook` resumes them), so a React state update right before a keyboard event holds back the keyboard frames that land in that window. `DISABLE_COMMIT_PAUSING_MECHANISM` turns the pause off (`UpdatesRegistryManager.cpp`). The Dock's own view below has the same exposure, so the flag is on; on-device checks 3 and 4 below confirm it.
5. With the provider active on Android, its edge-to-edge root view adds no IME bottom padding. The window never resizes under the Dock.
6. On web, the bindings are no-ops: `height` and `progress` stay 0, so the Dock stays at rest.
7. Peer dependency: `react-native-reanimated` 3.0.0 or later (the app has 4.7.1).

**Never use:**
- `useAnimatedKeyboard` (deprecated in Reanimated 4.7);
- React Native's or keyboard-controller's `KeyboardAvoidingView`;
- `KeyboardStickyView` (item 3).

**`DockKeyboardView`** (`src/features/save/components/dock-keyboard-view.tsx`) wraps the Dock (6.1, 4.3).

```tsx
export function DockKeyboardView({ children }: { children: ReactNode }) {
  const { height, progress } = useReanimatedKeyboardAnimation();
  const lift = useSharedValue(0); // D − 8
  const outer = useRef<View>(null);
  const frame = useSafeAreaFrame();

  const measure = useCallback(() => {
    outer.current?.measureInWindow((_x, y, _width, h) => {
      // D: from the Dock's resting bottom edge to the bottom of the window.
      lift.value = Math.max(0, frame.height - (y + h) - 8);
    });
  }, [frame.height, lift]);

  useEffect(measure, [measure]);

  const style = useAnimatedStyle(() => ({
    transform: [{ translateY: Math.min(0, height.value + progress.value * lift.value) }],
  }));

  return (
    <View ref={outer} collapsable={false} onLayout={measure}>
      <Animated.View style={style}>{children}</Animated.View>
    </View>
  );
}
```

- **Why it works.** Open, `translateY = −K + (D − 8)`. That moves the Dock's bottom edge from D to K + 8: 8 pt above the keyboard, whatever the keyboard's height. `Math.min(0, …)` keeps it from ever going below rest.
- **Measuring.** `measureInWindow` runs on the outer, untransformed view, so the lift never measures itself. It runs again:
  - on every layout of the outer view (the Dock's height changes between rows and with font scale);
  - on every window size change (`useSafeAreaFrame()`: rotation, Split View, foldables).
- D is about 95 on the 393 × 852 reference iPhone (11.2): the 83 pt bottom inset (a 49 pt tab bar over the 34 pt home indicator) plus the 12 pt `layout.dockInset`.

**On-device checks** (part of 16.4):
1. iOS interactive dismiss: the Dock tracks the finger with no lag or jump.
2. Android, gesture and 3-button navigation: the keyboard's top edge sits exactly at `height` from the window bottom (the IME inset includes the navigation bar). The 8 pt gap holds in both modes.
3. iOS, with the flag on: focusing the input while a notice collapses (a state update right before the keyboard event) still animates the Dock.
4. The flag causes no regressions elsewhere: the Charge, sheet transitions and Library swipes run as before.

### 14.2 Lists

**Library** (`src/features/library/library-list.tsx`)
- **Rows.** One flat array, built by `use-library-rows.ts` from items, filter, search, view mode and column count:

```ts
type LibraryRow =
  | { kind: 'header'; key: `h:${string}`; title: string }
  | { kind: 'item'; key: `i:${string}`; item: LibraryItem }
  | { kind: 'grid'; key: `g:${string}`; items: LibraryItem[] }; // one row of n tiles (3.8); key = first item's id
```

- **`getItemLayout`.** Heights depend on font scale, so they are measured, not hard-coded:
  - `row-probe.tsx` renders one header and one list row offscreen and invisible (absolute, `opacity: 0`, `pointerEvents="none"`, hidden from screen readers). It renders at mount and again when the font scale changes.
  - Their measured heights feed `getItemLayout`. At scale 1 they are 32 and 78 (6.25). A grid row is the tile size plus its 2 pt gap.
  - Offsets include the measured height of `ListHeaderComponent` (filter and summary line).
- **Sticky headers**, iOS only (6.25): `stickyHeaderIndices` holds each header's data index **plus 1**, because `ListHeaderComponent` takes the first slot.
- **Rendering props:**
  - `initialNumToRender={12}`, `maxToRenderPerBatch={8}`, `windowSize={7}`.
  - `removeClippedSubviews` stays at React Native's platform default: on for Android, off for iOS. On iOS it can blank sticky headers.
- **Highlight** (`?highlight=<id>`): after the first layout, `scrollToIndex({ index, viewPosition: 0.3, animated: true })`, then the 6.25 flash.
- **Search** comes from `headerSearchBarOptions.onChangeText`, debounced 150 ms. Text is NFD-normalized, stripped of combining marks and lowercased before matching author name, handle and post text.
- **Swipe.** `ReanimatedSwipeable` (6.25). Only one row is open at a time: opening one closes the previous through a shared ref.
- **Re-tap**: 11.2.

**Other lists**

| List | Component | Notes |
|---|---|---|
| Save recents (up to 5) | Plain `View` rows | Too short to virtualize |
| MediaGrid (2–4) | Plain `View` | 6.10 |
| MediaList (up to 4) | Plain `View` | 6.13 |
| Transfers sheet | `ScrollView` | At most 20 cards. iOS: the list is the sheet's first child, so `sheetExpandsWhenScrolledToEdge` works. |
| Quality rows | Plain `View` | 6.14 |
| Settings, Licenses | `ScrollView`; the license text is one `Text` per package | |
| Player pager | Horizontal `FlatList`: `pagingEnabled`, `windowSize={3}`, `initialNumToRender={1}`, `getItemLayout` with the window width | 14.3 |

### 14.3 expo-video

**Config plugin** (`app.config.ts`): `['expo-video', { supportsBackgroundPlayback: false, supportsPictureInPicture: true }]`.

| Platform | Effect |
|---|---|
| iOS | Adds `audio` to `UIBackgroundModes`, which PiP needs to keep playing. `supportsBackgroundPlayback: false` doesn't remove it again: the plugin adds the key when either option is true. |
| Android | Adds `android:supportsPictureInPicture="true"` to the main activity. With background playback off, no foreground-service permissions are added. |

It is a native change, so it needs a new build.

**`VideoView`** (6.26):
- Keep `surfaceType="surfaceView"` on Android and `useExoShutter` at its default `false`.
- Set `fullscreenOptions={{ enable: true, orientation: 'landscape' }}` (11.13).
- The poster, an `expo-image` of the thumbnail, sits above the `VideoView` and fades out over 150 ms on `onFirstFrameRender` (4.3); with Reduce Motion it is removed at once. Never animate the `VideoView`'s own opacity: a SurfaceView on Android doesn't blend.
- **PiP button.** Shown when `isPictureInPictureSupported()` and the item is a video (6.26). `startPictureInPicture()` sits in `try`/`catch`, because it throws where PiP isn't allowed. On a throw, the button hides for the session.

**One player per Player screen.** Paging to a sibling calls `player.replaceAsync(source)`; `replace()` loads synchronously on the iOS UI thread. Only the visible page renders a `VideoView`. Other pages show their poster.

**Player lifetime and PiP** (`src/features/player/player-session.ts`)

`useVideoPlayer` releases its player on unmount. On iOS, release pauses the `AVPlayer` and removes its item, which would end the PiP window that 7.4 says outlives the Player. The Player therefore creates and releases its player through a session:

```ts
let kept: VideoPlayer | null = null; // a player still playing in PiP after its Player closed

export function openPlayer(source: VideoSource, setup: (player: VideoPlayer) => void): VideoPlayer {
  releaseKept(); // "Starting a new Player stops the previous PiP" (7.4)
  const player = createVideoPlayer(source);
  setup(player); // the 6.26 setup: loop and muted for GIFs, timeUpdateEventInterval 0.25, allowsExternalPlayback, play()
  return player;
}

export function closePlayer(player: VideoPlayer, inPictureInPicture: boolean): void {
  if (inPictureInPicture) kept = player;
  else player.release();
}

export function releaseKept(): void {
  kept?.release();
  kept = null;
}
```

- The Player tracks `inPictureInPicture` from `onPictureInPictureStart` and `onPictureInPictureStop`.
- A kept player is released:
  - when another Player opens;
  - when it plays to the end (`playToEnd`);
  - when the app goes to the background while the kept player is paused (the user closed or paused the PiP window).
- Tapping restore in the PiP window ends PiP. It doesn't reopen the Player.
- On Android, PiP shrinks the whole activity, so the user can't close the Player while PiP runs. The kept path never triggers there.
- 6.26 calls `openPlayer()` with the setup callback; nothing in the Player uses `useVideoPlayer`.

### 14.4 Images (expo-image)

| Use | Props |
|---|---|
| MediaHero, Player poster | `priority="high"`, `cachePolicy="memory-disk"`, `contentFit` per 6.9, `placeholderContentFit` equal to `contentFit` (no flicker), `transition={{ duration: 150, skipOnCacheHit: 'all' }}` (no transition with Reduce Motion) |
| MediaTile, MediaList thumbnails | `priority="normal"`, `cachePolicy="memory-disk"`, `transition={{ duration: 150, skipOnCacheHit: 'all' }}` |
| Library rows and grid tiles | `priority="normal"`, `cachePolicy="memory-disk"`, `recyclingKey={item.id}`, `transition={{ duration: 150, skipOnCacheHit: 'all' }}`, so a cached image shows at once |
| Avatars | `cachePolicy="memory-disk"`, `recyclingKey` = the author handle |
| Pager pages not on screen | `priority="low"` |

- **Prefetch.** On `ready`, `Image.prefetch(urls, 'memory-disk')` for every media thumbnail of the post. The Player prefetches its siblings' posters.
- **Failure.** Every image takes an `onError` fallback from 9.8: `film` (videos and GIFs) or `image` (photos) in `text.tertiary` on the placeholder fill, 20 pt (28 in the MediaHero), and `user` 20 for avatars. It never shows a broken-image glyph.
- **No URL.** An empty thumbnail URL or an undefined `avatarUrl` never reaches expo-image or `Image.prefetch()`: the same fallback, or the avatar monogram, renders directly (9.8).
- **Offline.** Library thumbnails come from the disk cache. A thumbnail never cached shows the fallback.

### 14.5 State

| Store | File | Holds | Changes in this spec |
|---|---|---|---|
| `useSettings` | `src/core/settings.ts` (existing) | All settings | Adds the one-time flags `shownSharePrivacyLine`, `shownPasteTip`, `shownAutoSaveNotice`, and `loadError` (below) |
| `useLibrary` | `src/core/library.ts` (existing) | Saved items | Adds `loadError` (below) |
| `useDownloads` | `src/core/downloads.ts` (existing) | Jobs and progress | A `paused` state, `pause(id)` and `resume(id)` (9.6), the job records in `Documents/transfers.json` (9.7), and on Android a failed download's partial file kept for **Retry** through `DownloadTask.fromSavable()` (8.7) |
| `usePost` | `src/core/posts.ts` (existing) | Resolve state | `verySlow` (9.3) |
| `useA11y` | `src/theme/a11y.ts` (new) | 12.4 | New |
| `useToast` | `src/features/toast/store.ts` (new) | The current toast, its Undo, its timer | New |

**`loadError`.** Both persisted stores gain `loadError: 'unreadable' | 'newer' | null`, kept next to `loadFailed` so the UI can tell the two 8.9 cases apart. `onRehydrateStorage` sets it with the flag: `error instanceof NewerDataError ? 'newer' : 'unreadable'` (from `src/core/persist.ts`) when the load fails, and `null` when it succeeds. `partialize` leaves it out, as it does `loadFailed`.

**Save machine** (`src/features/save/machine.ts`). A pure reducer, `reduce(state: SaveState, event: SaveEvent): SaveState`, with no imports from React, React Native or `@/core`:

```ts
type Via = 'share' | 'link' | 'input'; // 'link' = deep link, 'input' = typed or pasted

type SaveState =
  | { tag: 'firstRun' }
  | { tag: 'idle' }
  | { tag: 'typing'; text: string }
  | { tag: 'resolving'; input: string; via: Via; at: number }
  | { tag: 'ready'; post: Post; via: Via; selected: number[]; quality: QualityChoice; asking: boolean }
  | { tag: 'active'; phase: 'downloading' | 'saving' | 'paused'; post: Post; jobId: string; via: Via }
  | { tag: 'done'; post: Post; jobId: string; via: Via; at: number }
  | { tag: 'failedResolve'; input: string; via: Via; error: EngineError }
  | { tag: 'failedTransfer'; post: Post; jobId: string; via: Via; error: EngineError }
  | { tag: 'partial'; post: Post; jobId: string; via: Via; saved: number; failed: number };

type SaveEvent =
  | { type: 'PASTE'; text: string }
  | { type: 'SHARE'; text: string; via: 'share' | 'link'; at: number }
  | { type: 'TYPE'; text: string }
  | { type: 'SUBMIT' }
  | { type: 'CLEAR' }
  | { type: 'RESOLVED'; post: Post; selected: number[] }
  | { type: 'RESOLVE_FAILED'; error: EngineError }
  | { type: 'RETRY' }
  | { type: 'TOGGLE_ITEM'; index: number }
  | { type: 'SELECT_ONLY'; index: number }
  | { type: 'PICK_QUALITY'; quality: QualityChoice }
  | { type: 'SAVE'; jobId: string }
  | { type: 'SAVING' }
  | { type: 'PAUSED' }
  | { type: 'RESUMED' }
  | { type: 'DONE'; at: number }
  | { type: 'FAILED'; error: EngineError }
  | { type: 'PARTIAL'; saved: number; failed: number }
  | { type: 'CANCEL' }
  | { type: 'UNDO_CANCEL' }
  | { type: 'DISMISS' }
  | { type: 'SAVE_ANOTHER' }
  | { type: 'BACK' }
  | { type: 'APP_ACTIVE'; at: number; newClipboardLink: boolean };
```

- `ready.single` and `ready.multi` from 2.5 are `ready` with one or several media; `active.*` is `phase`. `asking` is true while Ask every time waits for the quality sheet.
- There are **no** `PROGRESS` or `STALL` events. Progress lives in `useDownloads` and goes straight to shared values; stalls are derived from progress timestamps (9.5). The machine changes only when the Dock's row changes.
- **Effects** live in `useSaveFlow()` (`src/features/save/use-save-flow.ts`): resolving, starting and canceling jobs, haptics, `announce()` and focus moves. It dispatches events. It's the only place that does both.
- `SHARE` and `PASTE` are accepted in every state (2.5). `APP_ACTIVE` ends `done` only when `newClipboardLink` is true and the done state is at least 2 s old (2.5).

**`dockModel(state, side, context)`** (`src/features/save/dock-model.ts`) is pure and returns everything the Dock draws. The 6.1 table is its test oracle. It calls `t()` and `tp()` for the side it is given (11.14), so every text in the model is final and the Dock only draws it. The types in that file are the reference; in outline:

```ts
type DockContext = {
  pasteButtonAvailable: boolean; // isPasteButtonAvailable
  clipboard: ClipboardOffer; // nothing, the iOS paste nudge, or Android's suggested link
  nudgeDismissed: boolean;
  otherTransferRunning: boolean;
  saveToPhotos: boolean;
  qualityPreference: QualityPreference;
  offline: boolean;
  fontScale: number;
  inputFocused: boolean; // the raw text shows instead of the Link Lift (6.2)
  error: ErrorView | null; // errorFor(): an inline hint (8.6), a resolve error's card or a transfer notice (section 8)
  resolve?: ResolveProgress; // in `resolving`
  library: readonly LibraryEntry[];
  transfer?: TransferSnapshot; // the batch on screen, from `active` to `partial`
  transferEachSecond?: TransferSnapshot; // the once-a-second copy the speed caption and the Charge's value read
};

type DockModel = {
  row: DockRow; // 1–25, the 6.1 table
  notice: DockNotice | null; // id, variant, title, body, icon, kept, action, chevron, dismiss
  input: DockInput; // mode 'empty' | 'text' | 'lift', value, placeholder, lift, icon, clear, warning
  caption: DockCaption | null; // text, icon, tone, focusable
  primary: { kind: 'pasteControl' } | DockButton | DockCharge; // a button's label, shortLabel and accessibility texts
  side: DockSideButton[];
  sideOnSecondRow: boolean; // font scale ≥ 1.3 (6.1)
  magicTap: DockAction | null; // the primary's action (6.1)
};
```

**Progress to pixels.** A `useDownloads.subscribe` listener writes the active job's fraction and byte counts into Reanimated shared values, so the Charge animates on the UI thread with no React render per event. Text that shows numbers re-renders at most 8 times a second; the speed and ETA caption updates once a second, as does the Charge's accessibility value (12.1).

**Engine.** `EngineError` gains `preview?: { author: Pick<Author, 'name' | 'handle' | 'avatarUrl' | 'avatarShape'>; text: string }`, which `normalizePost()` attaches to `no_media` (8.5).

### 14.6 Performance budgets

| Measure | Budget | How it's measured |
|---|---|---|
| Cold start to Save's first frame, Android | ≤ 1500 ms on a Pixel 6a | `adb shell am start -W com.jyflix.xvideo/.MainActivity`: `TotalTime`, median of 5 runs after `adb shell am force-stop` |
| Cold start to Save's first frame, iOS | ≤ 1000 ms on an iPhone 12 | Instruments, App Launch template, median of 5 |
| Skeleton visible after a valid paste | ≤ 100 ms | Performance marks in the save flow |
| `parseInput()` | Under 1 ms on average for 4000 characters | A unit test times 1000 calls |
| Done (last byte to "Saved to Photos") | ≤ 900 ms (`motion.dur.doneBudget`) | Marks S and D in the save flow |
| The Charge | 60 fps, janky frames < 5% | `adb shell dumpsys gfxinfo com.jyflix.xvideo` over a 30 s download on a Pixel 6a; Instruments Animation Hitches on iOS |
| Library with 2000 items | 60 fps scrolling, janky frames < 5% | `EXPO_PUBLIC_SEED_LIBRARY=2000` (16.2), fling top to bottom, `dumpsys gfxinfo` |

Measurements use release builds of the mock engine (16.1), never development builds.

### 14.7 Testing

**Unit tests** (vitest, `npm test`)

| Area | What it asserts |
|---|---|
| `dockModel` | Every 6.1 row for `'ios'` and `'android'`, plus the iOS fallback (no Paste control). Each row's caption focusability (12.1). |
| Save machine | One test per arrow in the 2.5 diagram, plus: `SHARE` accepted in every state; errors never trap; `done` ends only by the three exits |
| Copy | The 8.3 rules over `strings.ts` (owned by section 8) |
| Forbidden tokens | Source scan of `src/`, `app.config.ts`, `plugins/` and `assets/brand/`: no X brand blue, the hex value hard rule 4 names (0.2), in any case; no `badge-check` or `BadgeCheck` import; no import from `@shopify/react-native-skia`, `lottie-react-native` or `rive-react-native`; no `fontFamily` outside `src/ui/text.tsx` and `src/theme/type.ts` |
| Contrast | Recomputes every pair in 3.1.4 from the token values: text 4.5:1, large text and non-text 3:1, and 7:1 in the high-contrast palettes for body text |
| Haptics | 11.5 |
| Announcer | `announce()` routing per platform; U+200B alternation; FIFO spacing; the 7000 ms clear. `nextAnnouncement()` against every 12.5 rule. |
| Spoken formatters | The `spoken*` functions of 9.4 |
| Brand | `BRAND` equals the theme (13.4); `DropMark` paths equal `assets/brand/drop.svg`; PNG sizes (13.6) |
| Share routing | `shareRoute()` adds `via=share`; deep links pass through unchanged (11.9) |

**Lint rules** (Biome `noRestrictedImports` overrides in `biome.json`)

| Files | Rule |
|---|---|
| All of `src/` except `src/ui/text.tsx` and `src/components/app-error.tsx` | `react-native`: `importNames: ['Text']` is restricted ("Use Text from @/ui/text") |
| All of `src/` except `src/core/haptics.ts` | `expo-haptics` is restricted ("Use @/core/haptics") |
| `src/ui/**` | No `@/core`, `@/features` or `@/engine` imports: UI primitives stay presentational |
| `src/engine/**` | No `react-native`, `expo-*`, `@/core`, `@/ui` or `@/features` imports: the engine stays pure |
| `src/components/app-error.tsx` | No `@/theme`, `@/core` or `lucide-react-native` imports (7.7) |
| Everywhere | No `@shopify/react-native-skia`, `lottie-react-native` or `rive-react-native` |

**End-to-end tests** (Playwright against the web build, four projects, 11.14)

| File | Covers |
|---|---|
| `e2e/smoke.spec.ts` | Existing |
| `e2e/screens.spec.ts` | Every web row of the 16.3 catalog, as `toHaveScreenshot` baselines |
| `e2e/a11y.spec.ts` | The live-region text for 12.5 and the 12.2 events, using `page.clock`. The 12.6 script C states. The forbidden-term check (16.7). |

---

## 15. Implementation map

### 15.1 Folder structure

New files are marked `+`. Everything else exists today.

```
src/
  app/                              routes only (2.2)
    _layout.tsx                     root Stack, providers, LiveAnnouncer, splash logic
    +native-intent.tsx  +not-found.tsx
    (tabs)/_layout.tsx            + NativeTabs (11.2)
    (tabs)/index.tsx              + Save (moved from src/app/index.tsx)
    (tabs)/library/_layout.tsx    + (tabs)/library/index.tsx +
    (tabs)/settings/_layout.tsx   + index, storage, about, whats-new, privacy, licenses .tsx +
    player/[id].tsx  quality.tsx  transfers.tsx  details/[id].tsx  share-help.tsx   +
  theme/                          + tokens (15.2)
    colors.ts  type.ts  space.ts  radius.ts  elevation.ts  motion.ts
    navigation.ts                   3.1.6 colors and the React Navigation theme
    a11y.ts                         useA11y (12.4)
    theme-root.tsx                  AppThemeProvider: scheme, contrast, ReducedMotionConfig, system background
    types.ts  index.ts              useTheme()
    __tests__/                      contrast, brand-sync
  ui/                             + presentational primitives; never import @/core, @/features or @/engine
    text.tsx  icon.tsx  pressable.tsx  button.tsx  icon-button.tsx  checkbox.tsx
    progress-ring.tsx  progress-bar.tsx  skeleton.tsx  notice-row.tsx  empty-state.tsx
    sheet-header.tsx  web-sheet.tsx  platform.ts
    material/useMaterial.ts  material/dock-surface.tsx
    brand/drop-mark.tsx  brand/brand-tile.tsx
    a11y/announce.ts  a11y/live-announcer.tsx  a11y/focus.ts
  features/                       +
    save/       machine.ts  dock-model.ts  use-save-flow.ts  progress-announcer.ts  __tests__/
      components/  save-header  save-dock  dock-keyboard-view  smart-input  link-lift  paste-button
                   charge  success-state  error-card  onboarding-page  recents-card  teach-block
    post/components/       post-card  verification-badge  media-hero  media-grid  media-tile
                           media-list  sensitive-cover  quality-chip  post-skeleton
    quality/components/    quality-picker
    transfers/             transfer-announcer.ts
      components/          transfer-pill  download-card  transfers-sheet  transfer-accessory
    library/               use-library-rows.ts  search.ts
      components/          library-list  library-row  compact-row  grid-row  library-filter
                           select-toolbar  row-probe
    player/                player-session.ts
      components/          player-chrome  scrubber  media-pager  photo-zoom
    settings/components/   settings-row  settings-group  storage-bar
    toast/                 store.ts
      components/          toast-host  undo-bar
    shell/                 tab-retap.ts
      components/          offline-banner
    details/components/    details-sheet
    help/components/       share-help-sheet  share-row-illustration
  copy/                           + strings.ts  t.ts  forbidden.ts (section 10, 8.3)
  core/                             existing; + timings.ts (9.1), + dev-aids.ts (16.2)
  engine/                           existing; pure TypeScript
  components/app-error.tsx          existing crash screens (7.7)
assets/brand/*.svg                existing masters (13.6)
scripts/render-brand-assets.mjs   existing (13.6)
e2e/  smoke.spec.ts  screens.spec.ts +  a11y.spec.ts +
```

- Component files are kebab-case `.tsx` and export one PascalCase component (`save-dock.tsx` exports `SaveDock`).
- Path aliases: `@/theme`, `@/ui`, `@/features/<name>`, `@/core`, `@/engine`, `@/copy`.
- Layering: `app` → `features` → `ui` and `theme` → nothing app-specific. `features` may import `@/core`, `@/engine` and `@/copy`. The lint rules in 14.7 enforce it.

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

/** 3.1.6, resolved for one scheme. iOS reads tint through DynamicColorIOS and ignores the Android-only fields. */
export type NavigationColors = {
  tint: string; // selected tab
  icon: string; // Android unselected icon and label
  background: string; // Android tab bar; iOS draws its own material
  indicator: string; // Android: #EEFAC1 / #38421E
  ripple: string; // Android
  badge: string; // the Save dot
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
  player: {
    bg: '#000000'; scrim: string; button: string; track: string;
    buffered: string; played: '#C8F031'; text: string; textSecondary: string;
  };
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

export type MotionTokens = {
  dur: {
    press: 90; micro: 120; fast: 160; base: 220; slow: 320; tween: 130; shimmer: 1200;
    sheenMin: 900; sheenMax: 2400; sheenPause: 400; doneBudget: 900; backOnline: 1500; stall: 2000;
    toast: { single: 5000; bulk: 8000; screenReader: 10000; plain: 2500 };
  };
  ease: { standard: Bezier; enter: Bezier; exit: Bezier; inOut: Bezier }; // linear = Easing.linear
  spring: { press: Spring; snappy: Spring; smooth: Spring; pop: Spring; gentle: Spring };
};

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
  motion: MotionTokens;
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
export const radius = { xs: 6, sm: 10, md: 14, lg: 20, xl: 24, card: 26, sheet: 28, dock: 36, pill: 999 } as const;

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
} as const satisfies MotionTokens;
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
| Save (`(tabs)/index`) | SaveHeader (BrandTile, IconButton) · canvas `ScrollView` with OnboardingPage, RecentsCard (CompactRow), TeachBlock, PostSkeleton, PostCard (VerificationBadge, MediaHero, MediaGrid with MediaTile, MediaList, SensitiveCover, QualityChip), ErrorCard, SuccessState one-time lines · SaveDock (DockKeyboardView, DockSurface, NoticeRow, SmartInput with LinkLift, PasteButton, Button, Charge with ProgressBar, IconButton) · OfflineBanner · ToastHost |
| Library (`(tabs)/library`) | Native large title and search bar · IconButton (view toggle, Select) · LibraryFilter (`@expo/ui` SegmentedControl) · LibraryList (LibraryRow or GridRow, section headers, RowProbe, ReanimatedSwipeable) · SelectToolbar with Checkbox · EmptyState with DropMark · TransferPill · OfflineBanner · ToastHost |
| Settings (`(tabs)/settings` and sub-pages) | SettingsGroup, SettingsRow (toggle, choice, segmented, navigation, action) · StorageBar (Storage) · BrandTile 64 (About) · Text pages (What's new, Privacy, Licenses) · TransferPill · ToastHost |
| Player (`player/[id]`) | `VideoView` with a poster `expo-image`, or PhotoZoom · PlayerChrome (IconButton, Scrubber, toolbar) · MediaPager · LiveAnnouncer |
| Quality (`quality`) | SheetHeader · QualityPicker rows · Button · WebSheet |
| Transfers (`transfers`) | SheetHeader · TransfersSheet with DownloadCard (ProgressRing, MediaList rows) · EmptyState · WebSheet |
| Details (`details/[id]`) | SheetHeader · DetailsSheet rows · Button (Copy link, Open in X, Delete) · WebSheet |
| Share help (`share-help`) | SheetHeader · ShareHelpSheet with ShareRowIllustration (DropMark) · WebSheet |
| Crash (`AppErrorScreen`, `ScreenErrorScreen`) | `src/components/app-error.tsx` only, self-contained (7.7) |
| Every tab | `NativeTabs` with the Save dot and, on Liquid Glass, TransferAccessory |

### 15.4 Build order

Each step ends with lint, typecheck and unit tests passing, and with the web preview still starting.

1. **Theme.** `src/theme/*`, `useTheme()`, `useA11y`, `AppThemeProvider`; the contrast and brand-sync tests.
2. **Root shell.**
   - `(tabs)` with `NativeTabs`, the move of `src/app/index.tsx`, and every route file from 2.2 as a placeholder.
   - `KeyboardProvider`: install it and set the static flag (14.1).
   - `UIViewControllerBasedStatusBarAppearance` (11.8), `LiveAnnouncer`, the tab re-tap bus.
   - A development build on both platforms.
3. **UI primitives.** Text with the weight map, Icon, Pressable, Button, IconButton, Checkbox, ProgressRing, ProgressBar, Skeleton, NoticeRow, EmptyState, SheetHeader, WebSheet, `useMaterial`, DropMark, BrandTile, `announce()`, `focusOn()`, `platformSide()`; the Biome rules (14.7).
4. **Copy.** `src/copy/*` from section 10, the copy and forbidden-token tests.
5. **Engine and core changes.**
   - `timings.ts` (9.1). The haptics module stays as it is (11.5).
   - `usePost().verySlow`, `EngineError.preview`, `via=share`.
   - The new mock scenarios and dev aids (8.12, 16.2).
6. **Downloads.** Pause and resume, job records, `reconcileTransfers()` (9.6, 9.7).
7. **Save logic.** The machine and `dockModel` with their full test suites, `useSaveFlow()`, `nextAnnouncement()`.
8. **Save screen.** Header, Dock with `DockKeyboardView`, SmartInput, PasteButton, Charge, PostCard family, ErrorCard, SuccessState, onboarding, recents. Then the 8 pt gap checks (16.4).
9. **Overlays.** Quality sheet, TransferPill and the iOS 26 accessory, transfers sheet, toast and Undo bar, OfflineBanner.
10. **Library.** Rows, grid, filter, search, select, swipe, re-download, highlight.
11. **Player.** `player-session`, chrome, scrubber, pager, photo zoom, PiP (the expo-video plugin change is a new build).
12. **Settings, Details, share help.**
13. **Brand assets.** The masters, PNGs, `npm run brand`, `BRAND` and `imageWidth: 100` are done. Left: `icon-dark.svg` and `icon-tinted.svg` and their PNGs (13.2), the `ios.icon` variants, the PNG-size unit test, then `npx expo prebuild --clean`.
14. **QA.** Section 16, start to finish.

---

## 16. Definition of done

A release candidate is done when every item in this section passes. QA records results in the release pull request: a checklist with one line per item, and the screenshot set attached as `qa-shots-<version>.zip`, with files named `<ID>_<device>_<scheme>.png`.

### 16.1 Devices, builds and tools

**Device matrix**

| Platform | Device | OS | Covers |
|---|---|---|---|
| iOS | iPhone 17 Pro simulator | iOS 27 | Primary screenshots; Liquid Glass and the bottom accessory; iOS 27 SDK status bar (11.8) |
| iOS | iPhone 16 simulator | iOS 26 | The first Liquid Glass release; the 393 × 852 reference iPhone, so the reference numbers of 6.1, 6.7, 6.28 and 11.2 are checked here |
| iOS | iPhone SE (3rd generation) simulator | iOS 17 | Small phone (375 × 667); pre-glass materials; no home indicator |
| iOS | iPhone 14 simulator | iOS 16.4 | Minimum version |
| iPadOS | iPad Air 11-inch simulator | iPadOS 27 | Rotation, Split View, top tab bar, hardware and floating keyboards |
| iOS | Physical iPhone 12, newest iOS it runs | — | VoiceOver, haptics, PiP, sharing from the X app, launch budget |
| Android | Pixel 8 emulator | 16 (API 36) | Primary screenshots; predictive-back defaults; enforced edge-to-edge |
| Android | Pixel 7 emulator | 14 (API 34) | Back to X (Android 12+ path); `Segment_Tick` and `Toggle_On` haptics |
| Android | Pixel 5 emulator | 11 (API 30) | Back to X (activity finishes); no clipboard toast; `Confirm` and `Reject` haptics |
| Android | "Small Phone" emulator (Android Studio's 360 × 640 dp profile) | 14 (API 34) | Small-phone fit (3.8, 6.7, 6.28) |
| Android | Nexus 5X emulator | 8.1 (API 27) | Elevation fallback, `sans-serif-medium`, storage prompt |
| Android | Nexus 5X emulator | 7.0 (API 24) | Minimum version; legacy icon; haptic fallbacks |
| Android | Pixel Tablet emulator | 16 (API 36) | Large-screen rotation and resizing (11.13) |
| Android | Physical Pixel 6a, newest Android | — | TalkBack, haptics, PiP, sharing from the X app, frame and launch budgets |

Emulators use Google Play system images, so TalkBack and Chrome are available.

**Builds**

| Build | How | Used for |
|---|---|---|
| Mock release | `EXPO_PUBLIC_ENGINE=mock` with a release configuration: `npx expo run:android --variant release`, `npx expo run:ios --configuration Release` (add `--device` for the physical iPhone) | Screenshots, platform QA, accessibility, performance |
| Live release | The CI artifacts (`build-android.yml`, `build-ios.yml`); the physical iPhone uses a locally signed Release build | The final pass against real posts (16.9) |
| Web preview | `npm run export:web` | Playwright baselines and the web accessibility checks |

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

**Web.** Timed states use Playwright's fake clock: `page.clock.install()` before `page.goto()`, then `page.clock.runFor(ms)` or `pauseAt()`. The mock engine's latencies run on that clock. Offline uses `context.setOffline(true)`. Baselines use `expect(page).toHaveScreenshot()`.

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
| `EXPO_PUBLIC_SEED_LIBRARY=<n>` (native), `?seed=<n>` (web) | After hydration, and only when the Library is empty, adds n items. See the seed rules below. |
| Crash mark | `PostCard` calls `throwIfMockCrash(post)`, which throws when the text carries `#xvideo-mock-crash`. That shows the screen-level crash screen (mock 9000). |
| `xvideo:///?crash=app` (web `/?crash=app`) | The root layout renders a child that throws, which shows the app-level crash screen |
| `?mockHydrateMs=<ms>` (web) | `library-storage.web.ts` delays Library hydration by that long |
| `?mockLoadFail=library` or `?mockLoadFail=settings` (web) | The first read of that store's key rejects, so the store opens with `loadFailed` and `loadError: 'unreadable'` (8.9). The next read, from **Try again**, works. |

**Seeded Library**
- **Dates.** The newest item is 5 minutes old and the oldest 60 days old, evenly spaced, so every section header appears.
- **Media cycle** (15 items, then repeat): m1001 video; m1007 videos 1–4; m1003 GIF; m1004 photos 1–2; m1005 video, GIF and photo; m1002 videos 1–2; m1008 videos 1–2. A seed of 2 therefore has no GIF.
- **Files.**
  - `reconcile()` clears any `fileUri` whose file is missing. On native, the seed therefore writes a 1-byte placeholder for each item into `libraryDirectory()` (`uniqueFile(libraryDirectory(), fileName)`).
  - `bytes` keeps the fixture's real size, so Storage shows realistic totals.
  - A placeholder can't play: opening one shows the Player's can't-play state (PL-06).
  - On web, `fileUri` is `mock://library/seed-<i>/<fileName>`, which the web file stand-in treats as present.
- **Removed files.** Items 3 and 7 have no `fileUri`. Item 7 has `postId` 4040 and a `sourceUrl` on `download-fails.invalid`, so its re-download fails whichever path it takes (LB-13).
- Thumbnails are the fixture URLs on native and the post's demo images on web (see **How the mock posts look**).

**How the mock posts look** (`src/engine/mock.ts`). People see these posts in screenshots, so each one looks real and agrees with itself:
- **Authors and text.** The demo posts have invented authors and texts: m1002 and m1012 are Inês Duarte (@inesonfoot), m1006 is Libby Marsh quoting Jonah Reyes, and m1007, m1013 and m5009 are Kai Moreno's four drone clips. The brands' own posts (SpaceX, Prime Video) keep their text.
- **Images (web).** The six square scenes in `public/demo` (`media-<1–6>.jpg`) also exist cut to every shape the fixtures' media have: `media-<n>-16x9.jpg`, `-9x16`, `-3x2`, `-2x3` and `-83x45` (the 498×270 GIF). Each item shows the cut of its own aspect ratio, so no hero is pillarboxed by a wrong image, and each post shows the scenes that fit its text (a launch glow for SpaceX, a sunset and the sea for "Golden hour over the harbor"), the same in every scenario. An author has one avatar everywhere, error previews included. `avatar-1.png` is never shown: its gradient starts at X's brand blue (0.2).
- **File sizes (web).** Every media URL carries `#xvideo-mock-bytes-<n>`: a video variant's estimate, or a typical size for a GIF (4 bytes per pixel) or a photo (0.2 bytes per pixel). The web downloader's simulated file comes to that size, so m1001 saved in 1080p reads "Saved to Photos · 148 MB", as its estimate did. Native mock builds download X's real files and get no size marks.

### 16.3 Screenshot catalog

- **Every row** is captured in light and dark, on iOS (iPhone 17 Pro, iOS 27) and Android (Pixel 8, Android 16), unless it says otherwise. Player rows are captured once, because the Player is always dark.
- **Rows marked W** are also Playwright baselines in all four web projects (11.14).
- Variants that change only a label, with no layout change, are covered by the `dockModel` and copy unit tests, not by screenshots.

**SV: Save**

| ID | State | How |
|---|---|---|
| SV-01 | First run, empty clipboard (iOS row 2, Android row 4) | Fresh install · W |
| SV-02 | First run, link copied (iOS row 1 nudge, Android row 3 suggestion) | Copy m1001, then open |
| SV-03 | First run, small phone | SV-01 on iPhone SE and on the Small Phone emulator |
| SV-04 | iOS fallback without the Paste control (row 2, **Paste link**) | Web, `phone-light` and `phone-dark` only · W |
| SV-05 | Idle with recents | Save m1001, m1003 and m1004, then **Save another** · W (`?seed=3`) |
| SV-06 | Idle, teaching block | Save m1001, delete it in Library, let the Undo expire, return to Save |
| SV-07 | Typing, detected | Type `x.com/demo/status/1001` without submitting |
| SV-08 | Typing, near-miss hint | Type `x.com/nasa` |
| SV-09 | Typing, another site | Type `youtube.com/watch?v=1` |
| SV-10 | Typing, not a link | Type `hello`, press Go |
| SV-11 | Keyboard open (row 5) | Tap the input; the 8 pt gap is visible |
| SV-12 | Resolving, skeleton | m5012 at 1 s · W |
| SV-13 | Resolving, "Still looking…" | m5012 at 4.5 s · W |
| SV-14 | Resolving, slow connection | m5012 at 7.5 s · W |
| SV-15 | Opening a short link | `https://t.co/abc`, within the first second |
| SV-16 | Cold share, first frame | Force-stop, then share m1001 |
| SV-17 | Ready, single video (row 7) | m1001 · W |
| SV-18 | Ready, video in a quoted post | m1006 |
| SV-19 | Ready, already saved (row 8) | m1001 again after saving it |
| SV-20 | Ready, GIF (row 9) | m1003 · W |
| SV-21 | Ready, one photo (row 10) | m1011 |
| SV-22 | Ready, four videos (row 11) | m1007 · W |
| SV-23 | Ready, one deselected (W5) | m1007, tap tile 2 · W |
| SV-24 | Ready, from a `/video/2` link | `https://x.com/demo/status/1007/video/2` |
| SV-25 | Ready, none selected (row 12) | m1007, deselect every tile |
| SV-26 | Ready, Ask every time (row 13) | Default quality set to Ask every time, then m1001 |
| SV-27 | Ready, mixed media | m1005 |
| SV-28 | Ready, two vertical videos | m1002 |
| SV-29 | Ready, two photos | m1004 |
| SV-30 | Ready, two square videos | m1008 |
| SV-31 | Ready, sensitive cover | m1010 |
| SV-32 | Ready, one item unavailable | m1012 |
| SV-33 | Ready, MediaList at large text | m1007 at font scale 1.5 |
| SV-34 | Auto-save notice | Save automatically when shared on; the first share of m1001 |
| SV-35 | Starting (before the first byte) | m5003, right after **Save video** · W |
| SV-36 | Downloading (row 14, W6) | m5003, mid-download · W |
| SV-37 | Stalled (row 15) | m5011, 4 s after the bytes stop at 30% (row 15 shows from 2 s to 6 s) · W |
| SV-38 | Saving (row 16) | m1001, at the last byte; web: clock paused at S |
| SV-39 | Paused offline (row 17) | m5003, then offline · W |
| SV-40 | Batch rings | m1013, **Save 4 videos** |
| SV-41 | Cancel with Undo | m5003, then Cancel |
| SV-42 | Done (row 18, W7) | m1001, **Save video** · W |
| SV-43 | Done, no Library copy (row 19) | Keep in Library off, then m1001 |
| SV-44 | Done, Library only (row 20) | Save to Photos off, then m1001 |
| SV-45 | Done, **Back to X** (row 21) | Android only: share m1001 from Chrome, then **Save video** |
| SV-46 | Done, another transfer running (row 22) | m1013 **Save 4 videos**, then share m1003 and **Save GIF** |
| SV-47 | Done, iOS breadcrumb | iOS only: share m1001 from Safari, then **Save video** |
| SV-48 | Done, privacy line | Fresh install; the first save comes from a share |
| SV-49 | Done, paste tip | Fresh install; the first save comes from a paste |
| SV-50 | Done, batch | m1007, **Save 4 videos** |
| SV-51 – SV-74 | Every `failedResolve` card, one ID each in this order | m4040, m4100, m4101, m4102, m4103, m4104, m4105, m4106, m4107, m1009, m4200, m4201, m4202, m4203, m4204, m4205, m4290, m4291, m5000, m5001, m5004, m5010, m5013, m5014 · W |
| SV-75 | Short link that breaks | `https://t.co/broken` |
| SV-76 | Short link to another site | `https://t.co/ext` |
| SV-77 | Short link to a profile | `https://t.co/profile` |
| SV-78 | Shared text with no link | `xvideo:///?shared=hello%20world&at=1` · W |
| SV-79 | Shared link to another site | `xvideo:///?shared=https%3A%2F%2Fyoutu.be%2Fabc&at=1` |
| SV-80 – SV-87 | Every `failedTransfer` and `partial` state, in this order | m5002 (row 24, W9), m5015, m5005, m5006, m5007, m5008, m5009 (row 25), m5016 · W |

**QS: Quality sheet**

| ID | State | How |
|---|---|---|
| QS-01 | Pick | m1001, tap the QualityChip |
| QS-02 | Save (Ask every time) | SV-26, tap **Choose quality** |
| QS-03 | Batch | m1007, tap the QualityChip |

**TR: Transfers**

| ID | State | How |
|---|---|---|
| TR-01 | Pill, one item | m5003 **Save video**, then open Library · W |
| TR-02 | Pill, several items | m1013 **Save 4 videos**, then open Library |
| TR-03 | Pill, offline | TR-01, then offline |
| TR-04 | Pill, paused after a relaunch | Android only: the 9.7 relaunch row |
| TR-05 | Pill, ready to save | iOS only: the 9.7 return row |
| TR-06 | Pill, done | TR-01 until the save finishes |
| TR-07 | Pill, failed | m5002 **Save video**, then open Library before it fails |
| TR-08 | Bottom accessory | iOS 26 and 27 only: TR-01 |
| TR-09 | Sheet, in progress | TR-02, tap the pill |
| TR-10 | Sheet, done section | TR-09 after the saves finish |
| TR-11 | Sheet, empty | Open `transfers` with nothing running |
| TR-12 | Sheet, interrupted | The 9.7 relaunch row |
| TR-13 | Sheet, full detent | TR-09, drag up |
| TR-14 | Sheet, canceling | TR-09, **Cancel all** |

**LB: Library**

| ID | State | How |
|---|---|---|
| LB-01 | Hydrating | Web only: `/?mockHydrateMs=3000` · W |
| LB-02 | Empty | Fresh install · W |
| LB-03 | List | Seed 40 · W |
| LB-04 | Grid | LB-03, switch to the grid · W |
| LB-05 | Filter with no results | Seed 2, filter GIFs |
| LB-06 | Search | LB-03, search "spacex" (items 1, 16 and 31 match) |
| LB-07 | Search, no results | LB-03, search "zzzz" |
| LB-08 | Select mode | LB-03, Select, then pick 3 rows (iOS and Android) |
| LB-09 | Swipe revealed | LB-03, swipe a row 72 pt |
| LB-10 | Deleted, with Undo | LB-03, full swipe |
| LB-11 | File removed | Seed 40: item 3 |
| LB-12 | Re-downloading | Slow network, tap item 3 |
| LB-13 | Re-download failed | Seed 40: tap item 7 |
| LB-14 | Re-download failed, then tapped | LB-13, tap again: the error toast with **Open in X** |
| LB-15 | Highlight | m1001 **Save video**, then tap the "Saved to Photos" notice (row 18) |
| LB-16 | iOS preview menu | iOS only: long-press a row |
| LB-17 | Android menu | Android only: a row's `•••` |
| LB-18 | Offline | LB-03, offline |
| LB-19 | With the TransferPill | TR-01 |
| LB-20 | Missing item | `xvideo:///player/missing` |
| LB-21 | Largest text | LB-03 at AX5 / font scale 2.0 |
| LB-22 | Library reset card | Web only: set `localStorage['xvideo.library']` to `{` before loading |
| LB-23 | Library couldn't open | Web only: `/?mockLoadFail=library`, then open Library · W |
| LB-24 | Library couldn't open, with a save from this session (load card) | LB-23, then save m1001 and open Library · W |
| LB-25 | Library needs a newer X Video | Web only: set `localStorage['xvideo.library']` to `{"state":{"items":[]},"version":99}` before loading · W |
| LB-26 | Disabled Delete while the Library can't be read | LB-24: the row's menu, then Details |

**PL: Player** (devices only, captured once)

| ID | State | How |
|---|---|---|
| PL-01 | Playing, chrome shown | Library: open a saved m1001 |
| PL-02 | Chrome hidden | PL-01 after the 6.26 timeout |
| PL-03 | Paused | PL-01, tap pause |
| PL-04 | Scrubbing | PL-01, drag the scrubber |
| PL-05 | Ended | PL-01 at the end |
| PL-06 | Can't play | Seed 40: open item 1 (a placeholder file) |
| PL-07 | File removed | Seed 40: open item 3 through `xvideo:///player/<id>` |
| PL-08 | GIF | A saved m1003 |
| PL-09 | Photo, zoomed | A saved m1004, pinch |
| PL-10 | Pager | A saved m1007, swipe to video 2 |
| PL-11 | PiP | PL-01, tap Picture in picture |
| PL-12 | More menu | PL-01, `•••` |
| PL-13 | Full screen | PL-01, Full screen |

**ST: Settings**

| ID | State | How |
|---|---|---|
| ST-01 | Main page | iOS and Android · W |
| ST-02 | Storage | Seed 40 |
| ST-03 | Storage, empty | Fresh install |
| ST-04 | Storage, calculating | Seed 2000, open Storage at once |
| ST-05 | About | · W |
| ST-06 | What's new | |
| ST-07 | Privacy | · W |
| ST-08 | Licenses | |
| ST-09 | A license text | ST-08, open one |
| ST-10 | Clear history, with Undo | Seed 40, Storage, Clear history |
| ST-11 | Largest text | ST-01 at AX5 / font scale 2.0 |
| ST-12 | Appearance set against the system | System light, Appearance Dark (and the reverse) |
| ST-13 | Settings couldn't load | Web only: `/?mockLoadFail=settings` · W |
| ST-14 | Settings need a newer X Video | Web only: set `localStorage['xvideo.settings']` to `{"state":{},"version":99}` before loading · W |
| ST-15 | Clear rows disabled while the Library can't be read | LB-23, then Settings › Library storage · W |

**SH, CR, OF and TS: sheets, crashes, offline and toasts**

| ID | State | How |
|---|---|---|
| SH-01 | Details | LB-03, a row's menu, Details |
| SH-02 | How to save from X | The Save header's help button · W |
| CR-01 | App-level crash | `xvideo:///?crash=app` · W |
| CR-02 | Screen-level crash | m9000 · W |
| CR-03 | "Copied" | CR-01, **Copy error details** |
| OF-01 | Offline banner | Idle, then offline · W |
| OF-02 | Back online | OF-01, then online (held 1500 ms) |
| TS-01 | Toast with Undo | LB-10 |
| TS-02 | Plain toast | iOS and Android 11: Copy link from a row's menu |
| TS-03 | Toast with an action | Refuse Photos or storage access, then Save to Photos again from a row's menu |

### 16.4 Platform QA

**Back to X** (2.7). Run on Android 11 (Pixel 5), Android 14 (Pixel 7) and Android 16 (Pixel 8), with a mock release build:

1. Paste m1013 and **Save 4 videos**. Each download is slow, which leaves time for the next steps.
2. In Chrome, open `https://x.com/demo/status/1003`, share it to X Video and **Save GIF**. Expect row 22: **Save another** and "Another save is still running".
3. Press system Back: Save returns to `idle`. Press Back again: X Video leaves.
   - `adb shell dumpsys activity activities | grep xvideo`: on Android 11 the activity is gone (finished); on 14 and 16 it is stopped.
   - `adb shell pidof com.jyflix.xvideo` prints a process id on all three.
4. Wait for the four downloads to finish, then open X Video from the launcher.
   - Library shows 5 new items.
   - `adb shell ls "/sdcard/Pictures/X Video"` lists 5 new files.
   - The transfers sheet has no Interrupted row.
5. With nothing running, share m1003 again from Chrome and **Save GIF**. Expect row 21, **Back to X**. Tap it: Chrome is in front.
6. Reopen X Video from Recents. Android 14 and 16 show the same done screen. Android 11 shows `idle` with recents, or starts cold. Nothing is lost either way.
7. Repeat step 1, then `adb shell am kill com.jyflix.xvideo` while X Video is in the background. Reopen it: the transfers sheet shows the 9.7 relaunch rows.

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
| The whole 2.7 table | Android 16 (11.7), and Android 11 and 14 | Each row behaves as written |
| Cancel, then Undo | Android 8.1, 11, 14; iOS 27 | The download resumes from the byte count where it paused, not from zero (9.6) |
| PiP outlives the Player | Physical iPhone | Start PiP, close the Player: the video keeps playing. Open another item: the old PiP ends (14.3). |
| PiP on Android | Physical Pixel 6a | PiP starts, and expanding returns to the Player |
| Clipboard toast | Pixel 8, Pixel 5 | Android 16: a newly copied link shows the system toast once; returning again with the same clip shows none. Android 11: never. With Clipboard suggestions off: never on return. |
| Copy feedback | Pixel 8, Pixel 7, Pixel 5, iPhone 17 Pro | Android 14 and 16: no app toast. Android 11 and iOS: `toast.linkCopied`. |
| Status bar | iPhone 17 Pro, iPhone 16, Pixel 8 | Legible on every screen in both schemes. Hidden and shown with the Player chrome. |
| Dark Dock fields | iPhone 16 (iOS 26, glass), iPhone 14 (iOS 16.4, blur), Pixel 8; dark mode, then Reduce Transparency, then Increase Contrast | The input, the side buttons, the QualityChip and the field-colored notices read clearly as shapes on the Dock, over a dark post and over a bright one (3.1.4) |
| 3-button navigation | Pixel 8 | Buttons legible on `bg.canvas` in both schemes and both Appearance settings |
| Haptics | Physical iPhone, Pixel 6a | Each event in section 5 plays its word. Nothing doubles within 150 ms. |
| Rotation | iPad, Pixel Tablet | State survives. Layout matches 3.8. The Dock re-measures. |
| Real share | Live build, physical iPhone and Pixel 6a | Sharing a public video post from the X app resolves and saves |
| Tab bar inset | iPhone 16 (iOS 26), iPhone 17 Pro (iOS 27), iPhone 14 (iOS 16.4) | Record Save's bottom safe-area inset. The Dock rests 12 pt above the tab bar, and V matches the first-run level shown (6.28). |
| Library re-tap | Every iOS device in 16.1, and Pixel 8 | Scroll the list, then re-tap Library. It ends at the top with the large title and search field restored. On iOS, log whether the native scroll or the 400 ms fallback ran (11.2). |

### 16.5 Accessibility checks

VoiceOver doesn't run in the iOS simulator, so VoiceOver checks use the physical iPhone. Simulators get an Accessibility Inspector audit. TalkBack runs on the Pixel 6a and on the Android 16 and 8.1 emulators.

| Check | How | Pass |
|---|---|---|
| Scripts A–D (12.6) | A and D with VoiceOver; B with TalkBack on Android 16; C with both | Every line is heard as written; nothing extra is spoken |
| Labels and focus order | Each screen in 12.1, swiping through every element | The order and text match the tables |
| Milestones | m5003, m5011 and m1013 with each screen reader | 12.5 rules, including spacing, the stall and resume lines (m5011) and Undo |
| Magic Tap and escape | Save rows 3–25, the Player; every sheet | The primary action runs; escape closes |
| Large Content Viewer | AX sizes, long-press each 12.3 element | The viewer shows its title |
| Largest text | iOS AX5, Android font scale 2.0, every SV, LB, ST and SH screen | Nothing clipped or overlapping; 3.2 reflows happen at 1.3, 1.5 and 2.0 |
| Bold Text | iOS | Weights step up one level |
| Increase Contrast | iOS and Android, toggled while the app runs | The high-contrast palette applies at once |
| Reduce Motion | Toggled while the app runs | The next transition uses the 4.5 fallback, with no relaunch |
| Reduce Transparency | iOS | Dock, pill and accessory are solid |
| Smart Invert | iOS | Media isn't inverted |
| Switch Control, Full Keyboard Access, D-pad | iPad with a keyboard; Android emulator D-pad | Every control is reachable; the focus ring shows |
| Voice Control, Voice Access | "Tap Save video", "Tap Paste link" | The command works |
| Targets | Accessibility Scanner (Android) and Accessibility Inspector (iOS) on SV-17, SV-42, LB-03, ST-01, PL-01 | No target-size findings |
| Web | `e2e/a11y.spec.ts` | The live region text matches 12.2 and 12.5 |

### 16.6 Icon, splash and theme checks

- **Icon (iOS).** On the iOS 27 home screen in Default, Dark and Tinted modes: the mark is centered, nothing is clipped, and the tinted icon shows no white box.
- **Icon (Android).** `npm run brand -- --preview <dir>` writes review sheets to `<dir>` (never committed): the icon at 180–29 px on light and dark wallpapers, the adaptive layers through circle, squircle, rounded-square and teardrop masks, the themed icon in light and dark, both splash screens and the favicon. The mark stays inside every mask.
  - On Android 16 with Themed icons on, the monochrome icon renders.
  - On Android 7.0, the legacy icon shows.
- **Splash.** Cold start in light and dark on iOS 27, Android 16 and Android 11. The mark is centered at about 66 × 84 pt. There's no white flash before the first frame. With Appearance set against the system, the launch fade covers the color change.
- **Themes.** Every 16.3 row exists in both schemes. SV-17, SV-42, SV-52, LB-03 and ST-01 are also captured with Increase Contrast on.
- **Brand rules.** No X logo or X-like glyph anywhere. The verified badge is the 6.8 shape, never a scalloped rosette. The forbidden-token test (14.7) is green.

### 16.7 Automated gates

On every push (`ci.yml`):
1. `npm run lint` (Biome, with the 14.7 rules).
2. `npm run typecheck`.
3. `npm test` (every 14.7 unit test).
4. `npx expo-doctor`.
5. `npm run export:web`, then `npm run e2e` in all four projects: smoke, screen baselines and accessibility.
6. The **forbidden-term check** in `e2e/a11y.spec.ts`:
   - It covers every failed state on web (SV-51 to SV-87).
   - It reads the visible text and the accessibility snapshot (`locator.ariaSnapshot()`) of the elements with testIDs `error-card` and `save-dock`.
   - It fails on any match of `FORBIDDEN_COPY`, imported from `src/copy/forbidden.ts` (8.3.2), so the device copy test and this check can never drift apart. Matches of `/\bno accounts?\b/gi` are deleted first, as in 8.3.3.
   - It stays scoped to those two testIDs, so the allow-listed `privacy.*` lines elsewhere on the canvas can't trip it.
7. The Android build (`build-android.yml`); the iOS build on `main` (`build-ios.yml`).

A baseline changes only through `npx playwright test --update-snapshots`, in a commit whose description lists the IDs that changed.

### 16.8 Performance checks

Every 14.6 budget is measured on a mock release build:
- Cold starts: 5 runs each on the Pixel 6a and the physical iPhone 12, median.
- The Charge: m5003 on the Pixel 6a, `dumpsys gfxinfo` reset before **Save video** and read after done. On iOS, Instruments' Animation Hitches.
- Library scrolling: seed 2000, a fling from top to bottom and back.
- Skeleton and done timing: count frames in a 60 fps screen recording. Skeleton: the tap on Paste to the first skeleton frame. Done: the Charge reaching 100% to the settled done state.

A budget missed by more than 10% blocks the release. A smaller miss is filed as an issue for the next release.

### 16.9 Exit criteria

A release ships when:
- every 16.7 gate is green on the release commit;
- every 16.3 screenshot exists in both schemes on its platforms, and design has reviewed and accepted each against sections 6–7;
- Back to X passes on Android 11, 14 and 16, and every 8 pt gap case passes on both platforms (16.4);
- every other 16.4 check, every 16.5 check and every 16.6 check passes;
- the 16.8 budgets are met;
- no issue labeled `release-blocker` is open;
- the live build saves a public video post shared from the X app, on one iPhone and one Pixel.
