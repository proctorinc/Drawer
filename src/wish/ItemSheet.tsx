// A thing on a list opened up to the whole screen: its picture big, every answer its
// runners gave, its note, who's getting it, and what you can do about it ("I'll get it",
// changing it, taking a friend's idea on). The cards on the list just show it; this is
// where you act on it.
import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import {
  faArrowUpRightFromSquare,
  faCartShopping,
  faCheck,
  faLightbulb,
  faPen,
  faPlus,
  faStar,
  faXmark,
} from '@fortawesome/free-solid-svg-icons';
import { isForbidden, useAcceptIdea, useGotIt } from './api';
import { isSearchPicture } from './AddThings';
import { CategoryArt } from './CategoryArt';
import { MARK } from './brand';
import { ItemQuestions } from './ItemQuestions';
import { detailAnswers } from './questions';
import { amazonCartLink, storeOf } from './stores';
import { calm, mark, useMoment, useNote } from './motion';
import {
  Avatar,
  Button,
  FadeImg,
  IconButton,
  ItemImage,
  Message,
  StoreLogo,
  firstName,
} from './ui';
import * as sound from './sound';
import type { Item, WishList } from './types';
import type { FC, ReactNode } from 'react';
import { cn } from '@/utils';

/** The bought bar's track, where a purchase's moment draws back into */
export const BOUGHT_BAR = 'wish-bought-bar';

/** Its picture, big: the shop's own, a searched-for stand-in, or a drawing of its kind */
const Picture: FC<{ item: Item }> = ({ item }) => {
  const [missing, setMissing] = useState(false);
  const guessed = !!item.image && !missing && isSearchPicture(item.image);
  if (item.image && !missing && !guessed)
    return (
      <ItemImage
        src={item.image}
        onMissing={() => setMissing(true)}
        className="max-h-[55svh] object-contain"
      />
    );
  return (
    <div className="relative grid place-items-center overflow-hidden aspect-[4/3] rounded-2xl bg-(--w-plate)">
      {guessed ? (
        <>
          <FadeImg
            key={item.image}
            src={item.image}
            alt="a picture of something like it"
            referrerPolicy="no-referrer"
            onError={() => setMissing(true)}
            className="absolute inset-0 size-full object-contain bg-white"
          />
          {/* The app's flower in the corner: a stand-in, not the very thing */}
          <img
            src={MARK}
            alt=""
            className="absolute bottom-3 right-3 size-8 opacity-85"
          />
        </>
      ) : (
        <CategoryArt category={item.category} className="w-2/5 max-w-40" />
      )}
    </div>
  );
};

/** Who's getting it, said plainly; nothing when it's open or yours to say with the button */
const ClaimLine: FC<{ item: Item }> = ({ item }) => {
  const claim = item.claim;
  if (!claim) return null;
  if (!claim.by)
    // One of its runners who only sees that it's taken
    return (
      <p className="self-start px-3 py-1 rounded-full bg-(--w-chip) italic text-(--w-soft)">
        taken
      </p>
    );
  if (claim.mine && !item.extra) return null;
  return (
    <p className="flex items-center gap-2 text-(--w-soft)">
      <Avatar user={claim.by} size="xs" />
      {item.extra
        ? claim.mine
          ? 'you got this'
          : `${firstName(claim.by)} got this`
        : `${firstName(claim.by)} is getting it`}
      {!item.extra && <FontAwesomeIcon icon={faCheck} className="text-xs" />}
    </p>
  );
};

export const ItemSheet: FC<{
  list: WishList;
  item: Item;
  /** Closed; 'edit' says to open it to change once the sheet's out of the way */
  onClose: (then?: 'edit') => void;
}> = ({ list, item, onClose }) => {
  const gotIt = useGotIt(list.id);
  const accept = useAcceptIdea(list.id);
  const play = useMoment();
  const note = useNote();
  const buyButton = useRef<HTMLButtonElement>(null);

  // Closing slides it back down before it goes; quietly when a purchase's moment is up
  const [leaving, setLeaving] = useState<null | {
    then?: 'edit';
    quiet?: boolean;
  }>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const leave = useCallback(
    (how: { then?: 'edit'; quiet?: boolean } = {}) =>
      setLeaving((l) => l ?? how),
    [],
  );
  useEffect(() => sound.open(), []);
  useEffect(() => {
    if (!leaving) return;
    if (!leaving.quiet) sound.close();
    const t = window.setTimeout(
      () => closeRef.current(leaving.then),
      calm() ? 0 : 200,
    );
    return () => window.clearTimeout(t);
  }, [leaving]);

  // The page behind stays put; Escape closes
  useEffect(() => {
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) =>
      e.key === 'Escape' &&
      !document.querySelector('[role=alertdialog]') &&
      leave();
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = overflow;
      window.removeEventListener('keydown', onKey);
    };
  }, [leave]);

  // Buying fills the screen from the button and draws back into the bought bar on the
  // list, so the sheet gets out of the way underneath it
  const buy = () => {
    mark(`bought:${item.id}`);
    const done = gotIt.mutateAsync({ itemId: item.id, got: true });
    done.catch((e: unknown) => {
      // Someone beat you to it: the list just shows them, no scolding
      if (e instanceof Error && !isForbidden(e)) note(e.message);
    });
    play({
      from: buyButton.current,
      into: () => document.getElementById(BOUGHT_BAR),
      title: 'bought',
      name: item.name,
      sub: 'crossed off for everyone else',
      until: done,
    });
    leave({ quiet: true });
  };
  const unbuy = () => {
    sound.removed();
    gotIt.mutate(
      { itemId: item.id, got: false },
      { onSuccess: () => note('back on the list') },
    );
  };
  const failed = gotIt.error;
  const claimError = failed && !isForbidden(failed) ? failed : null;

  const yours = !!item.claim?.mine && !item.extra;
  const claimable = yours || (!item.claim && list.canClaim && !list.ended);
  const isIdea = !!item.suggestedBy && !item.extra && list.role === 'admin';
  // An Amazon thing goes straight into the giver's cart there. Only with a mouse: on a
  // phone Amazon's cart link opens a browser that asks you to sign in, so the link to the
  // product (which opens Amazon's app) is the way there
  const cart = claimable && !yours ? amazonCartLink(item.url) : '';
  const store = item.url ? storeOf(item.url) : null;
  const answers = detailAnswers(item.details, item.category);
  const ideaOf = item.ideaFrom ?? (item.extra ? null : item.suggestedBy);
  const bought = !!item.claim && !item.extra;

  const actions: Array<ReactNode> = [];
  if (item.canEdit)
    actions.push(
      <Button
        key="edit"
        variant="soft"
        icon={faPen}
        className="flex-1"
        onClick={() => leave({ then: 'edit' })}
      >
        change it
      </Button>,
    );
  if (isIdea)
    actions.push(
      <Button
        key="accept"
        // Taking it on has its own sound, not the tap
        data-sound="off"
        variant={claimable ? 'soft' : 'primary'}
        icon={faPlus}
        className="flex-1"
        disabled={accept.isPending}
        busy={accept.isPending}
        onClick={() =>
          accept.mutate(item.id, {
            onSuccess: () => {
              sound.added();
              note('added to the list');
            },
          })
        }
      >
        add to the list
      </Button>,
    );
  if (claimable)
    actions.push(
      <Button
        key="claim"
        ref={buyButton}
        // Buying and letting go have their own sounds, not the tap
        data-sound="off"
        variant={yours ? 'soft' : 'primary'}
        icon={yours ? faCheck : undefined}
        className={cn(
          'flex-[2]',
          yours && 'bg-(--w-plate) hover:bg-(--w-chip)',
        )}
        disabled={gotIt.isPending}
        busy={gotIt.isPending}
        aria-pressed={yours}
        onClick={yours ? unbuy : buy}
      >
        <span key={String(yours)} className="wish-swap">
          {yours ? "you're getting it · undo" : "I'll get it"}
        </span>
      </Button>,
    );
  if (cart)
    actions.push(
      <a
        key="cart"
        href={cart}
        target="_blank"
        rel="noreferrer noopener"
        aria-label={`add ${item.name} to your Amazon cart`}
        title="add to your Amazon cart"
        className="shrink-0 hidden pointer-fine:grid place-items-center w-[3.1rem] rounded-full bg-(--w-banner) text-(--w-ink) hover:bg-(--w-chip) transition-[background-color,scale] duration-150 active:scale-[0.95]"
      >
        <FontAwesomeIcon icon={faCartShopping} />
      </a>,
    );

  return createPortal(
    <div
      className={cn(
        'wish-theme wish-backdrop fixed inset-0 z-40 flex items-stretch sm:items-center justify-center sm:p-6',
        leaving && 'is-leaving',
      )}
      style={{ backgroundColor: 'rgb(43 37 32 / 0.4)' }}
      onClick={() => leave()}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="wish-item-title"
        onClick={(e) => e.stopPropagation()}
        className={cn(
          'wish-sheet relative flex flex-col w-full sm:max-w-xl h-full sm:h-auto sm:max-h-[92svh] sm:rounded-3xl bg-(--w-page) text-(--w-ink) shadow-2xl',
          leaving && 'is-leaving',
        )}
      >
        <div className="absolute top-[max(0.75rem,env(safe-area-inset-top))] right-3 z-10">
          <IconButton icon={faXmark} label="close" onClick={() => leave()} />
        </div>
        <div className="flex-1 min-h-0 overflow-y-auto px-4 sm:px-5 pt-[max(0.75rem,env(safe-area-inset-top))] pb-6">
          <div className="pt-12">
            <Picture item={item} />
          </div>
          <div className="flex flex-col gap-4 pt-5 px-1">
            <div className="flex flex-col gap-2">
              {item.starred && (
                <span className="self-start flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-(--w-gold) text-sm italic">
                  <FontAwesomeIcon icon={faStar} className="text-[0.65rem]" />
                  must have
                </span>
              )}
              <h2
                id="wish-item-title"
                className="text-[1.9rem] leading-[1.1] text-(--w-deep) break-words"
              >
                <span className={cn(bought && 'wish-strike')}>{item.name}</span>
                {item.quantity > 1 && (
                  <span
                    aria-label={`${item.quantity} of them`}
                    className="inline-block ml-2 px-2.5 rounded-full bg-(--w-chip) text-lg leading-normal align-[0.2em]"
                  >
                    ×{item.quantity}
                  </span>
                )}
              </h2>
              {(item.price || store) && (
                <div className="flex flex-wrap items-center gap-3">
                  {item.price && <span className="text-xl">{item.price}</span>}
                  {store && (
                    <a
                      href={item.url}
                      target="_blank"
                      rel="noreferrer noopener"
                      className="wish-press flex items-center gap-2 min-w-0 pl-2 pr-3.5 py-1.5 rounded-full bg-(--w-card) hover:bg-(--w-banner)"
                    >
                      <StoreLogo store={store} size="md" />
                      <span className="truncate">see it at {store.name}</span>
                      <FontAwesomeIcon
                        icon={faArrowUpRightFromSquare}
                        className="shrink-0 text-xs text-(--w-soft)"
                      />
                    </a>
                  )}
                </div>
              )}
            </div>

            <ClaimLine item={item} />

            {item.note && (
              <p className="text-lg leading-snug italic break-words whitespace-pre-line">
                “{item.note}”
              </p>
            )}

            {/* Every answer its runners gave, with what it answers */}
            {answers.length > 0 && (
              <dl className="flex flex-col rounded-2xl bg-(--w-card) divide-y divide-(--w-plate)">
                {answers.map(({ key, ask, answer }) => (
                  <div
                    key={key}
                    className="flex items-baseline justify-between gap-4 px-4 py-3"
                  >
                    <dt className="text-(--w-soft) leading-snug">{ask}</dt>
                    <dd className="text-right leading-snug break-words">
                      {answer}
                    </dd>
                  </div>
                ))}
              </dl>
            )}

            <ItemQuestions list={list} item={item} />

            {ideaOf && (
              <p className="flex items-center gap-1.5 text-sm italic text-(--w-soft)">
                <FontAwesomeIcon icon={faLightbulb} />
                {firstName(ideaOf)}'s idea
              </p>
            )}
            {claimError && <Message error>{claimError.message}</Message>}
            {accept.isError && <Message error>{accept.error.message}</Message>}
          </div>
        </div>
        {actions.length > 0 && (
          <div className="flex items-stretch gap-2 px-4 sm:px-5 pt-3 pb-[max(1.25rem,env(safe-area-inset-bottom))] border-t border-(--w-line)/40">
            {actions}
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
};
