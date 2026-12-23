// /compare/<product>: honest side-by-side pages for the two things people move from. Shed Cloud's public site only (SHED_SITE=on).
// Every claim about the other product comes from its own help pages and is dated; when we couldn't confirm something it says so
// rather than "No". Recheck before changing: these products change often. Competitor audit: factory products/shed/business/competitors.
import { esc, layout, siteNav } from './pages.js';
import { LANDING_CSS } from './home.js';

const CHECKED = 'December 2026';

export const COMPARE_PAGES = {
  'claude-artifacts': {
    other: 'Claude artifacts',
    title: 'Shed vs Claude artifacts',
    description: 'Claude artifacts are a great place to make an app. Here is what Shed adds when other people need to use it: sign-in for anyone, roles, a database per app, and no lock-in.',
    head: 'Shed or Claude artifacts?',
    lead: 'Claude artifacts are the quickest way to make a small app, and many can be shared with a link. Shed is where that app lives once a team or a client depends on it, whichever AI made it.',
    pick: [
      ['Stay with Claude artifacts if', 'you build in Claude, the app is for you or a few people who have Claude accounts, and its saved data fits in the storage Claude gives each artifact.'],
      ['Move to Shed if', 'people without a Claude account need to sign in and change data, you want different roles for different people, you use more than one AI, or you want to run the same apps on your own server.'],
    ],
    rows: [
      ['Who can open it', 'Anyone you add by email, anyone at your company, or anyone with the link. Visitors sign in with email, Google or a passkey', 'Most artifacts shared with "Anyone with the link" open without an account. Email invitations need the person to have a Claude account'],
      ['Can guests change data?', 'Yes. You choose who only views and who edits, person by person', 'Not that we found for people outside your organisation'],
      ['Saved data', 'One database per app, with live updates, exact totals and 30 days of undo', 'Storage per artifact, up to 100 MB and 25,000 records by default'],
      ['Apps sharing data', 'Yes, with the roles of both apps respected', 'Not that we found'],
      ['Built with', 'Claude, ChatGPT, Cursor, Claude Code or any agent that speaks MCP', 'Claude'],
      ['Move it out', 'Open source (AGPL), self-host, download all your data', 'Copy the code'],
      ['Price to the people using it', 'Viewers are free. Makers get 3 apps free', 'Included with your Claude plan'],
    ],
    sources: [
      ['What are artifacts and how do I use them? (Claude Help Center)', 'https://support.claude.com/en/articles/17153992-what-are-artifacts-and-how-do-i-use-them'],
      ['Share artifacts (Claude Help Center)', 'https://support.claude.com/en/articles/9547008-share-artifacts'],
    ],
    move: 'From Claude artifacts',
  },
  'chatgpt-sites': {
    other: 'ChatGPT Sites',
    title: 'Shed as an alternative to ChatGPT Sites',
    description: 'ChatGPT Sites publishes what you made in ChatGPT. Here is how Shed differs: any AI, sign-in without a ChatGPT account, roles, apps that share data, and open source.',
    head: 'Shed or ChatGPT Sites?',
    lead: 'ChatGPT Sites turns a chat into a live site with its own database and a custom domain. Shed is the same idea for any AI, built for the people you share it with.',
    pick: [
      ['Stay with ChatGPT Sites if', 'you build in ChatGPT, you want your own domain name or server-side code and secrets, and the people who use it are fine signing in with ChatGPT.'],
      ['Move to Shed if', 'your viewers and editors should not need a ChatGPT account, you use Claude or other AIs too, you want apps that share data, or you want to self-host.'],
    ],
    rows: [
      ['Who can open it', 'Anyone you add by email, anyone at your company, or anyone with the link. Visitors sign in with email, Google or a passkey', 'Public Sites open without signing in. Limited Sites are for invited people, who sign in with the invited ChatGPT account'],
      ['Can guests change data?', 'Yes. You choose who only views and who edits, person by person', 'Editors need access to the Site, and can read its live database'],
      ['Database', 'One per app, with live updates, exact totals and 30 days of undo', 'One database per Site'],
      ['Apps sharing data', 'Yes, with the roles of both apps respected', 'Not that we found'],
      ['Built with', 'Claude, ChatGPT, Cursor, Claude Code or any agent that speaks MCP', 'ChatGPT'],
      ['Custom domain, server code, secrets', 'Not yet: team addresses like acme.shedcloud.dev only', 'Yes (custom domains vary by workspace type)'],
      ['Move it out', 'Open source (AGPL), self-host, download all your data', 'Not that we found'],
      ['Who it is for', 'Free for 3 apps; viewers are always free', 'ChatGPT Plus, Pro, and supported Business and Enterprise workspaces. Not Free or Go'],
    ],
    sources: [
      ['Managing ChatGPT Sites for your workspace (OpenAI Help Center)', 'https://help.openai.com/en/articles/20001338-managing-chatgpt-sites-for-your-workspace'],
    ],
    move: 'From ChatGPT Sites',
  },
};

const CSS = `${LANDING_CSS}
.cp-pick { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 24px; margin-top: 36px } .cp-pick div { border: 2px solid var(--ink); padding: 22px } .cp-pick h3 { margin: 0 0 8px; font-size: 20px } .cp-pick p { margin: 0 }
@media (max-width: 760px) { .cp-pick { grid-template-columns: 1fr } }
.cp-src { margin-top: 20px; font-size: 14px } .cp-src li { margin: 4px 0 }
.cp-links { display: flex; gap: 10px; flex-wrap: wrap; margin-top: 24px }
`;

export const comparePage = (slug) => COMPARE_PAGES[slug] || null;

export function compare(cfg, user, slug) {
  const c = COMPARE_PAGES[slug];
  if (!c) return null;
  const other = Object.entries(COMPARE_PAGES).find(([k]) => k !== slug);
  const body = `<div class="home">
<div class="band sun" style="padding:64px 0 72px;text-align:center"><div class="w">
  <h1 style="font-size:clamp(42px,7vw,96px);line-height:.95;letter-spacing:-.04em;margin:0 auto;text-wrap:balance">${esc(c.head)}</h1>
  <p class="sub" style="margin:24px auto 0;max-width:46ch;font-size:20px">${esc(c.lead)}</p>
  <div class="ctas" style="justify-content:center;margin-top:28px"><a class="sh-btn" href="/start">Start free</a><a class="sh-btn is-quiet" href="/connect">Connect Claude or ChatGPT</a></div>
</div></div>
<section class="band"><div class="w">
  <h2>Which one fits?</h2>
  <div class="cp-pick">${c.pick.map(([h, p]) => `<div><h3>${esc(h)}</h3><p>${esc(p)}</p></div>`).join('')}</div>
</div></section>
<section class="band" style="padding-top:0"><div class="w">
  <h2>Side by side.</h2>
  <div class="cmp-wrap"><table class="cmp">
    <thead><tr><th></th><th class="us">Shed</th><th>${esc(c.other)}</th></tr></thead>
    <tbody>${c.rows.map(([k, a, b]) => `<tr><th scope="row">${esc(k)}</th><td class="us">${esc(a)}</td><td>${esc(b)}</td></tr>`).join('')}</tbody>
  </table></div>
  <p class="sh-mute" style="margin-top:16px;font-size:14px">Checked against ${esc(c.other)}'s own help pages in ${CHECKED}. "Not that we found" means we looked and did not see it, not that it can't be done. These products change often: tell us if something is out of date.</p>
  <ul class="cp-src">${c.sources.map(([t, u]) => `<li><a href="${esc(u)}" rel="noopener">${esc(t)}</a></li>`).join('')}</ul>
</div></section>
<section class="band" style="padding-top:0"><div class="w">
  <h2>Already made one?</h2>
  <p class="sub">Your AI can move the app, its data and its people to Shed. It takes a couple of minutes.</p>
  <div class="cp-links"><a class="sh-btn" href="/migrate">Move it to Shed</a><a class="sh-btn is-quiet" href="/compare/${other[0]}">${esc(other[1].title)}</a><a class="sh-btn is-quiet" href="/use-cases">See live examples</a></div>
</div></section>
</div>`;
  return layout(c.title, body, user, { head: `<style>${CSS}</style>`, nav: siteNav(cfg), description: c.description });
}
