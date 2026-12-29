// © 2026 LESACA Julien – Tous droits réservés.
// Test de bout en bout du cœur : lecture du classeur -> chiffrement -> déchiffrement -> recherche.
// Usage : node tests/test.mjs chemin/vers/classeur.xlsx
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { merriEuros, EXCELLENCE, positionCoefs, sigapsPoints, parseWorkbook, deriveKey, encryptDataset, decryptDataset, buildIndex, searchIndices, refOf, compareRef, classifySub, norm } from '../core.js';
import { LEXIQUE } from '../lexique.js';
const XLSX = createRequire(import.meta.url)('../vendor/xlsx.mini.min.js');

const file = process.argv[2];
const t0 = Date.now();
const data = parseWorkbook(XLSX, readFileSync(file));
console.log('lecture', Date.now() - t0, 'ms', data.journals.length, 'revues', data.years, data.label.slice(0, 60), data.warnings.slice(0, 3));
assert(data.journals.length > 1000);
assert(data.years.length >= 5 && data.years[0] === 2021);

const key = await deriveKey('test-passphrase');
const enc = await encryptDataset(data, key);
console.log('data.enc', (enc.length / 1024).toFixed(0), 'Ko');
const back = await decryptDataset(enc, key);
assert.equal(back.journals.length, data.journals.length);
await assert.rejects(decryptDataset(enc, await deriveKey('mauvais')), /badkey/);

const idx = buildIndex(back, LEXIQUE);
const run = (q, o = {}) => (searchIndices(idx, { q, ...o }) || []).map((i) => back.journals[i]);
const names = (q, o) => run(q, o).map((j) => j.t);
const doms = (q, o) => [...new Set(run(q, o).flatMap((j) => j.dm))];

const trach = run('trachée');
console.log('trachée ->', trach.length, doms('trachée').join(' | '));
assert(doms('trachée').includes('ORL'));
console.log('trachea ->', run('trachea').length, '| laryngologie ->', run('laryngologie').length, '| larynx ->', run('larynx').length);
console.log('cardio fr/en:', run('cardiologie').length, run('cardiology').length, run('heart').length, run('coeur').length);
console.log('exact "ORL":', run('orl', { exact: true }).length, '| exact "laryngol":', run('laryngol', { exact: true }).length, '| exact "laryngol" approx:', run('laryngol').length);
console.log('faute "cardioligie":', run('cardioligie').length);
console.log('hyperbare:', names('hyperbare').slice(0, 6), run('plongée').length);
console.log('titre "lancet":', names('lancet', { scope: 'titre' }));
console.log('domaine "pédiatrie" titre scope:', run('pédiatrie', { scope: 'titre' }).length, 'dom scope:', run('pédiatrie', { scope: 'dom' }).length);
console.log('cancer poumon ET/OU:', run('cancer poumon').length, run('cancer poumon', { mode: 'or' }).length);
console.log('vide:', searchIndices(idx, { q: '  ' }));

// tri
const sel = run('orl').map((j) => ({ j, ref: refOf(j, back.years, 'last') })).sort(compareRef);
console.log(sel.slice(0, 5).map((x) => `${x.ref.cat} ${x.ref.if} ${x.ref.year} ${x.j.t}`));
const order = ['A+', 'A', 'B', 'C', 'D', 'E', 'NC'];
for (let k = 1; k < sel.length; k++) assert(order.indexOf(sel[k - 1].ref.cat) <= order.indexOf(sel[k].ref.cat));
const subs = {}; back.journals.forEach((j) => { const c = classifySub(j.so); subs[c] = (subs[c] || 0) + 1; });
console.log('soumission', subs);
const plos = back.journals.find((j) => j.t === 'PLoS One');
console.log(plos.li, plos.y[2025], classifySub(plos.so));
// Points SIGAPS : tableaux 3 et 4 de la DGOS (modalités 2025) et exemples du vade-mecum de Nîmes
const sums = { 1: 4, 2: 8, 3: 11, 4: 13, 5: 14, 6: 17, 7: 18, 8: 19, 9: 20, 10: 21 };
for (const [n, sum] of Object.entries(sums)) assert.equal(positionCoefs(+n).reduce((a, b) => a + b, 0), sum, 'somme n=' + n);
assert.deepEqual(positionCoefs(7), [4, 3, 2, 1, 1, 3, 4]);
assert.deepEqual(positionCoefs(10), [4, 3, 2, 1, 1, 1, 1, 1, 3, 4]);
const near = (a, b) => assert(Math.abs(a - b) < 0.001, a + ' ≠ ' + b);
near(sigapsPoints('A', 6, 1).points / 8, 0.235); near(sigapsPoints('A', 6, 2).points / 8, 0.176); near(sigapsPoints('A', 6, 3).points / 8, 0.118);
near((sigapsPoints('A', 6, 1).points + sigapsPoints('A', 6, 2).points + sigapsPoints('A', 6, 3).points), 4.2353); // exemple DGOS
near(sigapsPoints('D', 6, 1).points, 3 * 4 / 17); near(sigapsPoints('D', 6, 1).points + sigapsPoints('D', 6, 2).points, 3 * 7 / 17); // exemple OTSR
near(sigapsPoints('A+', 1, 1).points, 14); near(sigapsPoints('NC', 2, 2).points, 0.5);
for (const n of [1, 2, 3, 4, 5, 6, 9, 30]) near(Array.from({ length: n }, (_, i) => sigapsPoints('B', n, i + 1).points).reduce((a, b) => a + b, 0), 6); // la somme des auteurs = pondération
// Simulation en euros (formules du calculateur these-medecine.fr ; barème d'excellence DGOS 2025 : 1 / 3 / 8)
assert.deepEqual(EXCELLENCE, { none: 0, top20: 1, top10: 3, top1: 8 });
{
  const r = sigapsPoints('A', 6, 1); // 8 × 4 / 17
  const e = merriEuros({ points: r.points, share: r.coef / r.sum, pointValue: 5618, exPoints: 8, exValue: 1853, retrib: 10 });
  near(e.annual, (8 * 4 / 17) * 5618); near(e.excAnnual, (4 / 17) * 8 * 1853); near(e.total, 4 * e.annual + 3 * e.excAnnual);
  near(e.retribAnnual, e.annual / 10); near(e.retribTotal, e.total / 10);
  // la somme sur tous les auteurs redonne pondération × valeur du point (et 8 points d'excellence au total)
  let a = 0, x = 0;
  for (let p = 1; p <= 6; p++) { const q = sigapsPoints('A', 6, p); const m = merriEuros({ points: q.points, share: q.coef / q.sum, pointValue: 100, exPoints: 8, exValue: 10, retrib: 0 }); a += m.annual; x += m.excAnnual; }
  near(a, 800); near(x, 80);
}
console.log('OK');
