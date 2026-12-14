/** The web preview's tab bar (docs/DESIGN.md 2.3, 11.2, 11.14). */
import { describe, expect, it } from 'vitest';

import { copyFor, t } from '@/copy';

import { showSaveDot } from '../save-dot';
import { WEB_TABS, webTabLabel } from '../web-tabs';

const [save, library, settings] = WEB_TABS;

describe('WEB_TABS', () => {
  it('has the native layout’s three triggers, in order, under the same route names', () => {
    expect(WEB_TABS.map((tab) => tab.name)).toEqual(['index', 'library', 'settings']);
  });

  it('links each tab to its route', () => {
    expect(WEB_TABS.map((tab) => tab.href)).toEqual(['/', '/library', '/settings']);
  });

  it('labels the tabs with the native layout’s strings', () => {
    expect(WEB_TABS.map((tab) => tab.label)).toEqual(['save.tab', 'library.tab', 'settings.tab']);
    expect(WEB_TABS.map((tab) => t(tab.label))).toEqual(['Save', 'Library', 'Settings']);
  });

  it('draws the lucide glyphs that stand in for the Android symbols', () => {
    expect(WEB_TABS.map((tab) => tab.glyph)).toEqual(['arrow-down-to-line', 'gallery-vertical-end', 'settings']);
  });
});

describe('webTabLabel', () => {
  it('is the visible label without the Save dot', () => {
    expect(webTabLabel(save, false)).toBe('save.tab');
    expect(webTabLabel(library, false)).toBe('library.tab');
    expect(webTabLabel(settings, false)).toBe('settings.tab');
  });

  it('says a transfer is running on Save while the dot shows, starting with the visible label', () => {
    expect(webTabLabel(save, true)).toBe('a11y.tab.saveBusy');
    for (const side of ['ios', 'android'] as const) {
      expect(copyFor(side).t(webTabLabel(save, true))).toBe('Save, transfer in progress');
    }
  });

  it('never changes the labels of Library and Settings', () => {
    expect(webTabLabel(library, true)).toBe('library.tab');
    expect(webTabLabel(settings, true)).toBe('settings.tab');
  });

  it('follows the Save dot: busy only while a transfer runs and another tab is selected', () => {
    const saveLabel = (transferRunning: boolean, selectedTab: string) => webTabLabel(save, showSaveDot(transferRunning, selectedTab));
    expect(saveLabel(true, 'library')).toBe('a11y.tab.saveBusy');
    expect(saveLabel(true, 'settings')).toBe('a11y.tab.saveBusy');
    expect(saveLabel(true, 'index')).toBe('save.tab');
    expect(saveLabel(false, 'library')).toBe('save.tab');
  });
});
