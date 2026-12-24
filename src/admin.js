// /admin: how Shed is being used, person by person, for the people in SHED_ADMIN_EMAILS.
// One screen per question, in tabs: Overview (what's happening), People (who's doing what),
// Apps, Feedback, Errors and Teams. /admin/people/<id> is one person in full.
// Server-rendered from telemetry.usage() and insights.js; the same numbers are JSON at
// /api/admin/usage, /api/admin/people and /api/admin/people/<id>.
import { esc, layout, FEEDBACK_KINDS } from './pages.js';
import { STAGES, describe, groupOf } from './insights.js';
import { SOURCES, T } from './growth.js';
import { flagsTab, FLAGS_CSS, FLAGS_SCRIPT } from './admin-flags.js';

const CSS = `
main.page:has(.adm) { padding-top: 0 }
.adm { --row: 1px solid var(--hair); font-size: 14.5px; padding-bottom: 32px }
.adm a { text-underline-offset: 2px }
.adm .num { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap }
.adm .mono { font-family: var(--mono); font-size: 13px }
.adm .mute { color: var(--mute) }
.adm .bad { color: var(--stop) }
.adm h2 { font: 700 13px/1 var(--mono); text-transform: uppercase; letter-spacing: .08em; margin: 0 0 12px; display: flex; justify-content: space-between; gap: 12px; align-items: baseline }
.adm h2 a, .adm h2 small { font: 400 12.5px/1 var(--mono); text-transform: none; letter-spacing: 0; color: var(--mute) }

/* Header: title, tabs and the team toggle stay in view. */
.adm-head { position: sticky; top: 0; z-index: 5; background: var(--paper); display: flex; align-items: center; gap: 8px 28px; flex-wrap: wrap; padding: 14px 0 0; border-bottom: 2px solid var(--ink); margin-bottom: 22px }
.adm-head h1 { font: 800 22px/1 var(--sans); font-stretch: 112%; margin: 0 0 12px }
.adm-tabs { display: flex; gap: 2px; flex-wrap: wrap; align-self: flex-end }
.adm-tabs a { display: inline-flex; gap: 7px; align-items: baseline; padding: 9px 12px 10px; text-decoration: none; color: var(--ink-2); font-weight: 600; border-bottom: 3px solid transparent; margin-bottom: -2px }
.adm-tabs a:hover { color: var(--ink); background: var(--paper-2) }
.adm-tabs a[aria-current] { color: var(--ink); border-bottom-color: var(--signal) }
.adm-tabs b { font: 500 12px/1 var(--mono); color: var(--mute) } .adm-tabs b.hot { color: var(--paper); background: var(--stop); padding: 2px 5px }
.adm-tools { margin-left: auto; display: flex; gap: 16px; align-items: center; padding-bottom: 12px; font: 400 12.5px/1.2 var(--mono); color: var(--mute) }
.adm-tools label { display: inline-flex; gap: 6px; align-items: center; cursor: pointer; color: var(--ink-2) }
.adm-tools input { width: auto; accent-color: var(--ink) }
.js .tab:not(.is-on) { display: none }
.hide-admins .is-admin { display: none !important }
.hide-admins .g-in, body:not(.hide-admins) .g-ex { display: none }

/* KPI strip with a 14-day trend under each number. */
.kpis { display: grid; grid-template-columns: repeat(6, minmax(0, 1fr)); border-top: 2px solid var(--ink); border-bottom: 1px solid var(--ink); margin-bottom: 26px }
.kpis > div { padding: 12px 14px 12px; border-left: var(--row); display: grid; gap: 4px; align-content: start }
.kpis > div:first-child { border-left: 0; padding-left: 0 }
.kpis .n { font: 800 32px/1 var(--sans); font-stretch: 112%; font-variant-numeric: tabular-nums; display: flex; align-items: end; justify-content: space-between; gap: 10px }
.kpis .s { font: 400 12px/1.35 var(--mono); color: var(--mute) }
.kpis .spark { width: 84px; height: 24px; flex: none }
@media (max-width: 1100px) { .kpis { grid-template-columns: repeat(3, minmax(0, 1fr)) } .kpis > div:nth-child(4) { border-left: 0; padding-left: 0 } .kpis > div:nth-child(n+4) { border-top: var(--row) } }
@media (max-width: 620px) { .kpis { grid-template-columns: repeat(2, minmax(0, 1fr)) } .kpis > div { border-left: 0 !important; padding-left: 0 } }
.spark { display: flex; align-items: flex-end; gap: 1.5px } .spark i { flex: 1; background: var(--ink); min-height: 1px; opacity: .85 } .spark i.z { background: var(--hair) }
.spark.is-bad i:not(.z) { background: var(--stop) }

/* Overview: three columns that fit one screen. */
.ov { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1.15fr) minmax(0, 1.25fr); gap: 32px; align-items: start }
@media (max-width: 1180px) { .ov { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) } .ov > :last-child { grid-column: 1 / -1 } }
@media (max-width: 760px) { .ov { grid-template-columns: 1fr } }
.funnel { display: grid; gap: 9px; margin-bottom: 10px }
.funnel .row { display: grid; grid-template-columns: minmax(0, 1fr) 78px; gap: 4px 10px; align-items: center; font-size: 13.5px }
.funnel .bar { grid-column: 1 / -1; height: 8px; background: var(--paper-2) } .funnel .bar i { display: block; height: 100%; background: var(--ink) }
.funnel .pct { font: 500 12.5px/1 var(--mono); text-align: right }
.note { font: 400 12.5px/1.45 var(--mono); color: var(--mute); margin: 0 0 26px }
.mini { width: 100%; border-collapse: collapse; border-top: 1px solid var(--ink); table-layout: fixed }
.mini .w-strip { width: 168px } .mini .w-n { width: 64px } .mini .w-seen { width: 56px }
.mini td, .mini th { padding: 7px 10px 7px 0; border-bottom: var(--row); vertical-align: middle; font-size: 13.5px }
.mini th { font: 500 11px/1 var(--mono); text-transform: uppercase; letter-spacing: .08em; color: var(--mute); text-align: left; padding: 8px 10px 7px 0 }
.mini td:last-child, .mini th:last-child { padding-right: 0 }
.mini .cut { overflow: hidden; text-overflow: ellipsis; white-space: nowrap }
.feed { list-style: none; margin: 0; padding: 0; border-top: 1px solid var(--ink); max-height: min(560px, calc(100vh - 300px)); overflow-y: auto }
.feed li { display: grid; grid-template-columns: 46px minmax(0, 1fr); gap: 10px; padding: 7px 0; border-bottom: var(--row); font-size: 13.5px; line-height: 1.35 }
.feed time { font: 400 12px/1.5 var(--mono); color: var(--mute) }
.feed .cut { font: 400 12.5px/1.4 var(--mono); color: var(--mute); display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap }
.feed .g-trouble { color: var(--stop) }
.adm details { margin-top: 30px; border-top: 1px solid var(--ink) }
.adm summary { cursor: pointer; padding: 10px 0; font: 700 13px/1 var(--mono); text-transform: uppercase; letter-spacing: .08em }

/* 14 days of activity, one square a day. */
.strip { display: inline-grid; grid-auto-flow: column; grid-auto-columns: 9px; gap: 2px; vertical-align: middle }
.strip i { height: 14px; background: var(--ink) } .strip i.l0 { background: transparent; box-shadow: inset 0 0 0 1px var(--hair) }
.strip i.l1 { opacity: .22 } .strip i.l2 { opacity: .45 } .strip i.l3 { opacity: .7 } .strip i.l4 { opacity: 1 }

.stage { display: inline-block; font: 500 11px/1 var(--mono); text-transform: uppercase; letter-spacing: .06em; padding: 4px 6px 3px; white-space: nowrap; box-shadow: inset 0 0 0 1.25px currentColor }
.stage.s-reached { background: var(--go); color: var(--paper); box-shadow: none }
.stage.s-shared { background: var(--signal); color: #15140f; box-shadow: none }
.stage.s-published { background: var(--ink); color: var(--paper); box-shadow: none }
.stage.s-regular { color: var(--go) }
.stage.s-visitor { color: var(--ink-2) } .stage.s-signed_up { color: var(--mute) }
.dot { display: inline-block; width: 8px; height: 8px; border-radius: 50%; margin-right: 7px; vertical-align: 1px; box-shadow: inset 0 0 0 1.25px var(--mute) }
.dot.s-reached { background: var(--go); box-shadow: none } .dot.s-shared { background: var(--signal); box-shadow: none } .dot.s-published { background: var(--ink); box-shadow: none } .dot.s-regular { box-shadow: inset 0 0 0 1.25px var(--go) } .dot.s-visitor { box-shadow: inset 0 0 0 1.25px var(--ink-2) }
.tag { display: inline-block; font: 500 11px/1 var(--mono); padding: 3px 5px; margin: 0 3px 0 0; background: var(--paper-2); color: var(--ink-2); white-space: nowrap }
.tag.live::before { content: ""; display: inline-block; width: 6px; height: 6px; border-radius: 50%; background: var(--go); margin-right: 5px; vertical-align: 1px }

/* Growth tab: one section a question. */
.g-sec { margin: 0 0 44px } .g-sec > h2 { font: 800 22px/1.15 var(--sans); font-stretch: 110%; text-transform: none; letter-spacing: 0; display: block; margin: 0 0 4px }
.g-sec .decide { font: 400 13px/1.5 var(--mono); color: var(--mute); margin: 0 0 16px; max-width: none } .g-sec .decide b { color: var(--ink-2); font-weight: 500 }
.g-cols { display: grid; grid-template-columns: minmax(0, 1.3fr) minmax(0, 1fr); gap: 32px; align-items: start } @media (max-width: 900px) { .g-cols { grid-template-columns: 1fr } }
.sub-h { font: 700 12px/1 var(--mono); text-transform: uppercase; letter-spacing: .08em; margin: 22px 0 10px } .sub-h:first-child { margin-top: 0 }
.floor { font: 500 12px/1.4 var(--mono); color: var(--mute); border: 1px dashed var(--hair); padding: 8px 10px; margin: 10px 0 0 }
.tbl-wrap.flat { max-height: none } .tbl td.src { font-weight: 600 } .tbl td.tiny { font: 400 12.5px/1.4 var(--mono); color: var(--mute) }
.bar-s { display: block; height: 6px; background: var(--paper-2); margin-top: 5px } .bar-s i { display: block; height: 100%; background: var(--ink) }
@media (max-width: 620px) { .g-sec .mini { display: block; overflow-x: auto } .g-sec .mini td, .g-sec .mini th { white-space: nowrap } }
.tbl td.heat { background: color-mix(in srgb, var(--go) calc(var(--h) * 55%), transparent) }

/* Big tables: sticky header, sortable, rows open the person. */
.bar-tools { display: flex; flex-wrap: wrap; gap: 8px 14px; align-items: center; margin-bottom: 12px }
.bar-tools input[type=search] { width: 280px; padding: 8px 10px; font-size: 14px }
.chips { display: flex; flex-wrap: wrap; gap: 4px }
.chips button { padding: 6px 9px; font: 500 12.5px/1 var(--mono); background: transparent; color: var(--ink-2); border: 1px solid var(--hair) }
.chips button[aria-pressed=true] { background: var(--ink); color: var(--paper); border-color: var(--ink) }
.chips button b { font-weight: 500; opacity: .65; margin-left: 4px }
.count { font: 400 12.5px/1 var(--mono); color: var(--mute); margin-left: auto }
.tbl-wrap { overflow: auto; max-height: calc(100vh - 210px); border-top: 2px solid var(--ink); border-bottom: 1px solid var(--ink) }
.tbl { width: 100%; border-collapse: separate; border-spacing: 0 }
.tbl th { position: sticky; top: 0; z-index: 1; background: var(--paper); font: 500 11px/1.1 var(--mono); text-transform: uppercase; letter-spacing: .07em; color: var(--mute); text-align: left; padding: 10px 12px 8px 0; border-bottom: 1px solid var(--ink); white-space: nowrap; vertical-align: bottom }
.tbl th[data-sort] { cursor: pointer; user-select: none } .tbl th[data-sort]:hover { color: var(--ink) }
.tbl th[aria-sort=ascending]::after { content: " ↑" } .tbl th[aria-sort=descending]::after { content: " ↓" }
.tbl td { padding: 9px 12px 9px 0; border-bottom: var(--row); vertical-align: middle; font-size: 14px }
.tbl tr[data-href] { cursor: pointer } .tbl tbody tr:hover td { background: var(--paper-2) }
.tbl .sub { display: block; font: 400 12px/1.5 var(--mono); color: var(--mute); white-space: nowrap }
.tbl .email { font-weight: 600; color: var(--ink); text-decoration: none } .tbl .email:hover { text-decoration: underline }
.tbl .zero { color: var(--mute) }
.tbl td.msg { font: 400 12.5px/1.45 var(--mono); overflow-wrap: anywhere; min-width: 280px }

.two { display: grid; grid-template-columns: minmax(0, 1.7fr) minmax(0, 1fr); gap: 32px; align-items: start } @media (max-width: 900px) { .two { grid-template-columns: 1fr } }
.fb { list-style: none; margin: 0; padding: 0; border-top: 2px solid var(--ink) }
.fb li { display: grid; grid-template-columns: 170px minmax(0, 1fr) auto; gap: 16px; padding: 11px 0; border-bottom: var(--row) }
.fb li.is-done { opacity: .5 }
.fb .msg { white-space: pre-wrap; overflow-wrap: anywhere; margin: 4px 0 0; max-width: 90ch }
.fb .meta { font: 400 12.5px/1.5 var(--mono); color: var(--mute); overflow-wrap: anywhere }
@media (max-width: 700px) { .fb li { grid-template-columns: 1fr } }
.stack-sm { display: grid; gap: 10px; max-width: 520px }
.stack-sm label { display: grid; gap: 5px; font-size: 13.5px } .stack-sm input { padding: 8px 10px; font-size: 14.5px }

/* One person. */
.p-head { display: flex; flex-wrap: wrap; gap: 6px 14px; align-items: center; padding: 18px 0 14px; border-bottom: 2px solid var(--ink); margin-bottom: 18px }
.p-head h1 { font: 800 26px/1.1 var(--sans); font-stretch: 110%; margin: 0; overflow-wrap: anywhere }
.p-head > * { margin: 0 }
.p-head .back { flex-basis: 100%; font: 400 12.5px/1 var(--mono) }
.p-head .plan-set { flex-basis: 100%; display: flex; flex-wrap: wrap; gap: 8px 12px; align-items: center; font: 400 12.5px/1.5 var(--mono) }
.p-head .facts { flex-basis: 100%; font: 400 12.5px/1.5 var(--mono); color: var(--mute) }
.p-grid { display: grid; grid-template-columns: minmax(0, 1.75fr) minmax(300px, 1fr); gap: 32px; align-items: start }
@media (max-width: 980px) { .p-grid { grid-template-columns: 1fr } }
.p-grid section { margin-bottom: 26px }
.p-side { position: sticky; top: 12px }
.p-side .feed { max-height: calc(100vh - 330px) }
.chart { display: grid; grid-template-columns: repeat(var(--n), minmax(0, 1fr)); gap: 3px; height: 110px; align-items: end; border-bottom: 1px solid var(--ink) }
.chart > div { display: flex; flex-direction: column-reverse; height: 100%; justify-content: flex-start; min-width: 0 }
.chart > div:hover { background: var(--paper-2) }
.chart i { display: block; width: 100% }
.chart.is-short { height: 72px }
.c-4xx { background: var(--signal) } .c-5xx { background: var(--stop) } .c-ok { background: var(--ink) }
.spark.is-wide { width: 100%; height: 40px; gap: 1px }
.infra { display: grid; grid-template-columns: minmax(0, 1.2fr) minmax(0, 1fr) minmax(0, 1fr); gap: 32px; align-items: start }
@media (max-width: 1180px) { .infra { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) } .infra > :first-child { grid-column: 1 / -1 } }
@media (max-width: 760px) { .infra { grid-template-columns: 1fr } }
.infra section { margin-bottom: 24px }
.facts-line { font: 400 12.5px/1.6 var(--mono); color: var(--mute); margin: -14px 0 22px; max-width: none }
.facts-line b { color: var(--ink-2); font-weight: 500 }
.proc { display: grid; gap: 14px } .proc .row { display: grid; grid-template-columns: 112px minmax(0, 1fr) 72px; gap: 10px; align-items: end; font: 400 12.5px/1.2 var(--mono); color: var(--mute) } .proc .row b { color: var(--ink); font-weight: 500; text-align: right }
.c-build { background: var(--ink) } .c-share { background: var(--signal) } .c-use { background: var(--go) } .c-other { background: var(--mute); opacity: .55 } .c-trouble { background: var(--stop) }
.axis { display: flex; justify-content: space-between; font: 400 11.5px/1 var(--mono); color: var(--mute); margin-top: 6px }
.legend { display: flex; flex-wrap: wrap; gap: 4px 14px; font: 400 12px/1 var(--mono); color: var(--mute); margin-top: 10px }
.legend span[style*=transparent]::before { display: none }
.legend span::before { content: ""; display: inline-block; width: 9px; height: 9px; margin-right: 5px; vertical-align: -1px; background: var(--c) }
.empty { font: 400 13px/1.5 var(--mono); color: var(--mute); padding: 10px 0; margin: 0; max-width: none; border-top: 1px solid var(--ink) }
.kv { display: grid; grid-template-columns: 120px minmax(0, 1fr); border-top: 1px solid var(--ink); margin: 0 }
.kv dt, .kv dd { margin: 0; padding: 7px 0; border-bottom: var(--row); font-size: 13.5px } .kv dt { font: 500 11px/1.9 var(--mono); text-transform: uppercase; letter-spacing: .07em; color: var(--mute) }
`;

const n = (x) => Number(x || 0).toLocaleString('en-US');
const pct = (a, b) => (b ? Math.round((a / b) * 100) + '%' : '–');
const iso = (t) => new Date(t).toISOString().replace('T', ' ').slice(0, 16) + ' UTC';
const day = (t) => new Date(t).toISOString().slice(0, 10);
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
// "4 min", "3 h", "2 d", or a date once it's more than a month ago; the exact time is in the tooltip.
function ago(t, now = Date.now()) {
  if (!t) return '<span class="mute">never</span>';
  const s = Math.max(0, (now - t) / 1000);
  const txt = s < 60 ? 'now' : s < 3600 ? Math.floor(s / 60) + ' min' : s < 86400 ? Math.floor(s / 3600) + ' h' : s < 30 * 86400 ? Math.floor(s / 86400) + ' d'
    : (() => { const d = new Date(t); return `${d.getUTCDate()} ${MON[d.getUTCMonth()]}${d.getUTCFullYear() !== new Date(now).getUTCFullYear() ? ' ' + d.getUTCFullYear() : ''}`; })();
  return `<time datetime="${new Date(t).toISOString()}" title="${iso(t)}">${txt}</time>`;
}
const cell = (v, extra = '') => `<td class="num${v ? '' : ' zero'}${extra}" data-v="${Number(v) || 0}">${n(v)}</td>`;

const bytes = (b) => { if (b === null || b === undefined) return '–'; const u = ['B', 'KB', 'MB', 'GB', 'TB']; let i = 0; let x = Number(b); while (x >= 1024 && i < u.length - 1) { x /= 1024; i++; } return `${x >= 100 || i === 0 ? Math.round(x) : x.toFixed(1)} ${u[i]}`; };
const ms = (x) => (x === null || x === undefined ? '–' : x > 10000 ? '>10 s' : x >= 1000 ? (x / 1000).toFixed(1) + ' s' : `${Math.round(x * 10) / 10} ms`);
const dur = (sec) => { const d = Math.floor(sec / 86400), h = Math.floor((sec % 86400) / 3600), m = Math.floor((sec % 3600) / 60); return d ? `${d} d ${h} h` : h ? `${h} h ${m} min` : `${m} min`; };
const hhmm = (t) => new Date(t).toISOString().slice(11, 16);
// Stacked bars over time: each slot is { t, parts: [[class, value, label]] }.
function bars(slots, { short = false } = {}) {
  const max = Math.max(1, ...slots.map((x) => x.parts.reduce((a, [, v]) => a + v, 0)));
  return `<div class="chart${short ? ' is-short' : ''}" style="--n:${slots.length};gap:1px">${slots.map((x) => `<div title="${esc(x.title)}">${x.parts.map(([c, v]) => v ? `<i class="${c}" style="height:${(v / max) * 100}%"></i>` : '').join('')}</div>`).join('')}</div>`;
}
function spark(values, bad = false, wide = false) {
  const max = Math.max(1, ...values);
  return `<div class="spark${bad ? ' is-bad' : ''}${wide ? ' is-wide' : ''}" aria-hidden="true">${values.map((v) => `<i${v ? '' : ' class="z"'} style="height:${v ? Math.max(8, Math.round((v / max) * 100)) : 4}%"></i>`).join('')}</div>`;
}
function strip(values, firstDay) {
  const lvl = (v) => (v <= 0 ? 0 : v < 2 ? 1 : v < 5 ? 2 : v < 15 ? 3 : 4);
  const d0 = Date.parse(firstDay);
  return `<span class="strip" role="img" aria-label="${values.filter(Boolean).length} active days of ${values.length}">${values.map((v, i) => `<i class="l${lvl(v)}" title="${day(d0 + i * 864e5)}: ${v} action${v === 1 ? '' : 's'}"></i>`).join('')}</span>`;
}
const STAGE = Object.fromEntries(STAGES.map(([k, label, help]) => [k, { label, help }]));
const stage = (k) => `<span class="stage s-${esc(k)}" title="${esc(STAGE[k]?.help || '')}">${esc(STAGE[k]?.label || k)}</span>`;
const personUrl = (p) => `/admin/people/${encodeURIComponent(p.id || p.user_id)}`;
function tags(p) {
  return [p.admin ? '<span class="tag" title="In SHED_ADMIN_EMAILS">admin</span>' : p.ours ? '<span class="tag" title="A test account or one of our own">ours</span>' : '',
    ...(p.ai || []).map((a) => `<span class="tag${a.live ? ' live' : ''}" title="${a.live ? 'Connected now' : 'Connected once, not now'}">${esc(a.client)}</span>`),
    ...(p.teams || []).map((t) => `<span class="tag" title="Team ${esc(t.role)}">team ${esc(t.team)}</span>`)].join('');
}
// An event in plain words, with its app as a link.
function said(e, appUrl) {
  return esc(describe(e)).replaceAll('{app}', e.app ? `<a class="mono" href="${esc(appUrl(e.app))}">${esc(e.app)}</a>` : '');
}

const SCRIPT = `
document.documentElement.classList.add('js');
// Tabs follow the address (#people), so links and the back button work.
const tabs = [...document.querySelectorAll('.adm-tabs a')];
function show() {
  const id = (location.hash || '#growth').slice(1);
  const on = document.querySelector('.tab#' + CSS.escape(id)) ? id : 'growth';
  document.querySelectorAll('.tab').forEach((t) => t.classList.toggle('is-on', t.id === on));
  tabs.forEach((a) => a.toggleAttribute('aria-current', a.hash === '#' + on));
  window.scrollTo(0, 0);
}
history.scrollRestoration = 'manual';
addEventListener('hashchange', show); show(); addEventListener('load', () => setTimeout(() => window.scrollTo(0, 0)));
// Hide Shed's own admins everywhere, remembered in this browser.
const team = document.getElementById('hide-admins');
const applyTeam = () => { document.body.classList.toggle('hide-admins', !team.checked); localStorage.setItem('shed-admin-incl', team.checked ? '1' : '0'); filter(); };
team.checked = localStorage.getItem('shed-admin-incl') === '1';
team.addEventListener('change', applyTeam);
// Sort any .tbl by clicking a header: numbers by data-v, text by what it says.
document.querySelectorAll('.tbl th[data-sort]').forEach((th) => th.addEventListener('click', () => {
  const tb = th.closest('table').tBodies[0], i = th.cellIndex;
  const dir = th.getAttribute('aria-sort') === 'descending' ? 1 : -1;
  th.closest('tr').querySelectorAll('th').forEach((h) => h.removeAttribute('aria-sort'));
  th.setAttribute('aria-sort', dir === 1 ? 'ascending' : 'descending');
  const val = (r) => { const c = r.cells[i]; return c.dataset.v !== undefined ? Number(c.dataset.v) : c.textContent.trim().toLowerCase(); };
  [...tb.rows].sort((a, b) => { const x = val(a), y = val(b); return (x > y ? 1 : x < y ? -1 : 0) * dir; }).forEach((r) => tb.appendChild(r));
}));
// Rows open what they're about, unless a link in them was clicked.
document.querySelectorAll('tr[data-href]').forEach((r) => r.addEventListener('click', (e) => { if (!e.target.closest('a,button')) location.href = r.dataset.href; }));
// Search and stage filters, with counts that follow the admin toggle.
let stageOn = 'all';
function filter() {
  document.querySelectorAll('[data-filter]').forEach((tbl) => {
    const qv = (document.getElementById(tbl.dataset.filter)?.value || '').trim().toLowerCase();
    let shown = 0; const counts = {};
    for (const r of tbl.tBodies[0].rows) {
      const admin = !team.checked && r.classList.contains('is-admin');
      const hitQ = !qv || r.dataset.q.includes(qv);
      if (!admin && hitQ) counts[r.dataset.stage] = (counts[r.dataset.stage] || 0) + 1;
      const ok = !admin && hitQ && (tbl.id !== 'people-tbl' || stageOn === 'all' || r.dataset.stage === stageOn);
      r.hidden = !ok; if (ok) shown++;
    }
    const c = document.querySelector('[data-count="' + tbl.id + '"]'); if (c) c.textContent = shown + ' shown';
    if (tbl.id === 'people-tbl') document.querySelectorAll('#stages button').forEach((b) => {
      const k = b.dataset.stage; b.querySelector('b').textContent = k === 'all' ? Object.values(counts).reduce((a, x) => a + x, 0) : counts[k] || 0;
    });
  });
}
document.querySelectorAll('input[type=search]').forEach((i) => i.addEventListener('input', filter));
document.querySelectorAll('#stages button').forEach((b) => b.addEventListener('click', () => {
  stageOn = b.dataset.stage; document.querySelectorAll('#stages button').forEach((x) => x.setAttribute('aria-pressed', x === b)); filter();
}));
applyTeam();
`;

// ------------------------------------------------------------------ Growth
// A count, with its share beside it only when the base is big enough to mean something.
const SRC = Object.fromEntries(SOURCES.map(([k, label, help]) => [k, { label, help }])); SRC.unrecorded = { label: 'Not recorded', help: 'Signed up before sources were recorded, with no AI app connected on day one.' };
function rateCell(r, { word = 'not yet' } = {}) {
  if (!r || !r.b) return '<span class="mute">' + word + '</span>';
  return r.small ? n(r.a) + ' of ' + n(r.b) : n(r.a) + ' of ' + n(r.b) + '<span class="sub">' + r.pct + '%</span>';
}
const tooFew = (r) => (!r || !r.b ? 'not yet' : r.small ? 'too few to tell' : r.pct + '%');
// Visits to the public pages and the crawlers that read them, from our own counter (traffic.js).
const BOT_WORD = { training: 'Training', search: 'Search', user: 'Asked by a person', other: 'Other' };
export function trafficSection(t) {
  if (!t) return '';
  const rate = t.visitor_days_30 >= T.floor ? (t.signups / t.visitor_days_30 * 100).toFixed(1) + ' per 100 visits' : 'too few visits to tell';
  const empty = '<p class="empty">Nothing yet.</p>';
  const tbl = (head, rows) => rows.length ? '<table class="mini"><thead><tr>' + head + '</tr></thead><tbody>' + rows.join('') + '</tbody></table>' : empty;
  return '<div class="g-sec"><h2>Visitors to the public site</h2><p class="decide"><b>Decision:</b> which page and which link bring people in. <b>Looks at:</b> the last ' + t.days + ' days of visits to the home page, use cases, docs and pricing. A visit is one browser on one day; nobody is named and nothing is kept for more than 13 months.</p>' +
  '<div class="kpis">' +
  '<div><span class="sh-label">Visits, 7 days</span><div class="n"><span>' + n(t.visitor_days_7) + '</span></div></div>' +
  '<div><span class="sh-label">Visits, ' + t.days + ' days</span><div class="n"><span>' + n(t.visitor_days_30) + '</span></div><div class="s">' + n(t.page_views) + ' page views</div></div>' +
  '<div><span class="sh-label">Sign-ups, ' + t.days + ' days</span><div class="n"><span>' + n(t.signups) + '</span></div><div class="s">' + esc(rate) + '</div></div>' +
  '</div>' +
  '<div class="g-cols"><div><h3 class="sub-h">Where visits start</h3>' +
  tbl('<th>Page</th><th class="num" style="width:70px">Visits</th><th class="num" style="width:80px">Sign-ups</th>', t.pages.map((r) => '<tr><td class="cut mono">' + esc(r.page) + '</td><td class="num">' + n(r.visitors) + '</td><td class="num' + (r.signups ? '' : ' zero') + '">' + n(r.signups) + '</td></tr>')) +
  '<h3 class="sub-h">Campaigns</h3>' +
  tbl('<th>utm_campaign</th><th class="num" style="width:70px">Visits</th><th class="num" style="width:80px">Sign-ups</th>', t.campaigns.map((r) => '<tr><td class="cut mono">' + esc(r.campaign) + '</td><td class="num">' + n(r.visitors) + '</td><td class="num' + (r.signups ? '' : ' zero') + '">' + n(r.signups) + '</td></tr>')) +
  '</div><div><h3 class="sub-h">Where visitors come from</h3>' +
  tbl('<th>Source</th><th class="num" style="width:70px">Visits</th>', t.sources.map((r) => '<tr><td>' + esc(SRC[r.src]?.label || r.src) + '</td><td class="num">' + n(r.visitors) + '</td></tr>')) +
  '<h3 class="sub-h">Other websites sending visitors</h3>' +
  tbl('<th>Site</th><th class="num" style="width:70px">Visits</th>', t.referrers.map((r) => '<tr><td class="cut mono">' + esc(r.host) + '</td><td class="num">' + n(r.visitors) + '</td></tr>')) +
  '</div></div>' +
  '<h3 class="sub-h">Crawlers and AI assistants</h3>' +
  '<div class="tbl-wrap flat">' + tbl('<th>Crawler</th><th style="width:130px">What it does</th><th class="num" style="width:64px">Hits</th><th style="width:96px">Last seen</th><th>Read most</th>', t.bots.map((b) => '<tr><td class="mono">' + esc(b.agent) + '</td><td>' + esc(BOT_WORD[b.cls] || b.cls) + '</td><td class="num">' + n(b.hits) + '</td><td class="mono">' + esc(b.last) + '</td><td class="cut mono">' + b.files.map(esc).join(', ') + '</td></tr>')) + '</div>' +
  '<p class="note" style="margin-top:8px">Counted by the name a crawler gives itself, which can be faked. Training crawlers collect pages for models; search crawlers feed an assistant\'s index; "asked by a person" means someone asked an assistant about a page. Counting started ' + esc(t.since || 'today') + '.</p></div>';
}
// One view of the Growth tab: the numbers without our own accounts, or with them.
function growthView(g, { cls, infra, errors, now, appUrl }) {
  const k = (label, value, sub) => '<div><span class="sh-label">' + label + '</span><div class="n"><span>' + value + '</span></div><div class="s">' + sub + '</div></div>';
  const wk = g.weekly, maxW = Math.max(1, ...wk.map((w) => w.active));
  const wkBars = '<div class="chart" style="--n:' + wk.length + ';height:120px">' + wk.map((w) => '<div title="Week of ' + esc(w.week) + ': ' + w.active + ' people"><i class="c-ok" style="height:' + (w.active / maxW) * 100 + '%"></i></div>').join('') + '</div><div class="axis">' + wk.map((w, i) => '<span>' + (i % 2 ? '' : esc(w.week.slice(5))) + '</span>').join('') + '</div>';
  const heat = (c) => c && c.b ? '<td class="num heat" style="--h:' + (c.a / c.b).toFixed(2) + '">' + n(c.a) + ' of ' + n(c.b) + '</td>' : '<td class="num zero">not yet</td>';
  const oldest = g.retention.length ? g.retention[g.retention.length - 1] : null;
  const src = g.sources, srcMax = Math.max(1, ...src.map((x) => x.signups));
  const cut = (r) => (r.b >= T.floor ? '<span class="sub">' + Math.round((r.a / r.b) * 100) + '%</span>' : '');
  const recorded = src.filter((x) => x.source !== 'unrecorded').reduce((a, x) => a + x.signups, 0), inferred = src.reduce((a, x) => a + (x.inferred || 0), 0), unrec = src.find((x) => x.source === 'unrecorded')?.signups || 0;
  const real = g.real_list;
  return '<div class="' + cls + '">' +
  '<div class="kpis">' +
  k('Real users', n(g.real_users), '+' + n(g.real_new_week) + ' this week · of ' + n(g.outside_signups) + ' people') +
  k('Active, this week', n(g.active.week), n(g.active.day) + ' today · ' + n(g.active.month) + ' in 30 d') +
  k('Came back', tooFew(g.came_back) === 'too few to tell' || !g.came_back.b ? n(g.came_back.a) + '<small class="mute" style="font-size:15px"> of ' + n(g.came_back.b) + '</small>' : g.came_back.pct + '%', n(g.came_back.a) + ' of ' + n(g.came_back.b) + ' people 2+ weeks old were active after week one') +
  k('Paying', n(g.paying), 'active Stripe subscriptions' + (g.comped ? ' · ' + n(g.comped) + ' comped, not counted' : '')) +
  k('Self-served', n(g.self_served), 'published and shared within ' + T.selfServeDays + ' days, no outreach needed') +
  k('Errors, 24 h', n(errors || 0), infra ? 'disk ' + Math.round(infra.disk.used_ratio * 100) + '% · database ' + bytes(infra.database.file_bytes) : '') +
  '</div>' +

  '<div class="g-sec"><h2>1 · Is it worth keeping up?</h2><p class="decide"><b>Decision:</b> keep running it as is, spend on it, or pause. <b>Looks at:</b> real people, by week, and what they come back to.</p>' +
  '<div class="g-cols"><div><h3 class="sub-h">Active people per week</h3>' + wkBars +
  '<p class="note" style="margin-top:8px">Counts, not rates. Active means they published, shared, added entries or opened a shared app that week. Signing in alone doesn\'t count.</p>' +
  '<h3 class="sub-h">Retention by sign-up week</h3>' +
  (g.retention.length ? '<div class="tbl-wrap flat"><table class="tbl"><thead><tr><th>Signed up, week of</th><th class="num">People</th><th class="num">Published</th><th class="num">Week 1</th><th class="num">Week 2</th><th class="num">Week 3</th><th class="num">Week 4</th></tr></thead><tbody>' +
    g.retention.map((r) => '<tr><td class="mono">' + esc(r.week) + '</td>' + cell(r.people) + cell(r.published) + r.windows.map(heat).join('') + '</tr>').join('') + '</tbody></table></div>' : '<p class="empty">Nobody has signed up yet.</p>') +
  '<p class="floor">Still using at 4 weeks: <b>' + (g.kept_4w.b ? (g.kept_4w.small ? 'too few to tell' : g.kept_4w.pct + '%') : 'too few to tell') + '</b>. ' + n(g.kept_4w.a) + ' of ' + n(g.kept_4w.b) + ' people are old enough' + (g.kept_4w.small ? '; a rate shows from ' + T.floor + '.' : '.') + (oldest ? '' : '') + ' Each cell counts the people who are old enough to have that week.</p>' +
  '</div><div><h3 class="sub-h">Apps people come back to</h3>' +
  (g.repeat.length ? '<table class="mini"><thead><tr><th>App</th><th class="num" style="width:58px" title="Signed-in people other than the owner and us, 30 days">People</th><th class="num" style="width:54px" title="Days with a visit, 30 days">Days</th><th class="num" style="width:58px" title="Anonymous visitor-days, bots left out, 30 days">Anon</th></tr></thead><tbody>' +
    g.repeat.map((a) => '<tr><td class="cut mono"><a href="' + esc(appUrl(a.slug)) + '">' + esc(a.slug) + '</a>' + (a.owner_ours ? ' <span class="tag" title="Owned by one of us">ours</span>' : '') + '</td>' + '<td class="num">' + n(a.people) + '</td><td class="num">' + n(a.days) + '</td><td class="num">' + n(a.anon) + '</td></tr>').join('') + '</tbody></table>' : '<p class="empty">No app has been opened by someone outside yet.</p>') +
  '<p class="note" style="margin-top:8px">Counted whoever owns the app. Our own people count as owners, never as the ones using it.</p>' +
  '<h3 class="sub-h">What it takes to run</h3><dl class="kv"><dt>Disk</dt><dd>' + (infra?.disk ? Math.round(infra.disk.used_ratio * 100) + '% used' : '–') + '</dd><dt>Database</dt><dd>' + (infra ? bytes(infra.database.file_bytes) : '–') + '</dd><dt>Errors</dt><dd>' + n(errors || 0) + ' in 24 hours</dd></dl>' +
  '</div></div></div>' +

  '<div class="g-sec"><h2>2 · How do people find Shed?</h2><p class="decide"><b>Decision:</b> which door to invest in, and where to put our outreach. <b>Looks at:</b> where each sign-up came from, and how far each source gets.</p>' +
  '<div class="tbl-wrap flat"><table class="tbl"><thead><tr><th>Source</th><th class="num">Signed up</th><th class="num">Published</th><th class="num">Shared</th><th class="num">Reached</th><th class="num">Self-served</th></tr></thead><tbody>' +
  src.map((x) => '<tr><td class="src" title="' + esc(SRC[x.source]?.help || '') + '">' + esc(SRC[x.source]?.label || x.source) + (x.inferred ? ' <span class="tag" title="' + x.inferred + ' of these are worked out from the AI app they connected">inferred</span>' : '') + '<span class="bar-s"><i style="width:' + Math.round((x.signups / srcMax) * 100) + '%"></i></span></td><td class="num' + (x.signups ? '' : ' zero') + '">' + n(x.signups) + '</td>' +
    [x.published, x.shared, x.reached].map((v) => '<td class="num' + (v ? '' : ' zero') + '">' + n(v) + (x.signups >= T.floor ? cut({ a: v, b: x.signups }) : '') + '</td>').join('') + cell(x.self_served) + '</tr>').join('') +
  '</tbody></table></div>' +
  '<p class="floor">A share shows only where ' + T.floor + ' or more people signed up; below that you see the count. ' + n(recorded - inferred) + ' sign-ups have a recorded source, ' + n(inferred) + ' are worked out from the AI app they connected, ' + n(unrec) + ' are unknown. ChatGPT counts the directory and connectors added by hand together.</p>' +
  '<h3 class="sub-h">Self-served: published and shared within ' + T.selfServeDays + ' days, on their own</h3>' +
  (g.self_served_list.length ? '<table class="mini"><thead><tr><th>Person</th><th style="width:120px">Source</th><th class="num" style="width:104px">First publish</th><th class="num" style="width:60px">Apps</th><th class="num" style="width:104px">Others on it</th></tr></thead><tbody>' +
    g.self_served_list.map((p) => '<tr><td class="cut"><a href="' + personUrl(p) + '">' + esc(p.email) + '</a></td><td>' + esc(SRC[p.source]?.label || p.source) + '</td><td class="num">day ' + n(p.publish_day) + '</td><td class="num">' + n(p.apps) + '</td><td class="num">' + n(p.others) + '</td></tr>').join('') + '</tbody></table>' : '<p class="empty">Nobody yet.</p>') +
  '</div>' +

  '<div class="g-sec"><h2>3 · What are people building?</h2><p class="decide"><b>Decision:</b> which kind of app to make easier, and what to show first. <b>Looks at:</b> kinds, volume and who opens them. Counts only, never what\'s inside.</p>' +
  '<div class="g-cols"><div><div class="tbl-wrap flat"><table class="tbl"><thead><tr><th>Kind of app</th><th class="num">Apps</th><th class="num">Builders</th><th class="num">Entries</th><th class="num" title="Signed-in people outside, 30 days">People opening</th><th class="num" title="Anonymous visitor-days, 30 days">Anon</th></tr></thead><tbody>' +
  g.kinds.map((x) => '<tr><td class="src">' + esc(x.label) + '</td>' + cell(x.apps) + cell(x.builders) + cell(x.entries) + cell(x.people) + cell(x.anon) + '</tr>').join('') + '</tbody></table></div>' +
  '<p class="note" style="margin-top:8px">Worked out from how an app is shared and whether others add entries, never from its content. "Unclear" is shown rather than guessed.</p></div>' +
  '<div><h3 class="sub-h">Data volume</h3><dl class="kv"><dt>Entries</dt><dd>' + n(g.entries.total) + ' across ' + n(g.entries.apps) + ' apps' + (g.entries.apps ? ' <span class="mute mono">· median ' + n(g.entries.median) + ' per app</span>' : '') + '</dd>' + (g.entries.most ? '<dt>Most</dt><dd>' + n(g.entries.most.n) + ' in one app <span class="mute mono">(' + esc((g.kinds.find((x) => x.kind === g.entries.most.kind) || {}).label || '') + ')</span></dd>' : '') + '</dl>' +
  '<h3 class="sub-h">Built with</h3>' + (g.built_with.length ? '<dl class="kv">' + g.built_with.map((b) => '<dt>' + esc(b.client) + '</dt><dd>' + n(b.apps) + ' apps · ' + n(b.people) + ' people</dd>').join('') + '</dl>' : '<p class="empty">No apps yet.</p>') +
  '<p class="note" style="margin-top:8px">The AI app that published each app, or the one the owner had connected.</p></div></div></div>' +

  '<div class="g-sec"><h2>4 · Is there product-market fit?</h2><p class="decide"><b>Decision:</b> push on growth, or fix the product first. <b>Looks at:</b> who comes back, who pays, and how people say they\'d feel if Shed went away.</p>' +
  '<div class="tbl-wrap flat"><table class="tbl"><thead><tr><th>Signal</th><th class="num">Now</th><th>How to read it</th></tr></thead><tbody>' +
  '<tr><td class="src">Still using at 4 weeks</td><td class="num">' + (g.kept_4w.b && !g.kept_4w.small ? g.kept_4w.pct + '%<span class="sub">' + n(g.kept_4w.a) + ' of ' + n(g.kept_4w.b) + '</span>' : 'too few to tell') + '</td><td>Active in the 7 days from day 28. ' + n(g.kept_4w.b) + ' people are old enough; a rate shows from ' + T.floor + '.</td></tr>' +
  '<tr><td class="src">Came back</td><td class="num">' + (g.came_back.small ? n(g.came_back.a) + ' of ' + n(g.came_back.b) : rateCell(g.came_back)) + '</td><td>People 2+ weeks old who were active after their first week.' + (g.came_back.small ? ' Under ' + T.floor + ' people, so no percentage.' : '') + '</td></tr>' +
  '<tr><td class="src">Paying</td><td class="num">' + n(g.paying) + '</td><td>Active Stripe subscriptions only.' + (g.comped ? ' ' + n(g.comped) + ' on a plan set by hand, shown as comped.' : '') + '</td></tr>' +
  '<tr><td class="src">Very disappointed if Shed went away</td><td class="num">too few to tell</td><td>' + n(g.ellis.n) + ' answers so far. The usual bar is 40% of 30 or more answers.</td></tr>' +
  '</tbody></table></div>' +
  '<h3 class="sub-h">The real users, and why each counts</h3>' +
  (real.length ? '<table class="mini"><thead><tr><th>Person</th><th style="width:130px">Stage</th><th>Why</th><th class="num" style="width:56px">Seen</th></tr></thead><tbody>' +
    real.map((p) => '<tr class="' + (p.ours ? 'is-admin' : '') + '"><td class="cut"><a href="' + personUrl(p) + '">' + esc(p.email) + '</a></td><td>' + stage(p.stage) + '</td><td>' + esc(p.why) + '</td><td class="num mono">' + ago(p.last_seen, now) + '</td></tr>').join('') + '</tbody></table>' : '<p class="empty">No real users yet: someone outside who uses an app, or keeps coming back to a shared one.</p>') +
  '<p class="note" style="margin-top:8px">A real user is someone outside our team whose app others really use (a signed-in person, or ' + T.anonVisitorDays + '+ anonymous visitor-days over ' + T.anonDays + '+ days), or who opened shared apps on ' + T.regularDays + '+ days. The People tab, the funnel and the Growth sync use the same rule.</p></div>' +
  '</div>';
}

export function adminPage(u, user, cfg = {}, teams = [], feedback = { items: [], counts: [] }, x = {}) {
  const now = Date.parse(u.generated_at);
  const people = x.people?.people || [];
  const firstDay = x.people?.first_day || u.daily[0]?.day;
  const apps = x.apps || [];
  const feed = x.feed || [];
  const appUrl = x.appUrl || ((slug) => `/apps/${encodeURIComponent(slug)}`);
  const f = u.funnel;
  const col = (k) => u.daily.map((d) => d[k]);
  const last7 = (k) => u.daily.slice(-7).reduce((a, d) => a + (d[k] || 0), 0);
  const openFb = feedback.counts.reduce((a, c) => a + (c.open || 0), 0);
  const adminIds = new Set(people.filter((p) => p.ours).map((p) => p.id));
  const slugsBy = new Map(); for (const a of apps) slugsBy.set(a.owner_id, [...(slugsBy.get(a.owner_id) || []), a.slug]);

  const head = `<div class="adm-head"><h1>Admin</h1>
<nav class="adm-tabs" aria-label="Admin sections">
  <a href="#growth">Growth</a>
  <a href="#overview">Overview</a>
  <a href="#people">People <b>${n(people.length || u.totals.users)}</b></a>
  <a href="#apps">Apps <b>${n(u.totals.apps)}</b></a>
  <a href="#feedback">Feedback <b${openFb ? ' class="hot" title="Open"' : ''}>${n(openFb)}</b></a>
  <a href="#errors">Errors <b${u.errors.day ? ' class="hot" title="Last 24 hours"' : ''}>${n(u.errors.day)}</b></a>
  <a href="#infra">Infra${x.infra?.requests.last_hour.e5 ? ` <b class="hot" title="Server errors, last hour">${n(x.infra.requests.last_hour.e5)}</b>` : ''}</a>
  <a href="#teams">Teams <b>${n(teams.length)}</b></a>
  <a href="#flags">Flags</a>
</nav>
<div class="adm-tools"><label title="Our admins, their +aliases, the review login and the test accounts are left out by default"><input type="checkbox" id="hide-admins"> Include our team and test accounts</label><span>${esc(u.generated_at.replace('T', ' ').slice(0, 16))} UTC</span></div>
</div>`;

  // ------------------------------------------------------------------ growth
  const gx = x.growth, gctx = { infra: x.infra, errors: u.errors.day, now, appUrl };
  const growthTab = gx ? `<section class="tab" id="growth">${trafficSection(x.traffic)}${growthView(gx.excluding, { ...gctx, cls: 'g-ex' })}${growthView(gx.including, { ...gctx, cls: 'g-in' })}</section>` : '';

  // ---------------------------------------------------------------- overview
  const steps = [['Signed up, last 30 days', f.signed_up], ['Published an app', f.deployed], ['Shared it', f.shared], ['Someone else really used it', f.opened_by_someone_else]];
  const kpi = (label, value, sub, values, bad) => `<div><span class="sh-label">${label}</span><div class="n${bad ? ' bad' : ''}"><span>${value}</span>${spark(values, bad)}</div><div class="s">${sub}</div></div>`;
  const active = [...people].sort((a, b) => b.last_seen - a.last_seen).slice(0, 16);
  const overview = `<section class="tab" id="overview">
<div class="kpis">
  ${kpi('People', n(u.totals.users), `+${n(u.signups.day)} today · +${n(u.signups.week)} this week`, col('signups'))}
  ${kpi('Active, 7 days', n(u.active_users.week), `${n(u.active_users.day)} today · ${n(u.active_users.month)} in 30 d`, col('active'))}
  ${kpi('Publishes, 7 days', n(u.deploys.week), `${n(u.totals.apps)} apps by ${n(u.totals.publishers)} ${u.totals.publishers === 1 ? 'person' : 'people'}`, col('deploys'))}
  ${kpi('Shares, 7 days', n(last7('shares')), `${n(f.shared)} of ${n(f.signed_up)} new people shared`, col('shares'))}
  ${kpi('Opened by others, 7 d', n(last7('opens')), `${n(f.opened_by_someone_else)} new people reached someone`, col('opens'))}
  ${kpi('Errors, 24 h', n(u.errors.day), `${n(u.errors.week)} this week${u.disk ? ` · disk ${Math.round(u.disk.used_ratio * 100)}%` : ''}`, col('errors'), u.errors.day > 0)}
</div>
<div class="ov">
<div>
  <h2>Activation <small>new people, 30 days</small></h2>
  <div class="funnel">${steps.map(([label, v]) => `<div class="row"><span>${esc(label)}</span><span class="pct">${n(v)} · ${pct(v, f.signed_up)}</span><div class="bar"><i style="width:${f.signed_up ? Math.round((v / f.signed_up) * 100) : 0}%"></i></div></div>`).join('')}</div>
  <p class="note">Median sign-up to first publish: ${u.median_minutes_to_first_deploy === null ? 'no publishes yet' : esc(u.median_minutes_to_first_deploy) + ' min'}.</p>
  <h2>Most opened apps <small>7 days</small></h2>
  ${u.top_apps.length ? `<table class="mini"><thead><tr><th>App</th><th class="num w-n">People</th><th class="num w-n">Opens</th></tr></thead><tbody>${u.top_apps.slice(0, 6).map((a) => `<tr><td class="cut mono"><a href="${esc(appUrl(a.app))}">${esc(a.app)}</a></td><td class="num">${n(a.people)}</td><td class="num">${n(a.opens)}</td></tr>`).join('')}</tbody></table>` : '<p class="empty">Nobody has opened an app someone shared with them yet.</p>'}
</div>
<div>
  <h2>Who's been around <a href="#people">all people →</a></h2>
  ${active.length ? `<table class="mini"><thead><tr><th>Person</th><th class="w-strip">Last 14 days</th><th class="num w-seen">Seen</th></tr></thead><tbody>${active.map((p) => `<tr class="${p.ours ? 'is-admin' : ''}"><td class="cut"><span class="dot s-${esc(p.stage)}" title="${esc(STAGE[p.stage]?.label || '')}"></span><a href="${personUrl(p)}">${esc(p.email)}</a></td><td>${strip(p.activity, firstDay)}</td><td class="num mono">${ago(p.last_seen, now)}</td></tr>`).join('')}</tbody></table>` + `<p class="legend" style="margin-top:8px">${STAGES.map(([k, label]) => `<span style="--c:transparent"><i class="dot s-${k}"></i>${esc(label)}</span>`).join('')}</p>` : '<p class="empty">Nobody yet.</p>'}
</div>
<div>
  <h2>Live <small>latest first</small></h2>
  ${feed.length ? `<ul class="feed">${feed.map((e) => `<li class="${adminIds.has(e.user_id) ? 'is-admin' : ''}"><span class="mono mute">${ago(e.at, now)}</span><div><span class="g-${groupOf(e.kind)}">${said(e, appUrl)}</span>${e.email ? `<a class="cut" href="${personUrl(e)}">${esc(e.email)}</a>` : '<span class="cut">someone not signed in</span>'}</div></li>`).join('')}</ul>` : '<p class="empty">Nothing has happened yet.</p>'}
</div>
</div>
<details><summary>Day by day, last ${u.daily.length} days</summary>
<div class="tbl-wrap" style="max-height:none"><table class="tbl"><thead><tr><th>Day</th>${['Sign-ups', 'Active', 'Publishes', 'Shares', 'Opens by others', 'Limits hit', 'Errors'].map((h) => `<th class="num">${h}</th>`).join('')}</tr></thead><tbody>
${[...u.daily].reverse().map((d) => `<tr><td class="mono">${esc(d.day)}</td>${['signups', 'active', 'deploys', 'shares', 'opens', 'limits', 'errors'].map((k) => cell(d[k], k === 'errors' && d[k] ? ' bad' : '')).join('')}</tr>`).join('')}
</tbody></table></div></details>
</section>`;

  // ------------------------------------------------------------------ people
  const peopleTab = `<section class="tab" id="people">
<div class="bar-tools">
  <input type="search" id="people-q" placeholder="Find a person or app" aria-label="Find a person or app">
  <div class="chips" id="stages" role="group" aria-label="Stage"><button type="button" data-stage="all" aria-pressed="true">All<b></b></button>${STAGES.map(([k, label, help]) => `<button type="button" data-stage="${k}" aria-pressed="false" title="${esc(help)}">${esc(label)}<b></b></button>`).join('')}</div>
  <span class="count" data-count="people-tbl"></span>
</div>
${people.length ? `<div class="tbl-wrap"><table class="tbl" id="people-tbl" data-filter="people-q"><thead><tr>
<th data-sort>Person</th><th data-sort title="How far they've got">Stage</th><th data-sort class="num" aria-sort="descending">Last seen</th><th data-sort title="Each square is a day: publishing, sharing, opening apps, adding entries">Last ${x.people.days} days</th>
<th data-sort class="num" title="Apps they made · how many are shared">Apps</th><th data-sort class="num" title="Publishes (new versions) · from a chat">Publishes</th><th data-sort class="num" title="Times they changed sharing · invites emailed">Shares</th>
<th data-sort class="num" title="Other signed-in people who opened their apps, 30 days · visitors not signed in · page views">Reach</th>
<th data-sort class="num" title="Apps others shared with them that they opened">Opened</th><th data-sort class="num" title="Entries they added to any app · entries in their own apps">Entries</th><th data-sort class="num" title="Limits hit · errors">Trouble</th>
<th data-sort class="num">Joined</th></tr></thead><tbody>
${[...people].sort((a, b) => b.last_seen - a.last_seen).map((p) => `<tr data-href="${personUrl(p)}" data-stage="${esc(p.stage)}" class="${p.ours ? 'is-admin' : ''}" data-q="${esc([p.email, ...(slugsBy.get(p.id) || []), ...(p.ai || []).map((a) => a.client), ...(p.teams || []).map((t) => t.team)].join(' ').toLowerCase())}">
<td><a class="email" href="${personUrl(p)}">${esc(p.email)}</a><span class="sub">${p.via ? esc(p.via.replace('_', ' ')) : 'signed up'}${p.plan ? ' · ' + esc(p.plan) : ''}${p.passkeys ? ' · passkey' : ''} ${tags(p)}</span></td>
<td data-v="${STAGES.length - STAGES.findIndex(([k]) => k === p.stage)}">${stage(p.stage)}</td>
<td class="num mono" data-v="${p.last_seen || 0}">${ago(p.last_seen, now)}</td>
<td data-v="${p.activity.reduce((a, v) => a + v, 0)}">${strip(p.activity, firstDay)}</td>
<td class="num${p.apps ? '' : ' zero'}" data-v="${p.apps}">${n(p.apps)}${p.apps ? `<span class="sub">${n(p.shared_apps)} shared</span>` : ''}</td>
<td class="num${p.publishes ? '' : ' zero'}" data-v="${p.publishes}">${n(p.publishes)}${p.via_ai ? `<span class="sub">${n(p.via_ai)} from chat</span>` : p.last_publish ? `<span class="sub">${ago(p.last_publish, now)}</span>` : ''}</td>
<td class="num${p.shares ? '' : ' zero'}" data-v="${p.shares}">${n(p.shares)}${p.invited ? `<span class="sub">${n(p.invited)} invited</span>` : ''}</td>
<td class="num${p.reach_people ? '' : ' zero'}" data-v="${p.reach_people * 1000 + p.reach_anon}">${n(p.reach_people)}${p.reach_anon || p.views ? `<span class="sub">${[p.reach_anon ? `+${n(p.reach_anon)} anon` : '', p.views ? `${n(p.views)} views` : ''].filter(Boolean).join(' · ')}</span>` : ''}</td>
<td class="num${p.opened ? '' : ' zero'}" data-v="${p.opened}">${n(p.opened)}${p.shared_with ? `<span class="sub">of ${n(p.shared_with)} shared</span>` : ''}</td>
<td class="num${p.entries ? '' : ' zero'}" data-v="${p.entries}">${n(p.entries)}${p.entries_in_apps ? `<span class="sub">${n(p.entries_in_apps)} in theirs</span>` : ''}</td>
<td class="num${p.limits + p.errors ? ' bad' : ' zero'}" data-v="${p.limits + p.errors}">${p.limits + p.errors ? `${n(p.limits)} · ${n(p.errors)}` : '0'}</td>
<td class="num mono" data-v="${p.created_at}">${ago(p.created_at, now)}</td></tr>`).join('')}
</tbody></table></div>` : '<p class="empty">Nobody has signed up yet.</p>'}
</section>`;

  // -------------------------------------------------------------------- apps
  const appsTab = `<section class="tab" id="apps">
<div class="bar-tools"><input type="search" id="apps-q" placeholder="Find an app or owner" aria-label="Find an app or owner"><span class="count" data-count="apps-tbl"></span></div>
${apps.length ? `<div class="tbl-wrap"><table class="tbl" id="apps-tbl" data-filter="apps-q"><thead><tr>
<th data-sort>App</th><th data-sort>Owner</th><th data-sort>Who can open it</th><th data-sort class="num">Version</th><th data-sort class="num">Updated</th>
<th data-sort class="num" title="Signed-in people other than the owner, 30 days">People</th><th data-sort class="num" title="All visitors, 30 days">Visitors</th><th data-sort class="num" title="Page views, 30 days">Views</th>
<th data-sort class="num">Entries</th><th data-sort class="num">Last visit</th><th data-sort class="num">Made</th></tr></thead><tbody>
${apps.map((a) => `<tr data-href="/admin/people/${encodeURIComponent(a.owner_id)}" data-stage="" class="${adminIds.has(a.owner_id) ? 'is-admin' : ''}" data-q="${esc([a.slug, a.name, a.owner, a.team || ''].join(' ').toLowerCase())}">
<td><a class="email" href="${esc(appUrl(a.slug))}">${esc(a.name)}</a><span class="sub">${esc(a.slug)}${a.team ? ' · team ' + esc(a.team) : ''}</span></td>
<td class="mono"><a href="/admin/people/${encodeURIComponent(a.owner_id)}">${esc(a.owner)}</a></td>
<td>${esc(a.access)}</td>
<td class="num mono" data-v="${a.version}">v${n(a.version)}</td>
<td class="num mono" data-v="${a.updated_at}">${ago(a.updated_at, now)}</td>
${cell(a.people)}${cell(a.visitors)}${cell(a.views)}${cell(a.entries)}
<td class="num mono" data-v="${a.last_visit || 0}">${ago(a.last_visit, now)}</td>
<td class="num mono" data-v="${a.created_at}">${ago(a.created_at, now)}</td></tr>`).join('')}
</tbody></table></div>` : '<p class="empty">No apps yet.</p>'}
</section>`;

  // ---------------------------------------------------------------- feedback
  const fbTab = `<section class="tab" id="feedback">
<p class="note" style="max-width:none">${Object.entries(FEEDBACK_KINDS).map(([k, [t]]) => { const c = feedback.counts.find((y) => y.kind === k); return `${esc(t)}: <b>${n(c?.open)}</b> open of ${n(c?.n)}`; }).join(' · ')}. New messages also go to the alert inboxes and webhook.</p>
${feedback.items.length ? `<ul class="fb">${feedback.items.map((fb) => `<li class="${fb.done_at ? 'is-done' : ''}"><div><span class="sh-tape${fb.kind === 'problem' || fb.kind === 'abuse' ? '' : ' is-ghost'}">${esc(FEEDBACK_KINDS[fb.kind]?.[0] || fb.kind)}</span><div class="meta" style="margin-top:6px">${ago(fb.created_at, now)} · via ${esc(fb.via)}</div></div>
<div><div class="meta">${fb.email ? `${people.find((p) => p.email === fb.email) ? `<a href="${personUrl(people.find((p) => p.email === fb.email))}">${esc(fb.email)}</a>` : esc(fb.email)} · <a href="mailto:${esc(fb.email)}?subject=${encodeURIComponent('Your Shed feedback')}">reply</a>` : 'anonymous'}${fb.page ? ` · on ${esc(fb.page)}` : ''}</div><p class="msg">${esc(fb.message)}</p></div>
<div><button class="is-quiet is-small" data-fb="${esc(fb.id)}" data-done="${fb.done_at ? '0' : '1'}">${fb.done_at ? 'Reopen' : 'Done'}</button></div></li>`).join('')}</ul>` : '<p class="empty">No feedback yet. The link is in every page\'s footer, at /feedback, and in the CLI as shed feedback.</p>'}
</section>`;

  // ------------------------------------------------------------------ errors
  const errTab = `<section class="tab" id="errors"><div class="two">
<div><h2>Recent server errors <small>stack traces are in the server's logs</small></h2>
${u.recent_errors.length ? `<div class="tbl-wrap"><table class="tbl"><thead><tr><th>When</th><th>Status</th><th>Route</th><th>Who</th><th>App</th><th>Message</th></tr></thead><tbody>${u.recent_errors.map((e) => `<tr class="${adminIds.has(e.user_id) ? 'is-admin' : ''}"><td class="mono">${ago(e.at, now)}</td><td class="mono bad">${esc(e.status)}</td><td class="mono">${esc(e.route)}</td><td class="mono">${e.email ? `<a href="${personUrl(e)}">${esc(e.email)}</a>` : ''}</td><td class="mono">${e.app ? `<a href="${esc(appUrl(e.app))}">${esc(e.app)}</a>` : ''}</td><td class="msg">${esc(e.message)}</td></tr>`).join('')}</tbody></table></div>` : '<p class="empty">No server errors recorded.</p>'}</div>
<div><h2>Plan limits hit <small>7 days</small></h2>
${u.limits_hit.length ? `<table class="mini"><thead><tr><th>Limit</th><th class="num w-n">Times</th><th class="num w-n">People</th></tr></thead><tbody>${u.limits_hit.map((l) => `<tr><td>${esc(l.limit_name)}</td><td class="num">${n(l.n)}</td><td class="num">${n(l.people)}</td></tr>`).join('')}</tbody></table>` : '<p class="empty">Nobody hit a plan limit.</p>'}
<h2 style="margin-top:26px">People with trouble</h2>
${people.some((p) => p.limits + p.errors) ? `<table class="mini"><thead><tr><th>Person</th><th class="num w-n">Limits</th><th class="num w-n">Errors</th></tr></thead><tbody>${people.filter((p) => p.limits + p.errors).sort((a, b) => b.limits + b.errors - a.limits - a.errors).slice(0, 15).map((p) => `<tr class="${p.ours ? 'is-admin' : ''}"><td class="cut"><a href="${personUrl(p)}">${esc(p.email)}</a></td><td class="num">${n(p.limits)}</td><td class="num">${n(p.errors)}</td></tr>`).join('')}</tbody></table>` : '<p class="empty">Nobody.</p>'}
</div></div></section>`;

  // ------------------------------------------------------------------- infra
  const infraTab = x.infra ? infraSection(x.infra) : '';

  // ------------------------------------------------------------------- teams
  const teamsTab = `<section class="tab" id="teams"><div class="two"><div>
<h2>Teams</h2>
${teams.length ? `<div class="tbl-wrap" style="max-height:none"><table class="tbl"><thead><tr><th>Team</th><th>Address</th><th class="num">Apps</th><th class="num">People</th><th class="num">Since</th></tr></thead><tbody>${teams.map((t) => `<tr><td><a href="/teams/${esc(t.slug)}">${esc(t.name)}</a></td><td class="mono"><a href="${esc(t.url)}">${esc(t.url.replace(/^https?:\/\//, '').replace(/\/$/, ''))}</a></td><td class="num">${n(t.usage.apps)}${t.limits.apps ? ' / ' + n(t.limits.apps) : ''}</td><td class="num">${n(t.usage.members)}</td><td class="num mono">${t.created_at ? day(t.created_at) : ''}</td></tr>`).join('')}</tbody></table></div>` : '<p class="empty">No teams yet.</p>'}
</div><div>
<h2>Switch on a team</h2>
<p class="note">For organizations that asked. The admin you name manages the team's people${cfg.freePlan ? `; the team's apps get ${esc(cfg.planNames?.team || 'Team plan')} limits${cfg.teamPrice ? ` (${esc(cfg.teamPrice)})` : ''}` : ''}.</p>
<form id="new-team" class="stack-sm">
  <label>Team name<input name="name" placeholder="Acme" required></label>
  <label>Address<span style="display:flex;align-items:center;gap:8px"><input name="slug" placeholder="acme" pattern="[a-z0-9](?:[a-z0-9-]{0,38}[a-z0-9])?" required style="flex:1"><span class="mono mute">.${esc(cfg.baseHost || '')}</span></span></label>
  <label>Team admin's email<input type="email" name="admin" placeholder="lead@acme.com" required></label>
  <div><button>Switch on the team</button></div>
  <p class="form-error" id="team-error" role="alert" hidden></p>
</form></div></div></section>`;

  const actions = `<script>
document.getElementById('new-team').addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = e.target, err = document.getElementById('team-error');
  const r = await fetch('/api/teams', { method: 'POST', headers: { 'x-shed-csrf': '1', 'content-type': 'application/json' }, body: JSON.stringify({ name: f.name.value, slug: f.slug.value.trim().toLowerCase(), admin: f.admin.value }) });
  const j = await r.json();
  if (!r.ok) { err.textContent = j.error; err.hidden = false; return; }
  location.href = '/teams/' + j.slug;
});
document.querySelectorAll('[data-fb]').forEach((b) => b.addEventListener('click', async () => {
  const r = await fetch('/api/admin/feedback/' + b.dataset.fb, { method: 'POST', headers: { 'x-shed-csrf': '1', 'content-type': 'application/json' }, body: JSON.stringify({ done: b.dataset.done === '1' }) });
  if (r.ok) location.reload();
}));
${SCRIPT}${x.flags ? FLAGS_SCRIPT : ''}</script>`;

  const body = `<div class="adm">${head}${growthTab}${overview}${peopleTab}${appsTab}${fbTab}${errTab}${infraTab}${teamsTab}${x.flags ? flagsTab(x.flags) : ''}</div>${actions}`;
  return layout('Admin', `<style>${CSS}${FLAGS_CSS}</style>${body}`, user, { wide: true });
}

// The Infra tab: how the server is doing. Requests and process samples are kept in memory, so they start again when it restarts.
function infraSection(f) {
  const r = f.requests, pr = f.process, h = f.host, db = f.database, st = f.storage;
  const errRate = r.last_hour.n ? (r.last_hour.e5 / r.last_hour.n) * 100 : 0;
  const memSeries = f.samples.map((x) => x.rss), cpuSeries = f.samples.map((x) => x.cpu), lagSeries = f.samples.map((x) => x.loop_p99_ms);
  const kpi = (label, value, sub, series, bad) => `<div><span class="sh-label">${label}</span><div class="n${bad ? ' bad' : ''}"><span>${value}</span>${series ? spark(series, bad) : ''}</div><div class="s">${sub}</div></div>`;
  const reqSlots = (rows, label) => rows.map((m) => ({ title: `${label(m)}: ${m.n} requests${m.e4 ? `, ${m.e4} 4xx` : ''}${m.e5 ? `, ${m.e5} 5xx` : ''}${m.avg_ms ? `, avg ${ms(m.avg_ms)}` : ''}`, parts: [['c-ok', m.n - m.e4 - m.e5], ['c-4xx', m.e4], ['c-5xx', m.e5]] }));
  const proc = (label, series, now, fmt) => `<div class="row"><span>${label}</span>${series.length >= 10 ? spark(series, false, true) : `<span class="mute">collecting: ${series.length} of 10 samples, one a minute</span>`}<b>${fmt(now)}</b></div>`;
  const disk = f.disk;
  return `<section class="tab" id="infra">
<div class="kpis">
  ${kpi('Requests / min', n(r.per_min_5 >= 10 ? Math.round(r.per_min_5) : r.per_min_5), `last 5 min · ${n(r.total)} since restart`, r.per_minute.map((m) => m.n))}
  ${kpi('Server errors, 1 h', n(r.last_hour.e5), `${errRate ? errRate.toFixed(2) + '% of requests' : 'none'} · ${n(r.e5)} since restart`, r.per_minute.map((m) => m.e5), r.last_hour.e5 > 0)}
  ${kpi('Response p95', ms(r.p95_ms), `p50 ${ms(r.p50_ms)} · avg ${ms(r.avg_ms)}`, r.per_minute.map((m) => m.avg_ms))}
  ${kpi('CPU', `${pr.cpu_pct}%`, `event loop p99 ${ms(pr.loop_p99_ms)} · load ${h.load[0]}`, null)}
  ${kpi('Memory', bytes(pr.rss), `heap ${bytes(pr.heap_used)} · host ${bytes(h.total_mem - h.free_mem)} of ${bytes(h.total_mem)}`, null)}
  ${kpi('Disk', disk ? Math.round(disk.used_ratio * 100) + '%' : '–', disk ? `${bytes(disk.free_bytes)} free of ${bytes(disk.total_bytes)}` : 'not measured', null, disk && disk.used_ratio >= 0.8)}
</div>
<p class="facts-line">Up <b>${dur(pr.uptime_seconds)}</b> (since ${esc(pr.started_at.replace('T', ' ').slice(0, 16))} UTC) · Node <b>${esc(pr.node)}</b> · ${esc(h.hostname)}, ${esc(h.platform)}, ${n(h.cpus)} CPU${h.cpus === 1 ? '' : 's'} · live-update streams <b>${n(f.streams?.open)}</b> of ${n(f.streams?.max)} across ${n(f.streams?.apps)} app${f.streams?.apps === 1 ? '' : 's'} · alerts sent ${n(f.alerts.sent)}${f.alerts.failed ? `, <span class="bad">${n(f.alerts.failed)} failed</span>` : ''}. Requests and process samples are kept in memory and start again after a restart.</p>
${f.cells?.length ? `<p class="facts-line">App data: ${f.cells.map((c) => `cell ${c.cell}${c.slow ? ' (slow apps)' : ''} <b>${Math.round(c.busy * 100)}%</b> busy, ${n(c.ops_per_s)}/s${c.restarts ? `, <span class="bad">${n(c.restarts)} restart${c.restarts === 1 ? '' : 's'}</span>` : ''}`).join(' · ')}${f.slow_apps?.length ? ` · slow now: ${f.slow_apps.map(esc).join(', ')}` : ''}.</p>` : ''}
<p class="facts-line">Backups: ${!f.backups?.on ? 'off' : `${f.backups.failing || f.backups.behind_ms > 6e5 ? '<span class="bad">' : '<b>'}${f.backups.behind_ms > 15e3 ? dur(f.backups.behind_ms / 1000) + ' behind' : 'up to date'}${f.backups.failing || f.backups.behind_ms > 6e5 ? '</span>' : '</b>'}${f.backups.last_error ? ` (${esc(f.backups.last_error.slice(0, 120))})` : ''} · ${bytes(f.backups.shipped_bytes)} sent since restart${f.backups.checked ? ` · ${n(f.backups.checked.databases)} databases held, checked ${esc(f.backups.checked.at.replace('T', ' ').slice(0, 16))} UTC` : ''}`}.</p>
${f.room ? `<p class="facts-line">Disk: ${disk ? `<b>${Math.round(disk.used_ratio * 100)}%</b> of its space${disk.files_ratio ? ` and <b>${Math.round(disk.files_ratio * 100)}%</b> of its file slots` : ''} used` : 'not measured'} · ${f.room.on ? `when it passes 70%, unused apps move to object storage${f.room.at ? ` · moved since restart: <b>${n(f.room.apps)}</b> apps' data and ${n(f.room.versions)} versions, ${bytes(f.room.bytes)}` : ''}` : 'unused apps stay on it (needs backups to object storage)'}.</p>` : ''}
<div class="infra">
<div>
<section><h2>Requests <small>last 60 minutes</small></h2>${bars(reqSlots(r.per_minute, (m) => hhmm(m.t) + ' UTC'))}
<div class="axis"><span>${hhmm(r.per_minute[0].t)}</span><span>${hhmm(r.per_minute[30].t)}</span><span>now</span></div>
<div class="legend"><span style="--c:var(--ink)">OK</span><span style="--c:var(--signal)">4xx (refused, not found)</span><span style="--c:var(--stop)">5xx (our fault)</span></div></section>
<section><h2>Requests <small>last 24 hours, by hour</small></h2>${bars(reqSlots(r.per_hour, (m) => hhmm(m.t) + ' UTC, the hour from'), { short: true })}
<div class="axis"><span>${hhmm(r.per_hour[0].t)}</span><span>${hhmm(r.per_hour[12].t)}</span><span>now</span></div></section>
<section><h2>The process <small>a sample a minute, 24 hours</small></h2><div class="proc">
${proc('Memory (RSS)', memSeries, pr.rss, bytes)}
${proc('CPU', cpuSeries, pr.cpu_pct, (v) => v + '%')}
${proc('Event loop p99', lagSeries, pr.loop_p99_ms, ms)}
${proc('Avg response', r.per_minute.map((m) => m.avg_ms), r.avg_ms, ms)}
</div></section>
</div>
<div>
<section><h2>Routes <small>since restart</small></h2>
${r.routes.length ? `<div class="tbl-wrap" style="max-height:calc(100vh - 330px)"><table class="tbl"><thead><tr><th data-sort>Route</th><th data-sort class="num">Requests</th><th data-sort class="num">4xx</th><th data-sort class="num">5xx</th><th data-sort class="num">Avg</th><th data-sort class="num">p95</th></tr></thead><tbody>
${r.routes.map((x) => `<tr><td class="mono">${esc(x.route)}</td>${cell(x.n)}${cell(x.e4)}${cell(x.e5, x.e5 ? ' bad' : '')}<td class="num mono" data-v="${x.avg_ms ?? 0}">${ms(x.avg_ms)}</td><td class="num mono${x.p95_ms >= 1000 ? ' bad' : ''}" data-v="${x.p95_ms ?? 0}">${ms(x.p95_ms)}</td></tr>`).join('')}
</tbody></table></div>` : '<p class="empty">No requests since the server started.</p>'}</section>
</div>
<div>
<section><h2>Database <small>SQLite</small></h2><dl class="kv">
<dt>File</dt><dd>${bytes(db.file_bytes)} <span class="mute mono">· ${bytes(db.wal_bytes)} write-ahead log</span></dd>
<dt>In use</dt><dd>${bytes(db.used_bytes)} <span class="mute mono">· ${bytes(db.free_pages_bytes)} free inside</span></dd>
<dt>Rows</dt><dd class="mono" style="font-size:12.5px">${db.tables.map((t) => `${esc(t.name)} <b>${n(t.rows)}</b>`).join(' · ')}</dd>
</dl></section>
<section><h2>What's stored</h2><dl class="kv">
<dt>Live apps</dt><dd>${bytes(st.live_bytes)} <span class="mute mono">· ${bytes(st.deployed_bytes)} with every version kept</span></dd>
<dt>Entries</dt><dd>${bytes(st.data_bytes)}</dd>
${st.file_bytes === null ? '' : `<dt>Uploads</dt><dd>${bytes(st.file_bytes)}</dd>`}
</dl></section>
<section><h2>Biggest apps</h2>
${st.top_apps.length ? `<table class="mini"><thead><tr><th>App</th><th class="num w-n">Versions</th><th class="num" style="width:76px">Files</th><th class="num" style="width:76px">Entries</th></tr></thead><tbody>${st.top_apps.map((a) => `<tr><td class="cut"><span class="mono">${esc(a.slug)}</span><br><span class="mute mono" style="font-size:12px">${esc(a.owner)}</span></td><td class="num">${n(a.versions)}</td><td class="num mono">${bytes(a.deployed_bytes + (a.file_bytes || 0))}</td><td class="num mono" title="${n(a.records)} entries">${bytes(a.data_bytes)}</td></tr>`).join('')}</tbody></table>` : '<p class="empty">No apps yet.</p>'}</section>
</div>
</div></section>`;
}

// /admin/people/<id>: everything one person has done, on one screen.
// The plan picker on a person's page: what they're on now, and a way to change it by hand (a gift, a
// refund, a friend). It writes users.plan only: Stripe is never touched, so nothing is charged or cancelled.
function planForm(p, plan) {
  if (!plan || !p.id) return '';
  const opt = ([v, label]) => `<option value="${esc(v)}"${(p.plan || '') === v ? ' selected' : ''}>${esc(label)}</option>`;
  return `<form method="post" action="/admin/people/plan" class="plan-set"><input type="hidden" name="person" value="${esc(p.id)}">
<label>Plan <select name="plan">${plan.options.map(opt).join('')}</select></label><button class="is-small">Set plan</button>
<span class="mute">On ${esc(plan.now)} now.${plan.paying ? ` Pays through Stripe (${esc(plan.paying)}): this doesn't cancel or refund it.` : ' No charge: Stripe isn\'t involved.'}</span></form>`;
}

export function personPage(p, user, { appUrl = (s) => `/apps/${encodeURIComponent(s)}`, now = Date.now(), plan = null } = {}) {
  const max = Math.max(1, ...p.daily.map((d) => d.build + d.share + d.use + d.other + d.trouble));
  const GROUPS = [['build', 'Published or changed an app'], ['share', 'Shared or invited'], ['use', 'Opened apps, added entries'], ['other', 'Signed in, settings'], ['trouble', 'Errors and limits']];
  const activeDays = p.daily.filter((d) => d.build + d.share + d.use + d.other).length;
  const appLink = (s) => `<a class="mono" href="${esc(appUrl(s))}">${esc(s)}</a>`;
  const kpi = (label, value, sub) => `<div><span class="sh-label">${label}</span><div class="n"><span>${value}</span></div><div class="s">${sub}</div></div>`;
  const body = `<div class="adm">
<div class="p-head"><a class="back" href="/admin#people">← All people</a><h1>${esc(p.email)}</h1>${stage(p.stage)}${tags(p)}
<div class="facts">Joined ${esc(day(p.created_at))}${p.via ? ' via ' + esc(p.via.replace('_', ' ')) : ''} · last seen ${ago(p.last_seen, now)} · ${n(p.logins)} sign-ins${p.plan ? ' · plan ' + esc(p.plan) : ''}${p.passkeys ? ` · ${n(p.passkeys)} passkey${p.passkeys === 1 ? '' : 's'}` : ''} · <a href="mailto:${esc(p.email)}">email them</a></div>
${p.id && p.id !== user.id ? `<form method="post" action="/admin/view-as" class="view-as-start"><input type="hidden" name="person" value="${esc(p.id)}"><button class="is-small" title="For security or a terms-of-service review: see Shed as they see it for up to an hour, their apps, settings and data. Nothing can be changed, and it's logged.">View as them, read only</button></form>` : ''}
${planForm(p, plan)}</div>
<div class="kpis">
  ${kpi('Apps', n(p.apps), `${n(p.shared_apps)} shared with someone`)}
  ${kpi('Publishes', n(p.publishes), p.via_ai ? `${n(p.via_ai)} from a chat` : p.last_publish ? `last ${ago(p.last_publish, now)}` : 'none yet')}
  ${kpi('Reach, 30 d', n(p.reach_people), [p.reach_people === 1 ? 'person' : 'people', p.reach_anon ? `+${n(p.reach_anon)} anon` : '', p.views ? `${n(p.views)} views` : ''].filter(Boolean).join(' · '))}
  ${kpi('Opened', n(p.opened), `apps others shared${p.shared_with ? ` (of ${n(p.shared_with)})` : ''}`)}
  ${kpi('Entries', n(p.entries), `added by them · ${n(p.entries_in_apps)} in their apps`)}
  ${kpi('Active days', `${n(activeDays)}<small class="mute" style="font-size:15px"> / ${p.daily.length}</small>`, `${n(p.limits)} limits · ${n(p.errors)} errors`)}
</div>
<div class="p-grid"><div>
<section><h2>Activity <small>last ${p.daily.length} days, by day</small></h2>
<div class="chart" style="--n:${p.daily.length}">${p.daily.map((d) => { return `<div title="${esc(d.date)}: ${GROUPS.filter(([k]) => d[k]).map(([k, l]) => `${d[k]} ${l.toLowerCase()}`).join(', ') || 'nothing'}">${GROUPS.map(([k]) => d[k] ? `<i class="c-${k}" style="height:${(d[k] / max) * 100}%"></i>` : '').join('')}</div>`; }).join('')}</div>
<div class="axis"><span>${esc(p.daily[0].date)}</span><span>${esc(p.daily[Math.floor(p.daily.length / 2)].date)}</span><span>today</span></div>
<div class="legend">${GROUPS.map(([k, l]) => `<span style="--c:var(--${{ build: 'ink', share: 'signal', use: 'go', other: 'mute', trouble: 'stop' }[k]})">${l}</span>`).join('')}</div></section>

<section><h2>Their apps <small>${n(p.own_apps.length)}</small></h2>
${p.own_apps.length ? `<div class="tbl-wrap" style="max-height:none"><table class="tbl"><thead><tr><th data-sort>App</th><th data-sort>Who can open it</th><th data-sort class="num">Version</th><th data-sort class="num">Last publish</th><th data-sort class="num" title="Visitors, 30 days">Visitors</th><th data-sort class="num" title="Page views, 30 days">Views</th><th data-sort class="num">Entries</th><th data-sort class="num" title="Other people who added entries">Contributors</th></tr></thead><tbody>
${p.own_apps.map((a) => `<tr><td><a class="email" href="${esc(appUrl(a.slug))}">${esc(a.name)}</a><span class="sub">${esc(a.slug)}${a.team ? ' · team ' + esc(a.team) : ''} · made ${esc(day(a.created_at))}</span></td><td>${esc(a.access)}</td><td class="num mono" data-v="${a.version}">v${n(a.version)}<span class="sub">${n(a.versions)} kept</span></td><td class="num mono" data-v="${a.last_deploy || 0}">${ago(a.last_deploy, now)}</td>${cell(a.visitors)}${cell(a.views)}${cell(a.entries)}${cell(a.contributors)}</tr>`).join('')}
</tbody></table></div>` : '<p class="empty">They haven\'t made an app.</p>'}</section>

<section><h2>Who opened their apps <small>signed in${p.anonymous.visitors ? ` · plus ${n(p.anonymous.visitors)} anonymous visits, ${n(p.anonymous.views)} views` : ''}</small></h2>
${p.audience.length ? `<table class="mini"><thead><tr><th>Person</th><th>Apps</th><th class="num">Days</th><th class="num">Views</th><th class="num">Last</th></tr></thead><tbody>${p.audience.map((a) => `<tr><td class="cut mono"><a href="${personUrl({ id: a.email })}">${esc(a.email)}</a></td><td>${a.apps.map(appLink).join(', ')}</td><td class="num">${n(a.days)}</td><td class="num">${n(a.views)}</td><td class="num mono">${ago(a.last_at, now)}</td></tr>`).join('')}</tbody></table>` : '<p class="empty">Nobody signed in has opened their apps yet.</p>'}</section>

<section><h2>Apps they can open <small>shared with them, or visited</small></h2>
${p.shared_with_them.length || p.other_visits.length ? `<table class="mini"><thead><tr><th>App</th><th>Owner</th><th>Access</th><th class="num">Views</th><th class="num">Last</th></tr></thead><tbody>
${p.shared_with_them.map((a) => `<tr><td>${appLink(a.slug)}</td><td class="cut mono"><a href="${personUrl({ id: a.owner })}">${esc(a.owner)}</a></td><td>${esc(a.role)}</td>${cell(a.views)}<td class="num mono">${ago(a.last_at, now)}</td></tr>`).join('')}
${p.other_visits.map((a) => `<tr><td>${appLink(a.slug)}</td><td class="cut mono"><a href="${personUrl({ id: a.owner })}">${esc(a.owner)}</a></td><td class="mute">by link</td>${cell(a.views)}<td class="num mono">${ago(a.last_at, now)}</td></tr>`).join('')}
</tbody></table>` : '<p class="empty">Nobody has shared an app with them.</p>'}</section>
</div>

<aside class="p-side">
<section><h2>How they use Shed</h2><dl class="kv">
<dt>AI apps</dt><dd>${p.ai.length ? p.ai.map((a) => `<span class="tag${a.live ? ' live' : ''}">${esc(a.client)}</span>${a.live ? '' : '<span class="mute mono"> not now</span>'}`).join(' ') : '<span class="mute">none connected</span>'}</dd>
<dt>Signs in</dt><dd>${p.sign_ins.length ? p.sign_ins.map((l) => `${esc((l.via || 'unknown').replace('_', ' '))} <span class="mute mono">×${n(l.n)}</span>`).join(' · ') : '<span class="mute">no sign-ins recorded</span>'}</dd>
<dt>Teams</dt><dd>${p.teams.length ? p.teams.map((t) => `<a href="/teams/${esc(t.team)}">${esc(t.team)}</a> <span class="mute mono">${esc(t.role)}</span>`).join(' · ') : '<span class="mute">none</span>'}</dd>
<dt>Feedback</dt><dd>${p.feedback_items.length ? `${n(p.feedback_items.length)} sent, <a href="/admin#feedback">${n(p.feedback_items.filter((f) => !f.done_at).length)} open</a>` : '<span class="mute">none</span>'}</dd>
</dl></section>
${p.feedback_items.length ? `<section><h2>What they told us</h2><ul class="feed" style="max-height:220px">${p.feedback_items.map((f) => `<li><span class="mono mute">${ago(f.created_at, now)}</span><div>${esc(f.message.slice(0, 400))}<span class="cut">${esc(FEEDBACK_KINDS[f.kind]?.[0] || f.kind)}${f.page ? ' · on ' + esc(f.page) : ''}${f.done_at ? ' · done' : ''}</span></div></li>`).join('')}</ul></section>` : ''}
<section><h2>Everything they did <small>${n(p.timeline.length)}${p.timeline.length >= 300 ? '+' : ''}</small></h2>
${p.timeline.length ? `<ul class="feed">${p.timeline.map((e) => `<li><span class="mono mute">${ago(e.at, now)}</span><div class="g-${groupOf(e.kind)}">${said(e, appUrl)}</div></li>`).join('')}</ul>` : '<p class="empty">Nothing recorded.</p>'}</section>
</aside></div></div>
<script>document.querySelectorAll('.tbl th[data-sort]').forEach((th) => th.addEventListener('click', () => {
  const tb = th.closest('table').tBodies[0], i = th.cellIndex, dir = th.getAttribute('aria-sort') === 'descending' ? 1 : -1;
  th.closest('tr').querySelectorAll('th').forEach((h) => h.removeAttribute('aria-sort')); th.setAttribute('aria-sort', dir === 1 ? 'ascending' : 'descending');
  const val = (r) => { const c = r.cells[i]; return c.dataset.v !== undefined ? Number(c.dataset.v) : c.textContent.trim().toLowerCase(); };
  [...tb.rows].sort((a, b) => { const x = val(a), y = val(b); return (x > y ? 1 : x < y ? -1 : 0) * dir; }).forEach((r) => tb.appendChild(r));
}));</script>`;
  return layout(p.email + ' · Admin', `<style>${CSS}</style>${body}`, user, { wide: true });
}
