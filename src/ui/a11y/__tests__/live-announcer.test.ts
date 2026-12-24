/** Where there is a live region at all (docs/DESIGN.md 12.2). What is written to it: ./announce.test.ts. */
import { expect, it, vi } from 'vitest';

import { LiveAnnouncer } from '../live-announcer';

const native = vi.hoisted(() => ({ platform: { OS: 'ios' as string } }));
vi.mock('react-native', () => ({ Platform: native.platform, StyleSheet: { create: (styles: unknown) => styles }, View: 'View' }));
vi.mock('../../text', () => ({ Text: 'Text' }));
vi.mock('../announce', () => ({ registerLiveRegion: vi.fn() }));

it('is there for TalkBack and the web, but not on iOS, where VoiceOver would stop at its empty text', () => {
  const on = (os: string) => {
    native.platform.OS = os;
    return LiveAnnouncer();
  };
  expect(on('ios')).toBeNull();
  expect(on('android')).not.toBeNull();
  expect(on('web')).not.toBeNull();
});
