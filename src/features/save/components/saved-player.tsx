/**
 * The saved file, playing inline on the media stage (docs/DESIGN.md 7.1, 6.17; expo-video, 14.3). It fills its frame,
 * which already has the item's aspect ratio.
 *
 * - **Video**: the native controls, paused on its first frame until the person plays it, so nothing starts with sound
 *   on its own. Full screen is the controls' own button. No picture in picture and no background playback.
 * - **GIF**: a muted loop that plays at once, with no controls, as X shows it. Muted, it leaves other apps' audio alone
 *   (`audioMixingMode` `auto`).
 *
 * The web has its own file (./saved-player.web.tsx): the mock file there can't play, so the poster stays.
 */
import { useVideoPlayer, VideoView } from 'expo-video';
import { StyleSheet } from 'react-native';

export type SavedPlayerProps = {
  /** The saved file (the job's `fileUri`). */
  uri: string;
  kind: 'video' | 'gif';
  accessibilityLabel: string;
};

export function SavedPlayer({ uri, kind, accessibilityLabel }: SavedPlayerProps) {
  const loops = kind === 'gif';
  const player = useVideoPlayer({ uri }, (created) => {
    if (!loops) return;
    created.loop = true;
    created.muted = true;
    created.play();
  });

  return (
    <VideoView
      player={player}
      nativeControls={!loops}
      contentFit="contain"
      allowsPictureInPicture={false}
      startsPictureInPictureAutomatically={false}
      accessibilityLabel={accessibilityLabel}
      style={StyleSheet.absoluteFill}
    />
  );
}

/** The player runs here: the stage mounts it once the file is saved. */
export const PLAYS_SAVED_FILES = true;
