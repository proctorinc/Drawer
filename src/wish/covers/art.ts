import { pickArt } from './pick';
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

/** The background picture for a list, as a link; null only if nothing's drawn */
export const listArt = (
  list: Pick<WishList, 'title' | 'description' | 'occasion' | 'date'>,
) => {
  const art = pickArt(list, (name) => name in ART);
  return art ? (ART[art] ?? null) : null;
};
