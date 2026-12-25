/**
 * The tour's first picture: a tap on Share under a post brings up the phone's sheet, where X Downloader is the one thing
 * in color among empty places. On an iPhone, X's own menu comes up first, and Share via in it leads to that sheet.
 */
import { StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle } from 'react-native-reanimated';

import { t } from '@/copy';
import { useTheme } from '@/theme';
import { BrandTile, Icon, type IconName, platformSide } from '@/ui';

import { between, during, SHARE, SHARE_IOS, SHEET, type Span } from '../scene';
import { Bar, Card, curve, Post, pressed, type SceneProps, Tap, Words } from './scene-parts';

const { box, place } = SHEET;

export function ShareScene({ clock }: SceneProps) {
  const theme = useTheme();
  const ios = platformSide() === 'ios';
  const { tapShare, sheet } = ios ? SHARE_IOS : SHARE;
  const rise = useAnimatedStyle(() => {
    const p = during(clock.get(), sheet);
    return { opacity: Math.min(1, 4 * p), transform: [{ translateY: between(105, 0, curve.enter(p)) }] };
  });

  return (
    <>
      <Post share={{ clock, at: tapShare }} />
      <Animated.View style={[styles.sheet, rise]}>
        <Card level="e3" radius={45} style={StyleSheet.absoluteFill}>
          <View style={[styles.grabber, { backgroundColor: theme.colors.line.border }]} />
          {ios ? (
            <>
              <Row clock={clock} tapAt={SHARE_IOS.tapVia} places={X_MENU} goes={SHARE_IOS.menuGoes} />
              <Row clock={clock} tapAt={SHARE_IOS.tapApp} places={IPHONE_APPS} square comes={SHARE_IOS.appsCome} />
            </>
          ) : (
            <Row clock={clock} tapAt={SHARE.tapApp} places={ANDROID_APPS} />
          )}
        </Card>
      </Animated.View>
    </>
  );
}

/** One of the four places in a row: X Downloader, an action of X's menu, or something that doesn't matter here. */
type Place = {
  key: string;
  app?: 'downloader';
  icon?: IconName;
  name?: 'save.header.title' | 'tour.picture.copyLink' | 'tour.picture.shareVia';
};

const DOWNLOADER: Place = { key: 'downloader', app: 'downloader', name: 'save.header.title' };
const X_MENU: readonly Place[] = [
  { key: 'copy', icon: 'link', name: 'tour.picture.copyLink' },
  { key: 'via', icon: 'share', name: 'tour.picture.shareVia' },
  { key: 'action 1' },
  { key: 'action 2' },
];
/** The last one is More, which the small line of this step talks about. */
const IPHONE_APPS: readonly Place[] = [{ key: 'app 1' }, DOWNLOADER, { key: 'app 2' }, { key: 'more', icon: 'ellipsis' }];
const ANDROID_APPS: readonly Place[] = [{ key: 'app 1' }, DOWNLOADER, { key: 'app 2' }, { key: 'app 3' }];

type RowProps = SceneProps & {
  /** When the second place gets the tap. */
  tapAt: number;
  places: readonly Place[];
  /** Apps on an iPhone have the shape of its icons. Everything else is round. */
  square?: boolean;
  comes?: Span;
  goes?: Span;
};

/** What's in the sheet: four places side by side, each with its name, or a bar where there's nothing to say. */
function Row({ clock, tapAt, places, square = false, comes, goes }: RowProps) {
  const theme = useTheme();
  const swap = useAnimatedStyle(() => {
    const now = clock.get();
    const come = comes ? during(now, comes) : 1;
    const gone = goes ? during(now, goes) : 0;
    return { opacity: come * (1 - gone), transform: [{ translateY: between(15, 0, curve.enter(come)) }] };
  });
  const press = useAnimatedStyle(() => ({ transform: [{ scale: pressed(clock.get(), tapAt) }] }));
  const shape = { backgroundColor: theme.colors.bg.pressed, borderRadius: square ? 21 : place.size / 2 };
  return (
    <Animated.View style={[StyleSheet.absoluteFill, swap]}>
      {/* Under the place it hits, so that it shows around it. */}
      <Tap clock={clock} at={tapAt} x={place.x + place.pitch} y={place.y} size={132} />
      <View style={styles.row}>
        {places.map(({ key, app, icon, name }, index) => (
          <View key={key} style={styles.place}>
            <Animated.View style={index === 1 ? press : null}>
              {app ? (
                <BrandTile size={place.size} />
              ) : (
                <View style={[styles.shape, shape]}>
                  {icon ? <Icon name={icon} size={28} strokeWidth={2} color={name ? 'text.primary' : 'text.tertiary'} /> : null}
                </View>
              )}
            </Animated.View>
            {name ? (
              // The app's name is a little wider than its place, and with Bold Text even more.
              <View style={styles.name}>
                <Words role="caption">{t(name)}</Words>
              </View>
            ) : (
              <Bar width={51} height={10} style={styles.bar} />
            )}
          </View>
        ))}
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  sheet: { position: 'absolute', ...box },
  grabber: { position: 'absolute', alignSelf: 'center', top: 12, width: 48, height: 6, borderRadius: 3 },
  row: { position: 'absolute', left: place.x - place.pitch / 2, top: place.y - place.size / 2, flexDirection: 'row' },
  place: { width: place.pitch, alignItems: 'center' },
  shape: { width: place.size, height: place.size, alignItems: 'center', justifyContent: 'center' },
  name: { marginTop: 9, marginHorizontal: -12 },
  bar: { marginTop: 16 },
});
