import { pickArt, pickArtMatch } from './pick';
import type { WishList } from '../types';

// The drawn backgrounds (./art/<name>.svg), each as the link it's served from
const ART: Partial<Record<string, string>> = Object.fromEntries(
  Object.entries(
    import.meta.glob<string>('./art/*.svg', {
      eager: true,
      query: '?url',
      import: 'default',
    }),
  ).map(([path, url]) => [path.replace(/^.*\/(.+)\.svg$/, '$1'), url]),
);

/** Every drawing's name */
export const ART_NAMES = Object.keys(ART);

/** A drawing's link, by name; null when there's no such drawing */
export const artSrc = (name: string) => ART[name] ?? null;

/** The drawing a list's words pick for it, by name */
export const autoArt = (
  list: Pick<WishList, 'title' | 'description' | 'occasion' | 'date'>,
) => pickArt(list, (name) => name in ART);

/** The drawing a list's words pick for it, and the word that picked it (null: the default) */
export const autoArtMatch = (
  list: Pick<WishList, 'title' | 'description' | 'occasion' | 'date'>,
) => pickArtMatch(list, (name) => name in ART);

/**
 * The name of the drawing a list wears: the one its runners picked, or else the one its
 * words pick
 */
export const listArtName = (
  list: Pick<WishList, 'title' | 'description' | 'occasion' | 'date'> & {
    art?: string;
  },
) => (list.art && list.art in ART ? list.art : autoArt(list));

/** The background picture for a list, as a link; null only if nothing's drawn */
export const listArt = (
  list: Pick<WishList, 'title' | 'description' | 'occasion' | 'date'> & {
    art?: string;
  },
) => {
  const art = listArtName(list);
  return art ? artSrc(art) : null;
};
