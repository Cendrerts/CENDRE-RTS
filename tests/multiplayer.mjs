import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { handle, pack, unpack, view, command } from '../lib/match.mjs';
import { CendreSim as S } from '../public/game/sim.js';
import { restorePrivateAbilities } from '../public/game/snapshot-units.js';
import { decodeSnapshotFog } from '../public/game/snapshot-fog.js';
const sql = new DatabaseSync(':memory:');
sql.exec(
  'CREATE TABLE matches(code TEXT PRIMARY KEY,data TEXT NOT NULL,revision INTEGER NOT NULL DEFAULT 0,expires INTEGER NOT NULL)',
);
const db = {
  prepare(q) {
    return {
      bind(...args) {
        return {
          async run() {
            return { meta: sql.prepare(q).run(...args) };
          },
          async first() {
            return sql.prepare(q).get(...args);
          },
        };
      },
    };
  },
};
const prepareBuilder = (code, amount) => {
  const row = JSON.parse(sql.prepare('SELECT data FROM matches WHERE code=?').get(code).data);
  const state = unpack(row.state);
  state.rubies[0] += amount;
  const worker = state.units.find((unit) => unit.team === 0);
  const slot = state.slots[0][0];
  Object.assign(worker, { x: slot.x, y: slot.y });
  const order = { kind: 'construct', type: 'garde_manger', slotId: slot.id, workerId: worker.id };
  row.state = pack(state);
  sql.prepare('UPDATE matches SET data=? WHERE code=?').run(JSON.stringify(row), code);
  return order;
};
const now = 100000,
  a = await handle(db, { action: 'create', team: 0 }, now),
  b = await handle(db, { action: 'join', code: a.code }, now + 10);
assert.equal(b.team, 1);
assert.equal(b.status, 'countdown');
await assert.rejects(handle(db, { action: 'join', code: a.code }, now + 20), /complet/);
await assert.rejects(
  handle(db, { action: 'sync', code: a.code, token: 'fake' }, now + 20),
  /Session inconnue/,
);
const sync = (who, extra = {}, time = now + 4000) =>
  handle(db, { action: 'sync', code: a.code, token: who.token, ...extra }, time);
let r = await sync(a);
decodeSnapshotFog(r.state, r.team);
assert.equal(r.status, 'playing');
assert.equal(r.state.units.length, 1);
assert.equal(r.state.units[0].type, 'commis');
assert(r.state.units.every((u) => u.team === 0));
assert.equal(r.state.rubies[1], 0);
assert(r.state.visible[1].every((v) => v === 0));
await sync(a, { seq: 1, command: { kind: 'recruit', type: 'commis' } });
r = await sync(a, { seq: 1, command: { kind: 'recruit', type: 'commis' } });
assert.equal(r.state.units.length, 1);
assert.equal(r.state.queues[0].length, 1);
assert.equal(r.state.queues[0][0].remaining, S.stats('commis', 0).production);
const results = await Promise.all([
  sync(a, { seq: 2, command: { kind: 'recruit', type: 'knight' } }),
  sync(b, { seq: 1, command: { kind: 'recruit', type: 'archer' } }),
]);
assert.equal(results[0].state.units.length, 1);
assert.equal(results[0].state.queues[0].length, 1);
assert(results[0].error);
assert(results[1].error);
assert.equal(results[1].state.units.length, 1);
const read = () =>
  unpack(JSON.parse(sql.prepare('SELECT data FROM matches WHERE code=?').get(a.code).data).state);
let s = read(),
  enemy = s.units.find((u) => u.team === 1),
  enemyPath = enemy.path;
await sync(a, { seq: 3, command: { kind: 'move', ids: [enemy.id], x: 800, y: 400 } });
assert.deepEqual(read().units.find((u) => u.id === enemy.id).path, enemyPath);
const construct = prepareBuilder(a.code, 100);
r = await sync(a, {
  seq: 4,
  command: construct,
});
assert(!r.error);
assert(r.state.units[0].buildOrder);
assert(r.state.slots[0].every((slot) => !slot.occupe));
r = await sync(a, { seq: 5, command: { kind: 'recruit', type: 'knight' } }, now + 4100);
assert(r.error);
assert.equal(r.state.queues[0].length, 1);
const chantier = r.state.slots[0].find((slot) => slot.occupe);
assert.ok(Math.abs(chantier.batiment.readyAt - (r.state.time + 20)) < 0.1);
const paidBalance = r.state.rubies[0];
r = await sync(a, { seq: 6, command: { kind: 'cancelConstruction', slotId: chantier.id } }, now + 4100);
assert(!r.error);
assert.equal(r.state.rubies[0], paidBalance + 100);
assert(r.state.slots[0].every((slot) => !slot.occupe));
r = await sync(a, {}, now + 16000);
assert.equal(r.status, 'disconnected');
const time = r.state.time;
r = await sync(a, {}, now + 17000);
assert(r.state.time > time, 'HTTP fallback also continues during disconnect');
await sync(b, {}, now + 17000);
r = await sync(a, {}, now + 17500);
assert.equal(r.status, 'playing');
await handle(db, { action: 'leave', code: a.code, token: b.token }, now + 18000);
r = await sync(a, {}, now + 18100);
assert.equal(r.state.winner, 0);
await handle(db, { action: 'leave', code: a.code, token: a.token }, now + 18200);
assert.equal((await sync(b, {}, now + 18300)).state.winner, 0);
const wait = await handle(db, { action: 'create' }, now);
await handle(db, { ...wait, action: 'leave' }, now + 100);
await assert.rejects(handle(db, { action: 'join', code: wait.code }, now + 200), /fermé/);
s = S.create();
s.units[0].target = s.units[1];
s.units[1].target = s.units[0];
const restored = unpack(pack(s));
assert.equal(restored.units[0].target, restored.units[1]);
assert.equal(restored.units[1].target, restored.units[0]);
s.units[1].x = S.groves[0].x;
s.units[1].y = S.groves[0].y;
s.watchtowers[0].owner = 0;
S.visibility(s);
assert(!view(s, 0).units.some((u) => u.id === s.units[1].id));
assert.throws(() => command(s, 0, { kind: 'move', ids: [1], x: NaN, y: 10 }));
assert.throws(() => command(s, 0, { kind: 'recruit', type: '__proto__' }));
console.log(
  'PASS: rooms, authentication, capacity, concurrent commands, ownership, deduplication, fog filtering, reconnect, surrender and immutable outcome, cancellation, serialization.',
);

const c = await handle(db, { action: 'create' }, now),
  d = await handle(db, { action: 'join', code: c.code }, now + 10);
const cr = await handle(
  db,
  {
    action: 'sync',
    code: c.code,
    token: c.token,
    seq: 1,
    command: { kind: 'recruit', type: 'commis' },
  },
  now + 4000,
);
assert.equal(cr.state.units.filter((u) => u.type === 'commis').length, 1);
assert.equal(cr.state.queues[0][0].remaining, S.stats('commis', 0).production);
const dr = await handle(
  db,
  {
    action: 'sync',
    code: c.code,
    token: d.token,
    seq: 1,
    command: { kind: 'recruit', type: 'commis' },
  },
  now + 4000,
);
assert(!dr.error);
assert.equal(dr.state.queues[1][0].type, 'commis');
assert.equal(dr.state.queues[1][0].remaining, S.stats('commis', 1).production);
assert.equal(cr.state.queues[1].length, 0);

// Multiple commands processed in one transaction, in order, without duplicate spend.
const ba = await handle(db, { action: 'create', team: 0 }, now),
  bb = await handle(db, { action: 'join', code: ba.code }, now + 10);
const batchConstruct = prepareBuilder(ba.code, 100);
const batch = [
  { seq: 1, command: batchConstruct },
  { seq: 2, command: { kind: 'recruit', type: 'knight' } },
  { seq: 3, command: { kind: 'recruit', type: 'commis' } },
];
const batchInput = { action: 'sync', code: ba.code, token: ba.token, commands: batch };
const first = await handle(db, batchInput, now + 4000);
assert.match(first.error, /Recrutement impossible/);
assert.equal(first.ack, 3);
assert.equal(first.state.rubies[0], 160);
assert(first.state.units[0].buildOrder);
assert.deepEqual(first.state.queues[0].map((job) => job.type), ['commis']);
const again = await handle(db, batchInput, now + 6500);
assert.equal(again.state.rubies[0], 60);
assert.equal(again.state.queues[0].length, 1);
const rejected = await handle(
  db,
  {
    ...batchInput,
    commands: [
      { seq: 4, command: { kind: 'recruit', type: 'mage' } },
      { seq: 5, command: { kind: 'hold', ids: [first.state.units[0].id] } },
    ],
  },
  now + 6500,
);
assert(rejected.error);
assert.equal(rejected.ack, 5);
assert(rejected.state.units[0].hold);
console.log(
  'PASS: ordered command batches, deduplication, spend-once, error isolation and acknowledgement.',
);

const mirrorFactions = ['rats', 'rats'];
const mirrorHost = await handle(db, { action: 'create', factions: mirrorFactions }, now);
const mirrorGuest = await handle(db, {
  action: 'join',
  code: mirrorHost.code,
  factions: ['cuistots', 'cuistots'],
}, now + 10);
assert.equal(mirrorHost.team, 0);
assert.equal(mirrorGuest.team, 1);
assert.deepEqual(mirrorGuest.state.factions, mirrorFactions);
const mirrorSnapshot = await handle(db, {
  action: 'sync',
  code: mirrorHost.code,
  token: mirrorHost.token,
}, now + 4000);
assert.deepEqual(mirrorSnapshot.state.factions, mirrorFactions);
assert.equal(mirrorSnapshot.state.festin.readyAt, null);
await assert.rejects(
  handle(db, { action: 'create', factions: ['rats'] }, now),
  (error) => error.status === 400,
);

// Le transport HTTP renvoie les nouvelles échéances à l'équipe qui a activé le boost.
const mirrorRow = JSON.parse(sql.prepare('SELECT data FROM matches WHERE code=?').get(mirrorHost.code).data);
const mirrorState = unpack(mirrorRow.state);
mirrorState.bases[0].niveau = 2;
mirrorState.rubies[0] = 200;
mirrorRow.state = pack(mirrorState);
sql.prepare('UPDATE matches SET data=? WHERE code=?').run(JSON.stringify(mirrorRow), mirrorHost.code);
const boostSync = (participant, extra = {}) => handle(db, {
  action: 'sync', code: mirrorHost.code, token: participant.token, ...extra,
}, now + 4000);
const activated = await boostSync(mirrorHost, { seq: 1, command: { kind: 'towerBoost' } });
assert.equal(activated.error, null);
assert.equal(activated.state.rubies[0], 50);
const { readyAt } = activated.state.towerBoost[0];
assert.equal(readyAt, activated.state.time + 60);
assert.equal((await boostSync(mirrorHost, { towerBoostReadyAt: readyAt })).state.towerBoost, undefined);
assert.equal((await boostSync(mirrorGuest)).state.towerBoost, undefined);
assert.deepEqual((await boostSync(mirrorHost)).state.towerBoost, activated.state.towerBoost);

const shieldRoom = await handle(db, { action: 'create' }, now);
const shieldOpponent = await handle(db, { action: 'join', code: shieldRoom.code }, now + 10);
const roomRow = JSON.parse(sql.prepare('SELECT data FROM matches WHERE code=?').get(shieldRoom.code).data);
const prepared = unpack(roomRow.state);
prepared.upgrades[0].bouclier = 1;
S.spawn(prepared, 'knight', 0);
const shieldGuard = prepared.units.at(-1);
Object.assign(shieldGuard, { x: 850, y: 850 });
Object.assign(prepared.units.find(({ team }) => team === 1), { x: 930, y: 850 });
S.visibility(prepared);
roomRow.state = pack(prepared);
sql.prepare('UPDATE matches SET data=? WHERE code=?').run(JSON.stringify(roomRow), shieldRoom.code);
const shieldSync = (who, extra) => handle(db, {
  action: 'sync', code: shieldRoom.code, token: who.token, abilityVersion: null, ...extra,
}, now + 4000);
const initialShield = await shieldSync(shieldRoom);
const castShield = await shieldSync(shieldRoom, {
  abilityVersion: initialShield.abilityVersion,
  seq: 1,
  command: { kind: 'unitAbility', ability: 'shield', ids: [shieldGuard.id] },
});
assert.notEqual(castShield.abilityVersion, initialShield.abilityVersion);
assert.equal(castShield.state.upgrades[0].bouclier, 1);
assert.ok(castShield.state.units.find(({ id }) => id === shieldGuard.id).shieldReadyAt > 0);
const unchanged = await shieldSync(shieldRoom, { abilityVersion: castShield.abilityVersion });
assert.equal(unchanged.abilityVersion, castShield.abilityVersion);
assert.equal(unchanged.state.upgrades, undefined);
assert.equal(unchanged.state.units.find(({ id }) => id === shieldGuard.id).shieldReadyAt, undefined);
restorePrivateAbilities(unchanged.state, castShield.state);
assert.deepEqual(unchanged.state.upgrades, castShield.state.upgrades);
assert.deepEqual(unchanged.state.units, castShield.state.units);
const shieldOpponentSnapshot = await shieldSync(shieldOpponent);
assert.equal(shieldOpponentSnapshot.state.upgrades[0], null);
const observed = shieldOpponentSnapshot.state.units.find(({ id }) => id === shieldGuard.id);
assert.ok(observed.shieldUntil > 0);
assert.equal(observed.shieldReadyAt, undefined);
