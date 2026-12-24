/**
 * The author's picture in the PostCard's header (docs/DESIGN.md 9.8): round for people, a rounded square for
 * organizations. Without a usable URL it shows the monogram and requests nothing; when the image fails, the `user` icon.
 * Hidden from screen readers, since the header's label has the name.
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
import { IMAGE_FADE } from './media-image';

const SIZE = 40;
/** An organization's rounded square. */
const SQUARE_RADIUS = 10;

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
        transition={IMAGE_FADE}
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
      // `aria-hidden` hides it on the web too, which drops React Native's own hiding props.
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
