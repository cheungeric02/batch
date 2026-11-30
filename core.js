/* Batch — pure logic (no DOM, no Firebase). Runs in the browser (window.BatchCore) and Node (module.exports). */
(function () {
  'use strict';

  const PEOPLE = [
    { id: 'eric', label: 'Eric' },
    { id: 'vanessa', label: 'Vanessa' },
  ];
  const METHODS = [
    { id: 'airfryer', label: 'Air fryer' },
    { id: 'sousvide', label: 'Sous vide' },
    { id: 'other', label: 'Other' },
  ];
  const PROTEINS = [
    { id: 'chicken', label: 'Chicken' },
    { id: 'turkey', label: 'Turkey' },
    { id: 'beef', label: 'Beef' },
    { id: 'pork', label: 'Pork' },
    { id: 'fish', label: 'Fish & seafood' },
    { id: 'eggs', label: 'Eggs' },
    { id: 'plant', label: 'Tofu & plant' },
    { id: 'other', label: 'Other' },
  ];

  const isObj = (x) => x !== null && typeof x === 'object';
  const str = (x) => (x === undefined || x === null ? '' : String(x));
  const num = (x, dflt) => {
    if (x === '' || x === null || x === undefined) return dflt;
    const n = Number(x);
    return Number.isFinite(n) ? n : dflt;
  };

  /** Turn an array / object / junk into a keyed map of non-null entries. */
  function asMap(x) {
    const out = {};
    if (Array.isArray(x)) x.forEach((v, i) => { if (v !== null && v !== undefined) out[String(i)] = v; });
    else if (isObj(x)) Object.keys(x).forEach((k) => { if (x[k] !== null && x[k] !== undefined) out[k] = x[k]; });
    return out;
  }
  function mapOf(x, fn) {
    const m = asMap(x);
    const out = {};
    Object.keys(m).forEach((k) => { out[k] = fn(m[k], k); });
    return out;
  }

  function clampScore(s) {
    const n = Math.round(num(s, 0));
    return Math.min(10, Math.max(1, n));
  }

  function normIngredient(i) {
    i = isObj(i) ? i : {};
    return { qty: num(i.qty, null), unit: str(i.unit), name: str(i.name), order: num(i.order, 0), fresh: !!i.fresh };
  }
  function normRecipe(r) {
    r = isObj(r) ? r : {};
    const src = isObj(r.source) ? r.source : {};
    const out = {
      title: str(r.title),
      status: r.status === 'totry' ? 'totry' : 'ready',
      source: { url: str(src.url), platform: str(src.platform), creator: str(src.creator) },
      methods: {},
      protein: str(r.protein),
      servings: num(r.servings, 1),
      cheat: mapOf(r.cheat, (c) => {
        c = isObj(c) ? c : {};
        return { temp: str(c.temp), time: str(c.time), note: str(c.note), order: num(c.order, 0) };
      }),
      ingredients: mapOf(r.ingredients, normIngredient),
      steps: mapOf(r.steps, (s) => (isObj(s) ? { text: str(s.text), order: num(s.order, 0) } : { text: str(s), order: 0 })),
      notes: str(r.notes),
      addedBy: str(r.addedBy),
      createdAt: num(r.createdAt, 0),
      updatedAt: num(r.updatedAt, 0),
    };
    Object.keys(asMap(r.methods)).forEach((m) => { if (r.methods[m]) out.methods[m] = true; });
    if (r.fromStub) out.fromStub = str(r.fromStub);
    return out;
  }
  function normCook(c) {
    c = isObj(c) ? c : {};
    return {
      date: str(c.date),
      cookedBy: str(c.cookedBy),
      change: str(c.change),
      ratings: mapOf(c.ratings, (r) => {
        r = isObj(r) ? r : {};
        return { score: clampScore(r.score), comment: str(r.comment) };
      }),
      createdAt: num(c.createdAt, 0),
    };
  }

  /** Re-hydrate state read from Firebase / cache. Firebase drops empty collections and may return arrays. */
  function normalizeState(raw) {
    raw = isObj(raw) ? raw : {};
    const week = isObj(raw.week) ? raw.week : {};
    const shop = isObj(raw.shop) ? raw.shop : {};
    const checked = {};
    Object.keys(asMap(shop.checked)).forEach((k) => { if (shop.checked[k]) checked[k] = true; });
    return {
      recipes: mapOf(raw.recipes, normRecipe),
      cooks: mapOf(raw.cooks, (byCook) => mapOf(byCook, normCook)),
      week: {
        picks: mapOf(week.picks, (p) => {
          p = isObj(p) ? p : {};
          return { portions: Math.max(1, Math.round(num(p.portions, 1))), split: !!p.split };
        }),
      },
      shop: {
        manual: mapOf(shop.manual, (m) => {
          m = isObj(m) ? m : {};
          return { name: str(m.name), done: !!m.done, at: num(m.at, 0) };
        }),
        checked,
      },
    };
  }

  /** Map → array of {id, ...value}, sorted by `order` then id. */
  function orderedList(map) {
    const m = asMap(map);
    return Object.keys(m)
      .map((id) => Object.assign({ id }, m[id]))
      .sort((a, b) => num(a.order, 0) - num(b.order, 0) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  }

  const api = { PEOPLE, METHODS, PROTEINS, normalizeState, orderedList, clampScore, asMap };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else window.BatchCore = api;
})();
