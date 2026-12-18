#!/usr/bin/env node
// Bundle-size budget gate.
//
// Why this exists as a hand-rolled script rather than a marketplace action:
// third-party tools like `nextjs-bundle-analysis` parse Next's internal build
// manifest (.next/app-build-manifest.json), which this Next.js version no
// longer produces in that shape — and `next build`'s own stdout no longer
// prints a First Load JS table either. Both were verified empty/missing
// against this exact Next version before writing this. Reading the actual
// files Next ships to the browser (.next/static/chunks/**/*.js) is the one
// thing that can't silently drift out of sync with Next's internals.
//
// This measures total shipped client JS across the whole app (all routes
// combined), not true per-route "first load JS" — Next doesn't expose a
// stable, version-proof way to get that breakdown right now. It's a coarser
// signal, but a real one: a new heavy dependency moves this number.

import { gzipSync } from 'node:zlib';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const CHUNKS_DIR = '.next/static/chunks';
// ~350KB compressed JS is the commonly cited budget for a usable experience
// on a median global device/connection (Alex Russell, "The Performance
// Inequality Gap"). Current measured total here is ~270KB — this leaves
// deliberate headroom for legitimate growth without being toothless.
const BUDGET_BYTES = 350 * 1024;

// Web Worker chunks (the in-browser captioner and transformers.js/ONNX inside it) are
// only fetched by the worker after an explicit "Download model" click, so they don't
// count against the budget, which guards the JS every visitor downloads up front.
// Turbopack hands a worker its chunks through a call of the shape
//   factory("static/chunks/turbopack-worker-<hash>.js", ["static/chunks/a.js", ...])
// which we parse rather than guessing from chunk contents: the page's own eager chunk
// shares small modules with the worker, so a content marker would exempt it too. The
// shared Turbopack runtime chunk is listed there as well but is eager, so it stays counted.
// If a Next/Turbopack upgrade changes this shape nothing is exempted and the budget check
// fails loudly instead of silently passing.
const WORKER_CHUNK_LIST = /static\/chunks\/(turbopack-worker-[\w-]+\.js)",\[([^\]]*)\]/g;
const EAGER_RUNTIME_CHUNK = /^turbopack-(?!worker-)/;

function findLazyChunkNames(texts) {
  const names = new Set();
  for (const text of texts) {
    for (const [, entry, list] of text.matchAll(WORKER_CHUNK_LIST)) {
      names.add(entry);
      for (const [, name] of list.matchAll(/static\/chunks\/([^"]+\.js)/g)) {
        if (!EAGER_RUNTIME_CHUNK.test(name)) names.add(name);
      }
    }
  }
  return names;
}

function walk(dir) {
  let files = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) files = files.concat(walk(full));
    else if (entry.name.endsWith('.js')) files.push(full);
  }
  return files;
}

let files;
try {
  files = walk(CHUNKS_DIR);
} catch (err) {
  console.error(`Could not read ${CHUNKS_DIR} — did you run \`npm run build\` first?`);
  console.error(err.message);
  process.exit(1);
}

if (files.length === 0) {
  console.error(`No .js files found under ${CHUNKS_DIR}.`);
  process.exit(1);
}

const contents = new Map(files.map((file) => [file, readFileSync(file)]));
const lazyNames = findLazyChunkNames(
  [...contents.values()].map((buffer) => buffer.toString('utf8'))
);

const sized = files
  .map((file) => ({
    file,
    gzip: gzipSync(contents.get(file)).length,
    raw: statSync(file).size,
    lazy: lazyNames.has(file.split('/').pop()),
  }))
  .sort((a, b) => b.gzip - a.gzip);

const eager = sized.filter((f) => !f.lazy);
const lazy = sized.filter((f) => f.lazy);
const totalGzip = eager.reduce((sum, f) => sum + f.gzip, 0);
const totalRaw = eager.reduce((sum, f) => sum + f.raw, 0);

const fmtKB = (bytes) => (bytes / 1024).toFixed(1) + ' KB';

console.log(`Client JS bundle — ${files.length} chunk(s) under ${CHUNKS_DIR}\n`);
console.log('Largest chunks:');
for (const { file, gzip, raw } of eager.slice(0, 10)) {
  console.log(`  ${fmtKB(gzip).padStart(9)} gzip  (${fmtKB(raw).padStart(9)} raw)  ${file}`);
}

if (lazy.length > 0) {
  const lazyGzip = lazy.reduce((sum, f) => sum + f.gzip, 0);
  console.log(
    `\nLazy worker chunks (loaded on demand, not counted): ${lazy.length}, ${fmtKB(lazyGzip)} gzip`
  );
  for (const { file, gzip } of lazy) console.log(`  ${fmtKB(gzip).padStart(9)} gzip  ${file}`);
}

const percent = ((totalGzip / BUDGET_BYTES) * 100).toFixed(1);
console.log(`\nTotal:  ${fmtKB(totalGzip)} gzip (${fmtKB(totalRaw)} raw)`);
console.log(`Budget: ${fmtKB(BUDGET_BYTES)} gzip — using ${percent}%`);

if (totalGzip > BUDGET_BYTES) {
  console.error(
    `\n✖ Bundle size ${fmtKB(totalGzip)} exceeds the ${fmtKB(BUDGET_BYTES)} budget by ${fmtKB(totalGzip - BUDGET_BYTES)}.`
  );
  process.exit(1);
}

console.log(`\n✓ Within budget (${fmtKB(BUDGET_BYTES - totalGzip)} to spare).`);
