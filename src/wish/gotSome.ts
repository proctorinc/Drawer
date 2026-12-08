// "I got some": a giver's one kind of a thing, leaving it open for the others. Each is a
// gift they posted (an extra) pointing at the thing it's some of, and shows under it.
import type { Item, WishList } from './types';

/** The givers' "I got some"s of a thing, in the order got */
export const gotSomeOf = (list: WishList, item: Item) =>
  list.items.filter((i) => i.ofItem === item.id);

/**
 * Some of a thing that's on the list: it shows under that thing, not on its own. One
 * whose thing was taken off is a gift like any other.
 */
export const isSomeOf = (list: WishList, item: Item) =>
  item.ofItem !== null && list.items.some((i) => i.id === item.ofItem);
