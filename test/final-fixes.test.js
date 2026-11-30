// Regression tests for the final whole-branch review findings.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const C = require('../core.js');
const T = require('../tools/add-recipe.js');

const src = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');

test('lowercase t is a teaspoon, capital T a tablespoon, and they never sum together', () => {
  assert.equal(C.normUnit('t'), 'tsp');
  assert.equal(C.normUnit('T'), 'tbsp');
  const s = C.normalizeState({
    recipes: {
      a: { title: 'A', servings: 1, ingredients: { i0: { name: 'salt', qty: 1, unit: 't', order: 0 } } },
      b: { title: 'B', servings: 1, ingredients: { i0: { name: 'salt', qty: 1, unit: 'tbsp', order: 0 } } },
    },
    week: { picks: { a: { portions: 1 }, b: { portions: 1 } } },
  });
  const salt = C.buildShopList(s).now.filter((l) => l.name.toLowerCase() === 'salt').map((l) => l.qty + ' ' + l.unit).sort();
  assert.deepEqual(salt, ['1 tbsp', '1 tsp']);
});

test('a deploy reloads the page once when the new service worker takes over', () => {
  assert.match(src('index.html'), /controllerchange/);
});

test('readCache returns the last-seen data for a path, or null', () => {
  const store = { 'batch_cache': JSON.stringify({ recipes: { a: { title: 'Saved' } } }), 'batch_cache:batch/zz-test-x': '{"recipes":{}}' };
  const ls = { getItem: (k) => (k in store ? store[k] : null) };
  assert.equal(C.cacheKeyFor('batch/main'), 'batch_cache');
  assert.equal(C.cacheKeyFor('batch/zz-test-x'), 'batch_cache:batch/zz-test-x');
  assert.equal(C.readCache(ls, 'batch/main').recipes.a.title, 'Saved');
  assert.equal(C.readCache({ getItem: () => null }, 'batch/main'), null);
  assert.equal(C.readCache({ getItem: () => '{bad' }, 'batch/main'), null);
  assert.equal(C.readCache({ getItem: () => { throw new Error('blocked'); } }, 'batch/main'), null);
});

test('offline boot falls back to the cached data, and the SW keeps the Firebase SDK for offline', () => {
  const boot = src('index.html').slice(src('index.html').indexOf('async function boot()'));
  assert.match(boot.slice(0, boot.indexOf('function write(')), /readCache\(/);
  assert.match(src('sw.js'), /gstatic\.com/);
});

test('changedFields sends only the top-level fields the editor actually changed', () => {
  const r = { title: 'Wings', protein: 'chicken', servings: 4, notes: 'old', source: { url: 'https://youtu.be/x' },
    methods: { airfryer: true }, cheat: { airfryer: { temp: '400F', time: '20m', order: 0 } },
    ingredients: { a: { name: 'wings', qty: 0.333, unit: 'lb', order: 0 } }, steps: { s: { text: 'Cook', order: 0 } } };
  const base = C.draftToRecipe(C.recipeToDraft(r)).recipe;
  const d = C.recipeToDraft(r);
  d.title = 'Crispy wings';
  const after = C.draftToRecipe(d).recipe;
  assert.deepEqual(C.changedFields(base, after), { title: 'Crispy wings' });
  assert.deepEqual(C.changedFields(base, C.draftToRecipe(C.recipeToDraft(r)).recipe), {});
});

test('the editor saves through changedFields against a snapshot taken when it opened', () => {
  const html = src('index.html');
  assert.match(html, /base: */);
  assert.match(html, /changedFields\(d\.base/);
});

test('add-recipe refuses a flag given without a value instead of falling back to live data', () => {
  assert.throws(() => T.parseArgs(['node', 'x', 'r.json', '--path']), /--path/);
  assert.throws(() => T.parseArgs(['node', 'x', 'r.json', '--stub']), /--stub/);
  assert.throws(() => T.parseArgs(['node', 'x', 'r.json', '--path', '--dry-run']), /--path/);
  assert.deepEqual(T.parseArgs(['node', 'x', 'r.json', '--path', 'batch/zz-test-a', '--dry-run']),
    { path: 'batch/zz-test-a', stubId: undefined, dry: true, stubs: false, file: 'r.json' });
  assert.equal(T.parseArgs(['node', 'x', 'r.json']).path, 'batch/main');
});
