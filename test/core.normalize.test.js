const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../core.js');

test('normalize fills every collection', () => {
  assert.deepEqual(C.normalizeState(null), {
    recipes: {}, cooks: {}, week: { picks: {} }, shop: { manual: {}, checked: {} },
  });
  const s = C.normalizeState({ recipes: { r1: { title: 'X' } } });
  const r = s.recipes.r1;
  assert.deepEqual(r.methods, {});
  assert.deepEqual(r.cheat, {});
  assert.deepEqual(r.ingredients, {});
  assert.deepEqual(r.steps, {});
  assert.deepEqual(r.source, { url: '', platform: '', creator: '' });
  assert.equal(r.status, 'ready');
  assert.equal(r.servings, 1);
  assert.equal(r.notes, '');
});

test('array collections become maps', () => {
  const s = C.normalizeState({ recipes: { r: { title: 'X', ingredients: [{ name: 'a' }, null, { name: 'b' }] } } });
  assert.deepEqual(Object.keys(s.recipes.r.ingredients), ['0', '2']);
  assert.equal(s.recipes.r.ingredients['2'].name, 'b');
});

test('ingredient defaults', () => {
  const ing = (x) => C.normalizeState({ recipes: { r: { ingredients: { i: x } } } }).recipes.r.ingredients.i;
  assert.deepEqual(ing({ name: 'salt' }), { qty: null, unit: '', name: 'salt', order: 0, fresh: false });
  assert.equal(ing({ name: 'a', qty: '2' }).qty, 2);
  assert.equal(ing({ name: 'a', qty: 'abc' }).qty, null);
});

test('cook defaults', () => {
  const cook = (x) => C.normalizeState({ cooks: { r: { c: x } } }).cooks.r.c;
  assert.deepEqual(cook({ date: '2027-01-05' }).ratings, {});
  assert.equal(cook({ ratings: { eric: { score: '8' } } }).ratings.eric.score, 8);
  assert.equal(cook({ ratings: { eric: { score: 11 } } }).ratings.eric.score, 10);
  assert.equal(cook({ ratings: { eric: { score: 0 } } }).ratings.eric.score, 1);
});

test('orderedList sorts by order', () => {
  assert.deepEqual(C.orderedList({ b: { order: 2 }, a: { order: 1 } }).map((x) => x.id), ['a', 'b']);
});
