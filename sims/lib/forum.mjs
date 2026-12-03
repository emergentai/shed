#!/usr/bin/env node
// The sims' shared channel: one markdown file everyone can read and post to.
//   node sims/lib/forum.mjs post <Name> <TAG> <message...>
//   node sims/lib/forum.mjs read [--since N]
//   node sims/lib/forum.mjs wait --mention <Name> [--timeout 300] [--since N]
// The run folder comes from $SIM_RUN.
import fs from 'node:fs';
import path from 'node:path';

const run = process.env.SIM_RUN;
if (!run) { console.error('SIM_RUN is not set.'); process.exit(2); }
const file = path.join(run, 'forum.md');

export function posts() {
  const text = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
  return text.split(/^### /m).slice(1).map((chunk) => {
    const [head, ...body] = chunk.split('\n');
    const m = head.match(/^(\d+) · ([\d:]+) · (\S+) \[([^\]]+)\]/);
    return m && { n: +m[1], time: m[2], who: m[3], tag: m[4], text: body.join('\n').trim() };
  }).filter(Boolean);
}

export function post(who, tag, text) {
  // Append under an exclusive lock so parallel sims never share a number.
  const lock = file + '.lock';
  for (let i = 0; ; i++) {
    try { fs.mkdirSync(lock); break; } catch { if (i > 200) fs.rmSync(lock, { recursive: true, force: true }); Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 25); }
  }
  try {
    const n = (posts().at(-1)?.n || 0) + 1;
    const time = new Date().toTimeString().slice(0, 8);
    fs.appendFileSync(file, `### ${n} · ${time} · ${who} [${tag.toUpperCase()}]\n${text.trim()}\n\n`);
    return n;
  } finally { fs.rmSync(lock, { recursive: true, force: true }); }
}

const show = (list) => list.map((p) => `#${p.n} ${p.time} ${p.who} [${p.tag}]\n${p.text}`).join('\n\n') || '(nothing new)';

if (import.meta.url === `file://${process.argv[1]}`) {
  const [cmd, ...rest] = process.argv.slice(2);
  const flag = (name, dflt) => { const i = rest.indexOf('--' + name); return i >= 0 ? rest[i + 1] : dflt; };
  if (cmd === 'post') {
    const [who, tag, ...msg] = rest;
    if (!who || !tag || !msg.length) { console.error('usage: post <Name> <TAG> <message>'); process.exit(2); }
    console.log(`posted #${post(who, tag, msg.join(' '))}`);
  } else if (cmd === 'read') {
    console.log(show(posts().filter((p) => p.n > +flag('since', 0))));
  } else if (cmd === 'wait') {
    const name = flag('mention'); const since = +flag('since', posts().at(-1)?.n || 0);
    const until = Date.now() + 1000 * +flag('timeout', 300);
    const hit = () => posts().filter((p) => p.n > since && (p.text.includes('@' + name) || p.text.includes('@everyone')));
    while (Date.now() < until && !hit().length) await new Promise((r) => setTimeout(r, 2000));
    const found = hit();
    console.log(found.length ? show(found) : `(no mention of @${name} in ${flag('timeout', 300)}s; carry on)`);
  } else {
    console.error('usage: forum.mjs post|read|wait'); process.exit(2);
  }
}
