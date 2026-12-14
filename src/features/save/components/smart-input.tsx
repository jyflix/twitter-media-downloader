/**
 * SmartInput (docs/DESIGN.md 6.2, 11.10, 4.3 "Input focus" and "Link detected"): the Dock's link field, drawn from
 * the model's `DockInput`.
 *
 * - Box: at least 48 pt (it grows with the uncapped `body` text), radius 24, `bg.field`, padding 14 left and 6
 *   right, a 20 pt leading icon 10 pt before the text.
 * - Outline: 1.5 pt `accent.fill` while focused (`focus.ring` with High Contrast), fading over `dur.fast`; 1.5 pt
 *   `status.warning` after an invalid submit. High Contrast adds a 1 pt `line.border` edge (3.1.3).
 * - The leading icon cross-fades (120); the detected check pops (0.6 → 1, `spring.pop`). Reduce Motion: 150 fades.
 * - The clear × (a 28 pt `bg.pressed` circle in a 44 pt target) shows whenever there is text; it reads "Cancel"
 *   while resolving.
 * - `lift` mode draws the Link Lift over the field. The text turns transparent, so the field keeps its value for
 *   screen readers and a tap still lands in it.
 * - Announces (12.2): the detected link when the check appears in the focused field, and the inline `hint` when it
 *   appears or changes. Paste control, Paste link and share arrivals stay quiet (12.6, script A).
 */
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { Platform, StyleSheet, TextInput, View } from 'react-native';
import Animated, {
  type EntryExitAnimationFunction,
  LayoutAnimationConfig,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';

import { t } from '@/copy';
import { fontFace, motion, useTheme } from '@/theme';
import { useA11y } from '@/theme/a11y';
import { themePlatform } from '@/theme/theme-root';
import {
  announce,
  easing,
  fadeIn,
  fadeOut,
  hitSlopFor,
  Icon,
  PRESSED_TEXT_OPACITY,
  Pressable,
  platformSide,
  resolveColor,
  withAlpha,
} from '@/ui';
import { announcesDetected, detectedHint } from '../dock/a11y';
import { INPUT_EDGE, INPUT_RING, inputOutline } from '../dock/look';
import type { DockInput } from '../dock-model';
import { LinkLift } from './link-lift';

const BOX = { minHeight: 48, radius: 24, paddingLeft: 14, paddingRight: 6, icon: 20, iconGap: 10 } as const;
const CLEAR = { target: 44, disc: 28, icon: 16 } as const;
/** The leading icon's cross-fade (4.3). */
const ICON_FADE = 120;

/** The detected check: scale 0.6 → 1 with `spring.pop` while it fades in. Web runs the plain fade. */
const popIn: EntryExitAnimationFunction = () => {
  'worklet';
  return {
    initialValues: { opacity: 0, transform: [{ scale: 0.6 }] },
    animations: {
      opacity: withTiming(1, { duration: ICON_FADE }),
      transform: [{ scale: withSpring(1, motion.spring.pop) }],
    },
  };
};

export type SmartInputProps = {
  input: DockInput;
  onChangeText: (text: string) => void;
  /** Go on the keyboard. */
  onSubmit: () => void;
  /** The ×: Clear link, or Cancel while resolving. */
  onClear: () => void;
  onFocusChange?: (focused: boolean) => void;
  /** An inline hint to announce when it appears or changes (8.6, 12.2). */
  hint?: string;
};

export function SmartInput({ input, onChangeText, onSubmit, onClear, onFocusChange, hint }: SmartInputProps) {
  const theme = useTheme();
  const highContrast = useA11y((state) => state.highContrast);
  const motionReduced = useA11y((state) => state.motionReduced);
  const boldText = useA11y((state) => state.boldText);
  const side = platformSide();
  const [focused, setFocused] = useState(false);
  const outline = inputOutline({ focused, warning: input.warning, highContrast });

  // The outline keeps its last color while it fades out.
  const [ringColor, setRingColor] = useState(outline.ring ?? 'accent.fill');
  if (outline.ring !== null && outline.ring !== ringColor) setRingColor(outline.ring);
  const ring = useSharedValue(outline.ring === null ? 0 : 1);
  useEffect(() => {
    ring.set(withTiming(outline.ring === null ? 0 : 1, { duration: motion.dur.fast, easing: easing.standard }));
  }, [outline.ring, ring]);
  const ringStyle = useAnimatedStyle(() => ({ opacity: ring.get() }));

  const announceDetected = useEffectEvent((before: DockInput['icon'], after: DockInput['icon'], edited: boolean) => {
    if (announcesDetected(before, after, focused, edited)) announce(detectedHint(input.value, side));
  });
  const last = useRef({ icon: input.icon, value: input.value });
  useEffect(() => {
    announceDetected(last.current.icon, input.icon, last.current.value !== input.value);
    last.current = { icon: input.icon, value: input.value };
  }, [input.icon, input.value]);
  useHintAnnouncement(hint);

  const accent = theme.colors.accent.fill;
  const lifted = input.mode === 'lift' && input.lift !== undefined;
  const iconEntering = motionReduced
    ? fadeIn(true)
    : input.icon === 'circle-check' && Platform.OS !== 'web'
      ? popIn
      : fadeIn(false, ICON_FADE);
  const face = fontFace({ weight: theme.type.body.weight }, themePlatform, boldText);

  return (
    <View style={[styles.box, { backgroundColor: theme.colors.bg.field }]}>
      <View style={styles.icon}>
        <LayoutAnimationConfig skipEntering skipExiting>
          <Animated.View
            key={`${input.icon}:${input.iconColor}`}
            entering={iconEntering}
            exiting={fadeOut(motionReduced, ICON_FADE)}
            style={styles.layer}
          >
            <Icon name={input.icon} size={BOX.icon} color={input.iconColor} />
          </Animated.View>
        </LayoutAnimationConfig>
      </View>
      <View style={styles.field}>
        <TextInput
          value={input.value}
          onChangeText={onChangeText}
          onSubmitEditing={onSubmit}
          onFocus={() => {
            setFocused(true);
            onFocusChange?.(true);
          }}
          onBlur={() => {
            setFocused(false);
            onFocusChange?.(false);
          }}
          placeholder={input.placeholder}
          placeholderTextColor={theme.colors.text.tertiary}
          keyboardType="url"
          inputMode="url"
          textContentType="URL"
          autoComplete="off"
          importantForAutofill="no"
          autoCapitalize="none"
          autoCorrect={false}
          spellCheck={false}
          returnKeyType="go"
          enterKeyHint="go"
          submitBehavior="blurAndSubmit"
          // 6.2: the caret and the selection in accent.fill; Android highlights at 40% under its own caret and handles.
          selectionColor={Platform.OS === 'android' ? withAlpha(accent, 0.4) : accent}
          cursorColor={accent}
          selectionHandleColor={accent}
          maxFontSizeMultiplier={0}
          accessibilityLabel={t('a11y.input.label')}
          accessibilityHint={t('a11y.input.hint')}
          style={[
            styles.text,
            {
              fontSize: theme.type.body.size,
              letterSpacing: theme.type.body.tracking,
              color: lifted ? 'transparent' : theme.colors.text.primary,
              ...face,
            },
          ]}
        />
        {lifted && input.lift ? <LinkLift title={input.lift.title} link={input.lift.link} style={styles.lift} /> : null}
      </View>
      {input.clear !== null ? (
        <Animated.View entering={fadeIn(motionReduced, ICON_FADE)} exiting={fadeOut(motionReduced, ICON_FADE)}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={input.clearLabel ?? t('a11y.input.clear')}
            onPress={onClear}
            pressedOpacity={PRESSED_TEXT_OPACITY}
            ripple="field"
            rippleRadius={CLEAR.disc / 2}
            hitSlop={hitSlopFor(CLEAR.target)}
            style={styles.clear}
          >
            <View style={[styles.disc, { backgroundColor: theme.colors.bg.pressed }]}>
              <Icon name="x" size={CLEAR.icon} color="text.secondary" />
            </View>
          </Pressable>
        </Animated.View>
      ) : null}
      {outline.edge !== null ? (
        <View pointerEvents="none" style={[styles.outline, { borderWidth: INPUT_EDGE, borderColor: resolveColor(theme, outline.edge) }]} />
      ) : null}
      <Animated.View
        pointerEvents="none"
        style={[styles.outline, { borderWidth: INPUT_RING, borderColor: resolveColor(theme, ringColor) }, ringStyle]}
      />
    </View>
  );
}

/** Typing changes the hint with every key: it is spoken at most once per this long, the latest one last (8.6). */
const HINT_SPACING_MS = 500;

/** Announces the inline hint when it appears or changes (8.6, 12.2), at most once per HINT_SPACING_MS. */
function useHintAnnouncement(hint: string | undefined): void {
  const lastSpoken = useRef(0);
  useEffect(() => {
    if (!hint) return;
    const wait = lastSpoken.current + HINT_SPACING_MS - Date.now();
    const speak = () => {
      lastSpoken.current = Date.now();
      announce(hint);
    };
    if (wait <= 0) {
      speak();
      return;
    }
    // A newer hint within the wait replaces this one: the cleanup drops it.
    const timer = setTimeout(speak, wait);
    return () => clearTimeout(timer);
  }, [hint]);
}

const styles = StyleSheet.create({
  box: {
    minHeight: BOX.minHeight,
    borderRadius: BOX.radius,
    paddingLeft: BOX.paddingLeft,
    paddingRight: BOX.paddingRight,
    flexDirection: 'row',
    alignItems: 'center',
    gap: BOX.iconGap,
  },
  icon: { width: BOX.icon, height: BOX.icon },
  layer: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, alignItems: 'center', justifyContent: 'center' },
  field: { flex: 1, alignSelf: 'stretch', justifyContent: 'center' },
  // The field fills the box's height, so a tap anywhere in it focuses the field.
  text: {
    flex: 1,
    minHeight: BOX.minHeight,
    paddingVertical: 0,
    paddingHorizontal: 0,
    margin: 0,
    includeFontPadding: false,
    // The browser's own focus outline: the field draws its own ring.
    ...(Platform.OS === 'web' ? { outlineStyle: 'solid', outlineWidth: 0 } : null),
  },
  lift: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 },
  clear: { width: CLEAR.target, height: CLEAR.target, alignItems: 'center', justifyContent: 'center', borderRadius: CLEAR.target / 2 },
  disc: { width: CLEAR.disc, height: CLEAR.disc, borderRadius: CLEAR.disc / 2, alignItems: 'center', justifyContent: 'center' },
  outline: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, borderRadius: BOX.radius },
});
