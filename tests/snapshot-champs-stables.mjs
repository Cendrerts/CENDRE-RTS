import assert from 'node:assert/strict';
import { command, view } from '../lib/match.mjs';
import { Match } from '../server/match-do.js';
import { RealtimeClient } from '../public/game/realtime.js';
import { resourceChanges, resourceStock } from '../public/game/resource-feedback.js';
import { CendreSim as Sim } from '../public/game/sim.js';

const stableFields = ['upgrades', 'camps', 'watchtowers', 'caches', 'cacheCollectedAt', 'braises', 'bases', 'corpses', 'resourceSpent', 'ragout', 'festin', 'roti', 'fieldKitchens', 'fumets', 'pantries', 'mineWorkerCounts', 'harvestFeedback'];

class Socket {
  messages = [];
  readyState = 1;

  send(raw) {
    this.messages.push(raw);
  }

  serializeAttachment(attachment) {
    this.attachment = structuredClone(attachment);
  }

  deserializeAttachment() {
    return structuredClone(this.attachment);
  }

  receive(raw) {
    this.onmessage({ data: raw });
  }
}

const clock = {
  time: 100000,
  setTimeout(callback) {
    return callback;
  },
  clearTimeout() {},
  setInterval(callback) {
    return callback;
  },
};
clock.Date = { now: () => clock.time };

const sockets = [];
let saved;
const context = {
  storage: {
    async get() {
      return structuredClone(saved);
    },
    async put(key, room) {
      saved = structuredClone(room);
    },
    async setAlarm() {},
  },
  blockConcurrencyWhile(callback) {
    return callback();
  },
  getWebSockets() {
    return sockets;
  },
};

const match = new Match(context, {}, clock);
await match.ready;
const url = (query) => new URL(`https://cendre.test/api/ws?code=ABCDEFG&${query}`);
const player = await match.authenticate(url('action=create&team=0'));
const opponent = await match.authenticate(url('action=join'));

function connectSocket(team = player.team) {
  const socket = new Socket();
  socket.serializeAttachment({ team, closed: false, lastMessageAt: clock.time });
  sockets.push(socket);
  return socket;
}

const socket = connectSocket();
match.snapshot(socket);
const complete = socket.messages.at(-1);
const firstState = JSON.parse(complete).state;
assert(Object.hasOwn(firstState, 'slots'));
assert.equal(typeof firstState.explored, 'string');
assert(Array.isArray(firstState.mines));
const firstView = view(match.sim, player.team, { compactUnits: false });
assert.equal(typeof firstState.visible, 'string');
assert.equal(firstState.visible, firstView.visible);
assert.deepEqual(firstState.mines, firstView.mines);
assert(!Object.hasOwn(firstState, 'minesChanged'));
for (const field of stableFields) {
  assert(Object.hasOwn(firstState, field), field);
  assert.deepEqual(firstState[field], firstView[field], field);
}

clock.time += 100;
match.advance();
const reduced = socket.messages.at(-1);
const reducedState = JSON.parse(reduced).state;
assert(!Object.hasOwn(reducedState, 'slots'));
assert(!Object.hasOwn(reducedState, 'explored'));
assert(!Object.hasOwn(reducedState, 'mines'));
assert(!Object.hasOwn(reducedState, 'minesChanged'));
for (const field of stableFields) {
  assert(!Object.hasOwn(reducedState, field), field);
}
assert(!Object.hasOwn(reducedState, 'visible'));
const savings = complete.length - reduced.length;

const received = [];
const client = new RealtimeClient({
  Socket,
  clock,
  onSnapshot: ({ state }) => received.push(state),
});
const connected = client.connect({ code: player.code, token: player.token });
client.socket.receive(JSON.stringify({ type: 'session', code: player.code, token: player.token }));
client.socket.receive(complete);
await connected;
client.socket.receive(reduced);
assert.equal(received.length, 2);
const expectedExplored = match.sim.explored.map((grid, team) =>
  Array.from(grid, (cell) => team === player.team ? cell : 0),
);
assert.deepEqual(received[0].explored, expectedExplored);
assert.deepEqual(received[1].explored, expectedExplored);
assert.deepEqual(received[1].slots, firstState.slots);
assert.deepEqual(received[1].mines, firstState.mines);
const secondView = view(match.sim, player.team);
for (const field of stableFields) {
  assert.deepEqual(received[1][field], secondView[field], field);
}
const visibleForPlayer = () => match.sim.visible.map((grid, team) =>
  Array.from(grid, (cell) => team === player.team ? cell : 0),
);
assert.deepEqual(received[0].visible, visibleForPlayer());
assert.deepEqual(received[1].visible, received[0].visible);

clock.time = match.room.startAt;
match.sim.rubies[player.team] = 100;
match.snapshot(socket);
client.socket.receive(socket.messages.at(-1));
const beforePurchase = received.at(-1);
const builder = match.sim.units.find((unit) => unit.team === player.team);
const place = match.sim.slots[player.team][0];
Object.assign(builder, { x: place.x, y: place.y });
assert(client.command({ kind: 'construct', type: 'garde_manger', slotId: place.id, workerId: builder.id }, 1));
match.webSocketMessage(socket, client.socket.messages.at(-1));
assert(builder.buildOrder);
Sim.tick(match.sim, 0);
match.snapshot(socket);
const constructed = socket.messages.at(-1);
const builtState = JSON.parse(constructed).state;
assert.equal(builtState.slots[player.team].filter((slot) => slot.occupe).length, 1);
assert(!Object.hasOwn(builtState, 'explored'));
client.socket.receive(constructed);
assert.deepEqual(received.at(-1).slots, builtState.slots);
assert.deepEqual(received.at(-1).explored, expectedExplored);

const expectedSpent = [{ rubies: 100 }, {}];
assert.deepEqual(builtState.resourceSpent, expectedSpent);
for (let snapshot = 0; snapshot < 3; snapshot++) {
  match.snapshot(socket);
  const unchanged = socket.messages.at(-1);
  assert(!Object.hasOwn(JSON.parse(unchanged).state, 'resourceSpent'));
  client.socket.receive(unchanged);
  assert.deepEqual(received.at(-1).resourceSpent, expectedSpent);
}
const purchaseSnapshots = received.slice(received.indexOf(beforePurchase)).map((state) => ({
  stock: resourceStock(state, player.team),
  spent: state.resourceSpent[player.team],
}));
const spending = purchaseSnapshots.slice(1).map((current, index) =>
  resourceChanges(purchaseSnapshots[index], current).filter(({ amount }) => amount < 0),
);
assert.deepEqual(spending, [[{ resource: 'rubies', amount: -100 }], [], [], []]);

const explored = match.sim.explored[player.team];
const newCell = explored.indexOf(0);
assert(newCell >= 0);
explored[newCell] = 1;
expectedExplored[player.team][newCell] = 1;
match.snapshot(socket);
const discovery = socket.messages.at(-1);
const discoveryState = JSON.parse(discovery).state;
assert(!Object.hasOwn(discoveryState, 'slots'));
assert(!Object.hasOwn(discoveryState, 'explored'));
assert(Object.hasOwn(discoveryState, 'exploredAdded'));
client.socket.receive(discovery);
assert.deepEqual(received.at(-1).slots, builtState.slots);
assert.deepEqual(received.at(-1).explored, expectedExplored);

const mineIndex = 1;
match.sim.mines[mineIndex].remaining--;
match.snapshot(socket);
const mining = socket.messages.at(-1);
const minedState = JSON.parse(mining).state;
const minedView = view(match.sim, player.team, { compactUnits: false });
assert(!Object.hasOwn(minedState, 'mines'));
assert.deepEqual(minedState.minesChanged, [[mineIndex, minedView.mines[mineIndex]]]);
const beforeMining = received.at(-1);
client.socket.receive(mining);
assert.deepEqual(received.at(-1).mines, minedView.mines);
assert(!Object.hasOwn(received.at(-1), 'minesChanged'));
assert.deepEqual(beforeMining.mines, firstState.mines);

Sim.spawn(match.sim, 'knight', player.team);
const attacker = match.sim.units.at(-1);
Sim.spawn(match.sim, 'knight', 1 - player.team);
const victim = match.sim.units.at(-1);
Object.assign(victim, { x: attacker.x + 10, y: attacker.y, hp: 1 });
Sim.visibility(match.sim);
assert(Sim.visibleAt(match.sim, player.team, victim.x, victim.y));
command(match.sim, player.team, {
  kind: 'move',
  ids: [attacker.id],
  x: victim.x,
  y: victim.y,
  target: { id: victim.id },
});
Sim.tick(match.sim, 0.05);
assert(victim.hp <= 0);

match.snapshot(socket);
const casualty = socket.messages.at(-1);
const casualtyState = JSON.parse(casualty).state;
const visibleCorpses = view(match.sim, player.team).corpses;
assert.deepEqual(visibleCorpses.map(({ id }) => id), [victim.id]);
assert.deepEqual(casualtyState.corpses, visibleCorpses);
client.socket.receive(casualty);
assert.deepEqual(received.at(-1).corpses, visibleCorpses);

const exploredBeforeMove = explored.slice();
const startX = attacker.x;
const startY = attacker.y;
command(match.sim, player.team, {
  kind: 'move',
  ids: [attacker.id],
  x: 1100,
  y: 1550,
});
let discoveredCell = -1;
for (let tick = 0; tick < 200 && discoveredCell === -1; tick++) {
  Sim.tick(match.sim, 0.05);
  discoveredCell = match.sim.visible[player.team].findIndex((cell, index) =>
    cell === 1 && exploredBeforeMove[index] === 0,
  );
}
assert(attacker.x !== startX || attacker.y !== startY);
assert(discoveredCell >= 0);
match.snapshot(socket);
const movement = socket.messages.at(-1);
const movementState = JSON.parse(movement).state;
assert.equal(typeof movementState.visible, 'string');
assert.equal(movementState.visible, view(match.sim, player.team).visible);
client.socket.receive(movement);
assert.equal(received.at(-1).visible[player.team][discoveredCell], 1);
assert.deepEqual(received.at(-1).visible, visibleForPlayer());

await match.authenticate(url(''), player.token);
const replacement = connectSocket();
match.snapshot(replacement);
const replacementSnapshot = replacement.messages.at(-1);
const replacementState = JSON.parse(replacementSnapshot).state;
assert.deepEqual(replacementState.slots, builtState.slots);
assert.equal(replacementState.explored, view(match.sim, player.team).explored);
assert.equal(replacementState.visible, movementState.visible);
assert(!Object.hasOwn(replacementState, 'minesChanged'));
const disconnectedSocket = client.socket;
disconnectedSocket.onclose();
client.retry();
assert.notEqual(client.socket, disconnectedSocket);
client.socket.receive(JSON.stringify({ type: 'session', code: player.code, token: player.token }));
client.socket.receive(replacementSnapshot);
const replacementView = view(match.sim, player.team, { compactUnits: false });
assert.deepEqual(received.at(-1).visible, visibleForPlayer());
assert.deepEqual(replacementState.mines, replacementView.mines);
assert.deepEqual(received.at(-1).mines, replacementView.mines);
for (const field of stableFields) {
  assert.deepEqual(replacementState[field], replacementView[field], field);
  assert.deepEqual(received.at(-1)[field], replacementView[field], field);
}

match.snapshot(replacement);
const replacementDelta = replacement.messages.at(-1);
client.socket.receive(replacementDelta);
const replacementDeltaState = JSON.parse(replacementDelta).state;
assert(!Object.hasOwn(replacementDeltaState, 'visible'));
assert.deepEqual(received.at(-1).visible, visibleForPlayer());
for (const field of stableFields) {
  assert(!Object.hasOwn(replacementDeltaState, field), field);
  assert.deepEqual(received.at(-1)[field], replacementView[field], field);
}

await match.save();
const restored = new Match(context, {}, clock);
await restored.ready;
restored.snapshot(replacement);
const restoredState = JSON.parse(replacement.messages.at(-1)).state;
assert.deepEqual(restoredState.slots, replacementState.slots);
assert.equal(restoredState.explored, replacementState.explored);
assert.equal(restoredState.visible, replacementState.visible);
assert.deepEqual(restoredState.mines, replacementState.mines);

const opponentSocket = connectSocket(opponent.team);
let opponentState;
const opponentClient = new RealtimeClient({
  Socket,
  clock,
  onSnapshot: ({ state }) => {
    opponentState = state;
  },
});
const opponentConnected = opponentClient.connect({ code: opponent.code, token: opponent.token });
opponentClient.socket.receive(JSON.stringify({ type: 'session', code: opponent.code, token: opponent.token }));

function checkDishes(serverSocket, realtimeClient, team, latestState, sentFields) {
  match.snapshot(serverSocket);
  const snapshot = serverSocket.messages.at(-1);
  const wireState = JSON.parse(snapshot).state;
  const serverView = view(match.sim, team);
  realtimeClient.socket.receive(snapshot);
  for (const field of ['ragout', 'festin', 'roti', 'bouillon', 'banquet', 'peste', 'fumets', 'fieldKitchens']) {
    assert.equal(Object.hasOwn(wireState, field), sentFields.includes(field), field);
    if (sentFields.includes(field)) {
      assert.deepEqual(wireState[field], serverView[field], field);
    }
    assert.deepEqual(latestState()[field], serverView[field], field);
  }
}

const checkPlayer = (sentFields) => checkDishes(
  replacement, client, player.team, () => received.at(-1), sentFields,
);
const checkOpponent = (sentFields) => checkDishes(
  opponentSocket, opponentClient, opponent.team, () => opponentState, sentFields,
);
checkOpponent(['ragout', 'festin', 'bouillon', 'peste', 'fumets', 'fieldKitchens']);
await opponentConnected;

match.sim.ingredients[0].viande = 80;
match.sim.ingredients[1].viande = 80;
command(match.sim, player.team, { kind: 'cookDish', dish: 'ragout' });
command(match.sim, opponent.team, { kind: 'cookDish', dish: 'festin' });
checkPlayer(['ragout', 'fumets']);
checkOpponent(['festin', 'fumets']);
assert.notEqual(received.at(-1).ragout.readyAt, null);
assert.notEqual(opponentState.festin.readyAt, null);
assert.deepEqual(opponentState.ragout, { readyAt: null, expiresAt: 0 });
assert.deepEqual(received.at(-1).festin, { readyAt: null });
checkPlayer([]);
checkOpponent([]);

Sim.tick(match.sim, 20);
checkPlayer(['ragout', 'fumets']);
checkOpponent(['festin', 'fumets']);
assert.equal(received.at(-1).ragout.readyAt, null);
assert(received.at(-1).ragout.expiresAt > match.sim.time);
assert.equal(opponentState.festin.readyAt, null);
assert.deepEqual(opponentState.ragout, { readyAt: null, expiresAt: 0 });
assert.deepEqual(received.at(-1).festin, { readyAt: null });
checkPlayer([]);
checkOpponent([]);

for (const team of [player.team, opponent.team]) {
  match.sim.bases[team].niveau = 2;
  match.sim.ingredients[team].epices = 20;
}
command(match.sim, player.team, { kind: 'cookDish', dish: 'roti' });
command(match.sim, opponent.team, { kind: 'cookDish', dish: 'bouillon' });
checkPlayer(['roti', 'fumets']);
checkOpponent(['bouillon', 'fumets']);
assert.equal(received.at(-1).roti.readyAt, match.sim.time + 20);
assert.equal(opponentState.bouillon.readyAt, match.sim.time + 15);
assert(!Object.hasOwn(received.at(-1), 'bouillon'));
assert(!Object.hasOwn(opponentState, 'roti'));
checkPlayer([]);
checkOpponent([]);

Sim.tick(match.sim, 15);
checkPlayer(['fumets']);
checkOpponent(['bouillon', 'fumets']);
assert.equal(opponentState.bouillon.readyAt, null);
Sim.tick(match.sim, 5);
checkPlayer(['roti', 'fumets']);
checkOpponent(['fumets']);
assert.equal(received.at(-1).roti.readyAt, null);

match.sim.pantries[player.team].stock++;
match.snapshot(replacement);
match.snapshot(opponentSocket);
const pantrySnapshot = replacement.messages.at(-1);
const opponentPantrySnapshot = opponentSocket.messages.at(-1);
assert.deepEqual(JSON.parse(pantrySnapshot).state.pantries, view(match.sim, player.team).pantries);
assert(!Object.hasOwn(JSON.parse(opponentPantrySnapshot).state, 'pantries'));
client.socket.receive(pantrySnapshot);
opponentClient.socket.receive(opponentPantrySnapshot);
assert.equal(received.at(-1).pantries[player.team].stock, match.sim.pantries[player.team].stock);
assert.equal(opponentState.pantries[player.team].stock, null);

const ownMine = player.team;
const ownCount = received.at(-1).mineWorkerCounts[ownMine];
Sim.spawn(match.sim, 'commis', player.team);
match.snapshot(replacement);
match.snapshot(opponentSocket);
const changedCount = replacement.messages.at(-1);
assert.equal(JSON.parse(changedCount).state.mineWorkerCounts[ownMine], ownCount + 1);
assert(!Object.hasOwn(JSON.parse(opponentSocket.messages.at(-1)).state, 'mineWorkerCounts'));
client.socket.receive(changedCount);
assert.equal(received.at(-1).mineWorkerCounts[ownMine], ownCount + 1);
assert(!Object.hasOwn(opponentState.mineWorkerCounts, ownMine));
match.snapshot(replacement);
assert(!Object.hasOwn(JSON.parse(replacement.messages.at(-1)).state, 'mineWorkerCounts'));

const shot = { x: 100.456, y: 200.789, tx: 300.12, ty: 400.98, team: player.team, life: 0.15 };
match.sim.visible[player.team].fill(1);
match.sim.shots = [shot];
match.snapshot(socket);
client.socket.receive(socket.messages.at(-1));
assert.deepEqual(received.at(-1).shots, [
  { x: 100, y: 201, tx: 300, ty: 401, team: player.team },
]);
assert.deepEqual(view(match.sim, player.team).shots, [
  { x: 100.456, y: 200.789, tx: 300.12, ty: 400.98, team: player.team, life: 0.15 },
]);

console.log(`Snapshot stable : ${complete.length} → ${reduced.length} caractères (−${savings}).`);

Sim.spawn(match.sim, 'hero', player.team);
Object.assign(match.sim.units.at(-1), { x: 2000, y: 1100 });
match.sim.rubies[player.team] = 60;
command(match.sim, player.team, { kind: 'fieldKitchen' });
match.sim.visible[opponent.team].fill(0);
checkPlayer(['fieldKitchens']);
checkOpponent([]);
checkPlayer([]);
match.sim.visible[opponent.team].fill(1);
checkOpponent(['fieldKitchens']);
checkOpponent([]);
match.sim.visible[opponent.team].fill(0);
checkOpponent(['fieldKitchens']);
assert.deepEqual(opponentState.fieldKitchens, [null, null]);

for (const base of match.sim.bases) base.niveau = 3;
for (const stock of match.sim.ingredients) {
  Object.assign(stock, { viande: 30, epices: 20, conserves: 15 });
}
command(match.sim, player.team, { kind: 'cookDish', dish: 'banquet' });
command(match.sim, opponent.team, { kind: 'cookDish', dish: 'peste' });
checkPlayer(['banquet', 'fumets']);
checkOpponent(['peste', 'fumets']);
assert.equal(received.at(-1).banquet.readyAt, match.sim.time + 30);
assert.equal(opponentState.peste.readyAt, match.sim.time + 25);
checkPlayer([]);
checkOpponent([]);

const cache = match.sim.caches[0];
const cacheCell = Math.floor(cache.y / Sim.CELL) * Sim.COLS + Math.floor(cache.x / Sim.CELL);
match.sim.visible[player.team][cacheCell] = 1;
match.sim.visible[opponent.team][cacheCell] = 0;
checkPlayer([]);
checkOpponent([]);
Object.assign(cache, { capturingTeam: player.team, progress: 2 });
checkPlayer(['caches']);
checkOpponent([]);
assert.equal(received.at(-1).caches[0].progress, 2);
assert.equal(opponentState.caches[0].progress, 0);
checkPlayer([]);
match.sim.visible[player.team][cacheCell] = 0;
checkPlayer(['caches']);
assert.equal(received.at(-1).caches[0].capturingTeam, -1);

const researchTeam = player.team;
match.sim.rubies[researchTeam] = 450;
const researchBuilding = Sim.buildingsFor(match.sim, researchTeam).find(({ research }) => research);
assert(Sim.construct(match.sim, researchTeam, researchBuilding.id));
match.sim.time += researchBuilding.constructionTime;

// Même avec le bâtiment visible, la recherche ne modifie que le flux privé.
match.sim.visible[opponent.team].fill(1);
match.snapshot(opponentSocket);
assert(!Object.hasOwn(JSON.parse(opponentSocket.messages.at(-1)).state, 'upgrades'));
opponentClient.socket.receive(opponentSocket.messages.at(-1));
assert.equal(opponentState.upgrades[researchTeam], null);
command(match.sim, researchTeam, { kind: 'research', id: 'attaque1' });
for (const transition of ['start', 'parallel', 'unchanged', 'cancel', 'cancelLast']) {
  if (transition === 'parallel') command(match.sim, researchTeam, { kind: 'research', id: 'defense1' });
  if (transition === 'cancelLast') command(match.sim, researchTeam, { kind: 'cancelResearch', id: 'defense1' });
  if (transition === 'cancel') command(match.sim, researchTeam, { kind: 'cancelResearch', id: 'attaque1' });
  match.snapshot(replacement);
  const raw = replacement.messages.at(-1);
  const wire = JSON.parse(raw).state;
  assert.equal(Object.hasOwn(wire, 'upgrades'), transition !== 'unchanged');
  if (wire.upgrades) assert.equal(wire.upgrades[opponent.team], null);
  client.socket.receive(raw);
  assert.deepEqual(received.at(-1).upgrades, view(match.sim, researchTeam).upgrades);
  match.snapshot(opponentSocket);
  const opponentRaw = opponentSocket.messages.at(-1);
  assert(!Object.hasOwn(JSON.parse(opponentRaw).state, 'upgrades'));
  opponentClient.socket.receive(opponentRaw);
  assert.equal(opponentState.upgrades[researchTeam], null);
}

const spellTeam = opponent.team;
match.sim.rubies[spellTeam] = 1000;
const altar = Sim.buildingsFor(match.sim, spellTeam).find(({ id }) => id === 'autel_peste');
assert(Sim.construct(match.sim, spellTeam, altar.id));
match.sim.time += altar.constructionTime;

assert.equal(opponentState.upgrades[spellTeam].ralentissement, 1);
{
  const id = 'poison';
  command(match.sim, spellTeam, { kind: 'research', id });
  for (const transition of ['start', 'unchanged', 'finish']) {
    if (transition === 'finish') {
      const readyAt = match.sim.upgrades[spellTeam].recherches[0].readyAt;
      match.sim.time = readyAt - 0.05;
      Sim.tick(match.sim, 0.05);
      assert.equal(match.sim.upgrades[spellTeam][id], 1);
    }
    match.snapshot(opponentSocket);
    const ownRaw = opponentSocket.messages.at(-1);
    const wire = JSON.parse(ownRaw).state;
    assert.equal(Object.hasOwn(wire, 'upgrades'), transition !== 'unchanged');
    if (wire.upgrades) assert.equal(wire.upgrades[player.team], null);
    opponentClient.socket.receive(ownRaw);
    assert.deepEqual(opponentState.upgrades, view(match.sim, spellTeam).upgrades);

    match.snapshot(replacement);
    const rivalRaw = replacement.messages.at(-1);
    assert(!Object.hasOwn(JSON.parse(rivalRaw).state, 'upgrades'));
    client.socket.receive(rivalRaw);
    assert.equal(received.at(-1).upgrades[spellTeam], null);
  }
}

Sim.spawn(match.sim, 'mage', spellTeam);
Sim.spawn(match.sim, 'knight', player.team);
const [shaman, guard] = match.sim.units.slice(-2);
Object.assign(shaman, { x: 870, y: 850, target: guard, hold: true });
Object.assign(guard, { x: 950, y: 850, hold: true, cool: 100 });
Sim.visibility(match.sim);
Sim.tick(match.sim, 0.05);
command(match.sim, spellTeam, { kind: 'castSpell', spell: 'ralentissement', casterIds: [shaman.id], targetId: guard.id });
command(match.sim, spellTeam, { kind: 'castAbility', ability: 'poison', ids: [shaman.id], x: guard.x, y: guard.y });
for (let tick = 0; tick < 40; tick++) Sim.tick(match.sim, 0.05);
assert(guard.slowUntil > match.sim.time && guard.poisonUntil > match.sim.time);
match.snapshot(replacement);
client.socket.receive(replacement.messages.at(-1));
const afflicted = received.at(-1).units.find(({ id }) => id === guard.id);
const publicGuard = view(match.sim, player.team).units.find(({ id }) => id === guard.id);
for (const field of ['slowUntil', 'poisonUntil']) {
  assert.equal(afflicted[field], publicGuard[field]);
  assert(Math.abs(afflicted[field] - guard[field]) <= 0.051);
}
assert.equal(received.at(-1).upgrades[spellTeam], null);
match.sim.time = guard.poisonUntil - 0.05;
Sim.tick(match.sim, 0.05);
match.snapshot(replacement);
client.socket.receive(replacement.messages.at(-1));
const recovered = received.at(-1).units.find(({ id }) => id === guard.id);
assert.equal(recovered.slowUntil, undefined);
assert.equal(recovered.poisonUntil, undefined);
