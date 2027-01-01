import assert from 'node:assert/strict';
import { diagnose } from '../scripts/mouvement-diag.mjs';

const result = diagnose(3, 6);
assert.equal(result.total, 6);
assert.equal(result.arrived, 6);
assert.ok(result.first > 0);
assert.ok(Number.isFinite(result.ratio) && result.ratio >= 1);
assert.equal(Object.keys(result.table).length, 4);
for (const [name, row] of Object.entries(result.table)) {
  for (const key of ['moyenne', 'p95', 'max']) {
    assert.ok(Number.isFinite(row[key]) && row[key] >= 0, `${name} — ${key}`);
  }
  assert.ok(row.p95 <= row.max);
}
