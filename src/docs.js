// The docs at /docs on the platform host: the markdown files in docs/, rendered once at startup.
// The renderer covers what those files use (headings, paragraphs, lists, tables, code, links) and
// escapes everything else, so a stray "<" in a doc shows as text.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { esc, layout, REPO } from './pages.js';

const DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'docs');

// The order and blurbs of the docs index. A doc file missing from disk is skipped.
export const GUIDES = [
  ['sdk', 'SDK reference', 'Sign-in, roles, shared data and live updates, from an app\'s own page.'],
  ['cli', 'CLI reference', 'Deploy, share, roll back, and let agents do it over MCP.'],
  ['security', 'Security', 'How apps are isolated, who can do what, and what Shed doesn\'t protect against.'],
  ['self-host', 'Self-host guide', 'Run Shed for your company: DNS, TLS, email, settings, backups and upgrades.'],
];

const slugify = (s) => s.toLowerCase().replace(/<[^>]+>/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

// Links between docs (`sdk.md#errors`) stay on the site; other relative links go to the repository.
function href(url) {
  const doc = url.match(/^([a-z-]+)\.md(#.*)?$/);
  if (doc) return `/docs/${doc[1]}${doc[2] || ''}`;
  if (/^(https?:|mailto:|#|\/)/.test(url)) return url;
  return `${REPO}/blob/main/${url.replace(/^(\.\.\/)+/, '')}`;
}

function inline(text) {
  const codes = [];
  let s = text.replace(/`([^`]+)`/g, (_, c) => `\u0000${codes.push(esc(c)) - 1}\u0000`);
  s = esc(s)
    .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, t, u) => `<a href="${esc(href(u.replace(/&amp;/g, '&')))}">${t}</a>`)
    .replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>')
    .replace(/(^|[^*\w])\*([^*\s][^*]*)\*(?!\w)/g, '$1<i>$2</i>');
  return s.replace(/\u0000(\d+)\u0000/g, (_, i) => `<code>${codes[i]}</code>`);
}

const cells = (row) => row.trim().replace(/^\||\|$/g, '').split(/(?<!\\)\|/).map((c) => inline(c.trim().replace(/\\\|/g, '|')));

export function render(md) {
  const lines = md.replace(/\r/g, '').split('\n');
  const out = [];
  let title = '';
  const toc = [];
  for (let i = 0; i < lines.length;) {
    const line = lines[i];
    if (/^```/.test(line)) {
      const body = [];
      for (i++; i < lines.length && !/^```/.test(lines[i]); i++) body.push(lines[i]);
      i++;
      out.push(`<pre class="doc-code"><code>${esc(body.join('\n'))}</code></pre>`);
    } else if (/^#{1,3} /.test(line)) {
      const level = line.match(/^#+/)[0].length;
      const text = inline(line.slice(level + 1).trim());
      if (level === 1) { title = line.slice(2).trim(); out.push(`<h1>${text}</h1>`); }
      else {
        const id = slugify(text);
        if (level === 2) toc.push([id, text]);
        out.push(`<h${level} id="${id}"><a class="anchor" href="#${id}">${text}</a></h${level}>`);
      }
      i++;
    } else if (/^\|/.test(line)) {
      const rows = [];
      for (; i < lines.length && /^\|/.test(lines[i]); i++) rows.push(lines[i]);
      const [head, , ...body] = rows;
      out.push(`<div class="doc-table"><table class="sh-ledger"><thead><tr>${cells(head).map((c) => `<th>${c}</th>`).join('')}</tr></thead><tbody>${
        body.map((r) => `<tr>${cells(r).map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`);
    } else if (/^(\s*)([-*]|\d+\.) /.test(line)) {
      const ordered = /^\s*\d+\./.test(line);
      const items = [];
      for (; i < lines.length && lines[i].trim(); i++) {
        if (/^\s*([-*]|\d+\.) /.test(lines[i])) items.push(lines[i].replace(/^\s*([-*]|\d+\.) /, ''));
        else items[items.length - 1] += ' ' + lines[i].trim();
      }
      const tag = ordered ? 'ol' : 'ul';
      out.push(`<${tag}>${items.map((t) => `<li>${inline(t)}</li>`).join('')}</${tag}>`);
    } else if (line.trim()) {
      const para = [];
      for (; i < lines.length && lines[i].trim() && !/^(```|#{1,3} |\||\s*([-*]|\d+\.) )/.test(lines[i]); i++) para.push(lines[i].trim());
      out.push(`<p>${inline(para.join(' '))}</p>`);
    } else i++;
  }
  return { title, html: out.join('\n'), toc };
}

const DOC_CSS = `<style>
.docs { display: grid; grid-template-columns: 220px minmax(0, 1fr); gap: 56px; align-items: start; padding-bottom: 96px }
.docs nav { position: sticky; top: 24px; display: grid; gap: 4px }
.docs nav a { text-decoration: none; padding: 4px 0 } .docs nav a.is-on { font-weight: 700 }
.docs nav .sh-label { margin: 18px 0 6px } .docs nav .sub { font-size: 14px; color: var(--mute) }
.doc { max-width: 760px }
.doc h1 { font: 800 clamp(34px, 5vw, 52px)/1 var(--sans); font-stretch: 118%; letter-spacing: -.02em; margin-bottom: 22px }
.doc h2 { font: 800 26px/1.15 var(--sans); font-stretch: 112%; margin: 44px 0 12px; padding-top: 14px; border-top: 2px solid var(--ink) }
.doc h3 { font: 700 19px/1.2 var(--sans); margin: 28px 0 8px }
.doc h2 a.anchor, .doc h3 a.anchor { text-decoration: none; color: inherit }
.doc p, .doc li { line-height: 1.6 } .doc p { margin: 12px 0 } .doc ul, .doc ol { padding-left: 22px } .doc li { margin: 6px 0 }
.doc-code { background: #15140f; color: #f2f0e9; font: 400 14px/1.65 var(--mono); padding: 16px 18px; overflow-x: auto; margin: 16px 0 }
.doc-code code { background: none; padding: 0; font-size: inherit; color: inherit }
.doc-table { overflow-x: auto; margin: 16px 0 } .doc-table td { vertical-align: top }
.docs-index { display: grid; gap: 0; margin-top: 28px; border-top: 2px solid var(--ink) }
.docs-index a { display: grid; grid-template-columns: 240px 1fr; gap: 24px; padding: 20px 0; border-bottom: 1px solid var(--hair); text-decoration: none }
.docs-index b { font: 800 20px/1.2 var(--sans); font-stretch: 112% }
@media (max-width: 860px) { .docs { grid-template-columns: 1fr; gap: 24px } .docs nav { position: static } .docs nav .sub { display: none } .docs-index a { grid-template-columns: 1fr; gap: 6px } }
</style>`;

const loaded = new Map();
for (const [slug, name, blurb] of GUIDES) {
  const file = path.join(DIR, slug + '.md');
  if (fs.existsSync(file)) loaded.set(slug, { slug, name, blurb, ...render(fs.readFileSync(file, 'utf8')) });
}

const NAV = [['/', 'Home'], ['/docs', 'Docs'], [REPO, 'GitHub']];

function sidebar(current) {
  return `<nav aria-label="Docs"><a href="/docs"${current ? '' : ' class="is-on"'}>All docs</a>${[...loaded.values()].map((d) =>
    `<a href="/docs/${d.slug}"${d.slug === current?.slug ? ' class="is-on"' : ''}>${esc(d.name)}</a>` +
    (d.slug === current?.slug ? d.toc.map(([id, t]) => `<a class="sub" href="#${id}">${t}</a>`).join('') : '')).join('')}</nav>`;
}

/** The HTML for /docs or /docs/<slug>, or null when there is no such doc. */
export function docsPage(slug, user) {
  if (!slug) {
    const body = `<div class="docs">${sidebar(null)}<div class="doc"><h1>Docs</h1>
<p>Everything past the first deploy. New to Shed? Start with the <a href="/">home page</a>.</p>
<div class="docs-index">${[...loaded.values()].map((d) => `<a href="/docs/${d.slug}"><b>${esc(d.name)}</b><span>${esc(d.blurb)}</span></a>`).join('')}</div></div></div>`;
    return layout('Docs', DOC_CSS + body, user, { nav: NAV, description: 'Shed documentation: SDK, CLI, security and self-hosting.' });
  }
  const d = loaded.get(slug);
  if (!d) return null;
  return layout(d.title || d.name, `${DOC_CSS}<div class="docs">${sidebar(d)}<article class="doc">${d.html}
<p class="sh-mute" style="margin-top:48px;font-size:14px">Something wrong or missing? <a href="${REPO}/blob/main/docs/${d.slug}.md">Edit this page on GitHub</a>.</p></article></div>`,
  user, { nav: NAV, description: d.blurb });
}
