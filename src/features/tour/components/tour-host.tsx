/**
 * The tour as the home screen's route draws it (src/app/index.tsx).
 *
 * Its code runs when it's first shown, not at every start: hardly any start shows it. And if it can't be drawn, the home
 * screen shows instead, because nothing may stand between a new user and the app.
 */
import { Component, lazy, type ReactNode, Suspense } from 'react';

import { endTour } from '../store';

const Tour = lazy(async () => ({ default: (await import('./tour')).Tour }));

export function TourHost() {
  return (
    <OrHome>
      <Suspense>
        <Tour />
      </Suspense>
    </OrHome>
  );
}

class OrHome extends Component<{ children: ReactNode }, { failed: boolean }> {
  override state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  override componentDidCatch() {
    endTour();
  }

  override render() {
    return this.state.failed ? null : this.props.children;
  }
}
