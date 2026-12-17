// Screenshots of the live demos (site/demos), for the landing page and /use-cases.
import fs from 'node:fs';
import { esc } from './pages.js';

// Screenshots are 1280 wide, plus a copy at twice the size so text stays sharp on high-density screens.
// The big copies aren't in the npm package, so pages only point at the ones that are there.
const DEMOS = new URL('../site/demos/', import.meta.url);
const SHARP = new Set(fs.existsSync(DEMOS) ? fs.readdirSync(DEMOS).filter((f) => f.endsWith('@2x.webp')).map((f) => f.slice(0, -8)) : []);
export const srcset = (demo) => SHARP.has(demo) ? `/_shed/demos/${demo}.jpg 1280w, /_shed/demos/${demo}@2x.webp 2560w` : '';
/** A demo's screenshot. sizes: how wide the page shows it, so the browser fetches no more than it needs. */
export const picture = (demo, alt, sizes, lazy = true) => `<img src="/_shed/demos/${demo}.jpg"${srcset(demo) ? ` srcset="${srcset(demo)}" sizes="${sizes}"` : ''} alt="${esc(alt)}" width="1280" height="800"${lazy ? ' loading="lazy" decoding="async"' : ''}>`;
export const SIZES = { stage: '(max-width: 1116px) 100vw, 1060px', lead: '(max-width: 860px) 100vw, (max-width: 1240px) 58vw, 690px', card: '(max-width: 860px) 100vw, 400px', fan: '(max-width: 760px) 33vw, 235px' };
