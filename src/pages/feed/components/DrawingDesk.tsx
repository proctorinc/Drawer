import { useLayoutEffect, useRef, useState } from 'react';
import { Link } from '@tanstack/react-router';
import { CountDownTimer } from '../../../daily/CountdownTimer';
import { PromptTitle } from './PromptTitle';
import { useLeaveGuard } from './useLeaveGuard';
import type { ToOptions } from '@tanstack/react-router';
import type { FC, ReactNode } from 'react';
import type { DailyPrompt, User } from '@/api/Api';
import type { PinchZoomHandle } from '@/drawing/usePinchZoom';
import type { Unfinished } from '@/drawing/ink';
import { JudgeIntroReplayButton } from '@/ai/JudgeIntro';
import { TodaysJudgeChip, useTodaysJudge } from '@/ai/TodaysJudge';
import Button from '@/components/Button';
import { useConfirm } from '@/components/Confirm';
import { useFullscreenPage } from '@/components/AppShell';
import {
  ArrowLeftIcon,
  ClockIcon,
  PinIcon,
  TrophyIcon,
} from '@/components/icons';
import { CanvasSettingsButton } from '@/drawing/CanvasSettings';
import { useDrawing } from '@/drawing/DrawingContext';
import { Toolbar } from '@/drawing/Toolbar';
import { pencilsFor } from '@/drawing/pencils';
import { DrawingTipsButton } from '@/drawing/tips/DrawingTipsButton';
import ZoomableCanvas from '@/drawing/ZoomableCanvas';
import useUser from '@/auth/hooks/useUser';
import { TreeIcon } from '@/events/christmas/Decorations';
import { useChristmas } from '@/events/useChristmas';
import { UnfinishedDoodleButton } from '@/daily/UnfinishedDoodleButton';
import { stickerDraftKey } from '@/daily/drafts';
import { SideBadge } from '@/daily/sides';
import { StickerProvider, useStickers } from '@/stickers/StickerContext';
import { STICKERS } from '@/stickers/stickers';
import { useStickerDemo } from '@/stickers/stickerDemo';
import { StickerLayer } from '@/stickers/StickerLayer';
import { AddStickerButton, StickerControls } from '@/stickers/StickerControls';
import { UserProfileIcon } from '@/pages/profile/components/profile-icons/UserProfileIcon';
import { cn } from '@/utils';

const UNFINISHED_MESSAGES: Record<Unfinished, string> = {
  'barely-drawn': "there's barely anything on your page yet",
  'unused-pencil': "you haven't used every pencil yet",
};

/** A drawing on its way to the wall, from where its canvas sat */
export type Pinning = { imageUrl: string; from: DOMRect };

/**
 * From most room to least, the first one that fits wins:
 * - roomy: the full toolbar, a big pin button and the judge's criteria, with
 *   room to spare under a full-width canvas
 * - snug: roomy, with the blank space above the prompt squeezed out, as long
 *   as the canvas still takes the whole width
 * - compact (short, wide screens like an iPhone mini in Safari): snug, but
 *   the tools and the pin share one row and the judge is a single line, so
 *   the canvas can still take the whole width
 * - minimal: the pin moves up to a small button in the header
 * - tiny, the last resort (landscape phones, split screens, a busy day on a
 *   small phone): a smaller prompt and a canvas as small as it has to be. If
 *   even that won't fit, the column scrolls rather than cut anything off.
 */
type Fit = 'roomy' | 'snug' | 'compact' | 'minimal' | 'tiny';
const FITS: Array<Fit> = ['roomy', 'snug', 'compact', 'minimal', 'tiny'];

// Space between the pieces of the desk, in px
const GAP: Record<Fit, number> = {
  roomy: 12,
  snug: 12,
  compact: 6,
  minimal: 6,
  tiny: 4,
};
// The blank space above the prompt: over the header, and between it and the column
const SQUEEZED_TOP = 'gap-1 pt-[max(6px,env(safe-area-inset-top))]';
const DESK_SPACING: Record<Fit, string> = {
  roomy: 'gap-3 pt-[max(14px,env(safe-area-inset-top))]',
  snug: SQUEEZED_TOP,
  compact: SQUEEZED_TOP,
  minimal: SQUEEZED_TOP,
  tiny: SQUEEZED_TOP,
};
// Until a layout's been on screen, how much room it takes next to the others.
// On the low side, so a roomier layout gets tried (and measured) rather than
// passed over for good.
const GUESS: Record<Fit, number> = {
  roomy: 1.35,
  snug: 1.15,
  compact: 0.9,
  minimal: 0.75,
  tiny: 0.6,
};
// Bigger than this and it's just a big empty square on a tablet
const MAX_CANVAS = 420;
// Smaller than this and it's worth giving up some of the desk first
const MIN_CANVAS = 160;
// Only on the last resort: a tiny canvas beats tools you can't reach
const TINY_CANVAS = 80;
// Roomy only with this much to spare under a full-width canvas, so the pin is
// never close to the bottom edge with blank space still up top
const ROOMY_SPARE = 24;

/** Who came up with the prompt, or nobody, and how long is left to draw it */
const DeskByline: FC<{ createdBy: User | null; fit: Fit }> = ({
  createdBy,
  fit,
}) => {
  const me = useUser();
  const timeLeft = (
    <span className="flex items-center gap-1 text-sm leading-none text-pencil whitespace-nowrap">
      <ClockIcon size={13} />
      <CountDownTimer format="short" /> left
    </span>
  );

  if (!createdBy) return timeLeft;

  const isMe = createdBy.id === me.id;
  const linkProps = isMe
    ? ({ to: '/draw/profile/me' } as const)
    : ({
        to: '/draw/profile/$userId',
        params: { userId: createdBy.id },
      } as const);

  return (
    <div className="flex items-center gap-2.5 min-w-0">
      <Link {...linkProps} aria-label={`Prompt by ${createdBy.username}`}>
        {/* The link does the navigating, so the avatar's own click is a no-op */}
        <UserProfileIcon
          user={createdBy}
          size={fit === 'roomy' ? 'lg' : 'sm'}
          showLevel={false}
          onClick={() => {}}
        />
      </Link>
      <span className="flex flex-col gap-1 min-w-0">
        <Link
          {...linkProps}
          className="flex items-baseline gap-1.5 min-w-0 hover:underline"
        >
          <span className="text-sm leading-none text-pencil whitespace-nowrap">
            prompt by
          </span>
          <span className="font-accent font-bold text-xl leading-none truncate">
            {isMe ? 'you!' : createdBy.username}
          </span>
        </Link>
        {timeLeft}
      </span>
    </div>
  );
};

/** A prompt that isn't today's (finishing late, or a redo) */
export type PastDesk = {
  title: string;
  /** Under the title: how long is left, or which day it was */
  detail: ReactNode;
  /** Where the back button goes */
  backTo: ToOptions;
};

/** Drawing an earlier prompt: the way back, and what it is */
const PastByline: FC<PastDesk> = ({ title, detail, backTo }) => (
  <div className="flex items-center gap-2.5 min-w-0">
    <Link
      {...backTo}
      aria-label="Back"
      className="press flex flex-none items-center justify-center size-10 bg-white border-2 border-ink rounded-sketch-alt shadow-pencil-sm hover:-rotate-6"
    >
      <ArrowLeftIcon size={20} />
    </Link>
    <span className="flex flex-col gap-1 min-w-0">
      <span className="font-accent font-bold text-xl leading-none truncate">
        {title}
      </span>
      <span className="flex items-center gap-1 text-sm leading-none text-pencil whitespace-nowrap">
        {detail}
      </span>
    </span>
  </div>
);

/**
 * Your own corners of the app; everyone else's drawings wait until you've
 * drawn. A pin up here takes the trophies' spot, which can wait until then.
 */
const DeskLinks: FC<{ tips: ReactNode; pin?: ReactNode }> = ({ tips, pin }) => {
  const user = useUser();
  const christmas = useChristmas();

  return (
    <nav aria-label="Main" className="flex flex-none items-center gap-2">
      {tips}
      <CanvasSettingsButton />
      {pin ?? (
        <Link
          // During Doodlemas the trophies page steps aside for the event's
          {...(christmas
            ? { to: '/draw/event/$slug', params: { slug: christmas.slug } }
            : { to: '/draw/trophies' })}
          aria-label={christmas ? christmas.name : 'Trophies'}
          className="press flex items-center justify-center size-10 bg-white border-2 border-ink rounded-sketch-alt shadow-pencil-sm hover:-rotate-6"
        >
          {christmas ? (
            <TreeIcon size={22} className="text-ink" />
          ) : (
            <TrophyIcon size={22} />
          )}
        </Link>
      )}
      <UserProfileIcon user={user} size="sm" />
    </nav>
  );
};

/**
 * Sizes the canvas to the room left once everything else on the desk is in
 * place, and picks the layout that leaves it the most. The canvas sits in a
 * column with the title right above it, so the two never drift apart.
 */
function useDeskFit() {
  const mainRef = useRef<HTMLElement>(null);
  const areaRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const [fit, setFit] = useState<Fit>('roomy');
  const [size, setSize] = useState(0);
  const sizeRef = useRef(0);
  sizeRef.current = size;
  // What everything on the desk but the canvas needs in each layout, from the
  // last time it was on screen at this width (a guess until then)
  const chrome = useRef<Partial<Record<Fit, number>>>({});
  const chromeWidth = useRef(0);
  // The shortest the desk has been at this width. A browser's toolbars
  // sliding away mid-drawing make the desk taller; acting on that swapped the
  // layout back and forth as they came and went, so the extra room goes unused.
  const shortest = useRef(Infinity);
  const fitRef = useRef(fit);
  fitRef.current = fit;

  useLayoutEffect(() => {
    const main = mainRef.current;
    const area = areaRef.current;
    const content = contentRef.current;
    if (!main || !area || !content) return;

    const measure = () => {
      // Text and tools wrap differently at another width (a phone turned on
      // its side), so what each layout needed no longer holds. The desk's
      // width, not the column's: a scrollbar there mustn't count.
      const deskWidth = main.clientWidth;
      if (deskWidth !== chromeWidth.current) {
        chromeWidth.current = deskWidth;
        chrome.current = {};
        shortest.current = Infinity;
      }
      // The frame's 2px border goes around the canvas
      const width = Math.min(content.clientWidth - 4, MAX_CANVAS);
      // Fractional heights, so rounding never pushes the bottom off by a pixel
      const actualHeight = main.getBoundingClientRect().height;
      shortest.current = Math.min(shortest.current, actualHeight);
      const grown = actualHeight - shortest.current;
      const deskHeight = shortest.current;
      const height = area.getBoundingClientRect().height - grown;
      const current = fitRef.current;
      // Everything in the column except the canvas
      const extra = content.getBoundingClientRect().height - sizeRef.current;
      // The header above the column changes with the layout too, so each
      // layout is judged against the whole desk, which doesn't. Judging by
      // the column alone flip-flopped forever when only one layout fit.
      const seen = deskHeight - height + extra;
      chrome.current[current] = seen;

      const room = (layout: Fit) =>
        deskHeight -
        (chrome.current[layout] ?? (seen * GUESS[layout]) / GUESS[current]);
      const needs: Record<Fit, number> = {
        roomy: width + ROOMY_SPARE,
        snug: width,
        compact: MIN_CANVAS,
        minimal: MIN_CANVAS,
        tiny: MIN_CANVAS,
      };
      const fits = (layout: Fit) => room(layout) >= needs[layout];
      const next = FITS.find(fits) ?? 'tiny';
      if (next !== current) {
        setFit(next);
        return;
      }
      const smallest = current === 'tiny' ? TINY_CANVAS : MIN_CANVAS;
      setSize(Math.max(smallest, Math.floor(Math.min(width, height - extra))));
    };

    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(area);
    observer.observe(content);
    return () => observer.disconnect();
  }, [fit]);

  return { mainRef, areaRef, contentRef, fit, size };
}

type DrawingDeskProps = {
  dailyPrompt: DailyPrompt;
  error: string | null;
  onSubmit: (png: Blob, canvas: HTMLCanvasElement | null) => void;
  /** Set while the drawing is being pinned: the tools fade while it animates */
  pinning: Pinning | null;
  /**
   * An earlier prompt (finished late, or a redo): today's judge doesn't
   * apply, and the header leads back
   */
  past?: PastDesk;
  /** Where the sticker's kept until pinning; the day's draft unless given (an admin preview) */
  stickerStorageKey?: string;
  /** On the outermost box: an admin preview sizes it to its frame instead of the screen */
  className?: string;
};

/** Nothing but the prompt and the canvas, sized to fit any screen without scrolling */
const DrawingDesk: FC<DrawingDeskProps> = (props) => (
  <StickerProvider
    sticker={props.dailyPrompt.sticker}
    storageKey={
      props.stickerStorageKey ?? stickerDraftKey(props.dailyPrompt.day)
    }
  >
    <Desk {...props} />
  </StickerProvider>
);

const Desk: FC<DrawingDeskProps> = ({
  dailyPrompt,
  error,
  onSubmit,
  pinning,
  past,
  className,
}) => {
  const christmas = useChristmas();
  const { data: todaysJudge } = useTodaysJudge();
  const judge = past ? undefined : todaysJudge;
  const { canvasRef, hasInk, whyUnfinished, getPng } = useDrawing();
  const stickers = useStickers();
  useStickerDemo(
    dailyPrompt.day.slice(0, 10),
    stickers.sticker,
    stickers.unused,
  );
  const confirm = useConfirm();
  const zoomRef = useRef<PinchZoomHandle>(null);
  // A pinch anywhere on the desk zooms the canvas, never the page
  const deskRef = useRef<HTMLDivElement>(null);
  const { mainRef, areaRef, contentRef, fit, size } = useDeskFit();
  const roomy = fit === 'roomy';
  const compact = !roomy && fit !== 'snug';
  const pinInHeader = fit === 'minimal' || fit === 'tiny';
  const tiny = fit === 'tiny';
  // Just the canvas: the shell's masthead and navbar step aside
  useFullscreenPage();
  // A stray swipe or back button shouldn't whisk the drawing away
  const leaveGuard = useLeaveGuard(hasInk && !pinning);

  const backgroundColor =
    dailyPrompt.colors.length === 4 ? dailyPrompt.colors[3] : undefined;
  const pencils = pencilsFor(dailyPrompt);
  const tips = <DrawingTipsButton pencils={pencils} paper={backgroundColor} />;
  // The pencils step aside (staying in hand) while the sticker's being edited
  const editingSticker = stickers.selected;

  async function handleSubmit() {
    // A stray tap on the button shouldn't pin an unfinished doodle for good
    const unfinished = whyUnfinished(pencils.map((pencil) => pencil.color));
    if (
      unfinished &&
      !(await confirm({
        title: christmas ? 'hang it already?' : 'pin it already?',
        message: `${UNFINISHED_MESSAGES[unfinished]}, and you can't change it once it's up.`,
        confirmLabel: christmas ? 'hang it anyway' : 'pin it anyway',
        cancelLabel: 'keep drawing',
      }))
    ) {
      return;
    }
    // The pin flies from where the canvas sits, so show all of it first
    zoomRef.current?.reset(false);
    stickers.deselect();
    const png = await getPng(backgroundColor, stickers.paintOver);
    onSubmit(png, canvasRef.current);
  }

  const pinIcon = christmas ? <TreeIcon /> : <PinIcon size={22} />;
  // The day's sticker has to be on the doodle before it can go up
  const stickerFirst =
    stickers.unused && stickers.sticker
      ? `use the ${STICKERS[stickers.sticker.kind].label} first`
      : undefined;
  const submit = (
    <Button
      className={cn(compact ? 'grow px-4 max-[359px]:px-3 text-xl' : 'w-full')}
      onClick={handleSubmit}
      disabled={!hasInk || !!stickerFirst}
    >
      {compact ? (
        <span className="max-[359px]:sr-only">
          {stickerFirst ?? (christmas ? 'hang it' : 'pin it')}
        </span>
      ) : (
        (stickerFirst ??
        (christmas ? 'hang it on the tree' : 'pin it to the wall'))
      )}
      {pinIcon}
    </Button>
  );
  // The last resort: small enough to sit with the header's buttons
  const headerPin = pinInHeader ? (
    <Button
      size="sm"
      disableLoad
      aria-label={
        stickerFirst ??
        (christmas ? 'hang it on the tree' : 'pin it to the wall')
      }
      title={stickerFirst}
      className="flex-none size-10 p-0 rounded-sketch-alt shadow-pencil-sm"
      onClick={handleSubmit}
      disabled={!hasInk || !!stickerFirst}
    >
      {pinIcon}
    </Button>
  ) : undefined;

  return (
    <div
      ref={deskRef}
      className={cn(
        // The height with the browser's toolbars showing, which doesn't change
        // as they slide in and out
        'flex justify-center h-svh overflow-hidden overscroll-none touch-none',
        className,
      )}
    >
      <main
        ref={mainRef}
        className={cn(
          'relative flex flex-col w-full max-w-md px-5 pb-[max(16px,env(safe-area-inset-bottom))] animate-rise transition-opacity duration-300',
          DESK_SPACING[fit],
          // The polaroid takes over from the canvas, so everything here fades
          pinning && 'opacity-0 pointer-events-none',
        )}
      >
        <header className="flex flex-none items-center justify-between gap-3 min-h-10">
          {past ? (
            <>
              <PastByline {...past} />
              <span className="flex flex-none items-center gap-2">
                {tips}
                <CanvasSettingsButton />
                {headerPin}
              </span>
            </>
          ) : (
            <>
              <DeskByline createdBy={dailyPrompt.createdBy} fit={fit} />
              <DeskLinks tips={tips} pin={headerPin} />
            </>
          )}
        </header>

        {/*
          Whatever height is left; the column inside sits in its middle when
          roomy, or at the top when room's short (and always if it overflows:
          auto margins never go negative), so no blank space sits over the
          prompt while the pin's pushed to the bottom. Only the last resort
          lets an overflowing column scroll.
        */}
        <div
          ref={areaRef}
          className={cn(
            'flex flex-col flex-1 min-h-0',
            // Out into the desk's side padding, so the edge of a scrolling
            // column never clips a shadow, a tilt or a picked pencil's ring
            tiny && '-mx-5 px-5 overflow-y-auto overscroll-contain touch-pan-y',
          )}
        >
          <div
            ref={contentRef}
            className={cn(
              'flex flex-col',
              roomy ? 'my-auto' : 'mb-auto',
              tiny && 'py-1.5',
            )}
            style={{ gap: GAP[fit] }}
          >
            <div className={cn('flex flex-col', roomy ? 'gap-2' : 'gap-1')}>
              {!past && (
                // Squeezed, the two share a row: the unfinished one truncates.
                // Redos wait for the feed, once today's is drawn.
                <div
                  className={cn(
                    'flex gap-2 empty:hidden',
                    roomy ? 'flex-col items-start' : 'items-center',
                  )}
                >
                  <SideBadge dailyPrompt={dailyPrompt} className="min-w-0" />
                  <UnfinishedDoodleButton className="min-w-0" />
                </div>
              )}
              {!past && dailyPrompt.sides && !dailyPrompt.side ? (
                // Your prompt depends on your side, which you pick in his intro
                <p className="flex items-center gap-3 font-accent font-bold text-[28px] leading-[0.95]">
                  <JudgeIntroReplayButton />
                  the grinch wants a word before you draw
                </p>
              ) : (
                <PromptTitle
                  prompt={dailyPrompt.prompt}
                  colors={dailyPrompt.colors}
                  className={cn(
                    compact &&
                      !tiny &&
                      'text-[clamp(24px,7.5vw,30px)] leading-[1]',
                    tiny && 'text-[clamp(18px,5.5vw,22px)] leading-[1.05]',
                  )}
                />
              )}
            </div>

            <ZoomableCanvas
              zoomRef={zoomRef}
              pinchAreaRef={deskRef}
              size={size}
              backgroundColor={backgroundColor}
              overlay={<StickerLayer />}
              // Hidden until it's been measured, so it never flashes the wrong size
              className={cn('self-center animate-drop', !size && 'invisible')}
            />

            {judge && (
              <div
                className={cn(
                  'flex gap-2',
                  compact ? 'items-center' : 'items-end',
                )}
              >
                <div className={cn('flex-1 min-w-0', !compact && 'h-[70px]')}>
                  <TodaysJudgeChip compact={compact} />
                </div>
                <JudgeIntroReplayButton className={cn(compact && 'size-9')} />
              </div>
            )}

            {compact ? (
              // The pin wraps under the tools when both won't fit (e.g. a
              // day with extra pencils), rather than sitting on top of them.
              // On a shared row the toolbar takes nearly all the spare room;
              // a wrapped pin grows to the full width.
              <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                <Toolbar
                  pencils={pencils}
                  compact
                  extra={<AddStickerButton compact />}
                  className={cn(
                    'w-auto grow-[999]',
                    editingSticker && 'hidden',
                  )}
                />
                {editingSticker && (
                  <StickerControls compact className="w-auto grow-[999]" />
                )}
                {!pinInHeader && submit}
              </div>
            ) : (
              <>
                <Toolbar
                  pencils={pencils}
                  extra={<AddStickerButton />}
                  className={cn(editingSticker && 'hidden')}
                />
                {editingSticker && <StickerControls />}
                <div className="mt-1">{submit}</div>
              </>
            )}

            {error && <p className="text-center text-coral">{error}</p>}
          </div>
        </div>
      </main>
      {leaveGuard}
    </div>
  );
};

export default DrawingDesk;
