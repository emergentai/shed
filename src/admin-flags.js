// The Flags tab on /admin: one card per feature flag (flags.js), with who it's on for.
// People and teams are picked as chips, with suggestions from /api/admin/find while typing.
// Saving posts to /api/admin/flags/<name>, which only admins can reach and which logs who changed what.
import { esc } from './pages.js';

export const FLAGS_CSS = `
.flags-lead { max-width: 64ch; margin: 0 0 20px; color: var(--ink-2) }
.flag { border-top: 2px solid var(--ink); padding: 16px 0 22px; display: grid; grid-template-columns: minmax(0, 15rem) minmax(0, 1fr); gap: 8px 32px }
.flag + .flag { border-top-width: 1px }
.flag h3 { font: 700 15px/1.2 var(--mono); margin: 0 0 6px }
.flag .what { margin: 0 0 8px; color: var(--ink-2); font-size: 14px }
.flag .state { font: 500 12.5px/1.3 var(--mono); color: var(--mute) } .flag .state.is-on { color: var(--ink) }
.flag .aud { display: grid; gap: 14px; min-width: 0 }
.flag .aud > div > label, .flag .aud > div > .lbl { display: block; font: 500 11px/1 var(--mono); text-transform: uppercase; letter-spacing: .08em; color: var(--mute); margin-bottom: 6px }
.ci { position: relative }
.ci-box { display: flex; flex-wrap: wrap; gap: 5px; align-items: center; padding: 6px; border: 1.5px solid var(--hair); background: var(--paper); min-height: 40px; cursor: text }
.ci-box:focus-within { border-color: var(--ink) }
.ci-box input { flex: 1 1 10rem; min-width: 8rem; width: auto; border: 0; outline: 0; padding: 4px 4px; font-size: 14px; background: transparent; box-shadow: none }
.chip { display: inline-flex; gap: 6px; align-items: center; padding: 4px 4px 4px 8px; background: var(--paper-2); font: 500 12.5px/1.2 var(--mono); max-width: 100%; overflow-wrap: anywhere }
.chip button { padding: 2px 6px; border: 0; background: transparent; color: var(--mute); font: 500 14px/1 var(--mono); cursor: pointer }
.chip button:hover { color: var(--stop) }
.ci-menu { position: absolute; z-index: 6; left: 0; right: 0; top: 100%; margin: 2px 0 0; padding: 0; list-style: none; background: var(--paper); border: 1.5px solid var(--ink); max-height: 240px; overflow: auto }
.ci-menu li { padding: 8px 10px; font: 400 13px/1.2 var(--mono); cursor: pointer; display: flex; justify-content: space-between; gap: 10px }
.ci-menu li small { color: var(--mute) }
.ci-menu li[aria-selected=true], .ci-menu li:hover { background: var(--paper-2) }
.ci-menu li.none { color: var(--mute); cursor: default }
.flag .checks { display: flex; flex-wrap: wrap; gap: 8px 22px }
.flag .checks label { display: inline-flex; gap: 8px; align-items: center; font: 400 14px/1.2 var(--sans); text-transform: none; letter-spacing: 0; color: var(--ink); margin: 0; cursor: pointer }
.flag .checks input { width: auto; accent-color: var(--ink) }
.flag.all-on .dim { opacity: .45 }
.flag .save { display: flex; flex-wrap: wrap; gap: 10px 16px; align-items: center }
.flag .save .msg { font: 400 12.5px/1.3 var(--mono); color: var(--mute) } .flag .save .msg.bad { color: var(--stop) }
.flag-log { margin-top: 8px; border-top: 1px solid var(--ink) }
.flag-log li { display: grid; grid-template-columns: 9.5rem minmax(0, 1fr); gap: 4px 16px; padding: 7px 0; border-bottom: var(--row); font-size: 13.5px }
.flag-log { list-style: none; padding: 0 }
.flag-log time { font: 400 12.5px/1.4 var(--mono); color: var(--mute) }
@media (max-width: 760px) { .flag { grid-template-columns: minmax(0, 1fr) } .flag-log li { grid-template-columns: minmax(0, 1fr) } }
`;

// Embedded as data in the page: never closes the script tag.
const data = (v) => JSON.stringify(v).replace(/</g, '\\u003c');

export function flagsTab(f = { list: [], log: [], teams: {} }) {
  const cards = f.list.map((x) => `<article class="flag" data-flag="${esc(x.name)}">
<div><h3>${esc(x.name)}</h3><p class="what">${esc(x.description)}</p><span class="state" data-state></span></div>
<div class="aud">
  <div><label for="fe-${esc(x.name)}">People</label><div class="ci" data-kind="email"><div class="ci-box"><input id="fe-${esc(x.name)}" type="text" placeholder="Type an email, pick from Shed's people" autocomplete="off" inputmode="email" aria-label="Add a person to ${esc(x.name)}"></div></div></div>
  <div><label for="ft-${esc(x.name)}">Teams</label><div class="ci" data-kind="team"><div class="ci-box"><input id="ft-${esc(x.name)}" type="text" placeholder="Type a team name or address" autocomplete="off" aria-label="Add a team to ${esc(x.name)}"></div></div>
    <p class="note" style="margin:6px 0 0">On for people in a chosen team, and for apps that belong to it.</p></div>
  <div class="dim"><span class="lbl">Plans</span><div class="checks"><label><input type="checkbox" name="solo"> Everyone on Solo</label><label><input type="checkbox" name="team"> Everyone on a Team plan</label></div></div>
  <div><span class="lbl">Everyone</span><div class="checks"><label><input type="checkbox" name="everyone"> On for everyone</label></div></div>
  <div class="save"><button class="is-small" data-save>Save</button><span class="msg" data-msg></span></div>
</div></article>`).join('');
  return `<section class="tab" id="flags">
<p class="flags-lead">Roll a feature out in steps: a few people, then a team, then a plan, then everyone. A flag is on when any one of its choices fits. For something an app has, it is the app's creator that counts. New flags start off.</p>
${cards || '<p class="empty">No flags yet.</p>'}
<h2 style="margin-top:28px">Recent changes</h2><ul class="flag-log" id="flag-log"></ul>
<script type="application/json" id="flag-data">${data(f)}</script></section>`;
}

// Runs in the admin page. Plain DOM, no libraries.
export const FLAGS_SCRIPT = `
(() => {
const root = document.getElementById('flags'); if (!root) return;
let state = JSON.parse(document.getElementById('flag-data').textContent);
const post = (path, body) => fetch(path, { method: 'POST', headers: { 'x-shed-csrf': '1', 'content-type': 'application/json' }, body: JSON.stringify(body) });
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const when = (t) => new Date(t).toISOString().replace('T', ' ').slice(0, 16) + ' UTC';
const teamName = (slug) => state.teams?.[slug] || slug;

// A chip input: values is the list; suggestions come from the server, or from what's typed for an email.
function chips(box, kind, values, onChange) {
  const input = box.querySelector('input'), inner = box.querySelector('.ci-box');
  const menu = el('ul', { className: 'ci-menu', role: 'listbox', hidden: true }); box.append(menu);
  let found = [], at = -1, ask = 0;
  const label = (v) => kind === 'team' ? teamName(v) + (teamName(v) !== v ? '' : '') : v;
  const draw = () => {
    inner.querySelectorAll('.chip').forEach((c) => c.remove());
    values.forEach((v) => inner.insertBefore(el('span', { className: 'chip', title: kind === 'team' ? v : v }, label(v) + (kind === 'team' && teamName(v) !== v ? ' · ' + v : ''),
      el('button', { type: 'button', textContent: '×', ariaLabel: 'Remove ' + v, onclick: () => { values.splice(values.indexOf(v), 1); draw(); onChange(); input.focus(); } })), input));
  };
  const add = (v) => { v = String(v || '').trim().toLowerCase(); if (!v) return false; if (!values.includes(v)) values.push(v); input.value = ''; close(); draw(); onChange(); return true; };
  const close = () => { menu.hidden = true; found = []; at = -1; };
  const show = () => {
    menu.replaceChildren(...(found.length ? found.map((r, i) => el('li', { role: 'option', ariaSelected: String(i === at), onmousedown: (e) => { e.preventDefault(); add(r.value); } }, r.label, kind === 'team' ? el('small', {}, r.value) : '')) : [el('li', { className: 'none', textContent: kind === 'team' ? 'No team like that' : 'Nobody on Shed like that: Enter adds the address anyway' })]));
    menu.hidden = false;
  };
  input.addEventListener('input', async () => {
    const q = input.value.trim(); if (!q) return close();
    const n = ++ask;
    const r = await fetch('/api/admin/find?kind=' + kind + '&q=' + encodeURIComponent(q), { headers: { 'x-shed-csrf': '1' } }).then((x) => x.json()).catch(() => ({ results: [] }));
    if (n !== ask) return;
    found = (r.results || []).filter((x) => !values.includes(x.value)); at = found.length ? 0 : -1; show();
  });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { if (!found.length) return; e.preventDefault(); at = (at + (e.key === 'ArrowDown' ? 1 : -1) + found.length) % found.length; show(); }
    else if (e.key === 'Enter' || e.key === ',') {
      e.preventDefault();
      if (at >= 0 && found[at]) return void add(found[at].value);
      const v = input.value.trim().toLowerCase();
      if (kind === 'email' && /^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(v)) add(v);
      else if (kind === 'team' && v) { const hit = Object.keys(state.teams || {}).includes(v) ? v : found[0]?.value; if (hit) add(hit); }
    }
    else if (e.key === 'Backspace' && !input.value && values.length) { values.pop(); draw(); onChange(); }
    else if (e.key === 'Escape') close();
  });
  input.addEventListener('blur', () => setTimeout(close, 120));
  inner.addEventListener('click', () => input.focus());
  draw();
}

const words = (a) => {
  if (a.everyone) return 'On for everyone';
  const p = [];
  if (a.emails.length) p.push(a.emails.length + (a.emails.length === 1 ? ' person' : ' people'));
  if (a.teams.length) p.push(a.teams.length + (a.teams.length === 1 ? ' team' : ' teams'));
  if (a.solo) p.push('everyone on Solo');
  if (a.team) p.push('everyone on a Team plan');
  return p.length ? 'On for ' + p.join(', ') : 'Off for everyone';
};
const diff = (b, a) => {
  const out = [], list = (k, one, name = (x) => x) => { for (const v of a[k] || []) if (!(b[k] || []).includes(v)) out.push('added ' + one + ' ' + name(v)); for (const v of b[k] || []) if (!(a[k] || []).includes(v)) out.push('removed ' + one + ' ' + name(v)); };
  list('emails', ''); list('teams', 'team', teamName);
  for (const [k, t] of [['solo', 'Solo'], ['team', 'Team plan'], ['everyone', 'Everyone']]) if (!!a[k] !== !!b[k]) out.push((a[k] ? 'turned on ' : 'turned off ') + t);
  return out.join('; ').replace(/added  /g, 'added ').replace(/removed  /g, 'removed ') || 'saved, no change';
};
const parse = (s) => { try { return JSON.parse(s); } catch { return {}; } };
function history() {
  const ul = document.getElementById('flag-log');
  ul.replaceChildren(...(state.log.length ? state.log.map((l) => el('li', {}, el('time', { textContent: when(l.at) }), el('span', {}, l.by + ' · ' + l.flag + ': ' + diff({ emails: [], teams: [], ...parse(l.before) }, { emails: [], teams: [], ...parse(l.after) })))) : [el('li', {}, el('span', { className: 'mute', textContent: 'Nothing changed yet.' }))]));
}
function card(c) {
  const name = c.dataset.flag, cur = () => state.list.find((x) => x.name === name);
  const emails = [...cur().emails], teams = [...cur().teams], msg = c.querySelector('[data-msg]'), st = c.querySelector('[data-state]');
  const box = (n) => c.querySelector('[name=' + n + ']');
  for (const n of ['solo', 'team', 'everyone']) box(n).checked = !!cur()[n];
  const now = () => ({ emails, teams, solo: box('solo').checked, team: box('team').checked, everyone: box('everyone').checked });
  const same = () => JSON.stringify(now()) === JSON.stringify({ emails: cur().emails, teams: cur().teams, solo: !!cur().solo, team: !!cur().team, everyone: !!cur().everyone });
  const paint = () => {
    c.classList.toggle('all-on', box('everyone').checked);
    const saved = cur(); st.textContent = words(saved); st.classList.toggle('is-on', words(saved) !== 'Off for everyone');
    msg.className = 'msg'; msg.textContent = same() ? (saved.updated_by ? 'Last changed by ' + saved.updated_by + ', ' + when(saved.updated_at) : 'Never changed') : 'Not saved yet';
  };
  const dirty = () => { c.classList.toggle('all-on', box('everyone').checked); msg.className = 'msg'; msg.textContent = same() ? 'No changes' : 'Not saved yet'; };
  chips(c.querySelector('[data-kind=email]'), 'email', emails, dirty);
  chips(c.querySelector('[data-kind=team]'), 'team', teams, dirty);
  c.querySelectorAll('input[type=checkbox]').forEach((i) => i.addEventListener('change', dirty));
  c.querySelector('[data-save]').addEventListener('click', async (e) => {
    const b = e.target; b.disabled = true; msg.className = 'msg'; msg.textContent = 'Saving…';
    const r = await post('/api/admin/flags/' + name, now()).catch(() => null), j = r && await r.json().catch(() => ({}));
    b.disabled = false;
    if (!r || !r.ok) { msg.className = 'msg bad'; msg.textContent = (j && j.error) || 'Could not save. Try again.'; return; }
    state = { ...state, list: j.flags, log: j.log }; document.querySelectorAll('.flag').forEach((x) => x.dispatchEvent(new Event('flag:paint'))); history();
  });
  c.addEventListener('flag:paint', paint);
  paint();
}
root.querySelectorAll('.flag').forEach(card); history();
})();
`;
