// How people find the public site: where a visitor came from, what search engines may read, and what
// a link to a page shows when it's pasted somewhere. robots.txt, the sitemap and preview pictures come
// with the public site (SHED_SITE). Noting where visitors came from is a separate choice
// (SHED_VISITOR_SOURCES), off by default, since it sets a cookie the operator has to tell people about.
//
// Nothing leaves the server. The first page a visitor lands on notes where they came from (the
// referring site's name, never its full address, or the utm_ tags on the link) in a first-party
// cookie, and that note is kept with their sign-up. No third-party scripts, no fingerprinting.
import { USE_CASES } from './usecases-data.js';
import { SECTIONS } from './docs.js';

// Crawlers and link-preview fetchers: they don't count as visitors.
const BOT = /bot|crawl|spider|slurp|preview|fetch|scrape|curl|wget|python|httpclient|axios|node-fetch|go-http|java\/|headless|lighthouse|pingdom|uptime|monitor|facebookexternalhit|embedly|whatsapp|vercel|^node$|undici|^$/i;
export const isBot = (ua) => BOT.test(String(ua || ''));

// A tag we keep: short, lower case, letters, digits and a few separators.
const tag = (s, max = 40, keep = /[^a-z0-9._-]+/g) => String(s || '').toLowerCase().replace(keep, '-').replace(/^-+|-+$/g, '').slice(0, max);
const pathTag = (s) => tag(s, 60, /[^a-z0-9._/-]+/g);

const SEARCH = /(^|\.)(google|bing|duckduckgo|yahoo|ecosia|brave|yandex|baidu|startpage|qwant|kagi)\./;
const AI = /(^|\.)(chatgpt\.com|openai\.com|claude\.ai|anthropic\.com|perplexity\.ai|gemini\.google\.com|copilot\.microsoft\.com|you\.com|phind\.com)$/;

/**
 * Where a visitor came from, from the first request we see from them.
 * Returns { src, medium, campaign?, landing } or null when it's one of our own pages linking to another.
 */
export function sourceOf({ referrer, query, path, baseHost, appsHost }) {
  const landing = pathTag(path.replace(/^\/+/, '').split('/').slice(0, 2).join('/') || 'home');
  const utm = (k) => tag(query?.get?.(`utm_${k}`));
  if (utm('source')) return { src: utm('source'), medium: utm('medium') || 'link', ...(utm('campaign') ? { campaign: utm('campaign') } : {}), landing };
  let host = '';
  try { host = new URL(referrer).hostname.toLowerCase().replace(/^www\./, ''); } catch { /* none, or not a URL */ }
  const app = path === '/auth/app' || (path === '/login' && /^\/auth\/app\b/.test(query?.get?.('next') || ''));
  // Someone opening an app that was shared with them: Shed's spreading at work.
  if (app) return { src: 'shared-app', medium: 'app', landing };
  if (host && (host === baseHost || host.endsWith('.' + baseHost))) return null;
  if (host && appsHost && (host === appsHost || host.endsWith('.' + appsHost))) return { src: 'shared-app', medium: 'app', landing };
  // The Claude and ChatGPT directories send people straight to the connector's sign-in.
  if (!host && path.startsWith('/oauth/')) return { src: 'ai-connector', medium: 'ai', landing };
  if (!host) return { src: 'direct', medium: 'none', landing };
  const medium = SEARCH.test(host + '.') ? 'search' : AI.test(host) ? 'ai' : 'referral';
  return { src: tag(host), medium, landing };
}

// The note lives in a cookie: "src=…&medium=…&campaign=…&landing=…".
export const sourceCookie = (s) => new URLSearchParams(Object.entries(s).filter(([, v]) => v)).toString();
export function readSource(value) {
  if (!value) return null;
  try {
    const q = new URLSearchParams(value);
    const s = { src: tag(q.get('src')), medium: tag(q.get('medium')), campaign: tag(q.get('campaign')), landing: pathTag(q.get('landing')) };
    if (!s.src) return null;
    return Object.fromEntries(Object.entries(s).filter(([, v]) => v));
  } catch { return null; }
}

/** The public pages, for the sitemap. */
export const publicPaths = () => [
  '/', '/use-cases', ...USE_CASES.map((x) => `/use-cases/${x.slug}`),
  '/pricing', '/migrate', '/connect', '/start',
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
