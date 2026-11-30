#!/usr/bin/env node
/*
 * Claude's append-only recipe uploader for Batch.
 *
 *   node tools/add-recipe.js <recipe.json> [--path batch/main] [--stub ID] [--dry-run]
 *   node tools/add-recipe.js --stubs [--path batch/main]
 *
 * It can only ever create a new recipe (one POST) or read the to-try list (GET).
 * It never overwrites, edits or removes anything, and only talks to batch/main or a
 * throwaway batch/zz-test-* path.
 */
const fs = require('node:fs');
const C = require('../core.js');

const DB_URL = 'https://bon-echo-bd946-default-rtdb.firebaseio.com';
const PATH_RE = /^batch\/(main|zz-test-[a-z0-9-]+)$/;

function assertPath(p) {
  if (typeof p !== 'string' || !PATH_RE.test(p)) throw new Error('Refusing path "' + p + '": only batch/main or batch/zz-test-<name> are allowed');
  return p;
}

function buildPayload(json, opts = {}) {
  if (!json || typeof json !== 'object' || Array.isArray(json)) throw new Error('Recipe must be a JSON object');
  const errs = C.validateRecipe(json);
  if (errs.length) throw new Error('Recipe is not valid:\n  - ' + errs.join('\n  - '));
  const p = Object.assign({}, json, {
    status: 'ready',
    addedBy: 'claude',
    createdAt: { '.sv': 'timestamp' },
    updatedAt: { '.sv': 'timestamp' },
  });
  delete p.id;
  if (opts.stubId) p.fromStub = String(opts.stubId);
  else delete p.fromStub;
  return p;
}

async function postRecipe(payload, { path = 'batch/main', fetch = globalThis.fetch } = {}) {
  assertPath(path);
  const res = await fetch(DB_URL + '/' + path + '/recipes.json', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error('Firebase said ' + res.status);
  const body = await res.json();
  if (!body || !body.name) throw new Error('Firebase did not return a new id');
  return body.name;
}

async function listStubs({ path = 'batch/main', fetch = globalThis.fetch } = {}) {
  assertPath(path);
  const res = await fetch(DB_URL + '/' + path + '/recipes.json', { method: 'GET' });
  if (!res.ok) throw new Error('Firebase said ' + res.status);
  const recipes = (await res.json()) || {};
  return C.toTryList(C.normalizeState({ recipes })).map((r) => ({
    id: r.id, title: r.title || '', url: (r.source && r.source.url) || '', note: r.notes || '',
  }));
}

/** Parse CLI args. A flag that needs a value but has none is an error — never a silent fallback to live data. */
function parseArgs(argv) {
  const args = argv.slice(2);
  const flag = (name) => {
    const i = args.indexOf(name);
    if (i < 0) return undefined;
    const v = args[i + 1];
    if (v === undefined || v.startsWith('--')) throw new Error(name + ' needs a value');
    args.splice(i, 2);
    return v;
  };
  const has = (name) => { const i = args.indexOf(name); if (i < 0) return false; args.splice(i, 1); return true; };
  const path = flag('--path') || 'batch/main';
  const stubId = flag('--stub');
  const dry = has('--dry-run');
  const stubs = has('--stubs');
  return { path, stubId, dry, stubs, file: args[0] };
}

async function main(argv) {
  const { path, stubId, dry, stubs, file } = parseArgs(argv);
  assertPath(path);
  if (stubs) {
    const stubs = await listStubs({ path });
    if (!stubs.length) console.log('No links waiting in To try.');
    stubs.forEach((s) => console.log(s.id + '  ' + s.title + '\n    ' + s.url + (s.note ? '\n    ' + s.note : '')));
    return;
  }
  if (!file) throw new Error('Usage: node tools/add-recipe.js <recipe.json> [--path P] [--stub ID] [--dry-run] | --stubs [--path P]');
  const payload = buildPayload(JSON.parse(fs.readFileSync(file, 'utf8')), { stubId });
  if (dry) { console.log('Dry run — would add to ' + path + ':\n' + JSON.stringify(payload, null, 2)); return; }
  const id = await postRecipe(payload, { path });
  console.log('Added "' + payload.title + '" to ' + path + ' as ' + id);
}

module.exports = { DB_URL, assertPath, buildPayload, postRecipe, listStubs, parseArgs };
if (require.main === module) main(process.argv).catch((e) => { console.error(e.message); process.exit(1); });
