// server.ts
import "dotenv/config";
import express from "express";
import http from "http";
import path from "path";
import fs from "fs";
import { fileURLToPath } from "url";
import { WebSocketServer, WebSocket } from "ws";
import { GoogleGenAI } from "@google/genai";

// src/shared/rangeLogic.ts
var RANGE_COUNTDOWN_MS = 3200;
var RANGE_ROUND_BREAK_MS = 4500;
var RANGE_ROUND_CONFIGS = [
  {
    round: 1,
    title: "Runda 1 \xB7 Rozgrzewka",
    subtitle: "4 tory strzeleckie \u2014 celuj precyzyjnie w dziesi\u0105tk\u0119",
    durationSec: 30,
    speedMult: 1,
    goldenEnabled: false,
    scoreMult: 1
  },
  {
    round: 2,
    title: "Runda 2 \xB7 Ruchome Cele",
    subtitle: "Podw\xF3jne szyny przyspieszaj\u0105 + pojawiaj\u0105 si\u0119 z\u0142ote cele VIP!",
    durationSec: 30,
    speedMult: 1.35,
    goldenEnabled: true,
    scoreMult: 1
  },
  {
    round: 3,
    title: "Runda 3 \xB7 Fina\u0142 x1.5",
    subtitle: "Maksymalne tempo, z\u0142ote cele x2 i bonus fina\u0142owy +50%!",
    durationSec: 30,
    speedMult: 1.65,
    goldenEnabled: true,
    scoreMult: 1.5
  }
];
function getRangeRoundConfig(round) {
  const idx = Math.max(0, Math.min(RANGE_ROUND_CONFIGS.length - 1, Math.floor(round) - 1));
  return RANGE_ROUND_CONFIGS[idx];
}
function createInitialRangeMatch() {
  return {
    id: "",
    active: false,
    phase: "practice",
    round: 0,
    totalRounds: 3,
    phaseStartedAt: 0,
    phaseEndsAt: 0,
    roundScores: { girl: 0, boy: 0 },
    roundHits: { girl: 0, boy: 0 },
    roundHeadshots: { girl: 0, boy: 0 },
    totalScores: { girl: 0, boy: 0 },
    roundWins: { girl: 0, boy: 0 },
    history: [],
    winner: null
  };
}
function startRangeMatch(nowMs = Date.now(), totalRounds = 3) {
  const clampedRounds = Math.max(1, Math.min(3, Math.floor(totalRounds)));
  return {
    id: `rng_${nowMs}_${Math.random().toString(36).slice(2, 6)}`,
    active: true,
    phase: "countdown",
    round: 1,
    totalRounds: clampedRounds,
    phaseStartedAt: nowMs,
    phaseEndsAt: nowMs + RANGE_COUNTDOWN_MS,
    roundScores: { girl: 0, boy: 0 },
    roundHits: { girl: 0, boy: 0 },
    roundHeadshots: { girl: 0, boy: 0 },
    totalScores: { girl: 0, boy: 0 },
    roundWins: { girl: 0, boy: 0 },
    history: [],
    winner: null
  };
}
function beginRangeRound(match, nowMs = Date.now()) {
  const cfg = getRangeRoundConfig(match.round);
  return {
    ...match,
    phase: "round",
    phaseStartedAt: nowMs,
    phaseEndsAt: nowMs + cfg.durationSec * 1e3,
    roundScores: { girl: 0, boy: 0 },
    roundHits: { girl: 0, boy: 0 },
    roundHeadshots: { girl: 0, boy: 0 }
  };
}
function applyRangeRoundScore(match, role, points, isHeadshot = false) {
  if (!match.active || match.phase !== "round") return match;
  const safePts = Math.max(0, Math.min(5e3, Math.round(points)));
  if (safePts <= 0) return match;
  return {
    ...match,
    roundScores: {
      ...match.roundScores,
      [role]: match.roundScores[role] + safePts
    },
    roundHits: {
      ...match.roundHits,
      [role]: match.roundHits[role] + 1
    },
    roundHeadshots: {
      ...match.roundHeadshots,
      [role]: match.roundHeadshots[role] + (isHeadshot ? 1 : 0)
    },
    totalScores: {
      ...match.totalScores,
      [role]: match.totalScores[role] + safePts
    }
  };
}
function resolveRangeMatchWinner(totalScores, roundWins) {
  if (totalScores.girl > totalScores.boy) return "girl";
  if (totalScores.boy > totalScores.girl) return "boy";
  if (roundWins.girl > roundWins.boy) return "girl";
  if (roundWins.boy > roundWins.girl) return "boy";
  return "draw";
}
function finalizeRangeRound(match, nowMs = Date.now()) {
  if (!match.active || match.phase !== "round") return match;
  const gScore = match.roundScores.girl;
  const bScore = match.roundScores.boy;
  const roundWinner = gScore > bScore ? "girl" : bScore > gScore ? "boy" : "draw";
  const record = {
    round: match.round,
    girlScore: gScore,
    boyScore: bScore,
    girlHits: match.roundHits.girl,
    boyHits: match.roundHits.boy,
    girlHeadshots: match.roundHeadshots.girl,
    boyHeadshots: match.roundHeadshots.boy,
    winner: roundWinner
  };
  const nextWins = {
    girl: match.roundWins.girl + (roundWinner === "girl" ? 1 : 0),
    boy: match.roundWins.boy + (roundWinner === "boy" ? 1 : 0)
  };
  const nextHistory = [...match.history, record];
  const isFinal = match.round >= match.totalRounds;
  if (isFinal) {
    return {
      ...match,
      phase: "match_end",
      phaseStartedAt: nowMs,
      phaseEndsAt: 0,
      roundWins: nextWins,
      history: nextHistory,
      winner: resolveRangeMatchWinner(match.totalScores, nextWins)
    };
  }
  return {
    ...match,
    phase: "round_end",
    phaseStartedAt: nowMs,
    phaseEndsAt: nowMs + RANGE_ROUND_BREAK_MS,
    roundWins: nextWins,
    history: nextHistory
  };
}
function advanceRangeToNextRound(match, nowMs = Date.now()) {
  if (!match.active || match.phase !== "round_end") return match;
  const nextRound = Math.min(match.totalRounds, match.round + 1);
  return {
    ...match,
    round: nextRound,
    phase: "countdown",
    phaseStartedAt: nowMs,
    phaseEndsAt: nowMs + RANGE_COUNTDOWN_MS,
    roundScores: { girl: 0, boy: 0 },
    roundHits: { girl: 0, boy: 0 },
    roundHeadshots: { girl: 0, boy: 0 }
  };
}

// src/shared/arkadiaLogic.ts
var ARKADIA_THEME_ORDER = ["gold", "neon", "winter"];
var ARKADIA_MENU = [
  { id: "pizza", name: "Pizza Margherita", short: "Pizza", emoji: "\u{1F355}", stall: "pizza", cost: 8, bites: 4, food: 34, drink: 4, col: "#fb923c", accent: "#dc2626" },
  { id: "burger", name: "Smash Burger", short: "Burger", emoji: "\u{1F354}", stall: "pizza", cost: 11, bites: 4, food: 38, drink: 6, col: "#d97706", accent: "#4ade80" },
  { id: "sushi", name: "Zestaw Sushi", short: "Sushi", emoji: "\u{1F363}", stall: "sushi", cost: 12, bites: 4, food: 36, drink: 8, col: "#fb7185", accent: "#f8fafc" },
  { id: "ramen", name: "Gor\u0105cy Ramen", short: "Ramen", emoji: "\u{1F35C}", stall: "ramen", cost: 10, bites: 4, food: 38, drink: 18, col: "#fde047", accent: "#9a3412" },
  { id: "boba", name: "Bubble Tea", short: "Boba", emoji: "\u{1F9CB}", stall: "boba", cost: 7, bites: 3, food: 8, drink: 40, col: "#c084fc", accent: "#581c87" },
  { id: "gelato", name: "Lody W\u0142oskie", short: "Lody", emoji: "\u{1F368}", stall: "boba", cost: 6, bites: 3, food: 18, drink: 16, col: "#7dd3fc", accent: "#f472b6" },
  { id: "coffee", name: "Latte Karmel", short: "Latte", emoji: "\u2615", stall: "boba", cost: 5, bites: 3, food: 6, drink: 32, col: "#fdba74", accent: "#78350f" },
  { id: "macarons", name: "Makaroniki Duo", short: "Makaroniki", emoji: "\u{1F9C1}", stall: "sushi", cost: 9, bites: 3, food: 22, drink: 10, col: "#f9a8d4", accent: "#fde68a" }
];
function getArkadiaMenuItem(id) {
  return ARKADIA_MENU.find((m) => m.id === id) || null;
}
var ARKADIA_TABLES = [
  {
    id: 0,
    label: "Stolik 1",
    x: 146,
    y: 274,
    seats: [
      { x: 108, y: 274, facing: 1 },
      { x: 184, y: 274, facing: -1 }
    ]
  },
  {
    id: 1,
    label: "Stolik 2",
    x: 320,
    y: 274,
    seats: [
      { x: 282, y: 274, facing: 1 },
      { x: 358, y: 274, facing: -1 }
    ]
  },
  {
    id: 2,
    label: "Stolik 3",
    x: 494,
    y: 274,
    seats: [
      { x: 456, y: 274, facing: 1 },
      { x: 532, y: 274, facing: -1 }
    ]
  }
];
var ARKADIA_OUTFITS = [
  { id: "pre_classic", name: "Klasyk 2026", short: "Klasyk", emoji: "\u{1F455}", sw: "#ff69b4", accent: "#fde047", set: { hat: "none", top: "default", bottom: "default", acc: "none", dog: "default" } },
  { id: "pre_zus_glam", name: "Glam Pink", short: "Glam Pink", emoji: "\u{1F496}", sw: "#f472b6", accent: "#fde047", set: { hat: "tiara", top: "pink_fur", bottom: "pink_skirt", acc: "heart_glasses", dog: "dog_glam_antlers" } },
  { id: "pre_zus_party", name: "Bal \u015Awi\u0105teczny", short: "Bal", emoji: "\u{1F483}", sw: "#db2777", accent: "#fef08a", set: { hat: "big_bow", top: "glam_dress", bottom: "sparkle_legs", acc: "pearls", dog: "dog_cape" } },
  { id: "pre_berszka_y2k", name: "Berszka Y2K", short: "Y2K", emoji: "\u{1F9E5}", sw: "#0ea5e9", accent: "#fde047", set: { hat: "bucket_hat", top: "y2k_bomber", bottom: "baggy_jeans", acc: "chain_xxl", dog: "dog_bucket" } },
  { id: "pre_berszka_tech", name: "Tech Noir", short: "Tech", emoji: "\u{1F576}\uFE0F", sw: "#1e293b", accent: "#38bdf8", set: { hat: "headphones", top: "biker_jacket", bottom: "tech_joggers", acc: "matrix_shades", dog: "dog_chain" } },
  { id: "pre_hohol_white", name: "Wyszywanka", short: "Folk", emoji: "\u{1F33A}", sw: "#dc2626", accent: "#facc15", set: { hat: "vinok", top: "vyshyvanka_white", bottom: "folk_skirt", acc: "korale", dog: "dog_vinok" } },
  { id: "pre_gorset_queen", name: "Velvet Royal", short: "Royal", emoji: "\u{1F451}", sw: "#9f1239", accent: "#d6ad60", set: { hat: "gor_top_hat", top: "gor_corset_crimson", bottom: "gor_tulle_skirt", acc: "gor_choker_cross", dog: "dog_goth_cape" } },
  { id: "pre_azyl_cozy", name: "Zimowy Sweterek", short: "Sweter", emoji: "\u{1F9E3}", sw: "#991b1b", accent: "#fef3c7", set: { hat: "azyl_holly_crown", top: "azyl_sweater_nord", bottom: "azyl_plaid_skirt", acc: "azyl_tartan_scarf", dog: "dog_azyl_scarf" } },
  { id: "pre_azyl_gala", name: "Gala Z\u0142ota", short: "Gala", emoji: "\u2728", sw: "#14532d", accent: "#fde047", set: { hat: "azyl_gold_antlers", top: "azyl_suit_gold", bottom: "azyl_wool_trousers", acc: "azyl_gold_brooch", dog: "dog_azyl_sweater" } },
  { id: "pre_fremen", name: "Arrakis Chic", short: "Arrakis", emoji: "\u{1F3DC}\uFE0F", sw: "#475569", accent: "#38bdf8", set: { hat: "shemagh", top: "fremen_suit", bottom: "still_pants", acc: "spice_goggles", dog: "dog_goggles" } }
];
function getArkadiaOutfit(id) {
  return ARKADIA_OUTFITS.find((o) => o.id === id) || null;
}
function createInitialArkadiaState() {
  return {
    theme: "gold",
    musicOn: true,
    wishes: 0,
    tables: [
      { id: 0, seats: [null, null], dish: null },
      { id: 1, seats: [null, null], dish: null },
      { id: 2, seats: [null, null], dish: null }
    ],
    fittingRooms: [
      { id: 0, occupant: null, curtainClosed: false, outfitId: null },
      { id: 1, occupant: null, curtainClosed: false, outfitId: null }
    ],
    playerOutfits: { girl: null, boy: null },
    playerBags: { girl: null, boy: null },
    playerCups: { girl: null, boy: null },
    arcadeScores: { girl: 0, boy: 0 },
    djPulseAt: 0,
    fireworkAt: 0,
    lastEvent: "",
    lastBy: null,
    updatedAt: 0
  };
}
function cloneArkadiaState(state) {
  return {
    ...state,
    tables: [
      {
        id: 0,
        seats: [state.tables[0].seats[0], state.tables[0].seats[1]],
        dish: state.tables[0].dish ? { ...state.tables[0].dish } : null
      },
      {
        id: 1,
        seats: [state.tables[1].seats[0], state.tables[1].seats[1]],
        dish: state.tables[1].dish ? { ...state.tables[1].dish } : null
      },
      {
        id: 2,
        seats: [state.tables[2].seats[0], state.tables[2].seats[1]],
        dish: state.tables[2].dish ? { ...state.tables[2].dish } : null
      }
    ],
    fittingRooms: [
      { ...state.fittingRooms[0] },
      { ...state.fittingRooms[1] }
    ],
    playerOutfits: { ...state.playerOutfits },
    playerBags: { ...state.playerBags },
    playerCups: { ...state.playerCups },
    arcadeScores: { ...state.arcadeScores }
  };
}
function findPlayerTable(state, role) {
  for (let t = 0; t < 3; t++) {
    const seats = state.tables[t].seats;
    if (seats[0] === role) return { tableIdx: t, seatIdx: 0 };
    if (seats[1] === role) return { tableIdx: t, seatIdx: 1 };
  }
  return null;
}
function findPlayerFittingRoom(state, role) {
  for (let i = 0; i < 2; i++) {
    if (state.fittingRooms[i].occupant === role) return i;
  }
  return null;
}
function clampTableIdx(raw) {
  const n = typeof raw === "number" && Number.isFinite(raw) ? Math.floor(raw) : 1;
  if (n <= 0) return 0;
  if (n >= 2) return 2;
  return 1;
}
function clampRoomIdx(raw) {
  const n = typeof raw === "number" && Number.isFinite(raw) ? Math.floor(raw) : 0;
  return n >= 1 ? 1 : 0;
}
function freePlayerSeats(next, role) {
  for (const t of next.tables) {
    if (t.seats[0] === role) t.seats[0] = null;
    if (t.seats[1] === role) t.seats[1] = null;
  }
}
function freePlayerFittingRooms(next, role) {
  for (const fr of next.fittingRooms) {
    if (fr.occupant === role) {
      fr.occupant = null;
      fr.curtainClosed = false;
    }
  }
}
var VALID_BAG_COLORS = /* @__PURE__ */ new Set([
  "#f9a8d4",
  "#7dd3fc",
  "#fde68a",
  "#fb7185",
  "#a5b4fc",
  "#38bdf8",
  "#c084fc",
  "#fdba74",
  "#fef08a"
]);
function applyArkadiaAction(current, role, action, data = {}, nowMs = Date.now()) {
  const next = cloneArkadiaState(current);
  const roleName = role === "girl" ? "Zus" : "Piter";
  let changed = false;
  let dishVanished = false;
  let tableIdx;
  let roomIdx;
  let systemNote;
  switch (action) {
    case "theme": {
      const requested = typeof data.theme === "string" && ARKADIA_THEME_ORDER.includes(data.theme) ? data.theme : ARKADIA_THEME_ORDER[(ARKADIA_THEME_ORDER.indexOf(next.theme) + 1) % ARKADIA_THEME_ORDER.length];
      next.theme = requested;
      changed = true;
      break;
    }
    case "music": {
      next.musicOn = typeof data.musicOn === "boolean" ? data.musicOn : !next.musicOn;
      changed = true;
      break;
    }
    case "wish": {
      next.wishes = Math.min(9999, Math.max(0, next.wishes) + 1);
      changed = true;
      break;
    }
    case "sit_table": {
      const tIdx = clampTableIdx(data.tableIdx);
      const prefSeat = data.seatIdx === 1 ? 1 : data.seatIdx === 0 ? 0 : -1;
      const targetTable = next.tables[tIdx];
      let chosenSeat = null;
      if (prefSeat !== -1 && (targetTable.seats[prefSeat] === null || targetTable.seats[prefSeat] === role)) {
        chosenSeat = prefSeat;
      } else if (targetTable.seats[0] === null || targetTable.seats[0] === role) {
        chosenSeat = 0;
      } else if (targetTable.seats[1] === null || targetTable.seats[1] === role) {
        chosenSeat = 1;
      }
      if (chosenSeat !== null) {
        freePlayerSeats(next, role);
        freePlayerFittingRooms(next, role);
        targetTable.seats[chosenSeat] = role;
        tableIdx = tIdx;
        changed = true;
      }
      break;
    }
    case "stand_table": {
      freePlayerSeats(next, role);
      changed = true;
      break;
    }
    case "order_food": {
      const itemId = typeof data.itemId === "string" ? data.itemId : "";
      const item = getArkadiaMenuItem(itemId);
      if (!item) break;
      const seated = findPlayerTable(next, role);
      const tIdx = data.tableIdx !== void 0 ? clampTableIdx(data.tableIdx) : seated ? seated.tableIdx : 1;
      next.tables[tIdx].dish = {
        itemId: item.id,
        bitesLeft: item.bites,
        maxBites: item.bites,
        orderedBy: role,
        orderedAt: nowMs
      };
      next.playerCups[role] = item.col;
      tableIdx = tIdx;
      changed = true;
      systemNote = `${item.emoji} ${roleName} zam\xF3wi\u0142(-a) ${item.short} na ${ARKADIA_TABLES[tIdx].label}!`;
      break;
    }
    case "eat_bite": {
      const seated = findPlayerTable(next, role);
      const tIdx = data.tableIdx !== void 0 ? clampTableIdx(data.tableIdx) : seated ? seated.tableIdx : 1;
      const dish = next.tables[tIdx].dish;
      if (!dish) break;
      tableIdx = tIdx;
      dish.bitesLeft = Math.max(0, dish.bitesLeft - 1);
      changed = true;
      if (dish.bitesLeft <= 0) {
        next.tables[tIdx].dish = null;
        dishVanished = true;
      }
      break;
    }
    case "clear_table": {
      const tIdx = clampTableIdx(data.tableIdx);
      if (next.tables[tIdx].dish !== null) {
        next.tables[tIdx].dish = null;
        tableIdx = tIdx;
        dishVanished = true;
        changed = true;
      }
      break;
    }
    case "enter_fitting": {
      const rIdx = clampRoomIdx(data.roomIdx);
      const fr = next.fittingRooms[rIdx];
      if (fr.occupant === null || fr.occupant === role) {
        freePlayerSeats(next, role);
        freePlayerFittingRooms(next, role);
        fr.occupant = role;
        fr.curtainClosed = typeof data.curtainClosed === "boolean" ? data.curtainClosed : true;
        if (!fr.outfitId) fr.outfitId = next.playerOutfits[role] || "pre_classic";
        roomIdx = rIdx;
        changed = true;
      }
      break;
    }
    case "toggle_curtain": {
      const rIdx = clampRoomIdx(data.roomIdx);
      const fr = next.fittingRooms[rIdx];
      if (fr.occupant === null || fr.occupant === role) {
        fr.curtainClosed = typeof data.curtainClosed === "boolean" ? data.curtainClosed : !fr.curtainClosed;
        roomIdx = rIdx;
        changed = true;
      }
      break;
    }
    case "change_outfit": {
      const outfitId = typeof data.outfitId === "string" ? data.outfitId : "";
      const preset = getArkadiaOutfit(outfitId);
      if (!preset) break;
      const curRoom = findPlayerFittingRoom(next, role);
      const rIdx = data.roomIdx !== void 0 ? clampRoomIdx(data.roomIdx) : curRoom;
      next.playerOutfits[role] = preset.id;
      if (rIdx !== null) {
        const fr = next.fittingRooms[rIdx];
        if (fr.occupant === null || fr.occupant === role) {
          fr.outfitId = preset.id;
          roomIdx = rIdx;
        }
      }
      changed = true;
      systemNote = `\u{1F457} ${roleName} przymierza w Arkadii: ${preset.name}!`;
      break;
    }
    case "exit_fitting": {
      const curRoom = data.roomIdx !== void 0 ? clampRoomIdx(data.roomIdx) : findPlayerFittingRoom(next, role);
      if (curRoom !== null) {
        const fr = next.fittingRooms[curRoom];
        if (fr.occupant === role) {
          fr.occupant = null;
          fr.curtainClosed = false;
          roomIdx = curRoom;
          changed = true;
        }
      } else {
        freePlayerFittingRooms(next, role);
        changed = true;
      }
      break;
    }
    case "set_bag": {
      const col = typeof data.col === "string" && VALID_BAG_COLORS.has(data.col) ? data.col : "#f9a8d4";
      next.playerBags[role] = col;
      changed = true;
      break;
    }
    case "set_cup": {
      const col = typeof data.col === "string" && VALID_BAG_COLORS.has(data.col) ? data.col : "#fdba74";
      next.playerCups[role] = col;
      changed = true;
      break;
    }
    case "arcade_score": {
      const raw = typeof data.score === "number" && Number.isFinite(data.score) ? Math.floor(data.score) : next.arcadeScores[role];
      next.arcadeScores[role] = Math.max(0, Math.min(999999, raw));
      changed = true;
      break;
    }
    case "dj_pulse": {
      next.djPulseAt = nowMs;
      changed = true;
      break;
    }
    case "firework": {
      next.fireworkAt = nowMs;
      changed = true;
      systemNote = `\u{1F386} ${roleName} odpala fajerwerki na Tarasie Arkadii!`;
      break;
    }
    default:
      break;
  }
  if (changed) {
    next.lastEvent = action;
    next.lastBy = role;
    next.updatedAt = nowMs;
  }
  return { state: next, changed, dishVanished, tableIdx, roomIdx, systemNote };
}

// src/shared/ecosystemLogic.ts
var WEATHER_DEFS = {
  sunny: {
    kind: "sunny",
    label: "S\u0142onecznie",
    emoji: "\u2600\uFE0F",
    effectText: "Idealna pogoda na spacer, Park Wschodni i szukanie skarb\xF3w z pieskami (+20% skarb\xF3w).",
    gardenAutoWater: false,
    gardenGrowthMult: 1,
    iceRinkMult: 1,
    artValueMult: 1
  },
  rain: {
    kind: "rain",
    label: "Letni Deszcz",
    emoji: "\u{1F327}\uFE0F",
    effectText: "Deszcz sam podlewa ogr\xF3dek w Domu i przyspiesza wzrost ro\u015Blin (+35%)!",
    gardenAutoWater: true,
    gardenGrowthMult: 1.35,
    iceRinkMult: 1,
    artValueMult: 1.05
  },
  snow: {
    kind: "snow",
    label: "Zimowy \u015Anieg",
    emoji: "\u2744\uFE0F",
    effectText: "\u015Alady st\xF3p na \u015Bniegu i podw\xF3jne punkty (x2) na Lodowisku!",
    gardenAutoWater: false,
    gardenGrowthMult: 0.9,
    iceRinkMult: 2,
    artValueMult: 1.1
  },
  golden_hour: {
    kind: "golden_hour",
    label: "Z\u0142ota Godzina",
    emoji: "\u{1F305}",
    effectText: "Magiczne z\u0142ote \u015Bwiat\u0142o: +40% warto\u015Bci obraz\xF3w w Arkadii i zdj\u0119\u0107 Polaroid!",
    gardenAutoWater: false,
    gardenGrowthMult: 1.15,
    iceRinkMult: 1.1,
    artValueMult: 1.4
  }
};
function pickWeatherForClock(day, mins, nowMs = Date.now()) {
  const safeMins = (Math.floor(mins) % 1440 + 1440) % 1440;
  if (safeMins >= 1050 && safeMins < 1230 || safeMins >= 360 && safeMins < 450) {
    return { ...WEATHER_DEFS.golden_hour, changedAt: nowMs };
  }
  const block = Math.floor(safeMins / 360);
  const seed = Math.abs(Math.floor(day) * 7 + block * 13);
  const cycle = ["sunny", "snow", "rain", "sunny", "snow", "rain"];
  const kind = cycle[seed % cycle.length];
  return { ...WEATHER_DEFS[kind], changedAt: nowMs };
}
var COOKING_RECIPES = [
  {
    id: "radish_bruschetta",
    name: "Grzanki z Rzodkiewk\u0105 i Bazyli\u0105",
    emoji: "\u{1F956}",
    ingredients: [
      { cropId: "radish", qty: 1, label: "Rzodkiewka" },
      { cropId: "basil", qty: 1, label: "Bazylia" }
    ],
    buffKind: "speed",
    buffLabel: "+25% pr\u0119dko\u015Bci biegu (3 min)",
    buffDurationSec: 180,
    hungerRestore: 38,
    energyRestore: 22,
    coinValue: 26,
    npcLoveBonus: 14,
    difficulty: 1
  },
  {
    id: "berry_parfait",
    name: "Deser Truskawkowo-Malinowy",
    emoji: "\u{1F368}",
    ingredients: [
      { cropId: "strawberry", qty: 2, label: "Truskawka" }
    ],
    buffKind: "love_aura",
    buffLabel: "x2 punkt\xF3w relacji Zus \u2665 Piter (4 min)",
    buffDurationSec: 240,
    hungerRestore: 34,
    energyRestore: 35,
    coinValue: 34,
    npcLoveBonus: 20,
    difficulty: 1
  },
  {
    id: "golden_carrot_stew",
    name: "Z\u0142oty Gulasz z Marchewk\u0105",
    emoji: "\u{1F372}",
    ingredients: [
      { cropId: "carrot", qty: 2, label: "Marchewka Z\u0142ota" },
      { cropId: "lettuce", qty: 1, label: "Sa\u0142ata" }
    ],
    buffKind: "range_mult",
    buffLabel: "+30% punkt\xF3w na Strzelnicy (4 min)",
    buffDurationSec: 240,
    hungerRestore: 55,
    energyRestore: 40,
    coinValue: 48,
    npcLoveBonus: 22,
    difficulty: 2
  },
  {
    id: "tomato_pasta",
    name: "Makaron z Pomidor\xF3w Malinowych",
    emoji: "\u{1F35D}",
    ingredients: [
      { cropId: "tomato", qty: 2, label: "Pomidor Malinowy" },
      { cropId: "basil", qty: 1, label: "Bazylia" }
    ],
    buffKind: "coin_boost",
    buffLabel: "+25% monet w minigrach (4 min)",
    buffDurationSec: 240,
    hungerRestore: 60,
    energyRestore: 35,
    coinValue: 56,
    npcLoveBonus: 24,
    difficulty: 2
  },
  {
    id: "lavender_tea",
    name: "Herbata Lawendowo-Bor\xF3wkowa",
    emoji: "\u{1FAD6}",
    ingredients: [
      { cropId: "lavender", qty: 1, label: "Lawenda" },
      { cropId: "blueberry", qty: 1, label: "Bor\xF3wka Le\u015Bna" }
    ],
    buffKind: "garden_boost",
    buffLabel: "+50% szybko\u015Bci wzrostu ogr\xF3dka (5 min)",
    buffDurationSec: 300,
    hungerRestore: 25,
    energyRestore: 60,
    coinValue: 44,
    npcLoveBonus: 25,
    difficulty: 2
  },
  {
    id: "royal_pumpkin_soup",
    name: "Krem z Dyni Kr\xF3lewskiej",
    emoji: "\u{1F383}",
    ingredients: [
      { cropId: "pumpkin", qty: 1, label: "Dynia Kr\xF3lewska" },
      { cropId: "pepper", qty: 1, label: "Papryka S\u0142odka" }
    ],
    buffKind: "range_mult",
    buffLabel: "+50% punkt\xF3w na Strzelnicy i +20% monet (5 min)",
    buffDurationSec: 300,
    hungerRestore: 85,
    energyRestore: 75,
    coinValue: 135,
    npcLoveBonus: 36,
    difficulty: 3
  },
  {
    id: "moonflower_elixir",
    name: "Eliksir Kwiatu Ksi\u0119\u017Cycowego",
    emoji: "\u2728",
    ingredients: [
      { cropId: "moonflower", qty: 1, label: "Kwiat Ksi\u0119\u017Cycowy" },
      { cropId: "peach", qty: 1, label: "Brzoskwinia Z\u0142ota" }
    ],
    buffKind: "love_aura",
    buffLabel: "Mistrzowska Aura Pary: x2 Serca + Speed (6 min)",
    buffDurationSec: 360,
    hungerRestore: 90,
    energyRestore: 95,
    coinValue: 190,
    npcLoveBonus: 50,
    difficulty: 3
  }
];
function createCookingSession(recipeId, startedBy, nowMs = Date.now()) {
  const rec = COOKING_RECIPES.find((r) => r.id === recipeId) || COOKING_RECIPES[0];
  return {
    recipeId: rec.id,
    phase: "cooking",
    startedBy,
    startedAt: nowMs,
    chopsDone: 0,
    chopsTarget: 8 + rec.difficulty * 4,
    heatLevel: 55,
    heatQualitySum: 0,
    heatTicks: 0,
    spiceAddedBy: [],
    finalQuality: 0,
    starsEarned: 1
  };
}
function evaluateCookingResult(session) {
  const chopRatio = Math.min(1, session.chopsDone / Math.max(1, session.chopsTarget));
  const avgHeat = session.heatTicks > 0 ? session.heatQualitySum / session.heatTicks : 0.72;
  const duoBonus = session.spiceAddedBy.includes("girl") && session.spiceAddedBy.includes("boy");
  const raw = Math.round(chopRatio * 55 + avgHeat * 40 + (duoBonus ? 12 : 0));
  const quality = Math.max(10, Math.min(100, raw));
  const stars = quality >= 85 ? 3 : quality >= 60 ? 2 : 1;
  return { quality, stars, duoBonus };
}
var DUO_QUEST_POOL = [
  { id: "cook_together", title: "Wsp\xF3lna Kolacja", desc: "Przygotujcie 1 danie w Kuchni 2P", emoji: "\u{1F373}", target: 1, rewardCoins: 45, rewardLove: 18, unlockDecorId: "candle_table" },
  { id: "range_score", title: "Strzelcy Wyborowi", desc: "Zdob\u0105d\u017Acie \u0142\u0105cznie 600 pkt na Strzelnicy", emoji: "\u{1F3AF}", target: 600, rewardCoins: 55, rewardLove: 15, unlockDecorId: "neon_target" },
  { id: "paint_art", title: "Mistrzowie P\u0119dzla", desc: "Namalujcie i zapiszcie obraz w Pracowni", emoji: "\u{1F3A8}", target: 1, rewardCoins: 50, rewardLove: 20, unlockDecorId: "gold_frame" },
  { id: "garden_care", title: "Zielony Ogr\xF3dek", desc: "Zasad\u017Acie lub zbierzcie 3 ro\u015Bliny w Domu", emoji: "\u{1F331}", target: 3, rewardCoins: 40, rewardLove: 14, unlockDecorId: "bonsai_lamp" },
  { id: "arkadia_date", title: "Randka w Arkadii", desc: "Odwied\u017Acie strefy Arkadii lub sprzedajcie obraz", emoji: "\u{1F6CD}\uFE0F", target: 2, rewardCoins: 45, rewardLove: 16 },
  { id: "pet_treasure", title: "Przytulny Dom", desc: "Udekorujcie Dom lub sp\u0119d\u017Acie czas razem z pupilami", emoji: "\u{1F3E1}", target: 2, rewardCoins: 35, rewardLove: 14, unlockDecorId: "pet_bed_lux" }
];
function createDailyQuestBoard(day) {
  const safeDay = Math.max(1, Math.floor(day));
  const start = (safeDay - 1) * 2 % DUO_QUEST_POOL.length;
  const questIds = [];
  for (let i = 0; i < 4; i++) {
    questIds.push(DUO_QUEST_POOL[(start + i) % DUO_QUEST_POOL.length].id);
  }
  return { day: safeDay, questIds, progress: {}, claimed: {} };
}
function incrementDuoQuest(board, questId, amount) {
  if (!board.questIds.includes(questId) || amount <= 0) return board;
  const def = DUO_QUEST_POOL.find((q) => q.id === questId);
  if (!def) return board;
  const cur = board.progress[questId] || 0;
  const next = Math.min(def.target, cur + Math.round(amount));
  return {
    ...board,
    progress: { ...board.progress, [questId]: next }
  };
}
var TOURNAMENT_STAGES = [
  { id: "range", title: "Strzelnica 4-Torowa", emoji: "\u{1F3AF}", scene: "range", hint: "Kto zdob\u0119dzie wi\u0119cej punkt\xF3w na strzelnicy!" },
  { id: "paint", title: "Pojedynek Malarski", emoji: "\u{1F3A8}", scene: "home", hint: "Kto lepiej narysuje temat w Pracowni!" },
  { id: "kitchen", title: "Kuchnia Mistrz\xF3w", emoji: "\u{1F373}", scene: "home", hint: "Wsp\xF3lne gotowanie na 3 gwiazdki!" },
  { id: "icerink", title: "Lodowisko Freestyle", emoji: "\u26F8\uFE0F", scene: "icerink", hint: "Trik za trikiem na tafli lodu!" },
  { id: "kart", title: "Diuna Kart Sprint", emoji: "\u{1F3CE}\uFE0F", scene: "kart", hint: "Szybki wy\u015Bcig gokartami!" }
];
function createTournament(stageCount = 3, nowMs = Date.now()) {
  const chosen = TOURNAMENT_STAGES.slice(0, stageCount).map((s) => s.id);
  return {
    id: `gp_${nowMs.toString(36)}`,
    phase: "active",
    stages: chosen,
    currentIndex: 0,
    scores: { girl: 0, boy: 0 },
    stageHistory: [],
    winner: null,
    trophyId: stageCount === 5 ? "trophy_grand_master" : "trophy_daily_cup",
    startedAt: nowMs
  };
}
function recordTournamentStage(t, girlPts, boyPts) {
  if (t.phase !== "active") return t;
  const stageId = t.stages[t.currentIndex];
  const g = Math.max(0, Math.round(girlPts));
  const b = Math.max(0, Math.round(boyPts));
  const stageWinner = g > b ? "girl" : b > g ? "boy" : "tie";
  const nextScores = {
    girl: t.scores.girl + g + (stageWinner === "girl" ? 100 : 50),
    boy: t.scores.boy + b + (stageWinner === "boy" ? 100 : 50)
  };
  const nextHistory = [...t.stageHistory, { stageId, girlPts: g, boyPts: b, winner: stageWinner }];
  const nextIdx = t.currentIndex + 1;
  const finished = nextIdx >= t.stages.length;
  const overallWinner = finished ? nextScores.girl > nextScores.boy ? "girl" : nextScores.boy > nextScores.girl ? "boy" : "tie" : null;
  return {
    ...t,
    phase: finished ? "finished" : "active",
    currentIndex: finished ? t.stages.length - 1 : nextIdx,
    scores: nextScores,
    stageHistory: nextHistory,
    winner: overallWinner
  };
}
var DECOR_CATALOG = [
  { id: "velvet_sofa", name: "Aksamitna Sofa 2026", emoji: "\u{1F6CB}\uFE0F", price: 45, category: "furniture", width: 76, height: 34 },
  { id: "floor_lamp", name: "Z\u0142ota Lampa \u0141ukowa", emoji: "\u{1FA94}", price: 32, category: "lighting", width: 28, height: 52, glowColor: "#fde68a" },
  { id: "monstera_pot", name: "Monstera w Donicy", emoji: "\u{1FAB4}", price: 24, category: "plant", width: 30, height: 42 },
  { id: "neon_heart", name: "Neonowe Serce Pary", emoji: "\u{1F496}", price: 40, category: "lighting", width: 36, height: 32, glowColor: "#f472b6" },
  { id: "record_player", name: "Gramofon Winyl", emoji: "\u{1F4FB}", price: 38, category: "furniture", width: 38, height: 30 },
  { id: "candle_table", name: "Stolik ze \u015Awiecami", emoji: "\u{1F56F}\uFE0F", price: 35, category: "lighting", width: 42, height: 28, glowColor: "#fbbf24" },
  { id: "bonsai_lamp", name: "Drzewko Bonsai LED", emoji: "\u{1F333}", price: 48, category: "plant", width: 34, height: 40, glowColor: "#86efac" },
  { id: "pet_bed_lux", name: "Legowisko VIP Mika/Nela", emoji: "\u{1F6CF}\uFE0F", price: 30, category: "furniture", width: 46, height: 26 },
  { id: "trophy_daily_cup", name: "Puchar Turnieju Dnia", emoji: "\u{1F3C6}", price: 0, category: "trophy", width: 28, height: 36, glowColor: "#facc15" },
  { id: "trophy_grand_master", name: "Z\u0142ota Korona Grand Prix", emoji: "\u{1F451}", price: 0, category: "trophy", width: 32, height: 36, glowColor: "#fde047" }
];
function createInitialHomeDecor() {
  return {
    ownedIds: ["monstera_pot", "floor_lamp"],
    placed: [
      { uid: "init_plant_1", itemId: "monstera_pot", room: "living", x: 118, y: 218 },
      { uid: "init_lamp_1", itemId: "floor_lamp", room: "living", x: 520, y: 210 }
    ],
    wallArt: [],
    trophies: []
  };
}
function createInitialRangeCoop() {
  return {
    active: false,
    wave: 1,
    maxWaves: 5,
    hearts: 5,
    maxHearts: 5,
    waveRemaining: 8,
    teamScore: 0,
    duoCombos: 0,
    lastHitBy: null,
    lastHitAt: 0,
    phase: "idle"
  };
}
function startRangeCoopWave(wave = 1, prevScore = 0, hearts = 5, duoCombos = 0) {
  const w = Math.max(1, Math.min(5, Math.floor(wave)));
  return {
    active: true,
    wave: w,
    maxWaves: 5,
    hearts: Math.max(1, Math.min(5, hearts)),
    maxHearts: 5,
    waveRemaining: 6 + w * 3,
    teamScore: prevScore,
    duoCombos,
    lastHitBy: null,
    lastHitAt: 0,
    phase: "wave"
  };
}
function applyRangeCoopHit(state, byRole, basePts, nowMs = Date.now()) {
  if (!state.active || state.phase !== "wave") {
    return { next: state, triggeredDuoCombo: false, waveCleared: false };
  }
  const triggeredDuoCombo = Boolean(state.lastHitBy && state.lastHitBy !== byRole && nowMs - state.lastHitAt <= 1400);
  const gained = triggeredDuoCombo ? Math.round(basePts * 1.5) : Math.round(basePts);
  const remaining = Math.max(0, state.waveRemaining - 1);
  const waveCleared = remaining === 0;
  const isVictory = waveCleared && state.wave >= state.maxWaves;
  const next = {
    ...state,
    teamScore: state.teamScore + gained,
    duoCombos: state.duoCombos + (triggeredDuoCombo ? 1 : 0),
    lastHitBy: byRole,
    lastHitAt: nowMs,
    waveRemaining: remaining,
    phase: isVictory ? "victory" : "wave",
    active: !isVictory
  };
  return { next, triggeredDuoCombo, waveCleared };
}
function applyRangeCoopLeak(state) {
  if (!state.active || state.phase !== "wave") return state;
  const nextHearts = Math.max(0, state.hearts - 1);
  return {
    ...state,
    hearts: nextHearts,
    phase: nextHearts <= 0 ? "defeat" : "wave",
    active: nextHearts > 0
  };
}
function createChronicleEntry(partial, nowMs = Date.now()) {
  return {
    ...partial,
    id: `chr_${nowMs.toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    createdAt: nowMs
  };
}

// src/shared/mpLogic.ts
var SCENE_CATALOG = {
  map: { id: "map", label: "Mapa Wioski", shortLabel: "Mapa", emoji: "\u{1F5FA}\uFE0F", invitable: true, group: "main" },
  home: { id: "home", label: "Dom", shortLabel: "Dom", emoji: "\u{1F3E0}", invitable: true, group: "main" },
  park: { id: "park", label: "Park Wschodni", shortLabel: "Park", emoji: "\u{1F333}", invitable: true, group: "main" },
  cafe: { id: "cafe", label: "Kawiarnia u Olki", shortLabel: "Kawiarnia", emoji: "\u2615", invitable: true, group: "main" },
  "2p": { id: "2p", label: "Ogie\u0144 i Woda", shortLabel: "Ogie\u0144 i Woda", emoji: "\u{1F525}", invitable: true, group: "main" },
  range: { id: "range", label: "Strzelnica", shortLabel: "Strzelnica", emoji: "\u{1F3AF}", invitable: true, group: "main" },
  arkadia: { id: "arkadia", label: "Galeria Arkadia", shortLabel: "Arkadia", emoji: "\u{1F6CD}\uFE0F", invitable: true, group: "main" },
  nursery: { id: "nursery", label: "Sklep Ogrodnika", shortLabel: "Ogrodnik", emoji: "\u{1F331}", invitable: true, group: "main" },
  tower: { id: "tower", label: "Wie\u017Ca", shortLabel: "Wie\u017Ca", emoji: "\u{1F5FC}", invitable: true, group: "minigame" },
  kart: { id: "kart", label: "Diuna Kart", shortLabel: "Kart", emoji: "\u{1F3CE}\uFE0F", invitable: true, group: "minigame" },
  icerink: { id: "icerink", label: "Lodowisko", shortLabel: "Lodowisko", emoji: "\u26F8\uFE0F", invitable: true, group: "minigame" },
  sylwester: { id: "sylwester", label: "Sylwester WR", shortLabel: "Sylwester", emoji: "\u{1F386}", invitable: true, group: "minigame" },
  jarmark: { id: "jarmark", label: "Jarmark \u015Awi\u0105teczny", shortLabel: "Jarmark", emoji: "\u{1F384}", invitable: true, group: "minigame" },
  gym: { id: "gym", label: "Si\u0142ownia WellFitness", shortLabel: "Si\u0142ownia", emoji: "\u{1F4AA}", invitable: true, group: "minigame" },
  cinema: { id: "cinema", label: "CinemaCity", shortLabel: "Kino", emoji: "\u{1F3AC}", invitable: true, group: "minigame" },
  pool: { id: "pool", label: "Basen Marecki", shortLabel: "Basen", emoji: "\u{1F3CA}", invitable: true, group: "minigame" },
  ferris: { id: "ferris", label: "Diabelski M\u0142yn", shortLabel: "M\u0142yn", emoji: "\u{1F3A1}", invitable: true, group: "minigame" },
  newtouch: { id: "newtouch", label: "Klub NewTouch", shortLabel: "NewTouch", emoji: "\u{1F3A7}", invitable: true, group: "minigame" },
  herbs: { id: "herbs", label: "Zio\u0142owe Przyprawy", shortLabel: "Zio\u0142a", emoji: "\u{1F33F}", invitable: true, group: "minigame" },
  zoo: { id: "zoo", label: "KunaZoo", shortLabel: "Zoo", emoji: "\u{1F981}", invitable: true, group: "minigame" },
  duel: { id: "duel", label: "Pojedynek", shortLabel: "Pojedynek", emoji: "\u2694\uFE0F", invitable: true, group: "minigame" },
  stable: { id: "stable", label: "Stadnina StarStable", shortLabel: "Stadnina", emoji: "\u{1F434}", invitable: true, group: "minigame" },
  vizja: { id: "vizja", label: "Szko\u0142a Vizja", shortLabel: "Vizja", emoji: "\u{1F3EB}", invitable: true, group: "minigame" },
  pet: { id: "pet", label: "Pieski Mika & Nela", shortLabel: "Pieski", emoji: "\u{1F436}", invitable: true, group: "minigame" },
  clinic: { id: "clinic", label: "Klinika Klimki", shortLabel: "Klinika", emoji: "\u{1FA7A}", invitable: true, group: "minigame" },
  tirana_drive: { id: "tirana_drive", label: "Podr\xF3\u017C do Tirany", shortLabel: "Tirana Auto", emoji: "\u{1F697}", invitable: true, group: "minigame" },
  tirana_flight: { id: "tirana_flight", label: "Lot z Tirany", shortLabel: "Tirana Lot", emoji: "\u2708\uFE0F", invitable: true, group: "minigame" },
  npc_home: { id: "npc_home", label: "Dom S\u0105siada", shortLabel: "S\u0105siad", emoji: "\u{1F3E1}", invitable: false, group: "minigame" },
  hayka: { id: "hayka", label: "Salon Hayka", shortLabel: "Hayka", emoji: "\u{1F487}", invitable: false, group: "minigame" },
  pharmacy: { id: "pharmacy", label: "Apteka Abofam", shortLabel: "Apteka", emoji: "\u{1F48A}", invitable: false, group: "minigame" },
  other: { id: "other", label: "W grze", shortLabel: "W grze", emoji: "\u{1F3AE}", invitable: false, group: "minigame" }
};
var DAY_DURATION_SEC = 900;
var MINS_PER_DAY = 1440;
var MINS_PER_REAL_SEC = MINS_PER_DAY / DAY_DURATION_SEC;
function createInitialClock(nowMs = Date.now()) {
  return { day: 1, mins: 540, updatedAt: nowMs };
}
function advanceClock(clock, elapsedSec, nowMs = Date.now()) {
  const safeDt = Math.max(0, Math.min(elapsedSec, 3600 * 24));
  let totalMins = clock.mins + safeDt * MINS_PER_REAL_SEC;
  let day = clock.day;
  while (totalMins >= MINS_PER_DAY) {
    totalMins -= MINS_PER_DAY;
    day += 1;
  }
  return { day, mins: totalMins, updatedAt: nowMs };
}
function computeSleepTargetClock(clock, nowMs = Date.now()) {
  const safeDay = Math.max(1, Math.floor(clock.day || 1));
  const wrapped = (clock.mins % MINS_PER_DAY + MINS_PER_DAY) % MINS_PER_DAY;
  const hr = wrapped / 60;
  if (hr >= 18) {
    return { day: safeDay + 1, mins: 7 * 60, updatedAt: nowMs };
  }
  if (hr < 6) {
    return { day: safeDay, mins: 7 * 60, updatedAt: nowMs };
  }
  let nextMins = wrapped + 7 * 60;
  let nextDay = safeDay;
  while (nextMins >= MINS_PER_DAY) {
    nextMins -= MINS_PER_DAY;
    nextDay += 1;
  }
  return { day: nextDay, mins: nextMins, updatedAt: nowMs };
}
function computeNapTargetClock(clock, nowMs = Date.now()) {
  const safeDay = Math.max(1, Math.floor(clock.day || 1));
  const wrapped = (clock.mins % MINS_PER_DAY + MINS_PER_DAY) % MINS_PER_DAY;
  let nextMins = wrapped + 120;
  let nextDay = safeDay;
  while (nextMins >= MINS_PER_DAY) {
    nextMins -= MINS_PER_DAY;
    nextDay += 1;
  }
  return { day: nextDay, mins: nextMins, updatedAt: nowMs };
}
function formatClock(mins) {
  const wrapped = (Math.floor(mins) % MINS_PER_DAY + MINS_PER_DAY) % MINS_PER_DAY;
  const hh = Math.floor(wrapped / 60);
  const mm = wrapped % 60;
  return `${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}`;
}
var ROOM_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
function generateRoomCode(length = 6) {
  let out = "";
  for (let i = 0; i < length; i++) {
    out += ROOM_ALPHABET[Math.floor(Math.random() * ROOM_ALPHABET.length)];
  }
  return out;
}
function normalizeRoomCode(raw) {
  return String(raw || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 8);
}
function isValidRoomCode(raw) {
  const code = normalizeRoomCode(raw);
  return code.length >= 4 && code.length <= 8;
}
function sanitizeText(raw, maxLen) {
  return String(raw || "").replace(/[\u0000-\u001F\u007F]/g, " ").replace(/\s+/g, " ").trim().slice(0, maxLen);
}
function sanitizePlayerName(raw, role) {
  const cleaned = sanitizeText(raw, 20);
  if (cleaned.length >= 2) return cleaned;
  return role === "girl" ? "Zus" : "Piter";
}
function sanitizeChatMessage(raw) {
  return sanitizeText(raw, 220);
}
function getRoleDisplayName(role) {
  return role === "girl" ? "Zus" : "Piter";
}
function getPartnerRole(role) {
  return role === "girl" ? "boy" : "girl";
}
function isValidScene(raw) {
  return Object.prototype.hasOwnProperty.call(SCENE_CATALOG, raw);
}
function clampNumber(v, min, max, fallback) {
  const n = typeof v === "number" && Number.isFinite(v) ? v : fallback;
  return Math.max(min, Math.min(max, n));
}
function checkRateLimit(bucket, nowMs, maxEvents, windowMs) {
  bucket.timestamps = bucket.timestamps.filter((t) => nowMs - t < windowMs);
  if (bucket.timestamps.length >= maxEvents) return false;
  bucket.timestamps.push(nowMs);
  return true;
}
var INVITE_TTL_MS = 3e4;
function isInviteExpired(invite, nowMs = Date.now()) {
  return invite.status === "pending" && nowMs >= invite.expiresAt;
}
function createInitialSharedState() {
  return {
    home: {
      room: "yard",
      treeOn: true,
      discoOn: false,
      jacuzziOn: false,
      redVibe: false,
      tvChannel: 0,
      servedFood: null,
      bitesLeft: 0,
      sleeping: false,
      duneCinema: false,
      coupleMode: null,
      coupleBy: null,
      coupleUntil: 0,
      polaroidAt: 0
    },
    park: {},
    cafe: { items: [] },
    coop2p: {
      level: 0,
      collectedOrnaments: [],
      collectedPickups: [],
      litCheckpoints: [],
      levers: {},
      crates: {},
      deadByRole: { girl: false, boy: false },
      restarts: 0,
      cleared: false
    },
    range: {
      scores: { girl: 0, boy: 0 },
      headshots: { girl: 0, boy: 0 },
      combo: { girl: 0, boy: 0 },
      targets: {},
      match: createInitialRangeMatch(),
      coop: createInitialRangeCoop(),
      bestScores: { pvp: 0, coop: 0 }
    },
    paint: {
      bgId: "canvas_white",
      strokes: [],
      match: null
    },
    weather: pickWeatherForClock(1, 540, Date.now()),
    homeDecor: createInitialHomeDecor(),
    cooking: {
      session: null,
      activeBuffs: []
    },
    duoQuests: createDailyQuestBoard(1),
    tournament: null,
    chronicle: [],
    arkadia: createInitialArkadiaState(),
    minigames: {}
  };
}
function createInitialSnapshot(scene = "map") {
  return {
    scene,
    subScene: "yard",
    x: 420,
    y: 420,
    vx: 0,
    vy: 0,
    facing: 1,
    anim: "idle",
    ts: Date.now()
  };
}
function sanitizeMinigameBag(raw) {
  const out = {};
  if (!raw || typeof raw !== "object") return out;
  const entries = Object.entries(raw).slice(0, 12);
  for (const [k, v] of entries) {
    const key = sanitizeText(k, 24);
    if (!key) continue;
    if (v === null) out[key] = null;
    else if (typeof v === "boolean") out[key] = v;
    else if (typeof v === "number" && Number.isFinite(v)) out[key] = Math.max(-999999, Math.min(9999999, v));
    else if (typeof v === "string") out[key] = sanitizeText(v, 48);
  }
  return out;
}
function sanitizeSnapshot(raw, fallback) {
  const scene = typeof raw.scene === "string" && isValidScene(raw.scene) ? raw.scene : fallback.scene;
  const subScene = typeof raw.subScene === "string" ? sanitizeText(raw.subScene, 32) : fallback.subScene;
  return {
    scene,
    subScene,
    x: clampNumber(raw.x, -1e3, 12e3, fallback.x),
    y: clampNumber(raw.y, -5e4, 5e4, fallback.y),
    vx: clampNumber(raw.vx, -2e3, 2e3, 0),
    vy: clampNumber(raw.vy, -2e3, 2e3, 0),
    facing: raw.facing === -1 ? -1 : 1,
    anim: typeof raw.anim === "string" ? sanitizeText(raw.anim, 24) : "idle",
    stateTag: typeof raw.stateTag === "string" ? sanitizeText(raw.stateTag, 24) : void 0,
    angle: raw.angle !== void 0 ? clampNumber(raw.angle, -Math.PI * 4, Math.PI * 4, 0) : void 0,
    hp: raw.hp !== void 0 ? clampNumber(raw.hp, 0, 1e3, 100) : void 0,
    maxHp: raw.maxHp !== void 0 ? clampNumber(raw.maxHp, 1, 1e3, 100) : void 0,
    heightM: raw.heightM !== void 0 ? Math.floor(clampNumber(raw.heightM, 0, 99999, 0)) : void 0,
    progress: raw.progress !== void 0 ? clampNumber(raw.progress, 0, 99999, 0) : void 0,
    lap: raw.lap !== void 0 ? Math.floor(clampNumber(raw.lap, 0, 20, 0)) : void 0,
    seated: Boolean(raw.seated),
    resting: Boolean(raw.resting),
    hop: clampNumber(raw.hop, 0, 160, 0),
    aimX: raw.aimX !== void 0 ? clampNumber(raw.aimX, 0, 640, 320) : void 0,
    aimY: raw.aimY !== void 0 ? clampNumber(raw.aimY, 0, 360, 180) : void 0,
    wpn: raw.wpn !== void 0 ? Math.floor(clampNumber(raw.wpn, 0, 20, 0)) : void 0,
    score: raw.score !== void 0 ? Math.floor(clampNumber(raw.score, 0, 9999999, 0)) : void 0,
    combo: raw.combo !== void 0 ? Math.floor(clampNumber(raw.combo, 0, 999, 0)) : void 0,
    headshots: raw.headshots !== void 0 ? Math.floor(clampNumber(raw.headshots, 0, 99999, 0)) : void 0,
    dead: Boolean(raw.dead),
    onDoor: Boolean(raw.onDoor),
    barking: Boolean(raw.barking),
    cupCol: typeof raw.cupCol === "string" ? sanitizeText(raw.cupCol, 24) : void 0,
    smoking: Boolean(raw.smoking),
    herbing: Boolean(raw.herbing),
    herbKind: typeof raw.herbKind === "string" ? sanitizeText(raw.herbKind, 18) : void 0,
    herbColor: typeof raw.herbColor === "string" ? sanitizeText(raw.herbColor, 20) : void 0,
    spinning: Boolean(raw.spinning),
    vomiting: Boolean(raw.vomiting),
    crawling: Boolean(raw.crawling),
    wobbling: Boolean(raw.wobbling),
    activity: typeof raw.activity === "string" ? sanitizeText(raw.activity, 24) : void 0,
    coupleMode: typeof raw.coupleMode === "string" ? sanitizeText(raw.coupleMode, 24) : void 0,
    outfitId: typeof raw.outfitId === "string" ? sanitizeText(raw.outfitId, 32) : void 0,
    hairColor: typeof raw.hairColor === "string" ? sanitizeText(raw.hairColor, 24) : void 0,
    ts: Date.now()
  };
}

// src/shared/paintLogic.ts
var PAINT_CANVAS_W = 900;
var PAINT_CANVAS_H = 580;
var PAINT_BACKGROUNDS = [
  { id: "canvas_white", label: "P\u0142\xF3tno", hex: "#FAF8F4", grainHex: "#EFECE5" },
  { id: "parchment", label: "Pergamin", hex: "#F3E7CE", grainHex: "#E5D5B4" },
  { id: "midnight", label: "Nocne", hex: "#141B2D", grainHex: "#1D2842" },
  { id: "blush", label: "Pastel", hex: "#FBE9EE", grainHex: "#F3D6DF" }
];
var PAINT_THEMES = [
  {
    id: "sunset_sea",
    title: "Zach\xF3d s\u0142o\u0144ca nad morzem",
    hint: "Pomara\u0144czowe niebo, fale i odbicie s\u0142o\u0144ca na wodzie",
    category: "Natura",
    palette: ["#F97316", "#FACC15", "#E11D48", "#3B82F6", "#4F46E5"]
  },
  {
    id: "mika_nela_walk",
    title: "Mika i Nela na spacerze",
    hint: "Dwa urocze pieski w parku w\u015Br\xF3d drzewek i kwiatk\xF3w",
    category: "Zwierz\u0119ta",
    palette: ["#FFFFFF", "#78350F", "#10B981", "#F59E0B", "#3B82F6"]
  },
  {
    id: "candle_dinner",
    title: "Romantyczna kolacja przy \u015Bwiecach",
    hint: "Stolik, p\u0142omyki \u015Bwiec, kieliszki i serduszka w tle",
    category: "Romantyczne",
    palette: ["#E11D48", "#F59E0B", "#FDE68A", "#78350F", "#14161F"]
  },
  {
    id: "winter_tree",
    title: "Zimowa choinka z prezentami",
    hint: "Zielone ga\u0142\u0105zki, kolorowe bombki, gwiazda i paczki pod drzewkiem",
    category: "Codzienne",
    palette: ["#10B981", "#E11D48", "#D4AF37", "#3B82F6", "#FFFFFF"]
  },
  {
    id: "space_rocket",
    title: "Kosmiczna rakieta w\u015Br\xF3d planet",
    hint: "Rakieta z ogniem, pier\u015Bcienie Saturna i migocz\u0105ce gwiazdy",
    category: "Fantazja",
    palette: ["#14161F", "#4F46E5", "#F97316", "#FACC15", "#06B6D4"]
  },
  {
    id: "cloud_castle",
    title: "Zamek w chmurach",
    hint: "Wysokie wie\u017Ce, chor\u0105giewki, puszyste ob\u0142oki i t\u0119cza",
    category: "Fantazja",
    palette: ["#CBD5E1", "#8B5CF6", "#3B82F6", "#FACC15", "#FB7185"]
  },
  {
    id: "olka_cafe",
    title: "Przytulna kawiarnia z latte",
    hint: "Gor\u0105ca kawa ze wzorkiem, rogalik, ciep\u0142a lampa i okno",
    category: "Codzienne",
    palette: ["#78350F", "#FDBA74", "#FDE68A", "#FFFFFF", "#C2410C"]
  },
  {
    id: "garden_roses",
    title: "Ogr\xF3dek pe\u0142en r\xF3\u017C i dy\u0144",
    hint: "Grz\u0105dki, pomara\u0144czowe dynie, czerwone r\xF3\u017Ce i konewka",
    category: "Natura",
    palette: ["#10B981", "#84CC16", "#F97316", "#E11D48", "#78350F"]
  },
  {
    id: "wroclaw_fireworks",
    title: "Sylwester i fajerwerki nad miastem",
    hint: "Sylwetki kamienic i kolorowe rozb\u0142yski na nocnym niebie",
    category: "Romantyczne",
    palette: ["#14161F", "#FACC15", "#EC4899", "#06B6D4", "#D946EF"]
  },
  {
    id: "dragon_treasure",
    title: "Smok pilnuj\u0105cy skarbu",
    hint: "Skrzydlaty smok, g\xF3ra z\u0142otych monet i ognisty oddech",
    category: "Fantazja",
    palette: ["#10B981", "#E11D48", "#D4AF37", "#F97316", "#64748B"]
  },
  {
    id: "storm_lighthouse",
    title: "Latarnia morska w burzy",
    hint: "Bia\u0142o-czerwona wie\u017Ca, snop \u015Bwiat\u0142a i wzburzone fale",
    category: "Natura",
    palette: ["#E11D48", "#FFFFFF", "#FACC15", "#3B82F6", "#64748B"]
  },
  {
    id: "hot_air_balloon",
    title: "Balon na gor\u0105ce powietrze",
    hint: "Kolorowa czasza w paski unosz\u0105ca si\u0119 nad wzg\xF3rzami",
    category: "Romantyczne",
    palette: ["#EC4899", "#F97316", "#FACC15", "#06B6D4", "#10B981"]
  },
  {
    id: "mountain_cabin",
    title: "Chatka w za\u015Bnie\u017Conych g\xF3rach",
    hint: "Drewniany domek z dymem z komina, \u015Bwierki i o\u015Bnie\u017Cone szczyty",
    category: "Natura",
    palette: ["#78350F", "#FFFFFF", "#3B82F6", "#10B981", "#F59E0B"]
  },
  {
    id: "coral_reef",
    title: "Rafa koralowa z rybkami",
    hint: "Kolorowe koralowce, b\u0105belki powietrza i \u017C\xF3\u0142te rybki",
    category: "Zwierz\u0119ta",
    palette: ["#06B6D4", "#3B82F6", "#FB7185", "#FACC15", "#14B8A6"]
  },
  {
    id: "magic_mushrooms",
    title: "Magiczny las ze \u015Bwietlikami",
    hint: "\u015Awiec\u0105ce muchomory, wielkie drzewa i z\u0142ote iskierki",
    category: "Fantazja",
    palette: ["#8B5CF6", "#10B981", "#E11D48", "#FACC15", "#14B8A6"]
  },
  {
    id: "pizza_sushi",
    title: "Uczta: pizza i sushi",
    hint: "Tr\xF3jk\u0105ty pizzy z serem, rolki sushi i pa\u0142eczki",
    category: "Codzienne",
    palette: ["#F59E0B", "#E11D48", "#14161F", "#FFFFFF", "#84CC16"]
  },
  {
    id: "supercar_night",
    title: "Neonowy supersamoch\xF3d",
    hint: "Sportowa sylwetka, \u015Bwiec\u0105ce reflektory i mokry asfalt",
    category: "Codzienne",
    palette: ["#E11D48", "#06B6D4", "#D946EF", "#14161F", "#FACC15"]
  },
  {
    id: "partner_portrait",
    title: "Portret drugiej po\u0142\xF3wki",
    hint: "Narysuj swoj\u0105 drug\u0105 po\u0142\xF3wk\u0119 w najbardziej uroczy spos\xF3b!",
    category: "Romantyczne",
    palette: ["#FDBA74", "#FB7185", "#F59E0B", "#3B82F6", "#78350F"]
  },
  {
    id: "waterfall_rainbow",
    title: "T\u0119cza nad wodospadem",
    hint: "Kaskada wody, zielone ska\u0142y i siedem kolor\xF3w \u0142uku",
    category: "Natura",
    palette: ["#06B6D4", "#10B981", "#E11D48", "#FACC15", "#8B5CF6"]
  },
  {
    id: "moon_cat",
    title: "Kot na dachu pod ksi\u0119\u017Cycem",
    hint: "Sylwetka kota patrz\u0105cego na wielki z\u0142oty ksi\u0119\u017Cyc",
    category: "Zwierz\u0119ta",
    palette: ["#14161F", "#FACC15", "#4F46E5", "#CBD5E1", "#F59E0B"]
  },
  {
    id: "tropical_island",
    title: "Tropikalna wyspa z palmami",
    hint: "Z\u0142oty piasek, pochylone palmy, turkusowa woda i hamak",
    category: "Natura",
    palette: ["#FDE68A", "#14B8A6", "#10B981", "#78350F", "#F97316"]
  },
  {
    id: "sunflower_vase",
    title: "S\u0142oneczniki w ceramicznym wazonie",
    hint: "Du\u017Ce \u017C\xF3\u0142te p\u0142atki, ciemne \u015Brodki i elegancki wazon",
    category: "Natura",
    palette: ["#FACC15", "#F59E0B", "#78350F", "#10B981", "#3B82F6"]
  },
  {
    id: "ice_snowman",
    title: "Ba\u0142wanek na lodowisku",
    hint: "Trzy kule \u015Bniegu, marchewkowy nos, szalik i \u0142y\u017Cwy",
    category: "Codzienne",
    palette: ["#FFFFFF", "#06B6D4", "#F97316", "#E11D48", "#14161F"]
  },
  {
    id: "lavender_bike",
    title: "Rower z koszykiem kwiat\xF3w",
    hint: "Retro rower po\u015Br\xF3d fioletowych p\xF3l lawendy",
    category: "Romantyczne",
    palette: ["#8B5CF6", "#D946EF", "#10B981", "#FDE68A", "#FB7185"]
  }
];
var VALID_DRAWABLE_TOOLS = /* @__PURE__ */ new Set([
  "brush",
  "watercolor",
  "pencil",
  "spray",
  "marker",
  "line",
  "rect",
  "circle",
  "fill",
  "eraser"
]);
var HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;
function isValidHexColor(hex) {
  return typeof hex === "string" && HEX_COLOR_RE.test(hex);
}
function getThemeById(id) {
  return PAINT_THEMES.find((t) => t.id === id) || PAINT_THEMES[0];
}
function pickUniqueThemeIds(count, seed) {
  const targetCount = Math.max(1, Math.min(PAINT_THEMES.length, Math.floor(count)));
  const pool = PAINT_THEMES.map((t) => t.id);
  let rngState = typeof seed === "number" && Number.isFinite(seed) ? Math.abs(Math.floor(seed)) || 1 : Date.now() % 2147483647;
  const nextRand = () => {
    rngState = rngState * 48271 % 2147483647;
    return rngState / 2147483647;
  };
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(nextRand() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool.slice(0, targetCount);
}
function sanitizePaintStroke(raw, fallbackAuthor = "girl") {
  if (!raw || typeof raw !== "object") return null;
  const obj = raw;
  const tool = typeof obj.tool === "string" && VALID_DRAWABLE_TOOLS.has(obj.tool) ? obj.tool : null;
  if (!tool) return null;
  const rawPoints = Array.isArray(obj.points) ? obj.points : [];
  const maxPoints = tool === "fill" ? 1 : 400;
  const points = [];
  for (let i = 0; i < Math.min(rawPoints.length, maxPoints); i++) {
    const pt = rawPoints[i];
    if (!pt || typeof pt.x !== "number" || typeof pt.y !== "number") continue;
    if (!Number.isFinite(pt.x) || !Number.isFinite(pt.y)) continue;
    points.push({
      x: Math.round(Math.max(0, Math.min(PAINT_CANVAS_W, pt.x)) * 10) / 10,
      y: Math.round(Math.max(0, Math.min(PAINT_CANVAS_H, pt.y)) * 10) / 10
    });
  }
  if (points.length === 0) return null;
  const author = obj.author === "girl" || obj.author === "boy" ? obj.author : fallbackAuthor;
  const color = isValidHexColor(obj.color) ? obj.color.toUpperCase() : "#14161F";
  const size = typeof obj.size === "number" && Number.isFinite(obj.size) ? Math.max(1, Math.min(72, Math.round(obj.size))) : 8;
  const opacity = typeof obj.opacity === "number" && Number.isFinite(obj.opacity) ? Math.max(0.05, Math.min(1, Math.round(obj.opacity * 100) / 100)) : 1;
  const id = typeof obj.id === "string" && obj.id.trim().length > 0 ? obj.id.slice(0, 64) : `st_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  return {
    id,
    author,
    tool,
    color,
    size,
    opacity,
    points,
    createdAt: typeof obj.createdAt === "number" && Number.isFinite(obj.createdAt) ? obj.createdAt : Date.now()
  };
}
function createPaintMatch(params) {
  const totalRounds = Math.max(1, Math.min(5, Math.floor(params.totalRounds ?? 3)));
  const roundDurationSec = Math.max(30, Math.min(150, Math.floor(params.roundDurationSec ?? 60)));
  const now = params.nowMs ?? Date.now();
  const themeIds = pickUniqueThemeIds(totalRounds, params.seed ?? now);
  return {
    id: `pm_${now}_${Math.random().toString(36).slice(2, 6)}`,
    phase: "drawing",
    round: 1,
    totalRounds,
    roundDurationSec,
    themeIds,
    currentThemeId: themeIds[0],
    roundStartedAt: now,
    roundEndsAt: now + roundDurationSec * 1e3,
    submissions: { girl: null, boy: null },
    votes: { girl: null, boy: null },
    roundHistory: [],
    totalScores: { girl: 0, boy: 0 },
    roundWins: { girl: 0, boy: 0 },
    winner: null
  };
}
function resolvePaintRound(match) {
  const theme = getThemeById(match.currentThemeId);
  const girlArtistry = match.submissions.girl?.metrics.artistryScore ?? 0;
  const boyArtistry = match.submissions.boy?.metrics.artistryScore ?? 0;
  const girlPeerBonus = match.votes.boy !== null ? Math.max(1, Math.min(5, match.votes.boy)) * 10 : match.submissions.girl ? Math.round(girlArtistry * 0.85) : 0;
  const boyPeerBonus = match.votes.girl !== null ? Math.max(1, Math.min(5, match.votes.girl)) * 10 : match.submissions.boy ? Math.round(boyArtistry * 0.85) : 0;
  const girlScore = girlArtistry + girlPeerBonus;
  const boyScore = boyArtistry + boyPeerBonus;
  let winner = "draw";
  if (girlScore > boyScore) winner = "girl";
  else if (boyScore > girlScore) winner = "boy";
  return {
    round: match.round,
    themeId: theme.id,
    themeTitle: theme.title,
    girlScore,
    boyScore,
    girlArtistry,
    boyArtistry,
    girlPeerBonus,
    boyPeerBonus,
    winner
  };
}
function resolvePaintMatchWinner(totalScores, roundWins) {
  if (totalScores.girl > totalScores.boy) return "girl";
  if (totalScores.boy > totalScores.girl) return "boy";
  if (roundWins.girl > roundWins.boy) return "girl";
  if (roundWins.boy > roundWins.girl) return "boy";
  return "draw";
}
function advancePaintMatchAfterJudging(match, nowMs = Date.now()) {
  const result = resolvePaintRound(match);
  const nextHistory = [...match.roundHistory, result];
  const nextTotalScores = {
    girl: match.totalScores.girl + result.girlScore,
    boy: match.totalScores.boy + result.boyScore
  };
  const nextRoundWins = {
    girl: match.roundWins.girl + (result.winner === "girl" ? 1 : 0),
    boy: match.roundWins.boy + (result.winner === "boy" ? 1 : 0)
  };
  if (match.round >= match.totalRounds) {
    return {
      ...match,
      phase: "match_end",
      roundHistory: nextHistory,
      totalScores: nextTotalScores,
      roundWins: nextRoundWins,
      winner: resolvePaintMatchWinner(nextTotalScores, nextRoundWins)
    };
  }
  const nextRound = match.round + 1;
  const nextThemeId = match.themeIds[nextRound - 1] || match.themeIds[0];
  return {
    ...match,
    phase: "drawing",
    round: nextRound,
    currentThemeId: nextThemeId,
    roundStartedAt: nowMs,
    roundEndsAt: nowMs + match.roundDurationSec * 1e3,
    submissions: { girl: null, boy: null },
    votes: { girl: null, boy: null },
    roundHistory: nextHistory,
    totalScores: nextTotalScores,
    roundWins: nextRoundWins,
    winner: null
  };
}

// src/shared/visionElf.ts
var VISION_MAX_QUESTION_LEN = 400;
var VISION_MAX_HISTORY_TURNS = 8;
var VISION_MAX_TURN_LEN = 600;
function sanitizeVisionQuestion(raw) {
  if (typeof raw !== "string") return "";
  return raw.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, " ").replace(/\s+/g, " ").trim().slice(0, VISION_MAX_QUESTION_LEN);
}
function sanitizeVisionHistory(raw) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  for (const item of raw.slice(-VISION_MAX_HISTORY_TURNS)) {
    if (!item || typeof item !== "object") continue;
    const obj = item;
    const role = obj.role === "user" || obj.role === "model" ? obj.role : null;
    if (!role || typeof obj.text !== "string") continue;
    const cleaned = obj.text.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, " ").replace(/\s+/g, " ").trim().slice(0, VISION_MAX_TURN_LEN);
    if (cleaned) out.push({ role, text: cleaned });
  }
  return out;
}
function sanitizeVisionContext(raw) {
  if (!raw || typeof raw !== "object") return {};
  const obj = raw;
  const cleanStr = (v, max) => {
    if (typeof v !== "string") return void 0;
    const s = v.replace(/[\u0000-\u001F\u007F]/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
    return s || void 0;
  };
  const dayNum = typeof obj.day === "number" && Number.isFinite(obj.day) ? Math.max(1, Math.min(99999, Math.floor(obj.day))) : void 0;
  return {
    playerName: cleanStr(obj.playerName, 24),
    timeText: cleanStr(obj.timeText, 12),
    day: dayNum,
    weather: cleanStr(obj.weather, 24)
  };
}
function buildVisionSystemInstruction(ctx = {}) {
  const worldBits = [];
  if (ctx.playerName) worldBits.push(`rozmawiasz z ${ctx.playerName}`);
  if (ctx.day) worldBits.push(`jest dzie\u0144 ${ctx.day}`);
  if (ctx.timeText) worldBits.push(`godzina w wiosce to ${ctx.timeText}`);
  if (ctx.weather) worldBits.push(`pogoda: ${ctx.weather}`);
  const contextLine = worldBits.length > 0 ? `Aktualny kontekst w wiosce: ${worldBits.join(", ")}.` : "Znajdujesz si\u0119 na rynku \u015Bwi\u0105tecznej wioski obok wielkiej choinki.";
  return [
    "Jeste\u015B Vision \u2014 radosnym, weso\u0142ym i nieco psotnym elfem \u015Bwi\u0105tecznym w grze ZusPiterWorld 2026.",
    "Uwielbiasz ta\u0144czy\u0107 przy g\u0142\xF3wnej choince na rynku, czasami przechadzasz si\u0119 po wiosce i znasz jej miejsca: Dom, Ogr\xF3dek, Salon Hayka, Kawiarni\u0119 u Olki, Lodowisko, Jarmark, Park Wschodni, Galeri\u0119 Arkadia, Strzelnic\u0119 i Klub NewTouch.",
    contextLine,
    "Odpowiadaj zawsze naturalnie po polsku (chyba \u017Ce gracz napisze w innym j\u0119zyku).",
    "Twoje odpowiedzi maj\u0105 by\u0107 \u017Cywe, ciep\u0142e, tw\xF3rcze i zwi\u0119z\u0142e \u2014 najlepiej 1\u20133 kr\xF3tkie zdania (maksymalnie ok. 45 s\u0142\xF3w), bez list w markdownie i bez zb\u0119dnego formatowania.",
    "Mo\u017Cesz czasem u\u017Cy\u0107 pojedynczej \u015Bwi\u0105tecznej emotki, np. \u{1F384}, \u2728, \u2744\uFE0F lub \u{1F3B6}.",
    "Nigdy nie m\xF3w, \u017Ce jeste\u015B modelem j\u0119zykowym, botem ani AI \u2014 odpowiadaj w pe\u0142ni jako prawdziwy elf Vision."
  ].join(" ");
}

// server.ts
var __filename = fileURLToPath(import.meta.url);
var __dirname = path.dirname(__filename);
var PORT = Number(process.env.PORT) || 3e3;
var isProd = process.env.NODE_ENV === "production";
var _geminiClient = null;
var _geminiKeyUsed;
function getGeminiClient() {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;
  if (!_geminiClient || _geminiKeyUsed !== apiKey) {
    _geminiClient = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { "User-Agent": "aistudio-build" } }
    });
    _geminiKeyUsed = apiKey;
  }
  return _geminiClient;
}
var visionRateBuckets = /* @__PURE__ */ new Map();
var rooms = /* @__PURE__ */ new Map();
function randomId(prefix) {
  return `${prefix}_${Math.random().toString(36).slice(2, 10)}`;
}
function sendJson(ws, msg) {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(msg));
  }
}
function broadcast(room, msg, excludeId) {
  const payload = JSON.stringify(msg);
  for (const [cid, client] of room.clients.entries()) {
    if (excludeId && cid === excludeId) continue;
    if (client.ws.readyState === WebSocket.OPEN) {
      client.ws.send(payload);
    }
  }
}
function getOrCreateRoom(rawCode) {
  let code = rawCode ? normalizeRoomCode(rawCode) : "";
  if (!isValidRoomCode(code)) {
    do {
      code = generateRoomCode(6);
    } while (rooms.has(code));
  }
  const existing = rooms.get(code);
  if (existing) {
    existing.lastActivityAt = Date.now();
    return existing;
  }
  const room = {
    code,
    players: /* @__PURE__ */ new Map(),
    clients: /* @__PURE__ */ new Map(),
    messages: [],
    clock: createInitialClock(Date.now()),
    shared: createInitialSharedState(),
    activeInvite: null,
    activeWorld: null,
    createdAt: Date.now(),
    lastActivityAt: Date.now()
  };
  rooms.set(code, room);
  return room;
}
function tickRoomClock(room, nowMs = Date.now()) {
  const elapsedSec = (nowMs - room.clock.updatedAt) / 1e3;
  if (elapsedSec > 0.05) {
    room.clock = advanceClock(room.clock, elapsedSec, nowMs);
  }
}
function appendSystemMessage(room, text) {
  const msg = {
    id: randomId("sys"),
    fromId: "system",
    role: "girl",
    name: "System",
    text: sanitizeChatMessage(text),
    kind: "system",
    ts: Date.now()
  };
  room.messages.push(msg);
  if (room.messages.length > 80) room.messages.splice(0, room.messages.length - 80);
  broadcast(room, { type: "chat:message", message: msg });
  return msg;
}
function roomPlayersList(room) {
  return Array.from(room.players.values());
}
function leaveCurrentRoom(client) {
  if (!client.roomCode) return;
  const room = rooms.get(client.roomCode);
  client.roomCode = null;
  if (!room) return;
  const player = room.players.get(client.id);
  room.clients.delete(client.id);
  room.players.delete(client.id);
  room.lastActivityAt = Date.now();
  if (player) {
    room.shared.coop2p.deadByRole[player.role] = false;
    room.shared.arkadia = applyArkadiaAction(room.shared.arkadia, player.role, "stand_table", {}, Date.now()).state;
    room.shared.arkadia = applyArkadiaAction(room.shared.arkadia, player.role, "exit_fitting", {}, Date.now()).state;
    appendSystemMessage(room, `${player.name} (${getRoleDisplayName(player.role)}) wyszed\u0142(-a) z pokoju.`);
  }
  broadcast(room, { type: "room:players", players: roomPlayersList(room) });
  if (room.clients.size === 0) {
    room.lastActivityAt = Date.now();
  }
}
function applySharedAction(room, role, payload) {
  const data = payload.data && typeof payload.data === "object" ? payload.data : {};
  const now = Date.now();
  if (payload.scope === "home") {
    const h = room.shared.home;
    switch (payload.action) {
      case "room":
        if (typeof data.room === "string") h.room = sanitizeText(data.room, 24);
        break;
      case "toggle": {
        const key = String(data.key || data.actId || "");
        const hasVal = data.value !== void 0;
        if (key === "treeOn" || key === "tree") h.treeOn = hasVal ? Boolean(data.value) : !h.treeOn;
        if (key === "discoOn" || key === "music" || key === "dj") h.discoOn = hasVal ? Boolean(data.value) : !h.discoOn;
        if (key === "jacuzziOn" || key === "jacuzzi") h.jacuzziOn = hasVal ? Boolean(data.value) : !h.jacuzziOn;
        if (key === "redVibe" || key === "vibe" || key === "rgb") h.redVibe = hasVal ? Boolean(data.value) : !h.redVibe;
        if (key === "sleeping" || key === "sleep") h.sleeping = hasVal ? Boolean(data.value) : !h.sleeping;
        if (key === "duneCinema" || key === "dune_cinema") h.duneCinema = hasVal ? Boolean(data.value) : !h.duneCinema;
        if (key === "tvChannel" || key === "tv") h.tvChannel = hasVal ? Math.floor(clampNumber(data.value, 0, 10, 0)) : (h.tvChannel + 1) % 6;
        break;
      }
      case "food":
        h.servedFood = typeof data.food === "string" ? sanitizeText(data.food, 32) : null;
        h.bitesLeft = Math.floor(clampNumber(data.bitesLeft, 0, 12, 4));
        break;
      case "bite":
        h.bitesLeft = Math.max(0, h.bitesLeft - 1);
        if (h.bitesLeft <= 0) h.servedFood = null;
        break;
      case "couple":
        h.coupleMode = typeof data.mode === "string" ? sanitizeText(data.mode, 24) : null;
        h.coupleBy = role;
        h.coupleUntil = now + 4500;
        break;
      case "polaroid":
        h.polaroidAt = now;
        break;
      case "garden":
        if (!room.shared.minigames.home) {
          room.shared.minigames.home = { scores: { girl: 0, boy: 0 }, state: {}, lastAction: "", lastBy: null, updatedAt: now };
        }
        if (typeof data.gardenJson === "string" && data.gardenJson.length <= 4096) {
          room.shared.minigames.home.state.gardenJson = data.gardenJson;
        }
        room.shared.minigames.home.lastAction = "garden";
        room.shared.minigames.home.lastBy = role;
        room.shared.minigames.home.updatedAt = now;
        break;
      case "decor":
        if (!room.shared.minigames.home) {
          room.shared.minigames.home = { scores: { girl: 0, boy: 0 }, state: {}, lastAction: "", lastBy: null, updatedAt: now };
        }
        if (typeof data.decorJson === "string" && data.decorJson.length <= 2048) {
          room.shared.minigames.home.state.decorJson = data.decorJson;
        }
        room.shared.minigames.home.lastAction = "decor";
        room.shared.minigames.home.lastBy = role;
        room.shared.minigames.home.updatedAt = now;
        break;
      default:
        break;
    }
  } else if (payload.scope === "cafe") {
    if (payload.action === "order") {
      const item = sanitizeText(String(data.item || "Kawa"), 24);
      const col = sanitizeText(String(data.col || "#f59e0b"), 16);
      const tableIdx = Math.floor(clampNumber(data.tableIdx, 0, 3, 0));
      room.shared.cafe.items.push({
        id: randomId("cafe"),
        item,
        col,
        tableIdx,
        by: role,
        ts: now
      });
      if (room.shared.cafe.items.length > 8) room.shared.cafe.items.shift();
    } else if (payload.action === "clear") {
      room.shared.cafe.items = [];
    }
  } else if (payload.scope === "2p") {
    const c = room.shared.coop2p;
    if (payload.action === "level") {
      const lvl = Math.floor(clampNumber(data.level, 0, 30, 0));
      c.level = lvl;
      c.collectedOrnaments = [];
      c.collectedPickups = [];
      c.litCheckpoints = [];
      c.levers = {};
      c.crates = {};
      c.deadByRole = { girl: false, boy: false };
      c.cleared = false;
    } else if (payload.action === "ornament") {
      const idx = Math.floor(clampNumber(data.idx, 0, 200, -1));
      if (idx >= 0 && !c.collectedOrnaments.includes(idx)) c.collectedOrnaments.push(idx);
    } else if (payload.action === "pickup") {
      const idx = Math.floor(clampNumber(data.idx, 0, 200, -1));
      if (idx >= 0 && !c.collectedPickups.includes(idx)) c.collectedPickups.push(idx);
    } else if (payload.action === "checkpoint") {
      const idx = Math.floor(clampNumber(data.idx, 0, 100, -1));
      if (idx >= 0 && !c.litCheckpoints.includes(idx)) c.litCheckpoints.push(idx);
    } else if (payload.action === "lever") {
      const idx = String(Math.floor(clampNumber(data.idx, 0, 50, 0)));
      c.levers[idx] = Boolean(data.on);
    } else if (payload.action === "crate") {
      const idx = String(Math.floor(clampNumber(data.idx, 0, 50, 0)));
      c.crates[idx] = {
        x: clampNumber(data.x, 0, 3200, 0),
        y: clampNumber(data.y, 0, 1e3, 0)
      };
    } else if (payload.action === "dead") {
      c.deadByRole[role] = true;
    } else if (payload.action === "respawn") {
      c.deadByRole[role] = false;
    } else if (payload.action === "restart") {
      const useCp = Boolean(data.useCheckpoint);
      if (!useCp) {
        c.collectedOrnaments = [];
        c.collectedPickups = [];
        c.litCheckpoints = [];
        c.levers = {};
        c.crates = {};
      }
      c.deadByRole = { girl: false, boy: false };
      c.cleared = false;
      c.restarts += 1;
    } else if (payload.action === "clear") {
      c.cleared = true;
    }
  } else if (payload.scope === "range") {
    const r = room.shared.range;
    if (payload.action === "score") {
      r.scores[role] = Math.floor(clampNumber(data.score, 0, 9999999, r.scores[role]));
      if (data.headshots !== void 0) {
        r.headshots[role] = Math.floor(clampNumber(data.headshots, 0, 99999, r.headshots[role]));
      }
      if (data.combo !== void 0) {
        r.combo[role] = Math.floor(clampNumber(data.combo, 0, 999, r.combo[role]));
      }
    } else if (payload.action === "target_hit") {
      const tid = String(Math.floor(clampNumber(data.targetId, 0, 30, -1)));
      if (tid !== "-1") {
        const maxHp = Math.floor(clampNumber(data.maxHp, 1, 200, 5));
        const hp = Math.floor(clampNumber(data.hp, 0, maxHp, maxHp));
        const downMs = clampNumber(data.downT, 0, 10, 0) * 1e3;
        r.targets[tid] = {
          id: Number(tid),
          hp,
          maxHp,
          downUntil: downMs > 0 ? now + downMs : 0
        };
      }
    } else if (payload.action === "clear_decals") {
      r.targets = {};
    } else if (payload.action === "reset") {
      r.scores = { girl: 0, boy: 0 };
      r.headshots = { girl: 0, boy: 0 };
      r.combo = { girl: 0, boy: 0 };
      r.targets = {};
    } else if (payload.action === "match_start") {
      const totalRounds = Math.floor(clampNumber(data.totalRounds, 1, 3, 3));
      r.scores = { girl: 0, boy: 0 };
      r.headshots = { girl: 0, boy: 0 };
      r.combo = { girl: 0, boy: 0 };
      r.targets = {};
      r.match = startRangeMatch(now, totalRounds);
      appendSystemMessage(room, `\u{1F3AF} ${getRoleDisplayName(role)} rozpocz\u0105\u0142(-\u0119\u0142a) mecz na Strzelnicy (${totalRounds} rundy)!`);
    } else if (payload.action === "match_stop") {
      r.match = createInitialRangeMatch();
    } else if (payload.action === "round_next") {
      if (r.match.active && r.match.phase === "round_end") {
        r.match = advanceRangeToNextRound(r.match, now);
      }
    } else if (payload.action === "round_hit") {
      const pts = clampNumber(data.points, 0, 5e3, 0);
      const isHead = Boolean(data.isHeadshot);
      r.match = applyRangeRoundScore(r.match, role, pts, isHead);
      r.scores[role] = r.match.totalScores[role];
      if (isHead) r.headshots[role] += 1;
      const topPvp = Math.max(r.match.totalScores.girl, r.match.totalScores.boy);
      if (topPvp > r.bestScores.pvp) r.bestScores.pvp = topPvp;
    } else if (payload.action === "coop_start") {
      r.match = createInitialRangeMatch();
      r.coop = startRangeCoopWave(1, 0, 5, 0);
      appendSystemMessage(room, `\u{1F6E1}\uFE0F ${getRoleDisplayName(role)} uruchomi\u0142(-a) Strzelnic\u0119 Co-op (Obrona przed Falami)!`);
    } else if (payload.action === "coop_hit") {
      const pts = clampNumber(data.points, 0, 5e3, 100);
      const res = applyRangeCoopHit(r.coop, role, pts, now);
      r.coop = res.next;
      if (r.coop.teamScore > r.bestScores.coop) r.bestScores.coop = r.coop.teamScore;
      if (res.waveCleared && r.coop.phase === "wave" && r.coop.wave < r.coop.maxWaves) {
        r.coop = startRangeCoopWave(r.coop.wave + 1, r.coop.teamScore, r.coop.hearts, r.coop.duoCombos);
      } else if (r.coop.phase === "victory") {
        appendSystemMessage(room, `\u{1F3C6} Zwyci\u0119stwo na Strzelnicy Co-op! Wynik dru\u017Cyny: ${r.coop.teamScore} pkt!`);
      }
    } else if (payload.action === "coop_leak") {
      r.coop = applyRangeCoopLeak(r.coop);
      if (r.coop.phase === "defeat") {
        appendSystemMessage(room, `\u{1F4A5} Koniec fal na Strzelnicy Co-op (Fala ${r.coop.wave}, ${r.coop.teamScore} pkt).`);
      }
    } else if (payload.action === "coop_stop") {
      r.coop = createInitialRangeCoop();
    }
  } else if (payload.scope === "decor") {
    const hd = room.shared.homeDecor;
    if (payload.action === "buy") {
      const itemId = sanitizeText(String(data.itemId || ""), 32);
      if (DECOR_CATALOG.some((d) => d.id === itemId) && !hd.ownedIds.includes(itemId)) {
        hd.ownedIds.push(itemId);
      }
    } else if (payload.action === "place") {
      const itemId = sanitizeText(String(data.itemId || ""), 32);
      const roomId = sanitizeText(String(data.room || "living"), 20);
      if (DECOR_CATALOG.some((d) => d.id === itemId) && hd.placed.length < 28) {
        hd.placed.push({
          uid: sanitizeText(String(data.uid || randomId("dec")), 32),
          itemId,
          room: roomId,
          x: clampNumber(data.x, 40, 600, 320),
          y: clampNumber(data.y, 130, 315, 225),
          flipped: Boolean(data.flipped)
        });
      }
    } else if (payload.action === "move") {
      const uid = sanitizeText(String(data.uid || ""), 32);
      const found = hd.placed.find((p) => p.uid === uid);
      if (found) {
        found.x = clampNumber(data.x, 40, 600, found.x);
        found.y = clampNumber(data.y, 130, 315, found.y);
      }
    } else if (payload.action === "flip") {
      const uid = sanitizeText(String(data.uid || ""), 32);
      const found = hd.placed.find((p) => p.uid === uid);
      if (found) found.flipped = !found.flipped;
    } else if (payload.action === "remove") {
      const uid = sanitizeText(String(data.uid || ""), 32);
      hd.placed = hd.placed.filter((p) => p.uid !== uid);
    } else if (payload.action === "hang_art") {
      const slotId = String(data.slotId || "living_center");
      if (["living_left", "living_center", "living_right", "bedroom_main"].includes(slotId)) {
        const img = typeof data.imageDataUrl === "string" && data.imageDataUrl.startsWith("data:image/") ? data.imageDataUrl.slice(0, 14e4) : "";
        if (img) {
          hd.wallArt = hd.wallArt.filter((w) => w.slotId !== slotId);
          hd.wallArt.push({
            slotId,
            paintingId: sanitizeText(String(data.paintingId || randomId("art")), 40),
            title: sanitizeText(String(data.title || "Obraz"), 48),
            authorName: sanitizeText(String(data.authorName || getRoleDisplayName(role)), 24),
            imageDataUrl: img,
            frameStyle: data.frameStyle === "obsidian" || data.frameStyle === "oak" ? data.frameStyle : "gold",
            hungAt: now,
            room: typeof data.room === "string" ? sanitizeText(data.room, 24) : void 0,
            x: typeof data.x === "number" && Number.isFinite(data.x) ? Math.max(38, Math.min(602, Math.round(data.x))) : void 0,
            y: typeof data.y === "number" && Number.isFinite(data.y) ? Math.max(46, Math.min(198, Math.round(data.y))) : void 0
          });
          appendSystemMessage(room, `\u{1F5BC}\uFE0F ${getRoleDisplayName(role)} powiesi\u0142(-a) obraz \u201E${sanitizeText(String(data.title || "Dzie\u0142o"), 40)}\u201D na \u015Bcianie Domu!`);
        }
      }
    } else if (payload.action === "move_art") {
      const slotId = String(data.slotId || "");
      const target = hd.wallArt.find((w) => w.slotId === slotId);
      if (target) {
        if (typeof data.x === "number" && Number.isFinite(data.x)) target.x = Math.max(38, Math.min(602, Math.round(data.x)));
        if (typeof data.y === "number" && Number.isFinite(data.y)) target.y = Math.max(46, Math.min(198, Math.round(data.y)));
        if (typeof data.room === "string" && data.room.trim()) target.room = sanitizeText(data.room.trim(), 24);
        if (data.frameStyle === "obsidian" || data.frameStyle === "oak" || data.frameStyle === "gold") target.frameStyle = data.frameStyle;
      }
    } else if (payload.action === "remove_art") {
      const slotId = String(data.slotId || "");
      hd.wallArt = hd.wallArt.filter((w) => w.slotId !== slotId);
    }
  } else if (payload.scope === "cooking") {
    const ck = room.shared.cooking;
    if (payload.action === "start") {
      const recipeId = sanitizeText(String(data.recipeId || ""), 36);
      ck.session = createCookingSession(recipeId, role, now);
      const rec = COOKING_RECIPES.find((r) => r.id === ck.session.recipeId);
      appendSystemMessage(room, `\u{1F373} ${getRoleDisplayName(role)} zaczyna gotowa\u0107 w Kuchni 2P: ${rec ? rec.name : recipeId}!`);
    } else if (payload.action === "chop" && ck.session && ck.session.phase === "cooking") {
      ck.session.chopsDone = Math.min(ck.session.chopsTarget, ck.session.chopsDone + 1);
    } else if (payload.action === "heat" && ck.session && ck.session.phase === "cooking") {
      ck.session.heatLevel = clampNumber(data.heatLevel, 0, 100, ck.session.heatLevel);
      const inZone = ck.session.heatLevel >= 40 && ck.session.heatLevel <= 74;
      ck.session.heatQualitySum += inZone ? 1 : 0.35;
      ck.session.heatTicks += 1;
    } else if (payload.action === "spice" && ck.session && ck.session.phase === "cooking") {
      if (!ck.session.spiceAddedBy.includes(role)) ck.session.spiceAddedBy.push(role);
    } else if (payload.action === "finish" && ck.session) {
      const evalRes = evaluateCookingResult(ck.session);
      ck.session.phase = "done";
      ck.session.finalQuality = evalRes.quality;
      ck.session.starsEarned = evalRes.stars;
      const rec = COOKING_RECIPES.find((r) => r.id === ck.session.recipeId);
      if (rec) {
        const buffId = `buff_${rec.buffKind}`;
        ck.activeBuffs = ck.activeBuffs.filter((b) => b.expiresAt > now && b.kind !== rec.buffKind).concat({
          id: buffId,
          recipeId: rec.id,
          name: rec.name,
          emoji: rec.emoji,
          kind: rec.buffKind,
          label: rec.buffLabel,
          expiresAt: now + rec.buffDurationSec * 1e3
        });
        room.shared.duoQuests = incrementDuoQuest(room.shared.duoQuests, "cook_together", 1);
        room.shared.chronicle = [
          createChronicleEntry({
            day: room.clock.day,
            title: `Kuchnia 2P: ${rec.name}`,
            desc: `Ugotowano na ${evalRes.stars}\u2605 (${evalRes.quality}%)${evalRes.duoBonus ? " z bonusem pary!" : ""}`,
            category: "cooking",
            emoji: rec.emoji
          }, now),
          ...room.shared.chronicle
        ].slice(0, 30);
      }
    } else if (payload.action === "cancel") {
      ck.session = null;
    }
  } else if (payload.scope === "quests") {
    if (payload.action === "progress") {
      const qid = sanitizeText(String(data.questId || ""), 32);
      const amt = clampNumber(data.amount, 1, 5e3, 1);
      room.shared.duoQuests = incrementDuoQuest(room.shared.duoQuests, qid, amt);
    } else if (payload.action === "claim") {
      const qid = sanitizeText(String(data.questId || ""), 32);
      if (!room.shared.duoQuests.claimed[qid]) {
        room.shared.duoQuests.claimed[qid] = true;
        if (typeof data.unlockDecorId === "string" && !room.shared.homeDecor.ownedIds.includes(data.unlockDecorId)) {
          room.shared.homeDecor.ownedIds.push(sanitizeText(data.unlockDecorId, 32));
        }
        appendSystemMessage(room, `\u{1F3C5} Odebrano nagrod\u0119 za wsp\xF3lny Kontrakt Dnia!`);
      }
    }
  } else if (payload.scope === "tournament") {
    if (payload.action === "start") {
      const count = data.stageCount === 5 ? 5 : 3;
      room.shared.tournament = createTournament(count, now);
      appendSystemMessage(room, `\u{1F3C6} ${getRoleDisplayName(role)} rozpocz\u0105\u0142(-\u0119\u0142a) Grand Prix Par (${count} konkurencje)!`);
    } else if (payload.action === "stage_result" && room.shared.tournament) {
      const g = clampNumber(data.girlPts, 0, 99999, 0);
      const b = clampNumber(data.boyPts, 0, 99999, 0);
      room.shared.tournament = recordTournamentStage(room.shared.tournament, g, b);
      if (room.shared.tournament.phase === "finished") {
        const trophyId = room.shared.tournament.trophyId;
        if (!room.shared.homeDecor.trophies.includes(trophyId)) {
          room.shared.homeDecor.trophies.push(trophyId);
          room.shared.homeDecor.ownedIds.push(trophyId);
        }
        const winTxt = room.shared.tournament.winner === "girl" ? "Zus" : room.shared.tournament.winner === "boy" ? "Piter" : "Remis";
        room.shared.chronicle = [
          createChronicleEntry({
            day: room.clock.day,
            title: `Grand Prix Par \u2014 ${winTxt}`,
            desc: `Wynik ko\u0144cowy: Zus ${room.shared.tournament.scores.girl} : ${room.shared.tournament.scores.boy} Piter`,
            category: "tournament",
            emoji: "\u{1F3C6}"
          }, now),
          ...room.shared.chronicle
        ].slice(0, 30);
        appendSystemMessage(room, `\u{1F451} Koniec Grand Prix Par! Puchar trafi\u0142 do Domu (${winTxt})!`);
      }
    } else if (payload.action === "end") {
      room.shared.tournament = null;
    }
  } else if (payload.scope === "chronicle") {
    if (payload.action === "add") {
      const cat = String(data.category || "love");
      const validCat = ["art", "cooking", "range", "tournament", "love", "pet"].includes(cat) ? cat : "love";
      const img = typeof data.imageDataUrl === "string" && data.imageDataUrl.startsWith("data:image/") ? data.imageDataUrl.slice(0, 12e4) : void 0;
      room.shared.chronicle = [
        createChronicleEntry({
          day: room.clock.day,
          title: sanitizeText(String(data.title || "Wspomnienie"), 56),
          desc: sanitizeText(String(data.desc || ""), 140),
          category: validCat,
          emoji: sanitizeText(String(data.emoji || "\u2728"), 8),
          imageDataUrl: img
        }, now),
        ...room.shared.chronicle
      ].slice(0, 30);
    }
  } else if (payload.scope === "weather") {
    if (payload.action === "cycle") {
      const order = ["sunny", "rain", "snow", "golden_hour"];
      const curIdx = order.indexOf(room.shared.weather.kind);
      const nextKind = order[(curIdx + 1) % order.length];
      room.shared.weather = { ...WEATHER_DEFS[nextKind], changedAt: now };
      appendSystemMessage(room, `${room.shared.weather.emoji} Zmiana pogody: ${room.shared.weather.label}!`);
    }
  } else if (payload.scope === "arkadia") {
    const res = applyArkadiaAction(room.shared.arkadia, role, payload.action, data, now);
    if (res.changed) {
      room.shared.arkadia = res.state;
      if (res.systemNote) appendSystemMessage(room, res.systemNote);
    }
  } else if (payload.scope === "minigame") {
    const sc = payload.scene;
    if (sc && isValidScene(sc)) {
      if (!room.shared.minigames[sc]) {
        room.shared.minigames[sc] = {
          scores: { girl: 0, boy: 0 },
          state: {},
          lastAction: "",
          lastBy: null,
          updatedAt: now
        };
      }
      const mg = room.shared.minigames[sc];
      if (data.score !== void 0) {
        mg.scores[role] = Math.floor(clampNumber(data.score, 0, 9999999, mg.scores[role]));
      }
      if (data.state && typeof data.state === "object") {
        Object.assign(mg.state, sanitizeMinigameBag(data.state));
        const keys = Object.keys(mg.state);
        if (keys.length > 20) {
          for (const oldKey of keys.slice(0, keys.length - 20)) delete mg.state[oldKey];
        }
      }
      mg.lastAction = sanitizeText(payload.action, 32);
      mg.lastBy = role;
      mg.updatedAt = now;
    }
  } else if (payload.scope === "couple") {
    room.shared.home.coupleMode = typeof data.mode === "string" ? sanitizeText(data.mode, 24) : "hug";
    room.shared.home.coupleBy = role;
    room.shared.home.coupleUntil = now + 4e3;
  }
}
async function startServer() {
  const app = express();
  app.disable("x-powered-by");
  app.use(express.json({ limit: "64kb" }));
  app.get("/api/health", (_req, res) => {
    res.json({ ok: true, rooms: rooms.size, dayDurationSec: 900 });
  });
  app.get("/api/room/:code", (req, res) => {
    const code = normalizeRoomCode(req.params.code || "");
    const room = rooms.get(code);
    if (!room) {
      res.status(404).json({ exists: false, code });
      return;
    }
    tickRoomClock(room);
    res.json({
      exists: true,
      code: room.code,
      playerCount: room.players.size,
      roles: Array.from(room.players.values()).map((p) => p.role),
      clock: room.clock
    });
  });
  app.post("/api/vision-elf", async (req, res) => {
    const ip = String(req.ip || req.socket.remoteAddress || "unknown").slice(0, 64);
    let bucket = visionRateBuckets.get(ip);
    if (!bucket) {
      bucket = { timestamps: [] };
      visionRateBuckets.set(ip, bucket);
    }
    if (visionRateBuckets.size > 500) {
      visionRateBuckets.clear();
      visionRateBuckets.set(ip, bucket);
    }
    if (!checkRateLimit(bucket, Date.now(), 12, 6e4)) {
      res.status(429).json({
        error: "Vision potrzebuje chwili oddechu od ta\u0144ca i rozmowy. Spr\xF3buj ponownie za moment."
      });
      return;
    }
    const question = sanitizeVisionQuestion(req.body?.question);
    if (!question) {
      res.status(400).json({ error: "Napisz pytanie dla elfa Vision." });
      return;
    }
    const history = sanitizeVisionHistory(req.body?.history);
    const context = sanitizeVisionContext(req.body?.context);
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error: "Brak skonfigurowanego klucza API Gemini po stronie serwera. Ustaw go w Settings > Secrets."
      });
      return;
    }
    const systemInstruction = buildVisionSystemInstruction(context);
    const input = history.length > 0 ? [
      "Poprzednia rozmowa w wiosce:",
      ...history.map((turn) => `${turn.role === "user" ? "Gracz" : "Vision"}: ${turn.text}`),
      "",
      `Nowe pytanie gracza: ${question}`
    ].join("\n") : question;
    const callOnce = async () => {
      const interaction = await ai.interactions.create({
        model: "gemini-helium",
        input,
        system_instruction: systemInstruction,
        generation_config: { thinking_level: "minimal" },
        store: false
      });
      return (interaction.output_text || "").trim();
    };
    try {
      let reply = "";
      try {
        reply = await callOnce();
      } catch (firstErr) {
        const msg = firstErr instanceof Error ? firstErr.message : String(firstErr);
        const transient = /429|500|503|UNAVAILABLE|DEADLINE|fetch/i.test(msg);
        if (!transient) throw firstErr;
        await new Promise((r) => setTimeout(r, 450));
        reply = await callOnce();
      }
      if (!reply) {
        res.status(502).json({ error: "Vision nie zd\u0105\u017Cy\u0142 u\u0142o\u017Cy\u0107 odpowiedzi. Spr\xF3buj zada\u0107 pytanie jeszcze raz." });
        return;
      }
      res.json({ reply: reply.slice(0, 800) });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.error("[vision-elf] Gemini error:", msg);
      if (/API_KEY_INVALID|PERMISSION_DENIED|403|401/i.test(msg)) {
        res.status(403).json({
          error: "Klucz API Gemini jest nieprawid\u0142owy lub brak uprawnie\u0144. Sprawd\u017A Settings > Secrets."
        });
        return;
      }
      if (/RESOURCE_EXHAUSTED|429/i.test(msg)) {
        res.status(429).json({
          error: "Przekroczono limit zapyta\u0144 Gemini. Odczekaj chwil\u0119 lub sprawd\u017A limity w Settings > Secrets."
        });
        return;
      }
      res.status(502).json({
        error: "Nie uda\u0142o si\u0119 po\u0142\u0105czy\u0107 z elfem Vision. Spr\xF3buj ponownie za chwil\u0119."
      });
    }
  });
  const httpServer = http.createServer(app);
  const wss = new WebSocketServer({ server: httpServer, path: "/ws", maxPayload: 512 * 1024 });
  setInterval(() => {
    const now = Date.now();
    for (const room of rooms.values()) {
      if (room.clients.size === 0) continue;
      const rm = room.shared.range.match;
      if (rm.active && rm.phaseEndsAt > 0 && now >= rm.phaseEndsAt) {
        if (rm.phase === "countdown") {
          room.shared.range.match = beginRangeRound(rm, now);
        } else if (rm.phase === "round") {
          room.shared.range.match = finalizeRangeRound(rm, now);
          if (room.shared.range.match.phase === "match_end") {
            const w = room.shared.range.match.winner;
            const winTxt = w === "girl" ? "Wygra\u0142a Zus!" : w === "boy" ? "Wygra\u0142 Piter!" : "Remis!";
            appendSystemMessage(
              room,
              `\u{1F3C6} Koniec meczu na Strzelnicy! ${winTxt} (${room.shared.range.match.totalScores.girl} : ${room.shared.range.match.totalScores.boy})`
            );
          }
        } else if (rm.phase === "round_end") {
          room.shared.range.match = advanceRangeToNextRound(rm, now);
        }
        broadcast(room, {
          type: "action:received",
          fromId: "system",
          role: "girl",
          payload: { scope: "range", action: "match_sync", data: {} },
          shared: room.shared
        });
      }
      const pm = room.shared.paint.match;
      if (pm && pm.phase === "drawing" && pm.roundEndsAt > 0 && now >= pm.roundEndsAt + 2e3) {
        pm.phase = "judging";
        broadcast(room, {
          type: "paint:state",
          bgId: room.shared.paint.bgId,
          strokes: room.shared.paint.strokes,
          match: pm,
          reason: "timeout"
        });
      }
    }
  }, 500);
  setInterval(() => {
    const now = Date.now();
    for (const [code, room] of rooms.entries()) {
      tickRoomClock(room, now);
      if (room.activeInvite && isInviteExpired(room.activeInvite, now)) {
        room.activeInvite = { ...room.activeInvite, status: "expired" };
        broadcast(room, { type: "invite:updated", invite: room.activeInvite });
      }
      if (room.clients.size > 0) {
        broadcast(room, { type: "clock:sync", clock: room.clock });
      } else if (now - room.lastActivityAt > 15 * 60 * 1e3) {
        rooms.delete(code);
      }
    }
  }, 15e3);
  wss.on("connection", (ws) => {
    const client = {
      id: randomId("u"),
      ws,
      roomCode: null,
      role: "girl",
      name: "Zus",
      chatBucket: { timestamps: [] },
      inviteBucket: { timestamps: [] },
      stateBucket: { timestamps: [] }
    };
    ws.on("message", (rawBuf) => {
      let msg;
      try {
        msg = JSON.parse(rawBuf.toString("utf8"));
      } catch {
        sendJson(ws, { type: "error", message: "Nieprawid\u0142owy format wiadomo\u015Bci." });
        return;
      }
      if (!msg || typeof msg.type !== "string") return;
      if (msg.type === "ping") {
        sendJson(ws, { type: "pong", clientTs: Number(msg.clientTs) || Date.now(), serverTs: Date.now() });
        return;
      }
      if (msg.type === "room:join") {
        leaveCurrentRoom(client);
        const room2 = getOrCreateRoom(msg.roomCode);
        tickRoomClock(room2);
        if (room2.players.size >= 2) {
          sendJson(ws, { type: "error", message: `Pok\xF3j ${room2.code} jest ju\u017C pe\u0142ny (max 2 graczy: Zus i Piter).` });
          return;
        }
        const requestedRole = msg.role === "boy" ? "boy" : "girl";
        const takenRoles = new Set(Array.from(room2.players.values()).map((p) => p.role));
        const finalRole = takenRoles.has(requestedRole) ? getPartnerRole(requestedRole) : requestedRole;
        const finalName = sanitizePlayerName(msg.name || "", finalRole);
        client.roomCode = room2.code;
        client.role = finalRole;
        client.name = finalName;
        const player = {
          id: client.id,
          role: finalRole,
          name: finalName,
          connected: true,
          snapshot: createInitialSnapshot("map")
        };
        room2.clients.set(client.id, client);
        room2.players.set(client.id, player);
        room2.lastActivityAt = Date.now();
        sendJson(ws, {
          type: "room:welcome",
          roomCode: room2.code,
          selfId: client.id,
          selfRole: finalRole,
          selfName: finalName,
          players: roomPlayersList(room2),
          messages: room2.messages.slice(-50),
          clock: room2.clock,
          shared: room2.shared,
          activeInvite: room2.activeInvite && !isInviteExpired(room2.activeInvite) ? room2.activeInvite : null,
          activeWorld: room2.activeWorld
        });
        appendSystemMessage(
          room2,
          `${finalName} do\u0142\u0105czy\u0142(-a) jako ${getRoleDisplayName(finalRole)}.`
        );
        broadcast(room2, { type: "room:players", players: roomPlayersList(room2) }, client.id);
        return;
      }
      if (msg.type === "room:leave") {
        leaveCurrentRoom(client);
        return;
      }
      if (!client.roomCode) return;
      const room = rooms.get(client.roomCode);
      if (!room) return;
      const selfPlayer = room.players.get(client.id);
      if (!selfPlayer) return;
      room.lastActivityAt = Date.now();
      if (msg.type === "room:swap_role") {
        const players = Array.from(room.players.values());
        for (const p of players) {
          p.role = getPartnerRole(p.role);
          p.name = getRoleDisplayName(p.role);
          const c = room.clients.get(p.id);
          if (c) {
            c.role = p.role;
            c.name = p.name;
          }
        }
        const updatedList = roomPlayersList(room);
        for (const [cid, c] of room.clients.entries()) {
          sendJson(c.ws, { type: "role:updated", selfRole: c.role, players: updatedList });
        }
        appendSystemMessage(room, "Gracze zamienili si\u0119 rolami (Zus \u2194 Piter).");
        return;
      }
      if (msg.type === "state:update") {
        if (!checkRateLimit(client.stateBucket, Date.now(), 60, 1e3)) return;
        const nextSnap = sanitizeSnapshot(msg.snapshot || {}, selfPlayer.snapshot);
        selfPlayer.snapshot = nextSnap;
        broadcast(
          room,
          { type: "partner:state", fromId: client.id, role: client.role, snapshot: nextSnap },
          client.id
        );
        return;
      }
      if (msg.type === "chat:send") {
        if (!checkRateLimit(client.chatBucket, Date.now(), 6, 3e3)) {
          sendJson(ws, { type: "error", message: "Zwolnij z wysy\u0142aniem wiadomo\u015Bci." });
          return;
        }
        const text = sanitizeChatMessage(msg.text || "");
        if (!text) return;
        const chatMsg = {
          id: randomId("m"),
          fromId: client.id,
          role: client.role,
          name: client.name,
          text,
          kind: "chat",
          ts: Date.now()
        };
        room.messages.push(chatMsg);
        if (room.messages.length > 80) room.messages.splice(0, room.messages.length - 80);
        broadcast(room, { type: "chat:message", message: chatMsg });
        return;
      }
      if (msg.type === "emote:send") {
        if (!checkRateLimit(client.chatBucket, Date.now(), 8, 3e3)) return;
        const emoji = sanitizeText(msg.emoji || "\u{1F44B}", 8);
        const emoteId = sanitizeText(msg.emoteId || "wave", 20);
        const label = sanitizeText(msg.label || "", 24);
        broadcast(room, {
          type: "emote:received",
          fromId: client.id,
          role: client.role,
          name: client.name,
          emoteId,
          emoji,
          label,
          ts: Date.now()
        });
        return;
      }
      if (msg.type === "invite:send") {
        if (!checkRateLimit(client.inviteBucket, Date.now(), 4, 1e4)) {
          sendJson(ws, { type: "error", message: "Poczekaj chwil\u0119 przed kolejnym zaproszeniem." });
          return;
        }
        if (!isValidScene(msg.scene)) return;
        const subScene = typeof msg.subScene === "string" ? sanitizeText(msg.subScene, 24) : void 0;
        const invite = {
          id: randomId("inv"),
          fromId: client.id,
          fromRole: client.role,
          fromName: client.name,
          toRole: getPartnerRole(client.role),
          scene: msg.scene,
          subScene,
          status: "pending",
          createdAt: Date.now(),
          expiresAt: Date.now() + INVITE_TTL_MS
        };
        room.activeInvite = invite;
        broadcast(room, { type: "invite:received", invite });
        const meta = SCENE_CATALOG[msg.scene];
        appendSystemMessage(room, `${client.name} zaprasza do: ${meta.emoji} ${meta.label}!`);
        return;
      }
      if (msg.type === "invite:respond") {
        const inv = room.activeInvite;
        if (!inv || inv.id !== msg.inviteId) return;
        if (inv.fromId === client.id) return;
        if (isInviteExpired(inv)) {
          inv.status = "expired";
          broadcast(room, { type: "invite:updated", invite: inv });
          return;
        }
        inv.status = msg.accept ? "accepted" : "declined";
        broadcast(room, { type: "invite:updated", invite: inv });
        const meta = SCENE_CATALOG[inv.scene];
        if (msg.accept) {
          if (inv.scene === "home" && inv.subScene) room.shared.home.room = inv.subScene;
          if (inv.scene === "2p" && inv.subScene !== void 0) {
            const lvl = Math.floor(clampNumber(Number(inv.subScene), 0, 30, 0));
            room.shared.coop2p.level = lvl;
            room.shared.coop2p.collectedOrnaments = [];
            room.shared.coop2p.collectedPickups = [];
            room.shared.coop2p.litCheckpoints = [];
            room.shared.coop2p.levers = {};
            room.shared.coop2p.crates = {};
            room.shared.coop2p.deadByRole = { girl: false, boy: false };
            room.shared.coop2p.cleared = false;
          }
          broadcast(room, {
            type: "scene:summon",
            scene: inv.scene,
            subScene: inv.subScene,
            reason: `Wsp\xF3lne przej\u015Bcie: ${meta.label}`,
            byRole: client.role
          });
          appendSystemMessage(room, `${client.name} przyj\u0105\u0142(-\u0119\u0142a) zaproszenie do: ${meta.emoji} ${meta.label}!`);
        } else {
          appendSystemMessage(room, `${client.name} odrzuci\u0142(-a) zaproszenie do: ${meta.label}.`);
        }
        return;
      }
      if (msg.type === "follow:partner") {
        const partner = roomPlayersList(room).find((p) => p.id !== client.id);
        if (!partner) {
          sendJson(ws, { type: "error", message: "Partner nie jest jeszcze w pokoju." });
          return;
        }
        sendJson(ws, {
          type: "scene:summon",
          scene: partner.snapshot.scene,
          subScene: partner.snapshot.subScene,
          reason: `Do\u0142\u0105czono do ${partner.name}`,
          byRole: partner.role
        });
        return;
      }
      if (msg.type === "action:send" && msg.payload) {
        const scope = msg.payload.scope;
        if (![
          "home",
          "park",
          "cafe",
          "2p",
          "range",
          "couple",
          "gift",
          "minigame",
          "decor",
          "cooking",
          "quests",
          "tournament",
          "chronicle",
          "weather",
          "arkadia"
        ].includes(scope))
          return;
        const safePayload = {
          scope,
          action: sanitizeText(String(msg.payload.action || ""), 32),
          scene: typeof msg.payload.scene === "string" && isValidScene(msg.payload.scene) ? msg.payload.scene : void 0,
          data: msg.payload.data && typeof msg.payload.data === "object" ? msg.payload.data : {}
        };
        applySharedAction(room, client.role, safePayload);
        broadcast(room, {
          type: "action:received",
          fromId: client.id,
          role: client.role,
          payload: safePayload,
          shared: room.shared
        });
        if (safePayload.scope === "gift") {
          const coins = Math.floor(clampNumber(safePayload.data?.coins, 1, 50, 5));
          appendSystemMessage(room, `\u{1F381} ${client.name} wysy\u0142a prezent (+${coins} monet)!`);
        }
        return;
      }
      if (msg.type === "world:sync_save" && msg.save && typeof msg.save === "object") {
        const rawSave = msg.save;
        const cleanStorage = {};
        if (rawSave.storage && typeof rawSave.storage === "object") {
          let count = 0;
          for (const [k, v] of Object.entries(rawSave.storage)) {
            if (count >= 40) break;
            if (k.startsWith("arrakis_") && k !== "arrakis_save_slots_v1" && typeof v === "string" && v.length <= 24e3) {
              cleanStorage[k] = v;
              count += 1;
            }
          }
        }
        const safeDay = Math.max(1, Math.floor(clampNumber(rawSave.clock?.day, 1, 999999, room.clock.day)));
        const safeMins = clampNumber(rawSave.clock?.mins, 0, 1440, room.clock.mins);
        room.clock = { day: safeDay, mins: safeMins, updatedAt: Date.now() };
        const safeSave = {
          worldId: typeof rawSave.worldId === "string" ? sanitizeText(rawSave.worldId, 64) : void 0,
          worldName: sanitizeText(String(rawSave.worldName || "\u015Awiat Zusa i Pitera"), 60) || "\u015Awiat Zusa i Pitera",
          inviteCode: typeof rawSave.inviteCode === "string" ? sanitizeText(rawSave.inviteCode, 10) : void 0,
          version: typeof rawSave.version === "number" ? Math.max(1, Math.floor(rawSave.version)) : void 0,
          clock: room.clock,
          storage: cleanStorage
        };
        room.activeWorld = {
          worldId: safeSave.worldId,
          worldName: safeSave.worldName,
          inviteCode: safeSave.inviteCode,
          version: safeSave.version
        };
        broadcast(room, { type: "clock:sync", clock: room.clock });
        broadcast(
          room,
          { type: "world:synced", fromId: client.id, role: client.role, byName: client.name, save: safeSave },
          client.id
        );
        appendSystemMessage(
          room,
          `\u{1F4BE} ${client.name} zsynchronizowa\u0142(-a) wsp\xF3lny zapis \u201E${safeSave.worldName}\u201D (Dzie\u0144 ${room.clock.day})!`
        );
        return;
      }
      if (msg.type === "paint:stroke") {
        const cleanStroke = sanitizePaintStroke(msg.stroke, client.role);
        if (!cleanStroke) return;
        room.shared.paint.strokes.push(cleanStroke);
        if (room.shared.paint.strokes.length > 450) {
          room.shared.paint.strokes.splice(0, room.shared.paint.strokes.length - 450);
        }
        broadcast(
          room,
          { type: "paint:stroke", fromId: client.id, role: client.role, stroke: cleanStroke },
          client.id
        );
        return;
      }
      if (msg.type === "paint:cursor") {
        if (!checkRateLimit(client.stateBucket, Date.now(), 60, 1e3)) return;
        broadcast(
          room,
          {
            type: "paint:cursor",
            fromId: client.id,
            role: client.role,
            name: client.name,
            x: clampNumber(msg.x, 0, PAINT_CANVAS_W, 0),
            y: clampNumber(msg.y, 0, PAINT_CANVAS_H, 0),
            color: isValidHexColor(msg.color) ? msg.color : "#E11D48",
            size: Math.round(clampNumber(msg.size, 1, 72, 8)),
            drawing: Boolean(msg.drawing),
            tool: sanitizeText(String(msg.tool || "brush"), 16)
          },
          client.id
        );
        return;
      }
      if (msg.type === "paint:action") {
        const paintState = room.shared.paint;
        if (msg.action === "clear") {
          paintState.strokes = [];
        } else if (msg.action === "undo") {
          const targetId = typeof msg.strokeId === "string" ? msg.strokeId : "";
          let idx = targetId ? paintState.strokes.findIndex((s) => s.id === targetId) : -1;
          if (idx === -1) {
            for (let i = paintState.strokes.length - 1; i >= 0; i--) {
              if (paintState.strokes[i].author === client.role) {
                idx = i;
                break;
              }
            }
          }
          if (idx >= 0) paintState.strokes.splice(idx, 1);
        } else if (msg.action === "bg" && typeof msg.bgId === "string") {
          const valid = PAINT_BACKGROUNDS.some((b) => b.id === msg.bgId);
          if (valid) paintState.bgId = msg.bgId;
        }
        broadcast(room, {
          type: "paint:state",
          bgId: paintState.bgId,
          strokes: paintState.strokes,
          match: paintState.match,
          reason: msg.action
        });
        return;
      }
      if (msg.type === "paint:match") {
        const paintState = room.shared.paint;
        const now = Date.now();
        if (msg.event === "start") {
          const totalRounds = Math.floor(clampNumber(msg.totalRounds, 1, 5, 3));
          const roundDurationSec = Math.floor(clampNumber(msg.roundDurationSec, 30, 120, 60));
          paintState.match = createPaintMatch({ totalRounds, roundDurationSec, nowMs: now });
          const firstTheme = getThemeById(paintState.match.currentThemeId);
          appendSystemMessage(
            room,
            `\u{1F3A8} ${client.name} rozpocz\u0105\u0142(-\u0119\u0142a) Pojedynek Malarski (${totalRounds} rundy) \u2014 Temat: \u201E${firstTheme.title}\u201D!`
          );
          broadcast(room, {
            type: "paint:state",
            bgId: paintState.bgId,
            strokes: paintState.strokes,
            match: paintState.match,
            reason: "match_start"
          });
          return;
        }
        if (msg.event === "end") {
          paintState.match = null;
          broadcast(room, {
            type: "paint:state",
            bgId: paintState.bgId,
            strokes: paintState.strokes,
            match: null,
            reason: "match_end"
          });
          return;
        }
        const match = paintState.match;
        if (!match) return;
        if (msg.event === "submit" && match.phase === "drawing") {
          const img = typeof msg.imageDataUrl === "string" && msg.imageDataUrl.startsWith("data:image/") ? msg.imageDataUrl.slice(0, 26e4) : "";
          const rawM = msg.metrics && typeof msg.metrics === "object" ? msg.metrics : {};
          const rawB = rawM.breakdown && typeof rawM.breakdown === "object" ? rawM.breakdown : {};
          const metrics = {
            coverage: clampNumber(rawM.coverage, 0, 1, 0),
            distinctColors: Math.floor(clampNumber(rawM.distinctColors, 0, 256, 0)),
            paletteMatch: clampNumber(rawM.paletteMatch, 0, 1, 0),
            strokeCount: Math.floor(clampNumber(rawM.strokeCount, 0, 5e3, 0)),
            artistryScore: Math.round(clampNumber(rawM.artistryScore, 0, 50, 0)),
            breakdown: {
              kompozycja: Math.round(clampNumber(rawB.kompozycja, 0, 15, 0)),
              kolory: Math.round(clampNumber(rawB.kolory, 0, 15, 0)),
              detale: Math.round(clampNumber(rawB.detale, 0, 10, 0)),
              zgodnosc: Math.round(clampNumber(rawB.zgodnosc, 0, 10, 0))
            }
          };
          match.submissions[client.role] = {
            role: client.role,
            imageDataUrl: img,
            metrics,
            submittedAt: now
          };
          const activeRoles = new Set(Array.from(room.players.values()).map((p) => p.role));
          const allSubmitted = Array.from(activeRoles).every((r) => match.submissions[r] !== null);
          if (allSubmitted) {
            match.phase = "judging";
          }
          broadcast(room, {
            type: "paint:state",
            bgId: paintState.bgId,
            strokes: paintState.strokes,
            match,
            reason: "submit"
          });
          return;
        }
        if (msg.event === "vote" && match.phase === "judging") {
          const stars = Math.round(clampNumber(msg.stars, 1, 5, 4));
          match.votes[client.role] = stars;
          const activeRoles = Array.from(new Set(Array.from(room.players.values()).map((p) => p.role)));
          const allVoted = activeRoles.length >= 2 ? activeRoles.every((r) => match.votes[r] !== null) : true;
          if (allVoted) {
            paintState.match = advancePaintMatchAfterJudging(match, now);
            if (paintState.match.phase === "match_end") {
              const w = paintState.match.winner;
              const winTxt = w === "girl" ? "Wygra\u0142a Zus!" : w === "boy" ? "Wygra\u0142 Piter!" : "Remis!";
              appendSystemMessage(
                room,
                `\u{1F3C6} Koniec Pojedynku Malarskiego! ${winTxt} (${paintState.match.totalScores.girl} : ${paintState.match.totalScores.boy} pkt)`
              );
            }
          }
          broadcast(room, {
            type: "paint:state",
            bgId: paintState.bgId,
            strokes: paintState.strokes,
            match: paintState.match,
            reason: "vote"
          });
          return;
        }
        if (msg.event === "next_round" && match.phase === "judging") {
          paintState.match = advancePaintMatchAfterJudging(match, now);
          broadcast(room, {
            type: "paint:state",
            bgId: paintState.bgId,
            strokes: paintState.strokes,
            match: paintState.match,
            reason: "next_round"
          });
          return;
        }
      }
      if (msg.type === "clock:sleep") {
        tickRoomClock(room);
        const now = Date.now();
        const isNap = msg.reason === "nap";
        room.clock = isNap ? computeNapTargetClock(room.clock, now) : computeSleepTargetClock(room.clock, now);
        broadcast(room, { type: "clock:sync", clock: room.clock });
        const timeStr = formatClock(room.clock.mins);
        appendSystemMessage(
          room,
          isNap ? `\u{1F634} ${client.name} uci\u0105\u0142(-\u0119\u0142a) drzemk\u0119 \u2014 Dzie\u0144 ${room.clock.day}, ${timeStr}!` : `\u2600\uFE0F ${client.name} przespa\u0142(-a) noc \u2014 Dzie\u0144 ${room.clock.day}, ${timeStr}!`
        );
        return;
      }
    });
    ws.on("close", () => {
      leaveCurrentRoom(client);
    });
  });
  if (!isProd) {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa"
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, "dist");
    app.use(express.static(distDir));
    app.get("*", (_req, res) => {
      const indexHtml = path.join(distDir, "index.html");
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send("Build not found");
      }
    });
  }
  httpServer.listen(PORT, "0.0.0.0", () => {
    console.log(`ZusPiterWorld 2026 Online server listening on http://localhost:${PORT}`);
  });
}
startServer().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
