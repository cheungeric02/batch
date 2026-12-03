const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../core.js');

const CARD = `Here you go:
\`\`\`
=== BENTO RECIPE ===
Title: Air fryer honey garlic chicken thighs
Protein: chicken
Method: sous vide, air fryer
Servings: 4 portions
Source: https://www.youtube.com/watch?v=EXAMPLE
Creator: Example Kitchen

Cheat sheet:
- Sous vide: 165°F · 1 h 30 min · pat dry after
- Air fryer: 400°F · 18 min · flip at 9

Ingredients:
- 2 | lb | boneless skinless chicken thighs | fresh
- 1 1/2 | tbsp | honey
-  | | salt
- 4 | clove | garlic, minced | Fresh
- 2 | | green onions, sliced | fresh

Steps:
1. Pat the chicken dry.
2) Air fry at 400°F for 9 minutes, flip, then 9 more.

Notes: Keeps 4 days in the fridge.
Reheat in the air fryer.
=== END ===
\`\`\``;

test('parseCard reads a full Bento card into an editor draft', () => {
  const { draft, errors } = C.parseCard(CARD);
  assert.deepEqual(errors, []);
  assert.equal(draft.id, 'new');
  assert.equal(draft.dirty, true);
  assert.equal(draft.title, 'Air fryer honey garlic chicken thighs');
  assert.equal(draft.protein, 'chicken');
  assert.equal(draft.servings, '4');
  assert.equal(draft.url, 'https://www.youtube.com/watch?v=EXAMPLE');
  assert.equal(draft.creator, 'Example Kitchen');
  const on = draft.methods.filter((m) => m.on);
  assert.deepEqual(on.map((m) => m.id), ['sousvide', 'airfryer']);
  assert.deepEqual([on[0].temp, on[0].time, on[0].note], ['165°F', '1 h 30 min', 'pat dry after']);
  assert.deepEqual([on[1].temp, on[1].time, on[1].note], ['400°F', '18 min', 'flip at 9']);
  assert.equal(draft.methods.length, 3);
  assert.deepEqual(draft.ingredients, [
    { qty: '2', unit: 'lb', name: 'boneless skinless chicken thighs', fresh: true },
    { qty: '1 1/2', unit: 'tbsp', name: 'honey', fresh: false },
    { qty: '', unit: '', name: 'salt', fresh: false },
    { qty: '4', unit: 'clove', name: 'garlic, minced', fresh: true },
    { qty: '2', unit: '', name: 'green onions, sliced', fresh: true },
  ]);
  assert.deepEqual(draft.steps, ['Pat the chicken dry.', 'Air fry at 400°F for 9 minutes, flip, then 9 more.']);
  assert.equal(draft.notes, 'Keeps 4 days in the fridge.\nReheat in the air fryer.');
  // what the editor would save is valid
  assert.deepEqual(C.draftToRecipe(draft).errors, []);
});

test('parseCard accepts old BATCH markers, no markers, "none" source and labels', () => {
  const a = C.parseCard('=== BATCH RECIPE ===\nTitle: X\nProtein: Fish & seafood\nMethod: other\nServings: 2\nSource: none\n\nIngredients:\n- 1 | can | tuna\n=== END ===');
  assert.deepEqual(a.errors, []);
  assert.equal(a.draft.protein, 'fish');
  assert.equal(a.draft.url, '');
  assert.deepEqual(a.draft.methods.filter((m) => m.on).map((m) => m.id), ['other']);
  const b = C.parseCard('Title: Tofu bowl\nProtein: tofu\nMethod: airfryer\n\nIngredients:\n- 1 | block | tofu | fresh');
  assert.equal(b.draft.protein, 'plant');
  assert.deepEqual(b.draft.methods.filter((m) => m.on).map((m) => m.id), ['airfryer']);
});

test('parseCard turns a cheat-sheet line on even when Method left it out, and sorts temp/time by look', () => {
  const { draft } = C.parseCard('Title: T\nMethod: other\n\nCheat sheet:\n- Air fryer: 12 min · 380°F\n');
  const af = draft.methods.find((m) => m.id === 'airfryer');
  assert.equal(af.on, true);
  assert.equal(af.temp, '380°F');
  assert.equal(af.time, '12 min');
});

test('parseCard reports text that is not a card, and unknown words', () => {
  assert.ok(C.parseCard('hello there').errors.length > 0);
  assert.ok(C.parseCard('').errors.length > 0);
  const { errors } = C.parseCard('Title: T\nProtein: lamb\nMethod: grill\n\nIngredients:\n- 1 | lb | lamb');
  assert.equal(errors.length, 2);
  assert.match(errors.join(' '), /lamb/);
  assert.match(errors.join(' '), /grill/);
});

test('CARD_PROMPT is the Bento setup prompt and its own template parses', () => {
  assert.match(C.CARD_PROMPT, /"Bento card"/);
  assert.match(C.CARD_PROMPT, /=== BENTO RECIPE ===/);
  assert.doesNotMatch(C.CARD_PROMPT, /Batch/i);
});
