// Wishlist's identity: its name and its mark. Kept apart from the Daily Doodle's
// (src/components/logo) and Late Edition's (src/mini/brand.ts); scripts/render-icons.tsx
// rasterizes the mark for the home-screen icons in public/wish/.

/** The app's own name */
export const BRAND = 'Wishlist';

/** The mark: a flat gift box in butter with a coral ribbon and bow, in ink */
export const MARK_SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><g stroke="#2b2a33" stroke-width="2" stroke-linejoin="round"><path d="M16 9c-2.5-5-8.5-6-8.5-2.5S12.5 9 16 9zM16 9c2.5-5 8.5-6 8.5-2.5S19.5 9 16 9z" fill="#ff6b57"/><rect x="5" y="14" width="22" height="15" rx="1.5" fill="#ffe08a"/><rect x="3" y="9" width="26" height="5.5" rx="1.5" fill="#ffd9d2"/><path d="M13.5 9h5v20h-5z" fill="#ff6b57"/></g></svg>';

/** The mark as an image URL, for <img> and the tab icon */
export const MARK = `data:image/svg+xml,${encodeURIComponent(MARK_SVG)}`;
