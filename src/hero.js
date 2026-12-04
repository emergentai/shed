// The landing page's hero animation, in three beats: ask your agent, get a link, and watch what
// someone else types land on your screen live. It cycles through three short scenes, one for each
// kind of person Shed is for. Without JavaScript, or with reduced motion, it shows the first scene finished.

const SCENES = [
  { tab: 'Team tool', prompt: 'Put this on Shed and share it with the team.', slug: 'standup', sent: 'Shared with everyone at yourco.com',
    title: 'Standup', rows: [['Ana', 'Shipped the login fix'], ['Lee', 'Pairing on onboarding']], add: ['Sam', 'Reviewing the PR'], btn: 'Post' },
  { tab: 'Client demo', prompt: 'Ship the Acme demo and share it with pat@acme.com.', slug: 'acme-demo', sent: 'Invite sent to pat@acme.com',
    title: 'Acme portal', rows: [['You', 'Bulk reorder is in'], ['You', 'Live delivery tracking']], add: ['Pat', 'Love it. CSV export?'], btn: 'Send' },
  { tab: 'Made in a chat', prompt: 'Make this a sign-up sheet and put it on Shed.', slug: 'park-cleanup', sent: 'Anyone with the link can sign up',
    title: 'Park clean-up', rows: [['Maya', 'Bringing bin bags'], ['Jo', '10 am, with two kids']], add: ['Priya', 'I\'ll bring coffee'], btn: 'Sign up' },
];

// One scene's markup. Runs on the server and, as source, in the browser, so it uses nothing from outside.
function scene(s, host) {
  const e = (v) => String(v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const row = ([who, text], cls) => `<li class="${cls}"><i>${e(who[0])}</i><span><b>${e(who)}</b> ${e(text)}</span></li>`;
  const app = () => `<b class="hx-title">${e(s.title)}</b><ul>${s.rows.map((r) => row(r, '')).join('')}${row(s.add, 'is-new')}</ul>`;
  return `<div class="hx-ask"><span class="hx-you">›</span><span class="hx-prompt">${e(s.prompt)}</span></div>
  <div class="hx-ship"><span class="hx-tape">${e(s.slug)}.${e(host)}</span><span class="hx-sent">✓ ${e(s.sent)}</span></div>
  <div class="hx-pair">
    <div class="hx-win"><div class="hx-bar"><span class="dots"><i></i><i></i><i></i></span><span>You</span><span class="hx-live"><i></i>live</span></div><div class="hx-app">${app()}
      <div class="hx-in"><span class="hx-field"></span><span class="hx-btn">${e(s.btn)}</span></div></div></div>
    <div class="hx-phone"><div class="hx-bar"><span>${e(s.add[0])}</span><span class="hx-live"><i></i>live</span></div><div class="hx-app">${app()}
      <div class="hx-in"><span class="hx-field"></span><span class="hx-btn">${e(s.btn)}</span></div></div></div>
  </div>`;
}

export const HERO_CSS = `
/* Hero animation */
.hx { width: 100%; max-width: 620px; justify-self: end }
.hx-stage { display: grid; gap: 14px }
.hx-ask { display: flex; gap: 10px; align-items: center; height: 52px; padding: 0 18px; background: #15140f; color: #e9e6dc; font: 400 14px/1 var(--mono); box-shadow: 0 0 0 1px var(--hair); white-space: nowrap; overflow: hidden }
.hx-you { color: #f2c200 }
.hx-ship { display: flex; gap: 14px; align-items: center; flex-wrap: wrap; min-height: 36px }
.hx-tape { display: inline-block; background: #f2c200; color: #15140f; font: 600 13px/1 var(--mono); letter-spacing: .1em; text-transform: uppercase; padding: 10px 16px 9px;
  clip-path: polygon(0 0, 100% 0, calc(100% - 6px) 50%, 100% 100%, 0 100%, 6px 50%); transition: clip-path .9s steps(18) }
.hx-sent { font: 400 12.5px/1.3 var(--mono); color: var(--mute); transition: opacity .4s ease }
.hx-pair { display: grid; grid-template-columns: minmax(0, 1.45fr) minmax(0, 1fr); gap: 14px; align-items: stretch }
.hx-win, .hx-phone { border: 1.5px solid var(--ink); background: var(--paper); transition: opacity .5s ease, transform .6s cubic-bezier(.2, .8, .2, 1) }
.hx-phone { border-radius: 22px; padding: 0 4px 10px; overflow: hidden }
.hx-bar { display: flex; align-items: center; gap: 10px; padding: 9px 14px; border-bottom: 1px solid var(--hair); font: 500 11px/1 var(--mono); text-transform: uppercase; letter-spacing: .08em; color: var(--mute) }
.hx-bar > span:nth-last-child(2) { flex: 1 }
.dots { display: flex; gap: 5px; flex: none !important } .dots i { width: 7px; height: 7px; border-radius: 50%; background: var(--hair) }
.hx-live { display: flex; align-items: center; gap: 6px } .hx-live i { width: 7px; height: 7px; border-radius: 50%; background: #3fae5a }
.hx-app { padding: 14px 16px 6px; font-size: 14px }
.hx-phone .hx-app { padding: 12px 12px 4px; font-size: 13px }
.hx-title { display: block; font-size: 17px; font-stretch: 112%; padding-bottom: 8px; border-bottom: 2px solid var(--ink) }
.hx-app ul { list-style: none; margin: 0; padding: 0 }
.hx-app li { display: flex; align-items: center; gap: 9px; height: 40px; padding: 0 6px; border-bottom: 1px solid var(--hair); line-height: 1.2; overflow: hidden }
.hx-app li span { white-space: nowrap; overflow: hidden; text-overflow: ellipsis }
.hx-app li i { flex: none; display: grid; place-items: center; width: 22px; height: 22px; border-radius: 50%; font: 600 11px/1 var(--sans); font-style: normal; border: 1px solid var(--hair); background: var(--paper-2) }
.hx-app li.is-new i { background: #f2c200; color: #15140f; border-color: #15140f }
.hx-in { display: flex; gap: 6px; margin-top: 10px }
.hx-field:empty::before { content: 'Write…'; color: var(--mute) } .hx-field.is-typing:empty::before { content: none }
.hx-field { flex: 1; min-width: 0; height: 32px; padding: 0 8px; display: flex; align-items: center; border: 1.5px solid var(--ink); white-space: nowrap; overflow: hidden; font-size: 12.5px }
.hx-btn { display: flex; align-items: center; padding: 0 10px; background: var(--ink); color: var(--paper); font-weight: 600; font-size: 12.5px }
.hx-scenes { display: flex; gap: 18px; margin: 18px 0 0; padding: 0 }
.hx-scenes button { padding: 6px 0; border: 0; background: none; font: 500 11px/1 var(--mono); text-transform: uppercase; letter-spacing: .09em; color: var(--mute); box-shadow: inset 0 -2px 0 transparent; cursor: pointer }
.hx-scenes button:hover { background: none; color: var(--ink) }
.hx-scenes button[aria-selected="true"] { color: var(--ink); box-shadow: inset 0 -2px 0 #f2c200 }

/* The timeline. With .is-anim, each part waits for its step; without it, everything shows. */
.hx.is-anim .hx-prompt:empty::after, .hx-field.is-typing::after { content: ''; display: inline-block; width: 2px; height: 1.1em; background: currentColor; vertical-align: -3px; animation: hx-blink 1s steps(1) infinite }
.hx.is-anim:not(.s1) .hx-tape { clip-path: inset(0 100% 0 0) }
.hx.is-anim:not(.s2) .hx-sent { opacity: 0 }
.hx.is-anim:not(.s3) .hx-win, .hx.is-anim:not(.s3) .hx-phone { opacity: 0; transform: translateY(14px) }
.hx.is-anim .hx-phone { transition-delay: .12s }
.hx.is-anim:not(.s4) .hx-phone .is-new, .hx.is-anim:not(.s5) .hx-win .is-new { visibility: hidden }
.hx.is-anim.s4 .hx-phone .is-new, .hx.is-anim.s5 .hx-win .is-new { animation: hx-new 2.4s ease-out both }
.hx.is-anim.s5 .hx-win .hx-live i { animation: hx-ping 1.1s ease-out 2 }
.hx.is-out .hx-stage > * { opacity: 0 !important; transition: opacity .35s ease }
@keyframes hx-blink { 50% { opacity: 0 } }
@keyframes hx-new { 0% { opacity: 0; transform: translateY(-6px); background: #f2c200; color: #15140f } 22% { opacity: 1; transform: none; background: #f2c200; color: #15140f } 100% { background: transparent } }
@keyframes hx-ping { 0% { box-shadow: 0 0 0 0 rgba(63, 174, 90, .7) } 100% { box-shadow: 0 0 0 9px rgba(63, 174, 90, 0) } }
@media (max-width: 920px) { .hx { max-width: none; justify-self: stretch } }
@media (max-width: 520px) { .hx-ask { font-size: 12.5px; line-height: 1.5; height: auto; min-height: 52px; padding: 10px 14px; white-space: normal; align-items: flex-start } .hx-app, .hx-phone .hx-app { font-size: 12.5px } .hx-pair { grid-template-columns: minmax(0, 1.2fr) minmax(0, 1fr); gap: 10px } .hx-win .dots, .hx-win .hx-in { display: none } .hx-scenes { gap: 14px } }
@media (prefers-reduced-motion: reduce) { .hx *, .hx *::before, .hx *::after { animation: none !important; transition: none !important } }
`;

export function hero(cfg) {
  const host = (cfg.appsHost || cfg.baseHost).replace(/:\d+$/, '');
  const json = (v) => JSON.stringify(v).replace(/</g, '\\u003c');
  return `<div class="hx" id="hx">
  <div class="hx-stage" role="img" aria-label="Ask your agent to put an app on Shed, get a link, and see what someone else adds appear on your screen live">${scene(SCENES[0], host)}</div>
  <div class="hx-scenes" role="tablist" aria-label="Examples">${SCENES.map((s, i) => `<button type="button" role="tab" aria-selected="${i === 0}">${s.tab}</button>`).join('')}</div>
</div>
<script>
(() => {
  const SCENES = ${json(SCENES)}, HOST = ${json(host)};
  const scene = ${scene.toString()};
  const root = document.getElementById('hx'); if (!root) return;
  const stage = root.querySelector('.hx-stage'), tabs = [...root.querySelectorAll('.hx-scenes button')];
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let cur = 0, timers = [], on = false;
  const at = (ms, fn) => timers.push(setTimeout(fn, ms));
  const steps = (n) => { for (let k = 1; k <= 5; k++) root.classList.toggle('s' + k, k <= n); };
  const type = (el, text, start, per) => { for (let k = 1; k <= text.length; k++) at(start + k * per, () => { el.textContent = text.slice(0, k); }); return start + text.length * per; };
  function stop() { timers.forEach(clearTimeout); timers = []; root.classList.remove('is-out'); }
  function play(i) {
    stop(); cur = i;
    tabs.forEach((t, k) => t.setAttribute('aria-selected', String(k === i)));
    stage.innerHTML = scene(SCENES[i], HOST);
    if (still) { root.classList.remove('is-anim'); steps(5); return; }
    const s = SCENES[i], prompt = stage.querySelector('.hx-prompt'), field = stage.querySelector('.hx-phone .hx-field');
    prompt.textContent = ''; root.classList.add('is-anim'); steps(0);
    let t = type(prompt, s.prompt, 350, 34);
    at(t += 350, () => steps(1));
    at(t += 700, () => steps(2));
    at(t += 450, () => steps(3));
    at(t += 900, () => field.classList.add('is-typing'));
    t = type(field, s.add[1], t + 150, 55);
    at(t += 350, () => { field.textContent = ''; field.classList.remove('is-typing'); steps(4); });
    at(t += 300, () => steps(5));
    at(t += 3200, () => root.classList.add('is-out'));
    at(t += 400, () => play((cur + 1) % SCENES.length));
  }
  tabs.forEach((t, k) => t.addEventListener('click', () => play(k)));
  // Play only while it's on screen, and start a scene from the top when it comes back.
  new IntersectionObserver(([e]) => {
    if (e.isIntersecting && !on) { on = true; play(cur); }
    else if (!e.isIntersecting && on) { on = false; stop(); }
  }, { threshold: .3 }).observe(root);
})();
</script>`;
}
