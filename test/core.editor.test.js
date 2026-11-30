const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../core.js');

test('parseQty', () => {
  const cases = [['', null], ['  ', null], [null, null], ['2', 2], ['1.5', 1.5], ['1/2', 0.5], ['1 1/2', 1.5], ['½', 0.5], ['1½', 1.5], ['1 ½', 1.5], ['⅓', 1 / 3], [' 3 ', 3], ['0.25', 0.25], [4, 4]];
  cases.forEach(([s, n]) => assert.equal(C.parseQty(s), n, JSON.stringify(s)));
  ['pinch', '1/0', '2 cups', '-1'].forEach((s) => assert.ok(Number.isNaN(C.parseQty(s)), s));
});

test('detectPlatform', () => {
  assert.equal(C.detectPlatform('https://www.youtube.com/watch?v=x'), 'youtube');
  assert.equal(C.detectPlatform('https://youtu.be/x'), 'youtube');
  assert.equal(C.detectPlatform('https://www.instagram.com/reel/abc/'), 'instagram');
  assert.equal(C.detectPlatform('https://www.facebook.com/reel/1'), 'facebook');
  assert.equal(C.detectPlatform('https://fb.watch/x'), 'facebook');
  assert.equal(C.detectPlatform('https://example.com/r'), 'web');
  assert.equal(C.detectPlatform(''), '');
});

const full = () => C.normalizeState({
  recipes: {
    r1: {
      title: 'Steak bites', status: 'ready', source: { url: 'https://youtu.be/x', platform: 'youtube', creator: 'Chef' },
      methods: { sousvide: true, airfryer: true }, protein: 'beef', servings: 4,
      cheat: { sousvide: { temp: '130°F', time: '2 h', note: '', order: 0 }, airfryer: { temp: '400°F', time: '4 min', note: 'sear', order: 1 } },
      ingredients: { a: { qty: 1.5, unit: 'lb', name: 'sirloin', order: 0, fresh: true }, b: { qty: null, unit: '', name: 'salt', order: 1 } },
      steps: { s1: { text: 'Bag it', order: 0 }, s2: { text: 'Sear it', order: 1 } },
      notes: 'good', addedBy: 'eric',
    },
  },
}).recipes.r1;

test('recipeToDraft orders checked methods by cheat order, unchecked after', () => {
  const d = C.recipeToDraft(full());
  assert.deepEqual(d.methods.map((m) => [m.id, m.on]), [['sousvide', true], ['airfryer', true], ['other', false]]);
  assert.equal(d.methods[1].temp, '400°F');
  assert.equal(d.servings, '4');
  assert.deepEqual(d.ingredients[0], { qty: '1 ½', unit: 'lb', name: 'sirloin', fresh: true });
  assert.equal(d.ingredients[1].qty, '');
  assert.deepEqual(d.steps, ['Bag it', 'Sear it']);
  assert.equal(d.url, 'https://youtu.be/x');
});

test('recipeToDraft(null) gives an empty draft with one blank row each', () => {
  const d = C.recipeToDraft(null);
  assert.equal(d.title, '');
  assert.equal(d.methods.length, 3);
  assert.ok(d.methods.every((m) => !m.on));
  assert.equal(d.ingredients.length, 1);
  assert.equal(d.steps.length, 1);
  assert.equal(d.servings, '4');
});

test('draftToRecipe round-trips and drops blank rows', () => {
  const d = C.recipeToDraft(full());
  d.ingredients.push({ qty: '', unit: '', name: '  ', fresh: false });
  d.steps.push('');
  const { recipe, errors } = C.draftToRecipe(d);
  assert.deepEqual(errors, []);
  assert.equal(recipe.title, 'Steak bites');
  assert.deepEqual(recipe.methods, { sousvide: true, airfryer: true });
  assert.deepEqual(recipe.cheat.airfryer, { temp: '400°F', time: '4 min', note: 'sear', order: 1 });
  assert.equal(recipe.cheat.other, undefined);
  assert.equal(Object.keys(recipe.ingredients).length, 2);
  assert.deepEqual(recipe.ingredients.i0, { qty: 1.5, unit: 'lb', name: 'sirloin', fresh: true, order: 0 });
  assert.equal(recipe.ingredients.i1.qty, null);
  assert.deepEqual(recipe.steps, { s0: { text: 'Bag it', order: 0 }, s1: { text: 'Sear it', order: 1 } });
  assert.equal(recipe.servings, 4);
  assert.deepEqual(recipe.source, { url: 'https://youtu.be/x', platform: 'youtube', creator: 'Chef' });
  assert.equal(recipe.status, 'ready');
});

test('draftToRecipe reports bad quantities and validation errors', () => {
  const d = C.recipeToDraft(null);
  d.ingredients = [{ qty: 'pinch', unit: '', name: 'salt', fresh: false }];
  const { errors } = C.draftToRecipe(d);
  assert.ok(errors.some((e) => /title/i.test(e)));
  assert.ok(errors.some((e) => /method/i.test(e)));
  assert.ok(errors.some((e) => /protein/i.test(e)));
  assert.ok(errors.some((e) => /step/i.test(e)));
  assert.ok(errors.some((e) => /pinch/.test(e) && /salt/.test(e)));
});

test('draftToRecipe keeps a non-http source URL out', () => {
  const d = C.recipeToDraft(full());
  d.url = 'javascript:alert(1)';
  const { recipe, errors } = C.draftToRecipe(d);
  assert.equal(recipe.source.url, '');
  assert.ok(errors.some((e) => /link/i.test(e)));
});
