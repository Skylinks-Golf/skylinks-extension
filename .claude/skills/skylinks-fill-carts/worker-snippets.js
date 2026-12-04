// Builds the per-vendor worker scripts from the Skylinks extension's cart workers
// (extension/orders/portals.js + sipmarket.js on the dev-lc branch), so Claude can run
// each vendor's worker inside that vendor's tab in the person's Chrome.
// Usage: node worker-snippets.js <order.json> <outdir>
//   order.json = the JSON pasted from "Copy order for Claude" ({who, weekOf, vendors:[...]}).
// Writes <outdir>/<CODE>.json with {code, name, cart, start, lines, stateJs, fillJs, verifyJs} per portal vendor it has a worker for.
// A vendor split into several orders (SF Naturals: SFNB Beverages, SFNF Food) names its worker in `worker` and its site cart in `cart`.
const fs = require('fs'), path = require('path'), vm = require('vm'), { execFileSync } = require('child_process');
const [orderFile, outDir] = process.argv.slice(2);
if (!orderFile || !outDir) { console.error('usage: node worker-snippets.js <order.json> <outdir>'); process.exit(1); }
const root = execFileSync('git', ['rev-parse', '--show-toplevel'], { encoding: 'utf8' }).trim();
const show = f => execFileSync('git', ['show', `dev-lc:extension/orders/${f}`], { cwd: root, encoding: 'utf8', maxBuffer: 1 << 26 });
const ctx = { console };
vm.createContext(ctx);
// Site-layout fixes not yet in dev-lc's portals.js (Nov 30, 2026): SF Naturals now shows "Case" and the
// code on separate lines with no "•" between them.
const fixes = src => src.split("Case\\s*•\\s*").join("Case\\s*[•·]?\\s*")
  .split("'Case\\\\s*•\\\\s*'").join("'Case\\\\s*[•·]?\\\\s*'"); // also the RegExp built from a string
vm.runInContext(show('sipmarket.js') + '\n' + fixes(show('portals.js')) + '\n;this.PORTALS = PORTALS;', ctx);
const P = ctx.PORTALS;
const order = JSON.parse(fs.readFileSync(orderFile, 'utf8').replace(/^[^{]*/, ''));
fs.mkdirSync(outDir, { recursive: true });
const call = (fn, args) => fn ? `(${fn.toString()})(${(args || []).map(a => JSON.stringify(a)).join(',')})` : null;
const out = [];
for (const v of order.vendors || []) {
  if (v.method !== 'portal') continue;
  const w = P[v.worker || v.code];
  if (!w) { out.push(`${v.code} ${v.name}: no code worker (fill by hand / MATCHING)`); continue; }
  const lines = (v.lines || []).filter(l => l.cases > 0).map(l => ({ item: l.item, cases: l.cases, sku: (l.vendorNum || w.sku(l.item) || null) }));
  const rec = { code: v.code, name: v.name || w.name, cart: v.cart || '', start: w.start, lines, stateJs: call(w.state), fillJs: call(w.fill, [lines]), verifyJs: w.verify ? call(w.verify, [lines]) : null };
  fs.writeFileSync(path.join(outDir, v.code + '.json'), JSON.stringify(rec));
  out.push(`${v.code} ${v.name || w.name}${v.cart ? ` (cart "${v.cart}")` : ''}: ${lines.length} lines, ${lines.filter(l => !l.sku).length} without a vendor code`);
}
console.log(out.join('\n'));
