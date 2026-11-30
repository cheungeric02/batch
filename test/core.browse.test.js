const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const C = require('../core.js');

const N = (raw) => C.normalizeState(raw);

test('recipeStats latest per person and count', () => {
  const s = N({
    recipes: { r: { title: 'X' } },
    cooks: { r: {
      c1: { date: '2027-01-05', ratings: { eric: { score: 6 } } },
      c2: { date: '2027-01-12', ratings: { eric: { score: 9 }, vanessa: { score: 7, comment: 'good' } } },
    } },
  });
  const st = C.recipeStats(s, 'r');
  assert.equal(st.cookCount, 2);
  assert.equal(st.lastCooked, '2027-01-12');
  assert.equal(st.latest.eric.score, 9);
  assert.equal(st.latest.vanessa.score, 7);
  assert.equal(st.latest.vanessa.comment, 'good');
  assert.equal(st.latest.vanessa.date, '2027-01-12');
});

test('recipeStats keeps a person\'s older rating when they skipped the newest cook', () => {
  const s = N({ cooks: { r: {
    c1: { date: '2027-01-05', ratings: { vanessa: { score: 4 } } },
    c2: { date: '2027-01-12', ratings: { eric: { score: 9 } } },
  } } });
  assert.equal(C.recipeStats(s, 'r').latest.vanessa.score, 4);
});

test('recipeStats same date breaks tie by createdAt', () => {
  const s = N({ cooks: { r: {
    c1: { date: '2027-01-05', createdAt: 200, ratings: { eric: { score: 3 } } },
    c2: { date: '2027-01-05', createdAt: 100, ratings: { eric: { score: 8 } } },
  } } });
  assert.equal(C.recipeStats(s, 'r').latest.eric.score, 3);
});

test('recipeStats with no cooks', () => {
  const st = C.recipeStats(N({ recipes: { r: { title: 'X' } } }), 'r');
  assert.equal(st.cookCount, 0);
  assert.equal(st.lastCooked, null);
  assert.deepEqual(st.latest, {});
});

test('cheatLines ordered by cheat order', () => {
  const r = N({ recipes: { r: {
    methods: { airfryer: true, sousvide: true },
    cheat: { airfryer: { temp: '400°F', time: '3 min', order: 1 }, sousvide: { temp: '145°F', time: '2 h', order: 0 } },
  } } }).recipes.r;
  const lines = C.cheatLines(r);
  assert.deepEqual(lines.map((l) => l.method), ['sousvide', 'airfryer']);
  assert.equal(lines[0].label, 'Sous vide');
  assert.equal(lines[0].temp, '145°F');
});

test('cheatLines lists methods without a cheat entry', () => {
  const r = N({ recipes: { r: { methods: { other: true } } } }).recipes.r;
  assert.deepEqual(C.cheatLines(r), [{ method: 'other', label: 'Other', temp: '', time: '', note: '' }]);
});

test('filterRecipes by method, protein and search', () => {
  const s = N({ recipes: {
    a: { title: 'Honey Garlic Chicken', methods: { sousvide: true }, protein: 'chicken', updatedAt: 1 },
    b: { title: 'Garlic Steak', methods: { sousvide: true }, protein: 'beef', updatedAt: 2 },
    c: { title: 'Garlic wings', methods: { airfryer: true }, protein: 'chicken', updatedAt: 3 },
    d: { title: 'Garlic stub', status: 'totry', methods: { sousvide: true }, protein: 'chicken' },
  } });
  assert.deepEqual(C.filterRecipes(s, { methods: ['sousvide'], proteins: ['chicken'], q: 'GARLIC' }).map((r) => r.id), ['a']);
  assert.deepEqual(C.filterRecipes(s, {}).map((r) => r.id), ['c', 'b', 'a']);
  assert.deepEqual(C.filterRecipes(s, { methods: ['sousvide', 'airfryer'] }).map((r) => r.id), ['c', 'b', 'a']);
});

test('toTryList hides filled stubs', () => {
  const s = N({ recipes: {
    s1: { status: 'totry', title: 'link 1', createdAt: 1 },
    s2: { status: 'totry', title: 'link 2', createdAt: 2 },
    full: { status: 'ready', title: 'Full', fromStub: 's1' },
  } });
  assert.deepEqual(C.toTryList(s).map((r) => r.id), ['s2']);
});

test('validateRecipe accepts the example and names missing fields', () => {
  const ex = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'tools', 'recipe.example.json'), 'utf8'));
  assert.deepEqual(C.validateRecipe(ex), []);
  const errs = C.validateRecipe({ protein: 'dragon', servings: 0 }).join(' | ');
  ['title', 'method', 'protein', 'ingredient', 'step', 'servings'].forEach((w) => assert.match(errs, new RegExp(w, 'i'), w));
});
