// Builds the shareable demo into tour/: app.html (the whole app in one file, demo mode on)
// beside index.html (the guided tour, copied from demo/tour.html). tour/ is committed, so
// GitHub Pages serves it at /score-sheet/tour/; the same two files are what the claude.ai
// demo page publishes.
// One file because the demo is hosted inside a sandboxed frame, where ES module
// imports from the same server can be refused. Usage: node scripts/build-demo.mjs
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/(\w:)/, '$1')), '..');
const read = f => fs.readFileSync(path.join(root, f), 'utf8');

// Dependency order; function declarations hoist, so the setup <-> app cycle is fine.
const MODULES = ['js/rules.js', 'js/engine.js', 'js/ui.js', 'js/store.js', 'js/demo.js', 'js/print.js',
  'js/screens/setup.js', 'js/screens/live.js', 'js/screens/end.js', 'js/app.js'];

const seen = new Map();
const parts = [];
for (const f of MODULES) {
  let src = read(f);
  src = src.replace(/^import\s*\{[^}]*\}\s*from\s*'[^']+';\s*$/gm, '');
  if (/^\s*import\s/m.test(src)) throw new Error(`${f}: an import form the bundler does not handle`);
  src = src.replace(/^export\s+(?=(async\s+)?function|const|let|class)/gm, '');
  if (/^export\s/m.test(src)) throw new Error(`${f}: an export form the bundler does not handle`);
  for (const m of src.matchAll(/^(?:async\s+)?(?:function\*?|const|let|class)\s+([A-Za-z_$][\w$]*)/gm)) {
    if (seen.has(m[1])) throw new Error(`top-level name ${m[1]} is in both ${seen.get(m[1])} and ${f}`);
    seen.set(m[1], f);
  }
  parts.push(`// ---- ${f}\n${src}`);
}
const js = `window.SS_DEMO = true;\n(() => {\n'use strict';\n${parts.join('\n')}\n})();\n`;
new Function(js); // syntax check

const css = read('css/app.css');
const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=1180">
<title>Score Sheet — demo app</title>
<style>${css}
.rotate{display:none !important}</style>
</head>
<body>
<div id="app"></div>
<script>${js.replace(/<\/script/gi, '<\\/script')}</script>
</body>
</html>
`;
const out = path.join(root, 'tour');
fs.mkdirSync(out, { recursive: true });
fs.writeFileSync(path.join(out, 'app.html'), html);
fs.copyFileSync(path.join(root, 'demo', 'tour.html'), path.join(out, 'index.html'));
console.log(`tour/app.html ${(html.length / 1024).toFixed(0)} KB, ${seen.size} top-level names, no clashes`);
