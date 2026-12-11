# Score Sheet

An iPad web app that replaces the paper score sheet at the scorer's table for Cleveland CYO
youth basketball (5th–8th grade, 2026–27 rules). One scorer tracks both teams. The app tracks
segments rather than a clock, works offline from the Home Screen, and prints the league's own
score sheet. This season it runs beside the paper sheet, which stays official.

## Run it

```
npm run serve      # http://127.0.0.1:8770  (node scripts/serve.mjs 8770)
npm test           # engine rules tests
```

`dev/ipad.html?w=1180&h=820&path=?nosw` previews the app at iPad size in a desktop browser.
Add `?demo` to the app's address to use the demo data, which is kept apart from real games.

## Hosting and the iPad

Live at **https://gxs54.github.io/score-sheet/** (GitHub Pages from `main`, repo `gxs54/score-sheet`).
Pages on a free GitHub account needs a public repo, so nothing private goes in it.

- **Install:** on the iPad, open the address in Safari → Share → *Add to Home Screen*. Open it
  once on Wi-Fi; after that it works with no connection.
- **Release a change:** bump `VERSION` in `sw.js`, commit and `git push`. Pages rebuilds in
  about a minute. The iPad fetches the new files in the background and uses them the next time
  the app opens.
- Games live in the iPad's own storage. They are not on GitHub and never leave the iPad, so use
  Settings → Backup now and then.

## How it is built

- Plain HTML, CSS and ES modules; no build step. Hash routes: `#/`, `#/teams`, `#/team/<id>`,
  `#/settings`, `#/game/<id>/(setup|check|live|end|print)`.
- `js/rules.js`: grade presets taken from the 2026–27 rulebook (segment lengths, overtime,
  participation minimums, sit-out rule, timeouts, point differential, 3-point shot).
- `js/engine.js`: event-sourced. A game is a list of events (start, seg, sub, pts, foul, to,
  arrow, poss, arrive, credit); `derive(game)` replays them into the game state and
  `participation()` checks the minimums.
- `js/store.js`: everything lives in the iPad's localStorage and is saved on every change.
  Settings has backup and restore.
- `sw.js`: offline cache. Bump `VERSION` on every release. A service worker needs HTTPS or
  localhost, so the iPad has to load the app from an HTTPS host for offline use.

## The demo

`node scripts/build-demo.mjs` writes `tour/`, which is committed so GitHub Pages serves it at https://gxs54.github.io/score-sheet/tour/ (rebuild and commit it with every release):
- `app.html` is the whole app in one file with demo mode on.
- `index.html` is the guided tour from `demo/tour.html`.

It is published as a claude.ai artifact (slug `36efd4ff-74a5-4d68-a937-19658cca09c8`). Its
files must be republished after a rebuild.
