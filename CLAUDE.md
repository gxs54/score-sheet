# Claude notes

Read README.md first. Rules come from the 2026-27 CYO rulebook; change `js/rules.js`, never hard-code a rule in a screen.
After an engine change run `npm test`. After any app change, rebuild the demo (`node scripts/build-demo.mjs`) and republish its two files to the artifact named in README.md.
The bundler refuses import aliases and top-level name clashes across modules: keep top-level names unique.
Hosting: GitHub Pages from main (public repo gxs54/score-sheet). Bump VERSION in sw.js on every release, then push.
Never put real player names, real games or anything private in the repo: it is public.
