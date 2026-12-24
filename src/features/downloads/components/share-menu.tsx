/**
 * Share on a downloads-list row whose post has text (7.1): a native menu asks how to send it. "Share with text" sends
 * the file with the post's text as its caption; "Share video only" (photo, GIF) sends the file alone. Built like the
 * PostCard's `•••` menu (`MenuView` from `@expo/ui/community/menu`): title case and SF Symbols on iOS, text on Android.
 *
 * The trigger is a plain 44 pt view, not a Pressable: on Android MenuView wraps it in its own Pressable. It is the
 * `button` screen readers focus, labelled like Share; a TalkBack double-tap reaches it as `activate`, which opens the
 * menu through the ref. The web preview's MenuView never fires its actions, so there the button shares the file
 * alone, as a row without text does.
 */
import { type MenuAction, type MenuComponentRef, MenuView } from '@expo/ui/community/menu';
import { useRef } from 'react';
import { Keyboard, Platform, StyleSheet, View } from 'react-native';

import { copyFor, type Side } from '@/copy';
import type { MediaType } from '@/engine/types';
import { ICON_BUTTON, Icon, IconButton, type IconName } from '@/ui';

/** Looks like the IconButton of a row without text. */
const { size: SIZE, icon: ICON } = ICON_BUTTON.bare;

const ONLY_KEYS = {
  video: 'transfers.share.videoOnly',
  gif: 'transfers.share.gifOnly',
  photo: 'transfers.share.photoOnly',
} as const satisfies Record<MediaType, string>;

export type ShareChoice = 'withText' | 'fileOnly';

export type ShareMenuProps = {
  type: MediaType;
  icon: IconName;
  accessibilityLabel: string;
  side: Side;
  onShare: (choice: ShareChoice) => void;
};

export function ShareMenu({ type, icon, accessibilityLabel, side, onShare }: ShareMenuProps) {
  const menu = useRef<MenuComponentRef>(null);
  const { t } = copyFor(side);

  if (Platform.OS === 'web') {
    return <IconButton icon={icon} accessibilityLabel={accessibilityLabel} onPress={() => onShare('fileOnly')} />;
  }

  const actions: MenuAction[] = [
    { id: 'withText', title: t('transfers.share.withText'), image: Platform.OS === 'ios' ? 'text.bubble' : undefined },
    { id: 'fileOnly', title: t(ONLY_KEYS[type]), image: Platform.OS === 'ios' ? 'square.and.arrow.up' : undefined },
  ];

  return (
    <MenuView
      ref={menu}
      actions={actions}
      onOpenMenu={() => Keyboard.dismiss()}
      onPressAction={(event) => {
        const id = event.nativeEvent.event;
        if (id === 'withText' || id === 'fileOnly') onShare(id);
      }}
      style={styles.menu}
    >
      <View
        accessible
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        accessibilityActions={Platform.OS === 'android' ? [{ name: 'activate' }] : undefined}
        onAccessibilityAction={(event) => {
          if (event.nativeEvent.actionName === 'activate') menu.current?.show();
        }}
        style={styles.trigger}
      >
        <Icon name={icon} size={ICON} color="text.primary" />
      </View>
    </MenuView>
  );
}

const styles = StyleSheet.create({
  menu: { width: SIZE, height: SIZE },
  trigger: { width: SIZE, height: SIZE, alignItems: 'center', justifyContent: 'center' },
});
