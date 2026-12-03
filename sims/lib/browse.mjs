#!/usr/bin/env node
// A sim's browser. Each call runs a few steps in a real Chromium and reports what a
// person would see. Cookies and the last page are kept per sim (and per --as account),
// so calls chain like one long browsing session.
//
//   node sims/lib/browse.mjs <Name> [--as alias] [--mobile] [--dark] <step> [<step> ...]
//
// Steps (each one argument, quote it):
//   "goto <url>"            open a page
//   "click <text>"          click a button or link by its visible text (or a CSS selector starting with css=)
//   "fill <label>=<value>"  type into the field with that label, placeholder or name
//   "select <label>=<option>"
//   "check <label>"         tick a checkbox
//   "press <Key>"           e.g. "press Enter"
//   "wait <ms>"
//   "look"                  just report the current page (the default when no steps are given)
// Every call ends with a screenshot in $SIM_RUN/shots/ and prints its path.
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';

const run = process.env.SIM_RUN;
if (!run) { console.error('SIM_RUN is not set.'); process.exit(2); }

const args = process.argv.slice(2);
const sim = args.shift();
if (!sim) { console.error('usage: browse.mjs <Name> [--as alias] [--mobile] [--dark] <step>...'); process.exit(2); }
let alias = 'main', mobile = false, dark = false;
const steps = [];
while (args.length) {
  const a = args.shift();
  if (a === '--as') alias = args.shift();
  else if (a === '--mobile') mobile = true;
  else if (a === '--dark') dark = true;
  else steps.push(a);
}
const who = `${sim}-${alias}`.toLowerCase().replace(/[^a-z0-9-]/g, '');
const profile = path.join(run, 'browsers', who);
const stateFile = path.join(profile, 'last-url.txt');
fs.mkdirSync(profile, { recursive: true });
fs.mkdirSync(path.join(run, 'shots'), { recursive: true });

const ctx = await chromium.launchPersistentContext(profile, {
  viewport: mobile ? { width: 390, height: 844 } : { width: 1366, height: 860 },
  isMobile: mobile, hasTouch: mobile, colorScheme: dark ? 'dark' : 'light',
});
const page = ctx.pages()[0] || await ctx.newPage();
const problems = [];
page.on('console', (m) => m.type() === 'error' && problems.push('console: ' + m.text()));
page.on('pageerror', (e) => problems.push('page error: ' + e.message));
page.on('dialog', async (d) => { problems.push(`dialog (${d.type()}): ${d.message()}`); await d.accept(); });
page.on('response', (r) => r.status() >= 500 && problems.push(`HTTP ${r.status()} ${r.url()}`));

const last = fs.existsSync(stateFile) ? fs.readFileSync(stateFile, 'utf8').trim() : '';
const firstIsGoto = steps[0]?.startsWith('goto ');
if (last && !firstIsGoto) await page.goto(last).catch(() => {});

const field = (label) => page.getByLabel(label, { exact: false }).or(page.getByPlaceholder(label, { exact: false })).or(page.locator(`[name="${label}"]`)).first();
const target = (t) => t.startsWith('css=') ? page.locator(t.slice(4)).first()
  : page.getByRole('button', { name: t }).or(page.getByRole('link', { name: t })).or(page.getByRole('tab', { name: t })).or(page.getByText(t, { exact: false })).first();

let failed = '';
for (const step of steps.length ? steps : ['look']) {
  const [verb, ...restWords] = step.split(' ');
  const rest = restWords.join(' ');
  const [k, ...v] = rest.split('=');
  try {
    if (verb === 'goto') await page.goto(rest, { waitUntil: 'domcontentloaded' });
    else if (verb === 'click') await target(rest).click({ timeout: 5000 });
    else if (verb === 'fill') await field(k).fill(v.join('='), { timeout: 5000 });
    else if (verb === 'select') await field(k).selectOption({ label: v.join('=') }, { timeout: 5000 });
    else if (verb === 'check') await field(rest).check({ timeout: 5000 });
    else if (verb === 'press') await page.keyboard.press(rest);
    else if (verb === 'wait') await page.waitForTimeout(+rest || 500);
    else if (verb !== 'look') throw new Error(`unknown step "${verb}"`);
    await page.waitForLoadState('domcontentloaded').catch(() => {});
    await page.waitForTimeout(400);
  } catch (e) {
    failed = `Step failed: "${step}": ${e.message.split('\n')[0]}`;
    break;
  }
}

const n = fs.readdirSync(path.join(run, 'shots')).filter((f) => f.startsWith(who)).length + 1;
const shot = path.join(run, 'shots', `${who}-${String(n).padStart(2, '0')}${mobile ? '-mobile' : ''}${dark ? '-dark' : ''}.png`);
await page.screenshot({ path: shot, fullPage: true }).catch(() => {});
const info = await page.evaluate(() => {
  const vis = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== 'hidden'; };
  const label = (e) => (e.getAttribute('aria-label') || e.innerText || e.value || e.getAttribute('placeholder') || e.getAttribute('name') || '').trim().replace(/\s+/g, ' ').slice(0, 80);
  const controls = [...document.querySelectorAll('a[href], button, input, select, textarea, [role=tab]')].filter(vis).slice(0, 60).map((e) => {
    const t = e.tagName.toLowerCase();
    if (t === 'a') return `link "${label(e)}" -> ${e.getAttribute('href')}`;
    if (t === 'input' || t === 'textarea' || t === 'select') {
      const l = e.labels?.[0]?.innerText?.trim().replace(/\s+/g, ' ') || e.getAttribute('placeholder') || e.name;
      return `${t}${e.type ? '[' + e.type + ']' : ''} "${l}"${e.value && e.type !== 'password' ? ' = ' + JSON.stringify(e.value.slice(0, 60)) : ''}${e.disabled ? ' (disabled)' : ''}`;
    }
    return `${e.getAttribute('role') || t} "${label(e)}"${e.disabled ? ' (disabled)' : ''}`;
  });
  return { title: document.title, text: document.body?.innerText.replace(/\n{3,}/g, '\n\n').slice(0, 3500) || '', controls, overflow: document.documentElement.scrollWidth > innerWidth + 1 };
}).catch((e) => ({ title: '', text: '(could not read the page: ' + e.message + ')', controls: [], overflow: false }));

fs.writeFileSync(stateFile, page.url());
console.log([
  failed && `!! ${failed}`,
  `URL: ${page.url()}`,
  `Title: ${info.title}`,
  info.overflow && '!! The page scrolls sideways at this width.',
  problems.length && `!! Problems seen:\n  ${problems.slice(0, 10).join('\n  ')}`,
  `--- Visible text ---\n${info.text}`,
  `--- Controls ---\n${info.controls.join('\n')}`,
  `Screenshot: ${shot}  (Read it to see the page)`,
].filter(Boolean).join('\n'));
await ctx.close();
