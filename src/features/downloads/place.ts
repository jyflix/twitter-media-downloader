/**
 * The user's place in the list on the Save screen (docs/DESIGN.md 7.1): how far it's scrolled, and how many rows of the
 * History it shows. The list goes while a post or the tour is on the screen, and goes on from here when it's back: whoever
 * looks for something saved long ago opens one post after the other. After Save it starts at its top, with the new row.
 */
import { PAGE } from './history';

const place = { offset: 0, shown: PAGE };

export const listPlace: Readonly<typeof place> = place;

export function keepPlace(change: Partial<typeof place>): void {
  Object.assign(place, change);
}
