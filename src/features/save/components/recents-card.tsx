/**
 * The recents on the idle Save canvas (docs/DESIGN.md 7.1, 6.25 compact rows): "Recent" (`footnote` 600,
 * `text.secondary`, a header), then a `bg.surface` card (radius 20, e1) with the newest 5 items as 64 pt rows and a
 * "See all in Library" row. Separators are inset 76, to the text.
 *
 * - A row: the 48 pt thumbnail (radius 10; veiled with `cloud-download` when its file was removed), then "NASA · 2h"
 *   and the meta line. A tap opens the Player, which offers Download again for a removed file (6.26).
 * - Thumbnails come from the memory and disk cache on the first frame; those that missed it fade in over 150 ms (4.3).
 * - **Accessibility** (12.1): the title, then each row as one button read in the Library row's words, then See all.
 */
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { Fragment, useRef, useState } from 'react';
import { type HostInstance, Keyboard, type StyleProp, StyleSheet, View, type ViewStyle } from 'react-native';

import { t } from '@/copy';
import type { LibraryItem } from '@/core/library';
import { LOCAL_IMAGES } from '@/features/post/local-images';
import { useTheme } from '@/theme';
import { Icon, Pressable, platformSide, rememberOpener, Text } from '@/ui';

import { type RecentRow, recentRows } from '../screen/recents';

const THUMB = 48;
const CARD_RADIUS = 20;
/** Where the separators start: the row's 16 pt padding, the thumbnail and its 12 pt gap (6.25). */
const SEPARATOR_INSET = 76;
const FADE = { duration: 150, skipOnCacheHit: 'all' } as const;

export type RecentsCardProps = {
  /** The Library, newest first. */
  items: readonly LibraryItem[];
  style?: StyleProp<ViewStyle>;
};

export function RecentsCard({ items, style }: RecentsCardProps) {
  const theme = useTheme();
  // "· 2h" counts from when the recents appeared; they appear afresh each time the canvas returns to idle.
  const [now] = useState(Date.now);
  const rows = recentRows(items, now, platformSide(), LOCAL_IMAGES);
  const separator = { backgroundColor: theme.colors.line.separator, marginLeft: SEPARATOR_INSET };
  // The shadow (or the dark theme's edge) is on the outer view; the inner one clips the rows' pressed fills, which
  // would clip the shadow too.
  const edge = theme.elevation.e1.borderWidth ?? 0;

  return (
    <View style={[styles.section, style]}>
      {/* Level 2 under the screen title: React Native Web makes a heading with no level an h1. Native ignores it. */}
      <Text role="footnote" weight={600} color="text.secondary" accessibilityRole="header" aria-level={2}>
        {t('save.recents.title')}
      </Text>
      <View style={[styles.card, { backgroundColor: theme.colors.bg.surface }, theme.elevation.e1]}>
        <View style={[styles.clip, { borderRadius: CARD_RADIUS - edge }]}>
          {rows.map((row) => (
            <Fragment key={row.id}>
              <RecentRowView row={row} />
              <View style={[styles.separator, separator]} />
            </Fragment>
          ))}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('save.recents.seeAll')}
            pressedBackground="bg.pressed"
            scale={false}
            onPress={() => router.navigate('/library')}
            style={styles.seeAll}
          >
            <Text role="callout" weight={600} style={styles.seeAllLabel}>
              {t('save.recents.seeAll')}
            </Text>
            <Icon name="chevron-right" size={16} color="text.tertiary" />
          </Pressable>
        </View>
      </View>
    </View>
  );
}

function RecentRowView({ row }: { row: RecentRow }) {
  const theme = useTheme();
  const ref = useRef<HostInstance>(null);
  const [failed, setFailed] = useState(false);

  const open = () => {
    Keyboard.dismiss();
    rememberOpener(ref);
    router.push({ pathname: '/player/[id]', params: { id: row.id } });
  };

  return (
    <Pressable
      ref={ref}
      accessibilityRole="button"
      accessibilityLabel={row.accessibilityLabel}
      accessibilityHint={row.accessibilityHint}
      pressedBackground="bg.pressed"
      scale={false}
      onPress={open}
      style={styles.row}
    >
      <View style={[styles.thumb, { backgroundColor: theme.colors.bg.field }]} accessibilityIgnoresInvertColors>
        {row.thumbnail && !failed ? (
          <Image
            source={{ uri: row.thumbnail }}
            contentFit="cover"
            cachePolicy="memory-disk"
            recyclingKey={row.id}
            transition={FADE}
            onError={() => setFailed(true)}
            style={StyleSheet.absoluteFill}
          />
        ) : (
          <Icon name={row.type === 'photo' ? 'image' : 'film'} size={20} color="text.tertiary" />
        )}
        {row.removed ? (
          <View style={[StyleSheet.absoluteFill, styles.veil, { backgroundColor: theme.colors.overlay.tileVeil }]}>
            <Icon name="cloud-download" size={20} />
          </View>
        ) : null}
      </View>
      <View style={styles.lines}>
        <Text numberOfLines={1}>
          <Text role="callout" weight={600}>
            {row.name}
          </Text>
          <Text role="footnote" color="text.tertiary">
            {row.time}
          </Text>
        </Text>
        <Text role="caption" color="text.tertiary" tabular numberOfLines={1}>
          {row.meta}
        </Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  section: { gap: 8 },
  card: { borderRadius: CARD_RADIUS, borderCurve: 'continuous' },
  clip: { overflow: 'hidden', borderCurve: 'continuous' },
  row: { minHeight: 64, paddingHorizontal: 16, paddingVertical: 8, flexDirection: 'row', alignItems: 'center', gap: 12 },
  thumb: {
    width: THUMB,
    height: THUMB,
    borderRadius: 10,
    borderCurve: 'continuous',
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  veil: { alignItems: 'center', justifyContent: 'center' },
  lines: { flex: 1, gap: 2 },
  separator: { height: StyleSheet.hairlineWidth },
  seeAll: { minHeight: 48, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', gap: 8 },
  seeAllLabel: { flex: 1 },
});
