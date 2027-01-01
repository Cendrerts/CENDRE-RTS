import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('../scripts/alloc-sim.mjs', import.meta.url));
const output = execFileSync(process.execPath, [script, '--ticks', '200'], { encoding: 'utf8' });
assert.match(output, /200 ticks/);
const metrics = output.match(/moyenne ([\d.]+) Ko\/tick, p95 ([\d.]+) Ko\/tick, total ([\d.]+) Ko/);
assert.ok(metrics, output);
const [mean, p95, total] = metrics.slice(1).map(Number);
for (const value of [mean, p95, total]) {
  assert.ok(Number.isFinite(value) && value > 0, output);
}
assert.ok(Math.abs(total / 200 - mean) < 0.01, output);
