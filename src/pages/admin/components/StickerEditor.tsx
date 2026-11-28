import { useState } from 'react';
import { Link } from '@tanstack/react-router';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faBrush, faNoteSticky } from '@fortawesome/free-solid-svg-icons';
import { useSetPromptSticker } from '../stickerApi';
import { formatDay } from './ui';
import { AdminModal } from './PromptDraft';
import type { DaySticker } from '../stickerApi';
import type { FC } from 'react';
import type { PromptSticker, StickerKind } from '@/stickers/stickers';
import Button from '@/components/Button';
import {
  BUBBLE_CHARS,
  MAX_STICKER_SIZE,
  MIN_STICKER_SIZE,
  PLAYER_SCALE,
  STICKERS,
  STICKER_KINDS,
  defaultSticker,
} from '@/stickers/stickers';
import { cn } from '@/utils';

const inRange = (value: number, min: number, max: number) =>
  Number.isInteger(value) && value >= min && value <= max;

/** Whether admins can save it: a size in range, and letters for a bubble */
const stickerIsValid = ({ kind, size, maxChars }: PromptSticker) =>
  inRange(size, MIN_STICKER_SIZE, MAX_STICKER_SIZE) &&
  (kind !== 'bubble' ||
    inRange(maxChars ?? 0, BUBBLE_CHARS.min, BUBBLE_CHARS.max));

/** "word bubble · 45% · 10 letters" */
export const describeSticker = (sticker: PromptSticker) =>
  [
    STICKERS[sticker.kind].label,
    `${sticker.size}%`,
    sticker.kind === 'bubble' &&
      `${sticker.maxChars ?? BUBBLE_CHARS.default} letters`,
  ]
    .filter(Boolean)
    .join(' · ');

/** A day's sticker, or a dashed "no sticker"; opens the sticker editor */
export const StickerChip: FC<{
  sticker?: PromptSticker;
  onClick: () => void;
}> = ({ sticker, onClick }) => (
  <button
    type="button"
    onClick={onClick}
    title="change the sticker"
    className={cn(
      'flex items-center gap-1.5 max-w-full py-0.5 px-2 text-sm border-2 rounded-full cursor-pointer hover:bg-butter',
      sticker ? 'bg-blush border-ink' : 'border-dashed border-pencil',
    )}
  >
    <FontAwesomeIcon icon={faNoteSticky} />
    <span className="truncate">
      {sticker ? (
        describeSticker(sticker)
      ) : (
        <span className="text-pencil">no sticker</span>
      )}
    </span>
  </button>
);

const NumberField: FC<{
  label: string;
  value: number;
  min: number;
  max: number;
  onChange: (value: number) => void;
}> = ({ label, value, min, max, onChange }) => (
  <label className="flex items-center gap-2">
    <input
      type="number"
      min={min}
      max={max}
      value={value}
      onChange={(e) => onChange(Number(e.target.value))}
      className="w-16 px-2 py-1 bg-white border-2 border-ink rounded-sketch-alt"
    />
    <span className="text-pencil">{label}</span>
  </label>
);

/** Picks a day's sticker, sizes it and saves it; the canvas tab tries it out */
export const StickerModal: FC<{
  day: string;
  saved?: DaySticker;
  onClose: () => void;
}> = ({ day, saved, onClose }) => {
  const [draft, setDraft] = useState<PromptSticker | null>(saved ?? null);
  const setSticker = useSetPromptSticker();
  const dirty =
    saved?.kind !== draft?.kind ||
    saved?.size !== draft?.size ||
    saved?.maxChars !== draft?.maxChars;
  const valid = !draft || stickerIsValid(draft);
  const kinds: Array<StickerKind | null> = [null, ...STICKER_KINDS];

  return (
    <AdminModal title={`sticker for ${formatDay(day)}`} onClose={onClose}>
      <p className="text-sm text-pencil">
        Something fun players can stick on their drawing before they pin it. No
        sticker, no sticker button.
      </p>
      <div className="flex flex-wrap gap-2">
        {kinds.map((kind) => (
          <Button
            key={kind ?? 'none'}
            size="sm"
            variant={kind === (draft?.kind ?? null) ? 'primary' : 'base'}
            disableLoad
            onClick={() => setDraft(kind && defaultSticker(kind))}
          >
            {kind ? STICKERS[kind].label : 'none'}
          </Button>
        ))}
      </div>
      {draft && (
        <div className="flex flex-col gap-3">
          <label className="flex flex-col gap-1">
            <span className="text-pencil">starting size</span>
            <input
              type="range"
              min={MIN_STICKER_SIZE}
              max={MAX_STICKER_SIZE}
              value={draft.size}
              onChange={(e) =>
                setDraft({ ...draft, size: Number(e.target.value) })
              }
              className="accent-[var(--color-ink)]"
            />
          </label>
          <NumberField
            label="% of the canvas wide"
            value={draft.size}
            min={MIN_STICKER_SIZE}
            max={MAX_STICKER_SIZE}
            onChange={(size) => setDraft({ ...draft, size })}
          />
          {draft.kind === 'bubble' && (
            <NumberField
              label="letters"
              value={draft.maxChars ?? BUBBLE_CHARS.default}
              min={BUBBLE_CHARS.min}
              max={BUBBLE_CHARS.max}
              onChange={(maxChars) => setDraft({ ...draft, maxChars })}
            />
          )}
          <p className="text-sm text-pencil">
            Players can shrink it to {PLAYER_SCALE.min * 100}% of this or grow
            it to {PLAYER_SCALE.max * 100}% by its corner, and drag it anywhere
            on the page. It goes into the picture when they pin it.
          </p>
        </div>
      )}
      {setSticker.error && (
        <p className="text-sm text-coral">{setSticker.error.message}</p>
      )}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          to="/draw/admin/drawing"
          search={{ day }}
          className={cn('text-sm underline', dirty && 'text-pencil')}
          title={dirty ? 'save first: the canvas shows the saved sticker' : ''}
        >
          <FontAwesomeIcon icon={faBrush} /> try it on the canvas
        </Link>
        <Button
          size="sm"
          disabled={!dirty || !valid}
          onClick={() =>
            setSticker.mutateAsync({ day, sticker: draft }).then(onClose)
          }
        >
          save
        </Button>
      </div>
    </AdminModal>
  );
};
