import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { faImage, faTrash } from '@fortawesome/free-solid-svg-icons';
import { coverSrc } from './api';
import { listArt } from './covers/art';
import { Button, FadeImg, Message } from './ui';
import type { WishList } from './types';
import type { FC } from 'react';
import { cn } from '@/utils';

// A list's cover: a drawn background (src/wish/covers, picked by what the list's for), or
// a picture of its own, behind the top bar and the list's name, fading from the page's own color at the bottom to
// a light veil at the top, so the name always lands on calm color.

/** How far down a drawn background its crop sits, in percent: near the top, by its sky */
const ART_Y = 20;

/**
 * Whether a list's runners may pick a picture of their own, in its settings. Off for now:
 * every list wears the drawn background its words pick. A list that already has its own
 * still shows it.
 */
export const CUSTOM_COVERS = false as boolean;

/** What a list wears behind its top: its own picture, or else its drawn background */
export const coverFor = (list: WishList) =>
  list.cover
    ? { src: coverSrc(list.cover), y: list.cover.y, drawn: false }
    : (() => {
        const src = listArt(list);
        return src ? { src, y: ART_Y, drawn: true } : null;
      })();

/**
 * How much of the page's color the top bar has over a cover, 0 (see-through) to 1, as a
 * CSS variable on the page (set by the list page as it scrolls): the bar, its buttons, the
 * mark and the phone's own bar all fade with it
 */
export const BAR_FILL = '--wish-bar-fill';

const barFill = () => {
  const fill = parseFloat(
    document.documentElement.style.getPropertyValue(BAR_FILL),
  );
  return Number.isNaN(fill) ? 1 : fill;
};

/** A color with the page's laid over it, as much as the bar has (fill) */
const underBar = (rgb: RGB, fill: number): RGB =>
  [0, 1, 2].map((c) => rgb[c] * (1 - fill) + PAGE[c] * fill) as RGB;

/** Where a page puts its cover: the top of the whole window, behind everything */
export const COVER_SLOT = 'wish-cover';

/** The fade over a cover, from the page's color at the bottom to a veil at the top */
/**
 * The fade over a cover. A photo gets a light veil all over, so a busy picture stays calm;
 * a drawn background fades into the page itself, so it only needs its bottom edge eased.
 */
const Fade: FC<{ drawn?: boolean }> = ({ drawn }) => (
  <div
    className={cn('wish-cover-fade absolute inset-0', drawn && 'is-drawn')}
  />
);

// ---- light or dark over the picture ----

type RGB = [number, number, number];

const PAGE: RGB = [0xef, 0xd9, 0xcf]; // --w-page
const LIGHT: RGB = [0xf7, 0xf2, 0xeb]; // --w-cream
const DARK: RGB = [0x2b, 0x25, 0x20]; // --w-ink

/** Eased in and out, 0 to 1: the curve the fade's steps in styles.css follow */
const smooth = (u: number) => {
  const c = Math.min(1, Math.max(0, u));
  return c * c * (3 - 2 * c);
};

/**
 * How much of the page's color lies over the picture, top (0) to bottom (1) of the cover:
 * the same as .wish-cover-fade in styles.css
 */
const fadeAt = (t: number, drawn: boolean) =>
  drawn ? smooth((t - 0.65) / 0.29) : 0.15 + 0.85 * smooth(t / 0.86);

/**
 * How tall the veil's eased start is above the fade, over a cover that stays put (px):
 * .wish-cover-fade-tail
 */
const FADE_TAIL = 128;

const luminance = (rgb: RGB) => {
  const [r, g, b] = rgb.map((c) => {
    const v = c / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

const contrast = (a: RGB, b: RGB) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

/** The widest a cover is read at to judge its colors: plenty for an average */
const SAMPLE_SIDE = 240;

/** A picture's pixels, small, or null when the browser won't let them be read */
const readPixels = (img: HTMLImageElement) => {
  try {
    const scale = Math.min(1, SAMPLE_SIDE / img.naturalWidth);
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
    const context = canvas.getContext('2d', { willReadFrequently: true });
    if (!context) return null;
    context.drawImage(img, 0, 0, canvas.width, canvas.height);
    return context.getImageData(0, 0, canvas.width, canvas.height);
  } catch {
    return null;
  }
};

/** How far a color may sit from the page's and still read as it (RGB distance) */
const CALM_NEAR = 45;

/**
 * Whether the top of a picture, where the top bar sits over it, is close enough to the
 * page's own color that the bar keeps its usual look (circled buttons, the mark in color)
 * instead of going see-through and one color: like the default drawn background, a soft
 * sky of the page's own pinks. Its top quarter, on average near the page and with hardly
 * any of it far off.
 */
export const isCalm = (pixels: ImageData, drawn: boolean) => {
  const rows = Math.max(
    1,
    Math.round(pixels.height * (drawn ? ART_CROP : 1) * 0.25),
  );
  const { data, width } = pixels;
  let total = 0;
  let far = 0;
  const count = rows * width;
  for (let i = 0; i < count * 4; i += 4) {
    const off = Math.hypot(
      data[i] - PAGE[0],
      data[i + 1] - PAGE[1],
      data[i + 2] - PAGE[2],
    );
    total += off;
    if (off > CALM_NEAR) far++;
  }
  return total / count < CALM_NEAR * 0.85 && far / count < 0.1;
};

/**
 * How much of a drawn background's height shows: its scene and the top of its ground,
 * without the empty band where it fades into the page (src/wish/covers/art)
 */
const ART_CROP = 0.74;

/** Where a picture sits in a cover, scaled to fill it: its scale and top-left corner */
type Fit = { scale: number; left: number; top: number };

/**
 * How a picture (width × height) fills a cover (w × h). A photo is cropped to cover it at
 * its y (0 top, 100 bottom); a drawn background is cropped to its scene, the same off the
 * top as off the bottom when the cover can't show all of it.
 */
const fitPicture = (
  w: number,
  h: number,
  width: number,
  height: number,
  y: number,
  drawn: boolean,
): Fit => {
  const crop = drawn ? ART_CROP : 1;
  const scale = Math.max(w / width, h / (height * crop));
  return {
    scale,
    left: (w - width * scale) / 2,
    top: drawn
      ? (h - height * crop * scale) / 2
      : (h - height * scale) * (y / 100),
  };
};

/**
 * The color seen at a point on screen over a cover (box): the picture as it's cropped to
 * fill it, under the fade
 */
const seenOver =
  (
    pixels: ImageData,
    box: DOMRect,
    y: number,
    drawn: boolean,
    /** Where the fade is, when it scrolls apart from the picture (FIXED_COVER) */
    fadeBox: DOMRect = box,
  ) =>
  (x: number, top: number): RGB => {
    // Below the fade it's all the page's color; above it (a fade scrolled apart from
    // the picture) the bare picture, under the photo's veil easing in
    const t = (top - fadeBox.top) / fadeBox.height;
    if (t > 1 || (t < 0 && fadeBox === box)) return PAGE;
    const fit = fitPicture(
      box.width,
      box.height,
      pixels.width,
      pixels.height,
      y,
      drawn,
    );
    const px = Math.floor((x - box.left - fit.left) / fit.scale);
    const py = Math.floor((top - box.top - fit.top) / fit.scale);
    const i =
      (Math.min(pixels.height - 1, Math.max(0, py)) * pixels.width +
        Math.min(pixels.width - 1, Math.max(0, px))) *
      4;
    const veil =
      t >= 0
        ? fadeAt(t, drawn)
        : drawn
          ? 0
          : 0.15 * smooth(1 - (fadeBox.top - top) / FADE_TAIL);
    return [0, 1, 2].map(
      (c) => pixels.data[i + c] * (1 - veil) + PAGE[c] * veil,
    ) as RGB;
  };

/**
 * Reads what's behind each piece of the top bar (the back button, the mark, the page's
 * buttons) and marks each data-behind="dark" or "light", so it can turn light or dark
 * against the picture there. Kept up to date as the page scrolls and resizes.
 */
const useToneBehindBar = (
  cover: HTMLDivElement | null,
  pixels: ImageData | null,
  y: number,
  drawn: boolean,
  fade: HTMLDivElement | null,
) => {
  useEffect(() => {
    const bar = document.querySelector<HTMLElement>('.wish-bar header');
    // A picture that can't be read: everything stays its usual dark
    if (!cover || !pixels || !bar) return;

    const pieces = () =>
      Array.from(
        bar.querySelectorAll<HTMLElement>(
          ':scope > button, :scope > a, #wish-header-actions > *',
        ),
      );

    let frame = 0;
    const update = () => {
      frame = 0;
      const box = cover.getBoundingClientRect();
      const seenAt = seenOver(
        pixels,
        box,
        y,
        drawn,
        fade?.getBoundingClientRect() ?? box,
      );
      for (const piece of pieces()) {
        const r = piece.getBoundingClientRect();
        // An even grid over the piece, averaged
        const sum: RGB = [0, 0, 0];
        const steps = 5;
        for (let i = 0; i < steps; i++)
          for (let j = 0; j < steps; j++) {
            const seen = seenAt(
              r.left + ((i + 0.5) / steps) * r.width,
              r.top + ((j + 0.5) / steps) * r.height,
            );
            for (let c = 0; c < 3; c++) sum[c] += seen[c] / steps ** 2;
          }
        // Under however much of the bar's own color it has now
        const behind = underBar(sum, barFill());
        piece.dataset.behind =
          contrast(LIGHT, behind) > contrast(DARK, behind) ? 'dark' : 'light';
      }
    };
    const soon = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    update();
    window.addEventListener('scroll', soon, { passive: true });
    window.addEventListener('resize', soon);
    // A page's buttons come and go (a question to answer)
    const watch = new MutationObserver(soon);
    watch.observe(bar, { childList: true, subtree: true });
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', soon);
      window.removeEventListener('resize', soon);
      watch.disconnect();
      for (const piece of pieces()) delete piece.dataset.behind;
    };
  }, [cover, pixels, y, drawn, fade]);
};

const hex = (rgb: RGB) =>
  '#' + rgb.map((c) => Math.round(c).toString(16).padStart(2, '0')).join('');

/**
 * The phone's own bar (behind its clock, and the browser's toolbar) takes the color of the
 * picture at the top of the window, so it runs on from the cover instead of clashing with
 * it, fading to the page's color as the top bar fills in
 */
const useToolbarColor = (
  cover: HTMLDivElement | null,
  pixels: ImageData | null,
  y: number,
  drawn: boolean,
  fade: HTMLDivElement | null,
) => {
  useEffect(() => {
    const meta = document.querySelector('meta[name="theme-color"]');
    if (!cover || !pixels || !meta) return;
    const before = meta.getAttribute('content');
    let frame = 0;
    const update = () => {
      frame = 0;
      // The picture along the very top of the window, averaged across it
      const box = cover.getBoundingClientRect();
      const seenAt = seenOver(
        pixels,
        box,
        y,
        drawn,
        fade?.getBoundingClientRect() ?? box,
      );
      const sum: RGB = [0, 0, 0];
      const samples = 24;
      for (let i = 0; i < samples; i++) {
        const seen = seenAt(box.left + ((i + 0.5) / samples) * box.width, 1);
        for (let c = 0; c < 3; c++) sum[c] += seen[c] / samples;
      }
      meta.setAttribute('content', hex(underBar(sum, barFill())));
    };
    const soon = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    update();
    window.addEventListener('scroll', soon, { passive: true });
    window.addEventListener('resize', soon);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', soon);
      window.removeEventListener('resize', soon);
      if (before) meta.setAttribute('content', before);
    };
  }, [cover, pixels, y, drawn, fade]);
};

/**
 * Whether a cover stays put at the top of the window while the list scrolls up over it,
 * while its fade scrolls up with the list, instead of all of it scrolling away with the
 * page. The top bar then stays see-through till the list's name is up under it.
 */
export const FIXED_COVER = true as boolean;

/** Which covers, by link, are near the page's color (isCalm), once they've been read */
const calmCovers = new Map<string, boolean>();

/** How far the list's name reaches up onto the bottom of its cover, in px */
const TITLE_OVERLAP = 64;

/**
 * The list's cover, put up behind the top of the page. Once the list's header has
 * scrolled up under the top bar (past), the bar takes its own color back.
 */
export const ListCover: FC<{
  src: string;
  y: number;
  /** One of the drawn backgrounds, not a photo */
  drawn: boolean;
  past: boolean;
  /** Kept shorter than a list's: the home page's, which is only a backdrop */
  short?: boolean;
  /**
   * Told how far down the page (in px) the list's name starts: a little way up from the
   * cover's bottom, so it overlaps the picture's faded lower edge
   */
  onTitleLine?: (top: number) => void;
}> = ({ src, y, drawn, past, short, onTitleLine }) => {
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  useEffect(() => setSlot(document.getElementById(COVER_SLOT)), []);
  const [box, setBox] = useState<HTMLDivElement | null>(null);
  // The picture, once it's in: it spans the window side to side at its own shape
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  const pixels = useMemo(() => (img ? readPixels(img) : null), [img]);
  // A picture near the page's color keeps the top bar's usual look (remembered by link, so
  // a cover seen before doesn't flash the see-through bar while it loads)
  const read = useMemo(
    () => (pixels ? isCalm(pixels, drawn) : null),
    [pixels, drawn],
  );
  const calm = read ?? calmCovers.get(src) ?? false;
  useEffect(() => {
    if (read !== null) calmCovers.set(src, read);
  }, [src, read]);
  // With FIXED_COVER, the fade scrolls with the page over the picture, which stays put
  const [fade, setFade] = useState<HTMLDivElement | null>(null);
  useToneBehindBar(box, calm ? null : pixels, y, drawn, fade);
  useToolbarColor(box, pixels, y, drawn, fade);
  const lineRef = useRef(onTitleLine);
  lineRef.current = onTitleLine;
  // The cover's size, to place the picture in it
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  useEffect(() => {
    if (!box || !img) return;
    const measure = () => {
      const rect = box.getBoundingClientRect();
      setSize({ w: rect.width, h: rect.height });
      // A cover that stays put sits at the top of the page however far it's scrolled
      lineRef.current?.(
        (FIXED_COVER ? rect.height : rect.bottom + window.scrollY) -
          TITLE_OVERLAP,
      );
    };
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(box);
    return () => watch.disconnect();
  }, [box, img]);
  const fit =
    img && size
      ? fitPicture(
          size.w,
          size.h,
          img.naturalWidth,
          img.naturalHeight,
          y,
          drawn,
        )
      : null;
  if (!slot) return null;
  return createPortal(
    <>
      <div
        ref={setBox}
        aria-hidden="true"
        style={{
          // Its own shape across the window; a drawn background's without its empty
          // bottom. A height, not aspect-ratio: Safari turns the max height into a max
          // width through an aspect-ratio, leaving the cover short of the window's right
          height: img
            ? `calc(100vw * ${(img.naturalHeight * (drawn ? ART_CROP : 1)) / img.naturalWidth})`
            : undefined,
        }}
        className={cn(
          // Kept tall enough for the list's name to land on it, and short enough on a wide
          // screen that the list isn't pushed out of sight; past those it's cropped
          'wish-cover inset-x-0 top-0 w-full overflow-hidden pointer-events-none',
          short
            ? 'min-h-[14rem] max-h-[16rem] sm:max-h-[20rem]'
            : 'min-h-[18rem] max-h-[22rem] sm:max-h-[30rem]',
          FIXED_COVER ? 'fixed' : 'absolute',
          !img && (short ? 'h-[16rem]' : 'h-[22rem]'),
          past && 'is-past',
          calm && 'is-calm',
        )}
      >
        <FadeImg
          key={src}
          src={src}
          alt=""
          // So its colors can be read to tint the top bar, when it's served from elsewhere
          crossOrigin="anonymous"
          onShown={setImg}
          className={cn(
            'absolute max-w-none',
            !fit && 'inset-0 size-full object-cover',
          )}
          style={
            fit && img
              ? {
                  left: fit.left,
                  top: fit.top,
                  width: img.naturalWidth * fit.scale,
                  height: img.naturalHeight * fit.scale,
                }
              : { objectPosition: `50% ${y}%` }
          }
        />
        {!FIXED_COVER && <Fade drawn={drawn} />}
      </div>
      {/* The fade, as tall as the picture, scrolls up with the list over the picture, and
      the page's own color under it covers the rest: below the name it's all page */}
      {FIXED_COVER && (
        <div
          aria-hidden="true"
          className="absolute inset-x-0 top-0 bottom-0 pointer-events-none"
        >
          <div
            ref={setFade}
            className="relative"
            style={{ height: size?.h ?? '22rem' }}
          >
            {/* Above it, off the top of the window till it's scrolled */}
            {!drawn && (
              <div
                className="wish-cover-fade-tail absolute inset-x-0 bottom-full"
                style={{ height: FADE_TAIL }}
              />
            )}
            <Fade drawn={drawn} />
          </div>
          <div
            className="absolute inset-x-0 bottom-0 bg-(--w-page)"
            style={{ top: size?.h ?? '22rem' }}
          />
        </div>
      )}
    </>,
    slot,
  );
};

/** The longest side a cover is kept at: sharp on a wide screen, small enough to send */
const COVER_SIDE = 1800;

/**
 * A picture from the phone or computer, shrunk and made a JPEG. Drawing it afresh also
 * leaves behind what the camera wrote into it, like where it was taken.
 */
const shrinkPicture = async (file: File): Promise<string> => {
  const bitmap = await createImageBitmap(file, {
    imageOrientation: 'from-image',
  });
  const scale = Math.min(1, COVER_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const context = canvas.getContext('2d');
  if (!context) throw new Error("couldn't read that picture");
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return canvas.toDataURL('image/jpeg', 0.85);
};

/** A cover being picked: what shows (a new picture's data URL, or the saved link) */
export type CoverDraft = {
  /** What the preview shows; null for no picture */
  src: string | null;
  /** A new picture to send, as a data URL; null keeps the saved one */
  picked: string | null;
  y: number;
};

export const coverDraft = (cover: WishList['cover']): CoverDraft => ({
  src: cover ? coverSrc(cover) : null,
  picked: null,
  y: cover?.y ?? 50,
});

/** How far a drag of one pixel moves the picture, in percent */
const DRAG_PER_PX = 0.4;

/**
 * Picking a list's own cover: a preview of the top of the list, dragged up or down to pick
 * what shows, with buttons to choose a picture or take it away. Shown only with
 * CUSTOM_COVERS on.
 */
export const CoverField: FC<{
  title: string;
  draft: CoverDraft;
  change: (draft: CoverDraft) => void;
}> = ({ title, draft, change }) => {
  const input = useRef<HTMLInputElement>(null);
  const [reading, setReading] = useState(false);
  const [failed, setFailed] = useState(false);
  const drag = useRef<{ startY: number; from: number } | null>(null);
  const moveTo = (y: number) =>
    change({ ...draft, y: Math.round(Math.min(100, Math.max(0, y))) });

  const choose = async (file: File | undefined) => {
    if (!file) return;
    setReading(true);
    setFailed(false);
    try {
      const picked = await shrinkPicture(file);
      change({ src: picked, picked, y: 50 });
    } catch {
      setFailed(true);
    } finally {
      setReading(false);
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <div
        role={draft.src ? 'slider' : undefined}
        tabIndex={draft.src ? 0 : undefined}
        aria-label={draft.src ? 'what part of the picture shows' : undefined}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={draft.src ? draft.y : undefined}
        aria-valuetext={
          draft.src
            ? draft.y < 34
              ? 'its top'
              : draft.y > 66
                ? 'its bottom'
                : 'its middle'
            : undefined
        }
        onKeyDown={(e) => {
          if (!draft.src) return;
          if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') moveTo(draft.y - 5);
          else if (e.key === 'ArrowDown' || e.key === 'ArrowRight')
            moveTo(draft.y + 5);
          else return;
          e.preventDefault();
        }}
        onPointerDown={(e) => {
          if (!draft.src) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          drag.current = { startY: e.clientY, from: draft.y };
        }}
        onPointerMove={(e) => {
          if (!drag.current) return;
          // Dragging the picture down brings its top into view
          moveTo(
            drag.current.from - (e.clientY - drag.current.startY) * DRAG_PER_PX,
          );
        }}
        onPointerUp={() => (drag.current = null)}
        onPointerCancel={() => (drag.current = null)}
        className={cn(
          'relative h-56 rounded-3xl overflow-hidden bg-(--w-page) border-[1.5px] border-(--w-chip) select-none',
          draft.src &&
            'cursor-grab active:cursor-grabbing touch-none focus-visible:outline-2 focus-visible:outline-(--w-deep)',
        )}
      >
        {draft.src && (
          <>
            <FadeImg
              key={draft.src}
              src={draft.src}
              alt=""
              draggable={false}
              className="absolute inset-0 size-full object-cover"
              style={{ objectPosition: `50% ${draft.y}%` }}
            />
            <Fade />
            <span className="absolute top-2.5 right-2.5 px-2.5 py-1 rounded-full bg-(--w-card)/90 text-xs text-(--w-deep)">
              drag to move it
            </span>
          </>
        )}
        <span className="absolute inset-x-4 bottom-3.5 text-[1.7rem] leading-[1.05] text-(--w-deep) truncate">
          {title || 'your list'}
        </span>
      </div>

      <input
        ref={input}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          void choose(e.target.files?.[0]);
          e.target.value = '';
        }}
      />
      <div className="flex flex-wrap gap-2">
        <Button
          icon={faImage}
          busy={reading}
          disabled={reading}
          className="flex-1 whitespace-nowrap"
          onClick={() => input.current?.click()}
        >
          {draft.src ? 'change it' : 'choose a picture'}
        </Button>
        {draft.src && (
          <Button
            variant="soft"
            icon={faTrash}
            onClick={() => change({ src: null, picked: null, y: 50 })}
          >
            remove
          </Button>
        )}
      </div>
      {failed && (
        <Message error>that picture couldn't be read. try another?</Message>
      )}
    </div>
  );
};
