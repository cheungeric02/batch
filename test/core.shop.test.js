const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../core.js');

const ing = (name, qty, unit, fresh, order) => ({ name, qty, unit, fresh: !!fresh, order: order || 0 });
const recipe = (title, servings, ings) => {
  const ingredients = {};
  ings.forEach((x, i) => { ingredients['i' + i] = x; });
  return { title, servings, ingredients };
};
const shop = (recipes, picks, extra) => C.buildShopList(C.normalizeState(Object.assign({ recipes, week: { picks } }, extra || {})));
const find = (lines, name, unit) => lines.filter((l) => l.name.toLowerCase() === name && (unit === undefined || l.unit === unit));

test('formatQty', () => {
  const cases = [[null, ''], [2, '2'], [0.5, '½'], [1.5, '1 ½'], [0.333, '⅓'], [0.67, '⅔'], [0.25, '¼'], [0.75, '¾'], [0.125, '⅛'], [2.4, '2.4'], [12.26, '12.3']];
  cases.forEach(([n, s]) => assert.equal(C.formatQty(n), s, String(n)));
});

test('normUnit', () => {
  const cases = [['Tablespoons', 'tbsp'], ['T', 'tbsp'], ['teaspoon', 'tsp'], ['grams', 'g'], ['lbs', 'lb'], ['Cups', 'cup'], ['oz', 'oz'], ['', ''], [' Clove ', 'clove']];
  cases.forEach(([u, s]) => assert.equal(C.normUnit(u), s, u));
});

test('ingKey normalizes name and unit', () => {
  assert.equal(C.ingKey('  Chicken  Breast ', 'lbs'), C.ingKey('chicken breast', 'lb'));
});

test('fbKey strips forbidden chars', () => {
  const k = C.fbKey('now|st. hubert/1/2 [x] #$');
  ['.', '#', '$', '[', ']', '/'].forEach((ch) => assert.ok(!k.includes(ch), ch));
  assert.notEqual(C.fbKey('a.b'), C.fbKey('a/b'));
});

test('zero servings treated as one', () => {
  assert.equal(C.scaleFactor({ servings: 0 }, 5), 5);
  assert.equal(C.scaleFactor({}, 3), 3);
  assert.equal(C.scaleFactor({ servings: 2 }, 4), 2);
});

test('scales and merges', () => {
  const s = shop(
    {
      a: recipe('A', 2, [ing('chicken breast', 1, 'lb', true), ing('soy sauce', 2, 'tbsp')]),
      b: recipe('B', 4, [ing('Chicken breast', 2, 'lbs', true)]),
    },
    { a: { portions: 4 }, b: { portions: 4 } },
  );
  const ch = find(s.now, 'chicken breast');
  assert.equal(ch.length, 1);
  assert.equal(ch[0].qty, 4);
  assert.equal(ch[0].unit, 'lb');
  assert.deepEqual(ch[0].recipes, ['A', 'B']);
  assert.equal(find(s.now, 'soy sauce')[0].qty, 4);
  assert.deepEqual(s.mid, []);
  assert.equal(s.hasSplit, false);
});

test('different units stay separate', () => {
  const s = shop(
    { a: recipe('A', 1, [ing('chicken breast', 500, 'g')]), b: recipe('B', 1, [ing('chicken breast', 1, 'lb')]) },
    { a: { portions: 1 }, b: { portions: 1 } },
  );
  assert.equal(find(s.now, 'chicken breast').length, 2);
});

test('null qty', () => {
  let s = shop(
    { a: recipe('A', 1, [ing('salt', null, '')]), b: recipe('B', 1, [ing('salt', null, '')]) },
    { a: { portions: 1 }, b: { portions: 1 } },
  );
  let salt = find(s.now, 'salt');
  assert.equal(salt.length, 1);
  assert.equal(salt[0].qty, null);
  assert.deepEqual(salt[0].recipes, ['A', 'B']);
  s = shop(
    { a: recipe('A', 1, [ing('salt', null, 'tsp')]), b: recipe('B', 1, [ing('salt', 1, 'tsp')]) },
    { a: { portions: 1 }, b: { portions: 1 } },
  );
  salt = find(s.now, 'salt');
  assert.equal(salt.length, 1);
  assert.equal(salt[0].qty, 1);
});

test('split halves fresh only', () => {
  const s = shop(
    { a: recipe('A', 5, [ing('chicken', 2, 'lb', true), ing('oil', 1, 'tbsp', false)]) },
    { a: { portions: 10, split: true } },
  );
  assert.equal(find(s.now, 'chicken')[0].qty, 2);
  assert.equal(find(s.now, 'oil')[0].qty, 2);
  assert.equal(s.mid.length, 1);
  assert.equal(find(s.mid, 'chicken')[0].qty, 2);
  assert.equal(s.hasSplit, true);
});

test('checked flags', () => {
  const recipes = { a: recipe('A', 5, [ing('chicken', 2, 'lb', true)]) };
  const picks = { a: { portions: 10, split: true } };
  const first = shop(recipes, picks);
  const key = first.now[0].key;
  assert.notEqual(key, first.mid[0].key);
  const s = shop(recipes, picks, { shop: { checked: { [key]: true } } });
  assert.equal(s.now[0].checked, true);
  assert.equal(s.mid[0].checked, false);
});

test('missing recipe pick ignored', () => {
  const s = shop({}, { ghost: { portions: 3 } });
  assert.deepEqual(s.now, []);
  assert.deepEqual(s.mid, []);
});

test('manual items sorted undone first then by at', () => {
  const s = shop({}, {}, { shop: { manual: { x: { name: 'x', done: true, at: 1 }, y: { name: 'y', at: 5 }, z: { name: 'z', at: 2 } } } });
  assert.deepEqual(s.manual.map((m) => m.id), ['z', 'y', 'x']);
});

test('lines: unchecked first, then by name', () => {
  const recipes = { a: recipe('A', 1, [ing('zucchini', 1, ''), ing('apple', 1, ''), ing('mango', 1, '')]) };
  const picks = { a: { portions: 1 } };
  const k = shop(recipes, picks).now.find((l) => l.name === 'apple').key;
  const s = shop(recipes, picks, { shop: { checked: { [k]: true } } });
  assert.deepEqual(s.now.map((l) => l.name), ['mango', 'zucchini', 'apple']);
});
