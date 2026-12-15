/**
 * The PostCard's `•••` menu (docs/DESIGN.md 6.7): `MenuView` from `@expo/ui/community/menu` around a 44 pt trigger
 * with `ellipsis` 20. Items: Open in X (Open in Telegram), Copy link, Copy text, Share link; title case on iOS (the copy deck's iOS
 * side), with SF Symbols there and text only on Android.
 *
 * The trigger is a plain view, not a Pressable: on Android MenuView wraps it in its own Pressable, which would take
 * the touch from an inner one. It is the `button` screen readers focus, "More options for this post". On Android a
 * TalkBack double-tap reaches it as `activate`, which opens the menu through the ref; on iOS VoiceOver's tap goes to
 * the SwiftUI menu itself. On web MenuView draws the trigger only (its actions never fire there).
 *
 * The keyboard goes down first (11.3), so nothing the menu opens (the share sheet) sits over it: as the menu opens on
 * Android, and as an action runs on iOS, whose SwiftUI menu has no open hook.
 */
import { type MenuAction, type MenuComponentRef, MenuView } from '@expo/ui/community/menu';
import { useRef } from 'react';
import { Keyboard, Platform, type StyleProp, StyleSheet, View, type ViewStyle } from 'react-native';

import { t } from '@/copy';
import { Icon } from '@/ui';

export const POST_MENU_ACTIONS = ['openInX', 'copyLink', 'copyText', 'shareLink', 'shareText'] as const;

export type PostMenuAction = (typeof POST_MENU_ACTIONS)[number];

/** The iOS SF Symbols (6.7). */
const SYMBOLS = {
  openInX: 'arrow.up.right.square',
  copyLink: 'link',
  copyText: 'doc.on.doc',
  shareLink: 'square.and.arrow.up',
  shareText: 'text.bubble',
} as const satisfies Record<PostMenuAction, string>;

/** The trigger's size: a 44 pt IconButton (6.7). */
const SIZE = 44;

function isPostMenuAction(id: string): id is PostMenuAction {
  return (POST_MENU_ACTIONS as readonly string[]).includes(id);
}

export type PostMenuProps = {
  onAction: (action: PostMenuAction) => void;
  /** The post's service: Open in X, or Open in Telegram. Default X. */
  platform?: 'x' | 'telegram';
  style?: StyleProp<ViewStyle>;
};

export function PostMenu({ onAction, platform = 'x', style }: PostMenuProps) {
  const menu = useRef<MenuComponentRef>(null);
  const titles: Record<PostMenuAction, string> = {
    openInX: platform === 'telegram' ? t('post.menu.openInTelegram') : t('post.menu.openInX'),
    copyLink: t('post.menu.copyLink'),
    copyText: t('post.menu.copyText'),
    shareLink: t('post.menu.shareLink'),
    shareText: t('post.menu.shareText'),
  };
  // SF Symbol names are only drawn on iOS; Android menus are text-only (6.7).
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
