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

  /* ---------- scaling, units, shopping list ---------- */

  /** Multiplier for a recipe made at `portions`. Missing / zero / negative servings count as 1. */
  function scaleFactor(recipe, portions) {
    const base = num(recipe && recipe.servings, 1);
    const p = num(portions, 1);
    return p / (base > 0 ? base : 1);
  }

  const FRACS = [
    [1, 2, '½'], [1, 3, '⅓'], [2, 3, '⅔'], [1, 4, '¼'], [3, 4, '¾'],
    [1, 8, '⅛'], [3, 8, '⅜'], [5, 8, '⅝'], [7, 8, '⅞'],
  ];
  /** Friendly quantity: fraction glyphs for small amounts (< 10), else one decimal. */
  function formatQty(n) {
    if (n === null || n === undefined || !Number.isFinite(Number(n))) return '';
    n = Number(n);
    if (n < 0) return '-' + formatQty(-n);
    let whole = Math.floor(n);
    let frac = n - whole;
    if (frac > 0.98) { whole += 1; frac = 0; }
    if (frac < 0.02) return String(whole);
    if (n < 10) {
      let best = null;
      FRACS.forEach(([a, b, g]) => {
        const d = Math.abs(frac - a / b);
        if (d <= 0.02 && (!best || d < best.d)) best = { d, g };
      });
      if (best) return whole ? whole + ' ' + best.g : best.g;
    }
    return String(Math.round(n * 10) / 10);
  }

  const UNIT_ALIASES = {
    tbsp: ['tbsp', 'tbs', 'tbl', 'tablespoon', 'tablespoons'],
    tsp: ['tsp', 'teaspoon', 'teaspoons', 't'], // lowercase t = teaspoon; capital T handled below
    g: ['g', 'gram', 'grams', 'gr'],
    kg: ['kg', 'kilogram', 'kilograms', 'kilo', 'kilos'],
    lb: ['lb', 'lbs', 'pound', 'pounds'],
    oz: ['oz', 'ounce', 'ounces'],
    cup: ['cup', 'cups', 'c'],
    ml: ['ml', 'millilitre', 'milliliter', 'millilitres', 'milliliters'],
    l: ['l', 'litre', 'liter', 'litres', 'liters'],
  };
  const UNIT_MAP = {};
  Object.keys(UNIT_ALIASES).forEach((u) => UNIT_ALIASES[u].forEach((a) => { UNIT_MAP[a] = u; }));
  function normUnit(u) {
    const raw = str(u).trim();
    if (raw === 'T') return 'tbsp'; // capital T is the classic tablespoon abbreviation
    const low = raw.toLowerCase().replace(/\.$/, '');
    return UNIT_MAP[low] || low;
  }
  const normName = (s) => str(s).trim().replace(/\s+/g, ' ');
  function ingKey(name, unit) {
    return normName(name).toLowerCase() + '|' + normUnit(unit);
  }
  /** Safe, collision-free Firebase key: forbidden chars (and `_` itself) become `_<hex>`. */
  function fbKey(s) {
    return str(s).replace(/[.#$[\]/_%\u0000-\u001f\u007f]/g, (ch) => '_' + ch.charCodeAt(0).toString(16).padStart(2, '0'));
  }

  function buildShopList(state) {
    const st = state || {};
    const recipes = st.recipes || {};
    const picks = (st.week && st.week.picks) || {};
    const checked = (st.shop && st.shop.checked) || {};
    const lines = { now: {}, mid: {} };
    let hasSplit = false;

    const add = (half, i, qty, title) => {
      const ik = ingKey(i.name, i.unit);
      const key = fbKey(half + '|' + ik);
      let line = lines[half][key];
      if (!line) line = lines[half][key] = { key, name: normName(i.name), unit: normUnit(i.unit), qty: null, recipes: [], checked: !!checked[key] };
      if (qty !== null) line.qty = (line.qty === null ? 0 : line.qty) + qty;
      if (line.recipes.indexOf(title) < 0) line.recipes.push(title);
    };

    Object.keys(picks).sort().forEach((rid) => {
      const r = recipes[rid];
      if (!r) return;
      const pick = picks[rid] || {};
      const f = scaleFactor(r, pick.portions);
      const split = !!pick.split;
      if (split) hasSplit = true;
      const title = r.title || 'Untitled';
      orderedList(r.ingredients).forEach((i) => {
        if (!normName(i.name)) return;
        const q = i.qty === null || i.qty === undefined ? null : i.qty * f;
        if (split && i.fresh) {
          const half = q === null ? null : q / 2;
          add('now', i, half, title);
          add('mid', i, half, title);
        } else {
          add('now', i, q, title);
        }
      });
    });

    const sortLines = (m) => Object.keys(m).map((k) => m[k])
      .sort((a, b) => (a.checked - b.checked) || a.name.toLowerCase().localeCompare(b.name.toLowerCase()) || a.unit.localeCompare(b.unit));
    const manualMap = (st.shop && st.shop.manual) || {};
    const manual = Object.keys(manualMap)
      .map((id) => ({ id, name: manualMap[id].name, done: !!manualMap[id].done, at: num(manualMap[id].at, 0) }))
      .sort((a, b) => (a.done - b.done) || (a.at - b.at) || (a.id < b.id ? -1 : 1));

    return { now: sortLines(lines.now), mid: sortLines(lines.mid), manual, hasSplit };
  }

  /* ---------- browsing ---------- */

  /** Cooks for a recipe, newest first (date desc, then createdAt desc). */
  function cookList(state, recipeId) {
    const m = (state && state.cooks && state.cooks[recipeId]) || {};
    return Object.keys(m).map((id) => Object.assign({ id }, m[id]))
      .sort((a, b) => (str(b.date) > str(a.date) ? 1 : str(b.date) < str(a.date) ? -1 : 0) || num(b.createdAt, 0) - num(a.createdAt, 0));
  }

  function recipeStats(state, recipeId) {
    const cooks = cookList(state, recipeId);
    const latest = {};
    cooks.forEach((c) => {
      const ratings = c.ratings || {};
      Object.keys(ratings).forEach((p) => {
        if (!latest[p]) latest[p] = { score: ratings[p].score, comment: str(ratings[p].comment), date: str(c.date) };
      });
    });
    return { cookCount: cooks.length, lastCooked: cooks.length ? str(cooks[0].date) || null : null, latest };
  }

  function cheatLines(recipe) {
    const r = recipe || {};
    const methods = r.methods || {};
    const cheat = r.cheat || {};
    const idx = (m) => { const i = METHODS.findIndex((x) => x.id === m); return i < 0 ? 99 : i; };
    return Object.keys(methods).filter((m) => methods[m])
      .sort((a, b) => num(cheat[a] && cheat[a].order, idx(a)) - num(cheat[b] && cheat[b].order, idx(b)) || idx(a) - idx(b))
      .map((m) => {
        const c = cheat[m] || {};
        const meta = METHODS.find((x) => x.id === m);
        return { method: m, label: meta ? meta.label : m, temp: str(c.temp), time: str(c.time), note: str(c.note) };
      });
  }

  const withIds = (map) => Object.keys(map || {}).map((id) => Object.assign({ id }, map[id]));

  function filterRecipes(state, f) {
    f = f || {};
    const ms = f.methods || [];
    const ps = f.proteins || [];
    const q = str(f.q).trim().toLowerCase();
    return withIds(state && state.recipes)
      .filter((r) => r.status === 'ready')
      .filter((r) => !ms.length || ms.some((m) => r.methods && r.methods[m]))
      .filter((r) => !ps.length || ps.indexOf(r.protein) >= 0)
      .filter((r) => !q || str(r.title).toLowerCase().indexOf(q) >= 0)
      .sort((a, b) => num(b.updatedAt, 0) - num(a.updatedAt, 0) || (a.id < b.id ? -1 : 1));
  }

  function toTryList(state) {
    const all = withIds(state && state.recipes);
    const filled = {};
    all.forEach((r) => { if (r.fromStub) filled[r.fromStub] = true; });
    return all.filter((r) => r.status === 'totry' && !filled[r.id])
      .sort((a, b) => num(b.createdAt, 0) - num(a.createdAt, 0) || (a.id < b.id ? -1 : 1));
  }

  /** Human-readable problems with a full recipe (raw or normalized). Empty array = OK. */
  function validateRecipe(r) {
    const errs = [];
    r = isObj(r) ? r : {};
    if (!str(r.title).trim()) errs.push('Missing title');
    const methods = asMap(r.methods);
    if (!Object.keys(methods).some((m) => methods[m] && METHODS.some((x) => x.id === m))) errs.push('Pick at least one method (air fryer, sous vide, other)');
    if (!PROTEINS.some((p) => p.id === r.protein)) errs.push('Protein must be one of: ' + PROTEINS.map((p) => p.id).join(', '));
    const ings = asMap(r.ingredients);
    if (!Object.keys(ings).some((k) => isObj(ings[k]) && str(ings[k].name).trim())) errs.push('Add at least one ingredient');
    const steps = asMap(r.steps);
    if (!Object.keys(steps).some((k) => str(isObj(steps[k]) ? steps[k].text : steps[k]).trim())) errs.push('Add at least one step');
    const sv = Number(r.servings);
    if (!(Number.isFinite(sv) && sv > 0)) errs.push('Servings must be a positive number');
    return errs;
  }

  /* ---------- editor ---------- */
  const GLYPHS = {};
  FRACS.forEach(([a, b, g]) => { GLYPHS[g] = a / b; });
  /** Typed quantity → number. Blank → null; '1 1/2', '1½', '0.5' ok; anything else → NaN. */
  function parseQty(s) {
    if (typeof s === 'number') return Number.isFinite(s) && s >= 0 ? s : NaN;
    s = str(s).trim();
    if (!s) return null;
    s = s.replace(/([0-9])\s*([½⅓⅔¼¾⅛⅜⅝⅞])/, '$1 $2');
    let m = s.match(/^(\d+(?:\.\d+)?)$/);
    if (m) return Number(m[1]);
    m = s.match(/^(?:(\d+)\s+)?(?:(\d+)\/(\d+)|([½⅓⅔¼¾⅛⅜⅝⅞]))$/);
    if (!m) return NaN;
    const whole = m[1] ? Number(m[1]) : 0;
    if (m[4]) return whole + GLYPHS[m[4]];
    const den = Number(m[3]);
    return den ? whole + Number(m[2]) / den : NaN;
  }
  function detectPlatform(url) {
    const u = str(url).trim().toLowerCase();
    if (!u) return '';
    if (/(^|\/\/|\.)(youtube\.com|youtu\.be)\b/.test(u)) return 'youtube';
    if (/(^|\/\/|\.)instagram\.com\b/.test(u)) return 'instagram';
    if (/(^|\/\/|\.)(facebook\.com|fb\.watch)\b/.test(u)) return 'facebook';
    if (/(^|\/\/|\.)tiktok\.com\b/.test(u)) return 'tiktok';
    return 'web';
  }
  /** Recipe (normalized) → plain editable form state. null → a blank new-recipe form. */
  function recipeToDraft(r) {
    r = isObj(r) ? r : {};
    const cheat = asMap(r.cheat);
    const on = asMap(r.methods);
    const methods = METHODS.map((m, i) => {
      const c = isObj(cheat[m.id]) ? cheat[m.id] : {};
      return { id: m.id, on: !!on[m.id], temp: str(c.temp), time: str(c.time), note: str(c.note), _o: on[m.id] ? num(c.order, 0) : 100 + i };
    }).sort((a, b) => a._o - b._o).map((m) => { delete m._o; return m; });
    const ings = orderedList(r.ingredients).map((i) => ({ qty: formatQty(i.qty), unit: str(i.unit), name: str(i.name), fresh: !!i.fresh }));
    const steps = orderedList(r.steps).map((s) => str(s.text));
    const src = isObj(r.source) ? r.source : {};
    return {
      title: str(r.title), url: str(src.url), creator: str(src.creator),
      protein: str(r.protein), servings: r.servings ? String(r.servings) : '4', methods,
      ingredients: ings.length ? ings : [{ qty: '', unit: '', name: '', fresh: false }],
      steps: steps.length ? steps : [''],
      notes: str(r.notes),
    };
  }
  /** Form state → recipe fields to save, plus every problem that blocks saving. */
  function draftToRecipe(d) {
    d = isObj(d) ? d : {};
    const errors = [];
    const methods = {};
    const cheat = {};
    (Array.isArray(d.methods) ? d.methods : []).filter((m) => m && m.on && METHODS.some((x) => x.id === m.id)).forEach((m, i) => {
      methods[m.id] = true;
      cheat[m.id] = { temp: str(m.temp).trim(), time: str(m.time).trim(), note: str(m.note).trim(), order: i };
    });
    const ingredients = {};
    let n = 0;
    (Array.isArray(d.ingredients) ? d.ingredients : []).forEach((i) => {
      const name = str(i && i.name).trim();
      if (!name) return;
      const q = parseQty(i.qty);
      if (Number.isNaN(q)) errors.push('Quantity "' + str(i.qty).trim() + '" for ' + name + ' isn\'t a number (try 1, 1.5 or 1 1/2)');
      ingredients['i' + n] = { qty: Number.isNaN(q) ? null : q, unit: str(i.unit).trim(), name, fresh: !!i.fresh, order: n };
      n += 1;
    });
    const steps = {};
    (Array.isArray(d.steps) ? d.steps : []).map((s) => str(s).trim()).filter(Boolean).forEach((text, i) => { steps['s' + i] = { text, order: i }; });
    let url = str(d.url).trim();
    if (url && !/^https?:\/\//i.test(url)) { errors.push('The source link must start with http:// or https://'); url = ''; }
    const recipe = {
      title: str(d.title).trim(), status: 'ready',
      source: { url, platform: detectPlatform(url), creator: str(d.creator).trim() },
      methods, cheat, protein: str(d.protein), servings: Number(d.servings),
      ingredients, steps, notes: str(d.notes).trim(),
    };
    return { recipe, errors: validateRecipe(recipe).concat(errors) };
  }

  /** localStorage key holding the last-seen data for a path (batch/main keeps the plain key). */
  const cacheKeyFor = (path) => (path === 'batch/main' ? 'batch_cache' : 'batch_cache:' + path);
  /** Last-seen data for a path, normalized; null when missing, corrupt or storage is blocked. */
  function readCache(storage, path) {
    try {
      const raw = storage.getItem(cacheKeyFor(path));
      return raw ? normalizeState(JSON.parse(raw)) : null;
    } catch (e) { return null; }
  }
  /** Top-level fields of `after` that differ from `before` (deep compare) — what an edit actually changed. */
  function changedFields(before, after) {
    before = isObj(before) ? before : {};
    const out = {};
    Object.keys(after || {}).forEach((k) => { if (JSON.stringify(before[k]) !== JSON.stringify(after[k])) out[k] = after[k]; });
    return out;
  }

  /** A recipe by id, only if it really is one (ignores inherited names like "constructor"). */
  function recipeById(state, id) {
    const rs = state && state.recipes;
    return typeof id === 'string' && id && rs && Object.prototype.hasOwnProperty.call(rs, id) ? rs[id] : null;
  }
  /** How many weekly picks still point at a recipe that exists. */
  function activePickCount(state) {
    const picks = (state && state.week && state.week.picks) || {};
    return Object.keys(picks).filter((rid) => recipeById(state, rid)).length;
  }
  /** A recipe's own portion count — 1 when servings are missing, zero or negative. */
  function basePortions(r) {
    const s = num(r && r.servings, 1);
    return s > 0 ? s : 1;
  }
  /** "#/name/arg" → { name, arg }; a malformed % escape is kept as typed instead of throwing. */
  function parseHash(hash) {
    const h = str(hash).replace(/^#\/?/, '');
    const [name, ...rest] = h.split('/');
    const dec = (x) => { try { return decodeURIComponent(x); } catch (e) { return x; } };
    return { name: name || 'recipes', arg: rest.map(dec).join('/') };
  }
  /** A new-recipe editor draft started from a saved To-try link: keeps its title, link and note. */
  function draftFromStub(id, stub) {
    const s = isObj(stub) ? stub : {};
    const src = isObj(s.source) ? s.source : {};
    return Object.assign(recipeToDraft(null), {
      id: 'new', tried: false, dirty: false, base: null, fromStub: String(id),
      title: str(s.title), url: str(src.url), notes: str(s.notes),
    });
  }

  /** The prompt to paste once into a recipe chat so it answers "Bento card" with a card parseCard can read. */
  const CARD_PROMPT = [
    'When I say "Bento card", give me the recipe in exactly this plain-text format, in one code block,',
    'and nothing else in the block. Rules:',
    '- Protein: exactly one of chicken, turkey, beef, pork, fish, eggs, plant, other.',
    '- Method: one or more of air fryer, sous vide, other (comma-separated).',
    '- Servings: a number = how many lunch portions the recipe as written makes.',
    '- Cheat sheet: one line per method, "temp · time · short tip". Use °F. Skip a method with no settings.',
    '- Ingredients: one per line as  qty | unit | name | fresh',
    '  - qty: a number, fraction (1/2) or mixed (1 1/2); leave blank for "to taste".',
    '  - unit: lb, oz, g, kg, cup, tbsp, tsp, ml, l, clove, can, or blank for a count (2 | | eggs).',
    '  - write "fresh" in the 4th column for perishables (raw meat, fish, produce, herbs, dairy);',
    '    leave it off for pantry items (sauces, spices, oils, rice, canned).',
    '  - put prep in the name: "garlic, minced".',
    '- Steps: short numbered steps, one action each, include temps and doneness (e.g. 165°F inside).',
    '- Source: the original link if there is one, otherwise "none". Creator is optional.',
    '- Notes: optional, one or two lines (storage, swaps, macros).',
    '',
    '=== BENTO RECIPE ===',
    'Title:',
    'Protein:',
    'Method:',
    'Servings:',
    'Source:',
    'Creator:',
    '',
    'Cheat sheet:',
    '- Air fryer: ',
    '- Sous vide: ',
    '',
    'Ingredients:',
    '- qty | unit | name | fresh',
    '',
    'Steps:',
    '1. ',
    '',
    'Notes:',
    '=== END ===',
  ].join('\n');

  const lc = (s) => str(s).trim().toLowerCase();
  function methodId(word) {
    const w = lc(word).replace(/[\s_-]+/g, '');
    if (/^air(fry|fryer|fried)?$/.test(w) || w === 'airfryer') return 'airfryer';
    if (/^sousvide$/.test(w)) return 'sousvide';
    if (w === 'other') return 'other';
    return null;
  }
  function proteinId(word) {
    const w = lc(word);
    if (!w) return '';
    const hit = PROTEINS.find((p) => p.id === w || lc(p.label) === w);
    if (hit) return hit.id;
    if (/^(fish|seafood|salmon|shrimp|tuna|cod)/.test(w)) return 'fish';
    if (/^(tofu|plant|vegan|vegetarian|tempeh|bean)/.test(w)) return 'plant';
    if (/^egg/.test(w)) return 'eggs';
    return null;
  }
  /**
   * A pasted "Bento card" (see CARD_PROMPT) → a new-recipe editor draft, plus problems worth telling the person.
   * Forgiving: code fences, chatter around the card, the old "BATCH RECIPE" marker, or no markers at all.
   */
  function parseCard(text) {
    const draft = Object.assign(recipeToDraft(null), { id: 'new', tried: false, dirty: true, base: null, servings: '' });
    const errors = [];
    let body = str(text).replace(/\r/g, '');
    const start = body.search(/^=+\s*(BENTO|BATCH)\s+RECIPE\s*=+\s*$/im);
    if (start >= 0) {
      body = body.slice(start).replace(/^.*\n?/, '');
      const end = body.search(/^=+\s*END\s*=+\s*$/im);
      if (end >= 0) body = body.slice(0, end);
    }
    const lines = body.split('\n').map((l) => l.replace(/^```.*$/, '').trimEnd());
    const methodOrder = [];
    const turnOn = (id) => { if (id && !methodOrder.includes(id)) methodOrder.push(id); };
    const cheat = {};
    const ings = [];
    const steps = [];
    const notes = [];
    let section = '';
    let sawField = false;
    const bullet = (l) => l.replace(/^\s*(?:[-*•]|\d+[.)])\s?/, '');
    lines.forEach((raw) => {
      const line = raw.trim();
      const head = line.match(/^(title|protein|method|methods|servings|portions|makes|source|link|creator|cheat sheet|ingredients|steps|notes)\s*:\s*(.*)$/i);
      if (head && !(section === 'steps' && /^\d/.test(line))) {
        const key = head[1].toLowerCase();
        const val = head[2].trim();
        sawField = true;
        section = '';
        if (key === 'title') draft.title = val;
        else if (key === 'protein') {
          const p = proteinId(val);
          if (p === null) errors.push('Protein "' + val + '" isn\'t one Bento knows — pick it in the editor.');
          else draft.protein = p;
        } else if (key === 'method' || key === 'methods') {
          val.split(/[,/&+]|\band\b/).map((s) => s.trim()).filter(Boolean).forEach((w) => {
            const id = methodId(w);
            if (id) turnOn(id); else errors.push('Method "' + w + '" isn\'t one Bento knows (air fryer, sous vide or other).');
          });
        } else if (key === 'servings' || key === 'portions' || key === 'makes') {
          const m = val.match(/\d+(?:\.\d+)?/);
          draft.servings = m ? m[0] : '';
        } else if (key === 'source' || key === 'link') {
          const m = val.match(/https?:\/\/\S+/i);
          draft.url = m ? m[0].replace(/[).,]+$/, '') : '';
        } else if (key === 'creator') draft.creator = val;
        else if (key === 'cheat sheet') section = 'cheat';
        else if (key === 'ingredients') section = 'ing';
        else if (key === 'steps') section = 'steps';
        else if (key === 'notes') { section = 'notes'; if (val) notes.push(val); }
        return;
      }
      if (!line) return;
      if (section === 'cheat') {
        const m = bullet(line).match(/^([^:]+):\s*(.*)$/);
        if (!m) return;
        const id = methodId(m[1]);
        if (!id) { errors.push('Cheat sheet line "' + m[1].trim() + '" isn\'t a method Bento knows.'); return; }
        const c = { temp: '', time: '', note: [] };
        m[2].split(/\s*[·•]\s*|\s+\|\s+/).map((s) => s.trim()).filter(Boolean).forEach((part) => {
          if (!c.temp && /°|\bdeg|\d\s*[fc]\b/i.test(part)) c.temp = part;
          else if (!c.time && /\d.*\b(min|mins|minutes|h|hr|hrs|hour|hours|sec|s)\b/i.test(part)) c.time = part;
          else c.note.push(part);
        });
        if (c.temp || c.time || c.note.length) { cheat[id] = { temp: c.temp, time: c.time, note: c.note.join(' · ') }; turnOn(id); }
      } else if (section === 'ing') {
        const cols = bullet(line).split('|').map((s) => s.trim());
        if (cols.length >= 3) {
          if (!cols[2] || /^name$/i.test(cols[2])) return;
          ings.push({ qty: cols[0], unit: cols[1], name: cols[2], fresh: /fresh/i.test(cols[3] || '') });
        } else if (cols.join(' ').trim()) ings.push({ qty: '', unit: '', name: cols.join(' ').trim(), fresh: false });
      } else if (section === 'steps') {
        const s = bullet(line).trim();
        if (s) steps.push(s);
      } else if (section === 'notes') notes.push(line);
    });
    if (!sawField || (!draft.title && !ings.length)) {
      return { draft, errors: ['That doesn\'t look like a Bento card. Copy the whole card, from === BENTO RECIPE === to === END ===.'] };
    }
    const methods = METHODS.map((m) => {
      const c = cheat[m.id] || {};
      return { id: m.id, on: methodOrder.includes(m.id), temp: c.temp || '', time: c.time || '', note: c.note || '' };
    });
    draft.methods = methodOrder.map((id) => methods.find((m) => m.id === id)).concat(methods.filter((m) => !methodOrder.includes(m.id)));
    if (ings.length) draft.ingredients = ings;
    if (steps.length) draft.steps = steps;
    draft.notes = notes.join('\n');
    if (!draft.servings) draft.servings = '4';
    return { draft, errors };
  }

  const api = {
    CARD_PROMPT, parseCard,
    PEOPLE, METHODS, PROTEINS, normalizeState, orderedList, clampScore, asMap,
    scaleFactor, formatQty, normUnit, ingKey, fbKey, buildShopList,
    cookList, recipeStats, cheatLines, filterRecipes, toTryList, validateRecipe,
    parseQty, detectPlatform, recipeToDraft, draftToRecipe,
    cacheKeyFor, readCache, changedFields,
    recipeById, activePickCount, basePortions, parseHash, draftFromStub,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else window.BatchCore = api;
})();
