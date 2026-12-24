/**
 * A View whose `onMagicTap` runs (docs/DESIGN.md 6.1): VoiceOver's Magic Tap, a double tap with two fingers, for the
 * screen's main action. VoiceOver asks the element it is on, then every view around it, so this one goes around the
 * whole screen.
 *
 * A plain View never hears of the gesture in React Native 0.88. Its native side answers only when it was given
 * `onAccessibilityMagicTap`, but its JavaScript knows the prop as `onMagicTap` and drops names that aren't on the view's
 * list. So on iOS this is the same native view under a name of its own, with that prop on its list. The event arrives as
 * `onMagicTap`. ./__tests__/magic-tap-view.test.ts notices when React Native changes either name.
 *
 * Android and the web have no such gesture: there it is a plain View.
 */
import { NativeComponentRegistry, Platform, View, type ViewProps } from 'react-native';

const IOSView =
  Platform.OS === 'ios'
    ? NativeComponentRegistry.get<ViewProps & { onAccessibilityMagicTap: boolean }>('MagicTapView', () => ({
        uiViewClassName: 'RCTView',
        validAttributes: { onAccessibilityMagicTap: true },
      }))
    : undefined;

export function MagicTapView(props: ViewProps) {
  if (!IOSView) return <View {...props} />;
  // Not collapsable: for a view that only lays things out, iOS makes no view that VoiceOver could ask.
  return <IOSView {...props} onAccessibilityMagicTap collapsable={false} />;
}
