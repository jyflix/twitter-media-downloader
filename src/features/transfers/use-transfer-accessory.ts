/**
 * The iOS 26 bottom accessory's gate (docs/DESIGN.md 2.3): `NativeTabs.BottomAccessory` is mounted only where Liquid
 * Glass is (`isLiquidGlassAvailable()`), while Library or Settings is in front and the TransferPill has something to
 * show. On every other OS version the Save dot is the only cue, and Library and Settings show the in-list pill.
 *
 * The hook also tells the transfer announcer which tab is in front (12.2).
 */
import { isLiquidGlassAvailable } from 'expo-glass-effect';
import { useEffect } from 'react';
import { Platform } from 'react-native';

import { usePill } from './pill-store';
import { setFrontTab } from './transfer-announcer';

/** A native module that throws counts as no Liquid Glass. */
function liquidGlass(): boolean {
  try {
    return Platform.OS === 'ios' && isLiquidGlassAvailable();
  } catch {
    return false;
  }
}

/** The accessory carries the pill on Library and Settings, so they don't draw their own. */
export const TRANSFER_ACCESSORY_AVAILABLE = liquidGlass();

/** Whether the tab bar mounts the accessory now. `selectedTab`: the route name of the tab in front. */
export function useTransferAccessory(selectedTab: string): boolean {
  const showing = usePill((state) => state.elsewhere.summary !== undefined);
  useEffect(() => setFrontTab(selectedTab), [selectedTab]);
  return TRANSFER_ACCESSORY_AVAILABLE && selectedTab !== 'index' && showing;
}
