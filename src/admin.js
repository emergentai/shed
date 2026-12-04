// /admin: how Shed is being used and what's going wrong, for the people in SHED_ADMIN_EMAILS.
// Server-rendered from telemetry.usage(); the same numbers are at /api/admin/usage as JSON.
import { esc, layout, FEEDBACK_KINDS } from './pages.js';

const CSS = `
.kpis { display: grid; grid-template-columns: repeat(auto-fit, minmax(170px, 1fr)); border-top: 2px solid var(--ink); border-bottom: 2px solid var(--ink); margin-top: 28px }
.kpis > div { padding: 18px 16px 20px; border-left: 1px solid var(--hair) } .kpis > div:first-child { border-left: 0; padding-left: 0 }
.kpis .n { font: 800 40px/1 var(--sans); font-stretch: 115%; margin: 10px 0 6px; font-variant-numeric: tabular-nums }
.kpis .s { font: 400 13px/1.4 var(--mono); color: var(--mute) }
.kpis .bad { color: var(--stop) }
@media (max-width: 760px) { .kpis { grid-template-columns: repeat(2, minmax(0, 1fr)) } .kpis > div:nth-child(3) { border-left: 0; padding-left: 0 } }
.adm h2 { margin: 56px 0 14px }
.funnel { display: grid; gap: 10px; max-width: 760px }
.funnel .row { display: grid; grid-template-columns: 220px minmax(0, 1fr) 90px; gap: 14px; align-items: center }
.funnel .bar { height: 22px; background: var(--paper-2) } .funnel .bar i { display: block; height: 100%; background: var(--ink) }
.funnel .pct { font: 500 14px/1 var(--mono); text-align: right; font-variant-numeric: tabular-nums }
@media (max-width: 600px) { .funnel .row { grid-template-columns: 1fr 70px } .funnel .bar { grid-column: 1 / -1; grid-row: 2 } }
.adm table.sh-ledger td, .adm table.sh-ledger th { font-variant-numeric: tabular-nums }
.adm td.num, .adm th.num { text-align: right }
.spark { display: flex; align-items: flex-end; gap: 2px; height: 28px } .spark i { flex: 1; background: var(--ink); min-height: 1px }
.adm .err td { font-size: 14px } .adm .err .msg { font-family: var(--mono); font-size: 13px; overflow-wrap: anywhere }
.two { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 48px } @media (max-width: 860px) { .two { grid-template-columns: 1fr; gap: 0 } }
.scroll { overflow-x: auto }
.fb { list-style: none; margin: 0; padding: 0; border-top: 2px solid var(--ink) }
.fb li { display: grid; grid-template-columns: 150px minmax(0, 1fr) auto; gap: 18px; padding: 16px 0; border-bottom: 1px solid var(--hair) }
.fb li.is-done { opacity: .55 }
.fb .msg { white-space: pre-wrap; overflow-wrap: anywhere; margin: 6px 0 0; max-width: 80ch }
.fb .meta { font: 400 13px/1.5 var(--mono); color: var(--mute); overflow-wrap: anywhere }
@media (max-width: 700px) { .fb li { grid-template-columns: 1fr } }
`;

const n = (x) => Number(x || 0).toLocaleString('en-US');
const pct = (a, b) => (b ? Math.round((a / b) * 100) + '%' : '–');
const when = (t) => new Date(t).toISOString().replace('T', ' ').slice(0, 16);

function spark(values) {
  const max = Math.max(1, ...values);
  return `<div class="spark" aria-hidden="true">${values.map((v) => `<i style="height:${Math.round((v / max) * 100)}%"></i>`).join('')}</div>`;
}

export function adminPage(u, user, cfg = {}, teams = [], feedback = { items: [], counts: [] }) {
  const f = u.funnel;
  const steps = [['Signed up (last 30 days)', f.signed_up], ['Deployed an app', f.deployed], ['Shared it', f.shared], ['Someone else opened it', f.opened_by_someone_else]];
  const col = (k) => u.daily.map((d) => d[k]);
  const body = `<div class="adm">
<span class="sh-label">Admin · ${esc(u.generated_at.replace('T', ' ').slice(0, 16))} UTC · <a href="/api/admin/usage">JSON</a></span>
<h1 class="h-msg" style="margin-top:12px">Usage</h1>

<div class="kpis">
  <div><span class="sh-label">People</span><div class="n">${n(u.totals.users)}</div><div class="s">+${n(u.signups.day)} today · +${n(u.signups.week)} this week</div></div>
  <div><span class="sh-label">Active, 7 days</span><div class="n">${n(u.active_users.week)}</div><div class="s">${n(u.active_users.day)} today · ${n(u.active_users.month)} in 30 days</div></div>
  <div><span class="sh-label">Apps</span><div class="n">${n(u.totals.apps)}</div><div class="s">by ${n(u.totals.publishers)} ${u.totals.publishers === 1 ? 'person' : 'people'} · ${n(u.deploys.week)} deploys this week</div></div>
${u.builder ? `<div><span class="sh-label">AI builder, 14 days</span><div class="n">${n(u.builder.turns)}</div><div class="s">messages from ${n(u.builder.people)} ${u.builder.people === 1 ? 'person' : 'people'} · ≈ $${((u.builder.input_tokens * 2 + u.builder.output_tokens * 10 + u.builder.cache_read_tokens * 0.1 + u.builder.cache_write_tokens * 2.5) / 1e6).toFixed(2)} at Sonnet 5.5 prices</div></div>` : ''}
  <div><span class="sh-label">Errors, 24 h</span><div class="n${u.errors.day ? ' bad' : ''}">${n(u.errors.day)}</div><div class="s">${n(u.errors.week)} this week${u.disk ? ` · disk ${Math.round(u.disk.used_ratio * 100)}% full` : ''}</div></div>
</div>

<h2>Activation</h2>
<div class="funnel">${steps.map(([label, v]) => `<div class="row"><span>${esc(label)}</span><div class="bar"><i style="width:${f.signed_up ? Math.round((v / f.signed_up) * 100) : 0}%"></i></div><span class="pct">${n(v)} · ${pct(v, f.signed_up)}</span></div>`).join('')}</div>
<p class="sh-mute" style="margin-top:14px;font-size:14px">Median time from sign-up to first deploy: ${u.median_minutes_to_first_deploy === null ? 'no deploys yet' : esc(u.median_minutes_to_first_deploy) + ' min'}. The plan's target is first shared app within 5 minutes.</p>

<h2>Last ${u.daily.length} days</h2>
<div class="scroll"><table class="sh-ledger"><thead><tr><th>Day</th>${['Sign-ups', 'Active', 'Deploys', 'Shares', 'Opens by others', 'Limits hit', 'Errors'].map((h) => `<th class="num">${h}</th>`).join('')}</tr></thead><tbody>
<tr><td class="sh-mute">trend</td>${['signups', 'active', 'deploys', 'shares', 'opens', 'limits', 'errors'].map((k) => `<td>${spark(col(k))}</td>`).join('')}</tr>
${[...u.daily].reverse().map((d) => `<tr><td class="sh-mono">${esc(d.day)}</td>${['signups', 'active', 'deploys', 'shares', 'opens', 'limits', 'errors'].map((k) => `<td class="num${k === 'errors' && d[k] ? ' sh-bad' : ''}">${n(d[k])}</td>`).join('')}</tr>`).join('')}
</tbody></table></div>

<div class="two">
<div><h2>Most opened apps, 7 days</h2>
${u.top_apps.length ? `<table class="sh-ledger"><thead><tr><th>App</th><th class="num">People</th><th class="num">Opens</th></tr></thead><tbody>${u.top_apps.map((a) => `<tr><td class="sh-mono">${esc(a.app)}</td><td class="num">${n(a.people)}</td><td class="num">${n(a.opens)}</td></tr>`).join('')}</tbody></table>` : '<p class="sh-mute">Nobody has opened an app someone shared with them yet.</p>'}</div>
<div><h2>Limits hit, 7 days</h2>
${u.limits_hit.length ? `<table class="sh-ledger"><thead><tr><th>Limit</th><th class="num">Times</th><th class="num">People</th></tr></thead><tbody>${u.limits_hit.map((l) => `<tr><td>${esc(l.limit_name)}</td><td class="num">${n(l.n)}</td><td class="num">${n(l.people)}</td></tr>`).join('')}</tbody></table>` : '<p class="sh-mute">Nobody hit a plan limit.</p>'}</div>
</div>

<h2>Teams</h2>
<p class="sh-mute" style="max-width:70ch">Teams are switched on here, for organizations that asked. The admin you name manages the team's people${cfg.freePlan ? `; the team's apps get ${esc(cfg.planNames?.team || 'Team plan')} limits${cfg.teamPrice ? ` (${esc(cfg.teamPrice)})` : ''}` : ''}.</p>
${teams.length ? `<div class="scroll"><table class="sh-ledger"><thead><tr><th>Team</th><th>Address</th><th class="num">Apps</th><th class="num">People</th><th>Since</th></tr></thead><tbody>${teams.map((t) => `<tr><td><a href="/teams/${esc(t.slug)}">${esc(t.name)}</a></td><td class="sh-mono"><a href="${esc(t.url)}">${esc(t.url.replace(/^https?:\/\//, '').replace(/\/$/, ''))}</a></td><td class="num">${n(t.usage.apps)}${t.limits.apps ? ' / ' + n(t.limits.apps) : ''}</td><td class="num">${n(t.usage.members)}</td><td class="sh-mono">${t.created_at ? when(t.created_at).slice(0, 10) : ''}</td></tr>`).join('')}</tbody></table></div>` : '<p class="sh-mute">No teams yet.</p>'}
<form id="new-team" class="stack" style="max-width:560px;margin-top:22px">
  <label>Team name<input name="name" placeholder="Acme" required></label>
  <label>Address<span style="display:flex;align-items:center;gap:8px"><input name="slug" placeholder="acme" pattern="[a-z0-9](?:[a-z0-9-]{0,38}[a-z0-9])?" required style="flex:1"><span class="sh-mono sh-mute">.${esc(cfg.baseHost || '')}</span></span></label>
  <label>Team admin's email<input type="email" name="admin" placeholder="lead@acme.com" required></label>
  <div><button>Switch on the team</button></div>
  <p class="form-error" id="team-error" role="alert" hidden></p>
</form>
<script>
document.getElementById('new-team').addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = e.target, err = document.getElementById('team-error');
  const r = await fetch('/api/teams', { method: 'POST', headers: { 'x-shed-csrf': '1', 'content-type': 'application/json' }, body: JSON.stringify({ name: f.name.value, slug: f.slug.value.trim().toLowerCase(), admin: f.admin.value }) });
  const j = await r.json();
  if (!r.ok) { err.textContent = j.error; err.hidden = false; return; }
  location.href = '/teams/' + j.slug;
});
</script>

<h2 id="feedback">Feedback</h2>
<p class="sh-mute" style="max-width:70ch">${Object.entries(FEEDBACK_KINDS).map(([k, [t]]) => { const c = feedback.counts.find((x) => x.kind === k); return `${esc(t)}: <b>${n(c?.open)}</b> open of ${n(c?.n)}`; }).join(' · ')}. New messages also go to the alert inboxes and webhook.</p>
${feedback.items.length ? `<ul class="fb">${feedback.items.map((f) => `<li class="${f.done_at ? 'is-done' : ''}"><div><span class="sh-tape${f.kind === 'problem' || f.kind === 'abuse' ? '' : ' is-ghost'}">${esc(FEEDBACK_KINDS[f.kind]?.[0] || f.kind)}</span><div class="meta" style="margin-top:8px">${when(f.created_at)}<br>via ${esc(f.via)}</div></div>
<div><div class="meta">${f.email ? `<a href="mailto:${esc(f.email)}?subject=${encodeURIComponent('Your Shed feedback')}">${esc(f.email)}</a>` : 'anonymous'}${f.page ? ` · on ${esc(f.page)}` : ''}</div><p class="msg">${esc(f.message)}</p></div>
<div><button class="is-quiet is-small" data-fb="${esc(f.id)}" data-done="${f.done_at ? '0' : '1'}">${f.done_at ? 'Reopen' : 'Done'}</button></div></li>`).join('')}</ul>` : '<p class="sh-mute">No feedback yet. The link is in every page\'s footer, at /feedback, and in the CLI as shed feedback.</p>'}
<script>
document.querySelectorAll('[data-fb]').forEach((b) => b.addEventListener('click', async () => {
  const r = await fetch('/api/admin/feedback/' + b.dataset.fb, { method: 'POST', headers: { 'x-shed-csrf': '1', 'content-type': 'application/json' }, body: JSON.stringify({ done: b.dataset.done === '1' }) });
  if (r.ok) location.reload();
}));
</script>

<h2>Recent sign-ups</h2>
${u.recent_signups.length ? `<div class="scroll"><table class="sh-ledger"><thead><tr><th>When (UTC)</th><th>Email</th><th>From</th><th class="num">Apps</th></tr></thead><tbody>${u.recent_signups.map((s) => `<tr><td class="sh-mono">${when(s.at)}</td><td class="sh-mono">${esc(s.email)}</td><td>${esc(s.via || '')}</td><td class="num">${n(s.apps)}</td></tr>`).join('')}</tbody></table></div>` : '<p class="sh-mute">No sign-ups recorded yet.</p>'}

<h2>Recent errors</h2>
${u.recent_errors.length ? `<div class="scroll"><table class="sh-ledger err"><thead><tr><th>When (UTC)</th><th>Status</th><th>Route</th><th>App</th><th>Message</th></tr></thead><tbody>${u.recent_errors.map((e) => `<tr><td class="sh-mono">${when(e.at)}</td><td>${esc(e.status)}</td><td class="sh-mono">${esc(e.route)}</td><td class="sh-mono">${esc(e.app || '')}</td><td class="msg">${esc(e.message)}</td></tr>`).join('')}</tbody></table></div>` : '<p class="sh-mute">No server errors recorded. Stack traces are in the logs: fly logs -a shed-emergentai.</p>'}
</div>`;
  return layout('Admin', `<style>${CSS}</style>${body}`, user, { wide: true });
}
