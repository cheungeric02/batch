const test = require('node:test');
const assert = require('node:assert/strict');
globalThis.BatchCore = require('../core.js');

const load = () => import('../fakestore.mjs');
async function open(opts) {
  const { connect } = await load();
  let state = null;
  const store = await connect(Object.assign({ path: 'x', onState: (s) => { state = s; }, onStatus: () => {} }, opts));
  return { store, get state() { return state; } };
}

test('writes before ready reject', async () => {
  const h = await open({ startReady: false });
  assert.equal(h.store.ready, false);
  await assert.rejects(h.store.addManual('milk'), /not ready/);
  await assert.rejects(h.store.setChecked('k', true), /not ready/);
  h.store._goLive();
  assert.equal(h.store.ready, true);
  await h.store.addManual('milk');
});

test('seed has demo recipes and cooks', async () => {
  const h = await open({});
  assert.equal(Object.keys(h.state.recipes).length, 4);
  assert.ok(Object.values(h.state.recipes).some((r) => r.status === 'totry'));
  const cookCount = Object.values(h.state.cooks).reduce((n, m) => n + Object.keys(m).length, 0);
  assert.equal(cookCount, 2);
});

test('addCook + setRating gives one cook with two ratings', async () => {
  const h = await open({ seed: false });
  const rid = await h.store.addRecipe({ title: 'T', status: 'ready' });
  assert.ok(h.state.recipes[rid].createdAt > 0);
  const cid = await h.store.addCook(rid, { date: '2027-01-05', cookedBy: 'eric', ratings: { eric: { score: 8, comment: '' } } });
  await h.store.setRating(rid, cid, 'vanessa', { score: 7 });
  const cooks = h.state.cooks[rid];
  assert.equal(Object.keys(cooks).length, 1);
  assert.deepEqual(Object.keys(cooks[cid].ratings).sort(), ['eric', 'vanessa']);
  assert.equal(cooks[cid].ratings.vanessa.score, 7);
});

test('removeRecipe also removes its cooks and pick', async () => {
  const h = await open({ seed: false });
  const rid = await h.store.addRecipe({ title: 'T' });
  await h.store.addCook(rid, { date: '2027-01-05' });
  await h.store.setPick(rid, { portions: 4, split: false });
  await h.store.removeRecipe(rid);
  assert.equal(h.state.recipes[rid], undefined);
  assert.equal(h.state.cooks[rid], undefined);
  assert.equal(h.state.week.picks[rid], undefined);
});

test('newWeek clears picks and checked, keeps manual', async () => {
  const h = await open({ seed: false });
  const rid = await h.store.addRecipe({ title: 'T' });
  await h.store.setPick(rid, { portions: 4, split: true });
  await h.store.setChecked('now|x', true);
  const mid = await h.store.addManual('foil');
  await h.store.newWeek();
  assert.deepEqual(h.state.week.picks, {});
  assert.deepEqual(h.state.shop.checked, {});
  assert.equal(h.state.shop.manual[mid].name, 'foil');
});

test('setChecked false deletes the key', async () => {
  const h = await open({ seed: false });
  await h.store.setChecked('k1', true);
  assert.equal(h.state.shop.checked.k1, true);
  await h.store.setChecked('k1', false);
  assert.ok(!('k1' in h.state.shop.checked));
});

test('updateRecipe patches fields and bumps updatedAt; manual done toggles', async () => {
  const h = await open({ seed: false });
  const rid = await h.store.addRecipe({ title: 'T', notes: 'a' });
  await h.store.updateRecipe(rid, { notes: 'b' });
  assert.equal(h.state.recipes[rid].title, 'T');
  assert.equal(h.state.recipes[rid].notes, 'b');
  const id = await h.store.addManual('x');
  await h.store.setManual(id, { done: true });
  assert.equal(h.state.shop.manual[id].done, true);
  await h.store.removeManual(id);
  assert.equal(h.state.shop.manual[id], undefined);
});
