// Late Edition's identity: its name, its mark and its weekly special. Kept apart from the
// Daily Doodle's (src/components/logo) so the two never blur; scripts/render-icons.tsx
// rasterizes the mark for the home-screen icons in public/mini/.
/** The mini crossword's own name */
export const BRAND = 'Late Edition';

/**
 * The mark: a three-by-three crossword in ink on newsprint, two black squares and the
 * cursor's yellow square in the middle
 */
export const MARK_SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect x="1" y="1" width="30" height="30" rx="2" fill="#fbfaf7"/><rect x="1" y="1" width="10" height="10" fill="#141414"/><rect x="21" y="21" width="10" height="10" fill="#141414"/><rect x="11" y="11" width="10" height="10" fill="#ffd23f"/><path d="M11 1v30M21 1v30M1 11h30M1 21h30" stroke="#141414" stroke-width="1.5"/><rect x="1" y="1" width="30" height="30" rx="2" fill="none" stroke="#141414" stroke-width="2"/></svg>';

/** The mark as an image URL, for <img> and the tab icon */
export const MARK = `data:image/svg+xml,${encodeURIComponent(MARK_SVG)}`;

/**
 * What the weekly special is called wherever it shows: once a week the mini is a big one
 * (usually 7×7 or so, rather than 5×5). The server marks it (MiniPuzzle.special).
 */
export const SPECIAL_NAME = 'weekly special';
