// A thing on a list opened up: up from the bottom as a drawer on a phone, a sheet in the
// middle on a wide screen. Its picture big, every answer its runners gave, its note, who's
// getting it, and what you can do about it ("I'll get it", taking a friend's idea on).
// Whoever can change it changes it right here: the same layout, its words turned into
// soft fields to tap, and a save button that floats up once something's changed.
import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import {
  faArrowUpRightFromSquare,
  faCartShopping,
  faCheck,
  faLightbulb,
  faLink,
  faPlus,
  faSpinner,
  faStar,
  faTrash,
  faXmark,
} from '@fortawesome/free-solid-svg-icons';
import { faStar as faStarOutline } from '@fortawesome/free-regular-svg-icons';
import { isForbidden, useAcceptIdea, useEditItem, useGotIt } from './api';
import { isSearchPicture } from './AddThings';
import { CategoryArt } from './CategoryArt';
import { MARK } from './brand';
import { Quantity, looksLikeLink, useLinkPreview } from './ItemFields';
import { ItemQuestions } from './ItemQuestions';
import { detailAnswers, questionsFor } from './questions';
import { amazonCartLink, storeOf } from './stores';
import { calm, mark, useMoment, useNote } from './motion';
import {
  Avatar,
  Button,
  Chip,
  FadeImg,
  IconButton,
  ItemImage,
  Message,
  StoreLogo,
  firstName,
  useConfirm,
  useKeyboardSafeArea,
} from './ui';
import * as sound from './sound';
import type { Item, ItemInput, WishList } from './types';
import type {
  FC,
  PointerEvent,
  KeyboardEvent as ReactKeyboardEvent,
  ReactNode,
  TextareaHTMLAttributes,
} from 'react';
import { cn } from '@/utils';

/** The bought bar's track, where a purchase's moment draws back into */
export const BOUGHT_BAR = 'wish-bought-bar';

/** What the sheet hands back as it closes: 'remove' says to take the thing off */
type Then = 'remove';

/** Its picture, big: the shop's own, a searched-for stand-in, or a drawing of its kind */
const Picture: FC<{ item: Pick<Item, 'image' | 'category'> }> = ({ item }) => {
  const [missing, setMissing] = useState(false);
  const guessed = !!item.image && !missing && isSearchPicture(item.image);
  if (item.image && !missing && !guessed)
    return (
      <ItemImage
        src={item.image}
        onMissing={() => setMissing(true)}
        className="max-h-[42svh] sm:max-h-[55svh] object-contain"
      />
    );
  return (
    <div className="relative grid place-items-center overflow-hidden aspect-[4/3] max-h-[42svh] sm:max-h-none mx-auto w-full rounded-2xl bg-(--w-plate)">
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

/** The fields a thing's runner can change, as they stand on the thing */
const draftOf = (item: Item): ItemInput => ({
  name: item.name,
  url: item.url,
  image: item.image,
  price: item.price,
  note: item.note,
  starred: item.starred,
  quantity: item.quantity,
  details: item.details,
});

/** Answers as they'd be saved: blanks dropped, trimmed, in one order */
const answered = (details: ItemInput['details'] = {}) =>
  JSON.stringify(
    Object.entries(details)
      .map(([k, v]) => [k, v?.trim() ?? ''])
      .filter(([, v]) => v !== '')
      .sort(([a], [b]) => a.localeCompare(b)),
  );

/** Whether two drafts would save the same */
const sameDraft = (a: ItemInput, b: ItemInput) =>
  a.name.trim() === b.name.trim() &&
  a.url.trim() === b.url.trim() &&
  a.image === b.image &&
  a.price.trim() === b.price.trim() &&
  a.note.trim() === b.note.trim() &&
  a.starred === b.starred &&
  (a.quantity ?? 1) === (b.quantity ?? 1) &&
  answered(a.details) === answered(b.details);

/**
 * A box of text that grows with what's typed, never scrolling inside: the thing's name
 * and note, which wrap like the words they stand in for
 */
const GrowingText: FC<TextareaHTMLAttributes<HTMLTextAreaElement>> = ({
  className,
  value,
  ...props
}) => {
  const box = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight + 3}px`;
  }, [value]);
  return (
    <textarea
      ref={box}
      rows={1}
      value={value}
      {...props}
      className={cn('wish-inline', className)}
    />
  );
};

/**
 * Its answers, laid out as a giver sees them (each question beside its answer), but every
 * answer is a field to tap. A question with answers to pick shows them under it once it's
 * tapped.
 */
const AnswerRows: FC<{
  item: Item;
  details: Partial<Record<string, string>>;
  onChange: (details: Partial<Record<string, string>>) => void;
}> = ({ item, details, onChange }) => {
  const [open, setOpen] = useState<string | null>(null);
  const own = questionsFor(item.category);
  // Answers from when it was another kind still show, to change or clear
  const left = detailAnswers(item.details, item.category).filter(
    (a) => !own.some((q) => q.key === a.key),
  );
  const rows = [
    ...own,
    ...left.map((a) => ({
      key: a.key,
      ask: a.ask || a.key,
      choices: undefined,
      only: false,
      placeholder: undefined,
    })),
  ];
  const set = (key: string, answer: string) =>
    onChange({ ...details, [key]: answer });

  return (
    <div className="flex flex-col gap-1.5">
      <p className="px-1 text-sm text-(--w-soft)">
        help them get it right{' '}
        <span className="italic">· only what you answer shows</span>
      </p>
      <dl className="flex flex-col rounded-2xl bg-(--w-card) divide-y divide-(--w-plate)">
        {rows.map((q) => {
          const answer = details[q.key] ?? '';
          const choices = q.choices ?? [];
          const id = `wish-answer-${item.id}-${q.key}`;
          return (
            <div key={q.key} className="flex flex-col px-4 py-2.5">
              <div className="flex items-center justify-between gap-4">
                <dt className="shrink-0 max-w-[55%] text-(--w-soft) leading-snug">
                  <label htmlFor={id}>{q.ask}</label>
                </dt>
                <dd className="flex-1 min-w-0">
                  {q.only ? (
                    <button
                      id={id}
                      type="button"
                      aria-expanded={open === q.key}
                      onClick={() => setOpen(open === q.key ? null : q.key)}
                      className={cn(
                        'block w-full py-1 text-right leading-snug cursor-pointer',
                        !answer && 'italic text-(--w-soft)/80',
                      )}
                    >
                      {answer || 'tap to pick'}
                    </button>
                  ) : (
                    <input
                      id={id}
                      value={answer}
                      maxLength={60}
                      placeholder={q.placeholder ?? 'tap to answer'}
                      onFocus={() => setOpen(q.key)}
                      onChange={(e) => set(q.key, e.target.value)}
                      className="w-full px-2 py-1 -mr-2 text-right leading-snug bg-transparent rounded-lg outline-none transition-colors focus:bg-(--w-banner) placeholder:italic placeholder:text-(--w-soft)/70"
                    />
                  )}
                </dd>
              </div>
              {open === q.key && choices.length > 0 && (
                <div className="wish-pop-in flex flex-wrap justify-end gap-1.5 pt-2 pb-1">
                  {choices.map((choice) => (
                    <Chip
                      key={choice}
                      on={answer === choice}
                      aria-pressed={answer === choice}
                      // Tapping the picked one again unpicks it
                      onClick={() =>
                        set(q.key, answer === choice ? '' : choice)
                      }
                      className={cn(
                        'px-3 py-1.5 text-sm',
                        answer !== choice &&
                          'bg-(--w-plate) hover:bg-(--w-chip)',
                      )}
                    >
                      {choice}
                    </Chip>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </dl>
    </div>
  );
};

/**
 * The sheet's middle for whoever can change the thing: the same as a giver's, with its
 * words as fields
 */
const EditBody: FC<{
  item: Item;
  draft: ItemInput;
  onChange: (draft: ItemInput) => void;
  onSave: () => void;
}> = ({ item, draft, onChange, onSave }) => {
  const lookup = useLinkPreview(draft, onChange);
  const set = (changes: Partial<ItemInput>) =>
    onChange({ ...draft, ...changes });
  // Enter saves, in the one-line fields
  const enterSaves = (e: ReactKeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      onSave();
    }
  };
  const link = draft.url.trim();
  const store = link ? storeOf(link) : null;

  return (
    <>
      <div className="relative pt-9 sm:pt-12">
        <Picture item={{ image: draft.image, category: item.category }} />
        {draft.image && (
          <button
            type="button"
            aria-label="remove the picture"
            title="remove the picture"
            onClick={() => set({ image: '' })}
            className="wish-press absolute top-12 sm:top-15 right-3 grid place-items-center size-8 rounded-full bg-(--w-ink)/80 text-(--w-cream) text-xs cursor-pointer hover:bg-(--w-ink)"
          >
            <FontAwesomeIcon icon={faXmark} />
          </button>
        )}
      </div>
      <div className="flex flex-col gap-4 pt-5 px-1">
        <div className="flex flex-col gap-2.5">
          <div className="flex flex-wrap items-center gap-2">
            {/* Must haves go to the top of the list, marked, for everyone */}
            <button
              type="button"
              aria-pressed={draft.starred}
              onClick={() => set({ starred: !draft.starred })}
              className={cn(
                'wish-press flex items-center gap-1.5 px-3 py-1.5 rounded-full text-sm italic leading-none cursor-pointer transition-colors',
                draft.starred
                  ? 'bg-(--w-gold) text-(--w-ink)'
                  : 'border-[1.5px] border-dashed border-(--w-line) text-(--w-soft) hover:text-(--w-ink)',
              )}
            >
              <FontAwesomeIcon
                icon={draft.starred ? faStar : faStarOutline}
                className="text-[0.7rem]"
              />
              must have
            </button>
            <Quantity
              value={draft.quantity ?? 1}
              onChange={(quantity) => set({ quantity })}
            />
          </div>
          <GrowingText
            id="wish-item-title"
            aria-label="what is it?"
            placeholder="what is it?"
            maxLength={120}
            value={draft.name}
            onChange={(e) => set({ name: e.target.value.replace(/\n/g, ' ') })}
            // Enter saves rather than starting a new line: a name is one line, wrapped
            onKeyDown={enterSaves}
            className="text-[1.9rem] leading-[1.15] text-(--w-deep)"
          />
          <div className="flex flex-wrap items-center gap-2">
            <input
              aria-label="price"
              placeholder="add a price"
              maxLength={20}
              value={draft.price}
              onChange={(e) => set({ price: e.target.value })}
              onKeyDown={enterSaves}
              className="wish-inline w-28 text-xl"
            />
            <div className="relative flex-1 min-w-44">
              <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 flex text-(--w-soft)">
                {store ? (
                  <StoreLogo store={store} size="md" />
                ) : (
                  <FontAwesomeIcon icon={faLink} className="text-sm" />
                )}
              </span>
              <input
                aria-label="link"
                placeholder="add a link"
                inputMode="url"
                value={draft.url}
                onChange={(e) => set({ url: e.target.value })}
                onKeyDown={enterSaves}
                className={cn(
                  'wish-inline py-2 pl-10',
                  store && looksLikeLink(link) && 'pr-11',
                )}
              />
              {store && looksLikeLink(link) && (
                <a
                  href={/^https?:\/\//i.test(link) ? link : `https://${link}`}
                  target="_blank"
                  rel="noreferrer noopener"
                  aria-label={`see it at ${store.name}`}
                  title={`see it at ${store.name}`}
                  className="absolute right-1.5 top-1/2 -translate-y-1/2 grid place-items-center size-8 rounded-full text-xs text-(--w-soft) hover:bg-(--w-banner) hover:text-(--w-ink)"
                >
                  <FontAwesomeIcon icon={faArrowUpRightFromSquare} />
                </a>
              )}
            </div>
          </div>
          {lookup !== 'idle' && (
            <p
              aria-live="polite"
              className="flex items-center gap-2 px-1 text-sm italic text-(--w-soft)"
            >
              {lookup === 'looking' && (
                <>
                  <FontAwesomeIcon icon={faSpinner} spin />
                  looking…
                </>
              )}
              {lookup === 'found' && 'filled in from the link.'}
              {lookup === 'missed' && "couldn't read that page."}
            </p>
          )}
        </div>

        <ClaimLine item={item} />

        <GrowingText
          aria-label="note"
          placeholder="add a note"
          maxLength={300}
          value={draft.note}
          onChange={(e) => set({ note: e.target.value })}
          className="text-lg leading-snug italic"
        />

        <AnswerRows
          item={item}
          details={draft.details ?? {}}
          onChange={(details) => set({ details })}
        />
      </div>
    </>
  );
};

export const ItemSheet: FC<{
  list: WishList;
  item: Item;
  /** Closed; 'remove' says to take the thing off once the sheet's out of the way */
  onClose: (then?: Then) => void;
}> = ({ list, item, onClose }) => {
  const gotIt = useGotIt(list.id);
  const accept = useAcceptIdea(list.id);
  const edit = useEditItem(list.id);
  const play = useMoment();
  const note = useNote();
  const confirm = useConfirm();
  const buyButton = useRef<HTMLButtonElement>(null);
  const sheet = useRef<HTMLDivElement>(null);
  const keyboardSafe = useKeyboardSafeArea();

  // Whoever can change it changes it here; a save waits until something has changed
  const editable = item.canEdit;
  const [draft, setDraft] = useState<ItemInput>(() => draftOf(item));
  const dirty = editable && !sameDraft(draft, draftOf(item));
  // The thing changed underneath (saved, or changed elsewhere): an untouched draft follows
  const shown = useRef(item);
  useEffect(() => {
    const before = draftOf(shown.current);
    shown.current = item;
    setDraft((d) => (sameDraft(d, before) ? draftOf(item) : d));
  }, [item]);
  const valid = !!draft.name.trim();
  const save = () => {
    if (!dirty || !valid || edit.isPending) return;
    edit.mutate(
      { itemId: item.id, item: draft },
      {
        onSuccess: (saved) => {
          const now = saved.items.find((i) => i.id === item.id);
          if (now) setDraft(draftOf(now));
          mark(`changed:${item.id}`);
          sound.saved();
          note('saved');
        },
      },
    );
  };

  // Closing slides it back down before it goes; quietly when a purchase's moment is up
  const [leaving, setLeaving] = useState<null | {
    then?: Then;
    quiet?: boolean;
  }>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const leave = useCallback(
    (how: { then?: Then; quiet?: boolean } = {}) => setLeaving((l) => l ?? how),
    [],
  );
  // Changes not saved yet are asked about before they're dropped
  const dirtyRef = useRef(dirty);
  dirtyRef.current = dirty;
  const requestClose = useCallback(async () => {
    if (
      dirtyRef.current &&
      !(await confirm({
        title: 'drop your changes?',
        confirmLabel: 'drop them',
        cancelLabel: 'keep editing',
      }))
    )
      return false;
    leave();
    return true;
  }, [confirm, leave]);

  useEffect(() => sound.open(), []);
  useEffect(() => {
    if (!leaving) return;
    if (!leaving.quiet) sound.close();
    const t = window.setTimeout(
      () => closeRef.current(leaving.then),
      calm() ? 0 : 220,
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
      void requestClose();
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = overflow;
      window.removeEventListener('keydown', onKey);
    };
  }, [requestClose]);

  // On a phone it's a drawer: pulled down by its handle far enough, it goes
  const dragFrom = useRef<number | null>(null);
  const dragTo = (dy: number, settle?: boolean) => {
    const el = sheet.current;
    if (!el) return;
    el.style.transition = settle
      ? 'translate 0.3s cubic-bezier(0.34, 1.56, 0.64, 1)'
      : 'none';
    el.style.translate = `0 ${dy}px`;
  };
  const handle = {
    onPointerDown: (e: PointerEvent) => {
      if (!window.matchMedia('(width < 40rem)').matches) return;
      dragFrom.current = e.clientY;
      e.currentTarget.setPointerCapture(e.pointerId);
    },
    onPointerMove: (e: PointerEvent) => {
      if (dragFrom.current === null) return;
      dragTo(Math.max(0, e.clientY - dragFrom.current));
    },
    onPointerUp: (e: PointerEvent) => {
      if (dragFrom.current === null) return;
      const dy = e.clientY - dragFrom.current;
      dragFrom.current = null;
      if (dy < 90) return dragTo(0, true);
      void requestClose().then((closed) => !closed && dragTo(0, true));
    },
    onPointerCancel: () => {
      dragFrom.current = null;
      dragTo(0, true);
    },
  };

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
  const takeOff = async () => {
    const ok = await confirm({
      title: `take “${item.name}” off?`,
      confirmLabel: 'take it off',
      cancelLabel: 'keep it',
    });
    if (ok) leave({ then: 'remove' });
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

  const readOnly = (
    <>
      <div className="pt-9 sm:pt-12">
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
      </div>
    </>
  );

  return createPortal(
    <div
      className="wish-theme fixed inset-0 z-40 flex items-end sm:items-center justify-center sm:p-6"
      style={{ backgroundColor: 'transparent', ...keyboardSafe }}
    >
      <div
        className={cn(
          'wish-backdrop absolute inset-0',
          leaving && 'is-leaving',
        )}
        style={{ backgroundColor: 'rgb(43 37 32 / 0.4)' }}
        onClick={() => void requestClose()}
      />
      <div
        ref={sheet}
        role="dialog"
        aria-modal="true"
        aria-labelledby="wish-item-title"
        className={cn(
          'wish-item-sheet relative flex flex-col w-full sm:max-w-xl max-h-[92%] rounded-t-3xl sm:rounded-3xl bg-(--w-page) text-(--w-ink) shadow-2xl',
          leaving && 'is-leaving',
        )}
      >
        {/* The drawer's handle, on a phone: pull it down to put the thing away */}
        <div
          {...handle}
          aria-hidden="true"
          className="sm:hidden absolute top-0 inset-x-0 z-[5] grid place-items-center h-9 touch-none cursor-grab"
        >
          <span className="w-10 h-1.5 rounded-full bg-(--w-line)" />
        </div>
        <div className="absolute top-3 right-3 z-10">
          <IconButton
            icon={faXmark}
            label="close"
            onClick={() => void requestClose()}
          />
        </div>
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-4 sm:px-5 pt-3 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
          {editable ? (
            <EditBody
              item={item}
              draft={draft}
              onChange={setDraft}
              onSave={save}
            />
          ) : (
            readOnly
          )}
          <div className="flex flex-col gap-4 pt-4 px-1">
            <ItemQuestions list={list} item={item} />

            {ideaOf && (
              <p className="flex items-center gap-1.5 text-sm italic text-(--w-soft)">
                <FontAwesomeIcon icon={faLightbulb} />
                {firstName(ideaOf)}'s idea
              </p>
            )}
            {claimError && <Message error>{claimError.message}</Message>}
            {accept.isError && <Message error>{accept.error.message}</Message>}
            {edit.isError && <Message error>{edit.error.message}</Message>}
            {editable && (
              <button
                type="button"
                onClick={() => void takeOff()}
                className="self-start flex items-center gap-2 px-1 py-1 text-sm text-(--w-soft) hover:text-(--w-ink) cursor-pointer"
              >
                <FontAwesomeIcon icon={faTrash} className="text-xs" />
                take it off the list
              </button>
            )}
          </div>
          {/* Changed something: save floats up in the corner, in thumb's reach */}
          {dirty && (
            <div className="sticky bottom-0 flex justify-end pt-4 -mb-2 pointer-events-none">
              <Button
                icon={faCheck}
                onClick={save}
                className="wish-pop-in pointer-events-auto shadow-lg"
                disabled={!valid || edit.isPending}
                busy={edit.isPending}
              >
                {edit.isPending ? 'saving…' : 'save'}
              </Button>
            </div>
          )}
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
