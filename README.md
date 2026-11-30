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

When something user-visible ships, bump `APP_VERSION` in `index.html` **and** the cache name `batch-v<N>` in `sw.js` to the same number. Add a Patch Notes entry: a new feature gets a new display version; small fixes fold into the top entry.

## Adding a recipe from a link

Send Claude the YouTube link (or, for an Instagram or Facebook reel, the link plus the pasted caption). Claude writes it up and adds it with:

```
node tools/add-recipe.js recipe.json
```

The script only POSTs new recipes; it never edits or deletes. In the app, either of you can also save a link under **To try**, or share it there straight from the Android share sheet once Batch is installed.
