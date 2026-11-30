// Batch — in-memory store with demo data (used with ?db=off and in tests). Never touches Firebase.
import { makeApi } from './storeapi.mjs';

function seedData() {
  const t = Date.UTC(2026, 10, 30);
  const ing = (list) => Object.fromEntries(list.map(([qty, unit, name, fresh], i) => ['i' + (i + 1), { qty, unit, name, fresh, order: i + 1 }]));
  const steps = (list) => Object.fromEntries(list.map((text, i) => ['s' + (i + 1), { text, order: i + 1 }]));
  return {
    recipes: {
      demo1: {
        title: 'Honey garlic chicken thighs', status: 'ready', protein: 'chicken', servings: 4,
        source: { url: 'https://www.youtube.com/watch?v=demo', platform: 'youtube', creator: 'Demo Kitchen' },
        methods: { airfryer: true }, cheat: { airfryer: { temp: '400°F', time: '18 min', note: 'flip at 9', order: 0 } },
        ingredients: ing([[2, 'lb', 'boneless skinless chicken thighs', true], [3, 'tbsp', 'honey', false], [3, 'tbsp', 'soy sauce', false], [4, 'clove', 'garlic', true], [null, '', 'salt', false]]),
        steps: steps(['Season the chicken.', 'Air fry 9 min, flip, 9 more.', 'Simmer honey, soy and garlic.', 'Toss and portion.']),
        notes: 'Demo recipe.', addedBy: 'claude', createdAt: t, updatedAt: t + 3,
      },
      demo2: {
        title: 'Sous vide steak bites', status: 'ready', protein: 'beef', servings: 4,
        source: { url: 'https://www.instagram.com/reel/demo', platform: 'instagram', creator: 'demo.cooks' },
        methods: { sousvide: true, airfryer: true },
        cheat: { sousvide: { temp: '131°F', time: '2 h', note: 'medium-rare', order: 0 }, airfryer: { temp: '400°F', time: '4 min', note: 'sear finish', order: 1 } },
        ingredients: ing([[2, 'lb', 'sirloin, cubed', true], [1, 'tbsp', 'olive oil', false], [1, 'tsp', 'garlic powder', false], [200, 'g', 'broccoli florets', true]]),
        steps: steps(['Bag the steak with oil and seasoning.', 'Sous vide 131°F for 2 h.', 'Pat dry, air fry 400°F 4 min.']),
        notes: '', addedBy: 'eric', createdAt: t, updatedAt: t + 2,
      },
      demo3: {
        title: 'Turkey taco bowls', status: 'ready', protein: 'turkey', servings: 5,
        source: { url: '', platform: '', creator: '' },
        methods: { other: true }, cheat: { other: { temp: 'Medium-high', time: '12 min', note: 'stovetop', order: 0 } },
        ingredients: ing([[2, 'lb', 'lean ground turkey', true], [2, 'tbsp', 'taco seasoning', false], [1, 'cup', 'salsa', false], [2, 'cup', 'cooked rice', false], [2, 'clove', 'garlic', true]]),
        steps: steps(['Brown the turkey.', 'Add seasoning and salsa, simmer 5 min.', 'Portion over rice.']),
        notes: '', addedBy: 'vanessa', createdAt: t, updatedAt: t + 1,
      },
      stub1: {
        title: 'Crispy salmon bites', status: 'totry', protein: 'fish', servings: 1,
        source: { url: 'https://www.facebook.com/reel/demo', platform: 'facebook', creator: '' },
        methods: {}, notes: 'Looks easy', addedBy: 'vanessa', createdAt: t + 5, updatedAt: t + 5,
      },
    },
    cooks: {
      demo1: { c1: { date: '2026-11-20', cookedBy: 'eric', change: '', createdAt: t, ratings: { eric: { score: 8, comment: 'Great glaze' }, vanessa: { score: 7, comment: '' } } } },
      demo2: { c1: { date: '2026-11-25', cookedBy: 'eric', change: 'Dropped to 129°F', createdAt: t, ratings: { eric: { score: 9, comment: '' } } } },
    },
    week: { picks: { demo1: { portions: 8, split: true } } },
    shop: { manual: { m1: { name: 'Meal-prep containers', done: false, at: t } } },
  };
}

const clone = (x) => (x === undefined ? undefined : JSON.parse(JSON.stringify(x)));

/** Set `value` at a slash path; null removes and prunes emptied parents (like Firebase). */
function setPath(root, path, value) {
  const parts = path.split('/').filter(Boolean);
  const stack = [];
  let node = root;
  for (let i = 0; i < parts.length - 1; i++) {
    if (node[parts[i]] === null || typeof node[parts[i]] !== 'object') {
      if (value === null) return;
      node[parts[i]] = {};
    }
    stack.push([node, parts[i]]);
    node = node[parts[i]];
  }
  const last = parts[parts.length - 1];
  if (value === null) delete node[last];
  else node[last] = clone(value);
  for (let i = stack.length - 1; i >= 0; i--) {
    const [parent, key] = stack[i];
    if (Object.keys(parent[key]).length === 0) delete parent[key];
  }
}

export async function connect({ onState, onStatus, seed = true, startReady = true } = {}) {
  const C = globalThis.BatchCore;
  const raw = seed ? seedData() : {};
  let ready = false;
  let n = 0;
  const emit = () => { if (onState) onState(C.normalizeState(clone(raw))); };
  const prim = {
    ts: () => Date.now(),
    push: (path, value) => {
      const id = 'f' + Date.now().toString(36) + String(n++).padStart(4, '0');
      setPath(raw, path + '/' + id, value);
      emit();
      return id;
    },
    update: (map) => {
      Object.keys(map).forEach((p) => setPath(raw, p, map[p]));
      emit();
    },
  };
  const store = makeApi(prim, () => ready);
  Object.defineProperty(store, 'ready', { get: () => ready, enumerable: true });
  store._goLive = () => { ready = true; if (onStatus) onStatus('live'); emit(); };
  if (onStatus) onStatus('connecting');
  if (startReady) store._goLive();
  return store;
}
