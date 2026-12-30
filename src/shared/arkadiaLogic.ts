/**
 * Pure shared state & rules for Galeria Arkadia (6 zones, 3 interactive Food Court tables,
 * real bite-by-bite disappearing food, 2 curtained fitting rooms with live outfit changes,
 * and full 2-player synchronization).
 * Safe to import from both browser and Node.js (server.ts).
 */

export type ArkadiaZoneId = 'atrium' | 'fashion' | 'foodcourt' | 'arcade' | 'tech' | 'rooftop';
export type ArkadiaThemeId = 'gold' | 'neon' | 'winter';
export type ArkadiaRole = 'girl' | 'boy';

export const ARKADIA_ZONE_ORDER: ArkadiaZoneId[] = [
  'atrium',
  'fashion',
  'foodcourt',
  'arcade',
  'tech',
  'rooftop',
];

export function getAdjacentZones(zone: ArkadiaZoneId): { left: ArkadiaZoneId; right: ArkadiaZoneId } {
  const idx = ARKADIA_ZONE_ORDER.indexOf(zone);
  const safeIdx = idx >= 0 ? idx : 0;
  const n = ARKADIA_ZONE_ORDER.length;
  return {
    left: ARKADIA_ZONE_ORDER[(safeIdx - 1 + n) % n],
    right: ARKADIA_ZONE_ORDER[(safeIdx + 1) % n],
  };
}

export interface ArkadiaMenuItem {
  id: string;
  name: string;
  short: string;
  emoji: string;
  cost: number;
  bites: number;
  food: number;
  drink: number;
  col: string;
  accent: string;
}

export const ARKADIA_MENU: ArkadiaMenuItem[] = [
  { id: 'pizza',    name: 'Pizza Margherita', short: 'Pizza',      emoji: '🍕', cost: 8,  bites: 4, food: 34, drink: 4,  col: '#fb923c', accent: '#dc2626' },
  { id: 'burger',   name: 'Smash Burger',     short: 'Burger',     emoji: '🍔', cost: 11, bites: 4, food: 38, drink: 6,  col: '#d97706', accent: '#4ade80' },
  { id: 'sushi',    name: 'Zestaw Sushi',     short: 'Sushi',      emoji: '🍣', cost: 12, bites: 4, food: 36, drink: 8,  col: '#fb7185', accent: '#f8fafc' },
  { id: 'ramen',    name: 'Gorący Ramen',     short: 'Ramen',      emoji: '🍜', cost: 10, bites: 4, food: 38, drink: 18, col: '#fde047', accent: '#9a3412' },
  { id: 'boba',     name: 'Bubble Tea',       short: 'Boba',       emoji: '🧋', cost: 7,  bites: 3, food: 8,  drink: 40, col: '#c084fc', accent: '#581c87' },
  { id: 'gelato',   name: 'Lody Włoskie',     short: 'Lody',       emoji: '🍨', cost: 6,  bites: 3, food: 18, drink: 16, col: '#7dd3fc', accent: '#f472b6' },
  { id: 'coffee',   name: 'Latte Karmel',     short: 'Latte',      emoji: '☕', cost: 5,  bites: 3, food: 6,  drink: 32, col: '#fdba74', accent: '#78350f' },
  { id: 'macarons', name: 'Makaroniki Duo',   short: 'Makaroniki', emoji: '🧁', cost: 9,  bites: 3, food: 22, drink: 10, col: '#f9a8d4', accent: '#fde68a' },
];

export interface ArkadiaTableDef {
  id: number;
  label: string;
  x: number;
  y: number;
  seats: [
    { x: number; y: number; facing: 1 },
    { x: number; y: number; facing: -1 },
  ];
}

export const ARKADIA_TABLES: ArkadiaTableDef[] = [
  { id: 0, label: 'Stolik 1', x: 146, y: 266, seats: [{ x: 106, y: 268, facing: 1 }, { x: 186, y: 268, facing: -1 }] },
  { id: 1, label: 'Stolik 2', x: 320, y: 266, seats: [{ x: 280, y: 268, facing: 1 }, { x: 360, y: 268, facing: -1 }] },
  { id: 2, label: 'Stolik 3', x: 494, y: 266, seats: [{ x: 454, y: 268, facing: 1 }, { x: 534, y: 268, facing: -1 }] },
];

export interface ArkadiaFittingRoomDef {
  id: number;
  label: string;
  short: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

export const ARKADIA_FITTING_ROOMS: ArkadiaFittingRoomDef[] = [
  { id: 0, label: 'Przymierzalnia 1', short: 'Kabina 1', x: 92,  y: 230, w: 68, h: 98 },
  { id: 1, label: 'Przymierzalnia 2', short: 'Kabina 2', x: 548, y: 230, w: 68, h: 98 },
];

export interface ArkadiaOutfitPreset {
  id: string;
  name: string;
  short: string;
  emoji: string;
  sw: string;
}

export const ARKADIA_OUTFITS: ArkadiaOutfitPreset[] = [
  { id: 'pre_classic',      name: 'Klasyk 2026',     short: 'Klasyk',    emoji: '👕', sw: '#ff69b4' },
  { id: 'pre_zus_glam',     name: 'Glam Pink',       short: 'Glam Pink', emoji: '💖', sw: '#f472b6' },
  { id: 'pre_zus_party',    name: 'Bal Świąteczny',  short: 'Bal',       emoji: '💃', sw: '#db2777' },
  { id: 'pre_berszka_y2k',  name: 'Berszka Y2K',     short: 'Y2K',       emoji: '🧥', sw: '#0ea5e9' },
  { id: 'pre_berszka_tech', name: 'Tech Noir',       short: 'Tech',      emoji: '🕶️', sw: '#1e293b' },
  { id: 'pre_hohol_white',  name: 'Wyszywanka',      short: 'Folk',      emoji: '🌺', sw: '#dc2626' },
  { id: 'pre_gorset_queen', name: 'Velvet Royal',    short: 'Royal',     emoji: '👑', sw: '#9f1239' },
  { id: 'pre_azyl_cozy',    name: 'Zimowy Sweterek', short: 'Sweter',    emoji: '🧣', sw: '#991b1b' },
  { id: 'pre_azyl_gala',    name: 'Gala Złota',      short: 'Gala',      emoji: '✨', sw: '#14532d' },
  { id: 'pre_fremen',       name: 'Arrakis Chic',    short: 'Arrakis',   emoji: '🏜️', sw: '#475569' },
];

export interface ArkadiaTableDish {
  itemId: string;
  bitesLeft: number;
  maxBites: number;
  orderedBy: ArkadiaRole;
  orderedAt: number;
}

export interface ArkadiaTableState {
  id: number;
  seats: [ArkadiaRole | null, ArkadiaRole | null];
  dish: ArkadiaTableDish | null;
}

export interface ArkadiaFittingRoomState {
  id: number;
  occupant: ArkadiaRole | null;
  curtainClosed: boolean;
  outfitId: string | null;
}

export interface ArkadiaSharedState {
  theme: ArkadiaThemeId;
  musicOn: boolean;
  wishes: number;
  tables: [ArkadiaTableState, ArkadiaTableState, ArkadiaTableState];
  fittingRooms: [ArkadiaFittingRoomState, ArkadiaFittingRoomState];
  playerOutfits: Record<ArkadiaRole, string | null>;
  playerBags: Record<ArkadiaRole, string | null>;
  playerCups: Record<ArkadiaRole, string | null>;
  arcadeScores: Record<ArkadiaRole, number>;
  djPulseAt: number;
  fireworkAt: number;
  lastEvent: string;
  lastBy: ArkadiaRole | null;
  updatedAt: number;
}

export function createInitialArkadiaState(nowMs: number = Date.now()): ArkadiaSharedState {
  return {
    theme: 'gold',
    musicOn: true,
    wishes: 0,
    tables: [
      { id: 0, seats: [null, null], dish: null },
      { id: 1, seats: [null, null], dish: null },
      { id: 2, seats: [null, null], dish: null },
    ],
    fittingRooms: [
      { id: 0, occupant: null, curtainClosed: false, outfitId: null },
      { id: 1, occupant: null, curtainClosed: false, outfitId: null },
    ],
    playerOutfits: { girl: null, boy: null },
    playerBags: { girl: null, boy: null },
    playerCups: { girl: null, boy: null },
    arcadeScores: { girl: 0, boy: 0 },
    djPulseAt: 0,
    fireworkAt: 0,
    lastEvent: '',
    lastBy: null,
    updatedAt: nowMs,
  };
}

export function findPlayerTable(
  state: ArkadiaSharedState,
  role: ArkadiaRole,
): { tableIdx: number; seatIdx: 0 | 1 } | null {
  for (let t = 0; t < state.tables.length; t++) {
    const seats = state.tables[t].seats;
    if (seats[0] === role) return { tableIdx: t, seatIdx: 0 };
    if (seats[1] === role) return { tableIdx: t, seatIdx: 1 };
  }
  return null;
}

export function findPlayerFittingRoom(
  state: ArkadiaSharedState,
  role: ArkadiaRole,
): number | null {
  for (let i = 0; i < state.fittingRooms.length; i++) {
    if (state.fittingRooms[i].occupant === role) return i;
  }
  return null;
}

export interface ArkadiaActionResult {
  changed: boolean;
  systemNote?: string;
}

function clearPlayerSeat(state: ArkadiaSharedState, role: ArkadiaRole): boolean {
  let cleared = false;
  for (const tb of state.tables) {
    if (tb.seats[0] === role) {
      tb.seats[0] = null;
      cleared = true;
    }
    if (tb.seats[1] === role) {
      tb.seats[1] = null;
      cleared = true;
    }
  }
  return cleared;
}

function clearPlayerFitting(state: ArkadiaSharedState, role: ArkadiaRole): boolean {
  let cleared = false;
  for (const fr of state.fittingRooms) {
    if (fr.occupant === role) {
      fr.occupant = null;
      fr.curtainClosed = false;
      cleared = true;
    }
  }
  return cleared;
}

export function applyArkadiaAction(
  state: ArkadiaSharedState,
  role: ArkadiaRole,
  action: string,
  data: Record<string, unknown> = {},
  nowMs: number = Date.now(),
): ArkadiaActionResult {
  const actor = role === 'boy' ? 'Piter' : 'Zus';

  if (action === 'leave') {
    const sCleared = clearPlayerSeat(state, role);
    const fCleared = clearPlayerFitting(state, role);
    if (sCleared || fCleared) {
      state.updatedAt = nowMs;
      return { changed: true };
    }
    return { changed: false };
  }

  if (action === 'theme') {
    const t = String(data.theme || '');
    if (t === 'gold' || t === 'neon' || t === 'winter') {
      state.theme = t;
      state.lastEvent = `Iluminacje: ${t}`;
      state.lastBy = role;
      state.updatedAt = nowMs;
      return { changed: true };
    }
    return { changed: false };
  }

  if (action === 'music') {
    state.musicOn = typeof data.musicOn === 'boolean' ? data.musicOn : !state.musicOn;
    state.lastBy = role;
    state.updatedAt = nowMs;
    return { changed: true };
  }

  if (action === 'wish') {
    state.wishes += 1;
    state.lastEvent = `${actor} wrzucił(a) monetę życzeń`;
    state.lastBy = role;
    state.updatedAt = nowMs;
    return { changed: true, systemNote: `🪙 ${actor} wrzucił(a) monetę do fontanny w Arkadii!` };
  }

  if (action === 'sit_table') {
    const tableIdx = Number(data.tableIdx);
    if (!Number.isInteger(tableIdx) || tableIdx < 0 || tableIdx > 2) return { changed: false };
    const tb = state.tables[tableIdx];
    const prefSeat = data.seatIdx === 1 ? 1 : data.seatIdx === 0 ? 0 : -1;
    let chosen: 0 | 1 | -1 = -1;
    if (prefSeat !== -1 && (tb.seats[prefSeat] === null || tb.seats[prefSeat] === role)) {
      chosen = prefSeat;
    } else if (tb.seats[0] === null || tb.seats[0] === role) {
      chosen = 0;
    } else if (tb.seats[1] === null || tb.seats[1] === role) {
      chosen = 1;
    }
    if (chosen === -1) return { changed: false };
    clearPlayerSeat(state, role);
    tb.seats[chosen] = role;
    state.lastEvent = `${actor} siedzi przy: Stolik ${tableIdx + 1}`;
    state.lastBy = role;
    state.updatedAt = nowMs;
    return { changed: true };
  }

  if (action === 'stand_table') {
    const cleared = clearPlayerSeat(state, role);
    if (!cleared) return { changed: false };
    state.lastBy = role;
    state.updatedAt = nowMs;
    return { changed: true };
  }

  if (action === 'order_food') {
    const tableIdx = Number(data.tableIdx);
    const itemId = String(data.itemId || '');
    const item = ARKADIA_MENU.find((m) => m.id === itemId);
    if (!item || !Number.isInteger(tableIdx) || tableIdx < 0 || tableIdx > 2) return { changed: false };
    state.tables[tableIdx].dish = {
      itemId: item.id,
      bitesLeft: item.bites,
      maxBites: item.bites,
      orderedBy: role,
      orderedAt: nowMs,
    };
    state.playerCups[role] = item.col;
    state.lastEvent = `${actor} zamówił(a): ${item.short}`;
    state.lastBy = role;
    state.updatedAt = nowMs;
    return { changed: true, systemNote: `${item.emoji} ${actor} zamówił(a) ${item.short} na Stolik ${tableIdx + 1}!` };
  }

  if (action === 'eat_bite') {
    const tableIdx = Number(data.tableIdx);
    if (!Number.isInteger(tableIdx) || tableIdx < 0 || tableIdx > 2) return { changed: false };
    const tb = state.tables[tableIdx];
    if (!tb.dish) return { changed: false };
    const item = ARKADIA_MENU.find((m) => m.id === tb.dish?.itemId);
    tb.dish.bitesLeft = Math.max(0, tb.dish.bitesLeft - 1);
    const finished = tb.dish.bitesLeft <= 0;
    if (finished) {
      tb.dish = null;
      state.lastEvent = `${actor} zjadł(a) wszystko`;
      state.lastBy = role;
      state.updatedAt = nowMs;
      return {
        changed: true,
        systemNote: `✨ ${actor} zjadł(a) ${item ? item.short : 'danie'} do czysta na Stoliku ${tableIdx + 1}!`,
      };
    }
    state.lastBy = role;
    state.updatedAt = nowMs;
    return { changed: true };
  }

  if (action === 'enter_fitting') {
    const roomIdx = data.roomIdx === 1 ? 1 : 0;
    const fr = state.fittingRooms[roomIdx];
    if (fr.occupant && fr.occupant !== role) return { changed: false };
    clearPlayerSeat(state, role);
    clearPlayerFitting(state, role);
    fr.occupant = role;
    fr.curtainClosed = typeof data.curtainClosed === 'boolean' ? data.curtainClosed : true;
    state.lastEvent = `${actor} wszedł/weszła do Kabiny ${roomIdx + 1}`;
    state.lastBy = role;
    state.updatedAt = nowMs;
    return { changed: true };
  }

  if (action === 'toggle_curtain') {
    const roomIdx = data.roomIdx === 1 ? 1 : 0;
    const fr = state.fittingRooms[roomIdx];
    if (fr.occupant && fr.occupant !== role) return { changed: false };
    fr.curtainClosed = typeof data.curtainClosed === 'boolean' ? data.curtainClosed : !fr.curtainClosed;
    state.lastBy = role;
    state.updatedAt = nowMs;
    return { changed: true };
  }

  if (action === 'change_outfit') {
    const roomIdx = data.roomIdx === 1 ? 1 : 0;
    const outfitId = String(data.outfitId || '');
    const preset = ARKADIA_OUTFITS.find((o) => o.id === outfitId);
    if (!preset) return { changed: false };
    const fr = state.fittingRooms[roomIdx];
    if (fr.occupant && fr.occupant !== role) return { changed: false };
    state.playerOutfits[role] = preset.id;
    fr.outfitId = preset.id;
    state.lastEvent = `${actor} przebrał(a) się: ${preset.short}`;
    state.lastBy = role;
    state.updatedAt = nowMs;
    return { changed: true, systemNote: `👗 ${actor} przebrał(a) się w „${preset.name}” w Arkadii!` };
  }

  if (action === 'exit_fitting') {
    const roomIdx = data.roomIdx === 1 ? 1 : 0;
    const fr = state.fittingRooms[roomIdx];
    if (fr.occupant !== role) return { changed: false };
    fr.occupant = null;
    fr.curtainClosed = false;
    state.lastBy = role;
    state.updatedAt = nowMs;
    return { changed: true };
  }

  if (action === 'set_bag') {
    const col = String(data.col || '').slice(0, 24);
    if (!col) return { changed: false };
    state.playerBags[role] = col;
    state.lastBy = role;
    state.updatedAt = nowMs;
    return { changed: true };
  }

  if (action === 'set_cup') {
    const col = String(data.col || '').slice(0, 24);
    if (!col) return { changed: false };
    state.playerCups[role] = col;
    state.lastBy = role;
    state.updatedAt = nowMs;
    return { changed: true };
  }

  if (action === 'arcade_score') {
    const score = Math.max(0, Math.min(999999, Math.floor(Number(data.score) || 0)));
    state.arcadeScores[role] = Math.max(state.arcadeScores[role] || 0, score);
    state.lastBy = role;
    state.updatedAt = nowMs;
    return { changed: true };
  }

  if (action === 'dj_pulse') {
    state.djPulseAt = nowMs;
    state.lastBy = role;
    state.updatedAt = nowMs;
    return { changed: true };
  }

  if (action === 'firework') {
    state.fireworkAt = nowMs;
    state.lastBy = role;
    state.updatedAt = nowMs;
    return { changed: true, systemNote: `🎆 ${actor} odpalił(a) fajerwerki na tarasie Arkadii!` };
  }

  return { changed: false };
}
