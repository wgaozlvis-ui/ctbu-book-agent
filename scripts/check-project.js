const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const root = path.join(__dirname, '..');
let count = 0;
function walk(dir) {
  for (const file of fs.readdirSync(dir, { withFileTypes: true })) {
    if (['node_modules', '.git'].includes(file.name)) continue;
    const full = path.join(dir, file.name);
    if (file.isDirectory()) walk(full);
    else if (file.name.endsWith('.js')) {
      const result = spawnSync(process.execPath, ['--check', full], { encoding: 'utf8' });
      if (result.status !== 0) throw new Error(result.stderr);
      count++;
    } else if (file.name.endsWith('.json')) {
      JSON.parse(fs.readFileSync(full, 'utf8').replace(/^\uFEFF/, ''));
      count++;
    }
  }
}
walk(root);
const app = JSON.parse(fs.readFileSync(path.join(root, 'miniprogram/app.json'), 'utf8'));
for (const page of app.pages) for (const ext of ['js', 'json', 'wxml', 'wxss']) {
  if (!fs.existsSync(path.join(root, 'miniprogram', page + '.' + ext))) throw new Error(`Missing page file: ${page}.${ext}`);
}
console.log(`PASS: ${count} JS/JSON files; ${app.pages.length} page routes resolve.`);
