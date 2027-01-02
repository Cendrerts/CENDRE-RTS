import assert from 'node:assert/strict';
import { diagnose } from '../scripts/mouvement-diag.mjs';

const melee = diagnose(4, 8);
assert.equal(melee.total, 16);
assert.equal(melee.blocked, 0);
const frisson = melee.table['Frisson (/s lente)'];
assert.ok(frisson.moyenne <= 1.2, `Frisson moyen de ${frisson.moyenne}/s lente`);
assert.ok(frisson.p95 <= 3, `Frisson p95 de ${frisson.p95}/s lente`);
