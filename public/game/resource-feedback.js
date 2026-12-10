export const resourceLabels = {
  rubies: 'rubis',
  viande: 'Viande',
  epices: 'Épices',
  conserves: 'Conserves',
};

export const spendingCommands = new Set(['recruit', 'cookDish', 'fieldKitchen', 'towerBoost', 'upgradeMain', 'research']);

const resources = Object.keys(resourceLabels);

export function resourceStock(state, team) {
  return { ...state.ingredients[team], rubies: state.rubies[team] };
}

// Record confirmed debits separately so income in the same snapshot cannot mask a purchase.
export function trackResourceSpend(state, team, apply) {
  const before = resourceStock(state, team);
  const result = apply();
  const after = resourceStock(state, team);
  for (const resource of resources) {
    const spent = before[resource] - after[resource];
    if (!(spent > 0)) continue;
    state.resourceSpent ??= [{}, {}];
    const ledger = state.resourceSpent[team];
    ledger[resource] = (ledger[resource] ?? 0) + spent;
  }
  return result;
}

export function resourceChanges(previous, current) {
  return resources.flatMap((resource) => {
    const delta = current.stock[resource] - previous.stock[resource];
    const spent = (current.spent[resource] ?? 0) - (previous.spent[resource] ?? 0);
    const gained = delta + spent;
    return [
      ...(spent > 0 ? [{ resource, amount: -spent }] : []),
      ...(gained > 0 ? [{ resource, amount: gained }] : []),
    ];
  });
}
