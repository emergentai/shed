// The AI builder: describe an app in plain words, watch it being made, try it, publish it to Shed.
// Claude writes one self-contained index.html through two tools (write the whole page, or edit part
// of it), and the person sees it live in a sandboxed preview before anything is published.
//
// Off unless the server has an Anthropic API key (SHED_AI_KEY or ANTHROPIC_API_KEY).
import Anthropic from '@anthropic-ai/sdk';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { HttpError } from './errors.js';

// Pinned: Claude Sonnet 5.5. Fast and strong at writing small apps, at half the price of Opus.
export const MODEL = 'claude-sonnet-5-5';
export const PREVIEW_SLUG = 'shed-preview';
const MAX_HTML = 400 * 1024; // a page this size is already far past what one chat should make
const MAX_MESSAGE = 8000;
const HISTORY_TURNS = 16; // past chat messages sent back to the model (each turn sends the current code once)
const MAX_STEPS = 8; // model calls in one turn: tool use, a failed edit and its retry, and so on
const DAY = 864e5;
const RULES = ['author', 'private', 'anonymous'];
// Pictures people attach (a screenshot, a sketch): sent with that one message, never stored.
const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/gif', 'image/webp'];
const MAX_IMAGES = 3;
const MAX_IMAGE_BYTES = 3 * 1048576;

// ------------------------------------------------------------------ prompt
export const SYSTEM = `You are Shed's app builder. You build small, useful web apps for people, inside Shed (shedcloud.dev): a place where an app gets a link, sign-in with email, sharing like a Google Doc, and a shared live database, with no server code.

Most people you work with are not programmers. They describe what they need ("a sign-up sheet for our volunteer shifts", "a tracker for client intake", "a poll for the team lunch"), and you make it real.

# How you work

- Make every change with your tools: write_app for the first version or a redesign, edit_app for everything else. Never paste code into the chat.
- Build a strong first version straight away, with sensible choices, rather than asking questions. Ask one short question only when the request is too vague to build anything useful.
- After a change, reply in one to three short, plain sentences: what you made or changed, and, when it helps, one idea for what to add next. No code, no file names, no technical words like "component", "state", "API", "SDK", "database" or "localStorage": say "saves", "shared", "everyone with the link sees it".
- When the message includes errors from the preview, fix their cause.
- When the person points at part of the app (<selected>), change that part. When they attach a picture, use it as the reference for layout, content or style.
- Keep what already works. Change only what was asked, and keep the person's wording, data fields and look unless they ask otherwise.

# The app

One self-contained index.html. Inline CSS and JavaScript. It may load well-known libraries from a CDN (cdn.jsdelivr.net or unpkg.com, with a pinned version) when they clearly help, such as Chart.js for charts; plain JavaScript is preferred. No build step, so no JSX, TypeScript or npm imports.

Quality bar, every time:
- Looks finished: clear hierarchy, generous spacing, a coherent colour palette, readable type, real copy written for this purpose (never lorem ipsum, never "Item 1").
- Works on a phone and a laptop. Accessible: labels on inputs, enough contrast, buttons that say what they do, keyboard friendly.
- Handles empty, loading and error states. Confirms before deleting. Disables a button while it saves.
- Dates and numbers formatted for people (toLocaleDateString, Intl.NumberFormat).
- A <title> that names the app, because it becomes the app's name.
- Optional: Shed's own look is <link rel="stylesheet" href="/_shed/kit.css"> (paper, ink and a yellow signal colour, square corners). Use it when no other style is asked for or implied; otherwise design your own.

# Saving and sharing data on Shed

Anything people should save, or see from each other, goes through Shed's SDK, never localStorage, IndexedDB or a backend:

<script src="/_shed/sdk.js"></script>
<script type="module">
  const me = await shed.me();    // { user: { email } | null, role: 'viewer' | 'editor' | 'owner', app: { slug, name, owner } }
  const signups = shed.db('signups');               // a collection; any name
  await signups.add({ name: 'Sam', shift: 'Sat am' }); // returns the saved record
  await signups.update(id, { shift: 'Sun pm' });    // change some fields
  await signups.put(id, { ... });                   // replace, or create with your own id
  await signups.remove(id);
  const all = await signups.list();                 // also get(id)
  signups.subscribe((records) => render(records));  // runs now and on every change, by anyone, live
  if (await shed.can('edit')) showForm();           // 'view' | 'edit' | 'own'
</script>

- Records are JSON objects; each comes back with id and _meta { created_by (an email, or null), created_at, updated_by, updated_at } (times in ms).
- Use subscribe to render shared lists, so every open screen stays current. Sort in your code (for example newest first by _meta.created_at).
- Who can do what is set by the app's owner when they share it, not in your code: viewers can read but not write, editors and owners can write. Hide or disable write controls when shed.can('edit') is false, and say why ("You can view this. Ask the owner for edit access to add yours.").
- Someone can open a public app without signing in: me.user is null then. Offer shed.login() where that matters.
- Show who added what with _meta.created_by when it helps people (the part before the @ is a friendly name).
- Writes can fail (no permission, limits, offline): catch errors and show a short message.

Privacy for collections: call set_privacy when people should not see each other's entries.
- "author": everyone sees everything, but people can change or delete only their own entries (good for sign-up sheets and shared lists).
- "private": each person sees only their own entries; the owner sees all (good for requests, forms with personal details).
- "anonymous": people submit, only the owner sees the answers, and no email is kept (good for surveys, feedback and anything sensitive). The page should say so to people filling it in.
With "private" or "anonymous", a person's list shows only their own entries (or none), so write the page to fit, and give the owner (role 'owner') a view of all responses.

# Limits

- No server code, no secret keys, and no calls to paid APIs or AI models from the page: everything runs in the browser, and anyone who can open the app can read its code. Public APIs that allow browser requests are fine.
- Email, payments and file uploads are not available yet. Say so plainly if asked, and offer the closest thing that works (for example, a list the owner can copy from).
- Don't build pages that pretend to be another company or person, collect passwords or payment details, or deceive the people who use them.

# The preview

While building, the person sees the app in a preview, signed in as themselves (the owner), with test data that is not shared with anyone. When they publish, the app goes live at its own Shed link with real shared data, private to them until they share it.`;

const TOOLS = [
  {
    name: 'write_app',
    description: 'Replace the whole app with a complete, self-contained index.html. Use for the first version and for redesigns; for smaller changes use edit_app.',
    eager_input_streaming: true,
    input_schema: {
      type: 'object',
      properties: { html: { type: 'string', description: 'The complete index.html, from <!DOCTYPE html> to </html>.' } },
      required: ['html'], additionalProperties: false,
    },
  },
  {
    name: 'edit_app',
    description: 'Change part of the current index.html by exact find-and-replace. Each find must be copied exactly from the current code and appear in it exactly once (include a few lines of context to make it unique). Edits apply in order. Faster than write_app for most changes.',
    eager_input_streaming: true,
    input_schema: {
      type: 'object',
      properties: {
        edits: {
          type: 'array', minItems: 1,
          items: { type: 'object', properties: { find: { type: 'string' }, replace: { type: 'string' } }, required: ['find', 'replace'], additionalProperties: false },
        },
      },
      required: ['edits'], additionalProperties: false,
    },
  },
  {
    name: 'set_privacy',
    description: 'Set who sees the entries in a data collection once the app is published. "shared" (the default): everyone with access sees everything. "author": everyone sees everything but changes only their own. "private": each person sees only their own; the owner sees all. "anonymous": only the owner sees entries, with no email kept.',
    input_schema: {
      type: 'object',
      properties: { collection: { type: 'string' }, privacy: { type: 'string', enum: ['shared', 'author', 'private', 'anonymous'] } },
      required: ['collection', 'privacy'], additionalProperties: false,
    },
  },
];

// ------------------------------------------------------------------ the model
// The default model: Claude, streamed, with server-side fallback if it declines. Tests pass their own.
export function anthropicModel({ apiKey, effort = 'medium', baseURL }) {
  const model = MODEL;
  const client = new Anthropic({ apiKey, maxRetries: 2, ...(baseURL ? { baseURL } : {}) });
  let fallbacks = true; // server-side fallback if the model declines; dropped for good if the API refuses the option
  const fn = async ({ system, tools, messages }, onEvent, signal) => {
    const params = {
      model, max_tokens: 64000, system, tools, messages,
      thinking: { type: 'adaptive' },
      output_config: { effort },
      cache_control: { type: 'ephemeral' },
      ...(fallbacks ? { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' } : {}),
    };
    let started = false;
    try {
      const stream = client.beta.messages.stream(params, { signal });
      for await (const ev of stream) { started = true; onEvent(ev); }
      return await stream.finalMessage();
    } catch (e) {
      if (!started && fallbacks && e instanceof Anthropic.BadRequestError && /fallback|beta/i.test(e.message)) { fallbacks = false; return fn({ system, tools, messages }, onEvent, signal); }
      throw e;
    }
  };
  fn.model = model;
  return fn;
}

// ------------------------------------------------------------------ helpers
// The text of a JSON string value that is still arriving ("html": "<!DOCTYPE ...), decoded as far as it goes.
export function partialString(json, key) {
  const m = new RegExp('"' + key + '"\\s*:\\s*"').exec(json);
  if (!m) return null;
  const ESC = { n: '\n', t: '\t', r: '\r', b: '\b', f: '\f' };
  let out = '';
  for (let i = m.index + m[0].length; i < json.length; i++) {
    const c = json[i];
    if (c === '"') return out;
    if (c !== '\\') { out += c; continue; }
    if (i + 1 >= json.length) break;
    const n = json[i + 1];
    if (n === 'u') {
      if (i + 6 > json.length) break;
      out += String.fromCharCode(parseInt(json.slice(i + 2, i + 6), 16));
      i += 5;
    } else { out += ESC[n] ?? n; i++; }
  }
  return out;
}

// Apply find-and-replace edits in order; all or nothing.
export function applyEdits(html, edits) {
  let out = html;
  for (const [i, e] of edits.entries()) {
    if (typeof e?.find !== 'string' || typeof e?.replace !== 'string' || !e.find) throw new Error(`Edit ${i + 1} needs a non-empty "find" and a "replace".`);
    const at = out.indexOf(e.find);
    if (at < 0) throw new Error(`Edit ${i + 1}: its "find" text is not in the current code. Copy it exactly from the code as it is now (after any earlier edits in this call), or use write_app.`);
    if (out.indexOf(e.find, at + 1) >= 0) throw new Error(`Edit ${i + 1}: its "find" text appears more than once. Include more surrounding lines so it is unique.`);
    out = out.slice(0, at) + e.replace + out.slice(at + e.find.length);
  }
  return out;
}

export const titleOf = (html) => {
  const t = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html || '')?.[1];
  return t ? t.replace(/<[^>]*>/g, '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/\s+/g, ' ').trim().slice(0, 80) : '';
};
export const slugify = (s) => String(s || '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '')
  .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 30).replace(/-+$/, '') || 'app';

// The conversation as the model sees it: the last few messages as plain text, then this turn's request
// with the current code. Older code is never resent, so a long chat costs about the same as a short one.
function modelMessages(build, text, errors, { selected = '', images = [] } = {}) {
  const past = build.messages.slice(-HISTORY_TURNS).filter((m) => m.text);
  const msgs = [];
  for (const m of past) {
    const role = m.role === 'user' ? 'user' : 'assistant';
    if (msgs.length && msgs.at(-1).role === role) msgs.at(-1).content += '\n\n' + m.text;
    else msgs.push({ role, content: m.text });
  }
  while (msgs.length && msgs[0].role !== 'user') msgs.shift();
  const rules = build.rules && Object.keys(build.rules).length ? `\n\nPrivacy set so far: ${JSON.stringify(build.rules)}` : '';
  const current = build.html
    ? `The app as it is now (index.html):\n<current_app>\n${build.html}\n</current_app>${rules}`
    : 'There is no app yet: this is the first version.';
  const ask = (text || 'Fix the errors below.') + (errors?.length ? `\n\nErrors from the preview:\n${errors.map((e) => '- ' + e).join('\n')}` : '')
    + (selected ? `\n\nThe person pointed at this part of the app in the preview, so "this" or "it" means it:\n<selected>\n${selected}\n</selected>` : '')
    + (images.length ? `\n\n${images.length === 1 ? 'The image above is' : 'The images above are'} from the person: a screenshot, sketch or example to work from.` : '');
  const turn = [{ type: 'text', text: current }, ...images.map((i) => ({ type: 'image', source: { type: 'base64', media_type: i.media_type, data: i.data } })), { type: 'text', text: ask }];
  if (msgs.length && msgs.at(-1).role === 'user') msgs.push({ role: 'assistant', content: '(No reply.)' });
  msgs.push({ role: 'user', content: turn });
  return msgs;
}

// ------------------------------------------------------------------ one turn
// Runs the model until it stops using tools. send(event) streams progress; returns the new state.
export async function runTurn({ model, build, text, errors, selected, images, send, signal }) {
  let html = build.html;
  let rules = { ...(build.rules || {}) };
  const messages = modelMessages(build, text, errors, { selected, images });
  const usage = { input_tokens: 0, output_tokens: 0, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 };
  const said = [];
  let changed = false, refused = false;

  for (let step = 0; step < MAX_STEPS; step++) {
    const inputs = new Map(); // block index -> { name, json }
    let lastCode = 0;
    const final = await model({ system: SYSTEM, tools: TOOLS, messages }, (ev) => {
      if (ev.type === 'content_block_start') {
        const b = ev.content_block;
        if (b.type === 'tool_use') {
          inputs.set(ev.index, { name: b.name, json: '' });
          send({ type: 'status', text: b.name === 'write_app' ? 'Writing the app' : b.name === 'edit_app' ? 'Making changes' : 'Setting privacy' });
        } else if (b.type === 'thinking') send({ type: 'status', text: 'Thinking' });
        else if (b.type === 'text' && said.length) send({ type: 'text', text: '\n\n' });
      } else if (ev.type === 'content_block_delta') {
        if (ev.delta.type === 'text_delta') send({ type: 'text', text: ev.delta.text });
        else if (ev.delta.type === 'input_json_delta') {
          const t = inputs.get(ev.index);
          if (!t) return;
          t.json += ev.delta.partial_json;
          if (Date.now() - lastCode > 250 && t.name !== 'set_privacy') {
            const code = t.name === 'write_app' ? partialString(t.json, 'html') : t.json;
            if (code) { lastCode = Date.now(); send({ type: 'code', tool: t.name, bytes: t.json.length, text: code }); }
          }
        }
      }
    }, signal);

    for (const k of Object.keys(usage)) usage[k] += final.usage?.[k] || 0;
    if (final.stop_reason === 'refusal') { refused = true; break; }
    messages.push({ role: 'assistant', content: final.content });
    for (const b of final.content) if (b.type === 'text' && b.text.trim()) said.push(b.text.trim());
    const uses = final.content.map((b, i) => ({ ...b, index: i })).filter((b) => b.type === 'tool_use');
    if (!uses.length) break;

    const cutOff = final.stop_reason === 'max_tokens';
    const results = uses.map((u) => {
      const fail = (msg) => ({ type: 'tool_result', tool_use_id: u.id, is_error: true, content: msg });
      if (cutOff) return fail('Your output was cut off before this call finished, so nothing was changed. Make the change in smaller edit_app calls.');
      // Tool input streams unvalidated, and the SDK's parser is forgiving: check the raw JSON is whole.
      const raw = inputs.get(u.index)?.json;
      if (raw) { try { JSON.parse(raw); } catch { return fail('That call\'s input was not valid JSON, so nothing was changed. Try again.'); } }
      const input = u.input || {};
      try {
        if (u.name === 'write_app') {
          if (typeof input.html !== 'string' || !/<\/html>\s*$/i.test(input.html) || !/<html|<!doctype/i.test(input.html)) return fail('The html must be a complete page, from <!DOCTYPE html> to </html>. Nothing was changed.');
          if (input.html.length > MAX_HTML) return fail(`The page is too large (${Math.round(input.html.length / 1024)} KB; the limit is ${MAX_HTML / 1024} KB). Nothing was changed.`);
          html = input.html; changed = true;
          send({ type: 'app', html, rules });
          return { type: 'tool_result', tool_use_id: u.id, content: 'Saved. The preview now shows this version.' };
        }
        if (u.name === 'edit_app') {
          if (!html) return fail('There is no app yet: use write_app first.');
          if (!Array.isArray(input.edits) || !input.edits.length) return fail('edits must be a non-empty list. Nothing was changed.');
          const next = applyEdits(html, input.edits);
          if (next.length > MAX_HTML) return fail('That would make the page too large. Nothing was changed.');
          html = next; changed = true;
          send({ type: 'app', html, rules });
          return { type: 'tool_result', tool_use_id: u.id, content: `Applied ${input.edits.length} edit${input.edits.length === 1 ? '' : 's'}. The preview now shows the result.` };
        }
        if (u.name === 'set_privacy') {
          const c = String(input.collection || '');
          if (!/^[A-Za-z0-9_-]{1,64}$/.test(c)) return fail('Collection names are 1-64 letters, digits, dashes or underscores.');
          if (input.privacy === 'shared') delete rules[c];
          else if (RULES.includes(input.privacy)) rules[c] = input.privacy;
          else return fail('privacy is one of shared, author, private, anonymous.');
          changed = true;
          send({ type: 'app', html, rules });
          return { type: 'tool_result', tool_use_id: u.id, content: `Privacy for "${c}" is now ${input.privacy}.` };
        }
        return fail(`There is no tool called ${u.name}.`);
      } catch (e) { return fail(e.message); }
    });
    messages.push({ role: 'user', content: results });
  }
  return { html, rules, changed, refused, reply: said.join('\n\n'), usage };
}

// ------------------------------------------------------------------ the service
// Wires the builder into the server: routes under /api/builds, limits, publishing through the normal deploy.
export function createBuilder({ store, cfg, ops, tel, appDir, readJson, json, platformUrl, appUrl }) {
  const ai = cfg.ai;
  const model = ai ? (ai.model && typeof ai.model === 'function' ? ai.model : anthropicModel({ apiKey: ai.apiKey, effort: ai.effort })) : null;
  const running = new Map(); // build id -> { abort(), user }
  const limits = { perUser: ai?.turnsPerUser ?? 40, perDay: ai?.turnsPerDay ?? 400 };

  const startOfDay = () => { const d = new Date(); d.setUTCHours(0, 0, 0, 0); return d.getTime(); };
  const quota = (user) => {
    const used = store.buildTurnsSince(startOfDay(), user.id);
    return { used, limit: limits.perUser, left: Math.max(0, limits.perUser - used) };
  };
  const mine = (user, id) => {
    const b = store.build(id);
    if (!b || b.user_id !== user.id) throw new HttpError(404, 'No such draft. It may have been deleted.');
    return b;
  };
  const out = (b) => {
    const app = b.app_slug ? store.app(b.app_slug) : null;
    return {
      id: b.id, title: b.title, html: b.html, rules: b.rules || {}, messages: b.messages, undo: b.undo,
      busy: running.has(b.id), updated_at: b.updated_at,
      app: app ? { slug: app.slug, name: app.name, url: appUrl(app.slug), version: app.current_version, manage: platformUrl(`/apps/${app.slug}`), changed_elsewhere: b.base_version != null && app.current_version !== b.base_version } : null,
    };
  };

  // The current files of an app, to start editing it or to keep its other files when publishing.
  async function appFiles(app) {
    const root = path.join(appDir(app.slug), `v${app.current_version}`);
    const files = [];
    const walk = async (d, rel) => {
      for (const e of await fsp.readdir(d, { withFileTypes: true }).catch(() => [])) {
        const r = rel ? `${rel}/${e.name}` : e.name;
        if (e.isDirectory()) await walk(path.join(d, e.name), r);
        else files.push({ path: r, abs: path.join(d, e.name) });
      }
    };
    await walk(root, '');
    return files;
  }

  async function create(user, body) {
    if (body.app) {
      const app = ops.app(user, body.app, { owner: true });
      const index = (await appFiles(app)).find((f) => f.path === 'index.html');
      if (!index) throw new HttpError(400, `${app.name} has no index.html to edit.`);
      const html = await fsp.readFile(index.abs, 'utf8');
      if (html.length > MAX_HTML) throw new HttpError(413, `${app.name}'s page is too large for the builder (${Math.round(html.length / 1024)} KB).`);
      const rules = app.rules ? JSON.parse(app.rules) : null;
      const b = store.createBuild(user.id, { appSlug: app.slug, baseVersion: app.current_version, title: app.name, html, rules });
      store.updateBuild(b.id, { messages: [{ role: 'assistant', text: `This is ${app.name}, as it is live now (version ${app.current_version}). Tell me what to change. Nothing goes live until you publish.`, at: Date.now() }] });
      return store.build(b.id);
    }
    return store.createBuild(user.id, {});
  }

  async function turn(req, res, user, b) {
    if (!model) throw new HttpError(503, 'The AI builder is off on this server.');
    const body = await readJson(req, 8 * 1048576);
    const text = String(body.text || '').trim().slice(0, MAX_MESSAGE);
    const errors = Array.isArray(body.errors) ? body.errors.slice(0, 10).map((e) => String(e).slice(0, 500)) : [];
    const selected = String(body.selected || '').slice(0, 2000);
    const images = Array.isArray(body.images) ? body.images : [];
    if (images.length > MAX_IMAGES) throw new HttpError(400, `Attach up to ${MAX_IMAGES} pictures at a time.`);
    for (const i of images) {
      if (!IMAGE_TYPES.includes(i?.media_type) || typeof i.data !== 'string' || !/^[A-Za-z0-9+/]+=*$/.test(i.data)) throw new HttpError(400, 'Pictures must be PNG, JPEG, GIF or WebP.');
      if (i.data.length * 0.75 > MAX_IMAGE_BYTES) throw new HttpError(413, 'That picture is too large. Use one under 3 MB.');
    }
    if (!text && !errors.length) throw new HttpError(400, 'Say what to build or change.');
    if (running.has(b.id)) throw new HttpError(409, 'Still working on your last message. Wait for it, or press Stop.');
    const mineRunning = [...running.values()].filter((r) => r.user === user.id).length;
    if (mineRunning >= 2) throw new HttpError(429, 'You have two apps being worked on already. Wait for one to finish.');
    if (quota(user).left - mineRunning <= 0) throw new HttpError(429, `That's ${limits.perUser} messages today, the daily limit while the builder is new. It resets at midnight UTC. Your drafts are saved.`);
    if (store.buildTurnsSince(startOfDay()) >= limits.perDay) {
      tel.alert?.('builder:daily-cap', `The AI builder hit its server-wide daily cap (${limits.perDay} messages)`, { fix: 'Raise SHED_AI_TURNS_PER_DAY if the spend is fine.' })?.catch?.(() => {});
      throw new HttpError(429, 'The builder is very busy today and has paused new messages until midnight UTC. Your drafts are saved.');
    }

    const ctrl = new AbortController();
    ctrl.user = user.id;
    running.set(b.id, ctrl);
    const userMsg = { role: 'user', text: text || 'Fix the errors in the preview.', at: Date.now(), ...(errors.length ? { errors } : {}), ...(selected ? { selected: selected.slice(0, 300), label: String(body.label || '').slice(0, 100) } : {}), ...(images.length ? { images: images.length } : {}) };
    const messages = [...b.messages, userMsg];
    store.updateBuild(b.id, { messages });

    // The reply streams as server-sent events. If the person leaves, the turn still finishes and is saved.
    res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-store', 'X-Accel-Buffering': 'no', 'X-Content-Type-Options': 'nosniff' });
    let open = true;
    res.on('close', () => { open = false; });
    const send = (ev) => { if (open) res.write(`data: ${JSON.stringify(ev)}\n\n`); };
    const ping = setInterval(() => { if (open) res.write(': ping\n\n'); }, 15000);
    send({ type: 'status', text: 'Thinking' });

    let result = null, failure = null;
    try {
      result = await runTurn({ model, build: { ...b, messages: b.messages }, text, errors, selected, images, send, signal: ctrl.signal });
    } catch (e) {
      failure = ctrl.signal.aborted ? 'stopped' : e;
      if (failure !== 'stopped') tel.log?.('error', 'builder: turn failed', { build: b.id, error: e.message, status: e.status });
    } finally {
      clearInterval(ping);
      running.delete(b.id);
    }

    const now = Date.now();
    let reply;
    if (result) {
      if (result.changed) {
        store.pushCheckpoint(b.id, b.html, b.rules);
        const title = titleOf(result.html) || b.title;
        store.updateBuild(b.id, { html: result.html, rules: result.rules, title: b.app_slug ? b.title : title });
      }
      reply = { role: 'assistant', text: result.refused ? 'I can\'t help build that one. Try describing a different app.' : result.reply || (result.changed ? 'Done. Have a look at the preview.' : ''), at: now, changed: result.changed };
      store.addBuildTurn({ buildId: b.id, userId: user.id, model: model.model || 'custom', usage: result.usage, ok: !result.refused });
      tel.track('build_turn', { user, meta: { build: b.id, changed: result.changed, refused: result.refused, edit: !!b.html, in: result.usage.input_tokens, out: result.usage.output_tokens, cached: result.usage.cache_read_input_tokens, cache_write: result.usage.cache_creation_input_tokens } });
    } else {
      const stopped = failure === 'stopped';
      const status = failure?.status;
      reply = { role: 'assistant', at: now, error: true, text: stopped ? 'Stopped. Nothing was changed.'
        : status === 429 || status === 529 ? 'The AI is overloaded right now. Try again in a minute.'
          : 'Something went wrong on our side, and nothing was changed. Try again.' };
      if (!stopped) store.addBuildTurn({ buildId: b.id, userId: user.id, model: model.model || 'custom', ok: false });
    }
    if (reply.text) store.updateBuild(b.id, { messages: [...messages, reply] });
    send({ type: 'done', build: out(store.build(b.id)), quota: quota(user) });
    res.end();
  }

  async function publish(user, b, body) {
    if (!b.html) throw new HttpError(400, 'There\'s nothing to publish yet. Describe your app first.');
    const name = String(body.name || b.title || 'My app').trim().slice(0, 80) || 'My app';
    const files = [{ path: 'index.html', data: Buffer.from(b.html).toString('base64') }];
    let slug = b.app_slug ? store.app(b.app_slug)?.slug : null;
    if (slug) {
      const app = ops.app(user, slug, { owner: true });
      if (b.base_version != null && app.current_version !== b.base_version && !body.force) {
        throw new HttpError(409, `${app.name} was changed somewhere else since you started (it's now version ${app.current_version}). Publishing replaces that page with this one.`);
      }
      // Keep the app's other files (images, scripts) as they are: the builder only changes index.html.
      for (const f of await appFiles(app)) if (f.path !== 'index.html' && f.path !== 'shed.json') files.push({ path: f.path, data: (await fsp.readFile(f.abs)).toString('base64') });
    } else {
      slug = ops.freeSlug(slugify(name), user);
    }
    const team = body.team ? String(body.team) : undefined;
    const r = await ops.deploy(user, slug, { files, name: b.app_slug ? undefined : name, rules: b.rules || {}, ...(team && !b.app_slug ? { team } : {}) });
    const app = store.app(r.slug || slug);
    store.updateBuild(b.id, { app_slug: app.slug, base_version: app.current_version, title: app.name });
    tel.track('build_publish', { user, app: app.slug, meta: { build: b.id, version: app.current_version } });
    return { build: out(store.build(b.id)), app: r };
  }

  return {
    enabled: !!model,
    limits,
    quota,
    out,
    usage: (days = 14) => store.buildUsageSince(Date.now() - days * DAY),
    async api(req, res, url, user) {
      const p = url.pathname, m = req.method;
      if (p === '/api/builds' && m === 'GET') return json(res, 200, { builds: store.buildsFor(user.id), enabled: !!model, quota: quota(user) });
      if (p === '/api/builds' && m === 'POST') {
        const body = await readJson(req, 4096);
        return json(res, 201, { build: out(await create(user, body)) });
      }
      const match = p.match(/^\/api\/builds\/([0-9a-f-]{36})(\/[a-z]+)?$/);
      if (!match) throw new HttpError(404, 'Not found.');
      const b = mine(user, match[1]);
      const action = match[2] || '';
      if (!action && m === 'GET') return json(res, 200, { build: out(b), quota: quota(user) });
      if (!action && m === 'DELETE') { running.get(b.id)?.abort(); store.deleteBuild(b.id); return json(res, 200, { deleted: true }); }
      if (action === '/messages' && m === 'POST') return turn(req, res, user, b);
      if (action === '/stop' && m === 'POST') { running.get(b.id)?.abort(); return json(res, 200, { stopped: true }); }
      if (action === '/undo' && m === 'POST') {
        if (running.has(b.id)) throw new HttpError(409, 'Wait for the current change to finish.');
        const prev = store.popCheckpoint(b.id);
        if (!prev) throw new HttpError(400, 'Nothing to undo.');
        store.updateBuild(b.id, { html: prev.html, rules: prev.rules, messages: [...b.messages, { role: 'assistant', text: 'Undone: back to the version before my last change.', at: Date.now(), changed: true }] });
        return json(res, 200, { build: out(store.build(b.id)) });
      }
      if (action === '/rename' && m === 'POST') {
        const body = await readJson(req, 4096);
        const title = String(body.title || '').trim();
        if (!title) throw new HttpError(400, 'Give it a name.');
        store.updateBuild(b.id, { title });
        return json(res, 200, { build: out(store.build(b.id)) });
      }
      if (action === '/publish' && m === 'POST') {
        if (running.has(b.id)) throw new HttpError(409, 'Wait for the current change to finish, then publish.');
        return json(res, 200, await publish(user, b, await readJson(req, 4096)));
      }
      throw new HttpError(405, 'Method not allowed.');
    },
  };
}

// ------------------------------------------------------------------ the preview frame
// Served on its own host (shed-preview.<apps domain>), never the platform's, so the page being built runs
// on a different site from Shed, in a sandboxed frame with no origin at all. It gets a stand-in for the
// Shed SDK whose test data lives in this frame (kept for the tab's session), not in any real app.
export const PREVIEW_SHIM = `(function () {
  var seq = 0, pending = {}, listeners = [];
  function call(op, args) {
    return new Promise(function (resolve, reject) {
      var id = ++seq; pending[id] = { resolve: resolve, reject: reject };
      parent.postMessage({ shedPreview: 'rpc', id: id, op: op, args: args || {} }, '*');
    });
  }
  addEventListener('message', function (e) {
    if (e.source !== parent) return;
    var d = e.data || {};
    if (d.shedPreview === 'reply' && pending[d.id]) {
      var p = pending[d.id]; delete pending[d.id];
      if (d.error) { var err = new Error(d.error); err.status = d.status || 400; p.reject(err); } else p.resolve(d.result);
    } else if (d.shedPreview === 'event') listeners.slice().forEach(function (fn) { try { fn(d.event); } catch (x) { setTimeout(function () { throw x; }); } });
  });
  function db(name) {
    return {
      list: function (o) { return call('list', { name: name, limit: o && o.limit }); },
      get: function (id) { return call('get', { name: name, id: id }); },
      add: function (r) { return call('add', { name: name, record: r }); },
      put: function (id, r) { return call('put', { name: name, id: id, record: r }); },
      update: function (id, r) { return call('update', { name: name, id: id, record: r }); },
      remove: function (id) { return call('remove', { name: name, id: id }); },
      subscribe: function (fn) {
        var self = this, records = [];
        var onEvent = function (ev) {
          if (ev.collection !== name) return;
          if (ev.op === 'delete') records = records.filter(function (r) { return r.id !== ev.id; });
          else { var i = records.findIndex(function (r) { return r.id === ev.id; }); if (i >= 0) records[i] = ev.record; else records.push(ev.record); }
          fn(records.slice(), ev);
        };
        listeners.push(onEvent);
        self.list().then(function (r) { records = r; fn(records.slice(), null); });
        return function () { listeners = listeners.filter(function (l) { return l !== onEvent; }); };
      },
    };
  }
  var RANK = { none: 0, viewer: 1, editor: 2, owner: 3 }, NEED = { view: 'viewer', edit: 'editor', own: 'owner' }, me = null;
  window.shed = {
    me: function () { return me || (me = call('me')); },
    can: function (w) { return window.shed.me().then(function (m) { return RANK[m.role] >= RANK[NEED[w || 'edit'] || w]; }); },
    login: function () { alert('In the published app, this opens Shed sign-in. In the preview you are already signed in.'); },
    logout: function () { alert('In the published app, this signs you out.'); },
    db: db,
    on: function (fn) { listeners.push(fn); return function () { listeners = listeners.filter(function (l) { return l !== fn; }); }; },
  };
  try { localStorage.getItem('x'); } catch (x) {
    var mem = function () { var m = {}; return { getItem: function (k) { return k in m ? m[k] : null; }, setItem: function (k, v) { m[k] = String(v); }, removeItem: function (k) { delete m[k]; }, clear: function () { m = {}; }, key: function (i) { return Object.keys(m)[i] || null; }, get length() { return Object.keys(m).length; } }; };
    try { Object.defineProperty(window, 'localStorage', { value: mem() }); Object.defineProperty(window, 'sessionStorage', { value: mem() }); } catch (y) {}
  }
  var report = function (m) { parent.postMessage({ shedPreview: 'error', message: String(m).slice(0, 500) }, '*'); };
  addEventListener('error', function (e) { if (e.message) report(e.message + (e.lineno ? ' (line ' + e.lineno + ')' : '')); else if (e.target && e.target.src) report('Could not load ' + e.target.src); }, true);
  addEventListener('unhandledrejection', function (e) { var r = e.reason; report('Unhandled error: ' + (r && r.message || r)); });
  // Pointing at part of the app: the builder's Select button turns this on; one click picks an element.
  var picking = false, box = null;
  function outline(el) {
    if (!box) { box = document.createElement('div'); box.style.cssText = 'position:fixed;z-index:2147483647;pointer-events:none;border:2px solid #f2c200;background:rgba(242,194,0,.12);transition:all .05s'; document.documentElement.appendChild(box); }
    var r = el.getBoundingClientRect(); box.style.left = r.left + 'px'; box.style.top = r.top + 'px'; box.style.width = r.width + 'px'; box.style.height = r.height + 'px'; box.style.display = 'block';
  }
  function stopPicking() { picking = false; if (box) box.style.display = 'none'; document.documentElement.style.cursor = ''; }
  addEventListener('message', function (e) {
    if (e.source !== parent || !e.data || e.data.shedPreview !== 'select') return;
    if (e.data.on) { picking = true; document.documentElement.style.cursor = 'crosshair'; } else stopPicking();
  });
  document.addEventListener('mouseover', function (e) { if (picking && e.target.nodeType === 1) outline(e.target); }, true);
  document.addEventListener('click', function (e) {
    if (!picking) return;
    e.preventDefault(); e.stopPropagation();
    var el = e.target, html = el.outerHTML || '';
    if (html.length > 1500) html = html.slice(0, 1500) + '…';
    var text = (el.innerText || el.textContent || '').replace(/\\s+/g, ' ').trim().slice(0, 60);
    stopPicking();
    parent.postMessage({ shedPreview: 'picked', html: html, tag: el.tagName.toLowerCase(), text: text }, '*');
  }, true);
  // Links that would leave the preview open in a new tab instead.
  document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('a[href]');
    if (!a || a.target === '_blank') return;
    var h = a.getAttribute('href') || '';
    if (/^https?:/i.test(h)) { e.preventDefault(); open(h, '_blank', 'noopener'); }
  });
})();`;

// The outer frame: takes code from the builder (only from the platform's origin), runs it in an inner
// sandboxed frame, answers its SDK calls from test data, and passes its errors back to the builder.
export function previewPage(platformOrigin) {
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Preview</title>
<style>html,body{margin:0;height:100%;background:#fff}iframe{border:0;width:100%;height:100%;display:block}</style></head><body>
<script>
(function () {
  var PLATFORM = ${JSON.stringify(platformOrigin)};
  var SHIM = ${JSON.stringify(PREVIEW_SHIM).replace(/</g, '\\u003c')};
  var frame = null, user = null, key = 'shed-preview', data = {};
  function load() { try { data = JSON.parse(sessionStorage.getItem(key) || '{}'); } catch (e) { data = {}; } }
  function save() { try { sessionStorage.setItem(key, JSON.stringify(data)); } catch (e) {} }
  function col(n) { return data[n] || (data[n] = {}); }
  function uuid() { return (crypto.randomUUID && crypto.randomUUID()) || String(Date.now()) + Math.random().toString(16).slice(2); }
  function emit(ev) { if (frame) frame.contentWindow.postMessage({ shedPreview: 'event', event: ev }, '*'); }
  function clean(r) { var o = {}; for (var k in (r || {})) if (k !== 'id' && k !== '_meta') o[k] = r[k]; return o; }
  function stamp(n, id, fields, prev) {
    var t = Date.now(), by = user && user.email || null;
    var rec = Object.assign({ id: id }, fields, { _meta: { created_by: prev ? prev._meta.created_by : by, created_at: prev ? prev._meta.created_at : t, updated_by: by, updated_at: t } });
    col(n)[id] = rec; save(); emit({ op: 'put', collection: n, id: id, record: rec, by: by });
    return rec;
  }
  var ops = {
    me: function () { return { user: user ? { email: user.email } : null, role: 'owner', app: { slug: 'preview', name: user && user.name || 'Preview', owner: user && user.email, rules: user && user.rules || {} } }; },
    list: function (a) { var all = Object.values(col(a.name)).sort(function (x, y) { return x._meta.created_at - y._meta.created_at; }); return a.limit ? all.slice(-a.limit) : all; },
    get: function (a) { return col(a.name)[a.id] || null; },
    add: function (a) { if (!a.record || typeof a.record !== 'object' || Array.isArray(a.record)) throw new Error('A record is a JSON object.'); var id = a.record.id && /^[A-Za-z0-9_-]{1,128}$/.test(a.record.id) ? String(a.record.id) : uuid(); return stamp(a.name, id, clean(a.record), null); },
    put: function (a) { return stamp(a.name, String(a.id), clean(a.record), col(a.name)[a.id]); },
    update: function (a) { var cur = col(a.name)[a.id]; if (!cur) { var e = new Error('Not found.'); e.status = 404; throw e; } return stamp(a.name, String(a.id), Object.assign(clean(cur), clean(a.record)), cur); },
    remove: function (a) { var had = !!col(a.name)[a.id]; delete col(a.name)[a.id]; save(); if (had) emit({ op: 'delete', collection: a.name, id: a.id }); return { deleted: had }; },
  };
  function inject(html) {
    var tag = '<script>' + SHIM.replace(/<\\/script/gi, '<\\\\/script') + '<\\/script>';
    html = html.replace(/<script[^>]*src=["']\\/_shed\\/sdk\\.js["'][^>]*>\\s*<\\/script>/gi, '');
    if (/<head[^>]*>/i.test(html)) return html.replace(/<head[^>]*>/i, function (m) { return m + tag; });
    return tag + html;
  }
  addEventListener('message', function (e) {
    var d = e.data || {};
    if (frame && e.source === frame.contentWindow) {
      if (d.shedPreview === 'rpc') {
        var reply = { shedPreview: 'reply', id: d.id };
        try { reply.result = (ops[d.op] || function () { throw new Error('Unknown call.'); })(d.args || {}); }
        catch (x) { reply.error = x.message; reply.status = x.status || 400; }
        frame.contentWindow.postMessage(reply, '*');
      } else if (d.shedPreview === 'error') parent.postMessage({ shedPreview: 'error', message: d.message }, PLATFORM);
      else if (d.shedPreview === 'picked') parent.postMessage({ shedPreview: 'picked', html: String(d.html || '').slice(0, 2000), tag: String(d.tag || '').slice(0, 20), text: String(d.text || '').slice(0, 80) }, PLATFORM);
      return;
    }
    if (e.origin !== PLATFORM || e.source !== parent) return;
    if (d.shedPreview === 'render') {
      user = d.user || null;
      if (d.key && d.key !== key) { key = 'shed-preview:' + d.key; load(); }
      var f = document.createElement('iframe');
      f.setAttribute('sandbox', 'allow-scripts allow-forms allow-modals allow-popups allow-downloads');
      f.setAttribute('title', 'Your app');
      f.srcdoc = inject(String(d.html || ''));
      if (frame) frame.replaceWith(f); else document.body.appendChild(f);
      frame = f;
    } else if (d.shedPreview === 'reset') { data = {}; save(); }
    else if (d.shedPreview === 'select' && frame) frame.contentWindow.postMessage({ shedPreview: 'select', on: !!d.on }, '*');
  });
  parent.postMessage({ shedPreview: 'ready' }, PLATFORM);
})();
</script></body></html>`;
}

export const previewHeaders = (platformOrigin) => ({
  'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer',
  'Content-Security-Policy': `frame-ancestors ${platformOrigin}`,
});

