// /use-cases: every use case has a page, a screenshot and a demo, and only Shed Cloud's site shows them.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { GROUPS, USE_CASES } from '../src/usecases-data.js';
import { useCases, useCasePage } from '../src/usecases.js';
import { home } from '../src/home.js';

const cfg = { site: true, baseHost: 'shed.test', appsHost: 'apps.test', baseUrl: 'https://shed.test', origin: 'https://shed.test' };

test('every use case is complete, unique, and has a screenshot', () => {
  assert.ok(USE_CASES.length >= 16);
  assert.equal(new Set(USE_CASES.map((x) => x.slug)).size, USE_CASES.length);
  assert.equal(new Set(USE_CASES.map((x) => x.demo)).size, USE_CASES.length);
  for (const x of USE_CASES) {
    assert.ok(GROUPS.some((g) => g.id === x.group), `${x.slug}: unknown group ${x.group}`);
    for (const k of ['name', 'was', 'head', 'line', 'say', 'alt']) assert.ok(x[k], `${x.slug}: no ${k}`);
    assert.equal(x.points.length, 3, `${x.slug}: three points`);
    assert.ok(fs.existsSync(new URL(`../site/demos/${x.demo}.jpg`, import.meta.url)), `${x.slug}: no screenshot`);
    assert.ok(fs.existsSync(new URL(`../site/demos/${x.demo}@2x.webp`, import.meta.url)), `${x.slug}: no double-size screenshot`);
    assert.ok(x.say.includes('on Shed'), `${x.slug}: the sentence says where it goes`);
  }
});

test('the index links to every use case, and each page to its live demo', () => {
  const index = useCases(cfg, null);
  for (const x of USE_CASES) {
    assert.ok(index.includes(`href="/use-cases/${x.slug}"`), x.slug);
    const page = useCasePage(cfg, null, x.slug);
    assert.ok(page.includes(`https://demo.apps.test/${x.demo}/`), x.slug);
    assert.ok(!page.includes('undefined'), x.slug);
  }
  assert.equal(useCasePage(cfg, null, 'nope'), null);
  assert.ok(home(cfg).includes('href="/use-cases"'));
});

test('the homepage leads with apps that have a use case, and the customer story is Shed Cloud\'s only', () => {
  const page = home(cfg);
  for (const [, slug] of page.matchAll(/data-slug="([^"]+)"/g)) assert.ok(USE_CASES.some((x) => x.demo === slug), slug);
  assert.match(page, /closed the deal/);
  assert.match(page, /the team behind Shed/, 'says who EmergentAI is to us');
  assert.doesNotMatch(home({ ...cfg, site: false }), /EmergentAI<\/b>/);
});

test('pictures offer a double-size copy, so text is sharp on high-density screens', () => {
  const sharp = '/_shed/demos/crm.jpg 1280w, /_shed/demos/crm@2x.webp 2560w';
  for (const page of [home(cfg), useCases(cfg, null), useCasePage(cfg, null, USE_CASES.find((x) => x.demo === 'crm').slug)]) {
    assert.ok(page.includes(`srcset="${sharp}" sizes="`));
  }
});
