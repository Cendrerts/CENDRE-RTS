import assert from 'node:assert/strict';
import { view } from '../lib/match.mjs';
import { RealtimeClient } from '../public/game/realtime.js';
import { CendreSim as Sim } from '../public/game/sim.js';
import { Horloge } from '../scripts/latence-duel.mjs';
import { Match } from '../server/match-do.js';

const team = 0;
const code = 'ABCDEFG';
const clock = new Horloge();
const match = new Match({
  storage: { get: async () => null },
  blockConcurrencyWhile: (callback) => callback(),
}, {}, clock);
await match.ready;
match.room = { code, started: false, startAt: 0, players: [{ team, seq: 0 }] };
match.sim = Sim.create();
Sim.spawn(match.sim, 'knight', team);

class Socket {
  peer = {
    deserializeAttachment: () => ({ team }),
    send: (raw) => {
      this.raw = raw;
    },
  };

  receive(message) {
    this.onmessage({ data: JSON.stringify(message) });
  }

  close() {
    this.onclose();
  }
}

let decoded;
const client = new RealtimeClient({
  Socket,
  clock,
  now: () => clock.temps,
  onSnapshot: ({ state }) => {
    decoded = state.units;
  },
});
const connected = client.connect({ code, token: 'test' });

function snapshot({ reset = false, changed = false } = {}) {
  const knownIds = decoded?.map(({ id }) => id);
  const socket = client.socket;
  match.snapshot(socket.peer);
  const message = JSON.parse(socket.raw);
  const expected = view(match.sim, team, { compactUnits: false }).units;
  const expectedIds = expected.map(({ id }) => id);

  assert.equal(Object.hasOwn(message.state, 'resetUnits'), reset);
  if (reset) assert.equal(message.state.resetUnits, true);
  if (reset || changed) {
    assert.deepEqual(message.state.unitIds, expectedIds);
  } else {
    assert(!Object.hasOwn(message.state, 'unitIds'));
    assert.deepEqual(expectedIds, knownIds);
    for (const { id } of message.state.units) {
      assert(knownIds.includes(id), `Delta sans unitIds pour l’unité inconnue ${id}`);
    }
  }

  socket.onmessage({ data: socket.raw });
  assert.deepEqual(decoded, expected);
  return message.state;
}

const firstSocket = client.socket;
firstSocket.receive({ type: 'session', code, token: 'test' });
snapshot({ reset: true });
await connected;

assert.deepEqual(snapshot().units, []);
const unit = match.sim.units.find((entry) => entry.team === team);
unit.meleeRemainder = { x: 0.25, y: -0.5 };
const visibleUnit = view(match.sim, team).units.find((entry) => entry.id === unit.id);
assert(visibleUnit);
assert(!Object.hasOwn(visibleUnit, 'meleeRemainder'));
assert.deepEqual(snapshot().units, []);
unit.hold = true;
assert.deepEqual(snapshot().units, [{ id: unit.id, hold: true }]);
unit.hold = false;
assert.deepEqual(snapshot().units, [{ id: unit.id, unset: ['hold'] }]);

unit.hp = 0;
Sim.tick(match.sim, 0.05);
assert(!snapshot({ changed: true }).unitIds.includes(unit.id));

Sim.spawn(match.sim, 'knight', team);
const spawned = match.sim.units.at(-1);
assert(snapshot({ changed: true }).unitIds.includes(spawned.id));
const previousOrder = decoded.map(({ id }) => id);
match.sim.units.reverse();
const reordered = snapshot({ changed: true });
assert.deepEqual(reordered.unitIds, previousOrder.toReversed());
assert.deepEqual(reordered.units, []);
assert.deepEqual(snapshot().units, []);

firstSocket.close();
await clock.avancer(500);
assert.notEqual(client.socket, firstSocket);
assert.deepEqual(snapshot({ reset: true }).unitIds, reordered.unitIds);
assert.deepEqual(snapshot().units, []);

assert.throws(() => {
  client.socket.receive({ type: 'snapshot', team, state: { units: [{ id: unit.id, hold: true }] } });
}, /unité inconnue sans unitIds/);
client.close();
