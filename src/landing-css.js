// Shed's own look for full-width pages: the yellow bar and bands (SUN_CSS), and the landing styles that
// /connect, /migrate, /start and the dashboard share.

/** The yellow top bar and full-width bands: the landing page, /connect, the dashboard and an app's page. */
export const SUN_CSS = `main.page { max-width: none; padding: 0 } body > .sh-foot { margin-top: 0; border-top: 0 }
.sh-top .sh-frame, .sh-foot .sh-frame, .w { max-width: 1240px }
.w { margin: 0 auto; padding: 0 28px }
.sun { --ink: #15140f; --ink-2: #39331d; --paper: #f2c200; --paper-2: #e2b400; --mute: #5d4d0c; --hair: rgba(21, 20, 15, .22); --signal: #fffdf3; background: var(--paper); color: var(--ink) }
body > .sh-top { --ink: #15140f; --ink-2: #39331d; --paper: #f2c200; --mute: #5d4d0c; --hair: rgba(21, 20, 15, .35); --signal: #fffdf3; background: #f2c200; color: #15140f; border-bottom: 0 }
`;

/** The landing page's styles, shared with the use case pages. */
export const LANDING_CSS = `
${SUN_CSS}.night { --ink: #f4f2ea; --ink-2: #c3bfb2; --paper: #15140f; --paper-2: #24221b; --mute: #948f81; --hair: rgba(244, 242, 234, .17); background: var(--paper); color: var(--ink) }
.home h2 { font-size: clamp(34px, 4.7vw, 64px); line-height: .98; font-weight: 800; font-stretch: 122%; letter-spacing: -.03em; max-width: 18ch; text-wrap: balance }
.home .sub { font-size: 19px; line-height: 1.5; color: var(--ink-2); max-width: 52ch; margin: 20px 0 0 }
.home .band { padding: 128px 0 }
.home .ctas { display: flex; gap: 12px; flex-wrap: wrap }
.home .sh-btn { padding: 16px 24px; font-size: 16.5px }
@media (max-width: 760px) { .home .band { padding: 80px 0 } }

/* Hero: the promise, then a real app filling the window */
.home .hero { max-width: none; padding: 64px 0 0; text-align: center; background: linear-gradient(#f2c200 calc(100% - 190px), var(--under) 0) } .home { --under: #f4f4f0 }
@media (prefers-color-scheme: dark) { :root:not([data-theme="light"]) .home { --under: #12110d } } :root[data-theme="dark"] .home { --under: #12110d }
.hero h1 { font-size: clamp(39px, 7.3vw, 108px); line-height: .92; text-wrap: balance; letter-spacing: -.045em; margin: 0 auto; max-width: none } .hero h1 span { display: block }
.hero .sub { margin: 26px auto 0; text-wrap: balance; font-size: clamp(18px, 1.7vw, 22px); max-width: 60ch }
.hero .ctas { justify-content: center; margin-top: 32px }
.hero .fine { margin: 16px auto 0; font-size: 14.5px; color: var(--ink-2) }
.picks { display: inline-flex; margin-top: 44px; border: 2px solid var(--ink); max-width: 100% }
.picks button { border: 0; background: transparent; color: var(--ink); padding: 12px 20px; font-size: 15px } .picks button + button { border-left: 2px solid var(--ink) } @media (max-width: 700px) { .hero .picks { display: flex; overflow-x: auto; scrollbar-width: none } .hero .picks button { flex: none } }
.picks button[aria-selected=true] { background: var(--ink); color: var(--paper) }
.stage { position: relative; max-width: 1060px; margin: 22px auto 0; text-align: left; padding-bottom: 72px }
.win { border: 2px solid #15140f; background: #15140f; box-shadow: 0 34px 70px -24px rgba(21, 20, 15, .55) }
.win .bar { display: flex; align-items: center; gap: 14px; height: 44px; padding: 0 14px; background: #15140f; color: #bcb8ac; font: 400 13px/1 var(--mono) }
.win .bar i { width: 10px; height: 10px; border-radius: 50%; background: #55513f; box-shadow: 16px 0 #55513f, 32px 0 #55513f; margin-right: 32px; flex: none }
.win .bar .url { overflow: hidden; text-overflow: ellipsis; white-space: nowrap } .win .bar a { margin-left: auto; color: #f2c200; white-space: nowrap }
.win img { display: block; width: 100%; height: auto; aspect-ratio: 16 / 10; object-fit: cover; object-position: top }
.say { position: absolute; left: -44px; bottom: 26px; width: 340px; background: #fffdf3; color: #15140f; border: 2px solid #15140f; padding: 18px 20px; box-shadow: 8px 8px 0 #15140f }
.say b { display: block; font: 500 11.5px/1 var(--mono); text-transform: uppercase; letter-spacing: .09em; color: #6b675c; margin-bottom: 9px }
.say p { margin: 0; font-size: 18px; line-height: 1.36; font-weight: 600 }
.who-card { position: absolute; right: -44px; top: 128px; width: 268px; background: #fffdf3; color: #15140f; border: 2px solid #15140f; padding: 16px 18px; box-shadow: 8px 8px 0 #15140f }
@media (max-width: 1200px) { .say { left: -10px } .who-card { right: -10px } }
@media (max-width: 860px) { .who-card { display: none } .say { position: static; width: auto; margin-top: -2px; box-shadow: none } .stage { padding-bottom: 0 } .home .hero { padding-top: 48px; background: linear-gradient(#f2c200 calc(100% - 120px), var(--under) 0) } .picks button { padding: 11px 10px; font-size: 13.5px } .win .bar i { display: none } }

/* A customer's story */
.home .story { margin-bottom: 128px } .story .by { display: flex; align-items: center; gap: 16px; margin-bottom: 34px } .story .by img { width: 64px; height: 64px; border-radius: 50% } .story .by b { display: block; font: 800 24px/1.1 var(--sans); font-stretch: 112%; letter-spacing: -.02em } .story .by span { display: block; margin-top: 5px; color: var(--ink-2); font-size: 15.5px }
.home .story h2 { font-size: clamp(38px, 6vw, 88px); line-height: .94; letter-spacing: -.04em; max-width: 17ch } .story .ctas { margin-top: 52px }
@media (max-width: 760px) { .home .story { margin-bottom: 80px } }

/* The yellow opening on /connect, /start, /migrate and the like: centred words, then a cream card with a hard shadow */
.home .cx { padding: 64px 0 0; text-align: center; background: linear-gradient(#f2c200 calc(100% - 150px), var(--under) 0) }
.cx h1 { font-size: clamp(42px, 7.3vw, 108px); line-height: .92; letter-spacing: -.045em; margin: 0 auto; max-width: none; text-wrap: balance } .cx .sub { margin: 24px auto 0; max-width: 46ch; font-size: clamp(18px, 1.7vw, 22px); text-wrap: balance }
.add { background: #fffdf3; color: #15140f; border: 2px solid #15140f; box-shadow: 10px 10px 0 #15140f; --ink: #15140f; --ink-2: #45413a; --mute: #6b675c; --paper: #fffdf3; --paper-2: #f0ecdc; --hair: rgba(21, 20, 15, .16) }
:root[data-theme="dark"] .add { box-shadow: none } @media (prefers-color-scheme: dark) { :root:not([data-theme="light"]) .add { box-shadow: none } }
@media (max-width: 600px) { .home .cx { padding-top: 44px } .add { box-shadow: none } }

/* A list of people or things: used in the share card and the feature cards */
.mini { list-style: none; margin: 0; padding: 0; font-size: 15px }
.mini li { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 10px 0; border-top: 1px solid var(--hair) } .mini li:first-child { border-top: 0 }
.mini span + span { color: var(--mute); font: 400 13px/1.3 var(--mono); white-space: nowrap }
.who-card .mini { --hair: rgba(21, 20, 15, .16); --mute: #6b675c } .home .who-card h3 { font-size: 16px; margin-bottom: 6px }

.works { padding: 72px 0 0; text-align: center } .works p { font-size: 15px !important; color: var(--mute) !important; margin: 0 0 28px !important; max-width: none !important }
.works ul { list-style: none; margin: 0; padding: 0; display: flex; align-items: center; justify-content: space-between; gap: 24px 32px; flex-wrap: wrap } .works li { display: flex; align-items: center; gap: 12px; margin: 0; font: 700 20px/1 var(--sans); font-stretch: 108%; letter-spacing: -.01em; white-space: nowrap } .works svg { width: 34px; height: 34px; flex: none }
@media (max-width: 1100px) { .works ul { justify-content: center } } @media (max-width: 560px) { .works ul { display: grid; grid-template-columns: 1fr 1fr; gap: 24px 16px } .works li { font-size: 17px } .works svg { width: 28px; height: 28px } }

/* Three steps, big numerals */
.steps { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 44px; margin-top: 60px }
.steps > div { border-top: 4px solid var(--ink); padding-top: 22px }
.steps .n { font: 800 88px/.8 var(--sans); font-stretch: 125%; letter-spacing: -.06em; display: block; margin-bottom: 30px }
.home h3 { font-size: 24px; line-height: 1.12; font-stretch: 114%; letter-spacing: -.012em } .home h3 + p { margin: 10px 0 0; color: var(--ink-2); font-size: 16.5px }
@media (max-width: 860px) { .steps { grid-template-columns: 1fr } }

/* Features: cards of different sizes, each with a piece of the product in it */
.cards { display: grid; grid-template-columns: repeat(12, minmax(0, 1fr)); gap: 16px; margin-top: 60px }
.card { grid-column: span 4; background: var(--paper-2); color: var(--ink); padding: 30px 30px 0; display: flex; flex-direction: column; min-height: 400px; overflow: hidden }
.card.sun { --paper-2: #f2c200 } .card.short { min-height: 316px }
.card.big { grid-column: span 7 } .card.mid { grid-column: span 5 }
.card .shot { margin: auto 0 0; padding-top: 34px } .card .pane { background: #fffdf3; color: #15140f; --hair: rgba(21, 20, 15, .15); --mute: #6b675c; border: 2px solid #15140f; border-bottom: 0; padding: 14px 18px 18px }
.pair { display: grid; grid-template-columns: 1fr 1fr; gap: 14px } .pane h4 { margin: 0 0 8px; font: 500 12.5px/1 var(--mono); color: #6b675c }
.hit { background: #f2c200; color: #15140f !important; padding: 1px 6px; margin-left: -6px }
.vote { margin: 10px 0 0; font-size: 14.5px } .vote div { display: flex; justify-content: space-between } .vote i { display: block; height: 12px; background: #15140f; margin-top: 5px } .vote.lead-v i { background: #f2c200; box-shadow: inset 0 0 0 1.5px #15140f }
.key { display: block; border: 2px solid #15140f; padding: 13px 16px; font-weight: 650; background: #fffdf3; color: #15140f } .key + .key { margin-top: 8px } .keys { padding-bottom: 30px } .key.on { background: #15140f; color: #fffdf3 }
@media (max-width: 960px) { .card, .card.big, .card.mid { grid-column: 1 / -1; min-height: 0 } }
@media (max-width: 560px) { .card { padding: 24px 20px 0 } }

/* After publishing: what you say and what your AI does */
.talks { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 44px; margin-top: 60px } @media (max-width: 900px) { .talks { grid-template-columns: 1fr } }
.talk { display: flex; flex-direction: column } .talk .chat { margin-bottom: 28px; display: grid; gap: 12px; align-content: end; flex: 0 0 216px }
.bub { padding: 14px 16px; font-size: 16.5px; line-height: 1.4; max-width: 88% } .bub.you { background: #f2c200; color: #15140f; justify-self: end; font-weight: 600 } .bub.ai { background: var(--paper-2) }
@media (max-width: 900px) { .talk .chat { flex-basis: auto } }

/* A wall of app pictures, and cards for them */
.split-head { display: flex; justify-content: space-between; align-items: end; gap: 28px; flex-wrap: wrap }
.uc-card { text-decoration: none; display: block } .uc-card:hover { background: none; color: inherit } .uc-card:hover h3 { text-decoration: underline }
.uc-card .pic { overflow: hidden; border: 2px solid var(--ink); margin-bottom: 18px } .uc-card img { display: block; width: 100%; height: auto; aspect-ratio: 16 / 10; object-fit: cover; object-position: top; transition: transform .35s } .uc-card:hover img { transform: scale(1.03) }
.was { display: block; margin-top: 10px; font: 400 13px/1.45 var(--mono); color: var(--mute) }
.wall { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 32px 20px; margin-top: 56px } .wall .uc-card .pic { margin-bottom: 12px } .home .wall h3 { font-size: 18px } .wall .uc-card p { display: none } .wall .was { margin-top: 4px }
.wall .all { background: #f2c200; color: #15140f; text-decoration: none; padding: 20px; display: flex; flex-direction: column; justify-content: space-between; font: 800 clamp(22px, 2vw, 28px)/1.02 var(--sans); font-stretch: 118%; letter-spacing: -.02em; aspect-ratio: 16 / 10 } .wall .all:hover { background: #15140f; color: #f2c200 } .wall .all span { font: 650 15px/1.2 var(--sans); letter-spacing: 0 }
@media (max-width: 960px) { .wall { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 24px 14px } } @media (max-width: 560px) { .wall .uc-card:nth-child(n+12):not(:last-child) { display: none } .home .wall h3 { font-size: 16px } .was { font-size: 12px } .wall .all { padding: 14px; font-size: 19px } }
@media (prefers-reduced-motion: reduce) { .uc-card img { transition: none } }

.cmp-wrap { overflow-x: auto; margin-top: 52px }
.cmp { width: 100%; border-collapse: collapse; min-width: 760px }
.cmp th, .cmp td { text-align: left; vertical-align: top; padding: 18px 20px; border-bottom: 1px solid var(--hair); font-size: 16px; line-height: 1.4 }
.cmp thead th { font: 750 19px/1 var(--sans); font-stretch: 112%; border-bottom: 2px solid var(--ink) } .cmp tbody th { font-weight: 650; width: 21%; padding-left: 0 } .cmp td { color: var(--ink-2); width: 25% }
.cmp .us { background: #f2c200; color: #15140f; font-weight: 600; width: 29%; border-bottom-color: rgba(21, 20, 15, .2) }

.tiers { display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 16px; margin-top: 56px }
.tier { background: var(--paper-2); padding: 30px; display: flex; flex-direction: column } .tier .price { font: 800 68px/1 var(--sans); font-stretch: 122%; letter-spacing: -.045em; margin-top: 22px } .tier .per { color: var(--mute); font-size: 15px; margin-top: 6px } .tier .price { display: flex; align-items: flex-start; white-space: nowrap } .tier .price s { font-size: .3em; line-height: 1; color: var(--mute); text-decoration-thickness: .09em; margin: .14em 0 0 .3em } .tier .intro { margin: -16px 0 16px; font-size: 14px; font-weight: 600 } .tier .bigger { margin-top: 12px; text-align: center; font-size: 14px }
.tier ul { list-style: none; padding: 0; margin: 24px 0 30px; flex: 1 } .tier li { padding: 9px 0; border-top: 1px solid var(--hair) } .tier .sh-btn { justify-content: center }
.tier.sun { --paper-2: #f2c200 }

.qa { display: grid; grid-template-columns: minmax(0, 5fr) minmax(0, 7fr); gap: 56px } @media (max-width: 860px) { .qa { grid-template-columns: 1fr; gap: 32px } }
.qa details { border-top: 2px solid var(--ink); padding: 20px 0 } .qa details:last-child { border-bottom: 2px solid var(--ink) }
.qa summary { cursor: pointer; list-style: none; display: flex; justify-content: space-between; gap: 20px; font: 700 20px/1.25 var(--sans); font-stretch: 110% } .qa summary::-webkit-details-marker { display: none } .qa summary::after { content: '+'; font: 400 26px/1 var(--sans) } .qa details[open] summary::after { content: '–' }
.qa details p { margin: 12px 0 2px; color: var(--ink-2); font-size: 17px }

.home .last { padding: 120px 0 0; text-align: center; overflow: hidden } .last h2 { font-size: clamp(42px, 7vw, 104px); line-height: .9; margin: 0 auto; max-width: 13ch } .last .sub { margin: 26px auto 0 } .last .ctas { justify-content: center; margin-top: 32px }
.last .wordmark { font: 800 min(27vw, 430px)/.72 var(--sans); font-stretch: 125%; letter-spacing: -.07em; margin: 96px 0 -.1em; user-select: none }
`;

