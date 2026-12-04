// The landing page's hero animation: ask an agent, get a link, invite someone, and watch
// their entry land on your screen live. Three short scenes, one per kind of person Shed is
// for. Without JavaScript, or with reduced motion, it shows the finished first scene.

const SCENES = [
  { tab: 'Team tool', tool: 'Claude Code', where: '~/standup', prompt: 'Put this on Shed and share it with the team.',
    slug: 'standup', title: 'Standup', sub: 'Thursday · design team', shared: 'Shared with everyone at yourco.com',
    email: 'sam@yourco.com', invite: 'You\'re invited to Standup',
    rows: [['Ana', 'Shipped the login fix'], ['Lee', 'Pairing on onboarding']], add: ['Sam', 'Reviewing the PR'], btn: 'Post', noun: 'updates' },
  { tab: 'Client demo', tool: 'Cursor', where: '~/acme-demo', prompt: 'Ship the Acme portal demo and share it with pat@acme.com.',
    slug: 'acme-demo', title: 'Acme order portal', sub: 'Prototype · feedback welcome', shared: 'Shared with pat@acme.com · invite sent',
    email: 'pat@acme.com', invite: 'Northwind shared a demo with you',
    rows: [['You', 'Bulk reorder is in'], ['You', 'New: live delivery tracking']], add: ['Pat', 'Love it. Can we export CSV?'], btn: 'Send', noun: 'notes' },
  { tab: 'Made in a chat', tool: 'Claude', where: 'chat', prompt: 'Turn this into a sign-up sheet for Saturday and put it on Shed.',
    slug: 'park-cleanup', title: 'Park clean-up', sub: 'Saturday 10 am · bring gloves', shared: 'Anyone with the link can sign up',
    email: 'priya@gmail.com', invite: 'Park clean-up: sign up',
    rows: [['Maya', 'Bringing bin bags'], ['Jo', '10 am, with two kids']], add: ['Priya', 'I\'ll bring coffee'], btn: 'Sign up', noun: 'sign-ups' },
];

// One scene's markup. Runs on the server and, as source, in the browser, so it uses nothing from outside.
function scene(s, host) {
  const e = (v) => String(v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const row = ([who, text], cls, when) => `<li class="${cls}"><i>${e(who[0])}</i><span><b>${e(who)}</b> ${e(text)}</span><em>${when}</em></li>`;
  const app = (where) => `<div class="hx-app">
      <div class="hx-h"><b>${e(s.title)}</b><span>${e(s.sub)}</span></div>
      <ul>${s.rows.map((r, k) => row(r, '', k ? '2m' : '9m')).join('')}${row(s.add, 'is-new', 'now')}</ul>
      <div class="hx-in"><span class="hx-field" data-ph="${where === 'phone' ? 'Write something…' : 'Add one…'}"></span><span class="hx-btn">${e(s.btn)}</span></div>
    </div>`;
  const n = s.rows.length;
  return `<div class="hx-chat">
    <div class="hx-bar"><span>${e(s.tool)}</span><span>${e(s.where)}</span></div>
    <p class="hx-ask"><span class="hx-you">›</span> <span class="hx-prompt">${e(s.prompt)}</span></p>
    <p class="think"><i></i><i></i><i></i></p>
    <p class="al a1"><span class="ok">✓</span> Deployed ${e(s.slug)} <span class="dim">v1</span></p>
    <p class="al a2"><span class="hx-tape">${e(s.slug)}.${e(host)}</span></p>
    <p class="al a3"><span class="ok">✓</span> ${e(s.shared)}</p>
  </div>
  <div class="hx-web">
    <div class="hx-url"><span class="dots"><i></i><i></i><i></i></span><span class="pill">${e(s.slug)}.${e(host)}</span><span class="hx-live"><i></i>live · 2 here</span></div>
    ${app('web')}
    <div class="hx-count"><span class="c-a">${n} ${e(s.noun)}</span><span class="c-b">${n + 1} ${e(s.noun)}</span> · saved for everyone</div>
  </div>
  <div class="hx-phone"><div class="hx-screen">
    <div class="hx-status"><span>9:41</span><span class="hx-who">● ${e(s.email)}</span></div>
    <div class="hx-notif"><span>Shed · now</span><b>${e(s.invite)}</b><em>Tap to sign in as ${e(s.email)}</em></div>
    ${app('phone')}
  </div></div>`;
}

export const HERO_CSS = `
/* Hero animation */
.hx { position: relative; width: 100%; container-type: inline-size }
.hx-tabs { display: flex; gap: 4px; flex-wrap: wrap; margin-bottom: 14px }
.hx-tab { font: 500 11px/1 var(--mono); text-transform: uppercase; letter-spacing: .09em; padding: 8px 10px; border: 1px solid var(--hair); background: none; color: var(--mute); cursor: pointer }
.hx-tab:hover { color: var(--ink); background: none; box-shadow: none }
.hx-tab[aria-selected="true"] { color: var(--ink); border-color: var(--ink); box-shadow: inset 0 -3px 0 var(--signal) }
.hx-stage { --u: calc(100cqw / 640); position: relative; height: calc(472 * var(--u)); font-size: calc(13 * var(--u)) }
.hx-stage > div { position: absolute; transition: opacity .45s ease, transform .6s cubic-bezier(.2, .8, .2, 1), filter .45s ease }
.hx-stage p { margin: 0 }

.hx-chat { left: 0; top: 0; width: calc(392 * var(--u)); height: calc(232 * var(--u)); background: #15140f; color: #e9e6dc; font: 400 calc(12.5 * var(--u))/1.75 var(--mono);
  padding: calc(14 * var(--u)) calc(18 * var(--u)); box-shadow: 0 0 0 1px var(--hair); z-index: 1 }
.hx-bar { display: flex; justify-content: space-between; color: #8b877b; font-size: calc(10.5 * var(--u)); letter-spacing: .1em; text-transform: uppercase; border-bottom: 1px solid #2e2c25; padding-bottom: calc(8 * var(--u)); margin-bottom: calc(10 * var(--u)) }
.hx-ask { min-height: calc(44 * var(--u)) } .hx-you { color: #f2c200 } .hx-chat .ok { color: #9fd3a8 } .hx-chat .dim { color: #8b877b }
.hx-tape, .hx-fly { display: inline-block; margin: calc(4 * var(--u)) 0; background: #f2c200; color: #15140f; font: 600 calc(12.5 * var(--u))/1 var(--mono); letter-spacing: .1em; text-transform: uppercase;
  padding: calc(8 * var(--u)) calc(13 * var(--u)) calc(7 * var(--u)); clip-path: polygon(0 0, 100% 0, calc(100% - 5px) 50%, 100% 100%, 0 100%, 5px 50%); white-space: nowrap }
.hx-fly { position: absolute; margin: 0; z-index: 5; pointer-events: none }
.think { display: none; gap: 5px; padding: calc(6 * var(--u)) 0 } .think i { width: 6px; height: 6px; border-radius: 50%; background: #8b877b; animation: hx-dot 1s infinite } .think i:nth-child(2) { animation-delay: .15s } .think i:nth-child(3) { animation-delay: .3s }
.al { transition: opacity .35s ease, transform .35s ease } .hx-tape { transition: clip-path 1s steps(18) }

.hx-web { left: calc(236 * var(--u)); top: calc(150 * var(--u)); width: calc(404 * var(--u)); height: calc(304 * var(--u)); background: var(--paper); border: 1.5px solid var(--ink);
  box-shadow: calc(8 * var(--u)) calc(8 * var(--u)) 0 var(--signal); z-index: 2; overflow: hidden }
.hx-url { display: flex; align-items: center; gap: calc(10 * var(--u)); height: calc(32 * var(--u)); padding: 0 calc(10 * var(--u)); background: var(--paper-2); border-bottom: 1.5px solid var(--ink); font: 400 calc(10.5 * var(--u))/1 var(--mono) }
.dots { display: flex; gap: 4px } .dots i { width: calc(7 * var(--u)); height: calc(7 * var(--u)); border-radius: 50%; background: var(--hair) }
.pill { flex: 1; padding: calc(5 * var(--u)) calc(8 * var(--u)); background: var(--paper); border: 1px solid var(--hair); white-space: nowrap; overflow: hidden; text-overflow: ellipsis }
.hx-live { display: flex; align-items: center; gap: 5px; color: var(--mute); white-space: nowrap } .hx-live i { width: 7px; height: 7px; border-radius: 50%; background: #3fae5a }
.hx-web .hx-app { padding: calc(16 * var(--u)) calc(18 * var(--u)) 0 }
.hx-count { position: absolute; left: calc(18 * var(--u)); bottom: calc(12 * var(--u)); font: 400 calc(10.5 * var(--u))/1 var(--mono); color: var(--mute) } .hx-count .c-a { display: none }

.hx-app .hx-h { padding-bottom: calc(8 * var(--u)); border-bottom: 2px solid var(--ink) }
.hx-app .hx-h b { display: block; font-size: 1.3em; font-stretch: 112%; line-height: 1.1 } .hx-app .hx-h span { font: 400 .8em/1.6 var(--mono); color: var(--mute) }
.hx-app ul { list-style: none; margin: 0; padding: 0 }
.hx-app li { display: flex; align-items: center; gap: .6em; padding: .55em .3em; border-bottom: 1px solid var(--hair); line-height: 1.25 }
.hx-app li i { flex: none; display: grid; place-items: center; width: 1.7em; height: 1.7em; border-radius: 50%; font: 600 .8em/1 var(--sans); font-style: normal; background: var(--paper-2); border: 1px solid var(--hair) }
.hx-app li span { flex: 1; min-width: 0 } .hx-app li em { font: 400 .78em/1 var(--mono); color: var(--mute); font-style: normal }
.hx-app li.is-new i { background: #f2c200; color: #15140f; border-color: #15140f }
.hx-in { display: flex; gap: .5em; margin-top: .8em }
.hx-field { flex: 1; min-width: 0; padding: .45em .6em; border: 1.5px solid var(--ink); white-space: nowrap; overflow: hidden; min-height: 2.2em; box-sizing: border-box }
.hx-field:empty::before { content: attr(data-ph); color: var(--mute) }
.hx-field.is-typing::after { content: ''; display: inline-block; width: 1px; height: 1em; background: var(--ink); vertical-align: -2px; animation: hx-blink 1s steps(1) infinite }
.hx-btn { padding: .45em .8em; background: var(--ink); color: var(--paper); font-weight: 600; white-space: nowrap }

.hx-phone { left: calc(30 * var(--u)); top: calc(196 * var(--u)); width: calc(168 * var(--u)); height: calc(272 * var(--u)); padding: calc(7 * var(--u)); background: #15140f; border-radius: calc(26 * var(--u));
  box-shadow: 0 0 0 1px var(--hair), 0 calc(18 * var(--u)) calc(40 * var(--u)) rgba(0, 0, 0, .25); z-index: 3 }
.hx-screen { position: relative; height: 100%; background: var(--paper); border-radius: calc(20 * var(--u)); overflow: hidden; padding: calc(8 * var(--u)) calc(10 * var(--u)); font-size: calc(10.5 * var(--u)) }
.hx-status { display: flex; justify-content: space-between; font: 600 .82em/1 var(--sans); margin-bottom: calc(10 * var(--u)) } .hx-who { color: #3fae5a; font: 400 .78em/1 var(--mono) }
.hx-phone .hx-app li { padding: .5em .1em } .hx-phone .hx-app li em { display: none } .hx-phone .hx-btn { padding: .45em .55em }
.hx-notif { display: none; padding: .8em .9em; background: var(--paper-2); border: 1px solid var(--hair); border-radius: calc(12 * var(--u)); line-height: 1.35 }
.hx-notif span { display: block; font: 400 .78em/1.4 var(--mono); color: var(--mute) } .hx-notif b { display: block } .hx-notif em { display: block; color: var(--ink-2); font-style: normal; font-size: .9em }
.hx-ripple { position: absolute; z-index: 6; width: 44px; height: 44px; margin: -22px 0 0 -22px; border-radius: 50%; background: rgba(242, 194, 0, .55); pointer-events: none }

.hx-steps { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 8px; margin: 22px 0 0; padding: 0; list-style: none; counter-reset: s }
.hx-steps li { counter-increment: s; font: 500 11px/1.35 var(--mono); text-transform: uppercase; letter-spacing: .07em; color: var(--mute); padding-top: 9px; border-top: 2px solid var(--hair); transition: color .3s, border-color .3s }
.hx-steps li::before { content: '0' counter(s) ' '; color: var(--mute) }
.hx-steps li.is-on { color: var(--ink); border-color: #f2c200 }

/* The timeline: with .is-anim, each part waits for its step. Without it, everything shows. */
.hx.is-anim .hx-prompt:empty::after { content: ''; display: inline-block; width: .55em; height: 1.05em; background: #e9e6dc; vertical-align: -2px; animation: hx-blink 1s steps(1) infinite }
.hx.is-anim.s1:not(.s2) .think { display: flex }
.hx.is-anim:not(.s2) .a1, .hx.is-anim:not(.s4) .a3 { opacity: 0; transform: translateY(6px) }
.hx.is-anim:not(.s3) .hx-tape { clip-path: inset(0 100% 0 0) }
.hx.is-anim:not(.s5) .hx-phone { opacity: 0; transform: translateY(40px) rotate(-5deg) }
.hx.is-anim:not(.s6) .hx-notif { display: block } .hx.is-anim:not(.s6) .hx-phone .hx-app, .hx.is-anim:not(.s6) .hx-who { display: none }
.hx.is-anim.s6 .hx-phone .hx-app { animation: hx-open .45s cubic-bezier(.2, .8, .2, 1) both }
.hx.is-anim:not(.s7) .hx-web { opacity: 0; transform: translate(40px, 24px) scale(.96) }
.hx.is-anim.s7 .hx-chat { opacity: .82; transform: scale(.97) translate(-6px, -6px) }
.hx.is-anim:not(.s8) .hx-phone .is-new, .hx.is-anim:not(.s9) .hx-web .is-new { display: none }
.hx.is-anim.s8 .hx-phone .is-new, .hx.is-anim.s9 .hx-web .is-new { animation: hx-new 2.2s ease-out both }
.hx.is-anim:not(.s9) .hx-count .c-b { display: none } .hx.is-anim:not(.s9) .hx-count .c-a { display: inline }
.hx.is-anim.s9 .hx-live i { animation: hx-ping 1.2s ease-out 2 }
.hx.is-anim.s9 .hx-web { box-shadow: calc(8 * var(--u)) calc(8 * var(--u)) 0 #3fae5a }
.hx.is-out .hx-stage > div { opacity: 0 !important; transition-duration: .35s }

@keyframes hx-dot { 50% { opacity: .2 } }
@keyframes hx-blink { 50% { opacity: 0 } }
@keyframes hx-open { from { opacity: 0; transform: scale(.94) } }
@keyframes hx-new { 0% { opacity: 0; transform: translateY(-8px); background: #f2c200; color: #15140f } 25% { opacity: 1; transform: none; background: #f2c200; color: #15140f } 100% { background: transparent } }
@keyframes hx-ping { 0% { box-shadow: 0 0 0 0 rgba(63, 174, 90, .6) } 100% { box-shadow: 0 0 0 10px rgba(63, 174, 90, 0) } }

/* Narrow: stack the chat above the phone and the browser. */
@container (max-width: 480px) {
  .hx-stage { --u: calc(100cqw / 400); height: calc(590 * var(--u)); font-size: calc(12 * var(--u)) }
  .hx-chat { width: 100%; height: calc(210 * var(--u)) }
  .hx-web { left: 0; top: calc(232 * var(--u)); width: calc(292 * var(--u)); height: calc(300 * var(--u)) }
  .hx-phone { left: auto; right: 0; top: calc(312 * var(--u)); width: calc(150 * var(--u)); height: calc(272 * var(--u)) }
  .hx-steps { grid-template-columns: repeat(2, minmax(0, 1fr)) }
}
@media (prefers-reduced-motion: reduce) { .hx *, .hx *::before, .hx *::after { animation: none !important; transition: none !important } }
`;

export function hero(cfg) {
  const host = (cfg.appsHost || cfg.baseHost).replace(/:\d+$/, '');
  const json = (v) => JSON.stringify(v).replace(/</g, '\\u003c');
  return `<div class="hx" id="hx" aria-label="An agent puts an app online, shares it, and an entry made on a phone appears on the owner's screen live">
  <div class="hx-tabs" role="tablist" aria-label="Pick an example">${SCENES.map((s, i) => `<button class="hx-tab" type="button" role="tab" aria-selected="${i === 0}">${s.tab}</button>`).join('')}</div>
  <div class="hx-stage" aria-hidden="true">${scene(SCENES[0], host)}</div>
  <ol class="hx-steps"><li>Ask your agent</li><li>Live at its own link</li><li>Invite by email</li><li>Same data, live, everywhere</li></ol>
</div>
<script>
(() => {
  const SCENES = ${json(SCENES)}, HOST = ${json(host)};
  const scene = ${scene.toString()};
  const root = document.getElementById('hx'); if (!root) return;
  const stage = root.querySelector('.hx-stage'), tabs = [...root.querySelectorAll('.hx-tab')], caps = [...root.querySelectorAll('.hx-steps li')];
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let cur = 0, timers = [], seen = false;
  const at = (ms, fn) => timers.push(setTimeout(fn, ms));
  const q = (sel) => stage.querySelector(sel);
  function steps(n) {
    for (let k = 1; k <= 9; k++) root.classList.toggle('s' + k, k <= n);
    const c = n >= 8 ? 3 : n >= 5 ? 2 : n >= 2 ? 1 : 0;
    caps.forEach((li, k) => li.classList.toggle('is-on', root.classList.contains('is-anim') && k === c));
  }
  function type(el, text, start, per) { for (let k = 1; k <= text.length; k++) at(start + k * per, () => { el.textContent = text.slice(0, k); }); return start + text.length * per; }
  function pos(el) { const s = stage.getBoundingClientRect(), r = el.getBoundingClientRect(); return { x: r.left - s.left, y: r.top - s.top, w: r.width, h: r.height }; }
  function tap(el) {
    const p = pos(el), d = document.createElement('i');
    d.className = 'hx-ripple'; d.style.left = p.x + p.w / 2 + 'px'; d.style.top = p.y + p.h / 2 + 'px'; stage.appendChild(d);
    d.animate([{ transform: 'scale(.2)', opacity: 1 }, { transform: 'scale(1.4)', opacity: 0 }], { duration: 520, easing: 'ease-out' }).onfinish = () => d.remove();
  }
  // The link prints in the chat, then flies to the phone as the invite.
  function fly() {
    const from = q('.hx-tape'), to = q('.hx-notif'), a = pos(from), b = pos(to);
    const c = from.cloneNode(true); c.className = 'hx-fly'; c.style.left = a.x + 'px'; c.style.top = a.y + 'px'; stage.appendChild(c);
    const dx = b.x + 8 - a.x, dy = b.y + 6 - a.y;
    c.animate([
      { transform: 'translate(0, 0) rotate(0) scale(1)', opacity: 1 },
      { transform: 'translate(' + dx * .45 + 'px, ' + (dy * .45 - 50) + 'px) rotate(-8deg) scale(1.08)', opacity: 1, offset: .5 },
      { transform: 'translate(' + dx + 'px, ' + dy + 'px) rotate(0) scale(.5)', opacity: 0 },
    ], { duration: 950, easing: 'cubic-bezier(.45, 0, .2, 1)', fill: 'forwards' }).onfinish = () => c.remove();
  }
  function stop() { timers.forEach(clearTimeout); timers = []; stage.querySelectorAll('.hx-fly, .hx-ripple').forEach((e) => e.remove()); root.classList.remove('is-out'); }
  function play(i) {
    stop(); cur = i;
    tabs.forEach((t, k) => t.setAttribute('aria-selected', String(k === i)));
    stage.innerHTML = scene(SCENES[i], HOST);
    if (still) { root.classList.remove('is-anim'); steps(9); return; }
    const s = SCENES[i], prompt = q('.hx-prompt'), field = q('.hx-phone .hx-field');
    prompt.textContent = ''; root.classList.add('is-anim'); steps(0);
    let t = type(prompt, s.prompt, 400, Math.min(42, 2300 / s.prompt.length));
    at(t += 250, () => steps(1));
    at(t += 900, () => steps(2));
    at(t += 450, () => steps(3));
    at(t += 1100, () => steps(4));
    at(t += 700, () => steps(5));
    at(t += 350, fly);
    at(t += 1200, () => tap(q('.hx-notif')));
    at(t += 300, () => steps(6));
    at(t += 700, () => steps(7));
    at(t += 900, () => field.classList.add('is-typing'));
    t = type(field, s.add[1], t + 200, 48);
    at(t += 350, () => tap(q('.hx-phone .hx-btn')));
    at(t += 200, () => { field.textContent = ''; field.classList.remove('is-typing'); steps(8); });
    at(t += 450, () => steps(9));
    at(t += 3800, () => root.classList.add('is-out'));
    at(t += 450, () => play((cur + 1) % SCENES.length));
  }
  tabs.forEach((t, k) => t.addEventListener('click', () => play(k)));
  // Play only while it's on screen; start from the top of a scene when it comes back.
  new IntersectionObserver(([e]) => {
    if (e.isIntersecting && !seen) { seen = true; play(cur); }
    else if (!e.isIntersecting && seen) { seen = false; stop(); }
  }, { threshold: .25 }).observe(root);
})();
</script>`;
}
