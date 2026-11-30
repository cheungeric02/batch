const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const T = require('../tools/add-recipe.js');

const example = () => JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'tools', 'recipe.example.json'), 'utf8'));
const recorder = (body) => {
  const calls = [];
  const fetch = async (url, opts = {}) => { calls.push({ url, method: opts.method || 'GET', body: opts.body }); return { ok: true, status: 200, json: async () => body }; };
  return { calls, fetch };
};

test('postRecipe makes exactly one POST to <path>/recipes.json and returns the new id', async () => {
  const r = recorder({ name: '-Nabc' });
  const id = await T.postRecipe(T.buildPayload(example()), { path: 'batch/zz-test-a', fetch: r.fetch });
  assert.equal(id, '-Nabc');
  assert.equal(r.calls.length, 1);
  assert.equal(r.calls[0].method, 'POST');
  assert.ok(r.calls[0].url.endsWith('/batch/zz-test-a/recipes.json'), r.calls[0].url);
  assert.equal(JSON.parse(r.calls[0].body).title, example().title);
});

test('the uploader source never mentions an overwriting or deleting HTTP verb', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'tools', 'add-recipe.js'), 'utf8');
  ['PUT', 'PATCH', 'DELETE'].forEach((v) => assert.ok(!src.includes(v), v));
});

test('assertPath allows only batch/main and batch/zz-test-*', () => {
  assert.doesNotThrow(() => T.assertPath('batch/main'));
  assert.doesNotThrow(() => T.assertPath('batch/zz-test-20261130'));
  ['batch/other', 'batch', 'batch/main/recipes', 'batch/zz-test-A', 'batch/zz-test-', 'other/main', '../batch/main', ''].forEach((p) =>
    assert.throws(() => T.assertPath(p), /path/i, p));
});

test('postRecipe refuses a disallowed path before any request', async () => {
  const r = recorder({ name: 'x' });
  await assert.rejects(T.postRecipe(T.buildPayload(example()), { path: 'batch/other', fetch: r.fetch }), /path/i);
  assert.equal(r.calls.length, 0);
});

test('buildPayload marks it ready, by Claude, with server timestamps and optional fromStub', () => {
  const j = example();
  j.status = 'totry';
  j.addedBy = 'eric';
  const p = T.buildPayload(j, { stubId: '-Nstub' });
  assert.equal(p.status, 'ready');
  assert.equal(p.addedBy, 'claude');
  assert.deepEqual(p.createdAt, { '.sv': 'timestamp' });
  assert.deepEqual(p.updatedAt, { '.sv': 'timestamp' });
  assert.equal(p.fromStub, '-Nstub');
  assert.equal(T.buildPayload(example()).fromStub, undefined);
});

test('buildPayload throws listing every validation error', () => {
  assert.throws(() => T.buildPayload({ title: '' }), (e) => /title/i.test(e.message) && /protein/i.test(e.message) && /step/i.test(e.message));
});

test('listStubs only GETs and returns to-try stubs not yet written up', async () => {
  const r = recorder({
    a: { title: 'Saved', status: 'totry', source: { url: 'https://youtu.be/a' }, notes: 'n', createdAt: 2 },
    b: { title: 'Done', status: 'totry', source: { url: 'https://youtu.be/b' }, createdAt: 1 },
    c: { title: 'Real', status: 'ready', fromStub: 'b', methods: { airfryer: true }, protein: 'beef', servings: 2, createdAt: 3 },
  });
  const stubs = await T.listStubs({ path: 'batch/zz-test-a', fetch: r.fetch });
  assert.deepEqual(stubs, [{ id: 'a', title: 'Saved', url: 'https://youtu.be/a', note: 'n' }]);
  assert.equal(r.calls.length, 1);
  assert.equal(r.calls[0].method, 'GET');
  assert.ok(r.calls[0].url.endsWith('/batch/zz-test-a/recipes.json'));
});
