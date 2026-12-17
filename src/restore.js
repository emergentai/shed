// Rebuilding a Shed from its backup (replicate.js): the accounts first, then every app's data. The apps' code is
// fetched as people open them (sites.js), so a server is answering again as soon as the databases are back.
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { backupStore } from './blobs.js';
import { catalog, restoreDatabase } from './replicate.js';
import { newest, writeNote } from './cold.js';

// True when this disk has no Shed on it but the backup does.
export async function emptyButBackedUp(target, dataDir) {
  if (fs.existsSync(path.join(dataDir, 'shed.db'))) return false;
  return !!(await catalog(backupStore(target), 'shed/')).get('shed')?.gens.some((g) => g.base);
}

// quick: bring back the accounts now and each app's data when it's first used, so a big Shed is up in seconds and
// needn't fit on the disk. The server then has to have the same backup settings. Only for the latest, not with `at`.
// target: see backupTarget. at: a moment in ms; leave it out for the latest. app: only that app's data.
export async function restoreShed({ target, dataDir, at = Infinity, app = null, quick = false, log = console.log }) {
  const blobs = backupStore(target), t0 = Date.now();
  const when = (ms) => new Date(ms).toISOString().replace('T', ' ').slice(0, 19) + ' UTC';
  if (app) {
    const file = path.join(dataDir, 'apps', app, 'data.db');
    if (fs.existsSync(file)) throw new Error(`${file} already exists. Restore into an empty folder (--data).`);
    const r = await restoreDatabase(blobs, (await catalog(blobs, `apps/${app}/`)).get('apps/' + app), file, at);
    if (!r) throw new Error(`The backup has no data for "${app}" ${at === Infinity ? '' : 'at ' + when(at)}.`.replace(' .', '.'));
    log(`${app}: data as of ${when(r.at)}${r.whole ? '' : ' (part of the log after that is missing)'}, in ${file}`);
    return { apps: 1 };
  }
  const main = path.join(dataDir, 'shed.db');
  if (fs.existsSync(main)) throw new Error(`${dataDir} already has a Shed in it. Restore into an empty folder (--data).`);
  const all = await catalog(blobs);
  // shed.db is put in place last: if this stops half way, the folder doesn't look like a finished Shed.
  const part = path.join(dataDir, 'shed.db-part');
  const r = await restoreDatabase(blobs, all.get('shed'), part, at);
  if (!r) throw new Error('There is no Shed in this backup' + (at === Infinity ? '.' : ` at ${when(at)}.`));
  log(`Accounts, sharing and versions: as of ${when(r.at)}${r.whole ? '' : ' (part of the log after that is missing)'}`);
  const db = new DatabaseSync(part);
  const slugs = db.prepare('SELECT slug FROM apps').all().map((x) => x.slug);
  const counted = new Set(db.prepare('SELECT DISTINCT app_slug AS s FROM record_stats WHERE n > 0').all().map((x) => x.s));
  db.close();
  let done = 0, i = 0; const bad = [];
  await Promise.all(Array.from({ length: 12 }, async () => {
    while (i < slugs.length) {
      const slug = slugs[i++], file = path.join(dataDir, 'apps', slug, 'data.db');
      fs.rmSync(file, { force: true });
      if (quick && at === Infinity) {
        const g = newest(all.get('apps/' + slug));
        if (g) { fs.mkdirSync(path.dirname(file), { recursive: true }); writeNote(file, { gen: g.gen, lenient: true, at: Date.now() }); done++; }
        else if (counted.has(slug)) bad.push(`${slug}: had data, and none is in the backup`);
        continue;
      }
      try {
        const x = await restoreDatabase(blobs, all.get('apps/' + slug), file, at);
        if (x) { done++; if (!x.whole) bad.push(`${slug}: part of its log is missing, so its data is as of ${when(x.at)}`); }
        else if (counted.has(slug)) bad.push(`${slug}: had data, and none is in the backup`);
      } catch (e) { bad.push(`${slug}: ${e.message}`); }
    }
  }));
  fs.renameSync(part, main);
  log(`Apps: ${slugs.length}, ${done} with data. Took ${((Date.now() - t0) / 1000).toFixed(1)} s. Each app's code${quick ? ' and data are' : ' is'} fetched when it's first opened.`);
  for (const b of bad) log('PROBLEM: ' + b);
  return { apps: slugs.length, withData: done, problems: bad };
}
