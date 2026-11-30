# Batch — shared meal-prep cookbook (design)

Date: 2026-11-30. Status: awaiting Eric's approval.
"Batch" is a working name (Claude's call, easy to change before the repo is created).

## Intent and why

Eric starts a cut in the new year. He and his partner Vanessa want one shared place to keep
the lunch recipes they meal-prep, mostly found on YouTube, Instagram Reels and Facebook Reels.
Eric cooks mainly with an air fryer and has just bought a sous vide. On a cut he repeats the
same few meals, so the value is: find a recipe fast, cook it from a clear write-up, remember
what he changed last time and whether it was better, and know what to buy for the week.

Calories and macros are tracked in MacroFactor and are out of scope.

## Goals (decided with Eric)

1. A cookbook of full recipes: ingredients and steps, with the cooking method and the key
   time and temperature visible at a glance.
2. Filter recipes by method (air fryer, sous vide, other) and by protein.
3. A cook log per recipe: every time someone makes it, an entry with date, who, score and
   comment. Eric's and Vanessa's scores are separate. The recipe shows each person's latest
   score and the full history.
4. "This week": pick one or two recipes for the week's lunches, set how many portions to
   make, optionally split the batch into two cooks (start of week and mid-week).
5. A shopping list inside the app, filled from this week's picks, scaled to the portions,
   with shared ingredients combined. Tick off while shopping; add one-off items by hand.
   It is separate from the Dailies shopping list.
6. Shared live between Eric and Vanessa, on phone and on computer.
7. Recipes get in three ways:
   - Eric sends Claude a link (plus pasted caption for Reels) in a Claude session; Claude
     writes the recipe up and adds it to the shared data.
   - Either person saves a bare link as a "to try" card from the app.
   - Either person types a recipe by hand, or edits any recipe.

## Non-goals

- Macros, calories, nutrition of any kind.
- In-app AI or automatic import from a link. No API keys.
- Dinner or whole-week meal planning beyond one or two lunch recipes.
- Pushing ingredients into Dailies.
- Login or accounts.

## Anti-goals

- A recipe Claude adds must never change, replace or remove anything already stored.
- Adding a cook log entry must be quick (a few taps); if logging is a chore it won't be used.
- Vanessa must be able to do everything in the app without Claude.

## Constraints

- Eric's standard app process: one self-contained `index.html` (inline CSS/JS, vanilla, no
  build step), installable PWA with `sw.js` and manifest, hosted on GitHub Pages at
  `cheungeric02.github.io/batch` (repo `cheungeric02/batch`), deployed by Claude via git push.
- Material 3 Expressive look, light/dark toggle, responsive: phone (Android, Galaxy Z Fold7
  folded and unfolded) and desktop (sidebar layout at wide widths).
- Standard Patch Notes list plus one-time What's New popup; `APP_VERSION` equals the sw
  cache number; `batch_lastSeenVer` key.
- Data lives in the existing shared bon-echo Firebase Realtime Database under `batch/main`.
  Rules are open (same posture as Eric's other shared apps); recipes are not sensitive.
- Firebase drops empty arrays and objects: normalize everything on read.
- Known traps to avoid: hidden desktop modals need `pointer-events:none`; the service worker
  fetches navigations with `cache:'reload'`; never write to the cloud before the first
  snapshot has arrived.
- Testing happens only on a Firebase-disabled copy or against a throwaway `batch/zz-test-*`
  path that is cleaned up afterwards. Never against `batch/main`.

## Approaches considered (how a Claude-written recipe reaches the app)

1. **Claude appends straight to the shared data (chosen by Eric).** Shows up on both phones
   in seconds, one source of truth. It is a narrow, deliberate exception to Eric's rule that
   Claude never touches live data, limited to append-only writes.
2. Recipes ship inside the app's code and arrive with a deploy. Claude never touches data,
   but user edits to those recipes need a separate override layer, and new recipes take
   minutes to arrive.
3. Claude hands Eric a text block to paste into an Import box. No risk, but a manual step
   every time.

Earlier choice, also Eric's: Claude does the write-up in a chat session (not in-app Gemini,
not a rules-based paste parser).

## Design

### Data (all under `batch/main`, every collection a keyed map, never an array or one blob)

- `recipes/<id>`: title, status (`totry` or `ready`), source (url, platform, creator),
  methods (map: `airfryer`, `sousvide`, `other`; a recipe can have more than one, e.g.
  sous vide then air-fry to finish), protein (one of a short fixed list plus "other"),
  base servings, cheat lines (one per method: `{temp, time, note}` keyed by method),
  ingredients (map of `{qty, unit, name, order, fresh}`; qty may be empty for "to taste";
  `fresh` marks perishables such as meat and fresh veg), steps (map of `{text, order}`),
  free notes, addedBy, createdAt, updatedAt, optional `fromStub`.
- `cooks/<recipeId>/<cookId>`: one entry per time the recipe was cooked: date, cookedBy,
  change note ("dropped to 140F"), and `ratings/<person>`: `{score, comment}` for each
  person who ate it. "Cooked 3x" counts cooks, not ratings.
- `week/picks/<recipeId>`: portions, split (bool; a split is always half and half).
- `shop/manual/<id>`: name, done.
- `shop/checked/<key>`: true, where key identifies a combined recipe ingredient and, for a
  split batch, which half it belongs to.

Per-record writes only (set/update/remove on one child), so two people editing different
things never clobber each other. Last write wins on the same field.

### Claude's add path

- A small script in the repo (`tools/add-recipe.js`) takes a recipe JSON file and does one
  REST `POST` to `batch/main/recipes`. POST creates a new server-generated key, so it
  cannot overwrite. The script contains no PUT, PATCH or DELETE.
- Filling a "to try" card: Claude reads the stubs (REST GET, read-only), then POSTs a new
  full recipe carrying `fromStub: <stubId>`. The app hides a stub once a recipe points at
  it. Claude never edits or deletes the stub.
- Claude works from the link's description, captions and transcript, plus whatever Eric
  pastes. It cannot watch video. Anything it had to infer is flagged in the recipe's notes.

### Screens

```
Phone                                Desktop (wide)
+--------------------------+         +--------+---------------------------+
| Batch            ☾  (E)  |         | Batch  |  filters                  |
| [Air fryer][Sous vide]   |         | Recipes|  recipe grid              |
| [Chicken][Beef][Fish]... |         | Week   |                           |
| +----------------------+ |         | Shop   |                           |
| | Honey garlic chicken | |         | To try |                           |
| | Air fryer 400F 18min | |         | Settings                           |
| | E 8  V 7   cooked 3x | |         +--------+---------------------------+
| +----------------------+ |
| Recipes Week Shop To-try |
+--------------------------+
```

- **Recipes:** cards with title, method and cheat line, both people's latest scores, times
  cooked. Filter chips for method and protein, combinable; a search box by title.
- **Recipe page:** cheat line at the top; a portions stepper that scales ingredient amounts;
  ingredients; numbered steps; link back to the original video; "Add to this week";
  "Log a cook"; the cook log (newest first); Edit.
- **Log a cook:** date (defaults to today), who cooked (defaults to this device's person),
  what you changed, your score 1 to 10 and comment. The other person opens the same cook
  and taps "Add my score". Entries can be edited or deleted by either person.
- **Cards and recipe page** show one cheat line per method, in cooking order.
- **Week:** the one or two picked recipes, each with portions and the split toggle; a
  "Start a new week" button that clears picks and ticks (manual unticked items stay).
- **Shop:** combined ingredient list from the picks, scaled; same name and unit are merged
  and show which recipes they come from. With a split batch, only ingredients marked fresh
  are halved into "Now" and "Mid-week" groups (ticked separately); pantry items are bought
  once, in full, under "Now". Manual items below. Ticked items drop to the bottom.
- **To try:** saved links with an optional note; paste a link to add. Android share target
  so "Share → Batch" from YouTube/Instagram/Facebook saves the link.
- **Settings:** who am I (Eric / Vanessa, chosen on first open, stored on the device),
  theme, Patch Notes.

### Behaviour details (Claude's calls)

- Score is 1 to 10, whole numbers.
- Scaling multiplies quantities by portions / base servings and shows friendly fractions;
  units are kept as written in the source (no metric conversion).
- Proteins: chicken, turkey, beef, pork, fish/seafood, eggs, tofu/plant, other.
- Last-known data is cached on the device so recipes and the shopping list open without
  signal; changes made offline sync when the app is next online while open. No durable
  offline queue in v1.
- Deleting a recipe asks for confirmation and also removes its cook log.

## Left to the builder

Visual design within Material 3 Expressive (palette, type, icon), exact ingredient-merge
key normalisation, fraction rounding rules, component structure inside `index.html`,
test harness.
