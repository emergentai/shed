// The AI builder: a stand-in model plays Claude, so every path runs without an API key.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createShed } from '../src/server.js';
import { partialString, applyEdits, titleOf, slugify, runTurn, PREVIEW_SHIM, previewPage } from '../src/builder.js';

// ---------------------------------------------------------------- a fake Claude
// Each call takes the next scripted reply: a list of blocks ({ text } or { tool, input }), and a stop reason.
const script = [];
const calls = [];
function fakeModel(params, onEvent, signal) {
  calls.push(structuredClone({ messages: params.messages, tools: params.tools.map((t) => t.name), system: params.system.slice(0, 40) }));
  const next = script.shift();
  if (!next) throw new Error('fake model: nothing scripted');
  if (next.fail) { const e = new Error('overloaded'); e.status = next.fail; throw e; }
  return (async () => {
    if (next.wait) await new Promise((r, j) => { const t = setTimeout(r, next.wait); signal?.addEventListener('abort', () => { clearTimeout(t); j(new Error('aborted')); }); });
    const content = [];
    next.blocks.forEach((b, index) => {
      if (b.text !== undefined) {
        onEvent({ type: 'content_block_start', index, content_block: { type: 'text', text: '' } });
        onEvent({ type: 'content_block_delta', index, delta: { type: 'text_delta', text: b.text } });
        content.push({ type: 'text', text: b.text });
      } else {
        const id = 'tu_' + Math.random().toString(16).slice(2);
        onEvent({ type: 'content_block_start', index, content_block: { type: 'tool_use', id, name: b.tool, input: {} } });
        const json = JSON.stringify(b.input);
        for (let i = 0; i < json.length; i += 40) onEvent({ type: 'content_block_delta', index, delta: { type: 'input_json_delta', partial_json: json.slice(i, i + 40) } });
        content.push({ type: 'tool_use', id, name: b.tool, input: b.input });
      }
    });
    const stop = next.stop || (content.some((c) => c.type === 'tool_use') ? 'tool_use' : 'end_turn');
    return { content, stop_reason: stop, usage: { input_tokens: 1000, output_tokens: 500, cache_read_input_tokens: 800 } };
  })();
}
fakeModel.model = 'fake';

const PAGE = (title, body = '<p>Hi</p>') => `<!DOCTYPE html><html><head><title>${title}</title><script src="/_shed/sdk.js"></script></head><body>${body}</body></html>`;

// ---------------------------------------------------------------- helpers
test('partialString decodes a JSON string that is still arriving', () => {
  const full = JSON.stringify({ html: '<p class="x">a\nb "q" é \\ end</p>' });
  for (let n = 0; n <= full.length; n++) {
    const got = partialString(full.slice(0, n), 'html');
    if (got === null) continue;
    assert.ok('<p class="x">a\nb "q" é \\ end</p>'.startsWith(got), `prefix at ${n}: ${JSON.stringify(got)}`);
  }
  assert.equal(partialString(full, 'html'), '<p class="x">a\nb "q" é \\ end</p>');
  assert.equal(partialString('{"htm', 'html'), null);
});

test('applyEdits: exact, unique, in order, all or nothing', () => {
  assert.equal(applyEdits('a b c', [{ find: 'b', replace: 'B' }, { find: 'B c', replace: 'X' }]), 'a X');
  assert.throws(() => applyEdits('a b', [{ find: 'z', replace: '' }]), /not in the current code/);
  assert.throws(() => applyEdits('a a', [{ find: 'a', replace: 'b' }]), /more than once/);
  assert.throws(() => applyEdits('a', [{ find: '', replace: 'b' }]), /non-empty/);
});

test('titles and addresses come from the page', () => {
  assert.equal(titleOf('<title> Lunch &amp; Learn </title>'), 'Lunch & Learn');
  assert.equal(titleOf('<p>no title</p>'), '');
  assert.equal(slugify('Café Sign-up Sheet!'), 'cafe-sign-up-sheet');
  assert.equal(slugify('!!!'), 'app');
});

test('a turn: the model writes the app, a bad edit is refused and retried, privacy is set', async () => {
  script.length = 0;
  script.push(
    { blocks: [{ text: 'Building it.' }, { tool: 'write_app', input: { html: PAGE('Shifts') } }] },
    { blocks: [{ tool: 'edit_app', input: { edits: [{ find: 'nope', replace: 'x' }] } }] },
    { blocks: [{ tool: 'edit_app', input: { edits: [{ find: '<p>Hi</p>', replace: '<p>Sign up</p>' }] } }, { tool: 'set_privacy', input: { collection: 'signups', privacy: 'author' } }] },
    { blocks: [{ text: 'Done: a sign-up sheet.' }] },
  );
  const events = [];
  const r = await runTurn({ model: fakeModel, build: { html: '', rules: null, messages: [] }, text: 'a shift sign-up', send: (e) => events.push(e) });
  assert.equal(r.changed, true);
  assert.match(r.html, /<p>Sign up<\/p>/);
  assert.deepEqual(r.rules, { signups: 'author' });
  assert.equal(r.reply, 'Building it.\n\nDone: a sign-up sheet.');
  assert.equal(r.usage.output_tokens, 2000);
  // The failed edit went back to the model as an error, with nothing changed.
  const fail = calls.at(-2).messages.at(-1).content[0];
  assert.equal(fail.is_error, true);
  assert.match(fail.content, /not in the current code/);
  assert.ok(events.some((e) => e.type === 'code' && e.tool === 'write_app'), 'code streams while it is written');
  assert.ok(events.filter((e) => e.type === 'app').length >= 2, 'each change reaches the preview');
});

test('a cut-off or incomplete page is never saved', async () => {
  script.length = 0;
  script.push(
    { blocks: [{ tool: 'write_app', input: { html: '<!DOCTYPE html><html><body>half' } }] },
    { blocks: [{ tool: 'write_app', input: { html: PAGE('X') } }], stop: 'max_tokens' },
    { blocks: [{ text: 'Sorry.' }] },
  );
  const r = await runTurn({ model: fakeModel, build: { html: PAGE('Old'), rules: null, messages: [] }, text: 'redo', send: () => {} });
  assert.equal(r.changed, false);
  assert.match(r.html, /Old/);
});

test('each turn sends the current code once and the chat as plain text', async () => {
  script.length = 0; calls.length = 0;
  script.push({ blocks: [{ text: 'ok' }] });
  const msgs = [{ role: 'assistant', text: 'Welcome' }, { role: 'user', text: 'make it' }, { role: 'assistant', text: 'Made it.' }];
  await runTurn({ model: fakeModel, build: { html: PAGE('A'), rules: { x: 'private' }, messages: msgs }, text: 'green please', errors: ['boom (line 3)'], send: () => {} });
  const m = calls[0].messages;
  assert.equal(m[0].role, 'user', 'starts with the person');
  assert.equal(m.at(-1).role, 'user');
  const [code, ask] = m.at(-1).content;
  assert.match(code.text, /<current_app>[\s\S]*<title>A<\/title>[\s\S]*<\/current_app>/);
  assert.match(code.text, /"x":"private"/);
  assert.match(ask.text, /green please[\s\S]*boom \(line 3\)/);
  assert.equal(JSON.stringify(m).split('<current_app>').length, 2, 'code appears once');
});

test('the preview stand-in has the SDK calls apps use', () => {
  for (const name of ['me:', 'can:', 'db:', 'subscribe:', 'list:', 'add:', 'update:', 'remove:', 'put:', 'get:']) assert.ok(PREVIEW_SHIM.includes(name), name);
  const page = previewPage('https://shedcloud.dev');
  assert.ok(!/<\/script>[\s\S]*<\/script>[\s\S]*<\/script>/.test(page.replace(/<script>[\s\S]*?<\/script>/, '')), 'one script block');
  assert.match(page, /e\.origin !== PLATFORM/);
  assert.match(page, /allow-scripts allow-forms/);
  assert.doesNotMatch(page, /allow-same-origin/);
});

// ---------------------------------------------------------------- over HTTP
let shed, port, base;
const mails = [];
const freePort = () => new Promise((r) => { const s = http.createServer().listen(0, () => { const p = s.address().port; s.close(() => r(p)); }); });
function req(method, p, { headers = {}, body, host } = {}) {
  return new Promise((resolve, reject) => {
    const data = body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body);
    const r = http.request({ host: '127.0.0.1', port, method, path: p, headers: { host: host || base, ...(data ? { 'content-length': Buffer.byteLength(data), 'content-type': 'application/json' } : {}), ...headers } }, (res) => {
      let text = ''; res.on('data', (c) => (text += c));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, text, json: () => JSON.parse(text) }));
    });
    r.on('error', reject); if (data) r.write(data); r.end();
  });
}
const FORM = { 'content-type': 'application/x-www-form-urlencoded' };
const cookieOf = (res, name) => (res.headers['set-cookie'] || []).map((c) => c.split(';')[0]).find((c) => c.startsWith(name + '='));
async function signIn(email) {
  await req('POST', '/login', { headers: { ...FORM, 'x-test-ip': email }, body: new URLSearchParams({ email }).toString() });
  const token = new URL(mails.at(-1).link).searchParams.get('token');
  return cookieOf(await req('POST', '/login/verify', { headers: FORM, body: new URLSearchParams({ token }).toString() }), 'shed_session');
}
const api = (web, method, p, body) => req(method, p, { headers: { cookie: web, 'x-shed-csrf': '1', accept: 'application/json' }, body });
const events = (text) => text.split('\n\n').filter((c) => c.startsWith('data: ')).map((c) => JSON.parse(c.slice(6)));

before(async () => {
  port = await freePort(); base = `localhost:${port}`;
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'shed-builder-'));
  shed = createShed({ port, dataDir, baseUrl: `http://${base}`, sendEmail: (m) => mails.push(m), log: () => {}, logLine: () => {}, clientIpHeader: 'x-test-ip',
    ai: { model: fakeModel, turnsPerUser: 6, turnsPerDay: 100, allow: (e) => !e.startsWith('nope') } });
  shed.dataDir = dataDir;
  await shed.listen(port, '127.0.0.1');
});
after(async () => { await shed.close(); fs.rmSync(shed.dataDir, { recursive: true, force: true }); });

test('describe, build, change, undo and publish an app', async () => {
  const web = await signIn('ada@acme.com');
  const page = await req('GET', '/build', { headers: { cookie: web } });
  assert.equal(page.status, 200);
  assert.match(page.text, /What do you want to make/);
  assert.match(page.headers['content-security-policy'], /frame-src http:\/\/shed-preview\.localhost:\d+/);
  assert.match(page.headers['content-security-policy'], /frame-ancestors 'none'/);

  const b = (await api(web, 'POST', '/api/builds', {})).json().build;
  script.length = 0;
  script.push({ blocks: [{ tool: 'write_app', input: { html: PAGE('Volunteer Shifts') } }, { tool: 'set_privacy', input: { collection: 'signups', privacy: 'author' } }] }, { blocks: [{ text: 'Your sign-up sheet is ready.' }] });
  const t1 = await api(web, 'POST', `/api/builds/${b.id}/messages`, { text: 'A volunteer shift sign-up' });
  assert.equal(t1.status, 200);
  assert.match(t1.headers['content-type'], /text\/event-stream/);
  const done = events(t1.text).at(-1);
  assert.equal(done.type, 'done');
  assert.equal(done.build.title, 'Volunteer Shifts');
  assert.equal(done.build.undo, 1);
  assert.deepEqual(done.build.messages.map((m) => m.role), ['user', 'assistant']);
  assert.equal(done.build.messages[1].text, 'Your sign-up sheet is ready.');
  assert.equal(done.quota.used, 1);

  script.push({ blocks: [{ tool: 'edit_app', input: { edits: [{ find: '<p>Hi</p>', replace: '<p>Pick a shift</p>' }] } }] }, { blocks: [{ text: 'Changed the intro.' }] });
  await api(web, 'POST', `/api/builds/${b.id}/messages`, { text: 'Say pick a shift' });
  let cur = (await api(web, 'GET', `/api/builds/${b.id}`)).json().build;
  assert.match(cur.html, /Pick a shift/);
  cur = (await api(web, 'POST', `/api/builds/${b.id}/undo`, {})).json().build;
  assert.match(cur.html, /<p>Hi<\/p>/);

  // Publish: a new private app, with the privacy the builder set, at an address from the name.
  const pub = await api(web, 'POST', `/api/builds/${b.id}/publish`, { name: 'Food bank shifts' });
  assert.equal(pub.status, 200, pub.text);
  const { app, build } = pub.json();
  assert.equal(app.slug, 'food-bank-shifts');
  assert.equal(app.public_role, 'none');
  assert.deepEqual(app.rules, { signups: 'author' });
  assert.equal(build.app.slug, 'food-bank-shifts');
  const served = await req('GET', '/', { host: `food-bank-shifts.localhost:${port}`, headers: { cookie: web } });
  assert.ok(served.status === 200 || served.status === 302);

  // Publishing again updates the same app.
  const again = (await api(web, 'POST', `/api/builds/${b.id}/publish`, {})).json();
  assert.equal(again.app.slug, 'food-bank-shifts');
  assert.equal(again.app.version, 2);
});

test('change an existing app with AI: its page is the start, other files are kept, outside changes are caught', async () => {
  const web = await signIn('bo@acme.com');
  const files = [{ path: 'index.html', data: Buffer.from(PAGE('Tracker', '<img src="logo.png">')).toString('base64') }, { path: 'logo.png', data: Buffer.from('PNG').toString('base64') }];
  assert.equal((await api(web, 'POST', '/api/apps/bo-tracker/deploy', { files })).status, 200);
  const b = (await api(web, 'POST', '/api/builds', { app: 'bo-tracker' })).json().build;
  assert.match(b.html, /<title>Tracker<\/title>/);
  assert.equal(b.app.slug, 'bo-tracker');
  assert.match(b.messages[0].text, /as it is live now/);

  // Someone deploys from elsewhere meanwhile: publishing warns first, then can go ahead.
  await api(web, 'POST', '/api/apps/bo-tracker/deploy', { files });
  const warn = await api(web, 'POST', `/api/builds/${b.id}/publish`, {});
  assert.equal(warn.status, 409);
  const ok = await api(web, 'POST', `/api/builds/${b.id}/publish`, { force: true });
  assert.equal(ok.status, 200);
  const logo = await req('GET', '/logo.png', { host: `bo-tracker.localhost:${port}`, headers: { cookie: (await signIn('bo@acme.com')) } });
  assert.notEqual(logo.status, 404);
  assert.equal(shed.store.app('bo-tracker').current_version, 3);

  // Someone else's app can't be opened in the builder.
  const eve = await signIn('eve@else.com');
  assert.equal((await api(eve, 'POST', '/api/builds', { app: 'bo-tracker' })).status, 404);
  assert.equal((await api(eve, 'GET', `/api/builds/${b.id}`)).status, 404);
  assert.equal((await req('GET', `/build/${b.id}`, { headers: { cookie: eve } })).status, 404);
});

test('limits: a daily cap per person, one message at a time, and errors that change nothing', async () => {
  const web = await signIn('cy@acme.com');
  const b = (await api(web, 'POST', '/api/builds', {})).json().build;
  script.length = 0;
  script.push({ fail: 529 });
  const t = await api(web, 'POST', `/api/builds/${b.id}/messages`, { text: 'hi' });
  const done = events(t.text).at(-1);
  assert.match(done.build.messages.at(-1).text, /overloaded/);
  assert.equal(done.build.html, '');

  // Stop: the turn ends and nothing changes.
  script.push({ wait: 2000, blocks: [{ tool: 'write_app', input: { html: PAGE('Z') } }] });
  const pending = api(web, 'POST', `/api/builds/${b.id}/messages`, { text: 'slow one' });
  await new Promise((r) => setTimeout(r, 100));
  assert.equal((await api(web, 'POST', `/api/builds/${b.id}/messages`, { text: 'again' })).status, 409);
  await api(web, 'POST', `/api/builds/${b.id}/stop`, {});
  const stopped = events((await pending).text).at(-1);
  assert.match(stopped.build.messages.at(-1).text, /Stopped/);
  assert.equal(stopped.build.html, '');

  for (let i = 0; i < 6; i++) shed.store.addBuildTurn({ buildId: b.id, userId: shed.store.userByEmail('cy@acme.com').id });
  const capped = await api(web, 'POST', `/api/builds/${b.id}/messages`, { text: 'more' });
  assert.equal(capped.status, 429);
  assert.match(capped.json().error, /daily limit/);
});

test('the API needs the CSRF header, and the preview host serves only the frame', async () => {
  const web = await signIn('di@acme.com');
  assert.equal((await req('POST', '/api/builds', { headers: { cookie: web }, body: {} })).status, 401);
  const pv = await req('GET', '/', { host: `shed-preview.localhost:${port}` });
  assert.equal(pv.status, 200);
  assert.match(pv.headers['content-security-policy'], new RegExp(`frame-ancestors http://localhost:${port}`));
  assert.equal(pv.headers['set-cookie'], undefined);
  assert.equal((await req('GET', '/_shed/db/x', { host: `shed-preview.localhost:${port}` })).status, 404);
  assert.equal((await req('GET', '/_shed/kit.css', { host: `shed-preview.localhost:${port}` })).status, 200);
  // The name is reserved, so no one can deploy an app over it.
  assert.equal((await api(web, 'POST', '/api/apps/shed-preview/deploy', { files: [{ path: 'index.html', data: 'eA==' }] })).status, 400);
});

test('the builder is off without a key, and says so', async () => {
  const p2 = await freePort();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'shed-builder-off-'));
  const s2 = createShed({ port: p2, dataDir: dir, baseUrl: `http://localhost:${p2}`, sendEmail: () => {}, log: () => {}, logLine: () => {} });
  await s2.listen(p2, '127.0.0.1');
  try {
    const u = s2.store.ensureUser('x@y.com');
    const web = 'shed_session=' + s2.store.createSession(u.id, 'web');
    const page = await new Promise((r) => http.get({ host: '127.0.0.1', port: p2, path: '/build', headers: { host: `localhost:${p2}`, cookie: web } }, (res) => { let t = ''; res.on('data', (c) => (t += c)); res.on('end', () => r(t)); }));
    assert.match(page, /The AI builder is off on this server/);
    const dash = await new Promise((r) => http.get({ host: '127.0.0.1', port: p2, path: '/', headers: { host: `localhost:${p2}`, cookie: web } }, (res) => { let t = ''; res.on('data', (c) => (t += c)); res.on('end', () => r(t)); }));
    assert.doesNotMatch(dash, /Build an app with AI/);
  } finally { await s2.close(); fs.rmSync(dir, { recursive: true, force: true }); }
});

// ---------------------------------------------------------------- the real SDK, against a stand-in API
test('the Claude client sends a well-formed request and its stream drives a turn', async () => {
  const { anthropicModel } = await import('../src/builder.js');
  const bodies = [];
  const sse = (events) => events.map((e) => `event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`).join('');
  const msg = (content, stop) => {
    const ev = [{ type: 'message_start', message: { id: 'msg_' + bodies.length, type: 'message', role: 'assistant', model: 'claude-sonnet-5-5', content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 100, output_tokens: 1, cache_read_input_tokens: 50 } } }];
    content.forEach((c, index) => {
      if (c.type === 'text') {
        ev.push({ type: 'content_block_start', index, content_block: { type: 'text', text: '' } }, { type: 'content_block_delta', index, delta: { type: 'text_delta', text: c.text } });
      } else {
        ev.push({ type: 'content_block_start', index, content_block: { type: 'tool_use', id: 'toolu_' + index, name: c.name, input: {} } });
        const j = JSON.stringify(c.input);
        for (let i = 0; i < j.length; i += 7) ev.push({ type: 'content_block_delta', index, delta: { type: 'input_json_delta', partial_json: j.slice(i, i + 7) } });
      }
      ev.push({ type: 'content_block_stop', index });
    });
    ev.push({ type: 'message_delta', delta: { stop_reason: stop, stop_sequence: null }, usage: { output_tokens: 42 } }, { type: 'message_stop' });
    return sse(ev);
  };
  const replies = [
    msg([{ type: 'text', text: 'Making it.' }, { type: 'tool_use', name: 'write_app', input: { html: PAGE('Poll') } }], 'tool_use'),
    msg([{ type: 'text', text: 'Your poll is ready.' }], 'end_turn'),
  ];
  const api = http.createServer((req, res) => {
    let t = ''; req.on('data', (c) => (t += c));
    req.on('end', () => { bodies.push({ url: req.url, headers: req.headers, body: JSON.parse(t) }); res.writeHead(200, { 'content-type': 'text/event-stream' }); res.end(replies.shift()); });
  });
  await new Promise((r) => api.listen(0, '127.0.0.1', r));
  try {
    const model = anthropicModel({ apiKey: 'test-key', baseURL: `http://127.0.0.1:${api.address().port}` });
    const sent = [];
    const r = await runTurn({ model, build: { html: '', rules: null, messages: [] }, text: 'a lunch poll', send: (e) => sent.push(e) });
    assert.equal(r.changed, true);
    assert.match(r.html, /<title>Poll<\/title>/);
    assert.equal(r.reply, 'Making it.\n\nYour poll is ready.');
    assert.equal(r.usage.output_tokens, 84);
    assert.ok(sent.some((e) => e.type === 'code' && e.text && PAGE('Poll').startsWith(e.text)), 'partial code reaches the page');
    const first = bodies[0];
    assert.match(first.url, /\/v1\/messages/);
    assert.ok(first.headers['x-api-key'] === 'test-key' || first.headers.authorization === 'Bearer test-key', 'the key is sent');
    assert.match(first.headers['anthropic-beta'], /server-side-fallback-2026-07-01/);
    assert.equal(first.body.model, 'claude-sonnet-5-5', 'pinned to Sonnet 5.5');
    assert.equal(first.body.stream, true);
    assert.deepEqual(first.body.thinking, { type: 'adaptive' });
    assert.equal(first.body.fallbacks, 'default');
    assert.equal(first.body.betas, undefined, 'betas go in the header, not the body');
    assert.deepEqual(first.body.tools.map((t) => t.name), ['write_app', 'edit_app', 'set_privacy']);
    assert.equal(first.body.tools[0].eager_input_streaming, true);
    // The second call carries the first reply and the tool result back.
    const m2 = bodies[1].body.messages;
    assert.equal(m2.at(-2).role, 'assistant');
    assert.equal(m2.at(-1).content[0].type, 'tool_result');
    assert.equal(m2.at(-1).content[0].tool_use_id, m2.at(-2).content.find((c) => c.type === 'tool_use').id);
  } finally { api.close(); }
});

test('the builder page and preview frame scripts parse', async () => {
  const { builderPage } = await import('../src/builder-page.js');
  const page = builderPage({ email: 'a@b.c' }, { appsHost: 'x.test' }, { enabled: true, build: null, builds: [], quota: { used: 0, limit: 40, left: 40 }, previewOrigin: 'http://p.x.test', idea: '</script><b>' });
  const scripts = [...page.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
  assert.equal(scripts.length, 2);
  for (const s of scripts) assert.doesNotThrow(() => new Function(s));
  assert.doesNotMatch(page, /<\/script><b>/, 'what people type can\'t end the script');
  for (const s of [...previewPage('http://x').matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1])) assert.doesNotThrow(() => new Function(s));
  assert.doesNotThrow(() => new Function(PREVIEW_SHIM));
});

test('pointing at part of the app and attaching a picture reach the model; bad pictures are refused', async () => {
  const web = await signIn('fi@acme.com');
  const b = (await api(web, 'POST', '/api/builds', {})).json().build;
  script.length = 0; calls.length = 0;
  script.push({ blocks: [{ text: 'ok' }] });
  const png = Buffer.from('89504e470d0a1a0a', 'hex').toString('base64');
  const t = await api(web, 'POST', `/api/builds/${b.id}/messages`, { text: 'make this bigger', selected: '<h1 id="h">Shifts</h1>', images: [{ media_type: 'image/png', data: png }] });
  assert.equal(t.status, 200);
  const turn = calls[0].messages.at(-1).content;
  assert.equal(turn[1].type, 'image');
  assert.equal(turn[1].source.data, png);
  assert.match(turn.at(-1).text, /<selected>\n<h1 id="h">Shifts<\/h1>\n<\/selected>/);
  const saved = events(t.text).at(-1).build.messages.at(-2);
  assert.equal(saved.images, 1, 'only a count is kept, not the picture');
  assert.match(saved.selected, /Shifts/);
  assert.equal((await api(web, 'POST', `/api/builds/${b.id}/messages`, { text: 'x', images: [{ media_type: 'image/svg+xml', data: png }] })).status, 400);
  assert.equal((await api(web, 'POST', `/api/builds/${b.id}/messages`, { text: 'x', images: [1, 2, 3, 4].map(() => ({ media_type: 'image/png', data: png })) })).status, 400);
  assert.match(PREVIEW_SHIM, /replace\(\/\\s\+\/g/, 'regexes survive the template string');
});

test('only people on the list can use the builder', async () => {
  const web = await signIn('nope@acme.com');
  const page = await req('GET', '/build', { headers: { cookie: web } });
  assert.equal(page.status, 403);
  assert.match(page.text, /invite-only/);
  assert.equal((await api(web, 'POST', '/api/builds', {})).status, 403);
  assert.equal((await api(web, 'GET', '/api/builds')).status, 403);
  assert.doesNotMatch((await req('GET', '/', { headers: { cookie: web } })).text, /Build an app with AI/);
  assert.match((await req('GET', '/', { headers: { cookie: await signIn('ok@acme.com') } })).text, /Build an app with AI/);
});

test('with a key but no list, only the server admins get the builder', async () => {
  const p2 = await freePort();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'shed-builder-admins-'));
  const s2 = createShed({ port: p2, dataDir: dir, baseUrl: `http://localhost:${p2}`, sendEmail: () => {}, log: () => {}, logLine: () => {}, ai: { model: fakeModel }, adminEmails: (e) => e === 'boss@acme.com' });
  try {
    assert.equal(s2.cfg.aiFor(s2.store.ensureUser('boss@acme.com')), true);
    assert.equal(s2.cfg.aiFor(s2.store.ensureUser('someone@acme.com')), false);
  } finally { await s2.close(); fs.rmSync(dir, { recursive: true, force: true }); }
});
