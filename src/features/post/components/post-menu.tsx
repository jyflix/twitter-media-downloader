/**
 * The PostCard's `•••` menu (docs/DESIGN.md 6.7): Open in X, Copy link, Copy text, Share link, Share text, in a native menu
 * (`MenuView`). iOS shows SF Symbols and title case, Android text only.
 *
 * The trigger is a plain View, not a Pressable: on Android MenuView wraps it in a Pressable of its own, and an inner one
 * would take the touch. A TalkBack double-tap arrives as the `activate` action, which opens the menu through the ref. On
 * iOS VoiceOver's tap goes to the SwiftUI menu itself. On the web, MenuView draws the trigger only and never fires an
 * action.
 *
 * The keyboard goes down first, so that it isn't under what the menu opens, such as the share sheet: as the menu opens
 * on Android, and as an action runs on iOS, whose menu doesn't say when it opens.
 */
import { type MenuAction, type MenuComponentRef, MenuView } from '@expo/ui/community/menu';
import { useRef } from 'react';
import { Keyboard, Platform, type StyleProp, StyleSheet, View, type ViewStyle } from 'react-native';

import { t } from '@/copy';
import { Icon } from '@/ui';

const POST_MENU_ACTIONS = ['openInX', 'copyLink', 'copyText', 'shareLink', 'shareText'] as const;

export type PostMenuAction = (typeof POST_MENU_ACTIONS)[number];

const SYMBOLS = {
  openInX: 'arrow.up.right.square',
  copyLink: 'link',
  copyText: 'doc.on.doc',
  shareLink: 'square.and.arrow.up',
  shareText: 'text.bubble',
} as const satisfies Record<PostMenuAction, string>;

/** The trigger's touch target. */
const SIZE = 44;

function isPostMenuAction(id: string): id is PostMenuAction {
  return (POST_MENU_ACTIONS as readonly string[]).includes(id);
}

export type PostMenuProps = {
  onAction: (action: PostMenuAction) => void;
  style?: StyleProp<ViewStyle>;
};

export function PostMenu({ onAction, style }: PostMenuProps) {
  const menu = useRef<MenuComponentRef>(null);
  const titles: Record<PostMenuAction, string> = {
    openInX: t('post.menu.openInX'),
    copyLink: t('post.menu.copyLink'),
    copyText: t('post.menu.copyText'),
    shareLink: t('post.menu.shareLink'),
    shareText: t('post.menu.shareText'),
  };
  const actions: MenuAction[] = POST_MENU_ACTIONS.map((id) => ({
    id,
    title: titles[id],
    image: Platform.OS === 'ios' ? SYMBOLS[id] : undefined,
  }));

  return (
    <MenuView
      ref={menu}
      actions={actions}
      onOpenMenu={() => Keyboard.dismiss()}
      onPressAction={(event) => {
        const id = event.nativeEvent.event;
        if (!isPostMenuAction(id)) return;
        Keyboard.dismiss();
        onAction(id);
      }}
      style={[styles.menu, style]}
    >
      <View
        accessible
        accessibilityRole="button"
        accessibilityLabel={t('a11y.post.more')}
        accessibilityActions={Platform.OS === 'android' ? [{ name: 'activate' }] : undefined}
        onAccessibilityAction={(event) => {
          if (event.nativeEvent.actionName !== 'activate') return;
          Keyboard.dismiss();
          menu.current?.show();
        }}
        style={styles.trigger}
      >
        <Icon name="ellipsis" size={20} color="text.secondary" />
      </View>
    </MenuView>
  );
}

const styles = StyleSheet.create({
  menu: { width: SIZE, height: SIZE },
  trigger: { width: SIZE, height: SIZE, alignItems: 'center', justifyContent: 'center' },
});
