/**
 * NoticeRow (docs/DESIGN.md 6.3): the one-line status row at the top of the Dock, in seven variants. The tone shows
 * only in the container and the icon (./looks.ts); the title is `callout` 600 in `text.primary` and the body
 * `footnote` in `text.secondary` in every variant.
 *
 * - Size: at least 44 (title only) or 56 (two lines), radius 24, padding 14 left and 6 right beside a × (14
 *   otherwise), 10 between icon and text.
 * - Trailing: a 36 pt × (`onDismiss`), a 16 pt chevron (`onPress` with `chevron`), or nothing. A tappable row is
 *   one button labeled with its title and body; a row with a × is plain text beside its own × button, so the two
 *   never nest.
 * - `suggestion` shows the `eyebrow` ("COPIED FROM X") above the link, middle-truncated.
 * - `kept` draws the 4 pt mini bar of a failed transfer: the bytes kept, in `progress.frozen`.
 * - Enters with a fade (160 after 60 ms, `ease.enter`) and leaves with one (`ease.exit`); 150 ms fades with Reduce
 *   Motion. The Dock animates its height around it.
 * - `success`, `warning` and `danger` are announced when they appear, as "{title}. {body}" (12.2); with an `id`,
 *   only once per id, however often the row remounts. Like every announcement of the Save screen, only while the
 *   app is active and the row's screen is in front with nothing above it: a notice that appears while the user is
 *   elsewhere isn't spoken there, or later (the TransferPill's announcer tells a transfer that ends off screen).
 */
import { useIsFocused } from 'expo-router';
import { useEffect, useEffectEvent } from 'react';
import { AppState, type StyleProp, StyleSheet, View, type ViewStyle } from 'react-native';
import Animated from 'react-native-reanimated';

import { t } from '@/copy';
import { useTheme } from '@/theme';
import { useA11y } from '@/theme/a11y';

import { announce, announceOnce } from './a11y/announce';
import { fadeIn, fadeOut } from './animation';
import { resolveColor } from './color';
import { Icon, type IconName } from './icon';
import { IconButton } from './icon-button';
import { NOTICE_LOOK, type NoticeVariant } from './looks';
import { NOTICE, PRESSED_TEXT_OPACITY } from './metrics';
import { Pressable } from './pressable';
import { ProgressBar } from './progress-bar';
import { Text } from './text';

export type { NoticeVariant } from './looks';

type Trailing =
  | { onDismiss?: () => void; dismissLabel?: string; onPress?: never; chevron?: never }
  | { onPress: () => void; chevron?: boolean; onDismiss?: never; dismissLabel?: never };

export type NoticeRowProps = Trailing & {
  /** The notice's id: an announced notice isn't announced again when it remounts (12.2). */
  id?: string;
  variant: NoticeVariant;
  title: string;
  body?: string;
  /** The icon section 8 names for `warning` and `danger`. Default: the variant's. */
  icon?: IconName;
  /** `suggestion` only: the micro eyebrow above the link. */
  eyebrow?: string;
  /** Transfer errors: the share of bytes kept (0–1), shown as the frozen mini bar. */
  kept?: number;
  /** What `success`, `warning` and `danger` announce. Default "{title}. {body}". */
  announcement?: string;
  style?: StyleProp<ViewStyle>;
};

function dismissLabelFor(variant: NoticeVariant): string {
  if (variant === 'nudge') return t('a11y.notice.dismissNudge');
  if (variant === 'suggestion') return t('a11y.notice.notNow');
  return t('a11y.notice.dismiss');
}

export function NoticeRow({
  id,
  variant,
  title,
  body,
  icon,
  eyebrow,
  kept,
  announcement,
  onDismiss,
  dismissLabel,
  onPress,
  chevron = false,
  style,
}: NoticeRowProps) {
  const theme = useTheme();
  const motionReduced = useA11y((state) => state.motionReduced);
  const look = NOTICE_LOOK[variant];
  const spoken = body ? t('a11y.error.card', { title, body }) : title;
  const message = announcement ?? spoken;

  // 12.2's gate, read when the notice appears: focus coming back later doesn't speak it.
  const focused = useIsFocused();
  const inFront = useEffectEvent(() => focused && AppState.currentState === 'active');
  useEffect(() => {
    if (!look.announced || !inFront()) return;
    if (id === undefined) announce(message);
    else announceOnce(id, message);
  }, [look.announced, message, id]);

  const suggestion = variant === 'suggestion';
  // A tappable row is one button; otherwise the text is one element beside the × button.
  const text = (
    <View style={styles.text} accessible={!onPress} accessibilityLabel={onPress ? undefined : spoken}>
      {suggestion && eyebrow ? (
        <Text role="micro" color="text.tertiary" numberOfLines={1}>
          {eyebrow}
        </Text>
      ) : null}
      <Text
        role={suggestion ? 'footnote' : 'callout'}
        weight={600}
        numberOfLines={suggestion ? 1 : undefined}
        ellipsizeMode={suggestion ? 'middle' : undefined}
      >
        {title}
      </Text>
      {body ? (
        <Text role="footnote" color="text.secondary">
          {body}
        </Text>
      ) : null}
    </View>
  );

  const frame: ViewStyle[] = [
    styles.row,
    {
      backgroundColor: resolveColor(theme, look.container),
      minHeight: body || (suggestion && eyebrow) ? NOTICE.minHeight.twoLines : NOTICE.minHeight.oneLine,
      paddingRight: onDismiss ? NOTICE.paddingRight.dismiss : NOTICE.paddingRight.other,
    },
  ];
  if (kept !== undefined) frame.push(styles.withBar);

  const content = (
    <>
      <Icon name={icon ?? look.icon} size={NOTICE.icon} color={look.iconColor} />
      {text}
      {onDismiss ? (
        <IconButton variant="compact" icon="x" accessibilityLabel={dismissLabel ?? dismissLabelFor(variant)} onPress={onDismiss} />
      ) : null}
      {onPress && chevron ? <Icon name="chevron-right" size={16} color="text.secondary" /> : null}
      {kept !== undefined ? <ProgressBar progress={kept} tone="frozen" style={styles.bar} /> : null}
    </>
  );

  return (
    <Animated.View entering={fadeIn(motionReduced, theme.motion.dur.fast, 60)} exiting={fadeOut(motionReduced)} style={style}>
      {onPress ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={spoken}
          onPress={onPress}
          scale
          // Without the scale (Reduce Motion), the row dims instead, so a tap still shows.
          pressedOpacity={motionReduced ? PRESSED_TEXT_OPACITY : undefined}
          ripple="field"
          // The press animation owns backgroundColor, so the container color goes through `background`.
          background={look.container}
          style={[...frame, styles.clip]}
        >
          {content}
        </Pressable>
      ) : (
        <View style={frame}>{content}</View>
      )}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: NOTICE.iconGap,
    borderRadius: NOTICE.radius,
    paddingLeft: NOTICE.paddingLeft,
    paddingVertical: 8,
  },
  text: { flex: 1, minWidth: 0 },
  clip: { overflow: 'hidden' },
  // Room for the mini bar under the text.
  withBar: { paddingBottom: 8 + NOTICE.miniBar.height + 6 },
  bar: { position: 'absolute', left: NOTICE.miniBar.inset, right: NOTICE.miniBar.inset, bottom: 8 },
});
