// Only Impitoyable adds income; costs, vision and combat rules stay shared.
export const DIFFICULTIES = {
  facile: { reaction: 6, wave: 16, expansion: 250, workers: 3, copies: 1, macro: 60, micro: false, incomeBonus: 0 },
  normal: { reaction: 1, wave: 12, expansion: 210, workers: 3, copies: 2, macro: 20, micro: false, incomeBonus: 0 },
  difficile: { reaction: 0.35, wave: 7, expansion: 120, workers: 3, copies: 3, macro: 0, micro: true, incomeBonus: 0 },
  brutal: { reaction: 0.2, wave: 7, expansion: 120, workers: 5, copies: 3, macro: 0, micro: true, incomeBonus: 0 },
  impitoyable: { reaction: 0.2, wave: 7, expansion: 120, workers: 5, copies: 3, macro: 0, micro: true, incomeBonus: 0.25 },
};
export const FACTION_BUILD_ORDERS = {
  cuistots: [
    { id: 'garde_manger', unit: 'knight', requires: [] },
    { id: 'boucherie', unit: 'archer', requires: ['garde_manger'] },
    { id: 'ecole_brigade', unit: 'mage', requires: ['boucherie'] },
  ],
  rats: [
    { id: 'niche_ordures', unit: 'knight', requires: [] },
    { id: 'atelier_ferraille', unit: 'archer', requires: ['niche_ordures'] },
    { id: 'autel_peste', unit: 'mage', requires: ['atelier_ferraille'] },
  ],
};

export const BUILD_ORDERS = [FACTION_BUILD_ORDERS.cuistots, FACTION_BUILD_ORDERS.rats];
