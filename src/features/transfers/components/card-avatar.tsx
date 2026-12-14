/**
 * The 24 pt avatar of a downloads-list row (docs/DESIGN.md 7.1, 6.16): the PostAvatar's rules at 24 pt. A circle for
 * people, a rounded square for organizations, on `bg.field`; the monogram when there's no usable image, the `user`
 * icon when the image fails (9.8). Decorative: the row's label names the author.
 */
import { Image } from 'expo-image';
import { type ReactNode, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import type { Author } from '@/engine/types';
import { avatarImage, monogram } from '@/features/post';
import { LOCAL_IMAGES } from '@/features/post/local-images';
import { useTheme } from '@/theme';
import { Icon, Text } from '@/ui';

const SIZE = 24;
/** The PostAvatar's organization radius (10 at 40), scaled to 24. */
const SQUARE_RADIUS = 6;
const FADE = { duration: 150, skipOnCacheHit: 'all' } as const;

export type CardAvatarProps = {
  author: Pick<Author, 'name' | 'handle' | 'avatarUrl' | 'avatarShape'>;
  /** A circle whatever the author's shape: the downloads list's rows. */
  round?: boolean;
};

export function CardAvatar({ author, round = false }: CardAvatarProps) {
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
      <Text role="caption" weight={600} color="text.secondary" allowFontScaling={false}>
        {letter}
      </Text>
    );
  } else {
    // 9.8: the `user` icon is 16 in the 24 pt avatars.
    content = <Icon name="user" size={16} color="text.tertiary" />;
  }

  return (
    <View
      style={[
        styles.avatar,
        { borderRadius: author.avatarShape === 'square' && !round ? SQUARE_RADIUS : SIZE / 2, backgroundColor: theme.colors.bg.field },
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
