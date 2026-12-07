import { useEffect, useRef, useState } from 'react';
import { getRouteApi, useNavigate } from '@tanstack/react-router';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import {
  faCheck,
  faRotateLeft,
  faWandMagicSparkles,
} from '@fortawesome/free-solid-svg-icons';
import { useList, useSaveArt, useSaveCover } from './api';
import { artSrc, autoArtMatch, listArtName } from './covers/art';
import { ART_CATEGORIES, artName, matchedOn } from './covers/categories';
import {
  Drawer,
  FadeImg,
  ListTitle,
  Loading,
  Message,
  useWide,
} from './ui';
import { useSheetParam } from './sheetParam';
import { mark, useNote } from './motion';
import * as sound from './sound';
import type { ArtCategory } from './covers/categories';
import type { WishList } from './types';
import type { FC, ReactNode } from 'react';
import { cn } from '@/utils';

// Picking a list's drawn background: the one it wears now up top, then its groups as
// boards of a few each (holidays, seasons, places…). A board opens a drawer of its group,
// and tapping one wears it straight away. On a phone it's a page of its own; on a wide
// screen it sits in the settings page's background tab.

const route = getRouteApi('/wish/$id/settings/background');

/** Where a drawing's crop sits in a small frame: by its sky, like the list's cover */
const ART_POSITION = '50% 30%';

/** A drawing filling its frame, cropped to its scene */
const Art: FC<{ name: string; className?: string }> = ({ name, className }) => {
  const src = artSrc(name);
  return (
    <span
      className={cn('relative block overflow-hidden bg-(--w-plate)', className)}
    >
      {src && (
        <FadeImg
          src={src}
          alt=""
          draggable={false}
          className="absolute inset-0 size-full object-cover"
          style={{ objectPosition: ART_POSITION }}
        />
      )}
    </span>
  );
};

const TAG =
  'inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-sm leading-snug';

/** The background the list wears now, big, with its name over the faded bottom */
const Current: FC<{ list: WishList; art: string | null; tag: ReactNode }> = ({
  list,
  art,
  tag,
}) => (
  <div className="flex flex-col gap-2.5">
    <div className="relative h-44 sm:h-56 rounded-3xl overflow-hidden">
      {art && <Art name={art} className="absolute inset-0" />}
      <div className="absolute inset-0 bg-linear-to-b from-transparent from-45% to-(--w-page)" />
      <span className="absolute inset-x-4 bottom-3 text-[1.7rem] leading-[1.05] text-(--w-deep) truncate">
        <ListTitle list={list} />
      </span>
    </div>
    <div className="flex">{tag}</div>
  </div>
);

/** A group as a board: one big, two small beside it, its name and count under them */
const Board: FC<{
  category: ArtCategory;
  current: string | null;
  onOpen: () => void;
}> = ({ category, current, onOpen }) => {
  const [big, ...small] = category.art;
  const holds = current !== null && category.art.includes(current);
  return (
    <button
      type="button"
      onClick={onOpen}
      className="wish-press [--press:0.985] flex flex-col gap-2 p-2 sm:gap-2.5 sm:p-2.5 rounded-3xl text-left bg-(--w-card) cursor-pointer hover:bg-(--w-banner)"
    >
      <span className="grid grid-cols-3 grid-rows-2 gap-1 h-28 sm:h-40 rounded-2xl overflow-hidden">
        <Art name={big} className="col-span-2 row-span-2" />
        {small.slice(0, 2).map((name) => (
          <Art key={name} name={name} />
        ))}
      </span>
      <span className="flex items-center gap-2 px-1.5 pb-1">
        <span className="flex-1 min-w-0">
          <span className="block text-lg sm:text-xl leading-tight text-(--w-deep)">
            {category.title}
          </span>
          <span className="text-sm text-(--w-soft)">
            {category.art.length} backgrounds
          </span>
        </span>
        {holds && (
          <span
            title="yours is in here"
            className="grid place-items-center shrink-0 size-6 sm:size-7 rounded-full bg-(--w-ink) text-xs text-(--w-cream)"
          >
            <FontAwesomeIcon icon={faCheck} />
          </span>
        )}
      </span>
    </button>
  );
};

/** One drawing to pick, in a group's grid */
const Choice: FC<{
  name: string;
  picked: boolean;
  busy: boolean;
  onPick: () => void;
}> = ({ name, picked, busy, onPick }) => (
  <button
    type="button"
    aria-pressed={picked}
    disabled={busy}
    onClick={onPick}
    className="wish-press flex flex-col gap-1.5 text-left cursor-pointer disabled:cursor-wait"
  >
    <span
      className={cn(
        'relative block rounded-2xl overflow-hidden outline-offset-2',
        picked && 'outline-3 outline-(--w-ink) shadow-pencil-sm',
      )}
    >
      <Art name={name} className="aspect-[4/3]" />
      {picked && (
        <span className="absolute top-2 right-2 grid place-items-center size-7 rounded-full bg-(--w-ink) text-xs text-(--w-cream)">
          <FontAwesomeIcon icon={faCheck} />
        </span>
      )}
    </span>
    <span
      className={cn(
        'px-1 leading-tight',
        picked ? 'text-(--w-deep)' : 'text-(--w-soft)',
      )}
    >
      {artName(name)}
    </span>
  </button>
);

/** A group in the URL: ?sheet=group-holidays */
const GROUP_SHEET = 'group-';

/** All of one group's drawings, in a drawer over the page. Picking one closes it. */
const GroupDrawer: FC<{
  category: ArtCategory;
  current: string | null;
  busy: boolean;
  /** Taken away from outside (the back button): it slides away */
  gone: boolean;
  onClose: () => void;
  onPick: (art: string, done: () => void) => void;
}> = ({ category, current, busy, gone, onClose, onPick }) => {
  const [picked, setPicked] = useState(false);
  return (
    <Drawer
      title={category.title}
      sub={`${category.art.length} backgrounds`}
      onClose={onClose}
      done={picked || gone}
    >
      <div className="grid grid-cols-2 gap-x-3 gap-y-4">
        {category.art.map((name) => (
          <Choice
            key={name}
            name={name}
            picked={name === current}
            busy={busy}
            onPick={() => onPick(name, () => setPicked(true))}
          />
        ))}
      </div>
    </Drawer>
  );
};

export const BackgroundPicker: FC<{
  list: WishList;
  /** In the settings page's panel, beside its tabs, rather than a page of its own */
  embedded?: boolean;
}> = ({ list, embedded }) => {
  // The group open in its drawer is ?sheet=group-<id>: back closes it
  const drawer = useSheetParam((sheet) => sheet.startsWith(GROUP_SHEET));
  const toPreview = useRef(false);
  const note = useNote();
  const saveArt = useSaveArt(list.id);
  // A picture of its own would hide the drawing picked, so picking one takes it away
  const saveCover = useSaveCover(list.id);
  // While it saves, the one tapped shows as picked already
  const pending = saveArt.isPending ? saveArt.variables : undefined;
  const chosen = pending ?? list.art;
  const current = listArtName({ ...list, art: chosen });
  // What its words pick, and the word that picked it
  const match = autoArtMatch(list);
  const auto = !chosen || artSrc(chosen) === null || chosen === match?.art;
  const category = ART_CATEGORIES.find(
    (c) => GROUP_SHEET + c.id === drawer.shown,
  );

  /** Wears it, then calls done (to close the drawer) once it's saved */
  const pick = (picked: string, done?: () => void) => {
    // Picking the automatch is the same as leaving it to the words
    const art = picked === match?.art ? '' : picked;
    if (art === list.art) return done?.();
    saveArt.mutate(art, {
      onSuccess: () => {
        // Once the drawer's away, up to the preview to see it on
        toPreview.current = true;
        done?.();
        if (list.cover) saveCover.mutate({ remove: true });
        mark('setting:background');
        sound.saved();
        note(`wearing ${artName(art || (match?.art ?? 'default'))}`);
      },
    });
  };

  return (
    <div
      className={cn(
        'flex flex-col gap-7 w-full',
        embedded ? 'min-w-0' : 'wish-page max-w-3xl pb-10',
      )}
    >
      {embedded ? (
        <h2 className="text-[1.9rem] leading-[1.1] text-(--w-deep)">
          background
        </h2>
      ) : (
        <h1 className="text-[2.4rem] leading-[1.05] text-(--w-deep)">
          background
        </h1>
      )}

      <Current
        list={list}
        art={current}
        tag={
          auto || !match ? (
            <span className={cn(TAG, 'bg-(--w-chip) text-(--w-soft)')}>
              <FontAwesomeIcon icon={faWandMagicSparkles} className="text-xs" />
              {matchedOn(match?.word ?? null)}
            </span>
          ) : (
            <button
              type="button"
              disabled={saveArt.isPending}
              onClick={() => pick('')}
              className={cn(
                TAG,
                'wish-press bg-(--w-card) text-(--w-deep) cursor-pointer hover:bg-(--w-banner)',
              )}
            >
              <FontAwesomeIcon icon={faRotateLeft} className="text-xs" />
              swap to the automatch, {artName(match.art)}
            </button>
          )
        }
      />
      {saveArt.isError && <Message error>{saveArt.error.message}</Message>}

      <section className="flex flex-col gap-4">
        <h2 className="text-2xl leading-tight">pick a new one</h2>
        <div className="stagger grid grid-cols-2 gap-2.5 sm:gap-3">
          {ART_CATEGORIES.map((c) => (
            <Board
              key={c.id}
              category={c}
              current={current}
              onOpen={() => drawer.open(GROUP_SHEET + c.id)}
            />
          ))}
        </div>
      </section>

      {category && (
        <GroupDrawer
          key={category.id}
          category={category}
          current={current}
          busy={saveArt.isPending}
          gone={drawer.gone}
          onClose={() => {
            drawer.closed();
            if (!toPreview.current) return;
            toPreview.current = false;
            // After the drawer gives the page its scrolling back
            requestAnimationFrame(() =>
              window.scrollTo({ top: 0, behavior: 'smooth' }),
            );
          }}
          onPick={pick}
        />
      )}
    </div>
  );
};

const BackgroundPage = () => {
  const { id } = route.useParams();
  const list = useList(id);
  const navigate = useNavigate();
  const wide = useWide();
  // A wide screen picks it in the settings page's own tab
  useEffect(() => {
    if (wide)
      void navigate({
        to: '/wish/$id/settings',
        params: { id },
        search: { sheet: 'setting-background' },
        replace: true,
      });
  }, [wide, id, navigate]);
  if (wide) return <Loading />;
  if (list.isPending) return <Loading />;
  if (list.isError) return <Message error>{list.error.message}</Message>;
  if (list.data.role !== 'admin')
    return <Message>only the people running this list can change it.</Message>;
  return <BackgroundPicker list={list.data} />;
};

export default BackgroundPage;
