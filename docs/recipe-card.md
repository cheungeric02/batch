# Bento recipe card

A standard format for moving a recipe from any AI chat into Bento (formerly Batch).

1. **Once**, paste the setup prompt below into your recipe chat (or its project instructions).
   The same prompt is in the app: Settings → Recipe AI → **Copy setup prompt**. `core.js` `CARD_PROMPT` is the source of truth.
2. Whenever you want a recipe added, say **"Bento card"** there. Copy the card it gives you.
3. Either paste it **in the app** (New → Paste a Bento card; opens the editor filled in, check and Save),
   or paste it into the chat that works on Bento, and Claude adds it with `tools/add-recipe.js`.

Old cards that start with `=== BATCH RECIPE ===` still work.

---

## Setup prompt (paste once into the recipe chat)

```
When I say "Bento card", give me the recipe in exactly this plain-text format, in one code block,
and nothing else in the block. Rules:
- Protein: exactly one of chicken, turkey, beef, pork, fish, eggs, plant, other.
- Method: one or more of air fryer, sous vide, other (comma-separated).
- Servings: a number = how many lunch portions the recipe as written makes.
- Cheat sheet: one line per method, "temp · time · short tip". Use °F. Skip a method with no settings.
- Ingredients: one per line as  qty | unit | name | fresh
  - qty: a number, fraction (1/2) or mixed (1 1/2); leave blank for "to taste".
  - unit: lb, oz, g, kg, cup, tbsp, tsp, ml, l, clove, can, or blank for a count (2 | | eggs).
  - write "fresh" in the 4th column for perishables (raw meat, fish, produce, herbs, dairy);
    leave it off for pantry items (sauces, spices, oils, rice, canned).
  - put prep in the name: "garlic, minced".
- Steps: short numbered steps, one action each, include temps and doneness (e.g. 165°F inside).
- Source: the original link if there is one, otherwise "none". Creator is optional.
- Notes: optional, one or two lines (storage, swaps, macros).

=== BENTO RECIPE ===
Title:
Protein:
Method:
Servings:
Source:
Creator:

Cheat sheet:
- Air fryer: 
- Sous vide: 

Ingredients:
- qty | unit | name | fresh

Steps:
1. 

Notes:
=== END ===
```

---

## Example card

```
=== BENTO RECIPE ===
Title: Air fryer honey garlic chicken thighs
Protein: chicken
Method: air fryer
Servings: 4
Source: https://www.youtube.com/watch?v=EXAMPLE
Creator: Example Kitchen

Cheat sheet:
- Air fryer: 400°F · 18 min · flip at 9

Ingredients:
- 2 | lb | boneless skinless chicken thighs | fresh
- 3 | tbsp | honey
- 3 | tbsp | low-sodium soy sauce
- 4 | clove | garlic, minced | fresh
- 1 | tsp | smoked paprika
- 2 | | green onions, sliced | fresh

Steps:
1. Pat the chicken dry and toss with paprika and a pinch of salt.
2. Air fry at 400°F for 9 minutes, flip, then 9 more until 165°F inside.
3. Meanwhile simmer honey, soy sauce and garlic 2–3 minutes until glossy.
4. Toss the chicken in the glaze, top with green onions, portion into 4 containers.

Notes: Keeps 4 days in the fridge.
=== END ===
```

## How Claude adds a card (for the Bento chat)

Map the card to the recipe JSON (see `tools/recipe.example.json`):
title; protein id; `methods` = { airfryer | sousvide | other: true }; servings;
`source` = { url, platform, creator } (skip when "none"); `cheat.<method>` = { temp, time, note, order };
`ingredients.iN` = { qty (number or null), unit, name, fresh, order }; `steps.sN` = { text, order }; notes.
Then `node tools/add-recipe.js recipe.json --dry-run`, check it, and run again without `--dry-run`.
The script only adds; it never edits or deletes.
