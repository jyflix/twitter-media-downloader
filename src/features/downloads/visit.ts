/**
 * When the current visit to the app began (docs/DESIGN.md 7.1): at launch, or when the user came back after half an hour
 * or more. What was saved in this visit is listed under Downloads, what was saved before it under History. A visit starts
 * only on the way into the app, so no row changes its place while someone looks at it.
 */
import { AppState } from 'react-native';
import { create } from 'zustand';

/** Collecting posts takes many short trips to X. They are one visit. */
export const VISIT_GAP_MS = 30 * 60_000;

export const useVisit = create<{ readonly startedAt: number }>()(() => ({ startedAt: Date.now() }));

let leftAt: number | undefined;

AppState.addEventListener('change', (state) => {
  const now = Date.now();
  if (state === 'background') leftAt ??= now;
  if (state !== 'active') return;
  if (leftAt !== undefined && now - leftAt >= VISIT_GAP_MS) useVisit.setState({ startedAt: now });
  leftAt = undefined;
});
