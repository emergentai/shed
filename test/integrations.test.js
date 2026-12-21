// Integrations (beta): shed.integrations builds links that open a service with a message written. Purely in the page.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { createShed } from '../src/server.js';
import { GUIDE } from '../src/integrations.js';
import { instructions } from '../src/remote.js';
import { withSdk } from '../src/wrap.js';

const SDK_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'sdk');

// The SDK as a page gets it, in a window with open() recorded.
function page() {
  const opened = [];
  const window = { open: (url) => { opened.push(url); return {}; } };
  const ctx = vm.createContext({ window, location: { href: '' }, fetch: async () => { throw new Error('no calls to Shed'); }, EventSource: class {}, URLSearchParams });
  for (const f of ['shed.js', 'integrations.js']) vm.runInContext(fs.readFileSync(path.join(SDK_DIR, f), 'utf8'), ctx);
  return { shed: window.shed, opened };
}

test('number() cleans up the ways people write phone numbers', () => {
  const { number } = page().shed.integrations.whatsapp;
  assert.equal(number('+91 98765 43210'), '919876543210');
  assert.equal(number('0091-98765-43210'), '919876543210');
  assert.equal(number('098765 43210', '91'), '919876543210');
  assert.equal(number('9876543210', '+91'), '919876543210');
  assert.equal(number('919876543210', '91'), '919876543210', 'already has the code');
  assert.equal(number('9123456789', '91'), '919123456789', 'a mobile that starts with 91 still gets the code');
  assert.equal(number('07700 900123', '44'), '447700900123');
  assert.equal(number('(212) 555-1234', '1'), '12125551234');
  assert.equal(number('9876543210'), null, 'no country code anywhere');
  assert.equal(number('12345', '91'), null);
  assert.equal(number('+1234567890123456'), null, 'too long');
  assert.equal(number(''), null);
  assert.equal(number(undefined, '91'), null);
});

test('link() and open() go to a person, or to the chat list for a group, and nothing goes to Shed', () => {
  const { shed: s, opened } = page();
  const wa = s.integrations.whatsapp;
  const text = 'Hi Sam 👋\n"Fix pump" is due Fri & late';
  assert.equal(wa.link({ to: '+44 7700 900123', text }), 'https://wa.me/447700900123?text=' + encodeURIComponent(text));
  assert.equal(wa.link({ text: 'For the group' }), 'https://wa.me/?text=For%20the%20group');
  assert.equal(wa.link({ to: '+44 7700 900123' }), 'https://wa.me/447700900123');
  assert.throws(() => wa.link({ to: '12345', text }), /isn't a WhatsApp number: 12345/);

  wa.open({ to: '07700 900123', country: '44', text: 'x' });
  wa.open({ text: 'y' });
  assert.deepEqual(opened, ['https://wa.me/447700900123?text=x', 'https://wa.me/?text=y']);
  assert.throws(() => wa.open({ to: 'abc', text: 'x' }), /isn't a WhatsApp number/);
  assert.equal(opened.length, 2, 'a bad number opens nothing');
  assert.deepEqual(JSON.parse(JSON.stringify(s.integrations.list())), [{ name: 'whatsapp', label: 'WhatsApp' }]);
});

test('every app\'s SDK has it', async () => {
  const port = await new Promise((r) => { const x = http.createServer().listen(0, () => { const p = x.address().port; x.close(() => r(p)); }); });
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'shed-integrations-'));
  const shed = createShed({ port, dataDir, baseUrl: `http://localhost:${port}`, sendEmail: () => {}, log: () => {}, requestLog: false });
  await shed.listen(port, '127.0.0.1');
  const get = (host, p, headers = {}, body) => new Promise((resolve, reject) => {
    const data = body && Buffer.from(JSON.stringify(body));
    const r = http.request({ host: '127.0.0.1', port, method: body ? 'POST' : 'GET', path: p, headers: { host, ...(data ? { 'content-type': 'application/json', 'content-length': data.length } : {}), ...headers } }, (res) => { let t = ''; res.on('data', (c) => (t += c)); res.on('end', () => resolve({ status: res.statusCode, text: t })); });
    r.on('error', reject); if (data) r.write(data); r.end();
  });
  try {
    const me = shed.store.ensureUser('any@one.test');
    const dep = await get(`localhost:${port}`, '/api/apps/list/deploy', { authorization: `Bearer ${shed.store.createSession(me.id, 'cli')}` }, { files: [{ path: 'index.html', data: Buffer.from('hi').toString('base64') }] });
    assert.equal(dep.status, 200, dep.text);
    const sdk = await get(`list.localhost:${port}`, '/_shed/sdk.js', { cookie: `shed_app=${shed.store.createSession(me.id, 'app', 'list')}` });
    assert.match(sdk.text, /window\.shed = \{/);
    assert.match(sdk.text, /shed\.integrations = /);
  } finally { await shed.close(); fs.rmSync(dataDir, { recursive: true, force: true }); }
});

test('the AIs are told how, without assuming WhatsApp, and React pages that use it get the SDK', () => {
  assert.match(GUIDE, /Use one only when the user asks for that service/);
  assert.match(GUIDE, /"Integrations" section/);
  assert.match(GUIDE, /Style them like the rest of the app/);
  assert.match(GUIDE, /shed\.integrations\.whatsapp\.open\(\{ to:/);
  assert.match(GUIDE, /"private" rule/);
  assert.ok(instructions('https://shed.test').includes(GUIDE));
  assert.match(withSdk('<button onclick="shed.integrations.whatsapp.open({text})">Go</button>'), /\/_shed\/sdk\.js/);
});
