import { expect, it, vi } from 'vitest';

import { withEnd } from '../entrance';

vi.mock('react-native-worklets', () => ({
  // Runs on the UI thread, and calls back on React Native's.
  scheduleOnRN: (onEnd: () => void) => onEnd(),
}));

type Entering = Parameters<typeof withEnd>[0];
const animation = { initialValues: { opacity: 0 }, animations: { opacity: 1 } };
const play = (entering: Entering, onEnd: () => void, values = {}) =>
  (withEnd(entering, onEnd) as (values: object) => typeof animation & { callback: (finished: boolean) => void })(values);

it('plays the same animation, from a builder and from a function', () => {
  const values = { targetWidth: 120 };
  const animate = vi.fn(() => animation);
  for (const entering of [{ build: () => animate }, animate] as unknown as Entering[]) {
    expect(play(entering, vi.fn(), values)).toMatchObject(animation);
    expect(animate).toHaveBeenLastCalledWith(values);
  }
});

it('says when it’s over, also when something else took over, and keeps the animation’s own callback', () => {
  for (const finished of [true, false]) {
    const [own, onEnd] = [vi.fn(), vi.fn()];
    const { callback } = play((() => ({ ...animation, callback: own })) as unknown as Entering, onEnd);
    expect(onEnd).not.toHaveBeenCalled();
    callback(finished);
    expect(own).toHaveBeenCalledWith(finished);
    expect(onEnd).toHaveBeenCalledTimes(1);
  }
});
