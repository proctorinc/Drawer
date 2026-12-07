// Wishlist's identity: its name and its mark. Kept apart from the Daily Doodle's
// (src/components/logo) and Late Edition's (src/mini/brand.ts); scripts/render-icons.tsx
// rasterizes the mark for the home-screen icons in public/wish/.

/** The app's own name */
export const BRAND = 'Wishlist';

/** The mark's petal color: the loader's bloom, and the moments that fill the screen */
export const PETAL = '#cf7f6a';

/** The mark: a flat five-petal flower in dusty rose with a cream and brown center */
export const MARK_SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><g fill="#cf7f6a"><ellipse cx="16" cy="8.4" rx="4.7" ry="6.6" transform="rotate(0 16 16)"/><ellipse cx="16" cy="8.4" rx="4.7" ry="6.6" transform="rotate(72 16 16)"/><ellipse cx="16" cy="8.4" rx="4.7" ry="6.6" transform="rotate(144 16 16)"/><ellipse cx="16" cy="8.4" rx="4.7" ry="6.6" transform="rotate(216 16 16)"/><ellipse cx="16" cy="8.4" rx="4.7" ry="6.6" transform="rotate(288 16 16)"/></g><circle cx="16" cy="16" r="3.4" fill="#f7f2eb"/><circle cx="16" cy="16" r="2.1" fill="#5e3a2e"/></svg>';

/** The mark as an image URL, for <img> and the tab icon */
export const MARK = `data:image/svg+xml,${encodeURIComponent(MARK_SVG)}`;
