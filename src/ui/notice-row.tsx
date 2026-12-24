/**
 * The status row at the top of the Dock (docs/DESIGN.md 6.3), in five variants. The variant shows only in the container
 * and the icon (./looks.ts).
 *
 * - The text is one element for screen readers, beside the × button: never one inside the other.
 * - `suggestion` (Android's copied link) shows an `eyebrow` above the link, which is shortened in the middle.
 * - `kept` draws the thin bar of a failed download: how much of the file was kept.
 * - It fades in and out; the Dock animates its height around it.
 * - `success`, `warning` and `danger` are spoken when they appear, but only while the app is active and nothing is above
 *   the row's screen. A notice that appears while the user is elsewhere isn't spoken, then or later.
 */
import { useIsFocused } from 'expo-router';
import { useEffect, useEffectEvent } from 'react';
import { AppState, type StyleProp, StyleSheet, View, type ViewStyle } from 'react-native';

import { t } from '@/copy';
import { useTheme } from '@/theme';
import { useA11y } from '@/theme/a11y';

import { announce, announceOnce } from './a11y/announce';
import { fadeIn, fadeOut } from './animation';
import { resolveColor } from './color';
import { EnteringView } from './entering-view';
import { Icon, type IconName } from './icon';
import { IconButton } from './icon-button';
import { NOTICE_LOOK, type NoticeVariant } from './looks';
import { NOTICE } from './metrics';
import { ProgressBar } from './progress-bar';
import { Text } from './text';

export type NoticeRowProps = {
  /** With an id, the notice is spoken only once, however often the row mounts again. */
  id?: string;
  variant: NoticeVariant;
  title: string;
  body?: string;
  /** Default: the variant's. */
  icon?: IconName;
  /** `suggestion` only: the small line above the link. */
  eyebrow?: string;
  /** Failed downloads: the share of bytes kept (0–1). */
  kept?: number;
  /** What a screen reader hears when the notice appears. Default "{title}. {body}". */
  announcement?: string;
  /** Shows the × after the text. */
  onDismiss?: () => void;
  /** The ×'s label. Default: the variant's. */
  dismissLabel?: string;
  style?: StyleProp<ViewStyle>;
};

function dismissLabelFor(variant: NoticeVariant): string {
  if (variant === 'nudge') return t('a11y.notice.dismissNudge');
  if (variant === 'suggestion') return t('a11y.notice.notNow');
  return t('a11y.notice.dismiss');
}

export function NoticeRow({ id, variant, title, body, icon, eyebrow, kept, announcement, onDismiss, dismissLabel, style }: NoticeRowProps) {
  const theme = useTheme();
  const motionReduced = useA11y((state) => state.motionReduced);
  const look = NOTICE_LOOK[variant];
  const spoken = body ? t('a11y.error.card', { title, body }) : title;
  const message = announcement ?? spoken;

  // An effect event, so the effect reads this when the notice appears and doesn't run again when focus comes back.
  const focused = useIsFocused();
  const inFront = useEffectEvent(() => focused && AppState.currentState === 'active');
  useEffect(() => {
    if (!look.announced || !inFront()) return;
    if (id === undefined) announce(message);
    else announceOnce(id, message);
  }, [look.announced, message, id]);

  const suggestion = variant === 'suggestion';
  const text = (
    <View style={styles.text} accessible accessibilityLabel={spoken}>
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
      {kept !== undefined ? <ProgressBar progress={kept} tone="frozen" style={styles.bar} /> : null}
    </>
  );

  return (
    <EnteringView entering={fadeIn(motionReduced, theme.motion.dur.fast, 60)} exiting={fadeOut(motionReduced)} style={style}>
      <View style={frame}>{content}</View>
    </EnteringView>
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
  // Room for the bar under the text.
  withBar: { paddingBottom: 8 + NOTICE.miniBar.height + 6 },
  bar: { position: 'absolute', left: NOTICE.miniBar.inset, right: NOTICE.miniBar.inset, bottom: 8 },
});
