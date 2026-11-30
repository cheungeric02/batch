# Batch

A shared meal-prep cookbook for Eric and Vanessa: recipe cheat sheets, a cook log with separate scores, a weekly lunch plan and a shopping list built from it. Plain HTML/JS, no build step. Data syncs live through Firebase Realtime Database (`batch/main`).

## Run locally

Serve the folder (for example `py -m http.server 5280`) and open:

| URL | Data |
| --- | --- |
| `http://localhost:5280/?db=off` | In-memory demo data. Nothing is saved; reload resets it. **Use this for testing.** |
| `http://localhost:5280/?db=zz-test-<name>` | A throwaway Firebase path `batch/zz-test-<name>`. Delete it when done. |
| `http://localhost:5280/` | The real shared data. Don't test here. |

## Tests

```
npm test
```

The pure logic (`core.js`) is covered by Node's built-in test runner.

## Deploy

GitHub Pages serves `main` at https://cheungeric02.github.io/batch/. Push to `main` to deploy.

Versioning works the same way as Nest. There are two numbers:

- **Build** (`APP_VERSION` in `index.html`) goes up by 1 on **every** push and must equal the cache name `batch-v<N>` in `sw.js`. That's how installed phones pick up the update.
- **Display version** (`ver`, e.g. `1.1`) is what people see. How much it moves depends on the size of the change:
  - new feature → next minor (`1.0` → `1.1`)
  - a new era or big redo → next major (`1.x` → `2.0`)
  - small fix or follow-up → no new display version; add bullets to the top Patch Notes entry and set its `v` to the new build.

`PATCH_NOTES` is newest-first with one entry per display version, so the top entry's `v` always equals `APP_VERSION`. What's New only pops up when the display version changes.

## Adding a recipe from a link

Send Claude the YouTube link (or, for an Instagram or Facebook reel, the link plus the pasted caption). Claude writes it up and adds it with:

```
node tools/add-recipe.js recipe.json
```

The script only POSTs new recipes; it never edits or deletes. In the app, either of you can also save a link under **To try**, or share it there straight from the Android share sheet once Batch is installed.
