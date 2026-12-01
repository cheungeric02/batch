// Regression tests for the deferred minors from the final review.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
globalThis.BatchCore = require('../core.js');
const C = globalThis.BatchCore;

const src = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');

test('the service worker only keeps a navigation response as the offline page when it is ok', () => {
  const sw = src('sw.js');
  const nav = sw.slice(sw.indexOf("req.mode === 'navigate'"), sw.indexOf('stale-while-revalidate'));
  assert.match(nav, /res\.ok/);
});

test('activePickCount ignores picks whose recipe is gone', () => {
  const s = C.normalizeState({ recipes: { a: { title: 'A' } }, week: { picks: { a: { portions: 2 }, gone: { portions: 2 } } } });
  assert.equal(C.activePickCount(s), 1);
  assert.equal(C.activePickCount(C.normalizeState(null)), 0);
  assert.doesNotMatch(src('index.html'), /Object\.keys\(state\.week\.picks\)\.length/);
});

test('setPick writes only the fields it was given, so two people editing one pick never clobber each other', async () => {
  const { makeApi } = await import('../storeapi.mjs');
  const calls = [];
  const api = makeApi({ update: (m) => { calls.push(m); return Promise.resolve(); }, push: () => Promise.resolve('k'), ts: () => 0 }, () => true);
  await api.setPick('r', { split: true });
  await api.setPick('r', { portions: 3.4 });
  await api.setPick('r', { portions: 4, split: false });
  assert.deepEqual(calls, [
    { 'week/picks/r/split': true },
    { 'week/picks/r/portions': 3 },
    { 'week/picks/r/portions': 4, 'week/picks/r/split': false },
  ]);
  assert.doesNotMatch(src('index.html'), /portions: cur\.portions, split: cur\.split/);
});

test('"Cook deleted" only shows when the delete actually went through', () => {
  const html = src('index.html');
  assert.doesNotMatch(html, /store\.removeCook\(rid, cid\)\)\.then\(\(\) => toast/);
});

test('writing up a To-try link carries its title, link and note into the editor', () => {
  const stub = { title: 'Crispy wings', status: 'totry', source: { url: 'https://youtu.be/w' }, notes: 'the one with honey' };
  const d = C.draftFromStub('-Ns', stub);
  assert.equal(d.title, 'Crispy wings');
  assert.equal(d.url, 'https://youtu.be/w');
  assert.equal(d.notes, 'the one with honey');
  assert.equal(d.fromStub, '-Ns');
  assert.equal(d.id, 'new');
  assert.match(src('index.html'), /C\.draftFromStub\(/);
});

test('recipeById ignores inherited names and parseHash survives bad escapes', () => {
  const s = C.normalizeState({ recipes: { a: { title: 'A' } } });
  assert.equal(C.recipeById(s, 'a').title, 'A');
  ['constructor', '__proto__', 'toString', 'hasOwnProperty', '', undefined].forEach((id) => assert.equal(C.recipeById(s, id), null, String(id)));
  assert.deepEqual(C.parseHash('#/recipe/%E0%A4%A'), { name: 'recipe', arg: '%E0%A4%A' });
  assert.deepEqual(C.parseHash('#/recipe/a%20b'), { name: 'recipe', arg: 'a b' });
  assert.deepEqual(C.parseHash(''), { name: 'recipes', arg: '' });
  assert.doesNotMatch(src('index.html'), /state\.recipes\[/);
});

test('negative or zero servings already in the data fall back to 1 portion', () => {
  assert.equal(C.basePortions({ servings: -4 }), 1);
  assert.equal(C.basePortions({ servings: 0 }), 1);
  assert.equal(C.basePortions({}), 1);
  assert.equal(C.basePortions({ servings: 6 }), 6);
  assert.match(src('index.html'), /C\.basePortions\(r\)/);
});

test('scripts are fetched network-first so a new index.html never runs against an old cached core.js', () => {
  const sw = src('sw.js');
  const after = sw.slice(sw.indexOf("req.mode === 'navigate'"));
  const scripts = after.slice(after.indexOf('m?js'));
  assert.match(after, /\\.m\?js/);
  assert.match(scripts.slice(0, 400), /fetch\(req, \{ cache: 'reload' \}\)/);
});
