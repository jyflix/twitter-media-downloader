/**
 * MediaTile (docs/DESIGN.md 6.12): one item of a MediaGrid, at the frame the grid gives it. Overlays are inset 8.
 *
 * | State | Look | Tap |
 * |---|---|---|
 * | Selecting, selected | Filled 26 pt check top-right | Toggles (the screen plays `select`) |
 * | Selecting, deselected | `overlay.tileVeil` over the image (under the type badge), empty check | Toggles |
 * | Unavailable | Veil, centered `image-off` 24 and "Unavailable" (`micro`) in `text.primary`, no check | Disabled |
 * | Queued | `media.transfer`, `clock` 16 in white at 70% | — |
 * | Downloading | `media.transfer`, a 36 pt ring with "62%" | — |
 * | Paused | The same ring, still, with `pause` 14 in the center | — |
 * | Saved | A 28 pt `accent.fill` disc with a check pops in; after 600 ms the overlay fades, leaving a 20 pt check disc top-right | — |
 * | Failed | `media.transfer`, a 28 pt `status.danger` disc with `rotate-ccw` 16 | Retries this item |
 *
 * Outside the selecting state, an item left out of the save keeps the veil. Pressing scales the tile to 0.97 on
 * iOS and ripples on Android. A tile that was already saved when it appeared shows the final look at once.
 *
 * **Accessibility.** A `checkbox` with `checked` (a failed one is a button that retries), labeled "Video 2 of 4, 31
 * seconds", "GIF 3 of 4" or "Photo 4 of 4"; unavailable tiles read ", unavailable" and are disabled. During a
 * transfer the value is "62 percent", then "Saved". The web drops the value, so there the label ends with it.
 */
import { LinearGradient } from 'expo-linear-gradient';
import { type ReactNode, useEffect, useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';

import { t } from '@/copy';
import type { Media } from '@/engine/types';
import { useTheme } from '@/theme';
import { useA11y } from '@/theme/a11y';
import { EnteringView, fadeIn, fadeOut, Icon, Pressable, ProgressRing, Text, withAlpha } from '@/ui';

import { tileLabel, tileLabelWithValue, tileValue } from '../labels';
import type { TileFrame } from '../layout';
import { LOCAL_IMAGES } from '../local-images';
import { type ItemTransfer, isSelectable, tileImages } from '../media';
import { MediaBadge } from './media-badge';
import { MediaImage } from './media-image';
import { TileCheck } from './tile-check';

/** Overlays sit 8 in from the tile's edges (6.12). */
const INSET = 8;
/** The cover's blur (6.9). */
const COVER_BLUR = 40;
/** How long the saved disc holds before the overlay fades (6.12). */
const SAVED_HOLD_MS = 600;
/** The queued clock: white at 70% (6.12). */
const CLOCK_ALPHA = 0.7;

export type MediaTileProps = {
  media: Media;
  /** 0-based position in the post. */
  position: number;
  total: number;
  frame: TileFrame;
  /** Whether the tile toggles: the card is ready and the item can be picked. */
  selecting: boolean;
  /** Whether the item is in the selection; undefined when the card has none to show. */
  checked?: boolean;
  transfer?: ItemTransfer;
  /** Under the sensitive cover. */
  covered?: boolean;
  onToggle?: (position: number) => void;
  onRetry?: (position: number) => void;
};

export function MediaTile({
  media,
  position,
  total,
  frame,
  selecting,
  checked,
  transfer,
  covered = false,
  onToggle,
  onRetry,
}: MediaTileProps) {
  const theme = useTheme();
  const motionReduced = useA11y((state) => state.motionReduced);
  const images = tileImages(media, LOCAL_IMAGES);
  const available = isSelectable(media);
  const status = transfer?.status;

  // A tile that turns saved while on screen plays the pop and the fade; one that appears saved shows the end state.
  const [previousStatus, setPreviousStatus] = useState(status);
  const [savedLive, setSavedLive] = useState(false);
  if (status !== previousStatus) {
    setPreviousStatus(status);
    setSavedLive(status === 'saved');
  }

  const toggles = selecting && available && transfer === undefined && onToggle !== undefined;
  const retries = status === 'failed' && onRetry !== undefined;
  const veiled = !available || (transfer === undefined && checked === false);
  const onPress = toggles ? () => onToggle(position) : retries ? () => onRetry(position) : undefined;
  const gradient = theme.fixed.media.gradient;
  const label = tileLabel(media, position, total);
  const value = tileValue(transfer);

  return (
    <Pressable
      accessibilityRole={status === 'failed' ? 'button' : 'checkbox'}
      // The web drops the value: there the label carries it.
      accessibilityLabel={Platform.OS === 'web' ? tileLabelWithValue(label, value) : label}
      accessibilityValue={transfer ? { text: value } : undefined}
      // `aria-checked`, not `accessibilityState`: React Native maps it to the same state, and React Native Web 0.21
      // drops `accessibilityState`. `disabled` gives the disabled state on both.
      aria-checked={status === 'failed' ? undefined : (checked ?? false)}
      accessibilityIgnoresInvertColors
      disabled={!available}
      onPress={onPress}
      scale={onPress !== undefined}
      ripple={onPress === undefined ? false : 'media'}
      focusable={onPress !== undefined}
      // The press animation owns backgroundColor, so the tile's fill goes through `background`, not `style`.
      background="bg.field"
      style={[styles.tile, { left: frame.left, top: frame.top, width: frame.width, height: frame.height }]}
    >
      <MediaImage
        media={media}
        source={images.source}
        placeholder={covered ? undefined : images.placeholder}
        blurRadius={covered ? COVER_BLUR : undefined}
      />
      {images.source && media.type !== 'photo' ? (
        <LinearGradient colors={gradient.colors} locations={gradient.locations} style={StyleSheet.absoluteFill} pointerEvents="none" />
      ) : null}
      {veiled ? <View style={[StyleSheet.absoluteFill, { backgroundColor: theme.colors.overlay.tileVeil }]} /> : null}
      {/* Over the veil, which would wash its white text out in the light theme (3.1.4). */}
      <MediaBadge media={media} style={styles.typeBadge} />
      {!available ? (
        // `text.primary`: the one text color that keeps 4.5:1 on the veil over any picture (3.1.4).
        <View style={styles.center}>
          <Icon name="image-off" size={24} color="text.primary" />
          <Text role="micro" color="text.primary">
            {t('post.tile.unavailable')}
          </Text>
        </View>
      ) : null}
      {selecting && available && transfer === undefined && checked !== undefined ? (
        <View style={styles.check}>
          <TileCheck checked={checked} on="media" />
        </View>
      ) : null}
      {transfer && available ? <TransferOverlay transfer={transfer} savedLive={savedLive} motionReduced={motionReduced} /> : null}
    </Pressable>
  );
}

function TransferOverlay({ transfer, savedLive, motionReduced }: { transfer: ItemTransfer; savedLive: boolean; motionReduced: boolean }) {
  const theme = useTheme();
  const white = theme.fixed.player.text;

  if (transfer.status === 'saved') return <SavedMark animate={savedLive} motionReduced={motionReduced} />;

  let center: ReactNode;
  switch (transfer.status) {
    case 'queued':
      center = <Icon name="clock" size={16} colorValue={withAlpha(white, CLOCK_ALPHA)} />;
      break;
    case 'downloading':
      center = <ProgressRing size={36} tone="media" progress={transfer.progress} showPercent />;
      break;
    case 'paused':
      center = (
        <ProgressRing size={36} tone="media" progress={transfer.progress}>
          <Icon name="pause" size={14} color="fixed.player.text" />
        </ProgressRing>
      );
      break;
    case 'failed':
      center = (
        <View style={[styles.disc, { backgroundColor: theme.colors.status.danger }]}>
          <Icon name="rotate-ccw" size={16} color="status.onDanger" />
        </View>
      );
      break;
  }

  return (
    <EnteringView
      entering={fadeIn(motionReduced)}
      exiting={fadeOut(motionReduced)}
      style={[styles.center, { backgroundColor: theme.fixed.media.transfer }]}
      pointerEvents="none"
    >
      {center}
    </EnteringView>
  );
}

/** The saved state: the 28 pt disc over the overlay, then, after 600 ms, the 20 pt disc top-right. */
function SavedMark({ animate, motionReduced }: { animate: boolean; motionReduced: boolean }) {
  const theme = useTheme();
  const [settled, setSettled] = useState(!animate);
  const scale = useSharedValue(animate && !motionReduced ? 0.6 : 1);

  useEffect(() => {
    if (settled) return;
    if (!motionReduced) scale.set(withSpring(1, theme.motion.spring.pop));
    const timer = setTimeout(() => setSettled(true), SAVED_HOLD_MS);
    return () => clearTimeout(timer);
  }, [settled, motionReduced, scale, theme]);

  const pop = useAnimatedStyle(() => ({ transform: [{ scale: scale.get() }] }));

  if (settled) {
    return (
      <EnteringView
        entering={animate ? fadeIn(motionReduced) : undefined}
        style={[styles.check, styles.smallDisc, { backgroundColor: theme.colors.accent.fill }]}
        pointerEvents="none"
      >
        <Icon name="check" size={14} strokeWidth={3} color="accent.on" />
      </EnteringView>
    );
  }
  return (
    <Animated.View
      exiting={fadeOut(motionReduced)}
      style={[styles.center, { backgroundColor: theme.fixed.media.transfer }]}
      pointerEvents="none"
    >
      <Animated.View style={[styles.disc, { backgroundColor: theme.colors.accent.fill }, pop]}>
        <Icon name="check" size={16} strokeWidth={3} color="accent.on" />
      </Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  tile: { position: 'absolute', borderRadius: 10, overflow: 'hidden' },
  typeBadge: { position: 'absolute', left: INSET, bottom: INSET },
  center: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center', gap: 4 },
  check: { position: 'absolute', top: INSET, right: INSET },
  disc: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  smallDisc: { width: 20, height: 20, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
});
