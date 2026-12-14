/**
 * The web preview's stand-in for ./saved-player.tsx: its mock engine saves no real file, so there is nothing to play.
 * The media stage keeps the poster in its place.
 */
export type SavedPlayerProps = {
  uri: string;
  kind: 'video' | 'gif';
  accessibilityLabel: string;
};

export function SavedPlayer(_props: SavedPlayerProps) {
  return null;
}

/** The player never runs here: the stage shows the poster. */
export const PLAYS_SAVED_FILES = false;
