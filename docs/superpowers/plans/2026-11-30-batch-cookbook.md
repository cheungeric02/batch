# Batch Cookbook Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build "Batch", a shared meal-prep cookbook PWA for Eric and Vanessa with recipes, a cook log with per-person scores, a weekly pick with portions/split, and a scaled shopping list, live-synced through Firebase.

**Architecture:** Vanilla JS, no build step. Pure logic lives in `core.js` (no DOM, no Firebase; runs in browser and Node so it is unit-tested with `node --test`). `store.mjs` is a thin ES-module wrapper over Firebase RTDB doing per-record writes under one path; `fakestore.mjs` implements the same interface in memory for safe local testing (`?db=off`). `index.html` holds all UI, CSS and app wiring. `tools/add-recipe.js` is Claude's append-only recipe uploader (REST POST only).

**Tech Stack:** HTML/CSS/vanilla JS, Firebase JS SDK 10.12.5 (CDN, `firebase-app` + `firebase-database`), Node 24 `node:test` for tests, GitHub Pages, service worker.

**Spec:** `docs/design.md`

## Global Constraints

- Repo `C:\Users\eric.cheung\Claude\batch` → `github.com/cheungeric02/batch` (public), branch `main`, Pages from root → `https://cheungeric02.github.io/batch/`. All asset paths relative (`./`).
- Firebase: bon-echo project, config copied verbatim from `C:\Users\eric.cheung\Claude\tabe\index.html:1392`. Data root `batch/main`. Test paths only `batch/zz-test-<anything>`.
- Never write to `batch/main` during development or testing. Only the `add-recipe.js` POST (run on Eric's request) and the real app in Eric's/Vanessa's hands write there.
- Every collection is a keyed map, never an array. Every read passes through `normalizeState`.
- People: `eric`, `vanessa` (labels "Eric", "Vanessa"). Methods: `airfryer`, `sousvide`, `other` (labels "Air fryer", "Sous vide", "Other"). Proteins: `chicken`, `turkey`, `beef`, `pork`, `fish`, `eggs`, `plant`, `other` (labels "Chicken", "Turkey", "Beef", "Pork", "Fish & seafood", "Eggs", "Tofu & plant", "Other").
- Score: integer 1–10. Split is always half and half; only `fresh` ingredients split.
- localStorage keys all prefixed `batch_` (`batch_me`, `batch_theme`, `batch_cache`, `batch_lastSeenVer`).
- Material 3 Expressive, light/dark toggle (☾/☀, `data-theme` on `<html>`, anti-flash head script), responsive: bottom nav on phone, sidebar ≥960px. Hidden modals/sheets carry `pointer-events:none`.
- Patch notes: display-version scheme. `APP_VERSION` (integer build) equals sw cache `batch-v<N>`; `PATCH_NOTES` entries `{ver:"1.0", v, date, title, notes[]}`; label shows "Batch 1.0 · build N"; What's New fires only when the display version changes; fresh install records silently.
- Service worker deletes only caches starting `batch-` (shared github.io origin), navigations fetched with `{cache:'reload'}`, bypasses non-same-origin requests.
- Commits end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Review Focus

1. Firebase hands back missing collections or arrays instead of maps (empty recipe, recipe with no cooks) → app renders, nothing crashes. Test: Task 1 `normalize fills every collection`.
2. Same ingredient in different units across two picked recipes ("chicken breast 500 g" + "chicken breast 1 lb") → two separate lines, never a wrong sum. Test: Task 2 `different units stay separate`.
3. A picked recipe gets deleted while it's in this week → shopping list simply drops it. Test: Task 2 `missing recipe pick ignored`.
4. Recipe with missing or zero base servings → scaling treats servings as 1, no NaN/Infinity. Test: Task 2 `zero servings treated as one`.
5. Ingredient names with characters Firebase forbids in keys ("St. Hubert sauce", "1/2 lemon", "[optional] chili") used as checked-item keys → tick works and round-trips. Test: Task 2 `fbKey strips forbidden chars`.

---

## File Structure

| File | Responsibility |
|---|---|
| `core.js` | Constants, `normalizeState`, ordering, scaling/fractions, ingredient merge, shopping list, stats, filters, to-try list, recipe validation. UMD: `window.BatchCore` / `module.exports`. |
| `store.mjs` | ES module: `connect()` → Store over Firebase RTDB, per-record writes, status, local cache. |
| `fakestore.mjs` | Same Store interface, in-memory, seeded demo data (`?db=off`). |
| `index.html` | UI, CSS, routing, rendering, patch notes, wiring. |
| `sw.js`, `manifest.webmanifest`, `icon.svg` | PWA shell + Android share target. |
| `tools/add-recipe.js` | Claude's append-only uploader + stub lister. |
| `tools/recipe.example.json` | The recipe JSON contract by example. |
| `test/*.test.js` | `node --test` suites. |
| `.claude/launch.json` | Preview server `batch` (`npx -y serve -l 5280 .`). |
| `deploy.bat` (gitignored), `.gitignore`, `README.md` | Backup deploy, ignores, how-to. |

---

### Task 1: Repo scaffold and state normalization

**Files:**
- Create: `core.js`, `test/core.normalize.test.js`, `.gitignore`, `package.json` (`{"type":"commonjs","scripts":{"test":"node --test test/"}}`, no deps), `.claude/launch.json`
- Move into repo: `docs/design.md` (already there)

**Interfaces:**
- Produces: `BatchCore.PEOPLE`, `METHODS`, `PROTEINS` (arrays of `{id,label}`); `normalizeState(raw:any) -> State`; `orderedList(map:object) -> Array<{id,...}>` sorted by `order` then id.
- `State = {recipes:{[id]:Recipe}, cooks:{[recipeId]:{[cookId]:Cook}}, week:{picks:{[recipeId]:{portions:number, split:boolean}}}, shop:{manual:{[id]:{name,done,at}}, checked:{[key]:true}}}`
- `Recipe = {title, status:'totry'|'ready', source:{url,platform,creator}, methods:{[method]:true}, protein, servings:number, cheat:{[method]:{temp,time,note,order}}, ingredients:{[id]:{qty:number|null,unit,name,order,fresh:boolean}}, steps:{[id]:{text,order}}, notes, addedBy, createdAt, updatedAt, fromStub?}`
- `Cook = {date:'YYYY-MM-DD', cookedBy, change, ratings:{[person]:{score:number, comment}}, createdAt}`

- [ ] **Step 1:** `git init` in `C:\Users\eric.cheung\Claude\batch`; write `.gitignore` (`deploy.bat`, `node_modules/`, `*.local.json`), `package.json`, `.claude/launch.json`.
- [ ] **Step 2: Write failing tests** in `test/core.normalize.test.js`:
  - `normalize fills every collection`: `normalizeState(null)` deep-equals `{recipes:{},cooks:{},week:{picks:{}},shop:{manual:{},checked:{}}}`; a recipe `{title:'X'}` comes back with `methods:{}, cheat:{}, ingredients:{}, steps:{}, source:{}`, `status:'ready'`, `servings:1`, `notes:''`.
  - `array collections become maps`: `ingredients:[ {name:'a'}, null, {name:'b'} ]` → map with keys `'0'`,`'2'`, nulls dropped.
  - `ingredient defaults`: `{name:'salt'}` → `qty:null, unit:'', fresh:false, order:0`; `qty:'2'` coerces to `2`; `qty:'abc'` → `null`.
  - `cook defaults`: cook missing `ratings` → `ratings:{}`; rating score `'8'` → `8`; score 11 → clamped `10`, 0 → `1`.
  - `orderedList sorts by order`: `{b:{order:2},a:{order:1}}` → ids `['a','b']`.
- [ ] **Step 3: Run** `npm test` → FAIL (`Cannot find module '../core.js'`).
- [ ] **Step 4: Implement** `core.js` with the constants, `normalizeState`, `orderedList`. UMD footer: `if(typeof module!=='undefined')module.exports=api; else window.BatchCore=api;`.
- [ ] **Step 5: Run** `npm test` → all PASS.
- [ ] **Step 6: Commit** `feat: scaffold Batch and state normalization` (include `docs/design.md`, this plan).

### Task 2: Scaling, ingredient merge, shopping list

**Files:** Modify `core.js`; Create `test/core.shop.test.js`

**Interfaces:**
- Consumes: `normalizeState`, `orderedList`.
- Produces: `scaleFactor(recipe, portions:number) -> number` (servings ≤0 or missing → 1); `formatQty(n:number|null) -> string`; `normUnit(u:string) -> string`; `ingKey(name, unit) -> string`; `fbKey(s:string) -> string`; `buildShopList(state) -> {now:Line[], mid:Line[], manual:Array<{id,name,done}>, hasSplit:boolean}`; `Line = {key, name, unit, qty:number|null, recipes:string[], checked:boolean}` where `key = fbKey(half+'|'+ingKey)`.

- [ ] **Step 1: Write failing tests:**
  - `formatQty`: `null→''`, `2→'2'`, `0.5→'½'`, `1.5→'1 ½'`, `0.333→'⅓'`, `0.67→'⅔'`, `0.25→'¼'`, `0.75→'¾'`, `0.125→'⅛'`, `2.4→'2.4'`, `12.26→'12.3'`. (Fraction glyph when within 0.02 of n/2, n/3, n/4, n/8; else one decimal, trailing `.0` dropped.)
  - `normUnit`: `'Tablespoons'→'tbsp'`, `'T'→'tbsp'`, `'teaspoon'→'tsp'`, `'grams'→'g'`, `'lbs'→'lb'`, `'Cups'→'cup'`, `'oz'→'oz'`, `''→''`, unknown `'clove'` → `'clove'` (lowercased, trimmed).
  - `ingKey`: `('  Chicken  Breast ','lbs')` === `ingKey('chicken breast','lb')`.
  - `fbKey strips forbidden chars`: result for `'now|st. hubert/1/2 [x] #$'` contains none of `. # $ [ ] /`, and two different inputs `'a.b'`,`'a/b'` map to different keys (encode, don't strip: replace each forbidden char with `_<hex>`).
  - `zero servings treated as one`: `scaleFactor({servings:0},5)===5`.
  - `scales and merges`: two picks, recipe A (servings 2, chicken breast 1 lb fresh, soy sauce 2 tbsp) portions 4, recipe B (servings 4, chicken breast 2 lb fresh) portions 4 → `now` has chicken breast `qty 4, unit 'lb', recipes ['A','B']` and soy sauce `qty 4`; `mid` empty; `hasSplit false`.
  - `different units stay separate`: chicken breast `500 g` + `1 lb` → two lines.
  - `null qty`: salt (qty null) in two recipes → one line, `qty null`, both recipe titles; salt null + salt 1 tsp → one line qty 1 (nulls contribute nothing).
  - `split halves fresh only`: recipe servings 5, portions 10, split true, chicken 2 lb fresh, oil 1 tbsp not fresh → `now` chicken 2 lb + oil 2 tbsp; `mid` chicken 2 lb only; `hasSplit true`.
  - `checked flags`: `state.shop.checked[line.key]=true` → that line `checked:true`, its mid twin unchecked.
  - `missing recipe pick ignored`: pick for nonexistent id → no throw, no lines.
  - `manual items`: returned sorted undone-first then by `at`.
- [ ] **Step 2: Run** `npm test` → FAIL.
- [ ] **Step 3: Implement** the six functions in `core.js`. Lines ordered: unchecked first, then by name.
- [ ] **Step 4: Run** `npm test` → PASS.
- [ ] **Step 5: Commit** `feat: scaling, ingredient merge and shopping list`.

### Task 3: Stats, filters, to-try, validation

**Files:** Modify `core.js`; Create `test/core.browse.test.js`

**Interfaces:**
- Produces: `recipeStats(state, recipeId) -> {cookCount:number, lastCooked:string|null, latest:{[person]:{score,comment,date}}}` (latest per person = their rating on the most recent cook by `date`, tie → `createdAt`); `cheatLines(recipe) -> Array<{method,label,temp,time,note}>` (methods ordered by `cheat[m].order`, then METHODS order; methods without a cheat entry still listed with empty fields); `filterRecipes(state, {methods:string[], proteins:string[], q:string}) -> Array<{id,...Recipe}>` (only `status:'ready'`; method filter = has any selected; protein filter = in selected; `q` case-insensitive substring of title; empty filter = all; sort `updatedAt` desc); `toTryList(state) -> Array<{id,...Recipe}>` (status `totry` and no recipe has `fromStub===id`; newest first); `validateRecipe(r) -> string[]` (errors: missing title, no method, protein not in PROTEINS, no ingredients, no steps, servings not a positive number).

- [ ] **Step 1: Write failing tests** covering each: stats with cooks on `2027-01-05` (eric 6) and `2027-01-12` (eric 9, vanessa 7) → `cookCount 2`, `latest.eric.score 9`, `latest.vanessa.score 7`, `lastCooked '2027-01-12'`; recipe with no cooks → `cookCount 0`, `latest {}`. `cheatLines` order sousvide(order 0) then airfryer(order 1). Filter by `['sousvide']` + protein `['chicken']` + `q:'garlic'`. `toTryList` hides a stub once a ready recipe has `fromStub` pointing to it. `validateRecipe` returns `[]` for `tools/recipe.example.json` contents and names each missing field otherwise.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** → PASS.
- [ ] **Step 5:** Write `tools/recipe.example.json` (a real-looking air-fryer honey garlic chicken: servings 4, protein chicken, methods airfryer, cheat `{airfryer:{temp:'400°F',time:'18 min',note:'flip at 9',order:0}}`, 6 ingredients with `fresh` set, 4 steps, `source.platform:'youtube'`). The `validateRecipe` test reads it.
- [ ] **Step 6: Commit** `feat: recipe stats, filters, to-try list, validation`.

### Task 4: Store layer (real and fake)

**Files:** Create `store.mjs`, `fakestore.mjs`, `test/fakestore.test.js`

**Interfaces:**
- Produces (both files, same shape): `connect({path:string, onState:(State)=>void, onStatus:(s:'connecting'|'live'|'offline')=>void}) -> Promise<Store>`.
- `Store`: `ready:boolean` (true after first snapshot); `addRecipe(r)->Promise<id>` (push; stamps `createdAt`,`updatedAt` server time); `updateRecipe(id, patch)`; `removeRecipe(id)` (multi-path update nulling `recipes/id`, `cooks/id`, `week/picks/id`); `addCook(recipeId, cook)->Promise<id>`; `updateCook(recipeId, cookId, patch)`; `setRating(recipeId, cookId, person, {score,comment})`; `removeCook(recipeId, cookId)`; `setPick(recipeId, {portions, split})`; `removePick(recipeId)`; `newWeek()` (nulls `week/picks` and `shop/checked`); `addManual(name)`; `setManual(id, {done})`; `removeManual(id)`; `setChecked(key, bool)` (false → remove).
- All writes throw `Error('not ready')` if `!ready`.
- `store.mjs` caches each normalized snapshot to `localStorage.batch_cache` (try/catch) and calls `onState` with the cache immediately on connect if present; `onStatus` from `.info/connected`.
- `fakestore.mjs` seeds 4 demo recipes (mix of methods/proteins, one with sous vide + air fryer cheat lines, one `totry` stub) and 2 cooks; emits `onState` synchronously after every write.

- [ ] **Step 1: Write failing tests** (`fakestore.test.js`, using `fakestore.mjs` loaded via dynamic `import()`): writes before `ready` reject; `addCook` then `setRating(…,'vanessa',{score:7})` gives one cook with two ratings; `removeRecipe` also removes its cooks and pick; `newWeek` clears picks and checked but keeps manual items; `setChecked(k,false)` deletes the key.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement** `fakestore.mjs`, then `store.mjs` with the identical method set (Firebase `push`, `update`, `set`, `remove`, `serverTimestamp`, `onValue`). **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `feat: Firebase store and in-memory fake`.

(`store.mjs` is exercised live against a `batch/zz-test-*` path in Task 9.)

### Task 5: App shell, recipes list and filters

**Files:** Create `index.html`

**Interfaces:**
- Consumes: `BatchCore.*`, Store from Task 4.
- Produces: `index.html` boot: reads `?db=` → `off` loads `fakestore.mjs`, `zz-test-*` loads `store.mjs` with `path:'batch/'+value`, otherwise `store.mjs` with `batch/main`. A visible "TEST DATA" banner whenever `db` is set. Router: hash routes `#/recipes`, `#/recipe/<id>`, `#/week`, `#/shop`, `#/totry`, `#/settings`. Global `render()` re-renders the current route from `state`.

- [ ] **Step 1:** Build the shell: head (viewport, theme-color, manifest link, anti-flash theme script, Google Fonts), M3 Expressive tokens for light/dark, nav (bottom pill on phone with 4 items Recipes/Week/Shop/To try + Settings via header icon; sidebar ≥960px with brand), header with theme toggle and current person chip.
- [ ] **Step 2:** First-open "Who are you?" sheet (Eric / Vanessa) stored in `batch_me`; blocks writes until chosen; changeable in Settings.
- [ ] **Step 3:** Recipes view: method chips, protein chips (multi-select, combine), search box, cards showing title, cheat lines (`cheatLines`), Eric and Vanessa latest scores, "cooked N×". Empty state with a "＋ New recipe" button. Grid on desktop.
- [ ] **Step 4: Verify** with `preview_start {name:'batch'}` at `/?db=off`: filter chips narrow the cards correctly, search works, theme toggles, 375px and 1280px layouts, no console errors.
- [ ] **Step 5: Commit** `feat: app shell and recipe browser`.

### Task 6: Recipe page, editor, cook log

**Files:** Modify `index.html`

- [ ] **Step 1:** Recipe page: cheat lines at top, portions stepper (default `servings`, scales quantities via `scaleFactor` + `formatQty`, display only), ingredients, numbered steps, "Watch original" link (new tab), "Add to this week" (opens portions + split; disabled if 2 picks already and this isn't one), Edit, Delete (confirm, mentions cook log goes too).
- [ ] **Step 2:** Cook log on the page, newest first: date, who cooked, change note, both ratings. "Log a cook" sheet: date (today), cooked by (me), what changed, my score (1–10 tap row), my comment. On an existing cook without my rating: "Add my score". Edit/delete own or any entry.
- [ ] **Step 3:** Editor sheet (new + edit): title, source URL, methods (checkboxes) with a temp/time/note row per checked method and up/down order, protein select, servings, ingredient rows (qty, unit, name, fresh toggle, reorder, remove), step rows, notes. Save blocked while `validateRecipe` returns errors; errors shown inline. New recipes `addedBy` = me.
- [ ] **Step 4: Verify** in `?db=off`: create, edit, scale, log a cook as Eric, switch person to Vanessa and add her score to the same cook → card shows both latest scores, cooked count unchanged. Delete removes it.
- [ ] **Step 5: Commit** `feat: recipe page, editor and cook log`.

### Task 7: Week and Shop

**Files:** Modify `index.html`

- [ ] **Step 1:** Week view: up to 2 pick cards (portions stepper, split toggle, remove), "Start a new week" (confirm), empty state linking to Recipes.
- [ ] **Step 2:** Shop view from `buildShopList`: "Now" and (when `hasSplit`) "Mid-week" sections; each line shows `formatQty` + unit + name and a small "from A, B" line; tap toggles `setChecked`; checked lines drop to the bottom, struck through. "Extras" section with add box for manual items, tick and ✕.
- [ ] **Step 3: Verify** in `?db=off`: pick two demo recipes sharing an ingredient → merged line; split one → Mid-week appears with fresh items only; tick survives a re-render; new week clears ticks but keeps extras.
- [ ] **Step 4: Commit** `feat: weekly picks and shopping list`.

### Task 8: To try, share target, PWA, patch notes

**Files:** Modify `index.html`; Create `sw.js`, `manifest.webmanifest`, `icon.svg`, `README.md`

- [ ] **Step 1:** To-try view (`toTryList`): paste-a-link box (+ optional note) → `addRecipe({status:'totry', title:<platform + date or note>, source:{url,platform}})`; platform detected from URL host (youtube/youtu.be, instagram, facebook/fb.watch, else 'web'). Each card: open link, "Write it up myself" (opens editor prefilled with the link, saves a ready recipe with `fromStub`), delete.
- [ ] **Step 2:** Manifest with `share_target` `{action:'./', method:'GET', params:{title:'title', text:'text', url:'url'}}`; on boot, if any of those params is present, extract the first URL (from `url` or inside `text`), open To try with it prefilled, then `history.replaceState` to clean the query.
- [ ] **Step 3:** `sw.js` cache `batch-v1`, shell = `./`, `index.html`, `core.js`, `store.mjs`, `manifest.webmanifest`, `icon.svg`; deletes only `batch-*` caches; navigations `fetch(req,{cache:'reload'})` network-first; same-origin assets stale-while-revalidate; others bypassed. Register from `index.html`.
- [ ] **Step 4:** Settings: who am I, theme, sync status line, Patch Notes list ("Batch 1.0 · build 1"), one-time What's New per the Global Constraints rules (first entry: `ver '1.0'`, `v 1`, date of deploy, "Batch is here").
- [ ] **Step 5:** `icon.svg` (simple batch/meal-prep mark in the app palette) + `README.md` (what it is, `?db=off` / `?db=zz-test-*`, `npm test`, deploy, add-recipe usage).
- [ ] **Step 6: Verify** in preview: manifest parses (DevTools-free check via `fetch('./manifest.webmanifest').then(r=>r.json())`), SW registers, `/?db=off&url=https://youtu.be/abc` lands on To try prefilled, patch notes render, no console errors.
- [ ] **Step 7: Commit** `feat: to-try links, share target, PWA and patch notes`.

### Task 9: Claude's append-only uploader + live store check

**Files:** Create `tools/add-recipe.js`, `test/add-recipe.test.js`

**Interfaces:**
- Consumes: `validateRecipe`, `normalizeState` from `core.js`.
- Produces: `buildPayload(json, {stubId?}) -> object` (sets `status:'ready'`, `addedBy:'claude'`, `createdAt`/`updatedAt` = `{".sv":"timestamp"}`, `fromStub` when given; throws with the `validateRecipe` errors joined if any); `postRecipe(payload, {path, fetch}) -> Promise<id>` (exactly one `POST` to `${DB_URL}/${path}/recipes.json`, returns response `name`); `listStubs({path, fetch}) -> Promise<Array<{id,title,url,note}>>` (GET only); `assertPath(path)` (allows only `batch/main` or `/^batch\/zz-test-[a-z0-9-]+$/`).
- CLI: `node tools/add-recipe.js <recipe.json> [--path P] [--stub ID] [--dry-run]`; `node tools/add-recipe.js --stubs [--path P]`.

- [ ] **Step 1: Write failing tests** with a fake `fetch` recorder: `postRecipe` makes one call, method `POST`, URL ends `/batch/zz-test-a/recipes.json`; the source file contains no `'PUT'`, `'PATCH'` or `'DELETE'` string (read file, assert); `assertPath('batch/other')` throws; `buildPayload` on the example JSON yields `status 'ready'` and the `.sv` timestamps; invalid JSON lists errors.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** → PASS.
- [ ] **Step 5: Live check on a throwaway path** `batch/zz-test-<yyyymmdd>`: `node tools/add-recipe.js tools/recipe.example.json --path batch/zz-test-…`, then open preview `/?db=zz-test-…` and confirm: recipe appears; add a to-try stub, a cook with two ratings, a pick, a manual item, a tick in the app; reload → all persist; a second browser tab sees changes live; `--stubs` lists the stub. Then delete the whole `batch/zz-test-…` node (REST DELETE on that exact test path only, run by hand, never from the tool) and confirm `batch/main` was never touched (GET `batch/main.json` → `null` or unchanged).
- [ ] **Step 6: Commit** `feat: append-only recipe uploader`.

### Task 10: Deploy and hand-off

- [ ] **Step 1:** `npm test` all green; confirm no seed/demo data in `index.html` or `store.mjs` (demo lives only in `fakestore.mjs`, never loaded without `?db=off`).
- [ ] **Step 2:** `gh repo create cheungeric02/batch --public --source . --push`; enable Pages (`gh api -X POST repos/cheungeric02/batch/pages -f source[branch]=main -f source[path]=/`). Write gitignored `deploy.bat`.
- [ ] **Step 3: Verify** live: `raw.githubusercontent.com/cheungeric02/batch/<sha>/index.html` matches; after Pages builds, `https://cheungeric02.github.io/batch/` loads with no console errors, shows the Who-are-you sheet on a fresh profile. Do not create content on the live app.
- [ ] **Step 4:** Save a memory file `batch-cookbook-app.md` + MEMORY.md line (repo, URL, Firebase path, append-only add-recipe workflow, `?db=off`/zz-test testing, Reels-need-caption caveat).
- [ ] **Step 5:** Hand Eric the link, how to install on the Fold and share it with Vanessa, and the "send me a link" workflow.
