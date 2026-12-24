// Search and agent reach for Shed Cloud's public site (SHED_SITE=on): robots.txt, sitemap.xml, the tags that make a page
// shareable and unambiguous (canonical, Open Graph, Twitter, JSON-LD), and the IndexNow key file.
// Only the marketing pages get tags; sign-in, account and app pages never do.
import { USE_CASES, useCase } from './usecases-data.js';
import { SECTIONS } from './docs.js';
import { COMPARE_PAGES } from './compare.js';

// IndexNow: a public key file at the site root proves we own the site (https://www.indexnow.org/documentation).
export const INDEXNOW_KEY = '02f82716254e84abe0d2cc379ef1f267';

const TOP = ['/', '/pricing', '/use-cases', '/connect', '/start', '/migrate', '/docs'];
const DEFAULT_IMAGE = '/_shed/demos/crm.jpg';

export function docSlugs() { return SECTIONS.flatMap(([, slugs]) => slugs).filter((s) => s !== 'index'); }
export function sitePaths() {
  return [...TOP, ...Object.keys(COMPARE_PAGES).map((k) => `/compare/${k}`), ...USE_CASES.map((x) => `/use-cases/${x.slug}`), ...docSlugs().map((s) => `/docs/${s}`)];
}
export const isMarketingPath = (p) => TOP.includes(p) || /^\/use-cases\/[a-z0-9-]+$/.test(p) || /^\/compare\/[a-z-]+$/.test(p) || /^\/docs\/[a-z0-9-]+$/.test(p);

export function robotsTxt(origin) {
  return `# Shed Cloud. Search engines and AI assistants are welcome; sign-in, account and API paths are not pages.
User-agent: *
Disallow: /admin
Disallow: /api/
Disallow: /auth/
Disallow: /login
Disallow: /logout
Disallow: /account
Disallow: /apps/
Disallow: /teams/
Disallow: /oauth/
Disallow: /upgrade
Disallow: /mcp

# Ignores robots.txt rules in practice; asked anyway.
User-agent: Bytespider
Disallow: /

Sitemap: ${origin}/sitemap.xml
`;
}

export function sitemapXml(origin) {
  const urls = sitePaths().map((p) => `  <url><loc>${origin}${p === '/' ? '/' : p}</loc></url>`).join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`;
}

const attr = (s) => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
const unesc = (s) => String(s).replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
const ld = (o) => `<script type="application/ld+json">${JSON.stringify(o).replace(/</g, '\\u003c')}</script>`;

function jsonLd(origin, p) {
  if (p !== '/') return '';
  const org = { '@type': 'Organization', '@id': `${origin}/#org`, name: 'EmergentAI', url: 'https://emergentai.ca', sameAs: ['https://github.com/emergentai/shed'] };
  return ld({ '@context': 'https://schema.org', '@graph': [
    org,
    { '@type': 'WebSite', '@id': `${origin}/#site`, url: `${origin}/`, name: 'Shed', publisher: { '@id': `${origin}/#org` } },
    { '@type': 'SoftwareApplication', name: 'Shed', url: `${origin}/`, applicationCategory: 'BusinessApplication', operatingSystem: 'Web',
      description: 'The open alternative to Claude artifacts and ChatGPT Sites: put what your AI made online with its own link, sign-in and database.',
      offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' }, publisher: { '@id': `${origin}/#org` } },
  ] });
}

// Adds the tags to a rendered page's <head>. A page that already has a canonical link is left alone.
export function seoHead(body, origin, p) {
  if (!isMarketingPath(p) || /rel="canonical"/.test(body)) return body;
  const title = unesc((body.match(/<title>([\s\S]*?)<\/title>/) || [])[1] || 'Shed');
  const description = unesc((body.match(/<meta name="description" content="([^"]*)"/) || [])[1] || '');
  const url = `${origin}${p}`;
  const uc = p.startsWith('/use-cases/') ? useCase(p.slice('/use-cases/'.length)) : null;
  const image = `${origin}${uc ? `/_shed/demos/${uc.demo}.jpg` : DEFAULT_IMAGE}`;
  const md = p.startsWith('/docs') ? `<link rel="alternate" type="text/markdown" href="${origin}${p === '/docs' ? '/docs/index' : p}.md">` : '';
  const tags = `<link rel="canonical" href="${attr(url)}">${md}
<meta property="og:site_name" content="Shed"><meta property="og:type" content="website"><meta property="og:title" content="${attr(title)}">${description ? `<meta property="og:description" content="${attr(description)}">` : ''}<meta property="og:url" content="${attr(url)}"><meta property="og:image" content="${attr(image)}"><meta property="og:image:width" content="1280"><meta property="og:image:height" content="800">
<meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="${attr(title)}">${description ? `<meta name="twitter:description" content="${attr(description)}">` : ''}<meta name="twitter:image" content="${attr(image)}">${jsonLd(origin, p)}`;
  return body.replace('</head>', `${tags}\n</head>`);
}

// A client that asks for markdown ahead of HTML (coding agents do) gets the docs page as markdown.
export function wantsMarkdown(accept) {
  const a = String(accept || '').toLowerCase();
  const m = a.indexOf('text/markdown');
  if (m < 0) return false;
  const h = a.indexOf('text/html');
  return h < 0 || m < h;
}
