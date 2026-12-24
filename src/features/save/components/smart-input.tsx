/**
 * SmartInput (docs/DESIGN.md 6.2): the Dock's link field, drawn from the model's `DockInput`.
 *
 * - The outline is `accent.fill` while focused and `status.warning` after an invalid submit (`inputOutline()`).
 * - The × shows whenever there is text; it means "Cancel" while a post resolves.
 * - `lift` mode draws the Link Lift, two tidy lines, over the field. The text itself can't be seen then (`UNSEEN_TEXT`),
 *   so the field keeps its value for screen readers and a tap still lands in it.
 * - It announces the inline `hint` when it appears or changes (12.2). A pasted or shared link is not announced here, on
 *   purpose (12.6).
 */
import { type Ref, useEffect, useRef, useState } from 'react';
import { Platform, StyleSheet, TextInput, type TextInputInstance, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

import { t } from '@/copy';
import { fontFace, motion, useTheme } from '@/theme';
import { useA11y } from '@/theme/a11y';
import { themePlatform } from '@/theme/theme-root';
import {
  announce,
  EnteringView,
  easing,
  fadeIn,
  fadeOut,
  hitSlopFor,
  Icon,
  PRESSED_TEXT_OPACITY,
  Pressable,
  resolveColor,
  UNSEEN_TEXT,
  UNSEEN_TEXT_ON_DARK,
  withAlpha,
} from '@/ui';

import { FIELD } from '../dock/geometry';
import { INPUT_EDGE, INPUT_RING, inputOutline } from '../dock/look';
import type { DockInput } from '../dock-model';
import { LinkLift } from './link-lift';

/** The clear ×: a 28 pt disc in a 44 pt target. */
const CLEAR = { target: 44, disc: 28, icon: 16 } as const;
/** The ×'s cross-fade. */
const CLEAR_FADE = 120;

export type SmartInputProps = {
  input: DockInput;
  onChangeText: (text: string) => void;
  /** Go on the keyboard. */
  onSubmit: () => void;
  /** The ×: Clear link, or Cancel while resolving. */
  onClear: () => void;
  onFocusChange?: (focused: boolean) => void;
  /** An inline hint to announce when it appears or changes. */
  hint?: string;
  /** The field itself, to move a screen reader there. */
  ref?: Ref<TextInputInstance>;
};

export function SmartInput({ input, onChangeText, onSubmit, onClear, onFocusChange, hint, ref }: SmartInputProps) {
  const theme = useTheme();
  const highContrast = useA11y((state) => state.highContrast);
  const motionReduced = useA11y((state) => state.motionReduced);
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

  useHintAnnouncement(hint);

  const accent = theme.colors.accent.fill;
  const lifted = input.mode === 'lift' && input.lift !== undefined;
  const face = fontFace({ weight: theme.type.body.weight }, themePlatform);

  return (
    <View style={[styles.box, { backgroundColor: theme.colors.bg.field }]}>
      <View style={styles.field}>
        <TextInput
          ref={ref}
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
          // iOS makes its highlight translucent by itself; Android draws the color as it is.
          selectionColor={Platform.OS === 'android' ? withAlpha(accent, 0.4) : accent}
          cursorColor={accent}
          selectionHandleColor={accent}
          maxFontSizeMultiplier={0}
          accessibilityLabel={t('a11y.input.label')}
          accessibilityHint={t('a11y.input.hint')}
          style={[
            styles.text,
            lifted && styles.under,
            {
              fontSize: theme.type.body.size,
              letterSpacing: theme.type.body.tracking,
              color: lifted ? (theme.scheme === 'dark' ? UNSEEN_TEXT_ON_DARK : UNSEEN_TEXT) : theme.colors.text.primary,
              ...face,
            },
          ]}
        />
        {lifted && input.lift ? <LinkLift title={input.lift.title} link={input.lift.link} /> : null}
      </View>
      {input.clear !== null ? (
        <EnteringView entering={fadeIn(motionReduced, CLEAR_FADE)} exiting={fadeOut(motionReduced, CLEAR_FADE)}>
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
        </EnteringView>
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
    minHeight: FIELD.height,
    borderRadius: FIELD.radius,
    paddingLeft: FIELD.paddingLeft,
    paddingRight: FIELD.paddingRight,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  field: { flex: 1, alignSelf: 'stretch', justifyContent: 'center' },
  // The field fills the box's height, so a tap anywhere in it focuses the field.
  text: {
    flex: 1,
    minHeight: FIELD.height,
    paddingVertical: 0,
    paddingHorizontal: 0,
    margin: 0,
    includeFontPadding: false,
    // The browser's own focus outline: the field draws its own ring.
    ...(Platform.OS === 'web' ? { outlineStyle: 'solid', outlineWidth: 0 } : null),
  },
  // Under the Link Lift, whose two lines give the box its height: large text makes them taller than the field.
  under: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 },
  clear: { width: CLEAR.target, height: CLEAR.target, alignItems: 'center', justifyContent: 'center', borderRadius: CLEAR.target / 2 },
  disc: { width: CLEAR.disc, height: CLEAR.disc, borderRadius: CLEAR.disc / 2, alignItems: 'center', justifyContent: 'center' },
  outline: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, borderRadius: FIELD.radius },
});
