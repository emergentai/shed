#!/usr/bin/env node
// node:sqlite still prints an ExperimentalWarning on Node 22-24; keep the CLI quiet.
const emit = process.emitWarning;
process.emitWarning = (w, ...rest) => (String(w).includes('SQLite') ? undefined : emit.call(process, w, ...rest));
const { main } = await import('../src/cli.js');
main(process.argv.slice(2)).catch((e) => { console.error(`shed: ${e.message}`); process.exit(1); });
