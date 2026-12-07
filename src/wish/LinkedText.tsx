// Words with links in them, the links drawn the way a thing's link is: the shop's logo
// in a pill, named by the page it opens (an Amazon wish list, a registry), to tap and see.
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faArrowUpRightFromSquare } from '@fortawesome/free-solid-svg-icons';
import { useQuery } from '@tanstack/react-query';
import { fetchPreview } from './api';
import { storeOf } from './stores';
import { StoreLogo } from './ui';
import type { FC } from 'react';
import { cn } from '@/utils';

const LINK = /\b(?:https?:\/\/|www\.)[^\s<>"]+/gi;
/** What ends a sentence, not the link: "see my list: amazon.com/…." */
const TRAILING = /[.,!?;:'")\]]+$/;

export type Piece = { text: string } | { url: string; href: string };

/** The words and the links in them, in order */
export const splitLinks = (text: string): Array<Piece> => {
  const pieces: Array<Piece> = [];
  let at = 0;
  for (const match of text.matchAll(LINK)) {
    let url = match[0];
    const tail = TRAILING.exec(url)?.[0] ?? '';
    url = url.slice(0, url.length - tail.length);
    const start = match.index;
    if (!url || !storeOf(url).key) continue;
    if (start > at) pieces.push({ text: text.slice(at, start) });
    pieces.push({
      url,
      href: /^https?:\/\//i.test(url) ? url : `https://${url}`,
    });
    at = start + url.length;
  }
  if (at < text.length) pieces.push({ text: text.slice(at) });
  return pieces;
};

/** One link, as a pill: the shop's logo and the page's title, opening it. Small, it
 * fits a card's note, and sits above the card's own pressable. */
export const LinkTag: FC<{ href: string; small?: boolean }> = ({
  href,
  small,
}) => {
  const store = storeOf(href);
  const { data } = useQuery({
    queryKey: ['wish', 'preview', href],
    queryFn: () => fetchPreview(href),
    staleTime: Infinity,
    retry: false,
  });
  const title = data?.name.trim() || store.name;
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer noopener"
      title={href}
      className={cn(
        'wish-press inline-flex items-center max-w-full align-middle my-0.5 rounded-full not-italic leading-snug',
        small
          ? 'relative z-[2] gap-1.5 pl-1 pr-2.5 py-0.5 bg-(--w-banner) hover:bg-(--w-cream) text-xs'
          : 'gap-2 pl-1.5 pr-3 py-1 bg-(--w-card) hover:bg-(--w-banner) text-base',
      )}
    >
      <StoreLogo store={store} size={small ? 'sm' : 'md'} />
      <span className="truncate">{title}</span>
      <FontAwesomeIcon
        icon={faArrowUpRightFromSquare}
        className={cn(
          'shrink-0 text-(--w-soft)',
          small ? 'text-[0.6rem]' : 'text-xs',
        )}
      />
    </a>
  );
};

/** Text with its links made into tags */
export const LinkedText: FC<{ text: string; small?: boolean }> = ({
  text,
  small,
}) => (
  <>
    {splitLinks(text).map((piece, i) =>
      'url' in piece ? (
        <LinkTag key={i} href={piece.href} small={small} />
      ) : (
        piece.text
      ),
    )}
  </>
);
