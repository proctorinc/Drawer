import { useEffect, useRef, useState } from 'react';
import { getRouteApi, useNavigate } from '@tanstack/react-router';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faCheck } from '@fortawesome/free-solid-svg-icons';
import { useChangeList, useList, useSaveArt, useSaveCover } from './api';
import { artSrc, autoArtMatch, listArtName } from './covers/art';
import { ART_CATEGORIES, artName } from './covers/categories';
import { TitleFields, detailsDone, draftChanges, listDraft } from './steps';
import { useWishBack } from './back';
import {
  Button,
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
import type { Draft } from './steps';
import type { WishList } from './types';
import type { FC } from 'react';
import useAuth from '@/auth/hooks/useAuth';
import { cn } from '@/utils';

// A list's name, description and drawn background: the one it wears up top, the fields,
// then the backgrounds' groups as boards of a few each (holidays, seasons, places…). A
// board opens a drawer of its group, and tapping one picks it. On a phone it's a page of
// its own; on a wide screen it sits in the settings page's name & background tab.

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

/** The background the list wears, big, with its name over the faded bottom */
const Current: FC<{ list: WishList; art: string | null }> = ({ list, art }) => (
  <div className="relative h-56 sm:h-72 rounded-3xl overflow-hidden">
    {art && <Art name={art} className="absolute inset-0" />}
    <div className="absolute inset-0 bg-linear-to-b from-transparent from-45% to-(--w-page)" />
    <span className="absolute inset-x-4 bottom-3 text-[1.7rem] leading-[1.05] text-(--w-deep) truncate">
      <ListTitle list={list} />
    </span>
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
            className="grid place-items-center shrink-0 size-6 sm:size-7 rounded-full bg-(--w-rose) text-xs text-white"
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
  onPick: () => void;
}> = ({ name, picked, onPick }) => (
  <button
    type="button"
    aria-pressed={picked}
    onClick={onPick}
    className="wish-press flex flex-col gap-1.5 text-left cursor-pointer"
  >
    <span
      className={cn(
        'relative block rounded-2xl overflow-hidden outline-offset-2',
        picked && 'outline-3 outline-(--w-rose) shadow-pencil-sm',
      )}
    >
      <Art name={name} className="aspect-[4/3]" />
      {picked && (
        <span className="absolute top-2 right-2 grid place-items-center size-7 rounded-full bg-(--w-rose) text-xs text-white">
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
  /** Taken away from outside (the back button): it slides away */
  gone: boolean;
  onClose: () => void;
  onPick: (art: string, done: () => void) => void;
}> = ({ category, current, gone, onClose, onPick }) => {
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
            onPick={() => onPick(name, () => setPicked(true))}
          />
        ))}
      </div>
    </Drawer>
  );
};

/**
 * A list's name, description and drawn background, changed together: the background it
 * wears up top with the name over it as you type, the fields, then the groups to pick a
 * new one from. Nothing changes until you save.
 */
export const NameAndBackground: FC<{
  list: WishList;
  /** In the settings page's panel, beside its tabs, rather than a page of its own */
  embedded?: boolean;
  /** Whether it has unsaved changes, so the settings page can ask before switching tabs */
  onDirty?: (dirty: boolean) => void;
}> = ({ list, embedded, onDirty }) => {
  // The group open in its drawer is ?sheet=group-<id>: back closes it
  const drawer = useSheetParam((sheet) => sheet.startsWith(GROUP_SHEET));
  const toPreview = useRef(false);
  const note = useNote();
  const back = useWishBack();
  const myId = useAuth().user?.id ?? '';
  const changeList = useChangeList(list.id);
  const saveArt = useSaveArt(list.id);
  // A picture of its own would hide the drawing picked, so picking one takes it away
  const saveCover = useSaveCover(list.id);
  const [draft, setDraft] = useState<Draft>(() => listDraft(list, myId));
  // The drawing picked, or '' to leave it to the list's words
  const [art, setArt] = useState(list.art);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const change = (changes: Partial<Draft>) =>
    setDraft((d) => ({ ...d, ...changes }));

  // The list as it'd be: its words pick the drawing when none's picked
  const words = {
    ...list,
    title: draft.title,
    description: draft.description,
  };
  const match = autoArtMatch(words);
  const current = listArtName({ ...words, art });
  const category = ART_CATEGORIES.find(
    (c) => GROUP_SHEET + c.id === drawer.shown,
  );

  const savedDraft = listDraft(list, myId);
  const wordsChanged =
    draft.title !== savedDraft.title ||
    draft.description !== savedDraft.description;
  const artChanged = art !== (list.art);
  const dirty = wordsChanged || artChanged;
  const valid = detailsDone(draft);
  const unsaved = dirty && !saving;
  useEffect(() => onDirty?.(unsaved), [unsaved, onDirty]);
  useEffect(() => () => onDirty?.(false), [onDirty]);

  /** Picking the automatch is the same as leaving it to the words */
  const pick = (picked: string) => {
    setArt(picked === match?.art ? '' : picked);
    toPreview.current = true;
  };

  const undo = () => {
    setDraft(savedDraft);
    setArt(list.art);
    setError(null);
  };

  const save = async () => {
    if (!valid || !dirty || saving) return;
    setSaving(true);
    setError(null);
    try {
      if (wordsChanged) await changeList.mutateAsync(draftChanges(draft, myId));
      if (artChanged) {
        await saveArt.mutateAsync(art);
        if (list.cover) await saveCover.mutateAsync({ remove: true });
      }
      mark('setting:title');
      sound.saved();
      note('saved');
      if (!embedded) back?.();
    } catch (e) {
      setError(e instanceof Error ? e.message : "couldn't save that");
    } finally {
      setSaving(false);
    }
  };

  const buttons = (
    <>
      <Button
        variant="soft"
        className={cn(!embedded && 'flex-1')}
        disabled={!dirty || saving}
        onClick={undo}
      >
        undo changes
      </Button>
      <Button
        className={cn(!embedded && 'flex-1')}
        disabled={!valid || !dirty || saving}
        busy={saving}
        onClick={() => void save()}
      >
        {saving ? 'saving…' : 'save'}
      </Button>
    </>
  );

  return (
    <div
      className={cn(
        'flex flex-col gap-7 w-full',
        embedded ? 'min-w-0' : 'wish-page max-w-3xl',
      )}
    >
      {embedded ? (
        <h2 className="text-[1.9rem] leading-[1.1] text-(--w-deep)">
          name & background
        </h2>
      ) : (
        <h1 className="text-[2.4rem] leading-[1.05] text-(--w-deep)">
          name & background
        </h1>
      )}

      <Current list={words} art={current} />

      <form
        className="flex flex-col gap-5"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <TitleFields draft={draft} change={change} autoFocus={false} />
      </form>

      <section className="flex flex-col gap-4">
        <h2 className="text-2xl leading-tight">pick a background</h2>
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

      {error && <Message error>{error}</Message>}

      {embedded ? (
        <div className="flex gap-2 justify-end">{buttons}</div>
      ) : (
        // On a phone the page runs long: saving stays in reach at the bottom
        <div className="sticky bottom-0 z-10 flex gap-2 -mx-4 px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] bg-(--w-page)">
          {buttons}
        </div>
      )}

      {category && (
        <GroupDrawer
          key={category.id}
          category={category}
          current={current}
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
          onPick={(name, done) => {
            pick(name);
            done();
          }}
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
        search: { sheet: 'setting-title' },
        replace: true,
      });
  }, [wide, id, navigate]);
  if (wide) return <Loading />;
  if (list.isPending) return <Loading />;
  if (list.isError) return <Message error>{list.error.message}</Message>;
  if (list.data.role !== 'admin')
    return <Message>only the people running this list can change it.</Message>;
  return <NameAndBackground list={list.data} />;
};

export default BackgroundPage;
