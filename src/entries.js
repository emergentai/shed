// Reading and writing an app's entries from the CLI and local agents: files in, CSV out.
import fs from 'node:fs';
import { request } from './client.js';

export const BATCH = 500; // the server's most entries per call

// A list of entries from a file: a JSON list, { records: [...] }, one JSON object per line, or CSV with a header row.
export function parseEntries(text, name = '') {
  const t = text.replace(/^﻿/, '').trim();
  if (!t) return [];
  if (/\.csv$/i.test(name) || (!/^[[{]/.test(t))) return parseCsv(t);
  try {
    const j = JSON.parse(t);
    const list = Array.isArray(j) ? j : Array.isArray(j?.records) ? j.records : [j];
    return list;
  } catch {
    return t.split(/\r?\n/).filter((l) => l.trim()).map((l, i) => {
      try { return JSON.parse(l); } catch { throw new Error(`Line ${i + 1} isn't JSON. Use a JSON list, one JSON object per line, or a .csv file.`); }
    });
  }
}

export function parseCsv(text) {
  const rows = [];
  let row = [], cell = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') quoted = false; else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
    else cell += c;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  const [head, ...body] = rows.filter((r) => r.some((c) => c.trim() !== ''));
  if (!head) return [];
  const keys = head.map((h) => h.trim());
  return body.map((r) => Object.fromEntries(keys.map((k, i) => [k, r[i] ?? '']).filter(([k, v]) => k && !(k === 'id' && v === ''))));
}

export function toCsv(records) {
  const keys = [...new Set(records.flatMap((r) => Object.keys(r).filter((k) => k !== '_meta')))];
  const cell = (v) => { const s = v === undefined || v === null ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v); return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  return [[...keys, 'by', 'when'].join(','), ...records.map((r) => [...keys.map((k) => cell(r[k])), cell(r._meta?.created_by), cell(r._meta?.created_at != null ? new Date(r._meta.created_at).toISOString() : '')].join(','))].join('\n');
}

export function readEntriesFile(file) {
  const text = file === '-' ? fs.readFileSync(0, 'utf8') : fs.readFileSync(file, 'utf8');
  return parseEntries(text, file);
}

// Sends entries in batches the server accepts. Returns { added, replaced }.
export async function addEntries(app, collection, records, via) {
  const out = { added: [], replaced: [] };
  for (let i = 0; i < records.length; i += BATCH) {
    const r = await request('POST', `/api/apps/${encodeURIComponent(app)}/entries/${encodeURIComponent(collection)}`, { records: records.slice(i, i + BATCH), via });
    out.added.push(...r.added); out.replaced.push(...r.replaced);
  }
  return out;
}

export const readEntries = (app, collection) =>
  request('GET', `/api/apps/${encodeURIComponent(app)}/entries${collection ? '/' + encodeURIComponent(collection) : ''}`).then((r) => r.collections);
export const updateEntry = (app, collection, id, fields, via) =>
  request('PATCH', `/api/apps/${encodeURIComponent(app)}/entries/${encodeURIComponent(collection)}/${encodeURIComponent(id)}`, { fields, via });
export async function removeEntries(app, collection, ids) {
  const removed = [], missing = [];
  for (const id of ids) {
    try { const r = await request('DELETE', `/api/apps/${encodeURIComponent(app)}/entries/${encodeURIComponent(collection)}/${encodeURIComponent(id)}`); removed.push(...r.removed); missing.push(...r.missing); }
    catch (e) { if (/not found/i.test(e.message)) missing.push(id); else throw e; }
  }
  return { removed, missing };
}
