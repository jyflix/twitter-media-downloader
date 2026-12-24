/**
 * The crash screens (docs/DESIGN.md 7.7). `AppErrorScreen` replaces the whole app when the root layout throws while
 * drawing. `ScreenErrorScreen` replaces one route, so a sheet that failed still closes onto Save.
 *
 * Anything the app shares could be what failed, so this file draws everything itself: no theme, stores, copy, icons or
 * Reanimated. Colors, sizes and the copied details come from ./crash.ts. The texts are inline; a test keeps them equal
 * to `strings.crash`.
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
  CRASH_MAX_FONT_SCALE,
  CRASH_METRICS,
  CRASH_PALETTES,
  CRASH_TYPE,
  type CrashEnvironment,
  type CrashFeedback,
  type CrashPalette,
  type CrashTypeRole,
  crashDetails,
  crashScheme,
  crashWeight,
  FEEDBACK_MS,
  keyboardFocus,
  knownProblemsUrl,
  speaksFeedback,
  tryRead,
} from '@/components/crash';

const COPY = {
  title: 'Something went wrong',
  appBody: 'Downloader hit an unexpected problem. Your saved videos are safe.',
  screenBody: 'This screen hit an unexpected problem. Your saved videos are safe.',
  retry: 'Try again',
  copyDetails: 'Copy error details',
  copied: 'Copied',
  knownProblems: 'Known problems',
  linkFailed: "Couldn't open the link",
  details: 'Downloader {version} ({build}) · {os} {osVersion} · {errorName}: {errorMessage}',
};

const FEEDBACK_TEXT: Record<CrashFeedback, string> = { copied: COPY.copied, linkFailed: COPY.linkFailed };

/** `{repository}/issues`, or nothing when the config has no usable repository: then the button isn't shown. */
const KNOWN_PROBLEMS = knownProblemsUrl(tryRead(() => Constants.expoConfig?.extra?.repository));

const ALL_EDGES = { top: true, bottom: true, left: true, right: true };

type Level = 'app' | 'screen';

/** Replaces the whole app when the root layout itself fails. */
export function AppErrorScreen(props: ErrorBoundaryProps) {
  return <ErrorScreen {...props} level="app" />;
}

/** Replaces one route, Save or a sheet, while the root around it keeps running. */
export function ScreenErrorScreen(props: ErrorBoundaryProps) {
  return <ErrorScreen {...props} level="screen" />;
}

function ErrorScreen({ error, retry, level }: ErrorBoundaryProps & { level: Level }) {
  const scheme = crashScheme(useColorScheme());
  const palette = CRASH_PALETTES[scheme];
  const boldText = useBoldText();
  const titleRef = useRef<HostInstance>(null);
  const [feedback, showFeedback] = useFeedback();
  const spoken = feedback && speaksFeedback(feedback, Platform.OS, Platform.Version) ? FEEDBACK_TEXT[feedback] : '';

  useEffect(() => {
    console.error(error);
    // If the root failed before its first frame, the splash screen is still up: reveal this screen.
    SplashScreen.hide();
  }, [error]);

  // The title takes screen-reader focus. React Native Web has no accessibility events.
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

  // iOS speaks a confirmation through VoiceOver's queue; Android and the web read the live region below.
  const confirm = (next: CrashFeedback) => {
    showFeedback(next);
    if (Platform.OS === 'ios' && speaksFeedback(next, Platform.OS, Platform.Version)) {
      AccessibilityInfo.announceForAccessibilityWithOptions(FEEDBACK_TEXT[next], { queue: true });
    }
  };

  const handleRetry = () => {
    SplashScreen.hide();
    void retry();
  };

  const handleCopy = async () => {
    try {
      if (await Clipboard.setStringAsync(crashDetails(COPY.details, crashEnvironment(), error))) confirm('copied');
    } catch {
      // Nothing to confirm: the label stays.
    }
  };

  const handleKnownProblems = () => {
    // The in-app browser: a link handed to the system could open an app that asks for an account.
    if (KNOWN_PROBLEMS) WebBrowser.openBrowserAsync(KNOWN_PROBLEMS).catch(() => confirm('linkFailed'));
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
            label={feedback === 'copied' ? COPY.copied : COPY.copyDetails}
            palette={palette}
            boldText={boldText}
            onPress={() => void handleCopy()}
            style={styles.firstTertiary}
          />
          {KNOWN_PROBLEMS ? (
            <CrashButton
              variant="tertiary"
              label={feedback === 'linkFailed' ? COPY.linkFailed : COPY.knownProblems}
              palette={palette}
              boldText={boldText}
              onPress={handleKnownProblems}
              trailing={feedback === 'linkFailed' ? undefined : <ArrowUpRight color={palette.tertiary} />}
            />
          ) : null}
        </View>
      </ScrollView>
      {Platform.OS !== 'ios' ? (
        // Tiny, with clear text: TalkBack skips a hidden one.
        <View aria-live="polite" pointerEvents="none" style={styles.liveRegion}>
          <Text style={styles.liveText}>{spoken}</Text>
        </View>
      ) : null}
    </SafeArea>
  );
}

/** The confirmation showing now, and a function that shows one for FEEDBACK_MS. */
function useFeedback(): [CrashFeedback | null, (feedback: CrashFeedback) => void] {
  const [shown, setShown] = useState<{ feedback: CrashFeedback } | null>(null);
  useEffect(() => {
    if (shown === null) return;
    const timer = setTimeout(() => setShown(null), FEEDBACK_MS);
    return () => clearTimeout(timer);
  }, [shown]);
  // A new object each time, so the effect restarts the time even for the same confirmation.
  return [shown?.feedback ?? null, (feedback) => setShown({ feedback })];
}

/** Read when copying, so a bad value can't stop the screen. */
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

/** iOS Bold Text. `useA11y` tracks it too, but may be what failed. */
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

/** A route pads by its screen's safe area. The root has no screen around it, so it pads by the window's. */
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

/** Text, drawn the way src/ui/text.tsx draws it. */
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

/** Looks like src/ui/button.tsx, without the press animation, which needs Reanimated. */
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

/** lucide's circle-alert. */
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
  root: { flex: 1 },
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
  // Not 'transparent', which Android draws black (UNSEEN_TEXT in src/ui/color.ts).
  liveText: { color: '#01010100' },
});
