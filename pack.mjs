// Puts the whole app in one file that opens with a double click: npm run pack makes dist/velohaze.html
// To put it somewhere else: node pack.mjs path/to/file.html
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'; import { dirname, resolve } from 'node:path'; import { fileURLToPath } from 'node:url';
const read = (name) => readFileSync(new URL(name, import.meta.url), 'utf8'), LINK = /(\bfrom\s*|\bimport\s*\(?)'\.\/([\w-]+\.js)'/g;
const order = [], code = {}, busy = new Set();
function add(name) { // what a file needs goes before the file itself
  if (code[name] !== undefined) return; if (busy.has(name)) throw new Error(`${name} needs itself, through another file`);
  busy.add(name); const text = read(`src/${name}`); for (const m of text.matchAll(LINK)) add(m[2]); code[name] = text; order.push(name);
}
add('main.js');
// Browsers won't load separate script files from a disk, so each one becomes an address made on the spot
const parts = JSON.stringify(order.map((n) => [n, code[n]])).replace(/</g, '\\u003c');
const loader = `<script>{const at={};for(const [name,text] of ${parts})at[name]=URL.createObjectURL(new Blob([text.replace(${LINK},(_,how,file)=>how+"'"+at[file]+"'")],{type:'text/javascript'}));import(at['main.js'])}</script>`;
const page = read('index.html'), tag = '<script type="module" src="src/main.js"></script>'; if (page.split(tag).length !== 2) throw new Error('index.html doesn\'t load src/main.js the way this expects');
const out = process.argv[2] ? resolve(process.argv[2]) : fileURLToPath(new URL('dist/velohaze.html', import.meta.url)); mkdirSync(dirname(out), { recursive: true }); writeFileSync(out, page.replace(tag, () => loader));
console.log(`${out}, ${Math.round((page.length + parts.length) / 1024)} KB, ${order.length} scripts inside`);
