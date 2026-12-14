/**
 * The PostCard's 40 pt avatar (docs/DESIGN.md 6.7, 9.8): a circle for people, radius 10 for organizations, on
 * `bg.field`. The image loads only from `pbs.twimg.com` and fades in over 150 ms (at once from the cache). With no
 * usable URL the monogram shows at once, with nothing requested; when the image fails, the `user` icon. Decorative:
 * the header's label carries the name (12.1).
 */
import { Image } from 'expo-image';
import { type ReactNode, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import type { Author } from '@/engine/types';
import { useTheme } from '@/theme';
import { Icon, Text } from '@/ui';

import { LOCAL_IMAGES } from '../local-images';
import { avatarImage } from '../media';
import { monogram } from '../monogram';

const SIZE = 40;
/** Organizations' rounded square (6.7). */
const SQUARE_RADIUS = 10;
const FADE = { duration: 150, skipOnCacheHit: 'all' } as const;

export function PostAvatar({ author }: { author: Author }) {
  const theme = useTheme();
  const uri = avatarImage(author, LOCAL_IMAGES);
  const [failed, setFailed] = useState<string>();
  const letter = monogram(author.name, author.handle);

  let content: ReactNode;
  if (uri && uri !== failed) {
    content = (
      <Image
        source={{ uri }}
        contentFit="cover"
        cachePolicy="memory-disk"
        recyclingKey={author.handle}
        transition={FADE}
        onError={() => setFailed(uri)}
        style={StyleSheet.absoluteFill}
      />
    );
  } else if (!uri && letter) {
    content = (
      <Text role="headline" color="text.secondary" allowFontScaling={false}>
        {letter}
      </Text>
    );
  } else {
    content = <Icon name="user" size={20} color="text.tertiary" />;
  }

  return (
    <View
      style={[
        styles.avatar,
        { borderRadius: author.avatarShape === 'square' ? SQUARE_RADIUS : SIZE / 2, backgroundColor: theme.colors.bg.field },
      ]}
      accessible={false}
      // `aria-hidden` hides it on web too, where the hiding props are dropped and the monogram would be read.
      aria-hidden
      accessibilityIgnoresInvertColors
    >
      {content}
    </View>
  );
}

const styles = StyleSheet.create({
  avatar: { width: SIZE, height: SIZE, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
});
