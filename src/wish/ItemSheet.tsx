// A thing on a list opened up: up from the bottom as a drawer on a phone, a sheet in the
// middle on a wide screen. Its picture big, every answer its runners gave, its note, who's
// getting it, and what you can do about it ("I'll get it", taking a friend's idea on).
// Whoever can change it sees it as everyone does first, with an edit button: tapped, the
// same layout turns its words into soft fields to tap, and a save button floats up once
// something's changed.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import {
  faArrowLeft,
  faArrowRight,
  faArrowUpRightFromSquare,
  faArrowsRotate,
  faCartShopping,
  faCheck,
  faChevronDown,
  faGift,
  faLightbulb,
  faLink,
  faPen,
  faSpinner,
  faStar,
  faTrash,
  faXmark,
} from '@fortawesome/free-solid-svg-icons';
import { faStar as faStarOutline } from '@fortawesome/free-regular-svg-icons';
import {
  isForbidden,
  useAcceptIdea,
  useEditItem,
  useGetSome,
  useGotIt,
  useRemoveItem,
} from './api';
import { gotSomeOf } from './gotSome';
import { STAND_IN_WASH, isStandIn } from './AddThings';
import { CategoryArt } from './CategoryArt';
import { LinkedText } from './LinkedText';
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
  Message,
  Sheet,
  StoreLogo,
  firstName,
  forWhomOf,
  forWhoms,
  useConfirm,
  useSheet,
} from './ui';
import * as sound from './sound';
import type { Item, ItemInput, WishList } from './types';
import type {
  FC,
  KeyboardEvent as ReactKeyboardEvent,
  ReactNode,
  TextareaHTMLAttributes,
} from 'react';
import { cn } from '@/utils';

/** The bought bar's track, where a purchase's moment draws back into */
export const BOUGHT_BAR = 'wish-bought-bar';

/** What the sheet hands back as it closes: 'remove' says to take the thing off */
type Then = 'remove';

/** Going through things one after another (just added, to set them up): where it's at */
export type Steps = {
  at: number;
  count: number;
  /** Which way it last went, so the next one slides in from that side */
  dir: 1 | -1;
  go: (at: number) => void;
};

/** A typing field has the arrow keys; anywhere else they step */
const typingIn = (el: EventTarget | null) =>
  el instanceof HTMLElement &&
  (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName));

/**
 * Its picture, small beside its name (what it is matters more than how it looks): the
 * shop's own, a searched-for stand-in, or a drawing of its kind
 */
const Picture: FC<{
  item: Pick<Item, 'image' | 'url' | 'drawn' | 'category'>;
}> = ({ item }) => {
  const [missing, setMissing] = useState(false);
  const shown = !!item.image && !item.drawn && !missing;
  const standIn = shown && isStandIn(item);
  return (
    // On the card's lighter blush: the sheet is the page's rose, and the plate's own rose
    // would all but vanish into it
    <div className="relative shrink-0 grid place-items-center overflow-hidden size-24 sm:size-28 rounded-2xl bg-(--w-card) [--w-art-plate:var(--w-card)]">
      {shown ? (
        <>
          <FadeImg
            key={item.image}
            src={item.image}
            alt={standIn ? 'a picture of something like it' : ''}
            referrerPolicy="no-referrer"
            onError={() => setMissing(true)}
            className="absolute inset-0 size-full object-contain bg-white"
          />
          {/* The app's flower in the corner, over a petal wash: a stand-in, not the
              very thing */}
          {standIn && (
            <>
              <span
                aria-hidden
                className="absolute inset-0 pointer-events-none"
                style={{ background: STAND_IN_WASH }}
              />
              <img
                src={MARK}
                alt=""
                className="absolute bottom-1.5 right-1.5 size-5 opacity-85"
              />
            </>
          )}
        </>
      ) : (
        <CategoryArt category={item.category} className="w-3/5" />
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

/**
 * The givers' "I got some"s of a thing, each with which one they got when they said: so
 * the next giver picks another kind. Your own can be taken back.
 */
const GotSomeLines: FC<{ list: WishList; item: Item }> = ({ list, item }) => {
  const gets = gotSomeOf(list, item);
  const remove = useRemoveItem(list.id);
  const note = useNote();
  if (gets.length === 0) return null;
  return (
    <ul className="flex flex-col gap-2">
      {gets.map((got) => {
        const by = got.claim?.by;
        const mine = !!got.claim?.mine;
        return (
          <li
            key={got.id}
            className="flex items-center gap-2 min-w-0 text-(--w-soft)"
          >
            {by && <Avatar user={by} size="xs" />}
            <span className="min-w-0 break-words">
              {mine ? 'you' : by ? firstName(by) : 'someone'} got some
              {got.name !== item.name && (
                <span className="text-(--w-ink)"> · {got.name}</span>
              )}
            </span>
            {mine && (
              <button
                type="button"
                disabled={remove.isPending}
                onClick={() =>
                  remove.mutate(got.id, {
                    onSuccess: () => {
                      sound.removed();
                      note('taken back');
                    },
                  })
                }
                className="shrink-0 ml-auto px-2 py-0.5 text-sm underline underline-offset-2 hover:text-(--w-ink) cursor-pointer disabled:opacity-50"
              >
                undo
              </button>
            )}
          </li>
        );
      })}
    </ul>
  );
};

/** The fields a thing's runner can change, as they stand on the thing */
const draftOf = (item: Item): ItemInput => ({
  name: item.name,
  url: item.url,
  image: item.image,
  drawn: item.drawn,
  price: item.price,
  note: item.note,
  starred: item.starred,
  quantity: item.quantity,
  details: item.details,
  forWhom: item.forWhom,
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
  !!a.drawn === !!b.drawn &&
  a.price.trim() === b.price.trim() &&
  a.note.trim() === b.note.trim() &&
  a.starred === b.starred &&
  (a.quantity ?? 1) === (b.quantity ?? 1) &&
  (a.forWhom ?? '') === (b.forWhom ?? '') &&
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

/** An unanswered question's answer: a dashed outline that says so */
const EMPTY =
  'px-3 py-1 rounded-full border-[1.5px] border-dashed border-(--w-line) text-right italic text-(--w-soft)';

/**
 * Its answers, laid out as a giver sees them (each question beside its answer), but every
 * answer is a field to tap. A question with answers to pick shows them under it once it's
 * tapped.
 */
const AnswerRows: FC<{
  item: Item;
  /** Whether the thing (as it's being changed) has a link */
  linked: boolean;
  details: Partial<Record<string, string>>;
  onChange: (details: Partial<Record<string, string>>) => void;
}> = ({ item, linked, details, onChange }) => {
  const [open, setOpen] = useState<string | null>(null);
  // The question being typed into, which shows its example
  const [typing, setTyping] = useState<string | null>(null);
  const own = questionsFor(item.category, linked);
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
            <div
              key={q.key}
              // A tap anywhere on the row opens it: a pick to choose from, a field to type in
              onClick={(e) => {
                if ((e.target as HTMLElement).closest('button, input, label'))
                  return;
                if (q.only) setOpen(open === q.key ? null : q.key);
                else document.getElementById(id)?.focus();
              }}
              className="flex flex-col px-4 py-2.5 cursor-pointer"
            >
              <div className="flex items-center justify-between gap-4">
                <dt className="shrink-0 max-w-[55%] text-(--w-soft) leading-snug">
                  <label htmlFor={id}>{q.ask}</label>
                </dt>
                <dd className="flex-1 min-w-0 flex items-center justify-end gap-1">
                  {q.only ? (
                    <button
                      id={id}
                      type="button"
                      aria-expanded={open === q.key}
                      onClick={() => setOpen(open === q.key ? null : q.key)}
                      className={cn(
                        'leading-snug cursor-pointer',
                        answer ? 'py-1 text-right' : EMPTY,
                      )}
                    >
                      {answer || 'not answered'}
                    </button>
                  ) : (
                    <input
                      id={id}
                      value={answer}
                      maxLength={60}
                      // Its example only while typing: until then it says it's unanswered
                      placeholder={
                        typing === q.key
                          ? (q.placeholder ?? 'your answer')
                          : 'not answered'
                      }
                      // Tapped, its answer is all selected: to type over, or clear
                      onFocus={(e) => {
                        const field = e.currentTarget;
                        // After the tap's own mouseup, which would put a caret instead
                        requestAnimationFrame(() => field.select());
                        setOpen(q.key);
                        setTyping(q.key);
                      }}
                      onBlur={() => setTyping((t) => (t === q.key ? null : t))}
                      onChange={(e) => set(q.key, e.target.value)}
                      className={cn(
                        'min-w-0 leading-snug outline-none transition-colors placeholder:italic placeholder:text-(--w-soft)/80',
                        answer
                          ? 'w-full px-2 py-1 text-right bg-transparent rounded-lg focus:bg-(--w-banner)'
                          : cn(
                              EMPTY,
                              'w-full focus:border-solid focus:bg-(--w-banner)',
                            ),
                      )}
                    />
                  )}
                  {/* Closed: a mark that the row opens, a chevron to choices, a pen to
                      typing */}
                  {open !== q.key && (
                    <span
                      aria-hidden="true"
                      className="shrink-0 grid place-items-center size-7 -mr-1.5 text-[0.7rem] text-(--w-line)"
                    >
                      <FontAwesomeIcon
                        icon={choices.length > 0 ? faChevronDown : faPen}
                      />
                    </span>
                  )}
                  {/* Answered and tapped: an x to clear it, which takes it off what
                      givers see */}
                  {answer && open === q.key && (
                    <button
                      type="button"
                      aria-label={`clear ${q.ask}`}
                      title="clear"
                      onClick={() => {
                        set(q.key, '');
                        setOpen(null);
                      }}
                      className="shrink-0 grid place-items-center size-7 -mr-1.5 rounded-full text-xs text-(--w-soft) hover:bg-(--w-banner) hover:text-(--w-ink) cursor-pointer"
                    >
                      <FontAwesomeIcon icon={faXmark} />
                    </button>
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
 * On a list for more than one person, which of them the thing is for: their faces to
 * pick, the picked one again for no one in particular
 */
const ForWhomPicker: FC<{
  list: WishList;
  value: string;
  onChange: (forWhom: string) => void;
}> = ({ list, value, onChange }) => {
  const people = forWhoms(list);
  if (people.length === 0) return null;
  return (
    <div
      role="group"
      aria-label="who's it for?"
      className="flex flex-wrap items-center gap-1.5"
    >
      <span className="px-1 text-sm text-(--w-soft)">for</span>
      {people.map(({ key, person }) => (
        <Chip
          key={key}
          on={value === key}
          aria-pressed={value === key}
          onClick={() => onChange(value === key ? '' : key)}
          className="gap-1.5 pl-1.5 pr-3 py-1 text-sm"
        >
          <Avatar user={person} size="xs" />
          {firstName(person)}
        </Chip>
      ))}
      {!value && (
        <span className="px-1 text-sm italic text-(--w-soft)">
          · {people.length === 2 ? 'both' : 'all'} of you
        </span>
      )}
    </div>
  );
};

/** Who the thing's for, as a giver sees it: nothing when it's for no one in particular */
const ForWhomLine: FC<{ list: WishList; item: Item }> = ({ list, item }) => {
  const person = forWhomOf(list, item);
  if (!person) return null;
  return (
    <p className="self-start flex items-center gap-1.5 pl-1 pr-3 py-1 rounded-full bg-(--w-card) text-sm">
      <Avatar user={person} size="xs" />
      for {firstName(person)}
    </p>
  );
};

/**
 * The sheet's middle for whoever can change the thing: the same as a giver's, with its
 * words as fields
 */
const EditBody: FC<{
  list: WishList;
  item: Item;
  draft: ItemInput;
  onChange: (draft: ItemInput) => void;
  onSave: () => void;
}> = ({ list, item, draft, onChange, onSave }) => {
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
      <div className="flex items-start gap-4 pt-9 sm:pt-12 px-1">
        {/* With a picture, tapping it swaps to the drawing of its kind and back: the
            picture's kept either way */}
        {draft.image ? (
          <button
            type="button"
            aria-label={
              draft.drawn ? 'show the picture' : 'show the drawing instead'
            }
            title={
              draft.drawn ? 'show the picture' : 'show the drawing instead'
            }
            onClick={() => set({ drawn: !draft.drawn })}
            className="group relative shrink-0 cursor-pointer"
          >
            <Picture
              key={draft.drawn ? 'drawn' : 'picture'}
              item={{
                image: draft.image,
                url: draft.url,
                drawn: !!draft.drawn,
                category: item.category,
              }}
            />
            <span className="wish-press absolute -top-1.5 -right-1.5 grid place-items-center size-7 rounded-full bg-(--w-ink) text-(--w-cream) text-[0.65rem] group-hover:bg-[#463d36]">
              <FontAwesomeIcon icon={faArrowsRotate} />
            </span>
          </button>
        ) : (
          <Picture
            item={{ image: '', url: '', drawn: false, category: item.category }}
          />
        )}
        <div className="flex-1 min-w-0 flex flex-col gap-2">
          <div className="flex flex-wrap items-center gap-2">
            {/* Must haves go to the top of the list, marked, for everyone */}
            <button
              type="button"
              aria-pressed={draft.starred}
              onClick={() => set({ starred: !draft.starred })}
              className={cn(
                'wish-press flex items-center gap-1.5 px-3 py-1.5 rounded-full text-sm italic leading-none cursor-pointer transition-colors',
                draft.starred
                  ? 'bg-(--w-rose) text-(--w-cream)'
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
            className="text-[1.6rem] leading-[1.15] text-(--w-deep)"
          />
        </div>
      </div>
      <div className="flex flex-col gap-4 pt-4 px-1">
        <div className="flex flex-col gap-2.5">
          <ForWhomPicker
            list={list}
            value={draft.forWhom ?? ''}
            onChange={(forWhom) => set({ forWhom })}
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
        <GotSomeLines list={list} item={item} />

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
          linked={link !== ''}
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
  /** Taken away from outside (the browser's back button): it slides away, unasked */
  gone?: boolean;
  /** One of a few gone through in turn: arrows to the others, and done on the last */
  steps?: Steps;
  /** Opened on things just added (one or several): setting them up, so it starts changing */
  setUp?: boolean;
}> = ({ list, item, onClose, gone, steps, setUp }) => {
  const gotIt = useGotIt(list.id);
  const getSome = useGetSome(list.id);
  // Saying which one you got some of: null until "I got some" is tapped
  const [which, setWhich] = useState<string | null>(null);
  // Stepped on to another thing, that's dropped
  useEffect(() => {
    setWhich(null);
    getSome.reset();
  }, [item.id]);
  const accept = useAcceptIdea(list.id);
  const edit = useEditItem(list.id);
  const play = useMoment();
  const note = useNote();
  const confirm = useConfirm();
  const buyButton = useRef<HTMLButtonElement>(null);

  // Whoever can change it sees it first as everyone does, and changes it once they tap
  // edit. Things just added (even just one) are being set up, so that starts changing
  const editable = item.canEdit;
  const [editing, setEditingNow] = useState(() => !!steps || !!setUp);
  const changing = editable && editing;
  const [draft, setDraft] = useState<ItemInput>(() => draftOf(item));
  const dirty = editable && !sameDraft(draft, draftOf(item));
  // Bumped on save: the answer rows start over, every question folded away
  const [saves, setSaves] = useState(0);
  // The thing changed underneath (saved, or changed elsewhere): an untouched draft follows.
  // Stepped on to another thing, the draft is that one's
  const shown = useRef(item);
  useEffect(() => {
    const before = shown.current;
    shown.current = item;
    setDraft((d) =>
      before.id !== item.id || sameDraft(d, draftOf(before))
        ? draftOf(item)
        : d,
    );
  }, [item]);
  const valid = !!draft.name.trim();

  // Into changing and back, the sheet grows or shrinks to its new size rather than
  // jumping, while what's in it fades up in its new form
  const fromHeight = useRef<number | null>(null);
  const toggled = useRef(false);
  const setEditing = (on: boolean) => {
    if (on === editing) return;
    toggled.current = true;
    fromHeight.current = sheet.ref.current?.offsetHeight ?? null;
    setEditingNow(on);
  };
  useLayoutEffect(() => {
    const el = sheet.ref.current;
    const from = fromHeight.current;
    fromHeight.current = null;
    if (!el || from == null || calm()) return;
    const to = el.offsetHeight;
    if (Math.abs(to - from) < 2) return;
    el.animate([{ height: `${from}px` }, { height: `${to}px` }], {
      duration: 340,
      easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)',
    });
  }, [editing]);

  const save = () => {
    if (!dirty || !valid || edit.isPending) return;
    const id = item.id;
    setSaves((n) => n + 1);
    edit.mutate(
      { itemId: id, item: draft },
      {
        onSuccess: (saved) => {
          const now = saved.items.find((i) => i.id === id);
          // Stepped on to the next one while it saved: that one's draft stays
          if (now && shown.current.id === id) setDraft(draftOf(now));
          // Saved: back to seeing it as everyone does (setting things up keeps going)
          if (!steps && shown.current.id === id) setEditing(false);
          mark(`changed:${id}`);
          sound.saved();
          note('saved');
        },
      },
    );
  };

  // Changes not saved yet are asked about before they're dropped. Taken away (the
  // browser's back button), it just goes
  const { leave, ...sheet } = useSheet<Then>({
    onClose,
    done: gone,
    canLeave: () =>
      !dirty ||
      confirm({
        title: 'drop your changes?',
        confirmLabel: 'drop them',
        cancelLabel: 'keep editing',
      }),
  });

  // Stepping on keeps what you changed: it saves as you go
  const step = (to: number) => {
    if (!steps || to < 0 || to >= steps.count) return;
    if (dirty && valid) save();
    steps.go(to);
  };
  const finish = () => {
    if (dirty && valid) save();
    leave();
  };
  // The arrow keys step too, out of a typing field
  const by = useRef((_d: number) => {});
  by.current = (d) => steps && step(steps.at + d);
  const stepping = !!steps;
  useEffect(() => {
    if (!stepping) return;
    const onKey = (e: KeyboardEvent) => {
      if (typingIn(e.target) || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === 'ArrowRight') by.current(1);
      else if (e.key === 'ArrowLeft') by.current(-1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [stepping]);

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
      kind: 'buy',
      from: buyButton.current,
      into: () => document.getElementById(BOUGHT_BAR),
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
  // Anyone who could get it can get some instead, leaving it open for others: one kind of
  // coffee beans. Getting it already, you can turn that into some of it in one go.
  const canGetSome = claimable && !item.extra && !list.ended;
  const postSome = () => {
    if (which === null || getSome.isPending) return;
    getSome.mutate(
      { itemId: item.id, which },
      {
        onSuccess: () => {
          sound.bought();
          note('posted · still open for others');
          setWhich(null);
        },
      },
    );
  };
  const isIdea = !!item.suggestedBy && !item.extra && list.role === 'admin';
  // An Amazon thing goes straight into the giver's cart there. Only with a mouse: on a
  // phone Amazon's cart link opens a browser that asks you to sign in, so the link to the
  // product (which opens Amazon's app) is the way there
  const cart = claimable && !yours ? amazonCartLink(item.url) : '';
  const store = item.url ? storeOf(item.url) : null;
  const answers = detailAnswers(item.details, item.category);
  const ideaOf = item.ideaFrom ?? (item.extra ? null : item.suggestedBy);
  const bought = !!item.claim;

  const actions: Array<ReactNode> = [];
  if (isIdea)
    actions.push(
      <Button
        key="accept"
        // Taking it on has its own sound, not the tap
        data-sound="off"
        variant={claimable ? 'soft' : 'primary'}
        icon={faGift}
        plus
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
      <div className="flex items-center gap-4 pt-9 sm:pt-12 px-1">
        <Picture item={item} />
        <div className="flex-1 min-w-0 flex flex-col gap-1.5">
          {item.starred && (
            <span className="self-start flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-(--w-rose) text-(--w-cream) text-sm italic">
              <FontAwesomeIcon icon={faStar} className="text-[0.65rem]" />
              must have
            </span>
          )}
          <ForWhomLine list={list} item={item} />
          <h2
            id="wish-item-title"
            className="text-[1.6rem] leading-[1.15] text-(--w-deep) break-words"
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
        </div>
      </div>
      <div className="flex flex-col gap-4 pt-4 px-1">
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

        <ClaimLine item={item} />
        <GotSomeLines list={list} item={item} />

        {item.note && (
          <p className="text-lg leading-snug italic break-words whitespace-pre-line">
            <LinkedText text={item.note} />
          </p>
        )}

        {/* Whoever can change it answers its questions right here, without tapping edit:
            what they answer saves like any other change */}
        {editable ? (
          <AnswerRows
            key={saves}
            item={item}
            linked={draft.url.trim() !== ''}
            details={draft.details ?? {}}
            onChange={(details) => setDraft((d) => ({ ...d, details }))}
          />
        ) : (
          /* Every answer its runners gave, with what it answers */
          answers.length > 0 && (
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
          )
        )}
      </div>
    </>
  );

  return (
    <Sheet sheet={sheet} labelledBy="wish-item-title">
      {/* Beside the close button: edit, and done once changing (saving what changed) */}
      {editable && !steps && (
        <button
          type="button"
          aria-pressed={editing}
          disabled={editing && dirty && (!valid || edit.isPending)}
          onClick={() => (editing && dirty ? save() : setEditing(!editing))}
          className={cn(
            'wish-press absolute top-3 right-14 z-10 flex items-center gap-1.5 h-9 px-3.5 rounded-full text-sm leading-none cursor-pointer transition-colors duration-200 disabled:opacity-50',
            editing
              ? 'bg-(--w-ink) text-(--w-cream)'
              : 'bg-(--w-card) text-(--w-ink) hover:bg-(--w-banner)',
          )}
        >
          <FontAwesomeIcon
            key={`icon-${editing}`}
            icon={editing ? faCheck : faPen}
            className="wish-swap text-xs"
          />
          <span key={`label-${editing}`} className="wish-swap">
            {editing ? 'done' : 'edit'}
          </span>
        </button>
      )}
      <div
        // Stepped on, the next one slides in from its side, scrolled to its top
        key={steps ? item.id : undefined}
        className={cn(
          'flex-1 min-h-0 overflow-y-auto overscroll-contain px-4 sm:px-5 pt-3 pb-[max(1.5rem,env(safe-area-inset-bottom))]',
          steps && (steps.dir > 0 ? 'wish-step-next' : 'wish-step-back'),
        )}
      >
        <div
          key={changing ? 'changing' : 'seeing'}
          className={cn(toggled.current && 'wish-edit-swap')}
        >
          {changing ? (
            <EditBody
              list={list}
              item={item}
              draft={draft}
              onChange={setDraft}
              onSave={save}
            />
          ) : (
            readOnly
          )}
        </div>
        <div className="flex flex-col gap-4 pt-4 px-1">
          <ItemQuestions list={list} item={item} />

          {ideaOf && (
            <p className="flex items-center gap-1.5 text-sm italic text-(--w-soft)">
              <FontAwesomeIcon icon={faLightbulb} />
              {firstName(ideaOf)}'s idea
            </p>
          )}
          {claimError && <Message error>{claimError.message}</Message>}
          {getSome.isError && !isForbidden(getSome.error) && (
            <Message error>{getSome.error.message}</Message>
          )}
          {accept.isError && <Message error>{accept.error.message}</Message>}
          {edit.isError && <Message error>{edit.error.message}</Message>}
          {changing && (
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
      {(actions.length > 0 || which !== null) && (
        <div
          className={cn(
            'flex flex-col gap-2 px-4 sm:px-5 pt-3 border-t border-(--w-line)/40',
            steps ? 'pb-1' : 'pb-[max(1.25rem,env(safe-area-inset-bottom))]',
          )}
        >
          {which === null ? (
            <>
              <div className="flex items-stretch gap-2">{actions}</div>
              {/* A giver can leave it open: they got one kind, and there's room for
                  more. Getting it already, this swaps that for some of it. */}
              {canGetSome && (
                <button
                  type="button"
                  onClick={() => setWhich('')}
                  className="self-center px-2 py-0.5 text-sm text-(--w-soft) underline underline-offset-2 hover:text-(--w-ink) cursor-pointer"
                >
                  got one kind? leave it open for others
                </button>
              )}
            </>
          ) : (
            <form
              className="animate-rise flex flex-col gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                postSome();
              }}
            >
              <label
                className="px-1 text-sm text-(--w-soft)"
                htmlFor="wish-which"
              >
                which one did you get? so others pick another
              </label>
              <div className="flex items-stretch gap-2">
                <input
                  id="wish-which"
                  autoFocus
                  maxLength={120}
                  placeholder="e.g. dark roast, Blue Bottle (optional)"
                  value={which}
                  onChange={(e) => setWhich(e.target.value)}
                  className="wish-field flex-1 min-w-0 bg-(--w-banner) py-2 px-3.5 text-base"
                />
                <Button
                  type="submit"
                  data-sound="off"
                  disabled={getSome.isPending}
                  busy={getSome.isPending}
                >
                  I got some
                </Button>
              </div>
              <button
                type="button"
                onClick={() => setWhich(null)}
                className="self-center px-2 py-0.5 text-sm text-(--w-soft) hover:text-(--w-ink) cursor-pointer"
              >
                never mind
              </button>
            </form>
          )}
        </div>
      )}
      {steps && (
        <StepBar
          at={steps.at}
          count={steps.count}
          onStep={step}
          onDone={finish}
        />
      )}
    </Sheet>
  );
};

/** Under things gone through in turn: back, where it's at, and on (done, on the last) */
const StepBar: FC<{
  at: number;
  count: number;
  onStep: (to: number) => void;
  onDone: () => void;
}> = ({ at, count, onStep, onDone }) => {
  const last = at === count - 1;
  return (
    <nav
      aria-label="things just added"
      className="flex items-center gap-3 px-4 sm:px-5 pt-3 pb-[max(1.25rem,env(safe-area-inset-bottom))] border-t border-(--w-line)/40"
    >
      <Button
        variant="soft"
        icon={faArrowLeft}
        aria-label="the one before"
        title="the one before"
        disabled={at === 0}
        onClick={() => onStep(at - 1)}
        className="shrink-0 w-[3.1rem] px-0 disabled:opacity-30"
      />
      <div className="flex-1 flex flex-col items-center gap-1.5 min-w-0">
        <p className="text-sm text-(--w-soft)">
          just added ·{' '}
          <span key={at} className="wish-swap inline-block text-(--w-ink)">
            {at + 1} of {count}
          </span>
        </p>
        {count <= 12 && (
          <div aria-hidden="true" className="flex gap-1.5">
            {Array.from({ length: count }, (_, i) => (
              <span
                key={i}
                className={cn(
                  'h-1.5 rounded-full transition-[width,background-color] duration-300',
                  i === at
                    ? 'w-4 bg-(--w-ink)'
                    : i < at
                      ? 'w-1.5 bg-(--w-soft)'
                      : 'w-1.5 bg-(--w-line)',
                )}
              />
            ))}
          </div>
        )}
      </div>
      {last ? (
        <Button icon={faCheck} onClick={onDone} className="shrink-0 px-6">
          done
        </Button>
      ) : (
        <Button
          icon={faArrowRight}
          onClick={() => onStep(at + 1)}
          className="shrink-0 px-6"
        >
          next
        </Button>
      )}
    </nav>
  );
};
