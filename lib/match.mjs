import { CendreSim as S } from '../public/game/sim.js';
import { trackResourceSpend, spendingCommands } from '../public/game/resource-feedback.js';
import { encodeFogGrid } from '../public/game/snapshot-fog.js';
import { omitSnapshotUnitDefaults, PRIVATE_UNIT_ABILITY_FIELDS } from '../public/game/snapshot-units.js';
export class MatchError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}
const fail = (message, status) => {
  throw new MatchError(message, status);
};
export function createMatchState(factions) {
  if (factions !== undefined && !S.validFactions(factions)) {
    fail('Deux factions valides sont nécessaires.');
  }
  return S.create({ factions });
}

export function pack(s) {
  return JSON.stringify(s, (k, v) =>
    k === 'target'
      ? S.targetReference(v)
      : v instanceof Uint8Array
        ? Array.from(v)
        : v,
  );
}
export function unpack(raw) {
  const s = S.migrateState(JSON.parse(raw));
  s.visible = s.visible.map((v) => Uint8Array.from(v));
  s.explored = s.explored.map((v) => Uint8Array.from(v));
  for (const unit of s.units) unit.target = S.resolveTarget(s, unit.target);
  return s;
}
export function view(s, t, { compactUnits = true, normalizeUnitOrders = true, compactShots = false } = {}) {
  function roundUnitNumbers(value) {
    if (typeof value === 'number' && Number.isFinite(value) && !Number.isInteger(value)) {
      return Math.round(value * 10) / 10;
    }
    if (Array.isArray(value)) {
      return value.map(roundUnitNumbers);
    }
    if (value && typeof value === 'object') {
      return Object.fromEntries(
        Object.entries(value).map(([key, item]) => [key, roundUnitNumbers(item)]),
      );
    }
    return value;
  }

  const cooks = S.isCooks(s, t);
  const kitchen = S.abilityState(s, t);
  const boost = s.towerBoost?.[t];
  const boosted = s.bases.map((_, team) => S.towerBoostActive(s, team));
  const productionBoost = (team) => boosted[team] && S.isRats(s, team);
  const hasCustomFactions = !S.isCooks(s, 0) || !S.isRats(s, 1);
  const abilitySignals = S.abilitySignals(s, t);
  const visibleShots = s.shots.filter((shot) =>
    S.visibleAt(s, t, shot.x, shot.y) && S.visibleAt(s, t, shot.tx, shot.ty),
  );
  return {
    ...(abilitySignals.length ? { abilitySignals } : {}),
    ...(s.teamAbilityReadyAt?.[t] ? { teamAbilityReadyAt: { [t]: s.teamAbilityReadyAt[t] } } : {}),
    ...(hasCustomFactions ? { factions: [...s.factions] } : {}),
    ...(boost?.readyAt ? { towerBoost: s.bases.map((_, team) => team === t ? { ...boost } : null) } : {}),
    slots: S.ensureSlots(s).map((slots) =>
      slots
        .filter((slot) => slot.team === t || S.visibleAt(s, t, slot.x, slot.y))
        .map((slot) => {
          const { rally, batiment, ...visibleSlot } = slot;
          if (slot.team === t && rally) visibleSlot.rally = rally;
          if (batiment) {
            const { lastDamageEventAt, ...building } = batiment;
            if (productionBoost(slot.team) && !S.isUnderConstruction(s, slot) &&
                S.buildingProfile(s, slot.team, building.type)?.recruits?.length) {
              building.towerBoosted = true;
            }
            visibleSlot.batiment = building;
          } else {
            visibleSlot.batiment = null;
          }
          return visibleSlot;
        }),
    ),
    upgrades: [0, 1].map((team) => team === t ? s.upgrades[team] : null),
    queues: [0, 1].map((i) => (i === t ? s.queues?.[i] || [] : [])),
    mineWorkerCounts: S.mineWorkerCounts(s, t),
    harvestFeedback: s.time - s.harvestFeedback?.[t]?.time < 5 ? s.harvestFeedback[t] : null,
    idleWorkerIds: S.idleWorkers(s, t).map((unit) => unit.id),
    time: s.time,
    braises: s.braises,
    pantries: s.pantries.map(({ x, y, stock }, team) => ({ x, y, stock: team === t ? stock : null })),
    fieldKitchens: s.fieldKitchens.map((kitchen, team) => {
      if (!kitchen || (team !== t && !S.canSee(s, t, kitchen))) return null;
      const { lastDamageEventAt, ...visibleKitchen } = kitchen;
      return visibleKitchen;
    }),
    ragout: cooks ? { ...kitchen.ragout } : { readyAt: null, expiresAt: 0 },
    festin: !cooks ? { ...kitchen.festin } : { readyAt: null },
    ...(cooks ? {
      roti: { ...kitchen.roti },
      banquet: { ...kitchen.banquet },
      fieldKitchenReadyAt: kitchen.fieldKitchenReadyAt ?? 0,
    } : {
      bouillon: { ...kitchen.bouillon },
      peste: { ...kitchen.peste },
      kingFeastReadyAt: kitchen.kingFeastReadyAt ?? 0,
      kingFeastReason: S.kingFeastBlockReason(s, t),
    }),
    fumets: S.fumets(s).map(({ team, x, y, at }) => ({
      team, x: Math.round(x), y: Math.round(y),
      ...(at === 'campagne' ? { at: 'campagne' } : {}),
    })),
    corpses: (s.corpses || []).filter((corpse) => S.visibleAt(s, t, corpse.x, corpse.y)),
    devourEvents: (s.devourEvents || []).filter((event) => S.visibleAt(s, t, event.x, event.y)),
    buildFailures: (s.buildFailures || []).filter((event) => event.team === t && s.time - event.time < 5),
    damageEvents: (s.damageEvents || []).filter((event) => event.team === t && s.time - event.time < 2),
    winner: s.winner,
    ...(s.winner !== null ? { matchCounters: S.matchStats(s).teams } : {}),
    ingredients: s.ingredients.map((stock, team) => team === t ? { ...stock } : { viande: 0, epices: 0, conserves: 0 }),
    camps: s.camps.map((camp) => ({
      ...camp,
      respawnAt: S.visibleAt(s, t, camp.x, camp.y) ? camp.respawnAt : null,
    })),
    monsters: s.monsters.filter((monster) => monster.hp > 0 && S.canSee(s, t, monster)).map((monster) => ({ ...monster, path: [], targetId: null })),
    resourceSpent: [0, 1].map((team) => team === t ? { ...s.resourceSpent?.[team] } : {}),
    rubies: s.rubies.map((g, i) => (i === t ? g : 0)),
    units: s.units
      .filter((u) => S.canSee(s, t, u))
      .map(({
        attackDestination,
        autoTargetId,
        chasing,
        buildOrder,
        cool,
        followId,
        harvestAfterBuild,
        lastAttackAt,
        lastAttackTargetId,
        lastDamageAt,
        lastDamageEventAt,
        lastRetargetAt,
        manual,
        meleeRemainder,
        repath,
        retreat,
        scavengeDisabled,
        casting,
        dodge,
        abilityReadyAt,
        poisonFrom,
        pendingPoint,
        pendingSpell,
        slowReadyAt,
        poisonReadyAt,
        poisonSource,
        healRate,
        groupHealReadyAt,
        shieldReadyAt,
        spawnedAt,
        stuck,
        target,
        ...u
      }) => {
        let harvest = null;
        if (u.team === t && u.harvest) {
          const { elapsed, ...visibleHarvest } = u.harvest;
          harvest = visibleHarvest;
        }
        const unit = roundUnitNumbers({
          ...u,
          hp: Math.round(u.hp),
          ...(u.team === t && buildOrder ? { buildOrder } : {}),
          ...(u.team === t && scavengeDisabled ? { scavengeDisabled } : {}),
          ...(u.team === t && casting ? { casting: { end: casting.end } } : {}),
          ...(u.team === t && abilityReadyAt ? { abilityReadyAt } : {}),
          ...(u.team === t && pendingPoint ? { pendingPoint } : {}),
          ...(u.team === t && pendingSpell ? { pendingSpell } : {}),
          ...(u.team === t && poisonReadyAt != null ? { poisonReadyAt } : {}),
          ...(u.team === t && groupHealReadyAt != null ? { groupHealReadyAt } : {}),
          ...(u.team === t && shieldReadyAt != null ? { shieldReadyAt } : {}),
          path: [],
          orderQueue: u.team === t ? u.orderQueue ?? [] : [],
          ...(normalizeUnitOrders ? {
            queueActive: u.queueActive ?? false,
            patrol: u.patrol ?? null,
          } : {}),
          harvest,
          ...(u.harvest && boosted[u.team] && S.isCooks(s, u.team) ? { towerBoosted: true } : {}),
          cargo: u.team === t ? u.cargo : 0,
        });
        return compactUnits ? omitSnapshotUnitDefaults(unit) : unit;
      }),
    bases: s.bases.map(({ lastDamageEventAt, ...base }) => {
      const visible = S.canSee(s, t, base);
      if (base.team !== t) delete base.rally;
      if (!visible) {
        delete base.niveau;
        delete base.readyAt;
      }
      return {
        ...base,
        hp: visible ? base.hp : base.max,
        ...(visible && boosted[base.team] && base.hp > 0 ? { towerBoosted: true } : {}),
      };
    }),
    mines: s.mines.map(({ site, ...mine }) => {
      const visible = mine.owner === t || S.visibleAt(s, t, mine.x, mine.y);
      const depot = !!(mine.depot && site &&
        (mine.owner === t || S.visibleAt(s, t, site.x, site.y)));
      if (site) {
        const { x, y, lastDamageEventAt, ...building } = site;
        if (depot && productionBoost(mine.owner) && !S.isDepotUnderConstruction({ ...mine, site })) {
          building.towerBoosted = true;
        }
        mine.site = depot ? { x, y, ...building } : { x, y };
      }
      return { ...mine, owner: visible || depot ? mine.owner : -1, depot };
    }),
    cacheCollectedAt: s.cacheCollectedAt.map((time, team) => team === t ? time : null),
    caches: s.caches.map((cache) => {
      const visible = S.visibleAt(s, t, cache.x, cache.y);
      return {
        ...cache,
        progress: visible ? cache.progress : 0,
        capturingTeam: visible ? cache.capturingTeam : -1,
      };
    }),
    watchtowers: s.watchtowers.map((tower) => ({
      ...tower,
      progress: S.visibleAt(s, t, tower.x, tower.y) ? tower.progress : 0,
      capturingTeam: S.visibleAt(s, t, tower.x, tower.y) ? tower.capturingTeam : -1,
    })),
    splashImpacts: s.splashImpacts.filter(impact => S.visibleAt(s, t, impact.x, impact.y)),
    shots: compactShots ? visibleShots.map(({ x, y, tx, ty, team }) => ({
      x: Math.round(x),
      y: Math.round(y),
      tx: Math.round(tx),
      ty: Math.round(ty),
      team,
    })) : visibleShots,
    visible: encodeFogGrid(s.visible[t]),
    explored: encodeFogGrid(s.explored[t]),
  };
}
export function command(s, t, c) {
  if (spendingCommands.has(c.kind)) return trackResourceSpend(s, t, () => applyCommand(s, t, c));
  return applyCommand(s, t, c);
}
function applyCommand(s, t, c) {
  if (c.kind === 'towerBoost') {
    const result = S.activateTowerBoost(s, t);
    if (!result.ok) fail(result.reason);
    return;
  }
  if (c.kind === 'kingFeast') {
    const result = S.kingFeast(s, t);
    if (!result.ok) fail(result.reason);
    return;
  }
  if (s.winner !== null && c.kind !== 'unitAbility') return;
  const ids = [];
  if (Array.isArray(c.ids)) {
    const livingTeamIds = new Set();
    for (const unit of s.units) {
      if (unit.team === t && unit.hp > 0) livingTeamIds.add(unit.id);
    }
    for (const id of c.ids) {
      if (livingTeamIds.delete(id)) ids.push(id);
    }
  }
  if (c.kind === 'dodgeAbility') {
    S.dodgeAbility(s, t, { ids, x: c.x, y: c.y });
  } else if (c.kind === 'castAbility') {
    const reason = S.castAbility(s, t, { ...c, ids });
    if (reason) fail(reason);
  } else if (c.kind === 'unitAbility') {
    const { reason } = S.unitAbility(s, t, c.ability, ids);
    if (reason) fail(reason);
  } else if (c.kind === 'cookDish') {
    const result = S.cookDish(s, t, c.dish, { at: c.at });
    if (!result.ok) fail(result.reason);
  } else if (c.kind === 'fieldKitchen') {
    const result = S.fieldKitchen(s, t);
    if (!result.ok) fail(result.reason);
  } else if (c.kind === 'setRally') {
    if (!S.setRally(s, t, c)) fail('Ralliement impossible.');
  } else if (c.kind === 'recruit') {
    if (!Object.hasOwn(S.TYPES, c.type)) fail('Recrutement impossible.');
    if (!S.recruit(s, c.type, t, c.producerId)) {
      if (S.recruitBlockReason(s, t, c.type, c.producerId) === 'construction') {
        fail('Bâtiment en construction.');
      }
      fail('Recrutement impossible.');
    }
  } else if (c.kind === 'cancelConstruction') {
    if (!S.cancelConstruction(s, t, c.slotId)) fail('Chantier indisponible.');
  } else if (c.kind === 'cancelProduction') {
    if (!S.cancelProduction(s, t, c.producerId, c.jobId)) fail('Production indisponible.');
  } else if (c.kind === 'devour') {
    S.devour(s, t, ids, c.corpseId);
  } else if (c.kind === 'setScavenge') {
    S.setScavenge(s, t, ids, c.enabled);
  } else if (c.kind === 'castSpell') {
    const reason = S.castSpell(s, t, c);
    if (reason) fail(reason);
  } else if (c.kind === 'gather') {
    if (!S.gather(s, t, ids, c.index)) fail('Sélectionnez un ouvrier et une mine à vous.');
  } else if (c.kind === 'research' || c.kind === 'cancelResearch') {
    const reason = c.kind === 'research' ? S.research(s, t, c.id) : S.cancelResearch(s, t, c.id);
    if (reason) fail(reason);
  } else if (c.kind === 'upgradeMain') {
    if (!S.upgradeMain(s, t)) fail(S.upgradeMainBlockReason(s, t));
  } else if (c.kind === 'construct' || c.kind === 'build' || c.kind === 'cancelBuildOrder') {
    const reason = c.kind === 'cancelBuildOrder'
      ? S.cancelBuildOrder(s, t, c.workerId)
      : S.issueBuildOrder(s, t, c);
    if (reason) fail(reason);
  } else if (c.kind === 'steer') {
    if (!Number.isFinite(c.dx) || !Number.isFinite(c.dy)) fail('Direction incorrecte.');
    S.steer(s, ids, c.dx, c.dy);
  } else if (c.kind === 'stop') {
    S.stop(s, t, ids);
  } else if (c.kind === 'hold') {
    S.hold(s, t, ids);
  } else if (c.kind === 'retreat') {
    S.disengage(s, ids);
  } else if (c.kind === 'move' || c.kind === 'attack' || c.kind === 'attackMove' || c.kind === 'patrol') {
    let x = c.x,
      y = c.y,
      target = null;
    if (!Number.isFinite(x) || !Number.isFinite(y) || x < 0 || y < 0 || x > S.W || y > S.H)
      fail('Destination incorrecte.');
    if (c.target) {
      target = c.target.base
        ? s.bases[1 - t]
        : S.resolveTarget(s, c.target);
      if (target && (target.team === t || target.hp <= 0 || !S.canSee(s, t, target))) target = null;
    }
    if (c.kind === 'patrol') {
      S.patrol(s, ids, x, y);
      return;
    }
    S.order(s, ids, x, y, target, !target && c.kind !== 'attackMove', c.queue === true);
  } else fail('Ordre inconnu.');
}
export function randomCode() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  return Array.from(
    crypto.getRandomValues(new Uint8Array(7)),
    (b) => alphabet[b % alphabet.length],
  ).join('');
}
export async function digest(token) {
  return Array.from(
    new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token))),
    (b) => b.toString(16).padStart(2, '0'),
  ).join('');
}
export function normalizeRoomCode(value) {
  return String(value || '').replace(/\s/g, '').toUpperCase().replace(/^SALON/, '');
}
export async function handle(db, input, now = Date.now()) {
  if (!input || typeof input !== 'object') fail('Requête incorrecte.');
  if (!['create', 'join', 'sync', 'leave'].includes(input.action)) fail('Action inconnue.');
  if (input.action === 'create') {
    const token = crypto.randomUUID() + crypto.randomUUID(),
      team = input.team === 1 ? 1 : 0,
      room = {
        state: pack(createMatchState(input.factions)),
        players: [{ hash: await digest(token), team, seen: now, seq: 0 }],
        started: false,
        updated: now,
      };
    await db.prepare('DELETE FROM matches WHERE expires < ?').bind(now).run();
    for (let n = 0; n < 4; n++) {
      const code = randomCode();
      const r = await db
        .prepare('INSERT OR IGNORE INTO matches(code,data,revision,expires) VALUES(?,?,0,?)')
        .bind(code, JSON.stringify(room), now + 7200000)
        .run();
      if (r.meta.changes) return { code, token, team, status: 'waiting' };
    }
    fail('Création indisponible, réessayez.', 503);
  }
  const code = normalizeRoomCode(input.code);
  if (!/^[A-Z2-9]{7}$/.test(code)) fail('Code de salon incorrect.');
  const joining = input.action === 'join',
    token = joining ? crypto.randomUUID() + crypto.randomUUID() : input.token;
  if (typeof token !== 'string' || token.length > 100) fail('Connexion requise.', 401);
  const hash = await digest(token);
  for (let attempt = 0; attempt < 8; attempt++) {
    const row = await db
      .prepare('SELECT * FROM matches WHERE code=? AND expires>?')
      .bind(code, now)
      .first();
    if (!row) fail('Salon introuvable ou expiré.', 404);
    const room = JSON.parse(row.data),
      s = unpack(room.state);
    if (room.cancelled) fail('Salon fermé.', 410);
    let p = room.players.find((p) => p.hash === hash),
      status = 'waiting',
      error = null;
    if (joining) {
      if (room.players.length === 2 || s.winner !== null) fail('Ce salon est déjà complet.', 409);
      p = { hash, team: 1 - room.players[0].team, seen: now, seq: 0 };
      room.players.push(p);
      room.started = true;
      room.startAt = now + 3000;
    } else if (!p) fail('Session inconnue. Rejoignez avec le code.', 401);
    if (room.started && s.winner === null) {
      const absent = room.players.find((p) => now - p.seen >= 30000);
      if (absent) {
        s.winner = 1 - absent.team;
        room.reason = 'déconnexion';
      } else if (now > room.startAt) {
        let dt = Math.min(1, Math.max(0, (now - Math.max(room.updated, room.startAt)) / 1000));
        while (dt > 0) {
          const step = Math.min(0.05, dt);
          S.tick(s, step);
          dt -= step;
        }
      }
    }
    p.seen = now;
    room.updated = now;
    if (input.action === 'leave') {
      if (room.started) {
        if (s.winner === null) s.winner = 1 - p.team;
      } else room.cancelled = true;
    }
    if (room.started)
      status =
        s.winner !== null
          ? 'ended'
          : now < room.startAt
            ? 'countdown'
            : room.players.every((p) => now - p.seen < 10000)
              ? 'playing'
              : 'disconnected';
    const commands = Array.isArray(input.commands)
      ? input.commands.slice(0, 12)
      : input.command
        ? [{ command: input.command, seq: input.seq }]
        : [];
    for (const item of commands) {
      if (
        !item ||
        !item.command ||
        typeof item.command !== 'object' ||
        !Number.isSafeInteger(item.seq) ||
        item.seq <= p.seq
      )
        continue;
      if (['playing', 'disconnected'].includes(status) ||
          (status === 'ended' && ['kingFeast', 'towerBoost'].includes(item.command.kind))) {
        try {
          command(s, p.team, item.command);
        } catch (e) {
          if (e instanceof MatchError) error = e.message;
          else throw e;
        }
      } else error = 'Attendez que les deux joueurs soient connectés.';
      p.seq = item.seq;
    }

    room.state = pack(s);
    const r = await db
      .prepare('UPDATE matches SET data=?,revision=revision+1 WHERE code=? AND revision=?')
      .bind(JSON.stringify(room), code, row.revision)
      .run();
    if (r.meta.changes) {
      const state = view(s, p.team, { compactUnits: false, normalizeUnitOrders: false });
      if (input.towerBoostReadyAt === state.towerBoost?.[p.team]?.readyAt) delete state.towerBoost;
      let abilityVersion;
      if (Object.hasOwn(input, 'abilityVersion')) {
        const cooldowns = state.units.map((unit) => [
          unit.id, ...PRIVATE_UNIT_ABILITY_FIELDS.map((field) => unit[field]),
        ]).filter(([, ...values]) => values.some((value) => value != null));
        abilityVersion = await digest(JSON.stringify([state.upgrades, cooldowns, state.teamAbilityReadyAt]));
        if (abilityVersion === input.abilityVersion) {
          delete state.upgrades;
          delete state.teamAbilityReadyAt;
          for (const unit of state.units) {
            for (const field of PRIVATE_UNIT_ABILITY_FIELDS) delete unit[field];
          }
        }
      }
      return {
        code,
        ...(joining ? { token } : {}),
        team: p.team,
        status,
        revision: row.revision + 1,
        ack: p.seq,
        error,
        reason: room.reason || null,
        disconnectCountdown: Math.max(
          0,
          ...room.players
            .filter((entry) => entry !== p && now - entry.seen >= 10000)
            .map((entry) => Math.ceil((entry.seen + 30000 - now) / 1000)),
        ),
        countdown: Math.max(0, Math.ceil((room.startAt - now) / 1000)) || 0,
        ...(abilityVersion ? { abilityVersion } : {}),
        state,
      };
    }
  }
  fail('Serveur occupé, nouvelle tentative…', 503);
}
