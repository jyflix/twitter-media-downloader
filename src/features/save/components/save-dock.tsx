/**
 * SaveDock (docs/DESIGN.md 6.1–6.3, 4.3, 4.5, 12.1–12.3, 12.7): the Save screen's control center and its hero. It
 * draws what `dockModel()` returns through useSaveFlow(), row by row (6.1's table), and runs its controls through
 * the flow.
 *
 * - Box: `min(windowWidth − 24, 560)` wide, centered, radius 40, padding 16, gap 8, on the 3.6 material
 *   (DockSurface, which also draws the High Contrast and Reduce Transparency outline), lifted off the canvas by
 *   `dockLift()`: e3's shadow in light, a soft Volt glow in dark. The Save screen renders it under the canvas in its
 *   safe-area column, without side padding: it rests `dockBottomSpace()` above the bottom edge (../screen/edges.ts)
 *   and rides the keyboard inside DockKeyboardView (14.1).
 * - Rim: DockBorder, a calm hairline with a light that laps the card's outline while the Dock offers Paste link or
 *   Save (Reduce Motion: a still accent outline).
 * - Height changes animate upward: every level carries the same `LinearTransition` (`spring.smooth`), so the bottom
 *   edge stays put. Instant with Reduce Motion.
 * - Rows: the notice (a clipboard notice steps aside while the input has focus, 4.3), the 56 pt SmartInput, the
 *   caption (at least 18 pt tall, no room without one; in the focus order only with a hint or an error, 12.1), and the
 *   action row: the 60 pt primary slot and the 56 pt side buttons, absolutely positioned by `actionLayout()`, so the
 *   done morph never reflows a sibling.
 * - The primary slot is one persistent host view (12.1): a button, the Charge, and a button again, so screen-reader
 *   focus stays on it. Its label is `title3` at 700 beside a 22 pt icon. The iOS Paste control takes its place in
 *   rows 1–2. Its label never truncates (10.3): the size goes first, then the label wraps and the button grows.
 * - Moments (4.3): `dockTransition()` names what a change of row plays: start, ready, cancel (freeze, hold 220,
 *   cross-fade), a transfer error (freeze, hold 700, cross-fade) and done (collapse to a disc, check, pop, ring,
 *   expand into idle's primary; the downloads list shows what was saved, "Saved to Photos" and Share, so the Dock adds
 *   no notice or side button). The morph runs on the UI thread with clamped springs, and the disc's pop eases out as
 *   it expands, so the capsule never reaches past its target or the card's edge. A new moment cancels the running
 *   one and starts from where things are (4.4). Reduce Motion follows 4.5.
 * - The save flow plays every haptic of these moments (section 5) and speaks post ready, done and partial (12.2);
 *   the Dock adds none, so nothing plays twice. Magic Tap belongs to the Save screen's root (`dock.magicTap`, 6.1).
 */
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { type HostInstance, type LayoutChangeEvent, Platform, StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, {
  type EntryExitAnimationFunction,
  FadeIn,
  FadeOut,
  LayoutAnimationConfig,
  LinearTransition,
  ReduceMotion,
  type SharedValue,
  useAnimatedProps,
  useAnimatedStyle,
  useDerivedValue,
  useSharedValue,
  withDelay,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Circle, Path } from 'react-native-svg';
import { scheduleOnUI } from 'react-native-worklets';

import { t, tp } from '@/copy';
import { QualityChip } from '@/features/post';
import { drawsBoxShadow, motion, radius, useTheme } from '@/theme';
import { useA11y } from '@/theme/a11y';
import { themePlatform } from '@/theme/theme-root';
import {
  DockSurface,
  EnteringView,
  easing,
  fadeIn,
  fadeOut,
  Icon,
  IconButton,
  NoticeRow,
  Pressable,
  platformSide,
  Spinner,
  Text,
  type ThemeColor,
} from '@/ui';
import { buttonLook } from '@/ui/looks';
import { hintAnnouncement, primaryAccessibility } from '../dock/a11y';
import {
  ACTION,
  actionLayout,
  CHECK,
  checkPath,
  DOCK,
  dockInnerWidth,
  dockWidth,
  LABEL_SLACK,
  labelFit,
  labelLineHeight,
  labelRoom,
  morphFrame,
  primaryHeight,
  RING,
  ringCanvas,
  SIDE_ROW_SCALE,
  type Slot,
} from '../dock/geometry';
import { captionKey, type FrozenBy, frozenLeft, swapKey } from '../dock/labels';
import { dockLift } from '../dock/look';
import { CANCEL, DONE, FAIL, holdMs, READY, START, sideEnterDelay, sideExitMs } from '../dock/timing';
import { type DockTransition, dockTransition, isActiveRow } from '../dock/transitions';
import type { DockButton, DockCaption, DockNotice, DockRow, DockSideButton } from '../dock-model';
import type { SaveFlow } from '../use-save-flow';
import { Charge, type ChargeEntrance, type ChargeLook } from './charge';
import { DockBorder } from './dock-border';
import { DockKeyboardView } from './dock-keyboard-view';
import { PasteButton } from './paste-button';
import { SmartInput } from './smart-input';

/** What the Dock reads and runs from useSaveFlow(). */
export type SaveDockFlow = Pick<
  SaveFlow,
  'dock' | 'transfer' | 'primaryRef' | 'run' | 'changeText' | 'submit' | 'clear' | 'pasteControl' | 'setInputFocused'
>;

export type SaveDockProps = {
  flow: SaveDockFlow;
  /** Receives the Dock's lift over the keyboard (DockKeyboardView), for the toast above it (6.21). */
  keyboardShift?: SharedValue<number>;
};

/** The Dock's reflow: `spring.smooth` (4.2). */
const REFLOW = LinearTransition.springify()
  .stiffness(motion.spring.smooth.stiffness)
  .damping(motion.spring.smooth.damping)
  .mass(motion.spring.smooth.mass);
/** The disc's pop at D + 180: 1 → 1.08 → 1. */
const POP_SCALE = 1.08;
/**
 * The primary frame's springs: `spring.snappy`, clamped, so the morph never overshoots its target. Unclamped, the
 * expanding capsule (with the pop still on it) once reached 2 px past the card for 170 ms.
 */
const FRAME_SPRING = { ...motion.spring.snappy, overshootClamping: true } as const;
/**
 * Custom entering and exiting worklets don't run on web, which takes plain fades instead. React Native Web also draws
 * role `button` as a `<button>` and `progressbar` as a `<div>`, so a change of role would remount the primary slot
 * there (losing the Charge's progress and focus): on web the slot keeps the role `button`.
 */
const WEB = Platform.OS === 'web';
/** The label meter's canvas: wider than any label, so each one measures on a single line. */
const METER_CANVAS = 10_000;

const AnimatedCircle = Animated.createAnimatedComponent(Circle);
const AnimatedPath = Animated.createAnimatedComponent(Path);
const CHECK_PATH = checkPath();
const RING_SIZE = ringCanvas();

/** Scale 0.6 → 1 and fade in (`spring.snappy`) after `delay`: the side buttons (4.3). */
function popIn(delay: number): EntryExitAnimationFunction {
  return () => {
    'worklet';
    return {
      initialValues: { opacity: 0, transform: [{ scale: 0.6 }] },
      animations: {
        opacity: withDelay(delay, withTiming(1, { duration: motion.dur.micro })),
        transform: [{ scale: withDelay(delay, withSpring(1, motion.spring.snappy)) }],
      },
    };
  };
}

/** Scale to 0.6 and fade out (`ease.exit`): the chip at T0 (90), the × at D (120). */
function popOut(duration: number): EntryExitAnimationFunction {
  return () => {
    'worklet';
    return {
      initialValues: { opacity: 1, transform: [{ scale: 1 }] },
      animations: {
        opacity: withTiming(0, { duration, easing: easing.exit }),
        transform: [{ scale: withTiming(0.6, { duration, easing: easing.exit }) }],
      },
    };
  };
}

/** A cross-fade that still runs with Reduce Motion (4.5). */
function crossFadeIn(duration: number, delay = 0) {
  return FadeIn.duration(duration).delay(delay).easing(easing.enter).reduceMotion(ReduceMotion.Never);
}

function crossFadeOut(duration: number) {
  return FadeOut.duration(duration).easing(easing.exit).reduceMotion(ReduceMotion.Never);
}

// --- Moments -------------------------------------------------------------------------------------

interface Moment {
  /** Counts moments, so timers and the morph know which one they belong to. */
  readonly id: number;
  readonly kind: DockTransition;
  readonly row: DockRow;
  /** Where a cancel or a transfer error froze the Charge. */
  readonly fraction?: number;
}

/** The moment the latest change of row plays (React's "previous value" pattern: set during render). */
function useMoment(row: DockRow, fraction: number | undefined): Moment {
  const [moment, setMoment] = useState<Moment>({ id: 0, kind: 'none', row });
  if (moment.row === row) return moment;
  const kind = dockTransition(moment.row, row);
  const next: Moment = { id: moment.id + 1, kind, row, fraction: kind === 'cancel' || kind === 'fail' ? fraction : undefined };
  setMoment(next);
  return next;
}

/** True once `ms` have passed since moment `id` began; at once for 0. */
function useElapsed(id: number, ms: number): boolean {
  const [reached, setReached] = useState(-1);
  useEffect(() => {
    if (ms <= 0) return;
    const timer = setTimeout(() => setReached(id), ms);
    return () => clearTimeout(timer);
  }, [id, ms]);
  return ms <= 0 || reached === id;
}

// --- The primary's label fit (10.3) --------------------------------------------------------------

type MeterField = 'label' | 'short' | 'labelHeight' | 'shortHeight';

/** The primary's labels as laid out: natural widths on one line, and heights within the room they have. */
interface Meter {
  readonly key: string;
  readonly label?: number;
  readonly short?: number;
  readonly labelHeight?: number;
  readonly shortHeight?: number;
}

const NO_METER: Meter = { key: '' };

/** What the Charge draws: the model's, or the Dock's own frozen or ending one through a hold. */
type ChargeDraw = {
  look: ChargeLook;
  fraction?: number;
  left?: string;
  right?: string;
  center?: string;
  ending?: boolean;
};

// --- The SaveDock --------------------------------------------------------------------------------

export function SaveDock({ flow, keyboardShift }: SaveDockProps) {
  const { dock, transfer, run, primaryRef, changeText, submit, clear, pasteControl, setInputFocused: reportFocus } = flow;
  const theme = useTheme();
  const motionReduced = useA11y((state) => state.motionReduced);
  const highContrast = useA11y((state) => state.highContrast);
  const { width: windowWidth, fontScale } = useWindowDimensions();
  const side = platformSide();
  const [inputFocused, setInputFocused] = useState(false);
  const reflow = motionReduced ? undefined : REFLOW;

  // The moment, and the holds that keep the action row on its own timeline for a while (4.3).
  const moment = useMoment(dock.row, transfer?.snapshot.fraction);
  const holdOver = useElapsed(moment.id, holdMs(moment.kind, motionReduced));
  const holding = moment.kind === 'cancel' || moment.kind === 'fail';
  const frozenBy: FrozenBy | undefined = holdOver
    ? undefined
    : moment.kind === 'cancel'
      ? 'cancel'
      : moment.kind === 'fail'
        ? 'fail'
        : undefined;
  const morphing = moment.kind === 'done' && !holdOver;
  // The next primary takes taps as soon as its label comes in, while its capsule still settles.
  const labelIn = useElapsed(moment.id, moment.kind === 'done' && !motionReduced ? DONE.labelAt : 0);

  // What the action row draws: the model's, except through a hold.
  const { primary } = dock;
  const button: DockButton | undefined = !frozenBy && primary.kind === 'button' ? primary : undefined;
  let charge: ChargeDraw | undefined;
  if (primary.kind === 'charge') {
    charge = { look: primary.phase, fraction: primary.fraction, left: primary.left, right: primary.right, center: primary.center };
  } else if (frozenBy) {
    charge = { look: frozenBy === 'cancel' ? 'paused' : 'stopped', left: frozenLeft(frozenBy, moment.fraction, side) };
  } else if (morphing) {
    charge = { look: 'saving', fraction: 1, ending: true };
  }
  const paste = primary.kind === 'pasteControl' && !charge;
  const sideButtons: readonly DockSideButton[] = frozenBy ? [heldCancel(transfer?.snapshot.count ?? 1)] : dock.side;
  const secondRow = frozenBy ? fontScale >= SIDE_ROW_SCALE : dock.sideOnSecondRow;

  // The primary's label: the whole label, else without the size, else wrapped onto more lines (10.3).
  const inner = dockInnerWidth(windowWidth);
  const room = button
    ? labelRoom(actionLayout(inner, sideButtons.length, secondRow).primary.width, button.icon !== undefined || button.loading)
    : 0;
  const meterKey = button ? `${button.label}\n${button.shortLabel ?? ''}\n${room}\n${fontScale}` : '';
  const [meter, setMeter] = useState<Meter>(NO_METER);
  const measured = meter.key === meterKey ? meter : NO_METER;
  const fit = measured.label === undefined ? undefined : labelFit(room, measured.label, measured.short);
  const short = button?.shortLabel !== undefined && fit?.text === 'shortLabel';
  const label = button ? (short ? (button.shortLabel ?? button.label) : button.label) : '';
  const oneLine = fit && (fit.wraps ? null : short ? measured.short : measured.label);
  const labelHeight = (short ? measured.shortHeight : measured.labelHeight) ?? labelLineHeight(fontScale);
  const layout = actionLayout(inner, sideButtons.length, secondRow, paste ? ACTION.height : primaryHeight(labelHeight));
  const report = (field: MeterField, value: number) =>
    setMeter((last) => {
      const base: Meter = last.key === meterKey ? last : { key: meterKey };
      return base[field] === value ? last : { ...base, [field]: value };
    });

  // The primary slot's frame: springs to each new layout; the done morph collapses it to the disc and expands it.
  const target = layout.primary;
  const frameX = useSharedValue(target.x);
  const frameW = useSharedValue(target.width);
  const capX = useSharedValue(target.x);
  const capW = useSharedValue(target.width);
  const toDisc = useSharedValue(0);
  const toDone = useSharedValue(0);
  const morph = useSharedValue(0);
  const pop = useSharedValue(1);
  const draw = useSharedValue(0);
  const checkAlpha = useSharedValue(0);
  const ring = useSharedValue(1);
  const slotWidth = useDerivedValue(() =>
    morph.get() > 0 ? morphFrame(capX.get(), capW.get(), frameX.get(), frameW.get(), toDisc.get(), toDone.get()).width : frameW.get(),
  );
  const laidOut = useRef(false);
  const morphed = useRef(-1);
  useEffect(() => {
    const current = () => {
      'worklet';
      return morph.get() > 0
        ? morphFrame(capX.get(), capW.get(), frameX.get(), frameW.get(), toDisc.get(), toDone.get())
        : { x: frameX.get(), width: frameW.get() };
    };
    const currentScale = () => {
      'worklet';
      return slotScale(morph.get(), pop.get(), toDisc.get(), toDone.get());
    };
    // Phase C from D: the capsule as it is collapses to the disc, which pops, draws the check, sends the ring and,
    // at D + 520, expands to the done primary's frame.
    const startDone = (x: number, width: number) => {
      'worklet';
      const from = current();
      capX.set(from.x);
      capW.set(from.width);
      frameX.set(x);
      frameW.set(width);
      toDisc.set(0);
      toDone.set(0);
      morph.set(1);
      toDisc.set(withSpring(1, FRAME_SPRING));
      toDone.set(withDelay(DONE.expandAt, withSpring(1, FRAME_SPRING)));
      pop.set(1);
      pop.set(withDelay(DONE.popAt, withSequence(withSpring(POP_SCALE, motion.spring.pop), withSpring(1, motion.spring.pop))));
      draw.set(0);
      draw.set(withDelay(DONE.checkAt, withTiming(1, { duration: DONE.checkDraw, easing: easing.enter })));
      checkAlpha.set(1);
      checkAlpha.set(withDelay(DONE.expandAt, withTiming(0, { duration: DONE.checkOut })));
      ring.set(0);
      ring.set(withDelay(DONE.popAt, withTiming(1, { duration: DONE.ring, easing: easing.enter })));
    };
    // Any other layout: spring from wherever the frame and its scale are (4.4), or jump with Reduce Motion and on the
    // first layout.
    const retarget = (x: number, width: number, animate: boolean) => {
      'worklet';
      const from = current();
      const scale = currentScale();
      morph.set(0);
      toDisc.set(0);
      toDone.set(0);
      checkAlpha.set(0);
      ring.set(1);
      pop.set(scale);
      pop.set(animate ? withSpring(1, FRAME_SPRING) : 1);
      frameX.set(from.x);
      frameW.set(from.width);
      frameX.set(animate ? withSpring(x, FRAME_SPRING) : x);
      frameW.set(animate ? withSpring(width, FRAME_SPRING) : width);
    };
    const animate = laidOut.current && !motionReduced;
    laidOut.current = true;
    if (moment.kind === 'done' && !motionReduced && !holdOver) {
      // Once per done moment; a layout change mid-morph waits for the morph to settle.
      if (morphed.current === moment.id) return;
      morphed.current = moment.id;
      scheduleOnUI(startDone, target.x, target.width);
      return;
    }
    scheduleOnUI(retarget, target.x, target.width, animate);
  }, [
    moment.id,
    moment.kind,
    holdOver,
    target.x,
    target.width,
    motionReduced,
    frameX,
    frameW,
    capX,
    capW,
    toDisc,
    toDone,
    morph,
    pop,
    draw,
    checkAlpha,
    ring,
  ]);
  const slotStyle = useAnimatedStyle(() => {
    const frame =
      morph.get() > 0
        ? morphFrame(capX.get(), capW.get(), frameX.get(), frameW.get(), toDisc.get(), toDone.get())
        : { x: frameX.get(), width: frameW.get() };
    return { left: frame.x, width: frame.width, transform: [{ scale: slotScale(morph.get(), pop.get(), toDisc.get(), toDone.get()) }] };
  });
  const ringStyle = useAnimatedStyle(() => ({ left: capX.get() + capW.get() / 2 - RING_SIZE / 2 }));
  const ringProps = useAnimatedProps(() => {
    const p = ring.get();
    return { r: RING.from + (RING.to - RING.from) * p, strokeOpacity: p > 0 && p < 1 ? RING.opacity * (1 - p) : 0 };
  });
  const checkStyle = useAnimatedStyle(() => ({ opacity: checkAlpha.get() }));
  const checkProps = useAnimatedProps(() => ({ strokeDashoffset: CHECK_PATH.length * (1 - draw.get()) }));

  // The button's fill; the Charge paints its own capsule, so no fill behind it fringes its rounded ends. Row 6's
  // loading button keeps the primary look (6, Loading): disabled and busy apply to its accessibility only.
  const look = button ? buttonLook('primary', { disabled: button.disabled && !button.loading, highContrast }) : undefined;
  const pressable = button !== undefined && !button.disabled && !button.loading && (!morphing || labelIn);
  const longPress = button?.longPress;
  const a11y = primary.kind === 'pasteControl' ? undefined : primaryAccessibility(primary);

  // The notice: a clipboard notice steps aside while the input has focus (4.3).
  let notice: DockNotice | null = dock.notice;
  if (notice && inputFocused && (notice.variant === 'nudge' || notice.variant === 'suggestion')) notice = null;

  const focusChanged = (focused: boolean) => {
    setInputFocused(focused);
    reportFocus(focused);
  };

  // A leaving view keeps the props of its last render: the Charge leaves after a hold with its 160 cross-fade, at
  // the end of the done morph at once (it is the disc's own fill by then), and with Reduce Motion in one 200 fade.
  const crossFade = moment.kind === 'fail' ? FAIL.crossFade : CANCEL.crossFade;
  const chargeExiting = holding
    ? crossFadeOut(crossFade)
    : motionReduced
      ? crossFadeOut(DONE.reduced)
      : morphing
        ? undefined
        : fadeOut(false);
  const faceEntering =
    moment.kind === 'done'
      ? motionReduced
        ? crossFadeIn(DONE.reduced)
        : crossFadeIn(DONE.labelIn, DONE.labelAt)
      : holding
        ? crossFadeIn(crossFade)
        : fadeIn(motionReduced, READY.labelIn);
  // Phase A seeds a fresh run; an Undo or a retry brings it back at its kept value; the first frame shows it as it is.
  const chargeEntrance: ChargeEntrance = moment.kind !== 'start' ? 'still' : (charge?.fraction ?? 0) > 0 ? 'resume' : 'seed';
  // Light: a Volt check on the ink disc; dark: an ink check on the Volt disc.
  const checkColor = theme.scheme === 'light' ? theme.fixed.brand.volt : theme.fixed.brand.ink;
  // The hero's lift off the canvas (6.1).
  const lift = dockLift(theme.scheme, theme.elevation.e3, theme.fixed.brand.volt, drawsBoxShadow(themePlatform));

  return (
    <DockKeyboardView layout={reflow} shift={keyboardShift} style={[styles.outer, { width: dockWidth(windowWidth) }]}>
      <DockSurface layout={reflow} accessibilityRole="toolbar" accessibilityLabel={t('a11y.dock.label')} style={[styles.surface, lift]}>
        <LayoutAnimationConfig skipEntering>
          {notice ? (
            <Animated.View key={notice.id} layout={reflow}>
              <Notice notice={notice} run={run} />
            </Animated.View>
          ) : null}
          <Animated.View layout={reflow}>
            <SmartInput
              input={dock.input}
              onChangeText={changeText}
              onSubmit={submit}
              onClear={clear}
              onFocusChange={focusChanged}
              hint={hintAnnouncement(dock.row, dock.caption)}
            />
          </Animated.View>
          {/* Without a hint the row collapses, so the field and the primary sit 16 pt apart. */}
          <Animated.View layout={reflow} style={[styles.captionRow, !dock.caption && styles.captionRowEmpty]}>
            {dock.caption ? (
              <Caption key={captionKey(dock.row, dock.caption)} caption={dock.caption} row={dock.row} motionReduced={motionReduced} />
            ) : null}
          </Animated.View>
          <Animated.View layout={reflow} style={[styles.actionRow, { height: layout.height }]}>
            {button ? <LabelMeter button={button} room={room} meterKey={meterKey} report={report} /> : null}
            <Animated.View style={[styles.slot, { top: target.y, height: target.height }, slotStyle]}>
              {paste ? (
                <PasteButton ref={primaryRef} width={target.width} onPaste={pasteControl} />
              ) : (
                <Pressable
                  ref={primaryRef}
                  accessibilityRole={WEB ? 'button' : a11y?.role}
                  accessibilityLabel={a11y?.label}
                  accessibilityHint={a11y?.hint}
                  aria-busy={a11y?.state.busy}
                  aria-disabled={a11y?.state.disabled}
                  accessibilityValue={a11y?.value}
                  disabled={a11y?.state.disabled}
                  busy={!pressable}
                  onPress={button && pressable ? () => run(button.action) : undefined}
                  onLongPress={longPress && pressable ? () => run(longPress) : undefined}
                  background={look?.background}
                  pressedBackground={look?.pressedBackground}
                  scale={pressable}
                  ripple={look?.ripple ?? false}
                  style={styles.host}
                >
                  {charge ? (
                    <Animated.View key="charge" exiting={chargeExiting} style={styles.layer}>
                      <Charge
                        {...charge}
                        entrance={chargeEntrance}
                        speed={transfer?.snapshot.speed}
                        width={slotWidth}
                        height={target.height}
                      />
                    </Animated.View>
                  ) : null}
                  {button ? (
                    <EnteringView key="face" entering={faceEntering} exiting={fadeOut(motionReduced, START.labelOut)} style={styles.layer}>
                      <Face
                        button={button}
                        label={label}
                        width={oneLine}
                        color={look?.label ?? 'accent.on'}
                        motionReduced={motionReduced}
                      />
                    </EnteringView>
                  ) : null}
                </Pressable>
              )}
              {morphing && !motionReduced ? (
                <Animated.View pointerEvents="none" style={[styles.check, checkStyle]}>
                  <Svg width={CHECK.size} height={CHECK.size} viewBox={`0 0 ${CHECK.size} ${CHECK.size}`}>
                    <AnimatedPath
                      d={CHECK_PATH.d}
                      fill="none"
                      stroke={checkColor}
                      strokeWidth={CHECK.stroke}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeDasharray={[CHECK_PATH.length, CHECK_PATH.length]}
                      animatedProps={checkProps}
                    />
                  </Svg>
                </Animated.View>
              ) : null}
            </Animated.View>
            {sideButtons.map((sideButton, index) => {
              const slot = layout.side[index];
              return slot ? (
                <SideButton
                  key={sideButton.kind}
                  button={sideButton}
                  slot={slot}
                  moment={moment.kind}
                  held={frozenBy !== undefined}
                  motionReduced={motionReduced}
                  highContrast={highContrast}
                  run={run}
                />
              ) : null;
            })}
            {morphing && !motionReduced ? (
              <Animated.View
                pointerEvents="none"
                aria-hidden
                style={[styles.ring, { top: target.y + target.height / 2 - RING_SIZE / 2 }, ringStyle]}
              >
                <Svg width={RING_SIZE} height={RING_SIZE}>
                  <AnimatedCircle
                    cx={RING_SIZE / 2}
                    cy={RING_SIZE / 2}
                    fill="none"
                    stroke={theme.colors.accent.spark}
                    strokeWidth={RING.stroke}
                    animatedProps={ringProps}
                  />
                </Svg>
              </Animated.View>
            ) : null}
          </Animated.View>
        </LayoutAnimationConfig>
        <DockBorder primary={dock.primary} moment={frozenBy !== undefined || morphing} layout={reflow} />
      </DockSurface>
    </DockKeyboardView>
  );
}

/**
 * The primary slot's scale. Through the done morph the pop belongs to the disc: it fades out as the disc expands
 * (`1 + (pop − 1) × disc × (1 − expand)`), so the expanding capsule never grows past its frame. Otherwise the pop
 * value is the scale, springing back to 1 after a moment that was cut short.
 */
function slotScale(morph: number, pop: number, disc: number, expand: number): number {
  'worklet';
  return morph > 0 ? 1 + (pop - 1) * disc * (1 - expand) : pop;
}

/** The Charge's × as it stays through a hold, inert, until it turns into the next row's side button. */
function heldCancel(count: number): DockSideButton {
  return { kind: 'cancel', icon: 'x', accessibilityLabel: tp('a11y.dock.cancel', count), disabled: false, action: { type: 'cancel' } };
}

// --- The notice ----------------------------------------------------------------------------------

function Notice({ notice, run }: { notice: DockNotice; run: SaveDockFlow['run'] }) {
  const { dismiss } = notice;
  const shared = {
    id: notice.id,
    variant: notice.variant,
    title: notice.title,
    body: notice.body,
    icon: notice.icon,
    eyebrow: notice.eyebrow,
    kept: notice.kept,
    announcement: notice.announcement,
  };
  if (dismiss) return <NoticeRow {...shared} onDismiss={() => run(dismiss.action)} dismissLabel={dismiss.label} />;
  return <NoticeRow {...shared} />;
}

// --- The caption ---------------------------------------------------------------------------------

function Caption({ caption, row, motionReduced }: { caption: DockCaption; row: DockRow; motionReduced: boolean }) {
  const color: ThemeColor = 'text.secondary';
  // Captions cross-fade (160).
  const entering = fadeIn(motionReduced);
  // `aria-hidden`, not accessibilityElementsHidden: React Native Web keeps only the former (12.1).
  return (
    <EnteringView
      entering={entering}
      exiting={fadeOut(motionReduced)}
      accessible={caption.focusable}
      accessibilityLabel={caption.focusable ? caption.text : undefined}
      aria-hidden={caption.focusable ? undefined : true}
      importantForAccessibility={caption.focusable ? 'yes' : undefined}
      style={styles.caption}
    >
      {caption.icon ? <Icon name={caption.icon} size={DOCK.captionIcon} color={color} /> : null}
      <Text role="footnote" color={color} tabular={isActiveRow(row)} style={styles.captionText}>
        {caption.text}
      </Text>
    </EnteringView>
  );
}

// --- The primary's face --------------------------------------------------------------------------

type FaceProps = {
  button: DockButton;
  label: string;
  /** The label's measured width on one line; null when it needs more lines, undefined until it's measured. */
  width: number | null | undefined;
  color: ThemeColor;
  motionReduced: boolean;
};

/**
 * The button's icon (or spinner) and label. A new label cross-fades (out 120, in 160, 4.4 rule 3); one whose only
 * change is a number updates in place.
 */
function Face(props: FaceProps) {
  // A new label shows once it's measured, a frame or two later. Until then the last one stays, so a label that turns out
  // too long is never drawn, and a countdown, measured anew every second, doesn't shake.
  const [measured, setMeasured] = useState(props);
  if (props.width !== undefined && measured !== props) setMeasured(props);
  const { button, label, width: oneLine, color, motionReduced } = props.width === undefined ? measured : props;
  let glyph: ReactNode = null;
  if (button.loading) glyph = <Spinner size={ACTION.icon} color={color} />;
  else if (button.icon) glyph = <Icon name={button.icon} size={ACTION.icon} color={color} />;
  return (
    <LayoutAnimationConfig skipEntering skipExiting>
      <EnteringView
        key={`${swapKey(label)}\n${button.icon ?? ''}\n${button.loading}\n${color}`}
        entering={fadeIn(motionReduced, READY.labelIn)}
        exiting={fadeOut(motionReduced, READY.labelOut)}
        style={styles.face}
      >
        {glyph}
        <Text
          role={ACTION.label.role}
          weight={ACTION.label.weight}
          color={color}
          style={[styles.faceLabel, oneLine == null ? null : { width: Math.ceil(oneLine) + LABEL_SLACK }]}
        >
          {label}
        </Text>
      </EnteringView>
    </LayoutAnimationConfig>
  );
}

/**
 * Lays the primary's labels out unseen: each one's natural width on one line, and its height within the room it
 * has. The texts remount whenever what they measure changes, so every new label reports.
 */
function LabelMeter({
  button,
  room,
  meterKey,
  report,
}: {
  button: DockButton;
  room: number;
  meterKey: string;
  report: (field: MeterField, value: number) => void;
}) {
  const texts: { text: string; width: MeterField; height: MeterField }[] = [{ text: button.label, width: 'label', height: 'labelHeight' }];
  if (button.shortLabel !== undefined) texts.push({ text: button.shortLabel, width: 'short', height: 'shortHeight' });
  return (
    <View pointerEvents="none" aria-hidden style={styles.meter}>
      <View style={styles.meterCanvas}>
        {texts.map(({ text, width, height }) => (
          <View key={`${meterKey}\n${width}`} style={styles.meterGroup}>
            <View style={styles.meterLine}>
              <Text
                role={ACTION.label.role}
                weight={ACTION.label.weight}
                onLayout={(event: LayoutChangeEvent) => report(width, event.nativeEvent.layout.width)}
              >
                {text}
              </Text>
            </View>
            <View style={{ width: room }}>
              <Text
                role={ACTION.label.role}
                weight={ACTION.label.weight}
                style={styles.faceLabel}
                onLayout={(event: LayoutChangeEvent) => report(height, event.nativeEvent.layout.height)}
              >
                {text}
              </Text>
            </View>
          </View>
        ))}
      </View>
    </View>
  );
}

// --- Side buttons --------------------------------------------------------------------------------

function SideButton({
  button,
  slot,
  moment,
  held,
  motionReduced,
  highContrast,
  run,
}: {
  button: DockSideButton;
  slot: Slot;
  moment: DockTransition;
  /** Through a hold the × stays, but presses go nowhere: the model has moved on. */
  held: boolean;
  motionReduced: boolean;
  highContrast: boolean;
  run: SaveDockFlow['run'];
}) {
  const theme = useTheme();
  const opener = useRef<HostInstance>(null);
  // Increase Contrast outlines the `bg.field` circles like secondary buttons (3.1.3).
  const edge = highContrast ? { borderWidth: 1, borderColor: theme.colors.line.border } : undefined;
  const press = () => run(button.action, opener);
  return (
    <EnteringView
      entering={sideEntering(moment, button.kind, motionReduced)}
      exiting={sideExiting(moment, button.kind, motionReduced)}
      style={[styles.side, { left: slot.x, top: slot.y }]}
    >
      {button.kind === 'quality' ? (
        // The chip itself is the opener focus returns to (12.2): a wrapper View can't take screen-reader focus.
        <QualityChip
          ref={opener}
          label={button.label}
          saver={button.saver}
          accessibilityLabel={button.accessibilityLabel}
          accessibilityHint={button.accessibilityHint}
          onPress={press}
          style={edge}
        />
      ) : (
        <IconButton
          ref={opener}
          variant="filled"
          icon={button.icon}
          accessibilityLabel={button.accessibilityLabel}
          accessibilityHint={button.accessibilityHint}
          disabled={button.disabled}
          busy={held}
          onPress={press}
          style={edge}
        />
      )}
    </EnteringView>
  );
}

/** 4.3: the × at T0 + 60, the chip at R + 40; after a hold, the 160 cross-fade. */
function sideEntering(moment: DockTransition, kind: DockSideButton['kind'], motionReduced: boolean) {
  if (moment === 'cancel' || moment === 'fail') return crossFadeIn(CANCEL.crossFade);
  if (motionReduced) return moment === 'done' ? crossFadeIn(DONE.reduced) : fadeIn(true);
  const delay = sideEnterDelay(moment, kind);
  return WEB ? crossFadeIn(motion.dur.micro, delay) : popIn(delay);
}

/** The chip leaves at T0 (90), the × at D (120), both shrinking to 0.6; after a hold, the 160 cross-fade. */
function sideExiting(moment: DockTransition, kind: DockSideButton['kind'], motionReduced: boolean) {
  if (moment === 'cancel' || moment === 'fail') return crossFadeOut(CANCEL.crossFade);
  if (motionReduced) return fadeOut(true);
  return WEB ? crossFadeOut(sideExitMs(kind)) : popOut(sideExitMs(kind));
}

const styles = StyleSheet.create({
  outer: { alignSelf: 'center', marginBottom: DOCK.bottomGap },
  surface: { padding: DOCK.padding, gap: DOCK.gap },
  captionRow: { minHeight: DOCK.captionRow, paddingLeft: DOCK.captionInset, justifyContent: 'center' },
  captionRowEmpty: { minHeight: 0 },
  caption: { flexDirection: 'row', alignItems: 'center', gap: DOCK.captionIconGap, minHeight: DOCK.captionRow },
  captionText: { flexShrink: 1 },
  actionRow: { position: 'relative' },
  slot: { position: 'absolute' },
  // Clips the ripple, the Charge and the face to the pill; the focus ring draws outside the clip.
  host: { ...StyleSheet.absoluteFill, borderRadius: radius.pill, overflow: 'hidden' },
  // On the web a leaving layer hands what's in it to a copy, and a browser drops a click whose target has moved since the
  // press. So there only the button itself is a target. Phones keep a touched view until the touch ends.
  layer: { ...StyleSheet.absoluteFill, ...(WEB ? { pointerEvents: 'none' as const } : null) },
  face: {
    ...StyleSheet.absoluteFill,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: ACTION.iconGap,
    paddingHorizontal: ACTION.paddingX,
  },
  faceLabel: { textAlign: 'center', flexShrink: 1 },
  check: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' },
  ring: { position: 'absolute', width: RING_SIZE, height: RING_SIZE },
  side: { position: 'absolute', width: ACTION.side, height: ACTION.side },
  // A zero-size clip: the meter lays out, draws nothing and never widens the page on web.
  meter: { position: 'absolute', left: 0, top: 0, width: 0, height: 0, overflow: 'hidden', opacity: 0 },
  // Out of the clip's flow: in it, iOS and Android would never measure a label taller than the clip, which is 0.
  meterCanvas: { position: 'absolute', left: 0, top: 0, width: METER_CANVAS, alignItems: 'flex-start' },
  meterGroup: { alignItems: 'flex-start' },
  meterLine: { flexDirection: 'row' },
});
