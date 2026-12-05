// Rebuilds the static icons in public/ from the same LogoIcon component the app
// renders, so the browser tab, home screen and push notifications match it.
// Run with `npm run icons` (macOS: rasterizes with Quick Look and sips).
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import LogoIcon from '../src/components/logo/LogoIcon';
import { MARK_SVG } from '../src/mini/brand';
import { MARK_SVG as WISH_MARK_SVG } from '../src/wish/brand';

const PUBLIC = join(import.meta.dirname, '..', 'public');
const work = mkdtempSync(join(tmpdir(), 'doodle-icons-'));

/** Writes the icon as SVG (optionally on paper) and a 512px PNG of it */
function render(name: string, theme: string | null, paper = false) {
  let svg = renderToStaticMarkup(<LogoIcon theme={theme} size={512} />);
  if (paper) {
    // Home screens show transparent corners as black, so fill them
    svg = svg.replace('>', '><rect width="52" height="52" fill="#fbf8f1"/>');
  }
  return rasterize(name, svg);
}

function rasterize(name: string, svg: string) {
  const file = join(work, `${name}.svg`);
  writeFileSync(file, svg);
  execFileSync('qlmanage', ['-t', '-s', '512', '-o', work, file], {
    stdio: 'ignore',
  });
  return { svg, png: `${file}.png` };
}

function resize(png: string, size: number, out: string, format = 'png') {
  execFileSync(
    'sips',
    [
      '-s',
      'format',
      format,
      '-z',
      `${size}`,
      `${size}`,
      png,
      '--out',
      join(PUBLIC, out),
    ],
    { stdio: 'ignore' },
  );
}

const plain = render('default', null);
const onPaper = render('default-paper', null, true);
const christmas = render('christmas', 'christmas');

writeFileSync(join(PUBLIC, 'favicon.svg'), plain.svg);
resize(plain.png, 32, 'favicon.ico', 'ico');
resize(plain.png, 32, 'favicon-32x32.png');
resize(plain.png, 16, 'favicon-16x16.png');
resize(plain.png, 512, 'logo.png');
resize(onPaper.png, 512, 'android-chrome-512x512.png');
resize(onPaper.png, 192, 'android-chrome-192x192.png');
resize(onPaper.png, 180, 'apple-touch-icon.png');
// Push icon for event notifications (see server/internal/notifications/events.go)
resize(christmas.png, 192, 'icons/logo-christmas.png');

// Late Edition, the mini crossword at /mini, has its own (see mini.html and src/mini/brand.ts)
const mark = rasterize(
  'late-edition',
  MARK_SVG.replace('<svg ', '<svg width="512" height="512" '),
);
const markOnPaper = rasterize(
  'late-edition-paper',
  // Inset on newsprint, since home screens crop their icons' corners
  MARK_SVG.replace(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">',
    '<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="-6 -6 44 44"><rect x="-6" y="-6" width="44" height="44" fill="#f2f0ea"/>',
  ),
);
writeFileSync(join(PUBLIC, 'mini/favicon.svg'), MARK_SVG);
resize(mark.png, 32, 'mini/favicon-32x32.png');
resize(markOnPaper.png, 512, 'mini/icon-512.png');
resize(markOnPaper.png, 192, 'mini/icon-192.png');
resize(markOnPaper.png, 180, 'mini/apple-touch-icon.png');

// Wishlist, at /wish, has its own too (see wish.html and src/wish/brand.ts)
const wishMark = rasterize(
  'wishlist',
  WISH_MARK_SVG.replace('<svg ', '<svg width="512" height="512" '),
);
const wishOnPaper = rasterize(
  'wishlist-paper',
  // Inset on its paper, since home screens crop their icons' corners
  WISH_MARK_SVG.replace(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">',
    '<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="-6 -6 44 44"><rect x="-6" y="-6" width="44" height="44" fill="#f7f2eb"/>',
  ),
);
writeFileSync(join(PUBLIC, 'wish/favicon.svg'), WISH_MARK_SVG);
resize(wishMark.png, 32, 'wish/favicon-32x32.png');
resize(wishOnPaper.png, 512, 'wish/icon-512.png');
resize(wishOnPaper.png, 192, 'wish/icon-192.png');
resize(wishOnPaper.png, 180, 'wish/apple-touch-icon.png');

console.log(
  `Icons written to ${PUBLIC}`,
  readFileSync(join(PUBLIC, 'favicon.svg')).length,
  'byte svg',
);
