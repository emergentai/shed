// The docs at /docs on the platform host: the markdown files in docs/, rendered once at startup.
//
// The renderer handles what the docs use and escapes everything else, so a stray "<" in a doc
// shows as text. On top of plain markdown it knows a few things a docs site needs:
//   ---front matter---         title, description, layout: guide | reference, steps: true
//   ```js title="index.html"   a code block with a file name; ```sh blocks treat "$ " lines as commands
//   ```sh tab="Claude Code"    adjacent blocks with tab= become one tabbed block
//   :::note / :::tip / :::warning … :::   a callout
//   :::cards … :::             a grid of link cards, one "- [Title](page.md) Blurb" per line
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { esc, layout, REPO } from './pages.js';

const DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'docs');

// The sidebar, in reading order. Prev/next follow this order too.
export const SECTIONS = [
  ['Get started', ['index', 'quickstart', 'ai-apps', 'build-an-app', 'agents']],
  ['Guides', ['sharing', 'teams', 'deploys', 'styling']],
  ['Reference', ['sdk', 'cli', 'limits']],
  ['Run Shed', ['security', 'self-host', 'operations', 'troubleshooting']],
];

const slugify = (s) => s.toLowerCase().replace(/['’]/g, '').replace(/<[^>]+>/g, '').replace(/&[a-z]+;/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const strip = (html) => html.replace(/<[^>]+>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');

// Links between docs (`sdk.md#errors`) stay on the site; other relative links go to the repository.
function href(url) {
  const doc = url.match(/^([a-z-]+)\.md(#.*)?$/);
  if (doc) return doc[1] === 'index' ? `/docs${doc[2] || ''}` : `/docs/${doc[1]}${doc[2] || ''}`;
  if (/^(https?:|mailto:|#|\/)/.test(url)) return url;
  return `${REPO}/blob/main/${url.replace(/^(\.\.\/)+/, '')}`;
}

function inline(text) {
  const codes = [];
  let s = text.replace(/`([^`]+)`/g, (_, c) => `\u0000${codes.push(esc(c)) - 1}\u0000`);
  s = esc(s)
    .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, t, u) => {
      const h = href(u.replace(/&amp;/g, '&'));
      return `<a href="${esc(h)}"${/^https?:/.test(h) && !h.includes('shedcloud.dev') ? ' rel="noopener"' : ''}>${t}</a>`;
    })
    .replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>')
    .replace(/(^|[^*\w])\*([^*\s][^*]*)\*(?!\w)/g, '$1<i>$2</i>')
    .replace(/(^|\s)--(\s)/g, '$1—$2');
  return s.replace(/\u0000(\d+)\u0000/g, (_, i) => `<code>${codes[i]}</code>`);
}

// ---------------------------------------------------------------- highlighting
// A small tokenizer per language: enough to make code readable, never enough to be wrong about it.
const RULES = {
  js: [
    ['c', /\/\/[^\n]*|\/\*[\s\S]*?\*\//y],
    ['s', /'(?:\\.|[^'\\\n])*'|"(?:\\.|[^"\\\n])*"|`(?:\\.|[^`\\])*`/y],
    ['k', /\b(?:const|let|var|await|async|function|return|if|else|for|of|in|new|true|false|null|undefined|import|from|export|default|throw|try|catch)\b/y],
    ['n', /\b\d[\d_.]*\b/y],
    ['f', /\b[A-Za-z_$][\w$]*(?=\()/y],
    ['t', /[A-Za-z_$][\w$]*|\s+|./y],
  ],
  sh: [
    ['c', /#[^\n]*/y],
    ['s', /'[^'\n]*'|"(?:\\.|[^"\\\n])*"/y],
    ['k', /(?<=^|\s)--?[A-Za-z][\w-]*/y],
    ['t', /[^\s#'"-]+|\s+|./y],
  ],
  html: [
    ['c', /<!--[\s\S]*?-->/y],
    ['tag', /<\/?[A-Za-z][\w-]*|\/?>/y],
    ['a', /(?<=\s)[A-Za-z-:@]+(?==)/y],
    ['s', /(?<==)(?:"[^"]*"|'[^']*')/y],
    ['t', /[^<"'\s]+|\s+|./y],
  ],
  json: [
    ['a', /"(?:\\.|[^"\\])*"(?=\s*:)/y],
    ['s', /"(?:\\.|[^"\\])*"/y],
    ['n', /-?\b\d[\d.eE+-]*\b|\btrue\b|\bfalse\b|\bnull\b/y],
    ['t', /\s+|./y],
  ],
};
RULES.javascript = RULES.js; RULES.bash = RULES.sh; RULES.shell = RULES.sh;

function tokens(code, lang) {
  const rules = RULES[lang];
  if (!rules) return esc(code);
  let out = '', i = 0;
  while (i < code.length) {
    for (const [cls, re] of rules) {
      re.lastIndex = i;
      const m = re.exec(code);
      if (!m || !m[0].length) continue;
      out += cls === 't' ? esc(m[0]) : `<span class="tk-${cls}">${esc(m[0])}</span>`;
      i += m[0].length;
      break;
    }
  }
  return out;
}

function highlight(code, lang) {
  if (lang === 'html') {
    // Highlight the script inside an HTML file as JavaScript.
    return code.split(/(<script(?:\s[^>]*)?>[\s\S]*?<\/script>)/).map((part) => {
      const m = part.match(/^(<script(?:\s[^>]*)?>)([\s\S]*?)(<\/script>)$/);
      return m ? tokens(m[1], 'html') + tokens(m[2], 'js') + tokens(m[3], 'html') : tokens(part, 'html');
    }).join('');
  }
  if (lang === 'sh' || lang === 'bash' || lang === 'shell') {
    // "$ cmd" lines are what you type; anything else is what the terminal prints back.
    const lines = code.split('\n');
    if (!lines.some((l) => l.startsWith('$ '))) return tokens(code, 'sh');
    return lines.map((l) => l.startsWith('$ ') ? `<span class="tk-p">$ </span>${tokens(l.slice(2), 'sh')}`
      : `<span class="tk-out">${esc(l)}</span>`).join('\n');
  }
  return tokens(code, lang);
}

// What the Copy button copies: for terminal blocks with prompts, only the commands.
function copyText(code, lang) {
  if (!['sh', 'bash', 'shell'].includes(lang)) return code;
  const lines = code.split('\n');
  if (!lines.some((l) => l.startsWith('$ '))) return code;
  const cmds = [];
  for (const l of lines) {
    if (l.startsWith('$ ')) cmds.push(l.slice(2));
    else if (cmds.length && /\\$/.test(cmds[cmds.length - 1])) cmds.push(l);
  }
  return cmds.join('\n');
}

const LANG_NAMES = { js: 'JavaScript', javascript: 'JavaScript', sh: 'Terminal', bash: 'Terminal', shell: 'Terminal', html: 'HTML', json: 'JSON', css: 'CSS', text: 'Text' };

function codeBlock({ lang, title, code }) {
  return `<figure class="code"><figcaption><span>${esc(title || LANG_NAMES[lang] || lang || 'Code')}</span>` +
    `<button type="button" class="code-copy" data-code="${esc(copyText(code, lang))}" aria-label="Copy code">Copy</button></figcaption>` +
    `<pre><code>${highlight(code, lang)}</code></pre></figure>`;
}

let tabGroup = 0;
function codeTabs(blocks) {
  const g = ++tabGroup;
  return `<div class="code-tabs" data-tabs><div role="tablist" aria-label="Choose one">${blocks.map((b, i) =>
    `<button type="button" role="tab" id="t${g}-${i}" aria-controls="p${g}-${i}" aria-selected="${i === 0}" tabindex="${i === 0 ? 0 : -1}" data-tab="${esc(b.tab)}">${esc(b.tab)}</button>`).join('')}</div>` +
    blocks.map((b, i) => `<div role="tabpanel" id="p${g}-${i}" aria-labelledby="t${g}-${i}"${i ? ' hidden' : ''}>${codeBlock(b)}</div>`).join('') + '</div>';
}

// ------------------------------------------------------------------- markdown
const fenceInfo = (info) => {
  const lang = (info.match(/^([\w-]+)/) || [])[1] || '';
  const attr = (k) => (info.match(new RegExp(k + '="([^"]*)"')) || [])[1];
  return { lang, title: attr('title'), tab: attr('tab') };
};

export function render(md) {
  let meta = {};
  md = md.replace(/\r/g, '');
  const fm = md.match(/^---\n([\s\S]*?)\n---\n/);
  if (fm) {
    for (const l of fm[1].split('\n')) { const m = l.match(/^(\w+):\s*(.*)$/); if (m) meta[m[1]] = m[2].trim(); }
    md = md.slice(fm[0].length);
  }
  const lines = md.split('\n');
  const blocks = []; // { level?, id?, html }
  let title = meta.title || '';
  let lead = '';
  const toc = [];
  const searchable = []; // [heading, id, text]
  const push = (html, extra = {}) => blocks.push({ html, ...extra });
  const textFor = (s) => { if (searchable.length) searchable[searchable.length - 1][2] += ' ' + strip(s); else lead += ' ' + strip(s); };

  for (let i = 0; i < lines.length;) {
    const line = lines[i];
    if (/^```/.test(line)) {
      const group = [];
      while (i < lines.length && /^```/.test(lines[i])) {
        const info = fenceInfo(lines[i].slice(3).trim());
        const body = [];
        for (i++; i < lines.length && !/^```/.test(lines[i]); i++) body.push(lines[i]);
        i++;
        group.push({ ...info, code: body.join('\n') });
        if (!info.tab) break;
        while (i < lines.length && !lines[i].trim() && /^```.*tab="/.test(lines[i + 1] || '')) i++;
      }
      push(group.length > 1 || group[0].tab ? codeTabs(group) : codeBlock(group[0]), { code: true });
    } else if (/^:::(note|tip|warning)\s*$/.test(line)) {
      const kind = line.slice(3).trim();
      const body = [];
      for (i++; i < lines.length && lines[i].trim() !== ':::'; i++) body.push(lines[i]);
      i++;
      const inner = render(body.join('\n')).html;
      textFor(inner);
      push(`<aside class="callout is-${kind}"><span class="callout-label">${{ note: 'Note', tip: 'Tip', warning: 'Careful' }[kind]}</span><div>${inner}</div></aside>`);
    } else if (/^:::cards\s*$/.test(line)) {
      const items = [];
      for (i++; i < lines.length && lines[i].trim() !== ':::'; i++) {
        const m = lines[i].match(/^-\s*\[([^\]]+)\]\(([^)]+)\)\s*(.*)$/);
        if (m) items.push(m);
      }
      i++;
      push(`<div class="cards">${items.map(([, t, u, d]) => `<a class="card" href="${esc(href(u))}"><b>${inline(t)}</b><span>${inline(d)}</span><i aria-hidden="true">→</i></a>`).join('')}</div>`);
    } else if (/^#{1,3} /.test(line)) {
      const level = line.match(/^#+/)[0].length;
      const text = inline(line.slice(level + 1).trim());
      if (level === 1) { title ||= strip(text); i++; continue; }
      const id = slugify(strip(text));
      toc.push([level, id, text]);
      searchable.push([strip(text), id, '']);
      push(`<h${level} id="${id}"><a class="anchor" href="#${id}" aria-hidden="true" tabindex="-1">#</a>${text}</h${level}>`, { level, id });
      i++;
    } else if (/^\|/.test(line)) {
      const rows = [];
      for (; i < lines.length && /^\|/.test(lines[i]); i++) rows.push(lines[i]);
      const [head, , ...body] = rows;
      const cells = (row) => row.trim().replace(/^\||\|$/g, '').split(/(?<!\\)\|/).map((c) => inline(c.trim().replace(/\\\|/g, '|')));
      // Each cell carries its column's name, so on a phone a row can stack as label: value.
      const labels = cells(head).map((c) => esc(strip(c)));
      const html = `<div class="doc-table"><table><thead><tr>${cells(head).map((c) => `<th>${c}</th>`).join('')}</tr></thead><tbody>${
        body.map((r) => `<tr>${cells(r).map((c, k) => `<td${labels[k] ? ` data-label="${labels[k]}"` : ''}>${c}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
      textFor(html);
      push(html);
    } else if (/^(\s*)([-*]|\d+\.) /.test(line)) {
      const ordered = /^\s*\d+\./.test(line);
      const items = [];
      for (; i < lines.length && lines[i].trim() && !/^(```|:::)/.test(lines[i]); i++) {
        if (/^\s*([-*]|\d+\.) /.test(lines[i])) items.push(lines[i].replace(/^\s*([-*]|\d+\.) /, ''));
        else items[items.length - 1] += ' ' + lines[i].trim();
      }
      const tag = ordered ? 'ol' : 'ul';
      const html = `<${tag}>${items.map((t) => `<li>${inline(t)}</li>`).join('')}</${tag}>`;
      textFor(html);
      push(html);
    } else if (line.trim()) {
      const para = [];
      for (; i < lines.length && lines[i].trim() && !/^(```|:::|#{1,3} |\||\s*([-*]|\d+\.) )/.test(lines[i]); i++) para.push(lines[i].trim());
      const html = `<p>${inline(para.join(' '))}</p>`;
      textFor(html);
      push(html);
    } else i++;
  }

  // Reference pages: each ### entry puts its prose on the left and its code on the right.
  let html;
  if (meta.layout === 'reference') {
    const out = [];
    for (let k = 0; k < blocks.length;) {
      if (blocks[k].level === 3) {
        const head = blocks[k++];
        const prose = [], code = [];
        for (; k < blocks.length && !blocks[k].level; k++) (blocks[k].code ? code : prose).push(blocks[k].html);
        out.push(`<section class="ref" aria-labelledby="${head.id}"><div class="ref-text">${head.html}${prose.join('\n')}</div>` +
          `<div class="ref-code">${code.join('\n')}</div></section>`);
      } else out.push(blocks[k++].html);
    }
    html = out.join('\n');
  } else {
    html = blocks.map((b) => b.html).join('\n');
  }
  if (meta.steps === 'true') html = `<div class="steps">${html}</div>`;
  return { title, nav: meta.nav || '', description: meta.description || '', layout: meta.layout || 'guide', html, toc, searchable, lead: lead.trim() };
}

// ---------------------------------------------------------------------- pages
// The docs are written for Shed Cloud, whose addresses they use. Any other server shows its own:
// every shedcloud.dev / shedcloud.app address becomes its own, except on lines about Shed Cloud
// itself ("On Shed Cloud, …", "Cloud Free", "Cloud Team") and links to Shed Cloud's pricing.
export const DOCS_HOST = 'shedcloud.dev';
const CLOUD_LINE = /\bShed Cloud\b|\bCloud (Free|Team)\b/;
export function localize(md, site) {
  if (!site) return md;
  return md.split('\n').map((line) => {
    if (CLOUD_LINE.test(line)) return line;
    const kept = [];
    return line.replace(/https:\/\/shedcloud\.dev\/pricing\b/g, (m) => `\u0001${kept.push(m) - 1}\u0001`)
      .replace(/https:\/\/shedcloud\.dev/g, site.origin)
      .replace(/\bshedcloud\.dev\b/g, site.host)
      .replace(/\bshedcloud\.app\b/g, site.appsHost)
      .replace(/\u0001(\d+)\u0001/g, (_, i) => kept[i]);
  }).join('\n');
}

const SOURCES = [];
for (const [section, slugs] of SECTIONS) {
  for (const slug of slugs) {
    const file = path.join(DIR, slug + '.md');
    if (fs.existsSync(file)) SOURCES.push({ section, slug, md: fs.readFileSync(file, 'utf8') });
  }
}
const order = SOURCES.map((d) => d.slug);

// Rendered once per set of addresses (Shed Cloud's, or a self-hosted server's).
const builds = new Map();
function build(site) {
  const key = site ? `${site.origin}|${site.host}|${site.appsHost}` : '';
  if (builds.has(key)) return builds.get(key);
  const pages = new Map();
  for (const { section, slug, md: source } of SOURCES) {
    const md = localize(source, site);
    pages.set(slug, { slug, section, md, ...render(md), url: slug === 'index' ? '/docs' : `/docs/${slug}` });
  }
  // One small index for the search box: every page and every heading, with a snippet.
  const search = JSON.stringify([...pages.values()].flatMap((d) => [
    { t: d.title, s: d.section, u: d.url, x: (d.description || d.lead).slice(0, 160) },
    ...d.searchable.map(([h, id, text]) => ({ t: h, p: d.title, s: d.section, u: `${d.url}#${id}`, x: text.trim().slice(0, 160) })),
  ])).replace(/</g, '\\u003c');
  const b = { pages, search };
  builds.set(key, b);
  return b;
}
build(null);

const NAV = [['/docs', 'Docs'], ['/', 'Product'], [REPO, 'GitHub']];

function sidebar(pages, current, { showSections }) {
  return SECTIONS.map(([section, slugs]) => {
    const items = slugs.filter((s) => pages.has(s)).map((s) => {
      const d = pages.get(s);
      const on = d === current;
      const subs = on && showSections ? `<ul class="nav-sub">${d.toc.filter(([l]) => l === 2).map(([, id, t]) => `<li><a href="#${id}">${t}</a></li>`).join('')}</ul>` : '';
      return `<li><a href="${d.url}"${on ? ' aria-current="page"' : ''}>${esc(d.nav || d.title)}</a>${subs}</li>`;
    }).join('');
    return items ? `<div class="nav-group"><div class="nav-head">${esc(section)}</div><ul>${items}</ul></div>` : '';
  }).join('');
}

const searchButton = `<button type="button" class="doc-search-btn" data-search-open><svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="7" cy="7" r="5" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M11 11l3.5 3.5" stroke="currentColor" stroke-width="1.6"/></svg><span>Search docs</span><kbd>/</kbd></button>`;

function article(pages, d) {
  const i = order.indexOf(d.slug);
  const prev = pages.get(order[i - 1]), next = pages.get(order[i + 1]);
  const tocItems = d.toc.filter(([l]) => l <= 3);
  const onThisPage = d.layout === 'reference' || tocItems.length < 2 ? '' : `<aside class="doc-toc" aria-label="On this page"><div class="nav-head">On this page</div><ul>${
    tocItems.map(([l, id, t]) => `<li class="l${l}"><a href="#${id}">${t}</a></li>`).join('')}</ul></aside>`;
  return `<article class="doc${d.layout === 'reference' ? ' is-reference' : ''}${d.slug === 'index' ? ' is-home' : ''}">
<header class="doc-head"><div class="doc-crumb">${esc(d.section)}</div><h1>${esc(d.title)}</h1>${d.description ? `<p class="doc-lead">${inline(d.description)}</p>` : ''}
<div class="doc-tools"><button type="button" class="doc-tool" data-copy-md="${d.url === '/docs' ? '/docs/index' : d.url}.md">Copy page as Markdown</button><a class="doc-tool" href="${d.url === '/docs' ? '/docs/index' : d.url}.md">View Markdown</a></div></header>
<div class="doc-body">${d.html}</div>
<footer class="doc-foot">
  <nav class="doc-pager" aria-label="Previous and next">${prev ? `<a href="${prev.url}" rel="prev"><span>Previous</span><b>${esc(prev.title)}</b></a>` : '<span></span>'}${next ? `<a href="${next.url}" rel="next" class="is-next"><span>Next</span><b>${esc(next.title)}</b></a>` : ''}</nav>
  <p class="doc-meta">Something wrong or missing? <a href="${REPO}/blob/main/docs/${d.slug}.md">Edit this page</a> or <a href="${REPO}/issues/new?title=${encodeURIComponent('Docs: ' + d.title)}">open an issue</a>.</p>
</footer>
</article>${onThisPage}`;
}

/** The HTML for /docs or /docs/<slug>, or null when there is no such doc. */
/** site: this server's addresses ({ origin, host, appsHost }), or null on Shed Cloud. */
export function docsPage(slug, user, site = null) {
  const { pages, search } = build(site);
  const d = pages.get(slug || 'index');
  if (!d) return null;
  const nav = sidebar(pages, d, { showSections: d.layout === 'reference' });
  const body = `${DOC_CSS}<div class="docs${d.layout === 'reference' ? ' has-ref' : ''}">
<aside class="doc-side" aria-label="Docs">${searchButton}<nav class="doc-nav">${nav}</nav></aside>
<details class="doc-menu"><summary><span>${esc(d.section)}</span> / ${esc(d.title)}</summary>${searchButton}<nav class="doc-nav">${nav}</nav></details>
${article(pages, d)}
</div>
<dialog class="doc-search" aria-label="Search the docs"><form method="dialog" class="doc-search-box"><input type="search" placeholder="Search the docs" aria-label="Search the docs" autocomplete="off" spellcheck="false"><button value="close" class="is-quiet is-small">Esc</button></form><ul role="listbox" aria-label="Results"></ul><p class="doc-search-hint"><kbd>↑</kbd><kbd>↓</kbd> to move, <kbd>Enter</kbd> to open</p></dialog>
<script type="application/json" id="doc-index">${search}</script>
<script>${DOC_JS}</script>`;
  return layout(d.slug === 'index' ? 'Docs' : `${d.title} · Docs`, body, user, { nav: NAV, wide: true, description: d.description || d.lead.slice(0, 160) });
}

/** The raw markdown for /docs/<slug>.md, for people and agents who want the source. */
export function docsMarkdown(slug, site = null) {
  const d = build(site).pages.get(slug);
  return d ? d.md : null;
}

/** /docs/llms.txt: a map of the docs for language models (https://llmstxt.org). */
export function llmsTxt(origin, site = null) {
  const { pages } = build(site);
  return `# Shed\n\n> Shed is the open alternative to Claude artifacts and ChatGPT Sites: it puts apps made with any AI on a real link with sign-in, a database per app, file uploads and live updates, shared like a doc. After publishing, an agent can ask the app's data exact questions, undo changes to it, and see the errors visitors' browsers hit (MCP tools query_app_data, undo_data_changes, app_problems).\n\nAgents deploying for a user for the first time: follow ${origin}/start.md (sign-in, deploy, share, step by step). Cloud Free is $0.\n\n` +
    SECTIONS.map(([section, slugs]) => `## ${section}\n\n` + slugs.filter((s) => pages.has(s)).map((s) => {
      const d = pages.get(s);
      return `- [${d.title}](${origin}/docs/${s}.md): ${d.description}`;
    }).join('\n')).join('\n\n') + '\n';
}

// ------------------------------------------------------------------ the look
const DOC_CSS = `<style>
.docs { display: grid; grid-template-columns: 232px minmax(0, 1fr) 208px; gap: 56px; align-items: start; padding-bottom: 40px }
.docs.has-ref { grid-template-columns: 232px minmax(0, 1fr) }
.doc-side { position: sticky; top: 20px; max-height: calc(100vh - 40px); overflow: auto; padding: 2px 6px 24px 2px; scrollbar-width: thin }
.doc-menu { display: none }
.nav-group + .nav-group { margin-top: 22px }
.nav-head { font: 500 11px/1 var(--mono); text-transform: uppercase; letter-spacing: .1em; color: var(--mute); margin-bottom: 8px }
.doc-nav ul, .doc-toc ul { list-style: none; margin: 0; padding: 0 }
.doc-nav a { display: block; padding: 5px 0 5px 12px; margin-left: -1px; border-left: 2px solid transparent; text-decoration: none; font-size: 15px; color: var(--ink-2) }
.doc-nav a:hover { background: none; color: var(--ink); border-left-color: var(--hair) }
.nav-sub a.is-active { color: var(--ink); border-left-color: var(--ink) }
.doc-nav a[aria-current] { color: var(--ink); font-weight: 650; border-left-color: var(--ink) }
.doc-nav li { border-left: 1px solid var(--hair) }
.nav-sub a { font-size: 13.5px; padding: 3px 0 3px 24px; color: var(--mute) }
.doc-search-btn { display: flex; align-items: center; gap: 8px; width: 100%; margin-bottom: 26px; padding: 9px 10px; background: var(--paper); color: var(--mute); border: 1.5px solid var(--hair); font: 400 14px/1 var(--sans); text-align: left }
.doc-search-btn:hover { background: var(--paper); color: var(--ink); border-color: var(--ink) }
.doc-search-btn svg { width: 15px; height: 15px; flex: none } .doc-search-btn span { flex: 1 }
kbd { font: 500 11px/1 var(--mono); padding: 3px 5px; border: 1px solid var(--hair); background: var(--paper-2); color: var(--ink-2) }

.doc { min-width: 0; max-width: 760px }
.doc.is-reference { max-width: 1080px }
.doc-crumb { font: 500 11.5px/1 var(--mono); text-transform: uppercase; letter-spacing: .1em; color: var(--mute); margin-bottom: 14px }
.doc-head h1 { font-size: clamp(36px, 4.6vw, 56px); line-height: .98; letter-spacing: -.025em; font-stretch: 118% }
.doc-lead { font-size: 20px; line-height: 1.5; color: var(--ink-2); max-width: 58ch; margin: 18px 0 0 }
.doc-tools { display: flex; gap: 14px; margin-top: 18px; flex-wrap: wrap }
.doc-tool { all: unset; cursor: pointer; font: 500 12px/1 var(--mono); color: var(--mute); text-decoration: underline; text-decoration-color: var(--hair); text-underline-offset: 4px }
.doc-tool:hover { color: var(--ink); text-decoration-color: currentColor }
.doc-tool:focus-visible { outline: 3px solid var(--signal); outline-offset: 2px }
.doc-head { padding-bottom: 26px; border-bottom: 2px solid var(--ink); margin-bottom: 8px }

.doc-body { font-size: 16.5px; line-height: 1.68 }
.doc-body > p, .doc-body li, .ref-text p { max-width: 68ch }
.doc-body p { margin: 14px 0 }
.doc-body h2 { font-size: 28px; line-height: 1.15; letter-spacing: -.015em; margin: 56px 0 6px; scroll-margin-top: 20px }
.doc-body h3 { font-size: 19px; line-height: 1.3; margin: 34px 0 4px; scroll-margin-top: 20px }
.doc-body h2 + p, .doc-body h3 + p { margin-top: 8px }
.doc-body .anchor { float: left; margin-left: -1.1em; width: 1.1em; text-decoration: none; color: var(--mute); opacity: 0; font-weight: 400 }
.doc-body h2:hover .anchor, .doc-body h3:hover .anchor, .anchor:focus { opacity: 1; background: none }
.doc-body ul, .doc-body ol { padding-left: 22px; margin: 12px 0 } .doc-body li { margin: 6px 0 } .doc-body li::marker { color: var(--mute) }
.doc-body code { font-size: .86em; padding: 2px 5px; line-height: 1; overflow-wrap: anywhere }
.doc-table code { overflow-wrap: anywhere }
.doc-body a code { text-decoration: inherit }
.doc-body b { font-weight: 650 }

/* Code */
.code { margin: 18px 0; background: #15140f; color: #e9e6dc; box-shadow: 0 0 0 1px var(--hair) }
.code figcaption { display: flex; justify-content: space-between; align-items: center; gap: 12px; padding: 8px 10px 8px 16px; border-bottom: 1px solid #2c2a23; font: 500 11.5px/1 var(--mono); letter-spacing: .06em; color: #a19d90 }
.code pre { margin: 0; padding: 14px 16px 16px; overflow-x: auto; font: 400 13.75px/1.7 var(--mono); tab-size: 2 }
.code pre code { background: none; padding: 0; font-size: inherit; color: inherit; overflow-wrap: normal }
.code-copy { font: 500 11px/1 var(--mono); text-transform: uppercase; letter-spacing: .08em; padding: 6px 8px; background: transparent; color: #e9e6dc; border: 1px solid rgba(233, 230, 220, .3) }
.code-copy:hover { background: var(--signal); color: #15140f; border-color: var(--signal) }
.tk-c, .tk-out { color: #8d897d } .tk-out { font-style: normal }
.tk-s { color: #b9d98c } .tk-k { color: #f2c200 } .tk-n { color: #f0a868 } .tk-f { color: #8fc7e8 }
.tk-tag { color: #f2c200 } .tk-a { color: #8fc7e8 } .tk-p { color: #f2c200; user-select: none }
@media (prefers-color-scheme: dark) { :root:not([data-theme=light]) .code, :root:not([data-theme=light]) .code-tabs [role=tab][aria-selected=true] { background: #1f1e18 } :root:not([data-theme=light]) .code figcaption { border-bottom-color: #34322a } }
:root[data-theme=dark] .code, :root[data-theme=dark] .code-tabs [role=tab][aria-selected=true] { background: #1f1e18 } :root[data-theme=dark] .code figcaption { border-bottom-color: #34322a }
.code-tabs { margin: 18px 0 } .code-tabs .code { margin: 0 }
.code-tabs [role=tablist] { display: flex; gap: 2px; overflow-x: auto }
.code-tabs [role=tab] { background: var(--paper-2); color: var(--ink-2); border: 0; padding: 9px 14px; font: 600 13.5px/1 var(--sans); white-space: nowrap }
.code-tabs [role=tab]:hover { background: var(--paper-2); color: var(--ink) }
.code-tabs [role=tab][aria-selected=true] { background: #15140f; color: #f2f0e9 }

/* Tables */
.doc-table { margin: 18px 0 }
.doc-table table { width: 100%; border-collapse: collapse; font-size: 15px; line-height: 1.55; border-top: 2px solid var(--ink) }
.doc-table th { text-align: left; font: 500 11px/1.2 var(--mono); text-transform: uppercase; letter-spacing: .09em; color: var(--mute); padding: 11px 16px 9px 0; border-bottom: 1px solid var(--ink) }
.doc-table td { padding: 11px 16px 11px 0; border-bottom: 1px solid var(--hair); vertical-align: top }
.doc-table td:first-child { min-width: 9ch; max-width: 30ch }
/* Tables wrap instead of scrolling sideways; on a phone each row stacks as label: value. */
@media (max-width: 640px) {
  .doc-table thead { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0) }
  .doc-table tr { display: block; padding: 10px 0; border-bottom: 1px solid var(--hair) }
  .doc-table td { display: block; padding: 3px 0; border: 0; max-width: none }
  .doc-table td:first-child { font-weight: 600; min-width: 0 }
  .doc-table td[data-label]:not(:first-child)::before { content: attr(data-label) ": "; font: 500 11px/1.2 var(--mono); text-transform: uppercase; letter-spacing: .08em; color: var(--mute) }
  .doc-table td:empty { display: none }
}

/* Callouts */
.callout { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: 14px; margin: 22px 0; padding: 14px 18px; background: var(--paper-2); border-left: 3px solid var(--ink-2) }
.callout.is-tip { border-left-color: var(--go) } .callout.is-warning { border-left-color: var(--signal) }
.callout-label { font: 600 11px/1.9 var(--mono); text-transform: uppercase; letter-spacing: .1em; color: var(--ink-2) }
.callout p { margin: 0 } .callout p + p { margin-top: 8px } .callout ul { margin: 4px 0 0 }

/* Cards */
.cards { display: grid; grid-template-columns: repeat(auto-fill, minmax(230px, 1fr)); gap: 14px; margin: 20px 0 8px }
.card { position: relative; display: grid; align-content: start; gap: 6px; padding: 18px 40px 20px 18px; border: 1.5px solid var(--ink); text-decoration: none; min-height: 118px }
.card b { font: 750 18px/1.2 var(--sans); font-stretch: 110% } .card span { font-size: 15px; line-height: 1.45; color: var(--ink-2) }
.card i { position: absolute; right: 16px; top: 16px; font-style: normal; transition: transform .15s }
.card:hover { background: var(--paper-2); color: var(--ink) } .card:hover i { transform: translateX(3px) }

/* Steps: numbered h2s down a rule */
.steps { counter-reset: step; position: relative }
.steps > h2 { counter-increment: step; display: flex; align-items: center; gap: 14px; font-size: 22px; margin-top: 44px }
.steps > h2::before { content: counter(step); display: inline-grid; place-items: center; width: 34px; height: 34px; flex: none; background: var(--ink); color: var(--paper); font: 600 15px/1 var(--mono) }
.steps > h2 .anchor { display: none }
.steps > h2 ~ :not(h2) { margin-left: 48px }
@media (max-width: 600px) { .steps > h2 ~ :not(h2) { margin-left: 0 } }

/* Reference: prose left, code right */
.ref { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 36px; padding: 6px 0 30px; border-bottom: 1px solid var(--hair) }
.ref h3 { font-size: 18px; margin-top: 28px }
.ref h3 code { background: none; padding: 0; font: 600 16.5px/1.4 var(--mono) }
.ref-code { padding-top: 26px } .ref-code .code:first-child { margin-top: 0 }
.ref-code:empty { display: none } .ref:has(.ref-code:empty) { grid-template-columns: minmax(0, 1fr) }
@media (min-width: 1100px) { .ref-code { position: sticky; top: 16px; align-self: start } }
@media (max-width: 1100px) { .ref { grid-template-columns: minmax(0, 1fr); gap: 0 } .ref-code { padding-top: 4px } }

/* On this page */
.doc-toc { position: sticky; top: 20px; max-height: calc(100vh - 40px); overflow: auto; font-size: 13.5px }
.doc-toc li a { display: block; padding: 4px 0 4px 12px; border-left: 2px solid var(--hair); text-decoration: none; color: var(--mute); line-height: 1.35 }
.doc-toc li.l3 a { padding-left: 24px }
.doc-toc a:hover { background: none; color: var(--ink) }
.doc-toc a.is-active { color: var(--ink); border-left-color: var(--ink); font-weight: 600 }

/* Footer */
.doc-foot { margin-top: 64px }
.doc-pager { display: grid; grid-template-columns: 1fr 1fr; gap: 14px }
.doc-pager a { display: grid; gap: 4px; padding: 16px 18px; border: 1.5px solid var(--hair); text-decoration: none }
.doc-pager a:hover { border-color: var(--ink); background: none; color: var(--ink) }
.doc-pager span { font: 500 11px/1 var(--mono); text-transform: uppercase; letter-spacing: .1em; color: var(--mute) }
.doc-pager b { font-size: 17px } .doc-pager .is-next { text-align: right; grid-column: 2 }
.doc-meta { margin-top: 22px; font-size: 14px; color: var(--mute) }

/* Search */
.doc-search { width: min(640px, calc(100vw - 32px)); max-height: min(560px, calc(100vh - 80px)); margin: 10vh auto auto; padding: 0; border: 2px solid var(--ink); background: var(--paper); color: var(--ink) }
.doc-search::backdrop { background: rgba(21, 20, 15, .45) }
.doc-search-box { display: flex; gap: 8px; padding: 10px; border-bottom: 1px solid var(--hair) }
.doc-search-box input::-webkit-search-cancel-button { appearance: none }
.doc-search-box input { flex: 1; border: 0; font-size: 18px; padding: 8px 6px; outline: none !important }
.doc-search ul { list-style: none; margin: 0; padding: 6px; overflow: auto; max-height: 420px }
.doc-search li a { display: grid; gap: 2px; padding: 10px 12px; text-decoration: none }
.doc-search li a b { font-weight: 650 } .doc-search li a small { font: 500 11px/1.3 var(--mono); text-transform: uppercase; letter-spacing: .08em }
.doc-search li a span { font-size: 14px; color: var(--ink-2); overflow: hidden; text-overflow: ellipsis; white-space: nowrap }
.doc-search li[aria-selected=true] a, .doc-search li a:hover { background: var(--paper-2); color: var(--ink) }
.doc-search mark { background: var(--signal); color: #15140f }
.doc-search-hint { margin: 0; padding: 8px 14px 10px; font-size: 12.5px; color: var(--mute); border-top: 1px solid var(--hair); max-width: none }
.doc-search .empty { padding: 18px 12px; color: var(--mute) }

/* Home */
.doc.is-home .doc-head h1 { font-size: clamp(40px, 5.4vw, 68px) }
.doc.is-home .doc-tools { display: none }

@media (max-width: 1240px) { .docs { grid-template-columns: 220px minmax(0, 1fr); gap: 44px } .doc-toc { display: none } }
@media (max-width: 860px) {
  .docs, .docs.has-ref { grid-template-columns: minmax(0, 1fr); gap: 20px }
  .doc-side { display: none }
  .doc-menu { display: block; border: 1.5px solid var(--ink); }
  .doc-menu summary { padding: 12px 14px; cursor: pointer; font-weight: 600; list-style: none; display: flex; gap: 6px }
  .doc-menu summary::-webkit-details-marker { display: none }
  .doc-menu summary::after { content: "Menu"; margin-left: auto; font: 500 11px/1.8 var(--mono); text-transform: uppercase; letter-spacing: .1em; color: var(--mute) }
  .doc-menu summary span { color: var(--mute); font-weight: 400 }
  .doc-menu[open] summary::after { content: "Close" }
  .doc-menu .doc-nav, .doc-menu .doc-search-btn { margin: 0 14px 16px; width: calc(100% - 28px) }
  .doc-body h2 { font-size: 24px }
  .doc-body .anchor { display: none }
  .callout { grid-template-columns: minmax(0, 1fr); gap: 4px }
  .doc-pager { grid-template-columns: 1fr } .doc-pager .is-next { grid-column: 1 }
}
</style>`;

const DOC_JS = `
(() => {
  // Copy buttons on code blocks
  document.addEventListener('click', async (e) => {
    const b = e.target.closest('.code-copy');
    if (b) { await navigator.clipboard.writeText(b.dataset.code); b.textContent = 'Copied'; setTimeout(() => (b.textContent = 'Copy'), 1400); return; }
    const m = e.target.closest('[data-copy-md]');
    if (m) { const t = await (await fetch(m.dataset.copyMd)).text(); await navigator.clipboard.writeText(t); m.textContent = 'Copied'; setTimeout(() => (m.textContent = 'Copy page as Markdown'), 1400); }
  });

  // Tabs: one choice applies to every tab group with the same names, and is remembered.
  const pick = (name, save) => {
    document.querySelectorAll('[data-tabs]').forEach((g) => {
      const tabs = [...g.querySelectorAll('[role=tab]')];
      const t = tabs.find((x) => x.dataset.tab === name); if (!t) return;
      tabs.forEach((x) => { const on = x === t; x.setAttribute('aria-selected', on); x.tabIndex = on ? 0 : -1; document.getElementById(x.getAttribute('aria-controls')).hidden = !on; });
    });
    if (save) try { localStorage.setItem('shed-docs-tab', name); } catch {}
  };
  try { const saved = localStorage.getItem('shed-docs-tab'); if (saved) pick(saved); } catch {}
  document.addEventListener('click', (e) => { const t = e.target.closest('[data-tabs] [role=tab]'); if (t) pick(t.dataset.tab, true); });
  document.addEventListener('keydown', (e) => {
    const t = e.target.closest('[data-tabs] [role=tab]'); if (!t || !['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
    const tabs = [...t.parentElement.children]; const n = tabs[(tabs.indexOf(t) + (e.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length];
    pick(n.dataset.tab, true); n.focus();
  });

  // On this page: highlight the section being read.
  const links = [...document.querySelectorAll('.doc-toc a, .nav-sub a')];
  if (links.length && 'IntersectionObserver' in window) {
    const heads = links.map((a) => document.getElementById(a.hash.slice(1))).filter(Boolean);
    const mark = () => {
      const top = heads.filter((h) => h.getBoundingClientRect().top < 140).pop() || heads[0];
      links.forEach((a) => a.classList.toggle('is-active', a.hash === '#' + top.id));
    };
    addEventListener('scroll', mark, { passive: true }); mark();
  }

  // Search
  const dlg = document.querySelector('.doc-search');
  const input = dlg.querySelector('input'), list = dlg.querySelector('ul');
  const index = JSON.parse(document.getElementById('doc-index').textContent);
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const hl = (s, terms) => terms.reduce((acc, t) => acc.replace(new RegExp('(' + t.replace(/[.*+?^\${}()|[\\]\\\\]/g, '\\\\$&') + ')', 'ig'), '\\u0001$1\\u0002'), esc(s)).replace(/\\u0001/g, '<mark>').replace(/\\u0002/g, '</mark>');
  let sel = 0, hits = [];
  const show = () => {
    const q = input.value.trim().toLowerCase();
    const terms = q.split(/\\s+/).filter(Boolean);
    if (!terms.length) { hits = index.filter((x) => !x.p).slice(0, 8); }
    else {
      hits = index.map((x) => {
        const t = x.t.toLowerCase(), all = (x.t + ' ' + (x.p || '') + ' ' + x.x).toLowerCase();
        if (!terms.every((w) => all.includes(w))) return null;
        let score = terms.reduce((s, w) => s + (t.includes(w) ? 10 : 0) + (t.startsWith(w) ? 5 : 0), 0) + (x.p ? 0 : 3);
        return [score, x];
      }).filter(Boolean).sort((a, b) => b[0] - a[0]).slice(0, 12).map((h) => h[1]);
    }
    sel = 0;
    list.innerHTML = hits.length ? hits.map((x, i) => '<li role="option" aria-selected="' + (i === 0) + '"><a href="' + x.u + '"><small class="sh-mute">' + esc(x.s + (x.p ? ' / ' + x.p : '')) + '</small><b>' + hl(x.t, terms) + '</b>' + (x.x ? '<span>' + hl(x.x, terms) + '</span>' : '') + '</a></li>').join('')
      : '<li class="empty">Nothing found for “' + esc(input.value) + '”. Try a shorter word.</li>';
  };
  const move = (d) => { const items = list.querySelectorAll('[role=option]'); if (!items.length) return; sel = (sel + d + items.length) % items.length; items.forEach((li, i) => li.setAttribute('aria-selected', i === sel)); items[sel].scrollIntoView({ block: 'nearest' }); };
  const open = () => { if (!dlg.open) { dlg.showModal(); input.value = ''; show(); input.focus(); } };
  document.querySelectorAll('[data-search-open]').forEach((b) => b.addEventListener('click', open));
  input.addEventListener('input', show);
  input.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); move(1); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); move(-1); }
    else if (e.key === 'Enter') { e.preventDefault(); const a = list.querySelectorAll('[role=option] a')[sel]; if (a) { dlg.close(); location.href = a.href; } }
  });
  dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); if (e.target.closest('a')) dlg.close(); });
  document.addEventListener('keydown', (e) => {
    const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName) || document.activeElement.isContentEditable;
    if ((e.key === '/' && !typing) || (e.key === 'k' && (e.metaKey || e.ctrlKey))) { e.preventDefault(); open(); }
  });
})();
`;
