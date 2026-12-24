/** Which Dock moment a change of row plays (docs/DESIGN.md 4.3, 6.1). */
import { describe, expect, it } from 'vitest';

import type { DockRow } from '../../dock-model';
import { dockTransition, isActiveRow, isDoneRow, isReadyRow, isTransferErrorRow } from '../transitions';

/** The 6.1 rows the Dock has, but for 26, a post of text only. There is no row 8, 13, 19 or 20. */
const ROWS: readonly DockRow[] = [1, 2, 3, 4, 5, 6, 7, 9, 10, 11, 12, 14, 15, 16, 17, 18, 21, 22, 23, 24, 25];

describe('row groups', () => {
  it('splits the 6.1 table', () => {
    expect(ROWS.filter(isReadyRow)).toEqual([7, 9, 10, 11, 12]);
    expect(ROWS.filter(isActiveRow)).toEqual([14, 15, 16, 17]);
    expect(ROWS.filter(isDoneRow)).toEqual([18, 21, 22]);
    expect(ROWS.filter(isTransferErrorRow)).toEqual([24, 25]);
  });
});

describe('dockTransition', () => {
  it('plays the Charge moments out of rows 14–17', () => {
    expect(dockTransition(16, 18)).toBe('done');
    expect(dockTransition(14, 22)).toBe('done');
    expect(dockTransition(14, 7)).toBe('cancel');
    expect(dockTransition(17, 11)).toBe('cancel');
    expect(dockTransition(14, 24)).toBe('fail');
    expect(dockTransition(15, 25)).toBe('fail');
  });

  it('starts the Charge from any other row: Save, a retry, an Undo', () => {
    expect(dockTransition(7, 14)).toBe('start');
    expect(dockTransition(24, 14)).toBe('start');
    expect(dockTransition(11, 16)).toBe('start');
  });

  it('plays the ready moment after a resolve', () => {
    expect(dockTransition(6, 7)).toBe('ready');
    expect(dockTransition(6, 12)).toBe('ready');
    expect(dockTransition(5, 7)).toBe('none');
  });

  it('only cross-fades within the Charge and everywhere else', () => {
    expect(dockTransition(14, 15)).toBe('none');
    expect(dockTransition(15, 16)).toBe('none');
    expect(dockTransition(14, 1)).toBe('none');
    expect(dockTransition(18, 2)).toBe('none');
    expect(dockTransition(2, 5)).toBe('none');
    expect(dockTransition(7, 7)).toBe('none');
  });
});
