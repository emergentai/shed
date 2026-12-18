// How search engines and link previews see Shed's public pages: robots.txt and the sitemap (where a public
// site is on), and the full link-preview tags on every page with a description.
import { SECTIONS } from './docs.js';

/** Shed's own public pages, for the sitemap. An extension adds its own (a homepage, say). */
export const publicPaths = () => [
  '/migrate', '/connect', '/start',
  ...SECTIONS.flatMap(([, slugs]) => slugs).map((s) => (s === 'index' ? '/docs' : `/docs/${s}`)),
];

export const robotsTxt = (origin) => `User-agent: *
Disallow: /api/
Disallow: /admin
Disallow: /apps/
Disallow: /teams/
Disallow: /account
Disallow: /login
Disallow: /auth/
Disallow: /upgrade
Disallow: /oauth/
Disallow: /mcp
Disallow: /feedback

Sitemap: ${origin}/sitemap.xml
`;

const xmlEsc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[c]));
export const sitemapXml = (origin, paths = publicPaths()) => `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${paths.map((p) => `  <url><loc>${xmlEsc(origin + p)}</loc></url>`).join('\n')}
</urlset>
`;

// The parts of a page's link preview that need this server's address. layout() leaves a marker
// (<!--sh-share:/picture.jpg-->) on pages with a description; this replaces it.
const SHARE = /<!--sh-share:([^>]*?)-->/;
const attr = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export function fillShare(body, { origin, path, image = '', ok = true }) {
  const m = body.match(SHARE);
  if (!m) return body;
  if (!ok) return body.replace(SHARE, '');
  const url = origin + (path === '/' ? '/' : path.replace(/\/+$/, ''));
  const pic = m[1] || image;
  return body.replace(SHARE, `<link rel="canonical" href="${attr(url)}"><meta property="og:url" content="${attr(url)}">`
    + (pic ? `<meta property="og:image" content="${attr(origin + pic)}"><meta property="og:image:width" content="1280"><meta property="og:image:height" content="800"><meta name="twitter:card" content="summary_large_image"><meta name="twitter:image" content="${attr(origin + pic)}">`
      : '<meta name="twitter:card" content="summary">'));
}
