# X Video — Design Specification C: "Express"

**Direction:** Speed-first, zero-friction
**Platforms:** iOS 16.4+ and Android 7+ (phones first; tablets get a centered column)
**Stack:** Expo SDK 58 · React Native 0.88 (New Architecture) · expo-router 58 · Reanimated 4.7 · gesture-handler 3.3
**Status:** implementation-ready · 2026-12-13
**Source of truth:** `docs/PRODUCT.md`. If this spec and PRODUCT.md disagree, PRODUCT.md wins; flag the conflict.

**Contents:**
0. How to read this spec
1. Concept
2. Information architecture and navigation
3. Design tokens
4. Motion system
5. Haptics map
6. Components
7. Screens
8. Error catalog
9. Loading catalog
10. Copy deck
11. Platform adaptations
12. Accessibility
13. App icon and splash
14. Implementation notes

---

## 0. How to read this spec

- **Units.** `pt` means iOS points and Android dp. Font sizes are RN units, so they scale with Dynamic Type and the Android font scale.
- **Tokens.** Names in `code` map one-to-one to `src/theme/*` (`colors.ts`, `type.ts`, `space.ts`, `motion.ts`). Haptic names map to the existing vocabulary in `src/core/haptics.ts`. Copy keys map to `src/copy/strings.ts` (§10).
- **Icons.** In-app icons are `lucide-react-native` names in kebab-case (`arrow-down-to-line` is `ArrowDownToLine`). Every name in this spec exists in the installed version (1.91). Where the OS draws the UI (tabs, iOS toolbars and menus), SF Symbols and Material Symbols names are given instead.
- **Reference devices.** Phone: 393 × 852 pt (iPhone 16 class, safe area 59 top / 34 bottom) and 412 × 915 dp (Pixel class). Small: 375 × 667 (iPhone SE) and 360 × 640 dp.
- **State names.** Every state has an ID like `Save.ready.multi` that QA, code and copy can reference. §14.6 maps each engine mock scenario (IDs 1001–1009 and 4040–5004) to the state it should produce.
- **Wireframes** are ASCII. `{name}` is an icon, `[Label]` is a button, `(av)` is an avatar, `░` is a skeleton, `▓` is progress fill.

### Non-negotiables (PRODUCT.md hard rules, applied to every line below)

1. **X links only.** Other sites get a friendly "only X" hint, never a workaround.
2. **No sign-in, ever.** No login, account, or cookie anywhere: not in any state, button, hint or footnote. Protected, age-restricted and sensitive posts are explained kindly. Signing in is never suggested, offered or hinted at as a fix.
3. **Private by design.** No analytics, no accounts. Nothing leaves the phone except requests to X for the posts the user asks for. Saves stay on the device.
4. **Every state designed.** This document lists them all. If a state isn't here, it's a bug in the spec.
5. **Independent brand.** Nothing imitates X Corp's logo or marks. The app icon has no "X" letterform.

---

## 1. Concept

### 1.1 Name and idea

**Express.** *From post to Photos before you finish blinking.*

X Video is one tool with one place to act. A floating **Dock** sits in the bottom third of the Save screen, where the thumb already rests. The Dock is the input, the button, the progress bar, the success state and the next step. Everything above it is read-only context: recent saves, a skeleton, the post, or an explanation. Nothing the user has to tap lives in the top half of the Save screen.

**Palette: Ink & Volt.** Graphite ink surfaces and one electric chartreuse signal, volt (`#C8F031`), used sparingly, like the status LED on a good tool.

### 1.2 Principles

1. **One spot.** Paste, find, save, watch progress, see success, start the next one, all in the same place under the same thumb. The primary button never moves between states. It changes meaning in place.
2. **Auto by default.** Shared and pasted links resolve on their own, and so do copied links on Android. Best quality and every media item are preselected. Saving to Photos happens without asking. The only decision the user has to make is "Save".
3. **Undo, never "Are you sure?"** There are no confirmation dialogs anywhere. Destructive or interrupting actions happen immediately and offer Undo for 5 s (8 s for bulk actions). The only dialogs in the app are the OS's own permission prompts.
4. **Answer within 100 ms.** Every tap or paste changes something on screen within one frame and gives a haptic within 100 ms. A skeleton that matches the final layout appears within 100 ms of a recognized link.
5. **Calm density.** Lots of information, little noise: tabular numbers, a single accent, monochrome icons, no decorative badges. Power features (quality presets, copy link, re-save, technical details) live behind long-press, `•••` or a sheet. They never sit on the main path.

### 1.3 Mood

- A precision pocket tool: stopwatch, label maker, the tap of a transit card. Quick, quiet, exact, tactile.
- **Light theme.** Paper-grey canvas (`#F4F5F7`), white cards, ink (`#0B0C0F`) controls. Volt shows up only as a spark: the progress leading edge, the success check and the brand mark.
- **Dark theme.** Near-black canvas (`#0A0B0D`), graphite cards, volt controls with ink labels.
- **Not:** social, glossy, playful, or neon everywhere. Volt covers less than 5% of any screen.

### 1.4 Signature moments

1. **Two taps, one spot.** On iOS the system Paste control fills the Dock's primary slot. Tap it and the link lands, the input's leading icon pops into a check, a skeleton rises above the Dock, and the same button becomes **Save video**. The thumb never moves. Copied link to saved video takes 2 taps in one place. On Android the copied link is already resolved when the app opens, so it takes 1 tap.
2. **The Fill.** The Save capsule *is* the progress bar. On tap it turns into a track that fills from left to right, ink in light mode and volt in dark mode. The label inverts where the fill passes over it (two clipped label layers), a sheen sweeps across, and a volt spark rides the leading edge. At 100% it reads "Saving to Photos…". Then it collapses into a disc, a check draws itself with a success haptic, and the disc unfolds into **Save another · Play · Share**. Saved to settled takes under 900 ms.
3. **The Undo bar.** Every destructive action happens at once and shows an inverse snackbar with a 2 pt countdown line that drains over 5 s. Touching the bar pauses the countdown, and **Undo** is set in volt. Deleting feels safe because it can be reversed, not because the app nags.

---

## 2. Information architecture and navigation

### 2.1 Map

```
Root Stack (headerShown: false)
├── (tabs)               NativeTabs: Save | Library | Settings
│   ├── index            Save (Home + Dock). Shares and deep links land here.
│   ├── library/         Stack: Library (large title, native search)
│   └── settings/        Stack: Settings → Storage, About, What's new, Privacy, Licenses
├── player/[id]          fullScreenModal: playback of a saved item
├── quality              formSheet: quality picker (picking a row saves)
├── transfers            formSheet: all running and finished batches
├── details/[id]         formSheet: technical details of a saved item
└── share-help           formSheet: how to share from X (first run, help)
```

Onboarding has no route of its own. First run is a state of the Save screen (§7.6), so a user who arrives by sharing from X never sees a tutorial standing between them and their video.

### 2.2 Route files (`src/app/`)

| File | Kind | Options and notes |
|---|---|---|
| `_layout.tsx` | Root `Stack` | `screenOptions={{ headerShown: false }}`. Wrap in expo-router's `ThemeProvider` with `DarkTheme`/`DefaultTheme`, overriding `colors.background` with `bg.canvas` and `colors.card` with `bg.surface` so no white flash appears behind modals in dark mode. Keep `GestureHandlerRootView`, the splash logic and `export { AppErrorScreen as ErrorBoundary }`. Set `export const unstable_settings = { anchor: '(tabs)', screenErrorBoundary: ScreenErrorScreen }` so a deep-linked modal always has the tabs underneath. |
| `+native-intent.tsx` | system-path rewrite | Existing. Shared text becomes `/?shared=<text>&at=<timestamp>`. |
| `+not-found.tsx` | redirect | Existing. A silent `<Redirect href="/" />`. |
| `(tabs)/_layout.tsx` | `NativeTabs` from `expo-router/native-tabs` | Three triggers (§2.3), `minimizeBehavior="never"` (iOS 26) so the Dock never loses its footing. |
| `(tabs)/index.tsx` | Save | Params: `shared`, `at` (existing); `link`, `id`, `media` (proposed, §2.6). Set the trigger's `disableAutomaticContentInsets` and lay the screen out inside `SafeAreaView` from `react-native-screens/experimental` with `edges={{ top: true, bottom: true }}`, so the Dock sits exactly on top of the tab bar on both platforms. |
| `(tabs)/library/_layout.tsx` | `Stack` | `index`: `Stack.Title large` "Library", `Stack.SearchBar`, header actions (iOS `Stack.Toolbar`, Android `headerRight`). |
| `(tabs)/library/index.tsx` | Library | Param `highlight` (item id to flash after "Saved to Photos ›"). |
| `(tabs)/settings/_layout.tsx` | `Stack` | Large title "Settings". |
| `(tabs)/settings/index.tsx`, `storage.tsx`, `about.tsx`, `whats-new.tsx`, `privacy.tsx`, `licenses.tsx` | screens | Standard push. |
| `player/[id].tsx` | root modal | `presentation: 'fullScreenModal'`, `animation: 'fade'`, `gestureEnabled: false` (the Player has its own swipe-down), `statusBarStyle: 'light'`, `contentStyle: { backgroundColor: '#000000' }`. Param `siblings=1` enables paging through the other saved items of the same post. |
| `quality.tsx` | root modal | `presentation: 'formSheet'`, `sheetAllowedDetents: 'fitToContents'`, `sheetGrabberVisible: true`, `sheetCornerRadius: 28`. Params: `scope` (`post` or `batch`), `postId`. |
| `transfers.tsx` | root modal | formSheet, `sheetAllowedDetents: [0.5, 1]`, `sheetInitialDetentIndex: 0`, `sheetGrabberVisible: true`, `sheetCornerRadius: 28`, `sheetExpandsWhenScrolledToEdge: true`. |
| `details/[id].tsx` | root modal | formSheet, `'fitToContents'`, grabber, radius 28. |
| `share-help.tsx` | root modal | formSheet, `'fitToContents'`, grabber, radius 28. |

The placeholder `src/app/index.tsx` moves to `src/app/(tabs)/index.tsx`. Groups don't appear in URLs, so `/` and the `/?shared=` route from `routeForSystemPath` keep working unchanged.

Android formSheets don't render native headers, so every sheet draws its own 56 pt title row (§6.19).

### 2.3 Tabs

| Trigger | Label | iOS (`sf`) | Android (`md`) | Badge |
|---|---|---|---|---|
| `index` | Save | `arrow.down.circle` → selected `arrow.down.circle.fill` | `arrow_circle_down` | — |
| `library` | Library | `square.stack` → `square.stack.fill` | `video_library` | Count of saves not yet seen in Library: "1"–"9", then "9+". Cleared when the Library tab gets focus. Never shown while Library is focused. |
| `settings` | Settings | `gearshape` → `gearshape.fill` | `settings` | — |

- On Android, `md` draws outlined symbols in both states; the Material 3 indicator pill shows which tab is selected.
- Tab bar colors are in §3.1 (Navigation).
- **Re-tapping a tab.** Library and Settings behave natively (scroll to top, pop to root). Re-tapping Save dismisses the keyboard if it's open and otherwise does nothing. It never resets work in progress.

### 2.4 Why tabs, one screen and sheets

- **Tabs.** Save, Library and Settings are three peers the user moves between all the time (save, check the Library, come back). Native tabs cost no JS, look like the system, and get Liquid Glass on iOS 26.
- **Save is one screen with an internal state machine, not a stack.** States replace each other in place, so the thumb target never moves and Back stays simple.
- **Sheets** hold short, interruptible choices (quality, details, help, transfers). They keep the Save context visible behind them and close with a downward swipe from the thumb zone.
- **The Player is a full-screen modal.** Media deserves the whole screen, and swiping down dismisses it.
- **Nothing pushes onto the Save tab.**

### 2.5 Save screen state machine

```
                  paste · share · copied link (Android)
   idle ─────────────────────────────────────────┐
    │ type                                        ▼
    ▼                Find / Go / paste       resolving ──► failedResolve
   typing ───────────────────────────────────►   │   ▲          │  retry ──┘
    ▲  │ clear                                   ▼   └──────────┘
    │  └───────────────────────────────►  ready.single | ready.multi
    │                                            │ Save (or auto-save on share)
    │                                            ▼
    │                         active.downloading ──► active.saving ──► done
    │                            │ cancel  ▲                            │
    │                            ▼  Undo   │                            │ Save another,
    │                       ready (toast "Download canceled · Undo")    │ new link
    │                                                                   ▼
    └──────────── failedTransfer · partial ──── retry ──► active       idle
```

Rules:

- **A new link is accepted in every state.** Pasting or sharing while a transfer runs sends that transfer to the background, where the TransferPill (§6.21) tracks it, and the Save screen switches to the new post.
- **`done` stays put** until the user taps Save another, brings in a new link, or returns to the app with a newly copied link while `done` is at least 2 s old. On iOS a new copied link means `hasUrlAsync()` is true and the clipboard changed; on Android the new X link auto-resolves.
- **Errors never trap.** Every error puts a primary action in the Dock, and the input stays editable.
- **Ask-every-time quality** inserts the quality sheet between `ready` and `active`.

### 2.6 Entry points and deep links

| Entry | Mechanism | Lands in | Behavior |
|---|---|---|---|
| Launcher icon | — | `Save.idle` | Android: a fresh X post link on the clipboard auto-resolves straight to `Save.resolving`. iOS: `hasUrlAsync()` shows the clipboard suggestion. |
| Share from X | iOS share extension opens the app; Android `ACTION_SEND text/plain`. `+native-intent` rewrites it to `/?shared=<text>&at=<ts>` | `Save.resolving` with no idle frame | `at` makes a repeated share of the same link run again. If `autoSaveOnShare` is on, the Fill starts the moment the post is ready. |
| Deep link with a URL | `xvideo:///?link=<encoded url>` | `Save.resolving` | Same as pasting. |
| Deep link with an ID | `xvideo:///?id=<postId>&media=<n>` | `Save.resolving` | `media` preselects only that item. |
| Library | `xvideo:///library` | Library tab | — |
| Player | `xvideo:///player/<itemId>` | Player over Save (via `anchor`) | Unknown id: Library tab plus toast `toast.itemMissing`. |
| Unknown path | `+not-found` | Save | Silent redirect. |

`shared` and `at` exist today. `link`, `id` and `media` are proposed params that use the same resolve path.

### 2.7 Back behavior

| Where | iOS | Android (`predictiveBackGestureEnabled: false`) |
|---|---|---|
| Save, keyboard open | Tap the canvas, or Return | Back closes the keyboard |
| Save, `ready` / `failedResolve` / `done` | × in the input, **Save another**, or **Try another link** | Back returns to `idle` (input cleared, recents shown). The next Back goes to the system. |
| Save, `active` | — | Back returns to `idle`, and the transfer keeps going in the TransferPill. The next Back goes to the system: Android 12+ sends the app to the background and the transfer continues; for Android 7–11 see §11.6. |
| Save, `done` after a share (Android) | — | **Back to X** in the done state and the system Back both call `BackHandler.exitApp()`, which returns the user to X. |
| Save, `done` after a share (iOS) | The system "‹ X" breadcrumb in the status bar | — |
| Library, select mode | **Done** | Back leaves select mode |
| Library, search active | **Cancel** | Back closes search |
| Any sheet | Swipe down or tap the dimmed area | Back closes it |
| Player | Swipe down or × | Back closes it |
| Settings sub-pages | Edge swipe or back button | Back |

Share sessions never close the app on their own. The user decides when to leave.

---

## 3. Design tokens

All contrast ratios below were computed with the WCAG 2.x relative-luminance formula. "AA" means at least 4.5:1 for text below 18 pt regular or 14 pt bold, at least 3:1 for large text, and at least 3:1 for non-text UI.

### 3.1 Color (semantic)

`src/theme/colors.ts` exports `light` and `dark` objects with identical keys. Components only use semantic tokens.

#### Backgrounds

| Token | Light | Dark | Use | Contrast notes |
|---|---|---|---|---|
| `bg.canvas` | `#F4F5F7` | `#0A0B0D` | Screen background, Save canvas, sheet backgrounds in light mode | — |
| `bg.surface` | `#FFFFFF` | `#141619` | Cards, Settings groups, list backgrounds, solid Dock | — |
| `bg.elevated` | `#FFFFFF` | `#1C1F23` | Sheets (dark), popovers, custom menus | Dark steps: canvas → surface → elevated |
| `bg.field` | `#F1F2F4` | `#1E2125` | Input fill, secondary buttons, Dock side buttons, segmented track | — |
| `bg.pressed` | `#E9EBEE` | `#272B30` | Pressed rows and secondary buttons | Tertiary text stays legible: 4.61 / 4.73 |
| `bg.inverse` | `#1C1F24` | `#F3F4F6` | Toasts, Undo bar, OfflineBanner | `text.onInverse` 16.52 / 17.77 |
| `bg.disabled` | `#EDEEF1` | `#24272C` | Disabled buttons | Label 3.67 / 3.88 (disabled controls are exempt) |

#### Lines

| Token | Light | Dark | Use | Contrast |
|---|---|---|---|---|
| `line.separator` | `#E2E4E9` | `#262A2F` | Hairline separators (`StyleSheet.hairlineWidth`) | Decorative |
| `line.border` | `#D5D8DE` | `#33373E` | Card and Dock outlines, solid fallbacks | Decorative |
| `line.strong` | `#848A93` | `#6A707A` | Focused input outline, unchecked checkbox rings on surfaces, every border under Increase Contrast | 3.19 on canvas, 3.48 on white, 3.10 on field / 3.95 on canvas, 3.24 on field, 3.32 on elevated |
| `line.highlight` | — | `rgba(255,255,255,0.06)` | 1 pt edge on dark cards, Dock and toasts, replacing shadows | Decorative |

#### Text

| Token | Light | Dark | Contrast |
|---|---|---|---|
| `text.primary` | `#0B0C0F` | `#F3F4F6` | 19.56 white, 17.93 canvas / 17.89 canvas, 16.47 surface |
| `text.secondary` | `#4D525C` | `#A8ADB6` | 7.84 white, 7.19 canvas / 8.04 surface, 7.34 elevated |
| `text.tertiary` | `#646973` | `#8F959F` | 5.51 white, 5.05 canvas, 4.92 field / 6.01 surface, 5.49 elevated, 5.36 field |
| `text.disabled` | `#767B84` | `#7D828B` | On `bg.disabled`: 3.67 / 3.88 (exempt) |
| `text.link` | `#2255D6` | `#8AB0FF` | 6.29 white / 8.40 surface |
| `text.onInverse` | `#FFFFFF` | `#0B0C0F` | 16.52 / 17.77 |
| `text.onInverseSecondary` | `#B7BCC5` | `#4D525C` | 8.67 / 7.13 |
| `text.onMedia` | `#FFFFFF` | `#FFFFFF` | Always on `overlay.mediaBadge`. Worst case (badge over pure-white media blends to `#68686A`): 5.26 |

#### Accent and brand

| Token | Light | Dark | Use | Contrast |
|---|---|---|---|---|
| `accent.fill` | `#0B0C0F` (ink) | `#C8F031` (volt) | Primary buttons, selected checkboxes, the Fill, focused input outline | vs canvas 17.93 / 14.97 |
| `accent.pressed` | `#2A2D34` | `#B2DB1E` | Pressed primary | Label on it 13.79 / 12.15 |
| `accent.on` | `#FFFFFF` | `#0B0C0F` | Labels and icons on `accent.fill` | 19.56 / 14.87 |
| `accent.soft` | `#EEF9C8` | `#2E3517` | "Best" tag background, iOS clipboard suggestion, Library highlight flash | Primary text on it 17.71 / 11.65 |
| `accent.text` | `#4A7300` | `#C8F031` | Volt-family text on surfaces ("Best" tag label) | 5.61 white, 5.08 on `accent.soft` / 13.78 surface, 9.75 on `accent.soft` |
| `accent.spark` | `#C8F031` | `#F2FFC2` | Fill leading-edge spark, done check in light mode | Decorative |
| `accent.onInverse` | `#C8F031` | `#3F6600` | **Undo** and other actions on toasts | 12.56 on `#1C1F24` / 6.13 on `#F3F4F6` |
| `brand.volt` | `#C8F031` | `#C8F031` | Icon, splash, brand tile | Never as text on light surfaces (1.32:1 on white) |
| `brand.ink` | `#0B0C0F` | `#0B0C0F` | Icon background, brand tile | — |

How the accent works:
- **Light mode:** ink is the action color and volt is the spark (the check on an ink disc, the Fill's leading edge, the brand glyph).
- **Dark mode:** volt is the action color, always with ink on top.
- **Done disc:** an ink disc with a volt check in light mode, a volt disc with an ink check in dark mode.

#### Progress

| Token | Light | Dark | Contrast |
|---|---|---|---|
| `progress.track` | `#E7E8EB` | `#31391D` (volt at 16% over `#141619`) | Fill vs track 15.96 / 9.21 |
| `progress.fill` | = `accent.fill` | = `accent.fill` | — |
| `progress.label` (over track) | `#0B0C0F` | `#F3F4F6` | 15.96 / 11.01 |
| `progress.labelOnFill` | `#FFFFFF` | `#0B0C0F` | 19.56 / 14.87 |
| `progress.frozen` (paused or failed fill) | `#6B7079` | `#8FA33A` | Label on it: white 4.98 / ink 6.96 |

#### Status

| Token | Light | Dark | Contrast |
|---|---|---|---|
| `status.success` | `#237A3B` | `#5FD37A` | 5.36 white, 4.91 canvas / 9.57 surface, 10.39 canvas |
| `status.successContainer` | `#E6F6E9` | `#13301C` | Success on it 4.78 / 7.56. Secondary text 6.99 / 6.35 |
| `status.warning` | `#A15C00` | `#FFB547` | 5.19 white, 4.76 canvas / 10.32 surface, 11.21 canvas |
| `status.warningContainer` | `#FFF3E0` | `#3A2A10` | Warning on it 4.73 / 7.87. Secondary 7.15 / 6.14 |
| `status.danger` | `#C9302C` | `#FF6A5F` | 5.33 white / 6.46 surface |
| `status.dangerPressed` | `#A82420` | `#E5554B` | — |
| `status.onDanger` | `#FFFFFF` | `#0B0C0F` | 5.33 / 6.97 |
| `status.dangerContainer` | `#FDECEA` | `#3A1715` | Danger on it 4.66 / 5.69. Primary 17.10 / 14.53. Secondary 6.86 / 7.10 |
| `status.info` | `#2255D6` | `#7FA6FF` | 6.29 white, 5.77 canvas / 7.60 surface, 8.25 canvas |
| `status.infoContainer` | `#E8EFFF` | `#172440` | Info on it 5.46 / 6.46. Secondary 6.81 / 6.84 |

Verification badges (non-text, 3:1 minimum). These are our own colors, not X's:

| Token | Light | Dark | Contrast |
|---|---|---|---|
| `verified.blue` | `#2255D6` | `#7FA6FF` | 6.29 / 7.60 |
| `verified.business` | `#A87700` | `#E8B53A` | 3.96 / 9.58 |
| `verified.government` | `#6B7079` | `#A8ADB6` | 4.98 / 8.04 |

#### Overlays, skeletons, focus

| Token | Light | Dark | Use |
|---|---|---|---|
| `overlay.scrim` | `rgba(11,12,15,0.40)` | `rgba(0,0,0,0.60)` | Custom dimming (sensitive cover, select-mode media). Native sheets dim themselves. |
| `overlay.mediaBadge` | `rgba(11,12,15,0.62)` | same | Badge backgrounds on media |
| `overlay.mediaGradient` | `rgba(0,0,0,0)` → `rgba(0,0,0,0.45)` | same | Bottom 40% of media whenever badges are shown |
| `overlay.tileVeil` | `rgba(244,245,247,0.60)` | `rgba(10,11,13,0.60)` | Deselected or unavailable media tiles |
| `overlay.transfer` | `rgba(0,0,0,0.35)` | same | Behind progress rings on tiles |
| `skeleton.base` | `#E8EAEE` | `#1A1D21` | Skeleton blocks |
| `skeleton.highlight` | `#F6F7F9` | `#252A30` | Shimmer band |
| `focus.ring` | `#2255D6` | `#C8F031` | 2 pt ring with a 2 pt gap (hardware keyboard, Switch Control, Full Keyboard Access). 5.77 on canvas / 14.97 |

#### Navigation (tab bar)

| Prop (NativeTabs) | iOS | Android light | Android dark |
|---|---|---|---|
| `tintColor` | `DynamicColorIOS({ light: '#0B0C0F', dark: '#C8F031' })` | `#0B0C0F` | `#F3F4F6` |
| `iconColor` (unselected) | system | `#4D525C` | `#A8ADB6` |
| `backgroundColor` | not set (system material / Liquid Glass) | `#FFFFFF` | `#141619` |
| `indicatorColor` | — | `#EEFAC1` (ink on it 17.77) | `#38421E` (text on it 9.71) |
| `rippleColor` | — | `rgba(11,12,15,0.10)` | `rgba(255,255,255,0.10)` |
| `labelStyle` | system | `{ fontSize: 12, fontWeight: '600' }` | same |

#### Player (same in both themes)

| Token | Value | Notes |
|---|---|---|
| `player.bg` | `#000000` | — |
| `player.chrome` | `#FFFFFF` | 21:1 |
| `player.chromeSecondary` | `rgba(255,255,255,0.70)` | Renders as `#B3B3B3` on black, 10.0:1 |
| `player.track` | `rgba(255,255,255,0.28)` | Scrubber track |
| `player.buffered` | `rgba(255,255,255,0.50)` | Buffered range |
| `player.played` | `#C8F031` | 15.96:1 on black |
| `player.buttonBg` | `rgba(28,31,36,0.56)` | Android and no-blur fallback for 44 pt chrome discs |
| `player.scrimTop` | `rgba(0,0,0,0.55)` → `0` over 120 pt | Behind the top bar |
| `player.scrimBottom` | `0` → `rgba(0,0,0,0.65)` over 200 pt | Behind the scrubber and toolbar |

#### Color rules

- Every text pair reaches AA in both themes, and primary and secondary text reach AAA (7:1) on their usual surfaces.
- Status is never shown by color alone. Every status has an icon and a word.
- Volt is never text on light surfaces; use `accent.text` (`#4A7300`).
- Where an input's fill is its only boundary (`bg.field` on white is about 1.1:1), the leading icon and placeholder identify it. When focused, and always under Increase Contrast, it gets a 1.5 pt `line.strong` or `accent.fill` outline.
- **Increase Contrast** (iOS `AccessibilityInfo.isDarkerSystemColorsEnabled()`, Android `isHighTextContrastEnabled()`): `text.tertiary` takes the value of `text.secondary`, `line.border` takes `line.strong`, every material becomes solid, and the "deselected" veil rises from 0.60 to 0.72.

### 3.2 Typography

**Font:** the system face, SF Pro on iOS and Roboto on Android. No font loading means no launch cost and native Dynamic Type. Every changing number uses `fontVariant: ['tabular-nums']` so digits don't jitter.

| Role | Size / line (pt) | Weight | Tracking | Max scale | Used for |
|---|---|---|---|---|---|
| `display` | 34 / 40 | 800 | −0.6 | 1.6 | First-run headline, Storage total |
| `title1` | 28 / 34 | 700 | −0.4 | 1.8 | Empty-state headline (Library), crash screen title |
| `title2` | 22 / 28 | 700 | −0.3 | 2.0 | Large card titles, Storage page sections |
| `title3` | 20 / 25 | 600 | −0.2 | 2.0 | Home wordmark, sheet titles, ErrorCard title |
| `headline` | 17 / 22 | 600 | −0.2 | 2.4 | Large and medium button labels, row titles, quality labels |
| `body` | 16 / 22 | 400 | −0.1 | 2.4 | Input text, body copy, ErrorCard body |
| `name` | 16 / 21 | 600 | −0.1 | 2.4 | Author name on PostCard |
| `postText` | 15 / 21 | 400 | −0.1 | 2.4 | Post text |
| `callout` | 15 / 20 | 500 | −0.1 | 2.4 | Notice titles, toast text, Library author line (600) |
| `subhead` | 14 / 19 | 400 | 0 | 2.4 | Settings footnotes in sheets, small button labels (600) |
| `footnote` | 13 / 18 | 400 | 0 | 2.4 | Dock caption, handles, snippets, section headers (600) |
| `caption` | 12 / 16 | 500 | +0.1 | 2.4 | Library meta, technical lines |
| `micro` | 11 / 13 | 700 | +0.4, uppercase | 1.4 | Tags ("BEST", "DATA SAVER"), "GIF" badge |
| `numeric.l` | 17 / 22 | 700 tabular | 0 | 2.0 | Fill percentage |
| `numeric.m` | 13 / 18 | 600 tabular | 0 | 2.4 | Bytes, speed, ETA, sizes in rows, quality chip |
| `numeric.s` | 11 / 13 | 700 tabular | +0.2 | 1.4 | Duration badges on media |
| `mono` | 12 / 17 | 400 (Menlo / `monospace`) | 0 | 2.4 | Details sheet values, crash details |

- **Android:** weight 800 maps to Roboto Black, which is fine. Use tracking 0 for `title2` and smaller; Roboto is already tighter than SF at display sizes. Set `includeFontPadding: false` on every Text so vertical metrics match iOS.
- **Bold Text** (iOS `isBoldTextEnabled()`): every weight goes up one step (400→500, 500→600, 600→700, 700→800).

**Dynamic Type and font scale (≥ 200% is mandatory):**
- `allowFontScaling` stays on everywhere. `maxFontSizeMultiplier` is set per role (table above). Every role used for meaningful text allows at least 2.0×, and body roles allow 2.4×.
- `micro` and `numeric.s` cap at 1.4× because they sit inside fixed-size media badges. The same facts (type, duration) are always in the element's accessibility label, and at a font scale of 1.5 or more the screens switch to list layouts where those facts appear in scalable text.
- **Heights are minimums, never fixed.** Containers grow with their text.
- **Reflow thresholds** (`useWindowDimensions().fontScale`):
  - **≥ 1.3:** the Dock's side buttons move to their own row under a full-width primary, and the primary label may wrap to 2 lines.
  - **≥ 1.5:** post text shows up to 6 lines instead of 3. The multi-media grid becomes a MediaList (rows with a 56 pt thumbnail, label, duration and checkbox). The Library grid becomes the list. Library rows show 2 snippet lines.
  - **≥ 2.0:** the Home wordmark hides (the brand tile stays) and Library thumbnails grow to 64 pt.
  - **Dock taller than 45% of the window:** the notice and caption rows move out of the Dock to the bottom of the canvas, so the Dock keeps only the input and actions.

### 3.3 Spacing

A 4 pt grid, with 2 and 6 for optical adjustments.

| Token | `sp0` | `sp2` | `sp4` | `sp6` | `sp8` | `sp12` | `sp16` | `sp20` | `sp24` | `sp32` | `sp40` | `sp48` | `sp64` |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| pt | 0 | 2 | 4 | 6 | 8 | 12 | 16 | 20 | 24 | 32 | 40 | 48 | 64 |

Standard uses:
- Screen margin: 16 on windows narrower than 400 pt, 20 at 400 pt and wider.
- Dock: 12 outer margin, 12 padding, 8 between rows.
- Cards: 12 padding (PostCard), 20 (ErrorCard).
- List rows: 16 horizontal, 12 vertical.
- Gaps: 32 between sections, 8 in stacks, 8 between icon and label (6 inside buttons), 12 between thumbnail and text.

### 3.4 Radii

| Token | pt | Used for |
|---|---|---|
| `r.xs` | 6 | Media badges, tags |
| `r.sm` | 10 | List thumbnails, grid tiles, organization avatars (40 pt) |
| `r.md` | 14 | Hero media, quote blocks, multi-media grid outline |
| `r.lg` | 20 | Toasts, Settings groups, DownloadCard, TransferPill |
| `r.inner` | 24 | First-level Dock children: input, notice rows (Dock 36 − padding 12 = 24, concentric) |
| `r.card` | 26 | PostCard and ErrorCard (26 − padding 12 = 14 = hero radius, concentric) |
| `r.sheet` | 28 | `sheetCornerRadius` |
| `r.dock` | 36 | The Dock |
| `r.pill` | 999 | Buttons, chips, checkboxes, discs |

On iOS, every rounded rectangle of 10 pt or more also gets `borderCurve: 'continuous'`.

### 3.5 Elevation

**Light** (New Architecture `boxShadow` strings, which render on both platforms):

| Token | Value | Used for |
|---|---|---|
| `e0` | none | Flat content |
| `e1` | `0px 1px 2px rgba(16,18,24,0.06), 0px 1px 1px rgba(16,18,24,0.04)` | Cards, Settings groups |
| `e2` | `0px 4px 12px rgba(16,18,24,0.10)` | Dock (solid fallback), TransferPill, toasts |
| `e3` | `0px 10px 30px rgba(16,18,24,0.14), 0px 2px 6px rgba(16,18,24,0.06)` | Custom menus, an item lifted during reordering (reserved) |

**Dark:** no shadows, since they disappear on near-black. Depth comes from surface steps (canvas `#0A0B0D` → surface `#141619` → elevated `#1C1F23`) plus a 1 pt `line.highlight` border on cards, the Dock and pills.

### 3.6 Materials: glass and blur

Material appears in exactly two places: the **Dock** and the **Player chrome buttons**. The tab bar is native and the system styles it.

| Condition | Dock | Player buttons |
|---|---|---|
| iOS 26+ (`isLiquidGlassAvailable()`) | `GlassView glassEffectStyle="regular"`, `isInteractive={false}` | `GlassView glassEffectStyle="regular" isInteractive`, 44 pt circles, grouped in `GlassContainer spacing={8}` |
| iOS 16.4–18 | `BlurView tint="systemThickMaterial" intensity={100}` with a 1 pt `line.border` at 50% opacity, plus `e2` in light mode | `BlurView tint="systemChromeMaterialDark" intensity={80}` |
| Android (all versions) | No blur. Solid `bg.surface`, 1 pt `line.border` (light) or `line.highlight` (dark), `e2` in light mode | Solid `player.buttonBg` |
| iOS Reduce Transparency or Increase Contrast | Solid fallback as on Android | Solid `player.buttonBg` |

Rules:
- **No glass on glass.** Nothing inside the Dock is a `GlassView`. The input and buttons are solid.
- **Never animate the opacity** of a `GlassView` or any of its parents (iOS 26 renders that incorrectly). To show or hide glass, animate `glassEffectStyle` to `'none'` using its `{ style, animate: true, animationDuration }` form, or animate a sibling.
- **Legibility:** the canvas lays out *above* the Dock instead of scrolling under it, so in practice the glass shows the plain canvas color. The one text that sits directly on the material, the caption row, uses `text.secondary` (≥ 6:1 on both materials over canvas). If the keyboard pushes the Dock over media, the caption gets a `bg.surface` backing at 72% opacity.
- Toasts and banners are always solid `bg.inverse`, never glass.

### 3.7 Iconography

| Size | Stroke | Used for |
|---|---|---|
| 12 | 2.25 | Inside media badges (`image`, filled `play`) |
| 16 | 2 | Inline in captions, meta, toasts, pills |
| 20 | 2 | Buttons, input, rows, notices, menus |
| 24 | 2 | Icon buttons, headers, Player chrome |
| 28 | 1.75 | Error discs |
| 40 | 1.5 | Empty states, onboarding steps |

- `absoluteStrokeWidth={false}`. Icon color always comes from the text token of its context. Icons are never decorative color.
- **Optical alignment:** icons inside buttons center on the label's x-height. Filled `play` glyphs shift 1 pt right.
- **Filled glyphs:** media badges use lucide `play` with `fill="#FFFFFF"` and `strokeWidth={0}`. Everything else is outline.

| Usage | lucide name |
|---|---|
| Input, idle | `link` |
| Input, detected | `circle-check` |
| Input, near-miss (not a post, other site) | `link-2-off` |
| Clear input / cancel / dismiss / close | `x` |
| Paste (Android button) and clipboard notice | `clipboard-paste`, `clipboard` |
| Find post | `search` |
| Save | `arrow-down-to-line` |
| Play / pause | `play`, `pause` |
| Share | `share` (iOS), `share-2` (Android) |
| Open in X (browser) | `arrow-up-right` |
| Copy link / copy text | `link`, `copy` |
| Save to Photos again | `image-down` |
| Delete / remove file | `trash-2`, `file-x-2` |
| Details | `info` |
| Retry | `rotate-ccw` |
| More | `ellipsis` |
| Quoted source chip | `quote` |
| Stats | `heart`, `message-circle`, `repeat-2`, `eye` |
| Verification badge | `badge-check` (filled with the badge color, check in white) |
| Sensitive cover | `eye-off` |
| Unavailable tile | `image-off` |
| Waiting | `clock` |
| Spinner | `loader-circle` (rotating) |
| Offline / back online | `wifi-off`, `wifi` |
| File removed, download again | `cloud-download` |
| Library view: list / grid | `list`, `layout-grid` |
| Select mode | `list-checks` |
| Help | `circle-help` |
| Privacy line | `shield-check` |
| Settings rows | `gauge` (quality), `image-down` (save to Photos), `archive` (keep copy), `zap` (auto-save), `clipboard` (suggestions), `vibrate` (haptics), `sun-moon` (appearance), `hard-drive` (storage), `file-x-2` (clear files), `history` (clear history), `info` (version), `sparkles` (what's new), `circle-help` (how to save), `code-xml` (source code), `shield-check` (privacy), `scroll-text` (licenses) |
| Error icons | See §8 |

### 3.8 Layout grid

- **Base grid** 4 pt. **Touch targets** at least 44 × 44 on iOS and 48 × 48 on Android. Visuals may be smaller when `hitSlop` makes up the difference.
- **Content max width 560**, centered on tablets and wide windows. The canvas color still fills edge to edge. The Dock is `min(windowWidth − 24, 560)` wide, and toasts and sheet content cap at 560.
- **Save screen, top to bottom** (reference phone 393 × 852): safe area 59 → header 44 → canvas (flex) → 8 → Dock (162 stable, 214 with a notice row) → 12 → tab bar (49 + 34). The canvas is about 484 pt tall.
- **Canvas alignment:** `contentContainerStyle={{ flexGrow: 1, justifyContent: 'flex-end' }}`, so content hugs the Dock (thumb zone) when it's shorter than the viewport and scrolls from the top when it's taller.
- **Library grid:** 3 columns below 520 pt of content width and 4 at 520 or more, with 2 pt gaps, edge to edge inside the 560 column.
- **Layers:** canvas 0; TransferPill and OfflineBanner 10 (in flow at the top of the canvas, not floating); Dock 20; toast 30; native modals above everything.
- **Orientation:** portrait only on phones (`app.config` `orientation: 'portrait'`). If tablets are enabled later, landscape keeps the same 560 column.

---

## 4. Motion system

### 4.1 Principles

1. **Motion confirms. It never delays.** No animation blocks input. Taps during a transition are accepted, and springs pick up from their current velocity.
2. **One hero motion at a time.** While the Fill is running, nothing else on the Save screen moves except content the user is touching.
3. **The UI thread only.** Every animation runs as a Reanimated shared value or layout animation, never as per-frame `setState`.
4. **Information motion survives Reduce Motion.** Progress, countdowns and draining Undo lines keep animating. Decorative motion (springs, sheen, shimmer, pops) is replaced (§4.5).

### 4.2 Tokens

**Durations (ms), `motion.dur`:**

| Token | ms | Used for |
|---|---|---|
| `press` | 90 | Label fade-outs, press feedback |
| `micro` | 120 | Cross-fades out, icon swaps |
| `fast` | 160 | Fades in, focus ring, small entrances |
| `base` | 220 | Card entrances, color changes, retractions |
| `slow` | 320 | Large layout changes without springs, scroll-to-item |
| `done` | 860 | Total Fill → done choreography (budget ≤ 900) |
| `shimmer` | 1200 | Skeleton highlight cycle |
| `sheen` | 1600 (+ 400 pause) | Fill sheen cycle |
| `spark` | 1200 | Spark opacity cycle |
| `tween` | 130 | Progress value tween (linear) |
| `toast` | 5000 / 8000 / 10000 / 2500 | Undo bar: default / bulk / screen reader on / no-action toast |
| `backOnline` | 1500 | "Back online" hold |

**Easings, `motion.ease`** (Reanimated `Easing.bezier`; also usable as CSS `cubicBezier`):

| Token | Curve | Used for |
|---|---|---|
| `standard` | `bezier(0.2, 0, 0, 1)` | Color and size changes in place |
| `enter` | `bezier(0.05, 0.7, 0.1, 1)` | Things appearing |
| `exit` | `bezier(0.3, 0, 0.8, 0.15)` | Things leaving |
| `inOut` | `bezier(0.45, 0, 0.55, 1)` | Loops (sheen, highlight flash) |
| `linear` | `Easing.linear` | Progress, countdowns, shimmer, spinners |

**Springs, `motion.spring`** (mass is always set to 1 explicitly, because Reanimated 4's defaults differ). Overshoot and settle times are simulated to within 1% of the target.

| Token | `stiffness` | `damping` | `mass` | ζ | Overshoot | Settles | Used for |
|---|---|---|---|---|---|---|---|
| `press` | 700 | 38 | 1 | 0.72 | 3.7% | ~246 ms | Press-in/out scale |
| `snappy` | 600 | 44 | 1 | 0.90 | ~0.1% | ~210 ms | Capsule width morphs, buttons entering, toast entering |
| `smooth` | 380 | 38 | 1 | 0.97 | 0% | ~323 ms | Heights, notice rows, card translate, list reflow |
| `pop` | 500 | 26 | 1 | 0.58 | 10.5% | ~365 ms | Check disc, detected icon, error icon, checkbox |
| `gentle` | 240 | 30 | 1 | 0.97 | 0% | ~400 ms | Player spring-back, photo zoom |

Usage: `withSpring(to, { ...motion.spring.snappy, reduceMotion: ReduceMotion.System })`. Layout reflow: `LinearTransition.springify().stiffness(380).damping(38).mass(1)`.

Press feedback: iOS scales to 0.97 on press-in with the `press` spring and changes the background to its `pressed` token. Android uses the ripple and the pressed background, with no scale, as Material expects.

### 4.3 Choreography

Times are offsets in ms from the triggering event.

#### App launch (cold)

| t | What happens |
|---|---|
| 0 | The native splash (glyph on `bg.canvas`) stays up while settings and Library hydrate. The existing layout caps this at 2500 ms; it's normally under 300 ms. |
| first layout | `SplashScreen.hide()` runs after the Save screen's first `onLayout`. iOS fades for 250 ms (`setOptions({ fade: true, duration: 250 })`); Android 12+ uses the system exit. |
| first frame | Fully laid out: header, recents (thumbnails from the memory and disk cache), Dock. No spinners and no entrance animation. Speed beats flourish. |
| as loaded | Thumbnails that missed the cache fade in over 150 ms (expo-image `transition`); cache hits appear instantly. |
| hide + 250 | iOS clipboard suggestion: the notice row expands (height 0 → 44, `smooth`), content fades in (160, delay 60). Android with a fresh copied link: the canvas goes straight to `resolving` (below). |

**Cold launch from a share:** `+native-intent` rewrites the URL before the first render, so the first frame is already `Save.resolving` with the skeleton in place. There's never an idle flash.

**Warm foreground:** on AppState `active`, check the clipboard again. The suggestion appears without the 250 ms delay. If the screen is in `done` (≥ 2 s old) and there's a new link, the canvas cross-fades (220) to the new state.

#### Input focus and keyboard

| t | What happens |
|---|---|
| 0 | Input outline goes from 0 to 1.5 pt `accent.fill` (`fast`, `standard`). Caret color `accent.fill` (light ink, dark volt). |
| 0 | The Dock rides the keyboard frame-for-frame (react-native-keyboard-controller `KeyboardStickyView` with `offset={{ closed: 0, opened: tabBarInset }}`; fallback in §14.2). The bottom of the Dock sits 8 pt above the keyboard. |
| 0 | The Dock's notice row collapses if it's a suggestion (it would compete with the keyboard). |
| blur | Reverse. The outline fades out over 160 ms. |

#### Link detected

Triggered by a paste, a share, a copied link on Android, or a valid typed link.

| t | Element | Change |
|---|---|---|
| 0 | Input leading icon | `link` → `circle-check` (`status.success`): cross-fade 120 and scale 0.6 → 1 (`pop`) |
| 0 | Caption | "Looks like an X post": fade in plus 4 pt rise (`fast`, `enter`) |
| 0 | Haptic | `detected` |
| ≤ 16 | State | Paste, share or copied link → `resolving` within the same frame. Typed text waits for Find or Go. |

#### Resolving to ready

| t | Element | Change |
|---|---|---|
| 0 | Canvas content (recents or onboarding) | Fades out (120, `exit`) |
| 60 | Skeleton (PostCard shape, 16:9 hero) | Fades in (160, `enter`). Visible before 100 ms. |
| 0 | Primary | Label cross-fades to "Finding post…" with a spinner (120 / 160). Width unchanged (full). |
| 3000 | Caption | "Still looking…" (cross-fade 160) |
| 7000 | Caption and skeleton | Caption: "Slow connection. Still trying…". A footnote fades into the skeleton: "This is taking longer than usual. Your connection might be slow." |
| ready R | Skeleton → PostCard | Skeleton out (120), card in (220, `enter`). The hero container's height animates from 16:9 to its real height (`LinearTransition`, `smooth`). Images fade in over 150 ms as they decode. |
| R | Primary | "Finding post…" → "Save video · 24 MB" (out 120 / in 160). The capsule narrows from full width to make room for the quality chip (`snappy`). |
| R + 40 | Quality chip | Scales 0.6 → 1 and fades in (`snappy`) |
| R | Haptic | `select` |
| R | Screen reader | Announces "Post ready. {author}. Save video, 24 megabytes." |

All multi-media tiles appear together, without a stagger, so the decision isn't delayed.

#### The Fill: ready → downloading → saving → done (signature moment 2)

**Phase A: start.** T0 is `onPress` of Save.

| t | Element | Change |
|---|---|---|
| T0 | Haptic | `start` |
| T0 | Capsule | Scale returns 0.97 → 1 (`press`; the scale-down began on press-in) |
| T0 | Label "Save video · 24 MB" | Fades out (90) |
| T0 | Capsule background | `accent.fill` → `progress.track` (220, `standard`) |
| T0 | Fill layer | Appears as a 56 pt seed at the left end (opacity 0 → 1, 120). Width = `max(56, p × W)`, so the leading edge is always a perfect semicircle. |
| T0 | Quality chip → cancel × | Chip scales 1 → 0.6 and fades (90). × scales 0.6 → 1 and fades in (`snappy`, delay 60). Same 56 pt slot, so the thumb finds Cancel where Quality was. |
| T0 + 90 | Progress labels | "0%" (left) and "Starting…" (right) fade in (120) |
| first bytes | Right label | "Starting…" → "0.4 of 31.0 MB" (cross-fade 120) |
| every update (~120 ms) | Fill width | `withTiming(target, { duration: 130, easing: linear })`. Never moves backwards during a run. |
| T0 + 400 | Sheen | Loops: a 72 pt band (white 0 → 22% → 0 on ink; white 0 → 35% → 0 on volt) travels from −72 to W over 1600 ms (`inOut`), pauses 400, repeats. Clipped to the fill. |
| continuous | Spark | A 6 pt dot inset 10 pt from the fill's leading edge, vertically centered, glow `0 0 10px 2px rgba(200,240,49,0.55)`. Opacity 0.7 to 1 and back, 1200 ms cycle. |
| ETA stable ≥ 1.5 s | Caption | "2.1 MB/s · 9 s left". Text swaps with no animation; tabular digits don't jitter. |

**Label inversion:** two identical label layers. The base layer uses `progress.label` and sits on the track. The top layer uses `progress.labelOnFill` inside a view clipped to the fill's width (`overflow: 'hidden'`, same animated width). Wherever the fill passes, the text flips color exactly at the edge.

**Phase B: saving.** S is when the last byte arrives.

| t | Element | Change |
|---|---|---|
| S | Fill | To 100% (130, linear) |
| S | Labels | Percentage and bytes fade out (90). "Saving to Photos…" (Android "Saving to Gallery…") fades in centered (120, delay 60). |
| S | Cancel × | Fades to 0.4 opacity and becomes disabled. A save in progress can't be canceled. |
| S | Caption | "31.0 MB downloaded" |
| S … | Sheen | Continues. The saving beat lasts at least 350 ms, even if Photos finishes sooner. |

**Phase C: done.** D = max(save finished, S + 350).

| t | Element | Change |
|---|---|---|
| D | Label, sheen, spark | Fade out (80) |
| D | Cancel × | Scales to 0.6 and fades out (120, `exit`) |
| D | Capsule | Collapses from W to a 56 pt disc around its own center (`snappy`, ~210 ms), staying `accent.fill` |
| D + 140 | Check | 24 pt path, stroke 3, round caps, draws from 0 to 1 (220, `enter`). Light: volt check on ink. Dark: ink check on volt. |
| D + 180 | Haptic | `success` |
| D + 180 | Disc | Pops: scale 1 → 1.12 → 1 (`pop`) |
| D + 180 | Screen reader | Announces "Saved to Photos" |
| D + 200 | Hero | "Saved" badge appears at top-left (fade 160, scale 0.8 → 1 `pop`) |
| D + 200 | Notice row | Success notice expands above the input (height 0 → 44 `smooth`; content fades in 160, delay 60) |
| D + 520 | Check | Fades out (120) |
| D + 520 | Disc → capsule | Width 56 → W − 128, left edge travelling back to the Dock's padding (`snappy`) |
| D + 600 | Label | "Save another" fades in (120, `enter`) |
| D + 620 | Play button | Scales 0.6 → 1 and fades in (`snappy`) |
| D + 660 | Share button | Same |
| D + 860 | — | Settled. Under the 900 ms budget. |

**Batches** use the same three phases. The Fill's right label reads "2 of 4 saved" and the caption reads "54.2 of 118 MB · 3.1 MB/s · 21 s left". At T0, 36 pt progress rings fade in (160) on every selected tile. When a tile finishes, its ring turns into a check (160 draw, `pop`) with no haptic; only the batch's end gets the success haptic.

#### Cancel and Undo

| t | Element | Change |
|---|---|---|
| C | Haptic | `tap` |
| C | Fill | Width → 0 (220, `exit`), then the seed fades (90) |
| C | Labels | Fade out (90) |
| C | Cancel × → quality chip | Reverse of the swap above |
| C + 120 | Capsule background | `progress.track` → `accent.fill` (220) |
| C + 200 | Label | "Save video · 24 MB" fades in (160) |
| C | Toast | "Download canceled" plus **Undo** enters (below). Undo restarts the download with the `start` haptic and runs Phase A again. |

#### Errors appearing and recovering

**Resolve error.** E is when the error arrives.

| t | Element | Change |
|---|---|---|
| E | Skeleton | Fades out (120) |
| E + 60 | ErrorCard | Opacity 0 → 1 (220, `enter`) and translateY 12 → 0 (`smooth`) |
| E + 120 | Icon disc | Scale 0.6 → 1 (`pop`) |
| E + 60 | Haptic | `warning` or `error` (§5, §8) |
| E | Primary | Spinner and label cross-fade to the error's action (120 / 160). Width stays full. |
| E + 200 | Screen reader | Announces "{title}. {body}" |
| countdown | Rate limit | The ring around the icon disc drains linearly over the remaining time. "Retry now · 0:24" updates every second with no animation. |

**Recovery:** tapping the primary (Retry) fades the ErrorCard out (120), fades the skeleton in (160, delay 60) and sets the primary to "Finding post…".

**Transfer error.** F is when the failure arrives.

| t | Element | Change |
|---|---|---|
| F | Fill | Color → `progress.frozen` (220, `standard`). Sheen and spark fade out (120). Left label "Stopped at 42%". |
| F | Notice row | Danger or warning notice expands above the input (height 0 → 56 `smooth`, fade 160) |
| F | Haptic | `error`, or `warning` for offline and permission problems |
| F + 700 | Fill → primary | After 700 ms showing where it stopped, the frozen bar cross-fades (160) into the error's primary button ("Retry", "Manage storage", "Open Settings", "Share instead"). The side slot changes from Cancel to dismiss ×. |

**Offline mid-download** is a pause, not a failure. The fill freezes in `progress.frozen` and stays a progress bar. The caption reads "Waiting for connection…" and the notice reads "You're offline · Download resumes when you're back". On reconnect the fill returns to `accent.fill` (220) and continues, with no haptic.

#### Sheets

Presentation and dismissal are native (formSheet). Content inside a sheet has no entrance animation of its own, so it never animates twice. Quality rows are ready on the first frame.

#### List insert, delete, select (Library and recents)

| Event | Motion |
|---|---|
| New save inserted at the top | `FadeIn.duration(220)` with the `enter` easing. Siblings use `LinearTransition` (`smooth` spring). |
| Arriving from the "Saved to Photos ›" notice | The list scrolls the item into view (animated, ~320 ms). Then its background flashes `accent.soft` → transparent over 1200 ms (`inOut`), starting 300 ms after render. |
| Delete (menu, toolbar or swipe commit) | `FadeOut.duration(140)`. Siblings close the gap with `LinearTransition` (`smooth`). |
| Undo delete | The row returns at its original index with `FadeIn.duration(220)`. |
| Swipe | The row follows the finger 1:1. A 72 pt Delete action is revealed. Crossing −96 pt (either direction) fires the `select` haptic. Releasing beyond 50% of the row width commits: the row slides out (−width, 180, `exit`), then collapses. Releasing under 50% with ≥ 72 pt revealed snaps open (`snappy`); otherwise it snaps closed. |
| Enter select mode | Checkboxes slide in (translateX −36 → 0, opacity, `snappy`), row content shifts with `LinearTransition` (`snappy`), and the `select` haptic fires. Leaving reverses it. |
| Re-download finished | Ring → check (160 draw) → the normal row cross-fades back (160) after 600 ms, with the `success` haptic. |

#### Toast / Undo bar (signature moment 3)

| Event | Motion |
|---|---|
| Enter | translateY 24 → 0 (`snappy`), opacity 0 → 1 (160) |
| Countdown | A 2 pt line drains right to left (width 100% → 0, linear) over the toast's duration |
| Touch (press and hold) or screen-reader focus | Countdown pauses, then resumes from where it was |
| Undo | `tap` haptic. Content cross-fades (120) to "Restored", which holds 1200 ms with no line, then exits |
| Exit | Opacity → 0 (160, `exit`), translateY 0 → 12. Swiping down or sideways also dismisses and commits. |
| Replaced by a new toast | The old one exits (120) while the new one enters. The old action commits. |

#### Offline banner and TransferPill

| Element | Motion |
|---|---|
| OfflineBanner enter | translateY −8 → 0 and fade (160, `enter`). Content below shifts with `LinearTransition` (`smooth`). |
| Back online | Content cross-fades (120) to `wifi` + "Back online", holds 1500, then exits (fade and −8, 160, `exit`). |
| TransferPill enter | `FadeIn` (160) and scale 0.96 → 1 (`snappy`) |
| TransferPill progress | The ring uses the same 130 ms tween as the Fill |
| TransferPill done | Ring → check (160 draw). Label "Saved 2 items" holds 2500 ms, then `FadeOut` (160) and the content below reflows. |

#### Player

| Event | Motion |
|---|---|
| Open | Native modal with `animation: 'fade'`. The thumbnail poster is visible on the first frame. Chrome fades in (160). The video's first frame cross-fades over the poster (150) when the player reports `readyToPlay`. |
| Chrome visibility | Auto-hides 3 s into playback (fade 220). A tap toggles it (160). Chrome stays visible while paused, while scrubbing and while a screen reader is running. |
| Swipe down to dismiss | translateY follows the finger. Scale = 1 − min(0.12, dy / 1500). Background opacity = 1 − min(0.6, dy / 400). Release with dy > 140 or velocityY > 900: continue down (200, `exit`) and call `router.back()`. Otherwise spring back (`gentle`). |
| Scrub | The thumb grows from 14 to 22 pt (`snappy`). Time labels update live. `select` haptic on start. |
| Photo zoom | Pinch 1–4×. Double-tap toggles between 1× and 2.5× around the tap point (`gentle`). Snapping back from out of bounds uses `gentle`. |
| Sibling paging | Native horizontal paging (`pagingEnabled`). The counter "2 of 4" cross-fades (120). |

### 4.4 Choreography rules

- Haptics and screen-reader announcements are scheduled from worklets with `scheduleOnRN` (from `react-native-worklets`; Reanimated's `runOnJS` also works) at the exact offsets above.
- Any new state cancels the running choreography (`cancelAnimation`) and starts its own from current values. Nothing waits for a previous animation to finish.
- Opacity is never animated on a `GlassView` or its parents (§3.6).
- Text content is swapped by cross-fading two absolutely positioned layers, never by animating font size.

### 4.5 Reduce Motion

Detected with Reanimated's `useReducedMotion()`. Layout-animation builders also get `.reduceMotion(ReduceMotion.System)`.

| Motion | Default | With Reduce Motion |
|---|---|---|
| Press feedback | Scale 0.97 | Background color change only |
| Detected icon | Pop | Cross-fade 150 |
| Skeleton | Shimmer sweep | Static `skeleton.base` |
| Hero height change | Spring | Instant; content cross-fades 150 |
| Capsule width morphs (ready, Fill, done) | Springs | Instant layout; labels cross-fade 150 |
| Fill progress, countdown lines, rate-limit ring | Animated | **Kept** (they carry information) |
| Sheen, spark pulse, spinner | On | Sheen off, spark static, spinner becomes a static `loader-circle` plus the text |
| Done choreography | Collapse, draw, pop, expand | 150 ms cross-fade from the Fill to the done layout. The check is shown without drawing. The haptic is kept. |
| ErrorCard enter | Translate and fade | Fade 150 |
| List insert and delete | Fade and spring reflow | Fade 150, instant reflow |
| Toast enter and exit | Translate and fade | Fade 150 |
| Player swipe-down | Translate and scale | Translate only. The × button is always available. |
| Tabs, sheets, modals | Native | Native (the system already handles it) |

---

## 5. Haptics map

Haptics go through `src/core/haptics.ts`, which already defines this vocabulary and respects the in-app Haptics setting. The table says which word each event uses.

| Word | iOS | Android |
|---|---|---|
| `tap` | `impactAsync(ImpactFeedbackStyle.Light)` | `performAndroidHapticsAsync(AndroidHaptics.Virtual_Key)` |
| `select` | `selectionAsync()` | `AndroidHaptics.Segment_Tick` |
| `toggle` | `selectionAsync()` | `AndroidHaptics.Toggle_On` (switching on) / `Toggle_Off` (switching off). Off needs a one-line addition to the core. |
| `detected` | `impactAsync(ImpactFeedbackStyle.Soft)` | `AndroidHaptics.Clock_Tick` |
| `start` | `impactAsync(ImpactFeedbackStyle.Medium)` | `AndroidHaptics.Context_Click` |
| `success` | `notificationAsync(NotificationFeedbackType.Success)` | `AndroidHaptics.Confirm` |
| `warning` | `notificationAsync(NotificationFeedbackType.Warning)` | `AndroidHaptics.Long_Press` |
| `error` | `notificationAsync(NotificationFeedbackType.Error)` | `AndroidHaptics.Reject` |

| Event | Haptic | When exactly |
|---|---|---|
| Link recognized (paste, share, copied link, valid typed link on Find) | `detected` | When parsing succeeds, before resolving starts |
| Post ready (preview on screen) | `select` | When the card cross-fade starts |
| Save tapped, quality row picked, Undo of a cancel, auto-save starts | `start` | On `onPress`, or when auto-save begins |
| Single save or whole batch done | `success` | D + 180 in the Fill choreography |
| Re-download in Library done, save-again done | `success` | When it completes |
| Batch finished with failures (partial) | `warning` | When the partial notice appears |
| `unavailable`, `no_media`, pasted or shared `unsupported_x_link` / `not_x_link` | `warning` | When the card or notice appears |
| `rate_limited`, `offline`, `network`, `permission_denied` | `warning` | When the card or notice appears |
| `not_found`, `x_changed`, `download_failed`, `storage_full`, `save_failed`, `unknown` | `error` | When the card or notice appears |
| Find or Go pressed with invalid text | `warning` | With the input shake |
| Media tile toggled, quality chip opened, segmented control or filter changed, scrub started, photo zoom snapped | `select` | On change |
| Swipe-to-delete crosses its threshold (either direction) | `select` | At the crossing |
| Enter or leave select mode | `select` | On change |
| Auto-retry succeeded (rate limit expired, connection back) | `select` | When the post becomes ready |
| Cancel, Undo, dismiss a suggestion, copy link, copy text, play or pause, Android Paste button, delete, clear files, clear history | `tap` | On `onPress` |
| Switch flipped | `toggle` | On change |

**No haptics** for: typing, live near-miss hints while typing, the saving beat, progress milestones, toasts appearing on their own, scrolling, tab switches, sheet presentation (native) and native context menus (the system handles those).

Rules:
- Haptics fire when something commits (`onPress`, state change), never on press-in. The one exception is long-press thresholds, which the system handles.
- At most one haptic per 120 ms. When two collide, the higher priority wins: `error` > `warning` > `success` > `start` > `detected` > `select` > `toggle` > `tap`.
- Turning off "Haptics" in Settings silences all of them. The OS's own vibration settings still apply on top.
- No haptics while the app is in the background, for example when a transfer finishes after the user has left.

---

## 6. Components

Each component lists anatomy, dimensions, states and accessibility. Unless a different value is given, pressed backgrounds use `bg.pressed`, focus uses a 2 pt `focus.ring` with a 2 pt gap, and disabled controls use `bg.disabled` / `text.disabled` (opacity 0.38 for bare icons).

### 6.1 SaveDock

The Save screen's control center. It lives in `src/components/save-dock/`.

```
╭─ Dock: r36, padding 12, gap 8, material (§3.6) ─────────────╮
│ ╭ NoticeRow (optional, min 44) ─────────────────────────╮ │
│ │ {clipboard} You copied a link · Tap Paste          {x} │ │
│ ╰────────────────────────────────────────────────────────╯ │
│ ╭ SmartInput 48 ──────────────────────────────────────────╮ │
│ │ {link}  Paste an X link                                │ │
│ ╰────────────────────────────────────────────────────────╯ │
│  Caption 18: Copy a post's link in X, then tap Paste       │
│ ╭ Primary (flex, 56) ───────────────────────╮ ╭ Side 56 ╮ │
│ │           {arrow-down-to-line} Save video │ │  1080p  │ │
│ ╰───────────────────────────────────────────╯ ╰─────────╯ │
╰────────────────────────────────────────────────────────────╯
```

- **Width:** `min(windowWidth − 24, 560)`, centered. Inner width on the reference phone: 393 − 24 − 24 = 345.
- **Stable height:** 162 without a notice (12 + 48 + 8 + 18 + 8 + 56 + 12), 214 with one. The caption row always reserves its 18 pt, so the Dock doesn't jump when hints come and go. When a notice row appears, the Dock grows upward (`LinearTransition`, `smooth`).
- **Action row:** the primary takes the remaining width. Each side button is 56 × 56 with an 8 pt gap. Primary widths on the reference phone: 345 (no side buttons), 281 (one), 217 (two).
- **Position:** 12 pt above the tab bar (bottom safe area from the experimental `SafeAreaView`). With the keyboard open, 8 pt above the keyboard.
- **Accessibility:** container `accessibilityRole="toolbar"`, label "Save controls". Focus order: notice → input → caption (only when it carries a hint or an error) → primary → side buttons. iOS `onMagicTap` (two-finger double-tap) runs the current primary action from anywhere on the Save screen.

**Dock contents per state.** This table is the contract for the Save screen.

| State | Notice row | Input | Caption | Primary | Side slot |
|---|---|---|---|---|---|
| `idle` iOS, a URL is on the clipboard and wasn't dismissed | Suggestion: "You copied a link · Tap Paste", × | Empty, placeholder "Paste an X link" | "Copy a post's link in X, then tap Paste" | System Paste control (`ClipboardPasteButton`) | — |
| `idle` iOS, otherwise | — | Same | Same | System Paste control. iOS disables it when nothing can be pasted. | — |
| `idle` Android | — | Same | "Copy a post's link in X, then tap Paste link" | `clipboard-paste` **Paste link** | — |
| `typing` | — | Focused, outlined, clear × | Live hint: detected, near-miss, or the idle hint | `search` **Find post** (disabled while empty) | — |
| `resolving` | Android copied link: "From your clipboard", × | Normalized link, leading check, × cancels | "Finding post…" → 3 s "Still looking…" → 7 s "Slow connection. Still trying…" | Loading: "Finding post…" (or "Opening link…" for t.co) | — |
| `ready.single` video | Kept from `resolving` | Same | "Best quality · Saves to Photos", or "Video from @nasa's quoted post" | `arrow-down-to-line` **Save video** · 24 MB | QualityChip "1080p" |
| `ready.single` GIF | Same | Same | "Saves to Photos as a looping video" | **Save GIF** · 3.1 MB | — |
| `ready.single` photo | Same | Same | "Full size · Saves to Photos" | **Save photo** | — |
| `ready.multi` | Same | Same | "4 of 4 selected · ~118 MB" | **Save 4 videos** · ~118 MB (label adapts, §10.3) | QualityChip "Best" (only if a video is selected) |
| `ready.multi`, nothing selected | Same | Same | "Tap items to choose what to save" | Disabled: **Select items to save** | QualityChip |
| `ready` with "Ask every time" | Same | Same | "Pick a quality to save" | **Choose quality** (opens the sheet) | — |
| `active.downloading` | — | Empty, placeholder "Paste the next link" | "2.1 MB/s · 9 s left" | The Fill (§6.15) | Cancel × |
| `active.saving` | — | Same | "31.0 MB downloaded" | Fill: "Saving to Photos…" | Cancel × at 0.4, disabled |
| `active`, offline | Warning: "You're offline · Download resumes when you're back" | Same | "Paused at 42%" | Fill, frozen | Cancel × |
| `done` | Success: "Saved to Photos · 24 MB ›" | Placeholder "Paste the next link" | iOS "In Photos › Recents"; Android "In Gallery › X Video" | **Save another** | Play, Share |
| `done`, no copy kept in Library | Success, without › | Same | Same | **Save another** | — |
| `done` after a share (Android) | Success | Same | Same | **Back to X** | Play, Share |
| `failedResolve` | — | Link, leading icon per §8 | Per §8 (e.g. "Retrying in 24 s") | The error's primary action (§8) | — |
| `failedTransfer` | Danger or warning notice (§8) | Same | Empty | The error's primary action | Dismiss × |
| `partial` | Warning: "Saved 3 of 4 · 1 couldn't download" | Same | Empty | **Retry 1 item** | Dismiss × (keeps the 3 saves, goes to `done`) |

On Android, "Photos" becomes "Gallery" in every string (§10).

### 6.2 SmartInput

- **Box:** height 48 (minimum; grows with font scale), radius 24, `bg.field`. Padding: 14 left, 6 right. The leading icon is 20 pt with a 10 pt gap before the text.
- **Text:** `body` 16/22 `text.primary`. Placeholder `text.tertiary`. Caret and selection color `accent.fill`.
- **Keyboard:** `keyboardType="url"`, `inputMode="url"`, `textContentType="URL"`, `autoCapitalize="none"`, `autoCorrect={false}`, `spellCheck={false}`, `returnKeyType="go"`, `enterKeyHint="go"`, `submitBehavior="blurAndSubmit"`.
- **Leading icon:** `link` (`text.tertiary`) while idle or typing; `circle-check` (`status.success`) once a post is detected; `link-2-off` (`status.warning`) for near-misses and other sites.
- **Trailing clear button:** visible whenever there's text. A 28 pt circle in `bg.pressed` with a 16 pt `x` in `text.secondary`, inside a 44 × 44 hit area. During `resolving` it also cancels the request.
- **Display while blurred:** once a post is detected, an overlay `Text` shows the normalized link (`x.com/nasa/status/1867…`) with `numberOfLines={1}` and `ellipsizeMode="middle"` (TextInput can't truncate in the middle). Focusing shows the real text again.

**States**

| State | Look |
|---|---|
| Default | `bg.field`, no outline |
| Focused | 1.5 pt `accent.fill` outline (`fast`) |
| Detected | Check icon pops (`pop`). Caption: "Looks like an X post" in `status.success` with a 16 pt `circle-check`. |
| Near-miss | `link-2-off` icon. Caption in `text.secondary` with a 16 pt `status.warning` icon (copy in §10.2). No haptic while typing. |
| Invalid after Find or Go | 1.5 pt `status.warning` outline. Shake: translateX 0 → −6 → 6 → −4 → 4 → 0 over 280 ms (none with Reduce Motion). `warning` haptic. Caption "Paste a link to a post on X". |
| Disabled | Never. The input always accepts a new link. |

**Behavior**
- Detection runs synchronously on every change (`parseInput` is pure and takes under 1 ms).
- **Paste heuristic:** a single change that adds 8 or more characters, or adds a newline, counts as a paste. A pasted post auto-resolves. Typed text waits for Find post or Go.
- Text from the system edit menu (long-press → Paste) is user-initiated, so iOS shows no paste alert.

**Accessibility:** label "X post link", hint "Paste or type a link to a post on X", value = the text. After a paste is detected, iOS announces "Looks like an X post" and Android uses a polite live region on the caption. The clear button is labeled "Clear link".

### 6.3 NoticeRow and ClipboardSuggestion

One row component with six variants. It sits at the top of the Dock.

- **Anatomy:** `[icon 20] [title (callout 600) / optional body (footnote, text.secondary)] [trailing]`.
- **Size:** minimum 44 (title only) or 56 (title and body). Radius 24, so it's concentric with the Dock. Padding: 14 left; 6 right when there's a × (14 otherwise). 10 pt gap between icon and text.
- **Trailing:** a 36 pt × `IconButton` (44 hit area), a 16 pt `chevron-right`, or nothing.

| Variant | Background | Icon | Example | Trailing |
|---|---|---|---|---|
| `suggestion` (iOS) | `accent.soft` | `clipboard`, `text.primary` | "You copied a link · Tap Paste" | × (dismiss; stays quiet until the clipboard changes) |
| `source` (Android) | `bg.field` | `clipboard`, `text.secondary` | "From your clipboard" | × "Not now": clears the post, returns to `idle`, remembers the link |
| `success` | `status.successContainer` | `circle-check`, `status.success` | "Saved to Photos · 24 MB" | › when a Library copy exists. The whole row opens Library with `highlight`. |
| `warning` | `status.warningContainer` | per §8, `status.warning` | "Saved 3 of 4" / "1 couldn't download" | — |
| `danger` | `status.dangerContainer` | per §8, `status.danger` | "Download stopped at 42%" / "The connection to X dropped." | — |
| `info` | `status.infoContainer` | `info`, `status.info` | "Auto-save is on for shared links" (first auto-save only) | × |

**Behavior:** appears with height 0 → measured (`smooth`) and content fading in (160, delay 60), and leaves in reverse (`exit`). Only one notice shows at a time; status notices outrank suggestions.

**Accessibility:** a tappable row is `accessibilityRole="button"` labeled with its title and body; otherwise it's text. State notices (success, warning, danger) use `accessibilityLiveRegion="polite"` on Android and an announcement on iOS. The × is its own button: "Dismiss suggestion" or "Not now".

**Why the iOS suggestion doesn't read the clipboard:** reading triggers the system paste alert. `hasUrlAsync()` only checks whether a URL is present, without the alert, and the system Paste control right below the notice does the reading with no alert. On Android the app reads the copied text, and if it's a fresh X post link it auto-resolves straight away. The `source` notice explains why a post appeared. Each copied link is offered once and never nags again (the core remembers 50 keys).

### 6.4 Buttons

| Size | Height | Horizontal padding | Label | Icon | Gap | Used in |
|---|---|---|---|---|---|---|
| L | 56 | 20 | `headline` 17/22 600 | 20 | 8 | The Dock |
| M | 48 | 18 | `callout` 15/20 600 | 20 | 8 | Sheets, empty states, crash screen, sensitive cover |
| S | 36 (44 hit area) | 14 | `subhead` 14/19 600 | 16 | 6 | Inline actions inside cards |

All are pills (`r.pill`). Width hugs content with a minimum of 120 (M) or 88 (S). In the Dock, the primary is flex.

| Variant | Background | Label | Pressed | Notes |
|---|---|---|---|---|
| Primary | `accent.fill` | `accent.on` | `accent.pressed`; iOS also scales to 0.97 (`press`) | One per screen region |
| Secondary | `bg.field` | `text.primary` | `bg.pressed` | Side actions, "Show" on the sensitive cover (on media: `rgba(255,255,255,0.18)` with a white label) |
| Tertiary (text) | none | `text.primary` 600 (inline links use `text.link`) | Opacity 0.6 | Minimum 44 × 44 hit area, optional trailing `chevron-right` or `arrow-up-right` 16 |
| Destructive | `status.danger` | `status.onDanger` | `status.dangerPressed` | Only "Delete" in the Details sheet. Elsewhere destructive actions are text rows in `status.danger`. |

**States:** default, pressed, focused (ring), disabled (`bg.disabled` / `text.disabled`, no press effect, `accessibilityState={{ disabled: true }}`), and loading. Loading replaces the icon with a rotating 20 pt `loader-circle` (800 ms per turn, linear), swaps in the loading label, keeps the width, ignores presses and sets `accessibilityState={{ busy: true }}`.

**Android ripple:** `android_ripple={{ color, foreground: true }}` with `rgba(255,255,255,0.16)` on `accent.fill` in light mode, `rgba(11,12,15,0.12)` on volt, and `rgba(11,12,15,0.10)` / `rgba(255,255,255,0.10)` on `bg.field`. No scale on Android.

**Accessibility:** `accessibilityRole="button"`. The label is the visible text plus anything only shown visually ("Save video, about 24 megabytes").

### 6.5 IconButton

| Size | Visual | Icon | Background | Used in |
|---|---|---|---|---|
| 56 | Circle | 24 | `bg.field` | Dock side buttons: Cancel, Play, Share, Dismiss |
| 44 | Bare | 24 | none (pressed: `bg.pressed` circle) | Headers, PostCard `•••`, toolbars |
| 36 | Circle | 20 | none | Notice dismiss (44 hit area through `hitSlop`) |
| 44 | Glass or disc | 22 | Material (§3.6) | Player chrome |

States: pressed (background or 0.6 opacity), disabled (0.38), toggled (icon swap, e.g. `volume-x` / `volume-2`), focused (ring). A label is required, with no tooltip. Android uses a borderless ripple (`radius` = size / 2).

### 6.6 QualityChip

- A 56 × 56 circle in `bg.field`. Text `numeric.m` 13/18 600 `text.primary`: "1080p", "720p", "2160p" (fits in ≤ 40 pt), or "Best" / "Saver" for batches. A data-saver choice shows an 8 pt `accent.text` dot above the text.
- Tap opens `/quality`. Long-pressing the primary Save button opens the same sheet.
- Hidden for GIFs, photos, "Ask every time" and during transfers. During a transfer its slot becomes Cancel.
- **Accessibility:** label "Quality: 1080p", hint "Opens quality options".

### 6.7 PostCard

```
╭─ r26, padding 12, bg.surface, e1 (dark: line.highlight) ─────────╮
│ (av 40)  NASA {badge-check}                             [•••] │ 40
│          @nasa · 2h                                            │
│                                                                │ 10
│ Liftoff! Watch the full launch from pad 39A, including the     │ postText 15/21,
│ booster landing at the end … more                              │ up to 3 lines
│                                                                │ 10
│ ( {quote} Video from @spacex's quoted post )                   │ 28, optional
│ ╭────────────────────────────────────────────────────────────╮ │
│ │                    MEDIA (hero or grid)                    │ │ r14
│ ╰────────────────────────────────────────────────────────────╯ │
│ {heart} 33.7K   {message-circle} 1.2K                          │ 18, optional
╰────────────────────────────────────────────────────────────────╯
```

- **Avatar:** 40 pt. A circle for people; `r.sm` (10) for organizations (`avatarShape: 'square'`). expo-image with a `bg.field` placeholder.
- **Name:** `name` 16/21 600, one line, followed by a 16 pt VerificationBadge (4 pt gap).
- **Handle and time:** `footnote` 13/18 `text.secondary`: "@nasa · 2h". Relative time: "now" (< 1 min), "5m", "2h" (< 24 h), "Mar 3" (this year), "Mar 3, 2024".
- **`•••`:** a 44 pt IconButton with `ellipsis` 20, using `MenuView` from `@expo/ui/community/menu`. Items: Open in X, Copy link, Copy text, Share link. iOS SF Symbols: `arrow.up.right.square`, `link`, `doc.on.doc`, `square.and.arrow.up`. Android menus get no icons (`@expo/material-symbols` isn't installed).
- **Reply line** (when `replyingTo` exists): `footnote` `text.tertiary` "Replying to @handle", above the text.
- **Text:** `postText`, `numberOfLines` 3 (6 at font scale ≥ 1.5), with an inline "more" in `text.primary` 600. Tapping expands it (`LinearTransition`, `smooth`). Mentions, hashtags, cashtags and links are colored `text.link` but aren't tappable: nothing should pull the user away from saving. If there's no text, the block and its gap disappear.
- **Quoted source chip:** height 28, radius 14, `bg.field`, `quote` 14 + "Video from @handle's quoted post" (`footnote` `text.secondary`). Shown when `mediaSource` is set.
- **Media:** MediaHero (one item) or MediaGrid (2–4).
- **Stats:** `numeric.m` in `text.tertiary` with 14 pt icons: `heart` likes, `message-circle` replies, then `repeat-2` reposts and `eye` views when present. 12 pt between items. The row is hidden when there are no stats, and wraps at font scale ≥ 1.5.
- **Small canvas** (under 360 pt tall): text truncates at 2 lines and the stats row hides.

**States:** skeleton (§6.23), ready, saved (hero badge), sensitive (§6.9), quoted.

**Accessibility:** header and text form one element: "{name}, verified account, at nasa, 2 hours ago. {text}". `•••` is "More options for this post". Media is focused separately (§6.9, §6.12). Stats: "33.7 thousand likes, 1.2 thousand replies".

### 6.8 VerificationBadge

- 16 pt lucide `badge-check`: the outline uses `fill` in the badge color, and the check is drawn in `#FFFFFF` (light) / `#0B0C0F` (dark).
- Colors: blue and legacy → `verified.blue`; business → `verified.business`; government → `verified.government`. These are our own colors and shape, not X's badge artwork.
- **Accessibility** (appended to the name): "verified account", "verified organization", "government account".

### 6.9 MediaHero (one item)

- **Width:** card width − 24 (337 on the reference phone).
- **Height:** natural = width / aspectRatio. Displayed = `clamp(natural, 190, heroMax)`, where `heroMax = clamp(canvasHeight − cardChromeHeight, 190, 420)`. The whole card fits the canvas without scrolling: on the reference phone the card chrome is about 175, so heroMax is 309.
- **Fit:** if natural fits between 190 and heroMax, `contentFit="cover"` shows the exact aspect ratio. Otherwise use `contentFit="contain"` over a backdrop: the same image with `blurRadius={24}`, scaled 1.2, under an `rgba(0,0,0,0.35)` overlay.
- **Image:** `thumbnail.large` (falls back to medium), `placeholder` = `thumbnail.small` with `placeholderContentFit="cover"`, `transition={{ duration: 150, effect: 'cross-dissolve' }}`, `cachePolicy="memory-disk"`, `priority="high"`, `recyclingKey={media.key}`.
- **Overlays** (all with `overlay.mediaGradient` behind):
  - Bottom-left, inset 10, type badge: height 22, radius 6, `overlay.mediaBadge`, padding 6. Video: filled `play` 12 + "1:54" (`numeric.s`). GIF: "GIF" (`micro`). Photo: no badge.
  - Top-left after a save: "Saved" badge, height 26, radius 13, `overlay.mediaBadge`, `circle-check` 14 in `#5FD37A` + "Saved" (`caption` 600, white).
- **Sensitive cover** (`post.sensitive`): the image with `blurRadius={40}` under an `rgba(11,12,15,0.55)` overlay. A centered column holds `eye-off` 24 (white), "Sensitive content" (`headline`, white), "X marked this post as sensitive" (`footnote`, white at 80%) and an S secondary-on-media button **Show**. Show fades the cover out (220). Saving works without revealing; the label stays "Save video".
- **Not interactive** apart from Show. There's no play glyph, because preview playback before saving is deliberately out of scope (saving takes seconds and Play is right there afterwards).
- **Accessibility:** `accessibilityRole="image"`, label "Video, 1 minute 54 seconds", "GIF" or "Photo". After saving, ", saved" is appended.

### 6.10 MediaGrid (2–4 items)

W = inner card width (337), g = 4. Tiles have radius `r.sm` 10, and the grid container clips to `r.md` 14 (so outer corners are 14 and inner corners 10).

| Count | Layout | Height |
|---|---|---|
| 2 | Two tiles side by side, each `(W − g) / 2` wide | `min(heroMax, tileWidth × (all portrait ? 1.25 : 1.0))` |
| 3 | Left tile `round((W − g) × 0.6)` wide at full height. Right column with 2 stacked tiles, each `(H − g) / 2` tall. | `H = min(heroMax, W × 0.75)` |
| 4 | 2 × 2 | `H = min(heroMax, W)`; each tile `(H − g) / 2` tall |

Order follows the post (index 1 at top-left, reading order). Tiles use `contentFit="cover"`. At font scale ≥ 1.5 the grid is replaced by a MediaList (§6.13).

### 6.11 MediaCarousel (Player siblings)

Shown in the Player when the opened item has siblings from the same post (`siblings=1`).
- A horizontal `FlatList` with `pagingEnabled`, one page per saved item. Only the visible page holds a `VideoView`; neighbors show their poster.
- Counter pill at top center: height 28, radius 14, `player.buttonBg`, `numeric.m` white: "2 of 4".
- Page dots (6 pt, 6 pt gap, white at 40% / 100%) sit 12 pt above the scrubber. Hidden with 6+ items, but posts have at most 4.
- **Accessibility:** the pager is `adjustable`. Swiping up or down moves pages, and each page change announces "Video 2 of 4".

### 6.12 MediaTile

Overlays, inset 8:
- **Checkbox** (top-right), 26 pt circle. Selected: `accent.fill` with a 2 pt `#FFFFFF` ring and a 14 pt `check` (stroke 3) in `accent.on`. Unselected: `rgba(11,12,15,0.30)` with a 2 pt `#FFFFFF` ring.
- **Type badge** (bottom-left), same as the hero's.

| State | Look | Interaction |
|---|---|---|
| Selected (default) | Checkbox filled | Tap anywhere on the tile toggles. `select` haptic. Checkbox `pop` 0.85 → 1. |
| Deselected | `overlay.tileVeil` on the image, empty checkbox | Tap toggles |
| Pressed | Scale 0.97 (iOS) or ripple (Android) | — |
| Unavailable | Veil, centered `image-off` 24 in `text.secondary` + "Unavailable" (`micro`), no checkbox | Not selectable |
| Queued | `overlay.transfer`, `clock` 16 in white at 70% | — |
| Downloading | `overlay.transfer`, 36 pt ProgressRing (white on `rgba(255,255,255,0.35)`), "42%" (`numeric.s`) inside | — |
| Saved | Ring → 28 pt `accent.fill` disc with check (`pop`), then the overlay fades after 600 ms | — |
| Failed | `overlay.transfer`, 28 pt `status.danger` disc with `rotate-ccw` 16 | Tap retries this item |

**Accessibility:** `accessibilityRole="checkbox"`, `accessibilityState={{ checked }}`, label "Video 2 of 4, 1 minute 54 seconds" ("GIF 3 of 4", "Photo 4 of 4"). Unavailable tiles say "Video 2 of 4, unavailable" and are `disabled`. During transfers the value is "42 percent" or "Saved".

### 6.13 MediaList (large text)

Replaces the MediaGrid at font scale ≥ 1.5 and in the Transfers sheet. Each row is at least 64 pt: a 56 pt thumbnail (r10) with its badge, the label "Video 1 · 1:54" (`callout` 600), the line "1080p · ~24 MB" (`numeric.m`, `text.secondary`) and a 26 pt checkbox at the trailing edge. The whole row toggles. Transfer states put a 20 pt ring at the trailing edge. Accessibility matches MediaTile.

### 6.14 QualityPicker (`/quality` sheet)

```
                 ───── (grabber, iOS)
 Quality                                   (title3 20/25)
 For this video · 1:54                     (footnote, text.secondary)

 1080p  [BEST]                       ~24 MB   {arrow-down-to-line}
 1920 × 1080 · 2.2 Mbps                                          60
 ────────────────────────────────────────────────────────────────
 720p                                ~12 MB   {arrow-down-to-line}
 1280 × 720 · 1.1 Mbps
 ────────────────────────────────────────────────────────────────
 480p  [DATA SAVER]                   ~6 MB   {arrow-down-to-line}
 ────────────────────────────────────────────────────────────────
 320p                                 ~3 MB   {arrow-down-to-line}

 Tap a quality to save it. Sizes are estimates.      (footnote, text.tertiary)
```

- **Sheet:** `bg.elevated`, padding 16, title row 56 (Android also gets a 44 pt close ×). Rows sit directly on the sheet with hairline separators inset 16. There's no group card, to keep it calm.
- **Rows:** at least 60 pt. Label `headline` (tabular). Tag: height 20, radius 6, horizontal padding 6, `micro`, `accent.soft` background, `accent.text` label ("BEST" on the first variant; "DATA SAVER" on the largest variant whose short side is ≤ 480). Size `numeric.m` `text.secondary` ("~" when estimated). Trailing `arrow-down-to-line` 20 `text.secondary`. Second line `caption` `text.tertiary`: "1920 × 1080 · 2.2 Mbps".
- **Picking a row saves.** The sheet closes and the Fill starts (`start` haptic). Changing quality to save it is one decision, so it takes one tap, not two.
- **Batches** (`scope=batch`): two rows, "Best available" ("Up to 1080p · ~118 MB") and "Data saver" ("480p or lower · ~31 MB"). Title "Quality for 3 videos".
- **Accessibility:** each row is a button: "1080p, best, about 24 megabytes. Saves in this quality."

### 6.15 Progress

#### The Fill (the Dock primary while active)

- **Layers, bottom to top:** track (56 pt pill, `progress.track`); base label layer (`progress.label`); fill (`accent.fill`, width `max(56, p × W)`, pill); clipped label layer (`progress.labelOnFill`, clipped to the fill width); sheen band (clipped to the fill); spark.
- **Label content:** "40%" on the left (`numeric.l`), "12.4 of 31.0 MB" on the right (`numeric.m`), horizontal padding 20. Batch right label: "2 of 4 saved". Saving: "Saving to Photos…" centered (`headline`). Frozen: "Stopped at 42%" or "Paused · 42%" on the left; the right label is hidden.
- **Motion:** §4.3, The Fill.
- **Accessibility:** `accessibilityRole="progressbar"`, label "Downloading video" (or "Saving 4 items"), `accessibilityValue={{ min: 0, max: 100, now: 40, text: '40 percent, 12.4 of 31.0 megabytes' }}`. Android: polite live region. iOS: announcements at 25, 50 and 75% and at done (§12).

#### ProgressBar (thin)

Height 4, radius 2, `progress.track` / `accent.fill`. Indeterminate: a 30% segment sweeps across (1200 ms, linear, looping; static at 30% with Reduce Motion). Used in DownloadCard, Library re-download rows and the Transfers sheet.

#### ProgressRing

SVG `Circle`s rotated −90°, `strokeLinecap="round"`, dash offset driven by `useAnimatedProps`.

| Size | Stroke | Track | Fill | Center |
|---|---|---|---|---|
| 20 | 2.5 | `progress.track` | `accent.fill` | — |
| 32 | 3 | `progress.track` | `accent.fill` | optional `numeric.s` |
| 36 (on media) | 3 | `rgba(255,255,255,0.35)` | `#FFFFFF` | "42%" (`numeric.s`, white) |
| 64 (rate-limit disc) | 3 | `status.warningContainer` | `status.warning` | the icon |

Indeterminate: a 25% arc rotating (900 ms per turn, linear). Done: the arc becomes a check (160 ms draw).

#### Number formats

See §9.4. Every number uses tabular figures.

### 6.16 DownloadCard (multi-item transfer)

Used in the Transfers sheet, and on the Save canvas for batches when font scale ≥ 1.5 or a screen reader is running (a linear structure reads better than a grid of rings).

```
╭─ r20, bg.surface, padding 12, e1 ───────────────────────────────╮
│ (av 24) @nasa · 4 items                              46%   [x] │ 24
│ ▓▓▓▓▓▓▓▓▓▓▓▓▓▓░░░░░░░░░░░░░░░░░░░░  (ProgressBar 4, gap 8)    │
│ [th 40] Video 1 · 1080p                        {check} Saved   │ 52
│ [th 40] Video 2 · 1080p                      12.4 of 31.0 MB   │ 52
│ [th 40] GIF                                     {clock} Waiting │ 52
│ [th 40] Photo                              Failed · [Retry]    │ 52
╰─────────────────────────────────────────────────────────────────╯
```

- **Header:** 24 pt avatar, "@nasa · 4 items" (`callout` 600), overall percentage (`numeric.m`, `text.secondary`), and in the Transfers sheet a 36 pt "Cancel all" ×.
- **Rows:** 52 pt. A 40 pt thumbnail (r8) carrying a 20 pt ring while downloading. Label `callout` 500. Status on the trailing edge (`numeric.m`):

| Row state | Trailing |
|---|---|
| Waiting | `clock` 14 + "Waiting" (`text.tertiary`) |
| Downloading | "12.4 of 31.0 MB" (`text.secondary`) |
| Saving | "Saving…" |
| Saved | `circle-check` 16 (`status.success`) + "Saved" |
| Failed | "Failed" (`status.danger`) + S tertiary **Retry** |
| Canceled | "Canceled" (`text.tertiary`) |
| Unavailable | "Unavailable" (`text.tertiary`) |

- **Accessibility:** the header reads "Saving 4 items from at nasa, 46 percent". Rows read "Video 2, 12.4 of 31 megabytes". Each Retry button is labeled "Retry photo 4".

### 6.17 SuccessState

The `done` composite, made of pieces specified elsewhere:
- **Dock:** success notice, caption pointing to where the file is, **Save another** plus Play and Share (§6.1). Choreography in §4.3.
- **Hero:** "Saved" badge. **Multi:** each saved tile's checkbox turns into a 20 pt `accent.fill` check disc. Failed tiles keep their retry disc.
- **First save that came from a share, once ever:** a line under the PostCard on the canvas: `shield-check` 16 (`status.success`) + "Saved privately. No account, no tracking." (`footnote`, `text.secondary`). Stored as a one-time flag.
- **Variants:**
  - **No copy kept:** Play and Share are gone and the notice has no ›.
  - **Library only** (Save to Photos is off): notice "Saved to Library · 24 MB ›", caption "In Library".
  - **Android share session:** primary is **Back to X**.
  - **Partial:** warning notice plus **Retry {n} item(s)** (§6.1).
- **Accessibility:** "Saved to Photos" is announced at D + 180. Focus stays on the Dock primary, which now reads "Save another".

### 6.18 ErrorCard (all variants)

| Variant | Where | Used for |
|---|---|---|
| A. Canvas card | Save canvas, in place of the PostCard | Every resolve error (§8) |
| B. Dock notice | NoticeRow `warning` / `danger` | Transfer errors, partial batches, offline pauses |
| C. Inline hint | Caption row, with a 16 pt icon | Typing-time hints: invalid, other site, not a post |
| D. Toast | Undo bar without Undo (or with an action) | Non-blocking failures in Library and Player ("Couldn't save to Photos · Share instead") |
| E. Full screen | Error boundary | Crashes (§7.7) |

**A. Canvas card**

```
╭─ r26, padding 20, bg.surface, e1 ───────────────────────────────╮
│ ╭──────╮                                                       │
│ │ {28} │  disc 56, status container background                  │
│ ╰──────╯                                                       │ 16
│ This account's posts are protected                             │ title3 20/25 600
│ Only approved followers can see them, so X Video can't         │ body 16/22,
│ reach this post.                                               │ text.secondary
│ ╭ X SAYS ─────────────────────────────────────────────────────╮ │ 12, r14, bg.field,
│ │ "These posts are protected."                                │ │ padding 12
│ ╰─────────────────────────────────────────────────────────────╯ │
│ Open in X {arrow-up-right}                                     │ tertiary, 8 above
╰─────────────────────────────────────────────────────────────────╯
```

- **Icon disc:** 56 pt, filled with the status container color. The icon is 28 pt with stroke 1.75 in the status color. Rate limit: the disc is 64 pt with the 64 pt ProgressRing around it, draining.
- **Title:** `title3`, `accessibilityRole="header"`. **Body:** `body`, `text.secondary`. Both are left-aligned and wrap freely.
- **"X says" block** (only when X gave a reason): label "X SAYS" (`micro`, `text.tertiary`), then the reason in quotes (`postText`, `text.primary`).
- **Secondary action:** an in-card tertiary button. **The primary action is always in the Dock**, in the thumb zone.
- **Accessibility:** the whole card is announced once when it appears (§12.4), and the title is a heading.

### 6.19 Sheet chrome

- **Background:** `bg.elevated`. Content padding 16, maximum width 560.
- **Title row:** 56 pt, `title3` on the left, optional subtitle (`footnote`, `text.secondary`) below.
  - iOS: no close button. The grabber and a swipe close it. A sheet expanded to full height gets a 44 pt × on the right.
  - Android: always a 44 pt × on the right, because formSheets have no native header.
- **Bottom padding:** safe-area inset + 16.
- **Lists:** rows sit directly on the sheet with hairline separators inset 16.

### 6.20 OfflineBanner

- An inverse pill: height 32, radius 16, `bg.inverse`, padding 12, in flow at the top of the canvas (Save) or the list (Library), centered, maximum width 560 − 32.
- Content: `wifi-off` 16 (`text.onInverse`) + "You're offline" (`footnote` 600, `text.onInverse`) + " · Saves resume when you're back" (`footnote`, `text.onInverseSecondary`). At font scale ≥ 1.3 the second part wraps to its own line and the pill grows.
- **Reconnected:** `wifi` 16 in `#5FD37A` (light theme, on dark ink: 8.72:1) or `#237A3B` (dark theme, on light: 4.87:1), plus "Back online". Holds 1500 ms.
- **Accessibility:** a polite announcement on each change: "You're offline. Saves resume when you're back." / "Back online."

### 6.21 TransferPill

Tracks transfers that aren't on screen (the user pasted a new link mid-download, or moved to another tab).

- Height 40, radius 20, `bg.surface` (light, `e2`) or with a `line.highlight` border (dark). Padding 12. Sits at the top of the Save canvas and at the top of the Library list. Maximum width 560 − 32.
- Content: 20 pt ProgressRing + "Saving 2 items · 46%" (`footnote` 600, tabular) + `chevron-right` 16 (`text.tertiary`). Tap opens `/transfers`.

| State | Content |
|---|---|
| Active, one item | Ring + "Saving video · 46%" |
| Active, several | Ring + "Saving 3 items · 46%" |
| Offline | `wifi-off` 16 + "Waiting for connection · 46%" |
| Done | `circle-check` (`status.success`) + "Saved 2 items". Hides after 2500 ms. |
| Failed | `circle-alert` (`status.danger`) + "1 save failed · Review". Stays until tapped or the batch is retried. |

- **Accessibility:** button "Transfers: saving 3 items, 46 percent. Opens transfers."

### 6.22 Toast and Undo bar

```
╭─ r20, bg.inverse, min 52, padding 16 / 14, e2 ───────────────────╮
│ {trash-2}  Deleted 3 items                               Undo   │
│ ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━──────────── │ 2 pt countdown
╰─────────────────────────────────────────────────────────────────╯
```

- **Position:** 12 pt above the Dock on Save; 12 pt above the tab bar elsewhere; 12 pt above the toolbar in Library select mode. Horizontal margin 16, maximum width 560.
- **Content:** optional 20 pt icon (`text.onInverse`); message (`callout` 15/20 500, `text.onInverse`, up to 2 lines); action (`callout` 600, `accent.onInverse`, 44 × 44 minimum, padding 12).
- **Countdown line:** 2 pt, radius 1, inset 16 from the bottom corners, `accent.onInverse`. Drains right to left over the duration.
- **Durations:** 5000 ms; 8000 for bulk actions; 10000 while a screen reader is on; 2500 for toasts without an action (no line).
- **Behavior:** holding pauses it. Swiping down or sideways dismisses and commits. Only one toast at a time; a new one replaces the current one, which commits.
- **Accessibility:** Android polite live region; iOS announces "{message}. Undo available." The toast is reachable at the end of the focus order, and its timer pauses while it has accessibility focus. The action is labeled "Undo delete", "Undo cancel" and so on.

### 6.23 Skeletons

**PostCard skeleton** (same frame as the PostCard: r26, padding 12, `bg.surface`):

| Block | Size | Radius | Position |
|---|---|---|---|
| Avatar | 40 × 40 | circle | top-left |
| Name bar | 132 × 14 | 7 | x 52, y 4 |
| Handle bar | 84 × 12 | 6 | x 52, y 24 |
| Text bars | 100%, 92%, 64% wide × 12 | 6 | first at y 50, then every 21 pt (matching the post text's line height) |
| Hero | full width × max(190, W × 9 / 16) | 14 | 10 below the text |
| Stats bars | 2 × (44 × 12) | 6 | 10 below the hero, 12 apart |

- **Shimmer:** one shared animated value drives every block. A band of `skeleton.base` → `skeleton.highlight` → `skeleton.base`, 40% of the card wide, travels from −40% to 140% over 1200 ms, linear, looping (expo-linear-gradient inside each block, translated by the shared value). Static with Reduce Motion.
- **Library row skeleton:** 56 pt thumbnail (r10) plus bars of 120 × 14, 200 × 12 and 96 × 10. Six rows. Only shown if hydration takes over 300 ms, which is rare because the splash waits for it.
- **Accessibility:** the container is "Loading post" with `accessibilityState={{ busy: true }}`. Children are hidden from screen readers.

### 6.24 EmptyState

- A centered column, maximum width 320, padding 24: illustration 120 × 120 → 20 → title (`title2`, centered) → 8 → body (`body`, `text.secondary`, centered) → 24 → actions (M secondary button, optional tertiary link).
- **Library illustration:** three stacked rounded cards (88 × 64, r12, `skeleton.base` fill, 1 pt `line.border`), each offset 8 pt down and right. The front card carries the brand glyph (§13) at 28 pt in `accent.fill`.

| Variant | Title | Body | Actions |
|---|---|---|---|
| Library, empty | "Nothing saved yet" | "Videos, GIFs and photos you save from X show up here." Then two steps in `footnote`: "Share a post from X to X Video" and "Or copy its link and tap Paste". | **How to save from X** (→ share-help), **Go to Save** (tertiary) |
| Library, filter empty | "No GIFs yet" (adapts per filter) | "GIFs you save show up here." | **Show all** (tertiary) |
| Library, no search results | "No matches for “{query}”" | "Search looks at names, handles and post text." | — |
| Transfers, empty | "No transfers right now" | "Saves in progress show up here." | — |

### 6.25 LibraryItem

**List row (78 pt)**

```
│ ╭────────╮  NASA · 2h                                  {circle-check} │
│ │  thumb │  Liftoff! Watch the full launch from pad 39A, includi…   │
│ │   1:54 │  Video · 1080p · 24 MB                                    │
│ ╰────────╯                                                           │
├──────────── separator, inset 84 ──────────────────────────────────────┤
```

- **Padding:** 16 horizontal, 11 vertical. **Thumbnail:** 56 × 56, r10, cover, `cachePolicy="memory-disk"`, `recyclingKey={item.id}`. Duration badge inside at bottom-right (height 16, r4, `overlay.mediaBadge`, `numeric.s`): "1:54" or "GIF"; no badge for photos.
- **Line 1:** author name (`callout` 600, one line) + " · 2h" (`footnote`, `text.tertiary`). Trailing: `circle-check` 14 (`status.success`) when the file is in Photos.
- **Line 2:** snippet (`footnote`, `text.secondary`), 1 line (2 at font scale ≥ 1.5).
- **Line 3:** meta (`caption`, `text.tertiary`, tabular): "Video · 1080p · 24 MB", plus " · 2 of 4" for multi-media posts.

| State | Look |
|---|---|
| Pressed | `bg.pressed` |
| Highlighted (arriving from the done notice) | `accent.soft` flash (§4.3) |
| Select mode | 24 pt Checkbox (§6.30) slides in on the leading edge, content shifts 36 pt |
| File removed | Thumbnail under `overlay.tileVeil` with `cloud-download` 20 (`text.primary`) centered. Line 3: "File removed · " + "Tap to download again" in `text.link`. |
| Re-downloading | 28 pt ring over the thumbnail. Line 3: "Downloading… 42%" |
| Re-download failed | Line 3: `circle-alert` 14 + "Couldn't download · Tap to retry" in `status.danger` |
| Swipe revealed | A 72 pt Delete action on the trailing edge: `status.danger` background, `trash-2` 20 above "Delete" (`caption` 600, `status.onDanger`) |

**Interactions:** tap opens the Player (or re-downloads if the file was removed). Long-press opens a `MenuView` (`shouldOpenOnLongPress`): Play, Share, Save to Photos again, Open post in X, Copy link, Details, Remove file, Delete (destructive). Swipe deletes. The menu hides Play, Share and Save to Photos again when the file is gone.

**Accessibility:** one element. Label: "Video, 1 minute 54 seconds, by NASA, 2 hours ago. Liftoff! Watch the full launch… 24 megabytes, saved to Photos." Hint: "Opens the player". `accessibilityActions`: activate (Play), Share, Save to Photos again, Copy link, Open post in X, Remove file, Delete.

**Compact row (Home recents, 64 pt):** 48 pt thumbnail (r10), line 1 is author + time, line 2 is meta. No snippet. Rows live in a `bg.surface` card (r20, `e1`) with separators inset 76.

**Grid tile:** square, cover, 2 pt gaps. Type or duration badge at bottom-left (height 16, r4). No other overlays, to keep it calm. File removed: veil plus a centered `cloud-download` 20. Select mode: 24 pt checkbox at top-right, inset 6. Pressed: scale 0.97 (iOS) or ripple (Android). Same accessibility as the row.

### 6.26 Library header and filters

| Element | iOS | Android |
|---|---|---|
| Title | `Stack.Title large`: "Library" | Native header title "Library" (`title3` weight) |
| Search | `Stack.SearchBar`, placeholder "Search by name or text" | `Stack.SearchBar` where supported, otherwise a `search` IconButton that opens an inline field |
| View toggle | `Stack.Toolbar` (right): button with `icon="square.grid.2x2"` / `"list.bullet"` | `headerRight` IconButton 44: `layout-grid` / `list` |
| Select | `Stack.Toolbar` text button "Select" | IconButton `list-checks` |
| Select mode | Left "Select All" / "Deselect All", right "Done". Bottom `Stack.Toolbar` (`placement="bottom"`): Share (`square.and.arrow.up`, only with exactly 1 selected), Save to Photos (`square.and.arrow.down`), Remove Files (`xmark.bin`), Delete (`trash`, destructive). | Title "{n} selected", left × (exits), right "Select all". The tab bar hides (`NativeTabs hidden`) and a 64 dp action bar appears (`bg.surface`, top hairline) with icon-over-label buttons: Share (`share-2`), Save (`image-down`), Remove files (`file-x-2`), Delete (`trash-2`, `status.danger`). |

- **Filter:** `SegmentedControl` from `@expo/ui/community/segmented-control` below the header: "All · Videos · GIFs · Photos", full width minus margins. Hidden while the Library is empty. Changing it gives the `select` haptic.
- **Summary line:** `footnote` `text.tertiary` under the filter: "128 items · 3.4 GB on this phone". If every file has been removed: "128 items · no files on this phone".
- **Section headers:** "Today", "Yesterday", "Earlier this week", "December 2026". `footnote` 600 `text.secondary`, height 32, `bg.canvas`, sticky on iOS.
- Bulk Share is limited to exactly one item because `expo-sharing` shares one file at a time.

### 6.27 Player chrome

```
┌──────────────────────────────────────────────────┐  #000
│ (x)          NASA · 2h          (vol) (max) (•••)│  44 pt buttons, safe top + 8
│                                                  │
│                                                  │
│                      VIDEO                       │
│                                                  │
│                    ( |> 64 )                     │  center play/pause
│                                                  │
│ 0:42 ━━━━━━━━━━━●──────────────────────── 1:54  │  scrubber, 44 tall
│   {share}    {image-down}   {arrow-up-right}  {trash-2} │  toolbar, safe bottom + 8
└──────────────────────────────────────────────────┘
```

- **Top bar:** close × (44, glass or disc), title "NASA" (`callout` 600, white) + " · 2h" (`player.chromeSecondary`), one line. Right side: mute (`volume-2` / `volume-x`), full screen (`maximize-2`, only for landscape videos with aspect ratio > 1.2; calls `enterFullscreen()`, which allows rotation even though the app is portrait-only), and `•••` (`MenuView`: Copy link, Details, Open post in X). `player.scrimTop` behind it.
- **Center:** a 64 pt glass or disc button with a filled `play` / `pause` 28. Visible while paused or while the chrome is visible. Ended: `rotate-ccw` + "Replay" (`caption` 600) below it.
- **Scrubber:** 44 pt hit area. Track 4 pt, r2, `player.track`; buffered `player.buffered`; played `player.played` (volt); white thumb 14 pt (22 while dragging) with shadow `0px 1px 3px rgba(0,0,0,0.4)`. Times in `numeric.m` white: elapsed on the left, total on the right. Margins 16. `player.scrimBottom` behind it.
- **Toolbar:** four 44 pt icon buttons spread evenly: Share, Save to Photos (`image-down`), Open in X (`arrow-up-right`), Delete (`trash-2`). Delete closes the Player and shows the Undo toast in the Library.
- **GIF:** no scrubber and no mute. A "GIF" badge after the title. Loops muted. Tapping toggles pause.
- **Photo:** no scrubber, play button or mute. Pinch and double-tap zoom.

| State | Look |
|---|---|
| Loading | Poster (thumbnail) on screen. A 32 pt spinner appears only after 300 ms. |
| Playing | Chrome hides after 3 s |
| Paused | Chrome visible |
| Scrubbing | Thumb 22, time labels live, video seeks with `scrubbingModeOptions` |
| Ended | Center Replay |
| Can't play | Centered: `circle-alert` 28 white, "Can't play this file" (`headline`, white), "It may be damaged. Download it again to replace it." (`footnote`, chrome secondary), M secondary-on-media button **Download again** |
| File removed | Same layout: `cloud-download`, "This file was removed", "It's still in your history. Download it again to watch.", **Download again** |

**Accessibility:** with a screen reader the chrome never hides, and the first tap on the video shows the chrome instead of toggling playback. The video is labeled "Video by NASA, 1 minute 54 seconds". The scrubber is `adjustable` with the value "0:42 of 1:54" and steps of 5 s. Every button has a label.

### 6.28 Settings rows and sections

- **Screen:** `bg.canvas`. Groups are `bg.surface` cards (r20, `e1`, horizontal margin 16), on both platforms.
- **Section header:** `footnote` 600 `text.secondary`. Padding 24 above, 8 below, 32 from the left (16 margin + 16 inside).
- **Rows:** at least 52 pt (one line) or 64 pt (with subtitle), padding 16. Leading icon 20 (`text.secondary`), 16 gap. Title `body` (`text.primary`); subtitle `footnote` (`text.secondary`). Separators inset 52.
- **Footer note** under a group: `footnote` `text.tertiary`, padding 32 horizontal, 8 above.

| Row type | Trailing | Behavior |
|---|---|---|
| Toggle | Universal `Switch` from `@expo/ui` inside a `Host` | Tapping the whole row toggles. `toggle` haptic. |
| Choice | Value (`text.secondary`) + `chevron-down` 16 | Opens a `MenuView` with the options, checkmark on the current one |
| Segmented | `SegmentedControl` across the full row width, below the title (row height 96) | Appearance only |
| Navigation | `chevron-right` 16 (`text.tertiary`) | Push |
| Action | — | Title in `text.primary`, or `status.danger` when destructive. Runs at once and shows Undo (§7.5). |
| Info | Value (`text.secondary`) | Long-press copies it, with the toast "Copied" |

- **Dependent state:** while "Save to Photos automatically" is off, "Keep a copy in Library" shows on and disabled (`text.disabled`) with the subtitle "Always on while Save to Photos is off", because the core always keeps a copy then.
- **Accessibility:** toggle rows are `accessibilityRole="switch"` with `accessibilityState={{ checked }}`. Label = title, hint = footnote. Choice rows read "Default quality, Best. Button."

### 6.29 Onboarding page (first-run Save canvas)

Shown on the Save canvas while the Library is empty and `onboarded` is false. Bottom-aligned, so it ends just above the Dock.

```
  Save X videos                                  display 34/40 800
  in two taps
                                                 24
  (1)  In X, tap Share on a post                 step: 32 disc + body 16/22
  (2)  Pick X Video, or copy the link
       and tap Paste here
  (3)  It lands in Photos
                                                 20
  {shield-check} No accounts. No tracking.       footnote, text.secondary
  Everything stays on your phone.
                                                 12
  How sharing works  >                           tertiary → /share-help
```

- **Steps:** rows at least 56 pt. 32 pt number disc (`bg.field`, `numeric.m` 600). Text `body`. 12 pt gap.
- **Hand-off:** the first successful save sets `onboarded`, and from then on recents replace this page (§7.1). A user arriving by sharing from X skips it entirely and gets the one-time privacy line instead (§6.17).
- **Accessibility:** the headline is a header. Steps read "Step 1 of 3. In X, tap Share on a post."

### 6.30 Checkbox (list select mode)

24 pt circle. Unchecked: 1.5 pt `line.strong` ring. Checked: `accent.fill` with a 14 pt `check` (stroke 3) in `accent.on`. Toggling: `pop` 0.85 → 1 and the `select` haptic. `accessibilityRole="checkbox"`.

---

## 7. Screens

### 7.1 Save (Home)

**Layout, top to bottom:**
- **Header**, 44 pt. A 28 pt brand tile (ink, r7, with the volt glyph from §13; a 1 pt `rgba(255,255,255,0.12)` border in dark mode), then "X Video" (`title3`, 600). On the right, a 44 pt `circle-help` IconButton opens `/share-help`. At font scale ≥ 2.0 the wordmark hides and the tile stays.
- **Canvas**, bottom-aligned (§3.8). The TransferPill and OfflineBanner flow at its top when present.
- **Dock** (§6.1), then the tab bar.

**State catalog.** The Dock column refers to the table in §6.1.

| ID | Entered when | Canvas | Haptic | Announcement |
|---|---|---|---|---|
| `Save.firstRun` | Library empty and not `onboarded` | Onboarding page (§6.29) | — | — |
| `Save.idle` | Default; after Save another, clear, Back, Try another link | Recents (up to 3 compact rows) + tip card (see below). With no recents but `onboarded`: a centered 40 pt `arrow-down-to-line` in `text.tertiary` and "Saved videos show up here" (`footnote`). | — | — |
| `Save.idle.suggestion` | iOS: `hasUrlAsync()` true and the link wasn't dismissed | Same as idle | — | "You copied a link. Use the Paste button to open it." |
| `Save.typing` | Input focused | Same as idle (keyboard covers part of it) | — | — |
| `Save.typing.detected` | Typed text parses as a post | Same | — | — |
| `Save.typing.nearMiss` | Typed text is an X non-post or another site | Same | — | — |
| `Save.typing.invalid` | Find or Go with text that isn't a link | Same; input shakes | `warning` | "Paste a link to a post on X" |
| `Save.resolving` | Paste, share, Android copied link, Find, Go, deep link | PostCard skeleton | `detected` (on entry) | — |
| `Save.resolving.slow` | 3 s / 7 s without an answer | Skeleton + the 7 s footnote | — | At 7 s: "Still looking. Your connection might be slow." |
| `Save.resolving.shortLink` | Input is a t.co link | Skeleton; primary "Opening link…" | `detected` | — |
| `Save.ready.single` | One media item | PostCard + MediaHero | `select` | "Post ready. NASA. Save video, about 24 megabytes." |
| `Save.ready.multi` | 2–4 items | PostCard + MediaGrid, all selected | `select` | "Post ready. 4 videos, all selected." |
| `Save.ready.multi.partialUnavailable` | Some items `available: false` | Unavailable tiles veiled and not selectable. Caption "1 item isn't available" | `select` | Included in the ready announcement |
| `Save.ready.ask` | Default quality is "Ask every time" | Same as ready | `select` | — |
| `Save.active.downloading` | Save, quality row, auto-save | Card stays; tiles get rings (multi) | `start` | Milestones (§12.4) |
| `Save.active.saving` | All bytes in | Same | — | "Saving to Photos" |
| `Save.active.offline` | Connection lost during a transfer | Same; OfflineBanner | `warning` | "You're offline. Download resumes when you're back." |
| `Save.done` | Saved | Card with the "Saved" badge | `success` | "Saved to Photos" |
| `Save.done.noCopy` | Saved to Photos with no Library copy | Same | `success` | Same |
| `Save.done.libraryOnly` | Save to Photos is off | Same | `success` | "Saved to Library" |
| `Save.done.share` | Done after a share | Same, plus the one-time privacy line | `success` | Same |
| `Save.partial` | Batch finished with failures | Failed tiles show a retry disc | `warning` | "Saved 3 of 4. 1 couldn't download." |
| `Save.failedResolve.<code>` | Resolve failed | ErrorCard A (§8) | per §8 | Title and body |
| `Save.failedTransfer.<code>` | Transfer failed | Card stays; Fill frozen | per §8 | Title and body |
| `Save.pipeline` | New link while a transfer runs | TransferPill at top plus the new post's state | as above | — |

**Recents** (`Save.idle`):
- Header row: "Recent" (`footnote` 600, `text.secondary`) and "See all ›" (tertiary, switches to the Library tab).
- Up to 3 compact LibraryItem rows (§6.25) in one card. Tap opens the Player. Long-press opens the same menu as the Library.
- New saves slide in at the top (§4.3, list insert).

**Tip card** (`Save.idle`, until the user has saved via a share once; dismissible; shown in at most 3 sessions):
- `bg.surface`, r20, padding 16, `e1`.
- `zap` 20 (`accent.text`) + "Fastest: share from X" (`callout` 600) + `x` dismiss (36).
- Body (`footnote`, `text.secondary`): "In X, tap Share → X Video. The post opens here, ready to save."
- Tertiary "Show me ›" opens `/share-help`.

**Ready details:**
- **Quoted media:** the quoted-source chip shows in the card, and the caption reads "Video from @handle's quoted post". The card's author row is the *quoting* post's author; the chip names the quoted author.
- **Sensitive:** the media is covered (§6.9) and Save works without revealing it.
- **Ask every time:** the primary reads **Choose quality**. Tapping it opens `/quality`, and picking a row starts the Fill straight away.
- **Long-press Save** (any ready state with a video) opens `/quality`. This power path stays hidden from the main flow.
- **Text expansion** ("more") never moves the Dock. The canvas scrolls.

**Auto-reset to idle:** `done` and `failedResolve` reset to idle (or straight to resolving) when a new link arrives from any source. They never reset on a timer.

**Wireframe: Save.firstRun (iOS, nothing copied)**

```
┌─────────────────────────────────────────────────┐
│ [mark] X Video                            {?}   │  header 44
│                                                 │
│                                                 │
│ Save X videos                                   │  display 34/40 800
│ in two taps                                     │
│                                                 │
│ (1)  In X, tap Share on a post                  │  steps: 32 disc + body
│ (2)  Pick X Video, or copy the link             │
│      and tap Paste here                         │
│ (3)  It lands in Photos                         │
│                                                 │
│ {shield-check} No accounts. No tracking.        │  footnote, text.secondary
│                Everything stays on your phone.  │
│ How sharing works  >                            │  tertiary -> /share-help
│                                                 │
│ ╭─────────────────────────────────────────────╮ │  Dock: r36, padding 12, glass
│ │ ╭─────────────────────────────────────────╮ │ │
│ │ │ {link}  Paste an X link                 │ │ │  SmartInput 48
│ │ ╰─────────────────────────────────────────╯ │ │
│ │ Copy a post's link in X, then tap Paste     │ │  caption 18
│ │ ╭─────────────────────────────────────────╮ │ │
│ │ │              {paste} Paste              │ │ │  system Paste control 56 (disabled look)
│ │ ╰─────────────────────────────────────────╯ │ │
│ ╰─────────────────────────────────────────────╯ │
│     Save          Library          Settings     │
└─────────────────────────────────────────────────┘
```

**Wireframe: Save.idle (iOS, recents, a link is on the clipboard)**

```
┌─────────────────────────────────────────────────┐
│ [mark] X Video                            {?}   │
│                                                 │
│                                                 │
│ Recent                              See all  >  │  footnote 600 + tertiary
│ ╭─────────────────────────────────────────────╮ │  compact rows in a r20 card
│ │ [th] NASA · 2h                      {check} │ │  64 pt rows
│ │      Video · 1080p · 24 MB                  │ │
│ ├─────────────────────────────────────────────┤ │
│ │ [th] Studio Ghibli · Yesterday      {check} │ │
│ │      GIF · 3.1 MB                           │ │
│ ├─────────────────────────────────────────────┤ │
│ │ [th] Natl Geographic · Mon          {check} │ │
│ │      2 photos · 4.8 MB                      │ │
│ ╰─────────────────────────────────────────────╯ │
│                                                 │
│ ╭─────────────────────────────────────────────╮ │  Dock grows to 214
│ │ ╭─────────────────────────────────────────╮ │ │
│ │ │ {clip} You copied a link · Tap Paste  x │ │ │  NoticeRow: suggestion
│ │ ╰─────────────────────────────────────────╯ │ │
│ │ ╭─────────────────────────────────────────╮ │ │
│ │ │ {link}  Paste an X link                 │ │ │
│ │ ╰─────────────────────────────────────────╯ │ │
│ │ Copy a post's link in X, then tap Paste     │ │
│ │ ╭─────────────────────────────────────────╮ │ │
│ │ │              {paste} Paste              │ │ │  tap 1 of 2
│ │ ╰─────────────────────────────────────────╯ │ │
│ ╰─────────────────────────────────────────────╯ │
│     Save          Library          Settings     │
└─────────────────────────────────────────────────┘
```

**Wireframe: Save.typing, near-miss (Android, keyboard open)**

```
┌─────────────────────────────────────────────────┐
│ [mark] X Video                            {?}   │
│                                                 │
│ Recent                              See all  >  │
│ ╭─────────────────────────────────────────────╮ │
│ │ [th] NASA · 2h                      {check} │ │
│ │      Video · 1080p · 24 MB                  │ │
│ ╰─────────────────────────────────────────────╯ │
│ ╭─────────────────────────────────────────────╮ │  Dock rides the keyboard
│ │ ╭─────────────────────────────────────────╮ │ │  1.5 pt accent outline
│ │ │ {link-off} x.com/nasa               {x} │ │ │
│ │ ╰─────────────────────────────────────────╯ │ │
│ │ {!} That's an X profile, not a post         │ │  hint, no haptic
│ │ ╭─────────────────────────────────────────╮ │ │
│ │ │            {search} Find post           │ │ │
│ │ ╰─────────────────────────────────────────╯ │ │
│ ╰─────────────────────────────────────────────╯ │
│   q   w   e   r   t   y   u   i   o   p         │  keyboard
│     a   s   d   f   g   h   j   k   l           │
│       z   x   c   v   b   n   m   <-            │
│   ?123   /   .com      space         go         │
└─────────────────────────────────────────────────┘
```

**Wireframe: Save.resolving (right after Paste)**

```
┌─────────────────────────────────────────────────┐
│ [mark] X Video                            {?}   │
│                                                 │
│ ╭─────────────────────────────────────────────╮ │  PostCard skeleton, shimmer
│ │ (░░)  ░░░░░░░░░░░░░                         │ │
│ │       ░░░░░░░░                              │ │
│ │ ░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░ │ │
│ │ ░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░     │ │
│ │ ░░░░░░░░░░░░░░░░░░░░░░░░░░░░                │ │
│ │ ░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░ │ │  hero 16:9
│ │ ░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░ │ │
│ │ ░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░ │ │
│ │ ░░░░░░  ░░░░░░                              │ │
│ ╰─────────────────────────────────────────────╯ │
│                                                 │
│ ╭─────────────────────────────────────────────╮ │
│ │ ╭─────────────────────────────────────────╮ │ │
│ │ │ {check} x.com/nasa/status/1867…0423 {x} │ │ │  detected; x cancels
│ │ ╰─────────────────────────────────────────╯ │ │
│ │ Finding post…                               │ │  3 s: Still looking…
│ │ ╭─────────────────────────────────────────╮ │ │
│ │ │         {spinner} Finding post…         │ │ │  not pressable
│ │ ╰─────────────────────────────────────────╯ │ │
│ ╰─────────────────────────────────────────────╯ │
│     Save          Library          Settings     │
└─────────────────────────────────────────────────┘
```

**Wireframe: Save.ready.single (video)**

```
┌─────────────────────────────────────────────────┐
│ [mark] X Video                            {?}   │
│ ╭─────────────────────────────────────────────╮ │  PostCard: r26, padding 12
│ │ (av) NASA {badge}                     [...] │ │
│ │      @nasa · 2h                             │ │
│ │ Liftoff! Watch the full launch from pad     │ │  postText, 3 lines
│ │ 39A, including the booster landing at       │ │
│ │ the end … more                              │ │
│ │ ╭─────────────────────────────────────────╮ │ │  hero, height clamp(190, heroMax)
│ │ │                                         │ │ │
│ │ │                  VIDEO                  │ │ │
│ │ │                                         │ │ │
│ │ │ [|> 1:54]                               │ │ │
│ │ ╰─────────────────────────────────────────╯ │ │
│ │ {heart} 33.7K   {reply} 1.2K                │ │
│ ╰─────────────────────────────────────────────╯ │
│ ╭─────────────────────────────────────────────╮ │
│ │ ╭─────────────────────────────────────────╮ │ │
│ │ │ {check} x.com/nasa/status/1867…0423 {x} │ │ │
│ │ ╰─────────────────────────────────────────╯ │ │
│ │ Best quality · Saves to Photos              │ │
│ │ ╭─────────────────────────────────╮ ╭─────╮ │ │
│ │ │    {down} Save video · 24 MB    │ │1080p│ │ │  primary + QualityChip
│ │ ╰─────────────────────────────────╯ ╰─────╯ │ │
│ ╰─────────────────────────────────────────────╯ │
│     Save          Library          Settings     │
└─────────────────────────────────────────────────┘
```

**Wireframe: Save.ready.multi (4 videos, 3 selected)**

```
┌─────────────────────────────────────────────────┐
│ [mark] X Video                            {?}   │
│ ╭─────────────────────────────────────────────╮ │
│ │ (av) SpaceX {badge}                   [...] │ │
│ │      @SpaceX · 5h                           │ │
│ │ Four angles of today's static fire.         │ │
│ │ ┌───────────────────┐ ┌───────────────────┐ │ │  2 x 2 grid, gap 4
│ │ │               (v) │ │               (v) │ │ │  (v) = selected
│ │ │                   │ │                   │ │ │
│ │ │ [|> 0:42]         │ │ [|> 0:42]         │ │ │
│ │ └───────────────────┘ └───────────────────┘ │ │
│ │ ┌───────────────────┐ ┌───────────────────┐ │ │
│ │ │ ░░ veil ░░░░  ( ) │ │               (v) │ │ │  ( ) = deselected
│ │ │ ░░░░░░░░░░░░░░░░░ │ │                   │ │ │
│ │ │ [|> 0:38]░░░░░░░░ │ │ [|> 1:05]         │ │ │
│ │ └───────────────────┘ └───────────────────┘ │ │
│ ╰─────────────────────────────────────────────╯ │
│ ╭─────────────────────────────────────────────╮ │
│ │ ╭─────────────────────────────────────────╮ │ │
│ │ │ {check} x.com/SpaceX/status/186…921 {x} │ │ │
│ │ ╰─────────────────────────────────────────╯ │ │
│ │ 3 of 4 selected · ~92 MB                    │ │
│ │ ╭─────────────────────────────────╮ ╭─────╮ │ │
│ │ │  {down} Save 3 videos · ~92 MB  │ │ Best│ │ │
│ │ ╰─────────────────────────────────╯ ╰─────╯ │ │
│ ╰─────────────────────────────────────────────╯ │
│     Save          Library          Settings     │
└─────────────────────────────────────────────────┘
```

**Wireframe: Save.active.downloading (The Fill at 40%)**

```
┌─────────────────────────────────────────────────┐
│ [mark] X Video                            {?}   │
│ ╭─────────────────────────────────────────────╮ │
│ │ (av) NASA {badge}                     [...] │ │
│ │      @nasa · 2h                             │ │
│ │ Liftoff! Watch the full launch from pad     │ │
│ │ ╭─────────────────────────────────────────╮ │ │
│ │ │                                         │ │ │
│ │ │                  VIDEO                  │ │ │
│ │ │                                         │ │ │
│ │ │ [|> 1:54]                               │ │ │
│ │ ╰─────────────────────────────────────────╯ │ │
│ ╰─────────────────────────────────────────────╯ │
│ ╭─────────────────────────────────────────────╮ │
│ │ ╭─────────────────────────────────────────╮ │ │
│ │ │ {link}  Paste the next link             │ │ │  a new link can queue
│ │ ╰─────────────────────────────────────────╯ │ │
│ │ 2.1 MB/s · 9 s left                         │ │
│ │ ╭─────────────────────────────────╮ ╭─────╮ │ │
│ │ │▓ 40% ▓▓▓▓▓▓▓░░ 12.4 of 31.0 MB ░│ │ {x} │ │ │  the Fill (ink/volt) on the track + Cancel
│ │ ╰─────────────────────────────────╯ ╰─────╯ │ │
│ ╰─────────────────────────────────────────────╯ │
│     Save          Library          Settings     │
└─────────────────────────────────────────────────┘
```

**Wireframe: Save.done**

```
┌─────────────────────────────────────────────────┐
│ [mark] X Video                            {?}   │
│ ╭─────────────────────────────────────────────╮ │
│ │ (av) NASA {badge}                     [...] │ │
│ │      @nasa · 2h                             │ │
│ │ Liftoff! Watch the full launch from pad     │ │
│ │ ╭─────────────────────────────────────────╮ │ │
│ │ │ [{check} Saved]                         │ │ │  hero badge
│ │ │                  VIDEO                  │ │ │
│ │ │                                         │ │ │
│ │ │ [|> 1:54]                               │ │ │
│ │ ╰─────────────────────────────────────────╯ │ │
│ ╰─────────────────────────────────────────────╯ │
│ ╭─────────────────────────────────────────────╮ │
│ │ ╭─────────────────────────────────────────╮ │ │
│ │ │ {check} Saved to Photos · 24 MB       > │ │ │  success notice
│ │ ╰─────────────────────────────────────────╯ │ │
│ │ ╭─────────────────────────────────────────╮ │ │
│ │ │ {link}  Paste the next link             │ │ │
│ │ ╰─────────────────────────────────────────╯ │ │
│ │ In Photos › Recents                         │ │
│ │ ╭─────────────────────────╮ ╭─────╮ ╭─────╮ │ │
│ │ │       Save another      │ │ Play│ │Share│ │ │  primary + 2 side buttons
│ │ ╰─────────────────────────╯ ╰─────╯ ╰─────╯ │ │
│ ╰─────────────────────────────────────────────╯ │
│     Save          Library          Settings     │
└─────────────────────────────────────────────────┘
```

**Wireframe: Save.failedResolve: unavailable, protected**

```
┌─────────────────────────────────────────────────┐
│ [mark] X Video                            {?}   │
│                                                 │
│ ╭─────────────────────────────────────────────╮ │  ErrorCard: r26, padding 20
│ │ ╭──────╮                                    │ │
│ │ │ lock │                                    │ │  56 disc, warning container
│ │ ╰──────╯                                    │ │
│ │ This account's posts are protected          │ │  title3
│ │ Only approved followers can see them,       │ │  body, text.secondary
│ │ so X Video can't reach this post.           │ │
│ │ ╭ X SAYS ─────────────────────────────────╮ │ │
│ │ │ "These posts are protected."            │ │ │
│ │ ╰─────────────────────────────────────────╯ │ │
│ │ Open in X  {ext}                            │ │  secondary action
│ ╰─────────────────────────────────────────────╯ │
│                                                 │
│ ╭─────────────────────────────────────────────╮ │
│ │ ╭─────────────────────────────────────────╮ │ │
│ │ │ {check} x.com/someone/status/18…211 {x} │ │ │
│ │ ╰─────────────────────────────────────────╯ │ │
│ │                                             │ │
│ │ ╭─────────────────────────────────────────╮ │ │
│ │ │             Try another link            │ │ │  primary lives in the Dock
│ │ ╰─────────────────────────────────────────╯ │ │
│ ╰─────────────────────────────────────────────╯ │
│     Save          Library          Settings     │
└─────────────────────────────────────────────────┘
```

**Wireframe: Save.failedTransfer: storage_full**

```
┌─────────────────────────────────────────────────┐
│ [mark] X Video                            {?}   │
│ ╭─────────────────────────────────────────────╮ │
│ │ (av) NASA {badge}                     [...] │ │
│ │      @nasa · 2h                             │ │
│ │ ╭─────────────────────────────────────────╮ │ │
│ │ │                  VIDEO                  │ │ │
│ │ │ [|> 1:54]                               │ │ │
│ │ ╰─────────────────────────────────────────╯ │ │
│ ╰─────────────────────────────────────────────╯ │
│ ╭─────────────────────────────────────────────╮ │
│ │ ╭─────────────────────────────────────────╮ │ │
│ │ │ {hdd} Not enough space                  │ │ │  danger notice, 56
│ │ │       This needs about 31 MB free.      │ │ │
│ │ ╰─────────────────────────────────────────╯ │ │
│ │ ╭─────────────────────────────────────────╮ │ │
│ │ │ {link}  Paste the next link             │ │ │
│ │ ╰─────────────────────────────────────────╯ │ │
│ │                                             │ │
│ │ ╭─────────────────────────────────╮ ╭─────╮ │ │
│ │ │          Manage storage         │ │ {x} │ │ │  primary + dismiss
│ │ ╰─────────────────────────────────╯ ╰─────╯ │ │
│ ╰─────────────────────────────────────────────╯ │
│     Save          Library          Settings     │
└─────────────────────────────────────────────────┘
```

**Wireframe: Save.resolving while another save runs (pipeline)**

```
┌─────────────────────────────────────────────────┐
│ [mark] X Video                            {?}   │
│       ( (o) Saving 4 items · 46%   > )          │  TransferPill -> /transfers
│ ╭─────────────────────────────────────────────╮ │
│ │ (░░)  ░░░░░░░░░░░░░                         │ │
│ │       ░░░░░░░░                              │ │
│ │ ░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░ │ │
│ │ ░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░ │ │
│ │ ░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░ │ │
│ ╰─────────────────────────────────────────────╯ │
│ ╭─────────────────────────────────────────────╮ │
│ │ ╭─────────────────────────────────────────╮ │ │
│ │ │ {check} x.com/nasa/status/1867…5550 {x} │ │ │
│ │ ╰─────────────────────────────────────────╯ │ │
│ │ Finding post…                               │ │
│ │ ╭─────────────────────────────────────────╮ │ │
│ │ │         {spinner} Finding post…         │ │ │
│ │ ╰─────────────────────────────────────────╯ │ │
│ ╰─────────────────────────────────────────────╯ │
│     Save          Library          Settings     │
└─────────────────────────────────────────────────┘
```

### 7.2 Share-entry experience

The fastest path: X → Share → X Video → Save. Zero taps with auto-save on.

| Step | iOS | Android |
|---|---|---|
| 1. In X | Share on the post → **Share via…** → X Video (share extension; `activationRule` allows text and one URL) | Share on the post → **Share via…** → X Video (`ACTION_SEND`, `text/plain`) |
| 2. Hand-off | The extension hands the payload to the main app, which opens (expo-sharing). `+native-intent` turns it into `/?shared=…&at=…`. | The activity opens with the intent. Same route. |
| 3. First frame | `Save.resolving`, skeleton already on screen. Cold launch: the splash hides into this frame. Warm: the Save tab is selected and the state switches in place (any sheet or Player is dismissed first). | Same |
| 4. Ready | `Save.ready.*`: one tap on **Save** | Same |
| 5. Done | `Save.done.share`. The system "‹ X" breadcrumb at the top left returns to X. | `Save.done.share` with **Back to X** as the primary. Back does the same. |

**Auto-save on shared links** (Settings, off by default):
- When the post is ready, it shows for a 300 ms beat (so the user sees what's being saved), then the Fill starts on its own with the `start` haptic. The caption reads "Saving automatically · Tap × to cancel".
- The first auto-save ever also shows an `info` notice: "Auto-save is on for shared links" with ×.
- Multi-media posts save every available item. "Ask every time" can't auto-save, so the quality sheet opens instead and the save starts when a row is picked.
- Canceling gives the usual toast "Download canceled · Undo".

**Edge cases:**
- **Shared text has a non-X link:** ErrorCard `not_x_link` (§8) in the canvas, primary **Try another link**.
- **Shared text has no link at all:** ErrorCard `invalid_link` (share variant): "No link in what you shared".
- **Shared an X link that isn't a post** (profile, Space, …): ErrorCard `unsupported_x_link`.
- **Share while a transfer is running:** `Save.pipeline`. The new post takes over the screen and the running transfer moves to the TransferPill.
- **Share while offline:** `Save.failedResolve.offline`. The share is kept and resolves by itself when the connection returns.
- **The same link shared twice:** the `at` param makes it run again. If the post is already in the Library, `ready` shows normally; there's no "already saved" blocker, and saving again is allowed.
- **Privacy:** the first share-entry save shows the one-time line "Saved privately. No account, no tracking." (§6.17).

### 7.3 Library

**Structure:**
- Large title "Library" with search and actions (§6.26).
- Filter, summary line.
- TransferPill and OfflineBanner when relevant.
- Sectioned list (default) or grid.
- Tab bar.

**Data rules:**
- Newest first, grouped by `savedAt` into "Today", "Yesterday", "Earlier this week" and then months ("December 2026").
- Search matches author name, handle and post text, ignoring case and diacritics, debounced 150 ms. Search and filter combine. The summary line always describes what's visible: "12 of 128 items · 410 MB".
- The view mode (list or grid) persists in AsyncStorage (`library.view`).

| ID | When | What the user sees |
|---|---|---|
| `Library.hydrating` | Library not loaded within 300 ms (rare; the splash waits for it) | Six row skeletons |
| `Library.empty` | No items | EmptyState "Nothing saved yet" (§6.24). Filter and summary hidden. |
| `Library.list` | Items, list view | 78 pt rows (§6.25) |
| `Library.grid` | Items, grid view | Square tiles, 3 or 4 columns |
| `Library.filteredEmpty` | Filter has no matches | EmptyState "No GIFs yet" + **Show all** |
| `Library.search` | Search active | Live results, same row design; matching text isn't highlighted (calm) |
| `Library.searchEmpty` | No results | EmptyState "No matches for “{query}”" |
| `Library.select` | **Select** pressed, or long-press → Select in the iOS context menu | Checkboxes, select toolbar (§6.26), title "{n} selected" |
| `Library.itemMenu` | Long-press on a row or tile | `MenuView`: Play, Share, Save to Photos again, Open post in X, Copy link, Details, Remove file, Delete |
| `Library.deleted` | Delete from the menu, a swipe, the toolbar or the Player | The row fades out and the Undo bar shows "Deleted" (bulk: "Deleted 3 items", 8 s) |
| `Library.fileRemoved` | The file is gone (Remove file, Clear library files, the OS cleared it, `reconcile()` found it missing) | Row in the file-removed state (§6.25) |
| `Library.redownloading` | File-removed row tapped | The row shows a ring and "Downloading… 42%". Finishes with the `success` haptic and the row restored. |
| `Library.redownloadFailed` | Re-download failed | "Couldn't download · Tap to retry" (`status.danger`). Unavailable posts (deleted, protected now) show the §8 title for that reason in the row, e.g. "This post was deleted", with no retry. |
| `Library.offline` | No connection | OfflineBanner. Local files play. Tapping a file-removed row queues it: "Waiting for connection". Thumbnails come from the cache, or fall back to a `bg.field` tile with the type icon (`film`, `image`) in `text.tertiary`. |
| `Library.highlight` | Arriving from the done notice | Scrolls to the item and flashes `accent.soft` |

**Actions:**

| Action | Result | Undo |
|---|---|---|
| Delete | Removes the item from history and deletes its Library file. Anything in Photos is untouched. | 5 s (8 s bulk) |
| Remove file | Deletes the Library file, keeps the history row (it becomes "File removed") | 5 s |
| Save to Photos again | Saves the Library file to Photos/Gallery again. Toast "Saved to Photos". | — |
| Share | System share sheet with the file (one item) | — |
| Open post in X | `Linking.openURL(item.postUrl)`: the X app if installed, otherwise the browser | — |
| Copy link | Copies the post URL. Toast "Link copied" (2.5 s). | — |
| Details | Opens `/details/[id]` | — |

**Deferred commits make Undo honest.** Delete and Remove file update the UI at once, but the file deletion and history write happen when the Undo window closes, the toast is replaced, or the app goes to the background. Undo restores the exact previous state, including the item's position.

**Wireframe: Library (list, populated, after a delete)**

```
┌─────────────────────────────────────────────────┐
│ Library                       {grid}  Select    │  large title + toolbar
│ ( {search} Search by name or text         )     │  Stack.SearchBar
│ [  All  |  Videos  |  GIFs  |  Photos  ]        │  SegmentedControl
│ 128 items · 3.4 GB on this phone                │  footnote, text.tertiary
│ Today                                           │  section header
│ [thumb] NASA · 2h                     {check}   │  78 pt row
│ [ 1:54] Liftoff! Watch the full launch fr…      │
│         Video · 1080p · 24 MB                   │
│         ─────────────────────────────────────   │  separator inset 84
│ [thumb] SpaceX · 5h                   {check}   │
│ [  GIF] Booster catch, again.                   │
│         GIF · 3.1 MB · 2 of 4                   │
│ Yesterday                                       │
│ [ veil] Studio Ghibli · Yesterday               │
│ [cloud] Totoro's bus stop scene                 │
│         File removed · Tap to download again    │  file-removed row
│         ─────────────────────────────────────   │
│ [thumb] Natl Geographic · Yesterday   {check}   │
│ [photo] Snow leopard, Ladakh.                   │
│         Photo · 2.4 MB · 1 of 2                 │
│ ╭─────────────────────────────────────────────╮ │  Undo bar: inverse, r20
│ │ {trash} Deleted                        Undo │ │
│ │ ━━━━━━━━━━━━━━━━━━━━━━━━━━━━─────────────   │ │  draining countdown, 5 s
│ ╰─────────────────────────────────────────────╯ │
│     Save          Library          Settings     │
└─────────────────────────────────────────────────┘
```

**Wireframe: Library.empty**

```
┌─────────────────────────────────────────────────┐
│ Library                                         │
│                                                 │
│                                                 │
│                  ╭───────╮                      │
│                ╭─┤       │                      │  three stacked cards
│              ╭─┤ │ mark  │                      │  + brand glyph
│              │ │ ╰───────╯                      │
│              ╰─╯                                │
│                                                 │
│                Nothing saved yet                │  title2
│                                                 │
│     Videos, GIFs and photos you save from X     │  body, text.secondary
│                  show up here.                  │
│                                                 │
│        1   Share a post from X to X Video       │  footnote steps
│        2   Or copy its link and tap Paste       │
│                                                 │
│             [ How to save from X ]              │  M secondary
│                   Go to Save                    │  tertiary
│                                                 │
│     Save          Library          Settings     │
└─────────────────────────────────────────────────┘
```

### 7.4 Player

Opened from Library rows and tiles, recents, and Play in the done state. The chrome and its states are in §6.27.

- **Open:** the poster is on screen at once. Playback starts automatically with sound (GIFs muted and looping). Videos don't loop; at the end, the center shows Replay.
- **Multi-item posts:** if the item has saved siblings from the same post, the MediaCarousel (§6.11) pages between them.
- **Toolbar actions:**
  - Share: system share sheet.
  - Save to Photos: toast "Saved to Photos", or the save errors from §8 as toasts with "Share instead".
  - Open in X: `Linking.openURL`.
  - Delete: closes the Player, then the Undo bar appears on the screen below.
- **Dismiss:** swipe down, ×, or Back on Android.
- **States:** loading, playing, paused, scrubbing, ended, can't play, file removed (§6.27). With **Download again**, the Player shows an inline Fill-style progress bar across the bottom (ProgressBar, 4 pt, `player.played`) with "Downloading… 42%", and plays as soon as the file is ready.
- **Photos:** pinch 1–4×, double-tap 2.5×. Swiping down only dismisses at 1× zoom.
- **Never auto-advances** to the next sibling.

### 7.5 Settings

**Main screen** (large title "Settings"):

| Section | Row | Type | Default | Footnote under the group |
|---|---|---|---|---|
| Saving | Default quality | Choice: Best / Data saver / Ask every time | Best | "Best picks the highest quality X offers. Data saver picks 480p or lower." |
| | Save to Photos automatically (Android: "Save to Gallery automatically") | Toggle | On | — |
| | Keep a copy in Library | Toggle (disabled and on while Save to Photos is off) | On | "Lets you replay and share saves from X Video. Uses space on this phone." |
| | Auto-save when shared | Toggle | Off | "Links you share to X Video save right away at your default quality. You can still cancel." |
| Experience | Suggest copied links | Toggle | On | "When you copy an X link, X Video offers it the next time you open the app. Your clipboard never leaves your phone." |
| | Haptics | Toggle | On | — |
| | Appearance | Segmented: System / Light / Dark | System | — |
| Storage | Library storage | Navigation, value "3.4 GB" | — | — |
| | Clear library files | Action (destructive) | — | "Removes saved files from X Video. Your history stays, and nothing in Photos is touched." |
| | Clear history | Action (destructive) | — | "Removes every item from the Library, including its files." |
| About | Version | Info: "1.0.0 (42)" | — | — |
| | What's new | Navigation | — | — |
| | How to save from X | Opens `/share-help` | — | — |
| | Source code | Opens the GitHub repository (`code-xml`, trailing `arrow-up-right`) | — | — |
| | Privacy | Navigation | — | — |
| | Open-source licenses | Navigation | — | — |

The page footer (`footnote`, `text.tertiary`, centered, 32 pt below the last group) reads: "X Video is an independent app and isn't affiliated with X Corp." and on a new line, "No accounts. No ads. No tracking."

**Behaviors:**
- Toggles apply instantly (`toggle` haptic). Appearance switches theme live via `Appearance.setColorScheme`, with no restart.
- **Clear library files** and **Clear history** run immediately (`tap` haptic) and show Undo for 8 s ("Library files cleared" / "History cleared"). The real deletion is deferred (§7.3). There's no confirmation dialog.
- While a transfer is running, "Clear history" still works. Running transfers aren't touched, and their results arrive as new items.

**Wireframe: Settings**

```
┌─────────────────────────────────────────────────┐
│ Settings                                        │  large title
│ Saving                                          │
│ ╭─────────────────────────────────────────────╮ │
│ │ {gauge}   Default quality         Best  v   │ │
│ ├─────────────────────────────────────────────┤ │
│ │ {img}     Save to Photos automatically (on) │ │
│ ├─────────────────────────────────────────────┤ │
│ │ {archive} Keep a copy in Library      (on)  │ │
│ ├─────────────────────────────────────────────┤ │
│ │ {zap}     Auto-save when shared      (off)  │ │
│ ╰─────────────────────────────────────────────╯ │
│   Links you share to X Video save right         │  footnote under group
│   away. You can still cancel.                   │
│ Experience                                      │
│ ╭─────────────────────────────────────────────╮ │
│ │ {clip}    Suggest copied links        (on)  │ │
│ ├─────────────────────────────────────────────┤ │
│ │ {vibrate} Haptics                     (on)  │ │
│ ├─────────────────────────────────────────────┤ │
│ │ {sun}     Appearance                        │ │
│ │    [  System  |   Light   |   Dark   ]      │ │  inline SegmentedControl
│ ╰─────────────────────────────────────────────╯ │
│ Storage                                         │
│ ╭─────────────────────────────────────────────╮ │
│ │ {hdd}     Library storage         3.4 GB >  │ │
│ ├─────────────────────────────────────────────┤ │
│ │ {file-x}  Clear library files               │ │  status.danger text, runs at once + Undo
│ ├─────────────────────────────────────────────┤ │
│ │ {history} Clear history                     │ │
│ ╰─────────────────────────────────────────────╯ │
│     Save          Library          Settings     │
└─────────────────────────────────────────────────┘
```

**Storage page** (`settings/storage`):
- Total: `display` "3.4 GB" with the caption "used by X Video on this phone". While computing: "Calculating…" (`title3`, `text.tertiary`); it never shows a spinner for less than 300 ms.
- A stacked bar, 8 pt tall, r4: Videos (`accent.fill`), GIFs (`accent.fill` at 55%), Photos (`accent.fill` at 25%), on `progress.track`. Below it, a legend of three rows: 8 pt dot + label + size (`numeric.m`).
- The two destructive action rows from the main screen, with their footnotes.
- Empty: "0 bytes", caption "Nothing stored yet", no bar.
- Note (`footnote`, `text.tertiary`): "Files saved to Photos are managed in the Photos app." (Android: "Files saved to Gallery are managed in your gallery app.")

**About page:**
- A 64 pt app-icon tile, "X Video" (`title2`), "Version 1.0.0 (42)" (`footnote`, `text.secondary`) and the tagline "Save videos from X. No accounts, no tracking." (`body`, `text.secondary`).
- Rows: What's new, How to save from X, Source code, Report a problem (GitHub issue template), Privacy, Open-source licenses.
- The independence footer.

**What's new:** a list of releases, newest first. Version (`headline`) + date (`footnote`), then bullets (`body`).

**Privacy:** plain text, `body`, maximum width 560:

> X Video has no accounts, no ads and no analytics.
> It only talks to X, to fetch the posts you ask for.
> Your history and saved files stay on this phone. Clearing them in Settings removes them from X Video.
> Clipboard suggestions are checked on your phone and never sent anywhere.

**Licenses:** a plain list of packages and license names. Tapping one opens the license text on a pushed page in `mono` 12/17.

### 7.6 Onboarding (first run)

- **No separate onboarding flow and no pager.** First run is `Save.firstRun`: one rich screen (§6.29) whose working Dock *is* the tutorial. The user can paste right away.
- **Share-entry first runs skip it.** If the very first launch is a share from X, the user lands in `Save.resolving`. The onboarding never appears, and the privacy line shows once in `done`.
- **Permissions in context:** no pre-prompt screens.
  - iOS: the first save triggers the system's add-only Photos prompt during "Saving to Photos…". Allow → `done`. Don't Allow → `Save.failedTransfer.permission_denied` (§8). The file stays in the Library so **Share instead** works.
  - Android 10+: saving to the `Pictures/X Video` album needs no permission.
  - Android 7–9: the first save triggers the storage permission prompt, with the same branches.
- **Share help** (`/share-help` sheet), reachable from the header `?`, the tip card, the empty Library, the onboarding link and About:

```
                  ─────
 Save from X in one tap                              title3

 (1)  In X, open the post and tap Share              body, 32 pt number discs
 (2)  Tap "Share via…"
 (3)  Pick X Video
      iOS: not in the row? Scroll to the end, tap More,
      and turn on X Video.
      Android: long-press X Video and tap Pin to keep
      it at the front.

 Or tap "Copy link" in X, then come back and tap
 Paste.                                              footnote, text.secondary

 [                 Got it                 ]          M primary, closes the sheet
```

Each platform shows only its own line in step 3. Step 4 adapts to the auto-save setting: "It's saved right away" when on, or "The post opens here. Tap Save." when off.

### 7.7 Global crash screen

The existing `src/components/app-error.tsx` stays theme-independent (it must not import tokens, fonts or stores that might be what crashed). This spec updates its look and adds two actions.

**Wireframe: Crash screen (root ErrorBoundary)**

```
┌─────────────────────────────────────────────────┐
│                                                 │
│                                                 │
│                                                 │
│                  {circle-alert}                 │  40 pt, text.secondary
│                                                 │
│              Something went wrong               │  title1
│                                                 │
│     X Video hit an unexpected problem. Your     │  body
│              saved videos are safe.             │
│                                                 │
│                [   Try again   ]                │  M primary (retry)
│               Copy error details                │  tertiary
│               Report a problem  ->              │  tertiary, opens GitHub
│                                                 │
│                                                 │
└─────────────────────────────────────────────────┘
```

| Element | Light | Dark |
|---|---|---|
| Background | `#F4F5F7` | `#0A0B0D` |
| Icon `circle-alert` 40, stroke 1.5 (inline SVG, not lucide, so it doesn't depend on it) | `#4D525C` | `#A8ADB6` |
| Title "Something went wrong", 28/34 700 | `#0B0C0F` | `#F3F4F6` |
| Body, 16/22 | `#4D525C` | `#A8ADB6` |
| Primary **Try again** (M, pill, minimum width 160) | `#0B0C0F` with white label | `#C8F031` with `#0B0C0F` label |
| Tertiary **Copy error details** | `#0B0C0F` 600 | `#F3F4F6` 600 |
| Tertiary **Report a problem** | same | same |

- **Bodies:** app-level "X Video hit an unexpected problem. Your saved videos are safe." Screen-level "This screen hit an unexpected problem. Your saved videos are safe." The screen-level boundary keeps the tab bar usable.
- **Copy error details** copies `X Video {version} ({build}) · {iOS|Android} {osVersion} · {error.name}: {error.message}`. No URLs, no post IDs, no personal data. Toast-free (the boundary has no toast system), so the button label changes to "Copied" for 2 s.
- **Report a problem** opens the GitHub "new issue" page with the title `Crash: {error.name}` and a body containing only the version and platform. The user sees everything before sending.
- **Try again** calls `retry()`. The splash is hidden if it was still up (existing behavior).

### 7.8 Offline

Detected with `src/core/network.ts` (`useIsOffline`, `onReconnect`).

| Where | Behavior |
|---|---|
| Save, idle or typing | OfflineBanner. Detection still works (it's local). Paste or share → `Save.failedResolve.offline`, which resolves automatically on reconnect. |
| Save, resolving | Becomes `failedResolve.offline` |
| Save, active | `Save.active.offline`: the Fill freezes and resumes on reconnect |
| Library | Banner. Local files play. Re-downloads wait ("Waiting for connection") and start on reconnect. |
| Player | Unchanged for local files. **Download again** waits. |
| Settings | No banner (nothing there needs the network). Source code and Report open the browser, which handles its own offline page. |
| Share entry | Lands in `failedResolve.offline` and finishes on reconnect without another tap |

The banner shows on the Save and Library tabs only. Going back online cross-fades the banner to "Back online" for 1500 ms (§6.20).

### 7.9 Sheets

- **Quality** (`/quality`): §6.14.
- **Transfers** (`/transfers`, detents 0.5 and 1):
  - Title "Transfers".
  - Section "In progress": one DownloadCard per active batch, with "Cancel all" (×) per card.
  - Section "Done": the last 10 finished batches from this session as compact rows ("4 items · Saved 2 min ago", or "1 failed · Retry").
  - Tertiary "Clear finished".
  - Empty: EmptyState "No transfers right now".
  - Canceling a batch here uses the same Undo toast, shown inside the sheet above its bottom edge.
- **Details** (`/details/[id]`): title "Details". A two-column list, labels in `footnote` `text.secondary` and values in `mono` (selectable):

| Label | Example |
|---|---|
| Post | x.com/nasa/status/1867…0423 |
| Author | NASA (@nasa) |
| Posted | Dec 11, 2026, 14:02 |
| Saved | Dec 11, 2026, 14:05 |
| Type | Video (1 of 2 in the post) |
| Quality | 1080p · 2.2 Mbps |
| Dimensions | 1920 × 1080 |
| Duration | 1:54 |
| Size | 24.1 MB |
| File | x-video-nasa-1867…0423-1.mp4 |
| In Photos | Yes |

  Actions: **Copy link** (secondary M), **Open in X** (tertiary), **Delete** (destructive M, closes the sheet and shows Undo).
- **Share help** (`/share-help`): §7.6.

---

## 8. Error catalog

### 8.1 Rules for every error

- **Where it shows.** Resolve errors replace the PostCard with ErrorCard A, with the primary action in the Dock. Transfer errors appear as a Dock notice (B) while the card stays. Typing-time problems are inline hints (C). Library and Player problems are toasts (D) or row states.
- **Primary action in the thumb zone.** Every error has one primary action in the Dock, and the input stays editable, so pasting a new link always works.
- **Never a sign-in.** No error offers, mentions or implies signing in, logging in, accounts or cookies, including protected, age-restricted and sensitive posts. Those are explained as X's choice, kindly and finally.
- **X's own words.** When X gives a reason (`xReason`), it appears in the "X says" block, quoted and unedited.
- **Tone.** Plain, short, no blame, no exclamation marks, no error codes on screen (codes go to "Copy error details" only).
- **Tints.** Icon disc and notice colors come from the status family named in each row: W = warning, D = danger, I = info.

### 8.2 Resolve errors (ErrorCard A + Dock primary)

| Code | Icon (tint) | Title | Body | Dock primary | Card secondary | Auto-retry | Haptic |
|---|---|---|---|---|---|---|---|
| `invalid_link` (shared text with no link) | `link-2-off` (W) | No link in what you shared | Share a post from X, or copy its link and tap Paste. | **Got it** → idle | How to save from X | — | `warning` |
| `not_x_link` (pasted or shared) | `link-2-off` (W) | That's a {site} link / That's not an X link | X Video only saves videos from posts on X. | **Try another link** | — | — | `warning` |
| `unsupported_x_link` (pasted or shared) | `circle-slash` (W) | per `what`, §8.3 | per `what`, §8.3 | **Try another link** | Open in X | — | `warning` |
| `not_found` | `search-x` (D) | This post doesn't exist anymore | It may have been deleted, or the link is incomplete. | **Try another link** | Open in X | — | `error` |
| `unavailable` | per reason, §8.4 | per reason | per reason, plus "X says" when given | **Try another link** | Open in X | — | `warning` |
| `no_media` | per kind, §8.5 (I) | per kind | per kind | **Try another link** | Open in X | — | `warning` |
| `rate_limited` | `hourglass` (W), 64 disc with draining ring | X needs a short break | Too many requests in a short time. Trying again in {s} s. | **Retry now · 0:24** (live) | — | Yes, when the countdown ends (`retryAfterMs`, default 30 s, at most 90 s). After a third limit in a row, the body becomes "X is still busy. Trying again every {s} s." | `warning` (first time only) |
| `offline` | `wifi-off` (W) | You're offline | X Video will find the post as soon as you're back online. | **Retry** | — | Yes, on reconnect. Caption "Waiting for connection…". | `warning` |
| `network` | `cloud-off` (W) | Couldn't reach X | Check your connection and try again. | **Try again** | — | One silent retry after 2 s before this card shows (the skeleton stays, caption "Still looking…"); then on reconnect | `warning` |
| `x_changed` | `wrench` (D) | X changed something on their side | X Video needs an update to read this post. Updates usually follow within days. | **Check for updates** (GitHub Releases) | Report a problem | — | `error` |
| `unknown` | `circle-help` (D) | Something went wrong | That wasn't supposed to happen. Try again, and if it keeps happening, let us know. | **Try again** | Report a problem | — | `error` |

- **Caption row while a resolve error shows:** rate limit "Retrying in 24 s"; offline "Waiting for connection…"; empty otherwise.
- **Input leading icon:** stays `circle-check` when the link itself was fine (the problem is X's answer), and is `link-2-off` for `invalid_link`, `not_x_link` and `unsupported_x_link`.
- **Try another link** clears the input and returns to `idle`. On Android with a fresh copied link it goes straight to resolving; on iOS the Paste control is back in the same spot.
- **Open in X** calls `Linking.openURL(url)` (the X app if installed, otherwise the browser).

### 8.3 `unsupported_x_link` and typing hints by kind

Typing hints appear inline (variant C) with no haptic. A paste or share of the same input shows ErrorCard A using the "card" columns. The card body is "Open a post on X and copy its link, or share the post to X Video." unless a different body is given.

| Parsed as | Inline hint (typing) | Card title | Card body (if different) |
|---|---|---|---|
| `x_other: profile` | That's an X profile, not a post | That's an X profile, not a post | — |
| `x_other: space` | That's an X Space. Spaces can't be saved. | That's an X Space | Spaces are live audio, so there's no video to save. |
| `x_other: broadcast` | That's a live broadcast. It can't be saved. | That's a live broadcast | X doesn't offer live broadcasts as files, so there's nothing to download. |
| `x_other: list` | That's an X list, not a post | That's an X list, not a post | — |
| `x_other: community` | That's an X community, not a post | That's an X community, not a post | — |
| `x_other: search` | That's an X search, not a post | That's an X search, not a post | — |
| `x_other: hashtag` | That's a hashtag, not a post | That's a hashtag, not a post | — |
| `x_other: article` | That's an X article. Articles can't be saved. | That's an X article | Articles can't be saved. If it has a video, open that video's post and copy its link. |
| `x_other: messages` | That's a link to messages, not a post | That's a link to messages | X Video saves media from public posts. Copy the link of a post instead. |
| `x_other: home` | That's X's home page. Open a post and copy its link. | That's X's home page | Open a post, then copy its link. |
| `x_other: other` | That's an X page, not a post | That's an X page, not a post | — |
| `other_site` (known) | That's a {site} link. X Video only saves from X. | That's a {site} link | X Video only saves videos from posts on X. |
| `other_site` (unknown) | Only X links are supported | That's not an X link | X Video only saves videos from posts on X. |
| `invalid` (after Find or Go) | Paste a link to a post on X | — (inline only, plus shake and the `warning` haptic) | — |
| `short_link` | Short link. Tap Find post to open it. | — (it resolves: "Opening link…") | — |
| `post` | Looks like an X post (with a media number: "Looks like an X post · video 2") | — | — |
| bare ID | Looks like a post ID | — | — |

### 8.4 `unavailable` by reason

The primary is **Try another link** and the secondary **Open in X** for every reason, with the `warning` haptic. When X gave a reason, the "X says" block shows it. None of these copy lines, and nothing near them, mentions signing in.

| Reason | Icon (tint) | Title | Body |
|---|---|---|---|
| `suspended` | `ban` (D) | This account is suspended | X suspended the account that posted this, so its media can't be saved. |
| `protected` | `lock` (W) | This account's posts are protected | Only approved followers can see them, so X Video can't reach this post. |
| `age_restricted` | `shield-alert` (W) | X limits who can see this post | X restricts this post by age, so its media isn't available to X Video. |
| `sensitive` | `eye-off` (W) | X is hiding this post's media | X marked it as sensitive and doesn't share the media outside its app. |
| `withheld` | `globe-lock` (W) | Not available in your region | X withheld this post in your country. |
| `violated_rules` | `gavel` (D) | Removed by X | X removed this post for breaking its rules. |
| `deleted` | `trash-2` (D) | This post was deleted | The author deleted it, so its media is gone too. |
| `media_removed` | `image-off` (D) | The media was removed | X disabled the media in this post, often after a copyright report. The post itself is still up. |
| `other` | `circle-slash` (W) | This post isn't available | X isn't showing this post right now. |

### 8.5 `no_media` by kind

Info tint, `warning` haptic, primary **Try another link**, secondary **Open in X**.

| Kind | Icon | Title | Body |
|---|---|---|---|
| `text_only` | `text` | No video in this post | It's text only, so there's nothing to save. |
| `broadcast` | `radio` | Live broadcasts can't be saved | This post links to a live broadcast, which X doesn't offer as a file. |
| `space` | `audio-lines` | Spaces can't be saved | This post links to an X Space, which is live audio. |
| `link_card` | `newspaper` | No video in this post | It only has a link preview. Any video lives on the linked site. |
| `poll` | `vote` | No video in this post | It's a poll, so there's nothing to save. |
| `stream_only` | `cast` | This video can't be saved | X only streams it, so there's no file to download. |

### 8.6 Transfer errors (Dock notice B + Dock primary)

The card and media stay on screen. The Fill freezes, then turns into the primary button (§4.3).

| Code | Notice (tint, icon) | Title | Body | Dock primary | Side slot | Auto-retry | Haptic |
|---|---|---|---|---|---|---|---|
| `download_failed` | D, `circle-alert` | Download stopped at {p}% | The connection to X dropped. | **Retry** | × dismiss → ready | One silent retry after 1.5 s before this notice shows (caption "Reconnecting…") | `error` |
| `offline` (during a transfer) | W, `wifi-off` | You're offline | Download resumes when you're back. | The Fill stays (paused) | Cancel × | Yes, on reconnect | `warning` |
| `storage_full` | D, `hard-drive` | Not enough space | This needs about {size} free. Free up space on your phone, or clear Library files. | **Manage storage** → Settings › Storage | × | No. When the user comes back with enough space, the primary becomes **Retry**. | `error` |
| `permission_denied` (iOS) | W, `lock-keyhole` | X Video can't add to Photos | Allow access in Settings, or share the video instead. | **Open Settings** (`Linking.openSettings()`) | `share` "Share instead" | Yes: when the app returns to the foreground with permission granted, the save reruns by itself (`success` haptic). | `warning` |
| `permission_denied` (Android 7–9) | W, `lock-keyhole` | X Video can't save to your gallery | Allow storage access in Settings, or share the video instead. | **Open Settings** | `share-2` "Share instead" | Same | `warning` |
| `save_failed` | D, `image-off` | Couldn't save to Photos (Android: "Couldn't save to Gallery") | The download worked, but Photos didn't accept the file. | **Share instead** | `rotate-ccw` "Try again" | — | `error` |
| `unknown` | D, `circle-help` | Something went wrong | The save didn't finish. | **Retry** | × | — | `error` |
| partial batch (not a code) | W, `triangle-alert` | Saved {k} of {n} | {m} couldn't download. | **Retry {m} item(s)** | × accept → done | — | `warning` |

**The file is kept whenever saving fails** (permission or Photos error). The downloaded file stays in the Library so that **Share instead** and a later **Save to Photos again** work, even if "Keep a copy" is off.

### 8.7 Cancellation

`cancelled` is never shown as an error.

| Event | Feedback |
|---|---|
| Cancel × during a download | The Fill retracts (§4.3) and the toast reads "Download canceled" + **Undo** (5 s). Undo restarts the download. Haptic `tap`. |
| Cancel a batch | Toast "Canceled 4 downloads" + **Undo** (8 s). Items already saved stay saved; the toast says "Canceled 2 of 4. 2 were already saved." + **Undo** |
| Cancel while resolving (× in the input) | Back to `typing` with the text kept. No toast. |

### 8.8 Library and Player errors

| Situation | Where | Copy | Action |
|---|---|---|---|
| Re-download failed (network) | Row | Couldn't download · Tap to retry | Tap retries |
| Re-download: the post is now unavailable or gone | Row | The §8.4 title, e.g. "This post was deleted" | None; the row keeps working for Details and Delete |
| Re-download: not enough space | Toast | Not enough space for this file | **Manage** → Storage |
| Save to Photos again: no permission | Toast | Photos access is off (Android: "Gallery access is off") | **Settings** |
| Save to Photos again: failed | Toast | Couldn't save to Photos | **Share** |
| Player can't decode the file | In the Player | Can't play this file / It may be damaged. Download it again to replace it. | **Download again** |
| Player: the file is missing | In the Player | This file was removed / It's still in your history. Download it again to watch. | **Download again** |
| Opening X or a link failed | Toast | Couldn't open the link | — |
| Clipboard couldn't be read | Silent | — | — |

---

## 9. Loading catalog

### 9.1 Launch and splash

| Phase | What shows | Duration |
|---|---|---|
| Native splash | Brand glyph (§13) on `#F4F5F7` (light) / `#0A0B0D` (dark) | Until settings and the Library are hydrated. The existing cap is 2500 ms; typically under 300 ms. |
| Splash → app | iOS 250 ms fade; Android 12+ system exit | — |
| First frame | Fully laid out (header, recents, Dock). Nothing in it waits on a network request or shows a spinner. | — |
| Thumbnails | From the memory and disk cache: instant. Otherwise a `bg.field` placeholder that fades to the image in 150 ms. | As loaded |

### 9.2 Resolving a post

| Time since the link arrived | Primary (Dock) | Caption | Canvas |
|---|---|---|---|
| 0 | `loader-circle` + "Finding post…" ("Opening link…" for t.co until it redirects) | "Finding post…" | Skeleton (fades in starting at 60 ms; visible before 100 ms) |
| 3 s | same | "Still looking…" | same |
| 7 s | same | "Slow connection. Still trying…" | Footnote in the skeleton under the hero: "This is taking longer than usual. Your connection might be slow." |
| 20 s | — | — | The UI gives up and shows `network` (§8.2) |
| any time | × in the input cancels → `typing` | | |
| rate-limit auto-retry | "Trying again…" | "Retrying now" | The ErrorCard cross-fades back to the skeleton |

**Prefetch on ready.** As soon as the post resolves, call `Image.prefetch` on the avatar and the large thumbnails, so images are usually decoded by the time the card fades in.

### 9.3 Download phases

| Phase | Fill (Dock) | Caption | Notes |
|---|---|---|---|
| Starting (before the first byte) | 56 pt seed, "0%" · "Starting…" | "Connecting to X…" | Shown at least 150 ms, so a fast start doesn't flicker |
| Downloading | Fill at p, "40%" · "12.4 of 31.0 MB" | "2.1 MB/s · 9 s left" | §9.4 |
| Downloading, batch | "46%" · "2 of 4 saved" | "54.2 of 118 MB · 3.1 MB/s · 21 s left" | Tiles show their own rings |
| Paused (offline) | Frozen, "Paused · 42%" | "Waiting for connection…" | Resumes by itself |
| Reconnecting (silent retry) | Frozen, "42%" | "Reconnecting…" | Up to 1.5 s, then `download_failed` |
| Saving | 100%, "Saving to Photos…" | "31.0 MB downloaded" | At least 350 ms. After 3 s the caption reads "Photos is taking a moment…". After 30 s → `save_failed`. |
| Done | Disc → check → done layout | "In Photos › Recents" | §4.3 |

### 9.4 Number formats

All numbers use tabular figures. Sizes are decimal (1 MB = 1,000,000 bytes, matching what Photos and file managers show). The engine's `format.ts` helpers are the source of truth.

| Quantity | Rule | Examples |
|---|---|---|
| Size (single value) | `formatBytes`: one decimal under 10, integer from 10 up; KB integer | 820 KB · 2.4 MB · 24 MB · 1.2 GB |
| Estimated size | "~" prefix | ~24 MB |
| Progress pair | Both numbers in the total's unit. One decimal while the total in that unit is under 100, integers from 100 up. GB always 2 decimals. | 0.4 of 31.0 MB · 12.4 of 31.0 MB · 124 of 310 MB · 0.42 of 1.24 GB · 640 of 980 KB |
| Progress pair, estimated total | "~" on the total | 12.4 of ~31 MB |
| Progress, unknown total | Done bytes only | 12.4 MB |
| Percent | Floor; "100%" only when finished; estimated totals cap at 95% (core) | 0% · 40% · 95% |
| Speed | `formatSpeed`. Exponential moving average (α = 0.3 per update, about 2 s of memory). Hidden for the first 1 s. | 840 KB/s · 2.1 MB/s |
| Time left | `formatEta` from the smoothed speed. Shown only after the estimate has been stable for 1.5 s. Under 2 s: "Almost done". Hidden when the total is unknown. | 9 s left · 2 min left · 1 h 5 min left |
| Duration | `formatDuration` | 0:07 · 1:54 · 1:02:13 |
| Counts | `formatCount` | 987 · 33.7K · 1.2M |
| Single caption | "{speed} · {eta}" | 2.1 MB/s · 9 s left |
| Batch caption | "{done} of {total} · {speed} · {eta}" | 54.2 of 118 MB · 3.1 MB/s · 21 s left |
| Full line (screen readers, Transfers sheet) | "{done} of {total} · {speed} · {eta}" | 12.4 of 31.0 MB · 2.1 MB/s · 9 s left |

**Update cadence:** the Fill's width follows every progress tick (about 120 ms, tweened over 130 ms). Byte and percentage labels change at most 4 times per second; speed and ETA at most once per second. This keeps text readable and cheap.

### 9.5 Cancellation

- Feedback is immediate: the network request is aborted and the partial file deleted (core). The Fill retracts in 220 ms and the Dock is back in `ready` with the same post.
- The Undo toast lasts 5 s (8 s for batches). Undo starts again from 0%.
- Items of a batch that were already saved stay saved (§8.7).

### 9.6 Other loading

| Where | Loading look |
|---|---|
| Avatars | `bg.field` circle → image (150 ms fade). On failure: `bg.field` with `user` 20 in `text.tertiary`. |
| Library thumbnails | Cached image. On failure or offline: `bg.field` tile with `film` / `image` 20 in `text.tertiary`. |
| Player | Poster at once. Spinner (32, white) only after 300 ms without the first frame, or after 500 ms of stalled playback. |
| Library re-download | Ring on the thumbnail + "Downloading… 42%" |
| Storage page | "Calculating…" (`title3`, `text.tertiary`), then the number. No spinner. |
| Transfers sheet | Live DownloadCards; nothing extra |
| Settings toggles | Instant. No spinners anywhere in Settings. |

---

## 10. Copy deck

### 10.1 Voice

- **Short, plain, calm.** Sentence case everywhere, including buttons and titles. No exclamation marks. No blame ("That's a profile", not "You pasted a profile").
- **Words:**
  - "post", never "tweet"; "X", never "Twitter".
  - "save" for what the user does, "download" only for the transfer itself.
  - "Photos" on iOS, "Gallery" on Android (every string with a platform variant below).
- **Never:** "sign in", "log in", "account login", "cookie", "authenticate", or "unlock" as a fix. The only place "account" appears is the privacy promise ("No accounts") and X's own statuses ("This account is suspended", "This account's posts are protected").
- **Typography:**
  - "…" (U+2026) for in-progress states, " · " (spaced middle dot) as a separator, and a space before units ("24 MB", "9 s").
  - Curly quotes “ ” around search queries and X's own words in the "X says" block.
  - Straight apostrophes are fine.
- **Numbers** always come from the formatters in §9.4.
- **Plurals** use `Intl.PluralRules('en-US')`: `{n} item` / `{n} items`.
- All strings live in `src/copy/strings.ts`. Placeholders use `{name}`; `{Type}` means a capitalized media type ("Video", "GIF", "Photo") and `{type}` a lowercase one.

### 10.2 Strings

```ts
// src/copy/strings.ts (proposed shape; values are final copy)
export const strings = {
  app: { name: 'X Video' },
  tabs: { save: 'Save', library: 'Library', settings: 'Settings' },
  header: { help: 'How to save from X' },

  onboarding: {
    title: 'Save X videos in two taps',
    step1: 'In X, tap Share on a post',
    step2: 'Pick X Video, or copy the link and tap Paste here',
    step3: { ios: 'It lands in Photos', android: 'It lands in your Gallery' },
    privacy: 'No accounts. No tracking. Everything stays on your phone.',
    howSharing: 'How sharing works',
  },

  recents: { title: 'Recent', seeAll: 'See all', empty: 'Saved videos show up here' },
  tip: {
    title: 'Fastest: share from X',
    body: 'In X, tap Share → X Video. The post opens here, ready to save.',
    action: 'Show me',
    dismiss: 'Dismiss tip',
  },

  dock: {
    placeholder: 'Paste an X link',
    placeholderNext: 'Paste the next link',
    clear: 'Clear link',
    hint: {
      ios: "Copy a post's link in X, then tap Paste",
      android: "Copy a post's link in X, then tap Paste link",
    },
    pasteAndroid: 'Paste link',          // iOS uses the system Paste control and its system label
    clipboardEmpty: "Nothing to paste yet. Copy a post's link in X first.",
    find: 'Find post',
    finding: 'Finding post…',
    opening: 'Opening link…',
    stillLooking: 'Still looking…',
    slow: 'Slow connection. Still trying…',
    slowNote: 'This is taking longer than usual. Your connection might be slow.',
    retrying: 'Trying again…',
    retryingCaption: 'Retrying now',
    suggestion: 'You copied a link · Tap Paste',      // iOS
    suggestionDismiss: 'Dismiss suggestion',
    source: 'From your clipboard',                    // Android
    sourceDismiss: 'Not now',
    detected: 'Looks like an X post',
    detectedMedia: 'Looks like an X post · {type} {n}', // "· video 2"
    detectedId: 'Looks like a post ID',
    shortLink: 'Short link. Tap Find post to open it.',
    invalid: 'Paste a link to a post on X',
    otherSite: "That's a {site} link. X Video only saves from X.",
    otherSiteUnknown: 'Only X links are supported',
    // x_other hints: see errors.unsupported_x_link.<what>.hint
  },

  ready: {
    saveVideo: 'Save video',
    saveGif: 'Save GIF',
    savePhoto: 'Save photo',
    saveVideos: 'Save {n} videos',
    saveGifs: 'Save {n} GIFs',
    savePhotos: 'Save {n} photos',
    saveItems: 'Save {n} items',               // mixed types
    selectItems: 'Select items to save',      // nothing selected (disabled)
    chooseQuality: 'Choose quality',          // "Ask every time"
    size: '{size}',                           // shown after the label as " · 24 MB"
    caption: {
      best: { ios: 'Best quality · Saves to Photos', android: 'Best quality · Saves to Gallery' },
      saver: { ios: 'Data saver · Saves to Photos', android: 'Data saver · Saves to Gallery' },
      libraryOnly: 'Best quality · Saves to Library',
      gif: { ios: 'Saves to Photos as a looping video', android: 'Saves to Gallery as a looping video' },
      photo: { ios: 'Full size · Saves to Photos', android: 'Full size · Saves to Gallery' },
      quoted: "{Type} from @{handle}'s quoted post",
      selection: '{k} of {n} selected · {size}',
      none: 'Tap items to choose what to save',
      ask: 'Pick a quality to save',
      unavailable: { one: "1 item isn't available", other: "{n} items aren't available" },
      auto: 'Saving automatically · Tap × to cancel',
    },
    qualityChip: 'Quality: {label}',
    qualityChipHint: 'Opens quality options',
  },

  post: {
    more: 'more',
    replyingTo: 'Replying to @{handle}',
    quoted: "{Type} from @{handle}'s quoted post",
    sensitiveTitle: 'Sensitive content',
    sensitiveBody: 'X marked this post as sensitive',
    show: 'Show',
    saved: 'Saved',
    menu: { openInX: 'Open in X', copyLink: 'Copy link', copyText: 'Copy text', shareLink: 'Share link' },
    moreOptions: 'More options for this post',
    verified: { blue: 'verified account', business: 'verified organization', government: 'government account' },
  },

  time: {
    now: 'now', minutes: '{n}m', hours: '{n}h',          // "Mar 3", "Mar 3, 2024" via Intl.DateTimeFormat
    spokenNow: 'just now', spokenMinutes: '{n} minutes ago', spokenHours: '{n} hours ago',
  },

  quality: {
    title: 'Quality',
    subtitle: 'For this video · {duration}',
    titleBatch: 'Quality for {n} videos',
    best: 'Best',                       // tag, rendered uppercase
    dataSaver: 'Data saver',            // tag, rendered uppercase
    bestAvailable: 'Best available',
    upTo: 'Up to {label} · {size}',
    saverRange: '480p or lower · {size}',
    tech: '{width} × {height} · {bitrate}',
    footer: 'Tap a quality to save it. Sizes are estimates.',
    rowA11y: '{label}, {tag}, about {size}. Saves in this quality.',
  },

  progress: {
    starting: 'Starting…',
    connecting: 'Connecting to X…',
    reconnecting: 'Reconnecting…',
    pair: '{done} of {total}',
    batchSaved: '{k} of {n} saved',
    saving: { ios: 'Saving to Photos…', android: 'Saving to Gallery…', library: 'Saving…' },
    savingSlow: { ios: 'Photos is taking a moment…', android: 'Gallery is taking a moment…' },
    downloaded: '{size} downloaded',
    paused: 'Paused · {p}%',
    pausedCaption: 'Paused at {p}%',
    stoppedAt: 'Stopped at {p}%',
    waiting: 'Waiting for connection…',
    almostDone: 'Almost done',
    cancel: 'Cancel download',
    cancelAll: 'Cancel all',
  },

  done: {
    title: { ios: 'Saved to Photos', android: 'Saved to Gallery', library: 'Saved to Library' },
    titleMany: { ios: 'Saved {n} items to Photos', android: 'Saved {n} items to Gallery' },
    where: { ios: 'In Photos › Recents', android: 'In Gallery › X Video', library: 'In Library' },
    saveAnother: 'Save another',
    play: 'Play',
    share: 'Share',
    backToX: 'Back to X',
    privacyOnce: 'Saved privately. No account, no tracking.',
    autoSaveInfo: 'Auto-save is on for shared links',
  },

  partial: {
    title: 'Saved {k} of {n}',
    body: { one: "1 couldn't download.", other: "{m} couldn't download." },
    retry: { one: 'Retry 1 item', other: 'Retry {m} items' },
  },

  toast: {
    undo: 'Undo',
    restored: 'Restored',
    canceled: 'Download canceled',
    canceledMany: 'Canceled {n} downloads',
    canceledPartial: 'Canceled {k} of {n}. {s} were already saved.',
    deleted: 'Deleted',
    deletedMany: 'Deleted {n} items',
    fileRemoved: "File removed. It's still in your history.",
    filesRemoved: 'Removed {n} files',
    filesCleared: 'Library files cleared',
    historyCleared: 'History cleared',
    linkCopied: 'Link copied',
    textCopied: 'Text copied',
    copied: 'Copied',
    savedAgain: { ios: 'Saved to Photos', android: 'Saved to Gallery' },
    itemMissing: "That item isn't in your Library anymore",
    openFailed: "Couldn't open the link",
    noSpace: 'Not enough space for this file',
    noAccess: { ios: 'Photos access is off', android: 'Gallery access is off' },
    saveFailed: { ios: "Couldn't save to Photos", android: "Couldn't save to Gallery" },
    actions: { manage: 'Manage', settings: 'Settings', share: 'Share' },
  },

  offline: { title: "You're offline", detail: "Saves resume when you're back", back: 'Back online' },

  transfers: {
    pillOne: 'Saving video · {p}%',
    pillMany: 'Saving {n} items · {p}%',
    pillWaiting: 'Waiting for connection · {p}%',
    pillDone: { one: 'Saved 1 item', other: 'Saved {n} items' },
    pillFailed: { one: '1 save failed · Review', other: '{n} saves failed · Review' },
    title: 'Transfers',
    inProgress: 'In progress',
    finished: 'Done',
    clearFinished: 'Clear finished',
    header: '@{handle} · {n} items',
    finishedRow: '{n} items · Saved {ago}',
    emptyTitle: 'No transfers right now',
    emptyBody: 'Saves in progress show up here.',
    row: { waiting: 'Waiting', saving: 'Saving…', saved: 'Saved', failed: 'Failed', canceled: 'Canceled', unavailable: 'Unavailable', retry: 'Retry' },
  },

  library: {
    title: 'Library',
    search: 'Search by name or text',
    filters: { all: 'All', videos: 'Videos', gifs: 'GIFs', photos: 'Photos' },
    summary: '{n} items · {size} on this phone',
    summaryFiltered: '{k} of {n} items · {size}',
    summaryNoFiles: '{n} items · no files on this phone',
    sections: { today: 'Today', yesterday: 'Yesterday', thisWeek: 'Earlier this week' }, // months: "December 2026"
    viewList: 'Show as list',
    viewGrid: 'Show as grid',
    select: 'Select', selectAll: 'Select All', deselectAll: 'Deselect All', done: 'Done',
    selected: '{n} selected',
    bulk: {
      share: 'Share',
      save: { ios: 'Save to Photos', android: 'Save to Gallery' },
      removeFiles: 'Remove Files',
      delete: 'Delete',
    },
    menu: {
      play: 'Play',
      share: 'Share',
      saveAgain: { ios: 'Save to Photos again', android: 'Save to Gallery again' },
      openInX: 'Open post in X',
      copyLink: 'Copy link',
      details: 'Details',
      removeFile: 'Remove file',
      delete: 'Delete',
    },
    types: { video: 'Video', gif: 'GIF', photo: 'Photo' },
    meta: '{Type} · {quality} · {size}',            // photos/GIFs omit quality
    metaPart: '{i} of {n}',
    fileRemoved: 'File removed',
    downloadAgain: 'Tap to download again',
    redownloading: 'Downloading… {p}%',
    redownloadFailed: "Couldn't download · Tap to retry",
    waiting: 'Waiting for connection',
    swipeDelete: 'Delete',
    empty: {
      title: 'Nothing saved yet',
      body: 'Videos, GIFs and photos you save from X show up here.',
      step1: 'Share a post from X to X Video',
      step2: 'Or copy its link and tap Paste',
      action: 'How to save from X',
      goToSave: 'Go to Save',
    },
    filteredEmpty: {
      videos: 'No videos yet', gifs: 'No GIFs yet', photos: 'No photos yet',
      body: '{Types} you save show up here.',
      showAll: 'Show all',
    },
    searchEmpty: { title: 'No matches for “{q}”', body: 'Search looks at names, handles and post text.' },
  },

  player: {
    close: 'Close', play: 'Play', pause: 'Pause', replay: 'Replay',
    mute: 'Mute', unmute: 'Unmute', fullScreen: 'Full screen', more: 'More options',
    share: 'Share',
    saveAgain: { ios: 'Save to Photos', android: 'Save to Gallery' },
    openInX: 'Open in X',
    delete: 'Delete',
    gif: 'GIF',
    counter: '{i} of {n}',
    cantPlayTitle: "Can't play this file",
    cantPlayBody: 'It may be damaged. Download it again to replace it.',
    removedTitle: 'This file was removed',
    removedBody: "It's still in your history. Download it again to watch.",
    downloadAgain: 'Download again',
    downloading: 'Downloading… {p}%',
  },

  details: {
    title: 'Details',
    labels: {
      post: 'Post', author: 'Author', posted: 'Posted', saved: 'Saved', type: 'Type',
      quality: 'Quality', dimensions: 'Dimensions', duration: 'Duration', size: 'Size', file: 'File',
      inPhotos: { ios: 'In Photos', android: 'In Gallery' },
    },
    typeOf: '{Type} ({i} of {n} in the post)',
    yes: 'Yes', no: 'No',
    copyLink: 'Copy link', openInX: 'Open in X', delete: 'Delete',
  },

  shareHelp: {
    title: 'Save from X in one tap',
    step1: 'In X, open the post and tap Share',
    step2: 'Tap "Share via…"',
    step3: 'Pick X Video',
    step3ios: 'Not in the row? Scroll to the end, tap More, and turn on X Video.',
    step3android: 'Long-press X Video and tap Pin to keep it at the front.',
    step4auto: "It's saved right away",
    step4manual: 'The post opens here. Tap Save.',
    alt: 'Or tap "Copy link" in X, then come back and tap Paste.',
    done: 'Got it',
  },

  settings: {
    title: 'Settings',
    sections: { saving: 'Saving', experience: 'Experience', storage: 'Storage', about: 'About' },
    quality: {
      title: 'Default quality', best: 'Best', dataSaver: 'Data saver', ask: 'Ask every time',
      footnote: 'Best picks the highest quality X offers. Data saver picks 480p or lower.',
    },
    saveToPhotos: { ios: 'Save to Photos automatically', android: 'Save to Gallery automatically' },
    keepCopy: {
      title: 'Keep a copy in Library',
      footnote: 'Lets you replay and share saves from X Video. Uses space on this phone.',
      forced: 'Always on while Save to Photos is off',
    },
    autoSave: {
      title: 'Auto-save when shared',
      footnote: 'Links you share to X Video save right away at your default quality. You can still cancel.',
    },
    clipboard: {
      title: 'Suggest copied links',
      footnote: 'When you copy an X link, X Video offers it the next time you open the app. Your clipboard never leaves your phone.',
    },
    haptics: 'Haptics',
    appearance: { title: 'Appearance', system: 'System', light: 'Light', dark: 'Dark' },
    storage: {
      row: 'Library storage', page: 'Storage', used: 'used by X Video on this phone',
      calculating: 'Calculating…', empty: 'Nothing stored yet',
      videos: 'Videos', gifs: 'GIFs', photos: 'Photos',
      note: { ios: 'Files saved to Photos are managed in the Photos app.', android: 'Files saved to Gallery are managed in your gallery app.' },
    },
    clearFiles: { title: 'Clear library files', footnote: 'Removes saved files from X Video. Your history stays, and nothing in Photos is touched.' },
    clearHistory: { title: 'Clear history', footnote: 'Removes every item from the Library, including its files.' },
    version: 'Version', whatsNew: "What's new", howTo: 'How to save from X',
    source: 'Source code', report: 'Report a problem', privacy: 'Privacy', licenses: 'Open-source licenses',
    footer: ["X Video is an independent app and isn't affiliated with X Corp.", 'No accounts. No ads. No tracking.'],
  },

  about: { tagline: 'Save videos from X. No accounts, no tracking.', version: 'Version {version} ({build})' },

  privacy: [
    'X Video has no accounts, no ads and no analytics.',
    'It only talks to X, to fetch the posts you ask for.',
    'Your history and saved files stay on this phone. Clearing them in Settings removes them from X Video.',
    'Clipboard suggestions are checked on your phone and never sent anywhere.',
  ],

  crash: {
    title: 'Something went wrong',
    appBody: 'X Video hit an unexpected problem. Your saved videos are safe.',
    screenBody: 'This screen hit an unexpected problem. Your saved videos are safe.',
    retry: 'Try again',
    copy: 'Copy error details',
    copied: 'Copied',
    report: 'Report a problem',
  },

  // errors.<code>[.<reason|kind|what>].{title, body, hint, primary, secondary}: values exactly as in §8.
  errorActions: {
    tryAnother: 'Try another link', tryAgain: 'Try again', retry: 'Retry', retryNow: 'Retry now · {mm:ss}',
    openInX: 'Open in X', gotIt: 'Got it', howTo: 'How to save from X',
    checkUpdates: 'Check for updates', report: 'Report a problem',
    manageStorage: 'Manage storage', openSettings: 'Open Settings', shareInstead: 'Share instead',
    retryItems: { one: 'Retry 1 item', other: 'Retry {m} items' },
  },
  errorCaptions: { retryingIn: 'Retrying in {s} s', waiting: 'Waiting for connection…', xSays: 'X says' },
} as const;
```

### 10.3 Adaptive label rules

| Selection | Save label |
|---|---|
| 1 video / GIF / photo | Save video / Save GIF / Save photo |
| n of one type | Save {n} videos / Save {n} GIFs / Save {n} photos |
| Mixed types | Save {n} items |
| None selected | Select items to save (disabled) |
| "Ask every time" | Choose quality |

- **Size suffix:** " · 24 MB" is appended when the size is known; "~" when it's estimated; nothing for photos with unknown size.
- **Width:** the size suffix drops first. At font scale ≥ 1.3 it moves to the caption.

### 10.4 Accessibility strings

| Element | Label | Hint / value |
|---|---|---|
| Dock | Save controls | — |
| SmartInput | X post link | Paste or type a link to a post on X |
| Save (primary) | Save video, about 24 megabytes | iOS: "Saves to Photos. Long-press for quality options." Android: "…to Gallery…" |
| Fill | Downloading video / Saving 4 items | Value: "40 percent, 12.4 of 31 megabytes, 9 seconds left" |
| Cancel | Cancel download | — |
| Milestones (announced) | Download 25 percent / 50 percent / 75 percent | — |
| Done (announced) | Saved to Photos (Saved to Gallery) | — |
| Tile | Video 2 of 4, 1 minute 54 seconds | Checkbox, checked / not checked |
| Library row | Video, 1 minute 54 seconds, by NASA, 2 hours ago. {text}. 24 megabytes, saved to Photos. | Opens the player |
| Toast | {message}. Undo available. | — |
| Rate limit primary | Retry now | Automatic retry in 24 seconds |
| TransferPill | Transfers: saving 3 items, 46 percent | Opens transfers |
| Scrubber | Playback position | Value "0:42 of 1:54", steps of 5 s |

**Spoken units:** KB → kilobytes, MB → megabytes, GB → gigabytes, MB/s → megabytes per second, "s left" → seconds left, "1:54" → "1 minute 54 seconds", "2h" → "2 hours ago", "@nasa" → "at nasa". Spoken strings never contain "·"; use commas.

---

## 11. Platform adaptations

### 11.1 Side by side

| Area | iOS | Android |
|---|---|---|
| Tabs | `NativeTabs` → UITabBar (Liquid Glass on iOS 26). SF Symbols. `tintColor` via `DynamicColorIOS`. | `NativeTabs` → Material 3 bottom navigation. `md` icons, volt-tinted indicator pill, ripple. |
| Paste | `ClipboardPasteButton` (UIPasteControl, iOS 16+), so the paste alert never appears. Props: `acceptedContentTypes={['plain-text', 'url']}`, `cornerStyle="capsule"`, `displayMode="iconAndLabel"`, `backgroundColor`/`foregroundColor` = `accent.fill`/`accent.on`. `style` with explicit `width` (measured Dock inner width) and `height: 56`. Fall back to a custom button if `isPasteButtonAvailable` is false. | Custom **Paste link** button, `Clipboard.getStringAsync()` on press |
| Copied-link detection | `hasUrlAsync()` on foreground (no alert) → suggestion notice | `getStringAsync()` on foreground → a fresh X post link auto-resolves (Android 12+ may show its own "pasted from clipboard" toast; expected) |
| Haptics | Taptic generators (§5) | `performAndroidHapticsAsync` with View haptic constants. Support differs by API level and manufacturer; unsupported constants are weaker or silent. Test on an Android 8 and an Android 14+ device. |
| Materials | GlassView (26+) / BlurView (16.4–18) | Solid surfaces only |
| Sheets | formSheet with grabber, detents, 28 pt corners, swipe to dismiss | formSheet as a bottom sheet with its own 56 dp title row and × (no native header); up to 3 detents; default elevation |
| Menus | `MenuView` → UIMenu with SF Symbols | `MenuView` → Material dropdown, text only |
| Switch, segmented | `@expo/ui` (UISwitch, UISegmentedControl) | `@expo/ui` (Material 3 Switch, segmented buttons) |
| Library header | Large title, `Stack.SearchBar`, `Stack.Toolbar` (right and bottom) | Native header, `headerRight` icon buttons, custom select-mode action bar |
| Press feedback | Scale 0.97 + pressed background | Ripple + pressed background, no scale |
| Share icon | `share` (box with arrow) | `share-2` (nodes) |
| Saving | Add-only Photos permission; items land in Recents (no album) | MediaStore album `Pictures/X Video`; no permission on 10+; storage permission on 7–9 |
| Copy | "Photos", system "Paste" label | "Gallery", "Paste link" |
| Returning to X after a share | System "‹ X" breadcrumb | **Back to X** button and Back (`BackHandler.exitApp()`) |
| Keyboard | The Dock sticks to the keyboard; the tab bar sits behind the keyboard | The keyboard covers the tab bar (`tabBarRespectsIMEInsets` stays false); the Dock sticks above the keyboard |
| Player | `VideoView`, `nativeControls={false}`; `enterFullscreen()` for landscape videos; no PiP | Same, plus `surfaceType="textureView"` so swipe-down transforms render correctly; no PiP |
| System bars | Status bar follows the theme; light over the Player | Edge-to-edge, transparent status and navigation bars; icons follow the theme; the content respects insets |
| Splash | expo-splash-screen, 250 ms fade | Android 12+ system splash (icon inside a circle), system exit |
| App icon | Full-bleed 1024 with light, dark and tinted variants | Adaptive foreground and background plus monochrome (themed icons on Android 13+) |
| Fonts | SF Pro, Dynamic Type | Roboto, font scale (with `includeFontPadding: false`) |

### 11.2 iOS versions

- **iOS 26+:** Liquid Glass tab bar and Dock. `minimizeBehavior="never"` keeps the bar steady under the Dock.
- **iOS 16.4–18:** `BlurView` Dock. Everything else is identical.
- **No zoom transitions.** `Link.AppleZoom` is alpha and has visible latency, which contradicts speed-first. The Player uses a fast fade with an instant poster instead.
- **Liquid Glass note:** `NativeTabs` `backgroundColor` has no effect on iOS 26, so don't rely on it. The tab tint is set with `DynamicColorIOS` so it reads correctly on glass.

### 11.3 Android versions

- **Android 7–9:** the storage permission prompt appears at the first save (§7.6). No other differences.
- **Android 12+:** the system splash and the clipboard-access toast.
- **Android 13+:** themed (monochrome) icon.
- **Material You dynamic color is not used.** The palette is fixed so the brand stays recognizable, but the tab indicator and ripple follow Material 3 shapes.
- **Predictive back** is disabled in `app.config`, so the custom Back rules in §2.7 always apply.

### 11.4 Tablets and large screens

- Everything sits in the centered 560 column: canvas, Dock, toasts, sheet content.
- Library grid: 4 columns at 520 pt or wider.
- Sheets on iPad present as centered form sheets.
- The Player uses the full screen.
- Hardware keyboards are covered in §12.8.

### 11.5 Right-to-left and localization

The app is English-only in this version (PRODUCT.md), but layouts use `start`/`end` (not `left`/`right`) so they can mirror later. When mirrored, the Fill grows in the reading direction. Media and the brand glyph never mirror. Numbers and sizes go through the formatters, which are locale-ready.

### 11.6 Background transfers and Back on Android

Expo's generated `MainActivity` moves the task to the background on Back for Android 11 and below, and Android 12+ does the same natively. So Back, and `BackHandler.exitApp()` from **Back to X**, keep the process (and its transfers) alive. The OS can still kill a background process under memory pressure. The transfer is then simply lost: nothing half-saved appears in the Library, and no zombie rows are left behind.

---

## 12. Accessibility

### 12.1 Screen readers (VoiceOver, TalkBack)

- **Roles:** every control has a role (`button`, `checkbox`, `switch`, `adjustable`, `progressbar`, `header`, `image`, `toolbar`) and a label from §10.4. Decorative icons get `accessibilityElementsHidden` / `importantForAccessibility="no"`.
- **Grouping:**
  - The PostCard header and text form one element.
  - A Library row is one element, with custom actions for everything in its menu (`accessibilityActions` + `onAccessibilityAction`).
  - The Dock is a `toolbar` container.
- **Magic Tap (iOS):** a two-finger double-tap anywhere on the Save screen runs the Dock's current primary action (Paste is excluded, since only the system control can paste without an alert). Save, Save another, Retry and Try another link all work this way.
- **Focus after state changes:**

| Change | Focus |
|---|---|
| Ready, after a paste or Find in the Dock | Moves to the Save button (`AccessibilityInfo.setAccessibilityFocus`) after the "Post ready…" announcement, so a double-tap saves |
| Ready, after a share | First element of the PostCard (the user hears what arrived); Save is next in the order |
| Done | Stays on the primary, which now reads "Save another" |
| Resolve error | The ErrorCard title (a header), so the explanation is read first. The Dock primary is next in the order. |
| Transfer error | The notice row |
| Toasts | Never take focus. They're announced and reachable at the end of the order. |
| Sheets and Player | Focus starts on the title or the close button. Native modals handle containment; custom overlays set `accessibilityViewIsModal`. |

- **Gestures always have an alternative:** swipe-to-delete → Delete in the menu and actions; swipe-down in the Player → the × button; pinch → double-tap; long-press menus → custom actions; holding to pause a toast → the timer pauses while the toast has focus.
- **Chrome:** the Player chrome never auto-hides while a screen reader is running.
- **Smart Invert (iOS):** images and video get `accessibilityIgnoresInvertColors`.

### 12.2 Dynamic Type and font scale (≥ 200%)

- **Supported** up to iOS AX5 (about 310%) and Android at 200% font plus the largest display size. Role caps are in §3.2; reflow thresholds are in §3.2 and §6.
- **Never truncated:** error titles and bodies, button labels (they wrap to 2 lines), notice text and settings footnotes.
- **May truncate:** post text (with "more"), names (tail ellipsis), links (middle ellipsis) and snippets (with 2 lines at ≥ 1.5×).
- **Fixed-size badges** (`micro`, `numeric.s`) cap at 1.4×; their content is in every label, and at ≥ 1.5× the list layouts show it as scalable text.
- **Large Content Viewer (iOS):** the tab bar provides it natively. Dock side buttons set `accessibilityShowsLargeContentViewer` with their label, where supported.

### 12.3 Contrast and color

- All text and UI pairs are listed with ratios in §3.1. Every body text reaches AA in both themes; primary and secondary text reach AAA on standard surfaces. Volt is never used as text on light surfaces.
- **Non-text contrast** of at least 3:1 for checkboxes (white ring on media plus a fill), focus rings (5.77 / 14.97), progress fill vs track (15.96 / 9.21) and the scrubber (volt on black, 15.96).
- **Never color alone:** success, warning, danger and info always have an icon and a word. Selected tiles show a check, not just a tint.
- **Increase Contrast:** §3.1. **Bold Text:** §3.2. **Reduce Transparency:** solid materials (§3.6).

### 12.4 Announcements

iOS uses `AccessibilityInfo.announceForAccessibility`. Android uses `accessibilityLiveRegion="polite"` on the region that changes, or an announcement where no region fits.

| Event | Spoken | Politeness |
|---|---|---|
| Link recognized after a paste | Looks like an X post | Polite |
| Post ready | Post ready. {author}. {Save label}, about {size}. | Polite |
| Download started | Downloading | Polite |
| Milestones | Download 25 percent · 50 percent · 75 percent | Polite (at most every 5 s) |
| Saving | Saving to Photos | Polite |
| Done | Saved to Photos | Assertive (iOS announcement), polite live region (Android) |
| Partial | Saved 3 of 4. 1 couldn't download. | Assertive |
| Any error | {title}. {body} | Assertive |
| Rate-limit retry starts | Trying again | Polite |
| Offline / back online | You're offline. Saves resume when you're back. / Back online. | Polite |
| Toast | {message}. Undo available. | Polite |
| Undo done | Restored | Polite |

### 12.5 Motion and transparency

- **Reduce Motion:** the full fallback table is in §4.5. Progress, countdowns and the Undo line keep animating; everything decorative becomes a 150 ms cross-fade or nothing.
- **Reduce Transparency:** solid Dock and Player buttons.
- **Autoplay:** the Player autoplays because the user explicitly opened it. Nothing else plays automatically, and there's no preview playback.

### 12.6 Focus order

| Screen | Order |
|---|---|
| Save | Header (brand, help) → TransferPill / OfflineBanner → canvas (card or error, media tiles, stats) → Dock (notice → input → caption → primary → side buttons) → toast → tab bar |
| Library | Title → search → view toggle → Select → filter → summary → sections and rows → toast → tab bar |
| Player | Close → title → mute → full screen → more → video → play/pause → scrubber → Share → Save to Photos → Open in X → Delete |
| Settings | Large title → groups top to bottom, each row followed by its footnote |
| Sheets | Title → content → primary action → close (Android) |

### 12.7 Targets

- At least 44 × 44 on iOS and 48 × 48 on Android for every interactive element. Visually smaller controls (the 26 pt tile checkbox, the 28 pt clear button, 36 pt notice ×) reach that size with `hitSlop` or a whole-tile or whole-row hit area.
- Adjacent targets are at least 8 pt apart. The Dock's 8 pt gaps between 56 pt buttons meet this.

### 12.8 Hardware keyboards (iPad, Chromebooks, Android with keyboard)

- Return in the input = Find post or Go.
- ⌘V / Ctrl+V into the focused input is user-initiated, so iOS shows no paste alert.
- Tab and arrow keys move focus, which is visible as the 2 pt `focus.ring`.
- Esc closes sheets and the Player (native).
- Space toggles playback in the Player.

### 12.9 Captions

X's data provides no caption tracks, so the Player shows none. If X adds caption tracks, show the CC control in the Player's top bar and follow the system caption style.

### 12.10 Release checklist

- [ ] VoiceOver and TalkBack walkthroughs of: first run, the share flow, paste flow, multi save, partial, each error family, Library delete + Undo, Player.
- [ ] Font scale 100 / 130 / 150 / 200 / 310% (iOS AX5) on the small and reference phones.
- [ ] Reduce Motion, Reduce Transparency, Increase Contrast, Bold Text, Smart Invert.
- [ ] Light and dark themes on both platforms; Android 8, 12 and 15; iOS 16.4 and 26.
- [ ] Hardware keyboard pass on iPad.

---

## 13. App icon and splash

### 13.1 The mark: "Drop"

An original glyph, not derived from X Corp's logo and containing no "X". It's a rounded downward triangle ("save down") resting above a tray bar ("into your library"): the universal save gesture, drawn with the same soft precision as the UI.

Geometry on a 1024 × 1024 canvas:
- **Triangle:** equilateral, pointing down, side 416, corner radius 52. Sharp vertices would be at (304, 300), (720, 300) and (512, 660.27). Rounding gives tangent points 90.07 from each vertex (r × √3). Visual bounds: x 342.07–681.93, y 300–608.27.
- **Tray bar:** x 342, y 664, 340 × 64, fully rounded (rx 32). The gap between the triangle tip and the bar is 55.7.
- **Group bounds:** y 300–728 (center 514), x 342–682 (center 512). The glyph is 41.8% of the canvas tall.
- **Colors:** volt `#C8F031` glyph on a graphite gradient `#1B1E24` → `#0B0C0F` (top to bottom), plus a soft volt glow (radial, center 512,470, radius 380, `#C8F031` at 18% fading to 0).

### 13.2 iOS icon (1024, full bleed; the system applies the mask)

```svg
<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#1B1E24"/>
      <stop offset="1" stop-color="#0B0C0F"/>
    </linearGradient>
    <radialGradient id="glow" cx="512" cy="470" r="380" gradientUnits="userSpaceOnUse">
      <stop offset="0" stop-color="#C8F031" stop-opacity="0.18"/>
      <stop offset="1" stop-color="#C8F031" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="1024" height="1024" fill="url(#bg)"/>
  <rect width="1024" height="1024" fill="url(#glow)"/>
  <g fill="#C8F031">
    <path d="M394.07 300 H629.93 A52 52 0 0 1 674.96 378 L557.04 582.27 A52 52 0 0 1 466.96 582.27 L349.04 378 A52 52 0 0 1 394.07 300 Z"/>
    <rect x="342" y="664" width="340" height="64" rx="32"/>
  </g>
</svg>
```

Variants (`ios.icon` accepts `{ light, dark, tinted }`):
- **light:** the SVG above. Export as `assets/icon-ios-light.png`, 1024 × 1024, sRGB, no alpha.
- **dark:** the same glyph in `#C8F031` on a transparent background, no gradient and no glow. The system supplies the dark backdrop.
- **tinted:** grayscale on a transparent background. Triangle `#FFFFFF`, tray bar `#BDBDBD` (two tones so the tint keeps depth).
- **Optional for iOS 26:** an Icon Composer `.icon` with three layers (background gradient, tray, triangle) so Liquid Glass adds depth. `ios.icon` also accepts a `.icon` directory.

### 13.3 Android adaptive icon (108 dp layers, drawn on a 1024 canvas)

The safe zone is a circle of radius 313 (66 dp of 108). The glyph is scaled 0.72 around the center: visual bounds become x 389.7–634.4 and y 359.4–667.5, so the farthest point is about 200 from the center, well inside the safe zone. That's about 45% of the 72 dp visible area, which matches the iOS proportion.

**Foreground** (`assets/adaptive-foreground.png`, transparent):

```svg
<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">
  <g transform="translate(512 512) scale(0.72) translate(-512 -512)" fill="#C8F031">
    <path d="M394.07 300 H629.93 A52 52 0 0 1 674.96 378 L557.04 582.27 A52 52 0 0 1 466.96 582.27 L349.04 378 A52 52 0 0 1 394.07 300 Z"/>
    <rect x="342" y="664" width="340" height="64" rx="32"/>
  </g>
</svg>
```

- **Background** (`assets/adaptive-background.png`): the iOS SVG's two background rects (gradient + glow), with no glyph. Also set `backgroundColor: '#0B0C0F'` for launchers that ignore images.
- **Monochrome** (`assets/adaptive-monochrome.png`): the foreground SVG with `fill="#FFFFFF"`. Android 13+ tints it for themed icons.

### 13.4 Splash

- **Asset:** the glyph alone at icon geometry (scale 1.0, centered) on a transparent 1024 × 1024 canvas. It fits Android 12's splash safe circle (radius 341 of 1024) with room to spare.
  - `assets/splash-mark-light.png`: glyph in ink `#0B0C0F`.
  - `assets/splash-mark-dark.png`: glyph in volt `#C8F031`.
- **Size:** `imageWidth: 200`, so the glyph renders about 66 × 84 pt.
- **Backgrounds:** `#F4F5F7` (light) and `#0A0B0D` (dark), exactly the canvas colors, so the hand-off to the first frame is seamless.

```ts
// app.config.ts (excerpt). BRAND must stay in sync with src/theme/colors.ts
const BRAND = { splashLight: '#F4F5F7', splashDark: '#0A0B0D', adaptiveIconBackground: '#0B0C0F' };
// icon: './assets/icon-ios-light.png'
// ios.icon: { light: './assets/icon-ios-light.png', dark: './assets/icon-ios-dark.png', tinted: './assets/icon-ios-tinted.png' }
// android.adaptiveIcon: { foregroundImage: './assets/adaptive-foreground.png', backgroundImage: './assets/adaptive-background.png',
//                         monochromeImage: './assets/adaptive-monochrome.png', backgroundColor: BRAND.adaptiveIconBackground }
// ['expo-splash-screen', { image: './assets/splash-mark-light.png', imageWidth: 200, backgroundColor: BRAND.splashLight,
//                          dark: { image: './assets/splash-mark-dark.png', backgroundColor: BRAND.splashDark } }]
```

(Today `BRAND` uses `#FFFFFF` / `#000000` / `#000000`. This spec changes it to the values above.)

### 13.5 In-app brand tile

- The Save header and the About page use the icon art as a tile: 28 pt with r7 in the header, 64 pt with r14.4 on About (corner radius ≈ 22.5% of the size, iOS `borderCurve: 'continuous'`).
- Render it from the same SVG with react-native-svg so it stays crisp.
- In dark mode the tile gets a 1 pt `rgba(255,255,255,0.12)` border so it doesn't sink into the canvas.

---

## 14. Implementation notes

### 14.1 Module map

```
src/theme/colors.ts        light/dark semantic tokens (§3.1) + useColors()
src/theme/type.ts          text roles (§3.2) + <Text role="headline"> wrapper (scaling caps, tabular, Bold Text)
src/theme/space.ts         spacing, radii, elevation (§3.3–3.5)
src/theme/motion.ts        durations, easings, springs (§4.2)
src/theme/index.ts         useTheme(): { colors, scheme, fontScale, reduceMotion, reduceTransparency, boldText }
src/copy/strings.ts        §10
src/components/ui/         Button, IconButton, Icon, ProgressBar, ProgressRing, Checkbox, Material (glass/blur/solid)
src/components/save-dock/  SaveDock, SmartInput, NoticeRow, PrimaryAction (Paste | Find | Save | Fill | Done | Error), QualityChip
src/components/post/       PostCard, PostSkeleton, VerificationBadge, MediaHero, MediaGrid, MediaTile, MediaList
src/components/feedback/   ErrorCard, ToastHost + useToast(), OfflineBanner, TransferPill, EmptyState, DownloadCard
src/components/library/    LibraryRow, LibraryTile, LibraryCompactRow
src/components/player/     PlayerChrome, Scrubber, MediaCarousel
src/components/settings/   SettingsGroup, SettingsRow
src/app/(tabs)/index.tsx   composes the Save screen from useSaveFlow()
```

**`useSaveFlow()`** turns the core stores (`posts`, `downloads`, `settings`, `clipboard`, `network`) into one Save state (§2.5). A pure `dockModel(state, platform)` function returns the Dock row from §6.1 (notice, input, caption, primary, side). That function is the single source of truth and is easy to unit-test row by row against the table.

### 14.2 Effects and the APIs that make them

| Effect | API | Notes |
|---|---|---|
| Dock material | `expo-glass-effect` `GlassView` + `isLiquidGlassAvailable()`; `expo-blur` `BlurView`; `AccessibilityInfo.isReduceTransparencyEnabled()` | Never animate opacity on glass |
| Dock rides the keyboard | `react-native-keyboard-controller` `KeyboardStickyView` (Expo-listed; add with `npx expo install react-native-keyboard-controller`; needs a dev build). Fallback: RN `Keyboard` `keyboardWillShow`/`keyboardDidShow` events driving a Reanimated `withTiming` with the event's duration and `Easing.bezier(0.2, 0, 0, 1)`. | `useAnimatedKeyboard` is deprecated in Reanimated 4.7, so don't use it |
| System paste | `expo-clipboard` `ClipboardPasteButton`, `isPasteButtonAvailable` | `onPress(data)`: when `data.type === 'text'`, `data.text` goes to the input |
| Copied-link detection | `Clipboard.hasUrlAsync()` (iOS), `getStringAsync()` (Android) | Existing `src/core/clipboard.ts` |
| The Fill | Reanimated `useSharedValue` for progress → animated `width`; a child view with `overflow: 'hidden'` holds the inverted label layer; `expo-linear-gradient` for the sheen; `boxShadow` for the spark glow | The width animation runs on the UI thread |
| Check drawing | `react-native-svg` `Path` + `useAnimatedProps` on `strokeDashoffset` | Path length precomputed |
| Rings | `react-native-svg` `Circle` + `useAnimatedProps` (`strokeDasharray`/`strokeDashoffset`) | — |
| Skeleton shimmer | One shared value + `expo-linear-gradient` per block | Static with Reduce Motion |
| Simple style changes | Reanimated 4 CSS transitions: `transitionProperty: ['backgroundColor', 'borderColor']`, `transitionDuration: 220`, `transitionTimingFunction: cubicBezier(0.2, 0, 0, 1)` | Declarative state → style |
| Entering, exiting, reflow | `FadeIn`, `FadeOut`, `LinearTransition.springify().stiffness(380).damping(38).mass(1)`, `.reduceMotion(ReduceMotion.System)` | — |
| Choreography timing | `withDelay`, `withSequence`; `scheduleOnRN` (react-native-worklets) for haptics and announcements at exact offsets | Cancel with `cancelAnimation` when the state changes |
| Swipe to delete | `react-native-gesture-handler/ReanimatedSwipeable` | Threshold haptic via `onSwipeableWillOpen` and a progress listener |
| Player gestures | gesture-handler 3 hooks: `usePanGesture`, `usePinchGesture`, `useTapGesture({ numberOfTaps: 2 })`, composed with `useSimultaneousGestures` / `useExclusiveGestures`, inside `GestureDetector` | — |
| Video | `expo-video` `useVideoPlayer` + `VideoView` (`nativeControls={false}`, `contentFit="contain"`); `timeUpdateEventInterval` 0.25 while the chrome shows and 0 while hidden; `scrubbingModeOptions`; `enterFullscreen()` | One `VideoView` alive at a time |
| Images | `expo-image`: `cachePolicy="memory-disk"`, `recyclingKey`, `placeholder` + `placeholderContentFit="cover"`, `transition={{ duration: 150, effect: 'cross-dissolve' }}`, `priority`, `Image.prefetch` | — |
| Menus | `@expo/ui/community/menu` `MenuView` | Android menus without icons |
| Segmented, switches | `@expo/ui/community/segmented-control`, universal `Switch` in a `Host` | — |
| Tabs, sheets, toolbars, search | `expo-router/native-tabs`; Stack `presentation: 'formSheet'` + `sheet*` options; `Stack.Toolbar`, `Stack.SearchBar`, `Stack.Title` | — |
| Share, open, settings | `expo-sharing` `shareAsync` (one file), `Linking.openURL`, `Linking.openSettings()` | — |
| Splash and theme | `expo-splash-screen` (`setOptions`, `hide`), `Appearance.setColorScheme` (existing `core/appearance`), expo-router `ThemeProvider` | — |
| Accessibility | `AccessibilityInfo` (`announceForAccessibility`, `setAccessibilityFocus`, `isScreenReaderEnabled`, `isBoldTextEnabled`, `isReduceTransparencyEnabled`), Reanimated `useReducedMotion()`, `onMagicTap`, `accessibilityActions` | — |

### 14.3 Performance

- **UI thread only for motion.** No `setState` per frame. The Fill reads progress from the downloads store through one granular selector (for example `useDownloads((s) => s.jobs[id]?.receivedBytes)`; use the store's real field names) at the core's 120 ms cadence and hands it to a shared value with `withTiming`. Only the Fill and the caption re-render on progress. The PostCard, MediaGrid and Library never do (the React Compiler is on; keep store selectors narrow).
- **Throttle text:** percentage and bytes at 4 Hz, speed and ETA at 1 Hz (§9.4).
- **Lists:**
  - The Library uses `SectionList` (list view) and `FlatList` (grid).
  - Fixed heights let you use `getItemLayout` (rows 78, headers 32, grid rows equal to the tile size).
  - `windowSize={7}`, `initialNumToRender={12}`, `maxToRenderPerBatch={8}`, `removeClippedSubviews` on Android.
  - Stable `keyExtractor` (item id), memoized rows, no inline closures in `renderItem`.
- **Images:**
  - Request sizes close to display size: `thumbnail.small` for 56 pt rows, `medium` for tiles, `large` for the hero.
  - `recyclingKey` on recycled cells.
  - Prefetch the avatar and hero as soon as a post resolves.
  - `priority="high"` for the hero, `low` for off-screen Library rows.
- **Startup:** no custom fonts; the first frame needs only settings and the Library (already awaited by the splash). The clipboard check runs right after the first frame (`requestAnimationFrame`), never before it. Player, Settings sub-pages and sheets load lazily (expo-router default).
- **Effects budget:** glass and blur only on the Dock and Player buttons; static `boxShadow` only, never animated. Volt glows live only on the spark.
- **Targets:** 60 fps on a mid-range Android (Pixel 6a class) and 120 fps on ProMotion during the Fill, list scrolling and the Player swipe. Detection under 1 ms per keystroke. Skeleton within 100 ms of a recognized link.

### 14.4 Deferred commits (Undo)

`useToast().show({ message, undo, commit, duration })`. The UI updates optimistically at once. `commit()` runs when the toast expires, is dismissed, is replaced, or the app goes to the background (`AppState` `background`). `undo()` restores the snapshot, including list positions. Library `remove`, `removeFile`, `clearFiles` and `clearHistory` go through this path. Cancel → Undo restarts the job through `downloads.retry`.

### 14.5 Visual QA list

Capture every state in §7.1 (the catalog), §7.3, §6.27 and §8 in light and dark, at 100% and 200% text, on the small and reference phones. Mock scenarios cover most of them (§14.6). The rest need these setups:
- Empty Library (first run).
- A filled Library (seed 40 items with mixed types).
- File-removed rows (`library.removeFile`).
- Offline (airplane mode).
- Permission denied (deny the Photos prompt).
- Storage full (temporarily set `SPACE_MARGIN` very high).
- Share entry (`xvideo:///?shared=https%3A%2F%2Fx.com%2Fi%2Fstatus%2F1001&at=1`).

### 14.6 Mock scenario → designed state

| Mock ID | Scenario | Expected state |
|---|---|---|
| 1001 | Video, landscape 1080p | `Save.ready.single` (16:9 hero, chip "1080p") → Fill → `Save.done` |
| 1002 | Two vertical videos | `Save.ready.multi`: 2 tiles at 4:5, "Save 2 videos" |
| 1003 | GIF | `Save.ready.single` GIF: no chip, caption "Saves to Photos as a looping video" |
| 1004 | Two photos | `Save.ready.multi`: "Save 2 photos", no chip |
| 1005 | Video, GIF and photo | `Save.ready.multi`: 3-tile layout, "Save 3 items", chip "Best" |
| 1006 | Video inside a quoted post | `Save.ready.single` with the quoted chip and caption "Video from @…'s quoted post" |
| 1007 | Four videos | `Save.ready.multi`: 2 × 2 grid, "Save 4 videos" |
| 1008 | Two square videos | `Save.ready.multi`: 2 square tiles |
| 1009 | Media disabled by X | `Save.failedResolve.unavailable` (`media_removed`) |
| 4040 | Post not found | `Save.failedResolve.not_found` |
| 4100 | Protected account | `…unavailable` (`protected`), "X says" block if a reason is present, no sign-in anywhere |
| 4101 | Suspended account | `…unavailable` (`suspended`) |
| 4102 | Age-restricted | `…unavailable` (`age_restricted`) |
| 4103 | Removed for breaking rules | `…unavailable` (`violated_rules`) |
| 4104 | Sensitive media hidden | `…unavailable` (`sensitive`) |
| 4200 | Text only | `Save.failedResolve.no_media` (`text_only`) |
| 4201 | Live broadcast | `…no_media` (`broadcast`) |
| 4290 | Rate limited (retry after 30 s) | `Save.failedResolve.rate_limited`: 30 s countdown, auto-retry |
| 5000 | Network error (2.5 s latency) | `resolving` → silent retry → `Save.failedResolve.network` |
| 5001 | X changed something | `Save.failedResolve.x_changed` |
| 5002 | Download fails midway | `active.downloading` → silent retry → `Save.failedTransfer.download_failed` ("Download stopped at {p}%") |
| 5003 | Slow connection (4 s latency, slow media) | `resolving` with "Still looking…" at 3 s → ready → a slow Fill with ETA |
| 5004 | Offline | `Save.failedResolve.offline`, auto-resume on reconnect |

