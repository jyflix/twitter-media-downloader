/**
 * The crash screens (docs/DESIGN.md 7.7): `AppErrorScreen` replaces the whole app when the root layout throws while
 * drawing, `ScreenErrorScreen` replaces one screen and keeps the tab bar around it usable.
 *
 * ```
 * safe area, canvas color
 * └── ScrollView, its content centered while it fits
 *     └── column, at most 320 wide
 *         ├── alert: circle-alert 40 → 20 → title (header, focused on mount) → 8 → body
 *         ├── 24 → Try again (M primary, at least 160 wide)
 *         └── 8 → Copy error details (tertiary, "Copied" for 2 s) → Known problems ↗ (tertiary)
 * ```
 *
 * - **Self-contained.** Anything the app shares could be what failed, so nothing comes from the theme, stores, copy
 *   or icon set: colors, type, sizes and the copied details come from ./crash.ts, the copy is inline (a test keeps it
 *   equal to `strings.crash`), and the icons are inline SVG.
 * - **Safe area.** A screen-level crash pads by its screen's safe area, bars included, as the Save screen does; the
 *   root has no screen around it, so the app level pads by the window's.
 * - **Speech.** The title takes screen-reader focus on mount (12.2). "Copied" is spoken too where the system doesn't
 *   confirm copies itself: by VoiceOver's queue on iOS, through a live region of its own on Android 7–12 and the web.
 * - **Press feedback** is React Native's own: the pressed fill or opacity and the Android ripple of 6.4, without the
 *   iOS press scale, which needs Reanimated.
 */

import * as Clipboard from 'expo-clipboard';
import Constants from 'expo-constants';
import type { ErrorBoundaryProps } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import * as WebBrowser from 'expo-web-browser';
import { type ReactNode, type Ref, use, useEffect, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  type HostInstance,
  Platform,
  Pressable,
  type PressableProps,
  ScrollView,
  type StyleProp,
  StyleSheet,
  Text,
  type TextStyle,
  useColorScheme,
  View,
  type ViewStyle,
} from 'react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import { SafeAreaView } from 'react-native-screens/experimental';
import Svg, { Circle, Path } from 'react-native-svg';

import {
  COPIED_MS,
  CRASH_MAX_FONT_SCALE,
  CRASH_METRICS,
  CRASH_PALETTES,
  CRASH_TYPE,
  type CrashEnvironment,
  type CrashPalette,
  type CrashTypeRole,
  crashDetails,
  crashScheme,
  crashWeight,
  keyboardFocus,
  knownProblemsUrl,
  speaksCopied,
  tryRead,
} from '@/components/crash';

const COPY = {
  title: 'Something went wrong',
  appBody: 'X Video hit an unexpected problem. Your saved videos are safe.',
  screenBody: 'This screen hit an unexpected problem. Your saved videos are safe.',
  retry: 'Try again',
  copyDetails: 'Copy error details',
  copied: 'Copied',
  knownProblems: 'Known problems',
  details: 'X Video {version} ({build}) · {os} {osVersion} · {errorName}: {errorMessage}',
};

/** `{repository}/issues`, or nothing when the config has no usable repository: then the button isn't shown. */
const KNOWN_PROBLEMS = knownProblemsUrl(tryRead(() => Constants.expoConfig?.extra?.repository));

const ALL_EDGES = { top: true, bottom: true, left: true, right: true };

type Level = 'app' | 'screen';

/** Replaces the whole app when the root layout itself fails. */
export function AppErrorScreen(props: ErrorBoundaryProps) {
  return <ErrorScreen {...props} level="app" />;
}

/** Replaces one screen and keeps the navigation around it usable. */
export function ScreenErrorScreen(props: ErrorBoundaryProps) {
  return <ErrorScreen {...props} level="screen" />;
}

function ErrorScreen({ error, retry, level }: ErrorBoundaryProps & { level: Level }) {
  const scheme = crashScheme(useColorScheme());
  const palette = CRASH_PALETTES[scheme];
  const boldText = useBoldText();
  const titleRef = useRef<HostInstance>(null);
  const [copiedAt, setCopiedAt] = useState<number | null>(null);
  const copied = copiedAt !== null;
  const speaksHere = speaksCopied(Platform.OS, Platform.Version);

  useEffect(() => {
    console.error(error);
    // If the root failed before its first frame, the splash screen is still up: reveal this screen.
    SplashScreen.hide();
  }, [error]);

  // The title takes screen-reader focus (12.2). React Native Web has no accessibility events, so not on the web.
  useEffect(() => {
    if (Platform.OS === 'web') return;
    let mounted = true;
    AccessibilityInfo.isScreenReaderEnabled().then(
      (on) => {
        const title = titleRef.current;
        if (mounted && on && title) AccessibilityInfo.sendAccessibilityEvent(title, 'focus');
      },
      () => undefined,
    );
    return () => {
      mounted = false;
    };
  }, []);

  // "Copied" for 2 s (7.7); another copy starts the 2 s again.
  useEffect(() => {
    if (copiedAt === null) return;
    const timer = setTimeout(() => setCopiedAt(null), COPIED_MS);
    return () => clearTimeout(timer);
  }, [copiedAt]);

  const handleRetry = () => {
    SplashScreen.hide();
    void retry();
  };

  const handleCopy = async () => {
    try {
      const done = await Clipboard.setStringAsync(crashDetails(COPY.details, crashEnvironment(), error));
      if (!done) return;
    } catch {
      // Nothing to show: the screen has no toast system, and the label just stays.
      return;
    }
    setCopiedAt(Date.now());
    if (Platform.OS === 'ios') AccessibilityInfo.announceForAccessibilityWithOptions(COPY.copied, { queue: true });
  };

  const handleKnownProblems = () => {
    // The in-app browser, as Known problems elsewhere (8.2): a link handed to the system could open an app that asks
    // for an account. A failure has nowhere to show; the button stays.
    if (KNOWN_PROBLEMS) WebBrowser.openBrowserAsync(KNOWN_PROBLEMS).catch(() => undefined);
  };

  return (
    <SafeArea level={level} style={[styles.root, { backgroundColor: palette.canvas }]}>
      <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
      <ScrollView contentInsetAdjustmentBehavior="never" contentContainerStyle={styles.content}>
        <View style={styles.column}>
          <View role="alert" style={styles.message}>
            <View aria-hidden style={styles.icon}>
              <CircleAlert color={palette.icon} />
            </View>
            <CrashText
              ref={titleRef}
              type={CRASH_TYPE.title}
              color={palette.title}
              boldText={boldText}
              accessibilityRole="header"
              aria-level={1}
            >
              {COPY.title}
            </CrashText>
            <CrashText type={CRASH_TYPE.body} color={palette.body} boldText={boldText} style={styles.body}>
              {level === 'app' ? COPY.appBody : COPY.screenBody}
            </CrashText>
          </View>
          <CrashButton
            variant="primary"
            label={COPY.retry}
            palette={palette}
            boldText={boldText}
            onPress={handleRetry}
            style={styles.primary}
          />
          <CrashButton
            variant="tertiary"
            label={copied ? COPY.copied : COPY.copyDetails}
            palette={palette}
            boldText={boldText}
            onPress={() => void handleCopy()}
            style={styles.firstTertiary}
          />
          {KNOWN_PROBLEMS ? (
            <CrashButton
              variant="tertiary"
              label={COPY.knownProblems}
              palette={palette}
              boldText={boldText}
              onPress={handleKnownProblems}
              trailing={<ArrowUpRight color={palette.tertiary} />}
            />
          ) : null}
        </View>
      </ScrollView>
      {Platform.OS !== 'ios' && speaksHere ? (
        // Android 7–12 and the web hear "Copied" here. A 1 × 1 region with clear text: TalkBack skips a hidden one.
        <View aria-live="polite" pointerEvents="none" style={styles.liveRegion}>
          <Text style={styles.liveText}>{copied ? COPY.copied : ''}</Text>
        </View>
      ) : null}
    </SafeArea>
  );
}

/** What the copied details say about this build and phone (2.6): read when copying, so a bad value can't stop the screen. */
function crashEnvironment(): CrashEnvironment {
  const config = tryRead(() => Constants.expoConfig);
  return {
    os: Platform.OS,
    osVersion: Platform.Version,
    osRelease: tryRead(() => (Platform.OS === 'android' ? Platform.constants.Release : undefined)),
    releaseVersion: config?.extra?.releaseVersion,
    version: config?.version,
    androidVersionCode: config?.android?.versionCode,
    iosBuildNumber: config?.ios?.buildNumber,
  };
}

/** iOS Bold Text, which raises every weight a step (11.11). The theme tracks it too, but the theme may be what failed. */
function useBoldText(): boolean {
  const [boldText, setBoldText] = useState(false);
  useEffect(() => {
    if (Platform.OS !== 'ios') return;
    let mounted = true;
    AccessibilityInfo.isBoldTextEnabled().then(
      (on) => {
        if (mounted) setBoldText(on);
      },
      () => undefined,
    );
    const subscription = AccessibilityInfo.addEventListener('boldTextChanged', setBoldText);
    return () => {
      mounted = false;
      subscription.remove();
    };
  }, []);
  return boldText;
}

function SafeArea({ level, style, children }: { level: Level; style: StyleProp<ViewStyle>; children: ReactNode }) {
  const insets = use(SafeAreaInsetsContext);
  if (level === 'screen') {
    return (
      <SafeAreaView edges={ALL_EDGES} style={style}>
        {children}
      </SafeAreaView>
    );
  }
  const padding: ViewStyle | undefined = insets
    ? { paddingTop: insets.top, paddingBottom: insets.bottom, paddingLeft: insets.left, paddingRight: insets.right }
    : undefined;
  return <View style={[style, padding]}>{children}</View>;
}

type CrashTextProps = {
  type: CrashTypeRole;
  color: string;
  boldText: boolean;
  style?: TextStyle;
  children: string;
  ref?: Ref<HostInstance>;
  accessibilityRole?: 'header';
  'aria-level'?: number;
};

/** A 3.2 role, drawn the way src/ui/text.tsx draws it, capped at twice the base size (12.3). */
function CrashText({ type, color, boldText, style, ...rest }: CrashTextProps) {
  return (
    <Text
      maxFontSizeMultiplier={CRASH_MAX_FONT_SCALE}
      dynamicTypeRamp={Platform.OS === 'ios' ? type.ramp : undefined}
      {...rest}
      style={[
        {
          fontSize: type.fontSize,
          lineHeight: type.lineHeight,
          letterSpacing: type.letterSpacing,
          fontWeight: crashWeight(type.weight, Platform.OS, boldText),
          color,
        },
        styles.centered,
        Platform.OS === 'android' ? styles.androidText : null,
        style,
      ]}
    />
  );
}

type CrashButtonProps = {
  variant: 'primary' | 'tertiary';
  label: string;
  palette: CrashPalette;
  boldText: boolean;
  onPress: NonNullable<PressableProps['onPress']>;
  trailing?: ReactNode;
  style?: ViewStyle;
};

/** An M button (6.4): the primary's fill swaps to its pressed fill, a tertiary dims to 0.6; both ripple on Android. */
function CrashButton({ variant, label, palette, boldText, onPress, trailing, style }: CrashButtonProps) {
  const [focused, setFocused] = useState(false);
  const primary = variant === 'primary';

  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      onFocus={(event) => setFocused(keyboardFocus(event.nativeEvent?.target))}
      onBlur={() => setFocused(false)}
      android_ripple={{ color: primary ? palette.primaryRipple : palette.tertiaryRipple, foreground: true }}
      style={({ pressed }) => [
        styles.button,
        primary ? styles.primaryButton : styles.tertiaryButton,
        primary
          ? { backgroundColor: pressed ? palette.primaryPressed : palette.primary }
          : { opacity: pressed ? CRASH_METRICS.pressedTextOpacity : 1 },
        focused ? [styles.ring, { outlineColor: palette.focusRing }] : styles.noRing,
        style,
      ]}
    >
      <CrashText type={CRASH_TYPE.label} color={primary ? palette.primaryLabel : palette.tertiary} boldText={boldText} style={styles.label}>
        {label}
      </CrashText>
      {trailing}
    </Pressable>
  );
}

/** lucide's circle-alert, drawn here because the icon set may be what failed. */
function CircleAlert({ color }: { color: string }) {
  return (
    <Svg
      width={CRASH_METRICS.icon}
      height={CRASH_METRICS.icon}
      viewBox="0 0 24 24"
      fill="none"
      stroke={color}
      strokeWidth={CRASH_METRICS.iconStroke}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <Circle cx={12} cy={12} r={10} />
      <Path d="M12 8v4" />
      <Path d="M12 16h.01" />
    </Svg>
  );
}

/** lucide's arrow-up-right: the link leaves the app. */
function ArrowUpRight({ color }: { color: string }) {
  return (
    <View aria-hidden>
      <Svg
        width={CRASH_METRICS.arrow}
        height={CRASH_METRICS.arrow}
        viewBox="0 0 24 24"
        fill="none"
        stroke={color}
        strokeWidth={CRASH_METRICS.arrowStroke}
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <Path d="M7 7h10v10" />
        <Path d="M7 17 17 7" />
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  // On the web the tab slot sizes each screen to its content, so the screen fills its slot itself.
  root: Platform.OS === 'web' ? StyleSheet.absoluteFill : { flex: 1 },
  content: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', padding: CRASH_METRICS.padding },
  column: { width: '100%', maxWidth: CRASH_METRICS.maxWidth, alignItems: 'center' },
  message: { alignItems: 'center', alignSelf: 'stretch' },
  icon: { marginBottom: CRASH_METRICS.iconGap },
  body: { marginTop: CRASH_METRICS.titleGap },
  centered: { textAlign: 'center' },
  androidText: { includeFontPadding: false },
  primary: { marginTop: CRASH_METRICS.bodyGap },
  firstTertiary: { marginTop: CRASH_METRICS.actionGap },
  button: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: CRASH_METRICS.arrowGap,
    minHeight: CRASH_METRICS.buttonHeight,
    paddingHorizontal: CRASH_METRICS.buttonPaddingX,
    paddingVertical: CRASH_METRICS.buttonPaddingY,
    borderRadius: CRASH_METRICS.pill,
    // Clips the Android ripple to the pill; the focus ring draws outside the clip.
    overflow: 'hidden',
  },
  primaryButton: { minWidth: CRASH_METRICS.primaryMinWidth },
  tertiaryButton: { minWidth: CRASH_METRICS.tertiaryMinWidth },
  label: { flexShrink: 1 },
  ring: { outlineWidth: CRASH_METRICS.focusRing, outlineOffset: CRASH_METRICS.focusRingOffset, outlineStyle: 'solid' },
  // Also replaces the browser's own focus outline on the web.
  noRing: { outlineWidth: 0 },
  liveRegion: { position: 'absolute', left: 0, bottom: 0, width: 1, height: 1, overflow: 'hidden' },
  liveText: { color: 'transparent' },
});
