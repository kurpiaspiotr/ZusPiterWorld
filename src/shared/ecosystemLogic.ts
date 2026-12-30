/**
 * Pure domain logic for ZusPiterWorld 2026 Tablet & Co-op Expansion:
 * 1. Dynamic Weather System (gameplay modifiers for Garden, Ice Rink, Art/Photos)
 * 2. Co-op Kitchen 2P (garden-to-table recipes, cooking minigame scoring, timed buffs)
 * 3. Daily Duo Contracts (shared 2P quests & rewards)
 * 4. Grand Prix Par (multi-stage 2P tournament & trophy unlocks)
 * 5. Home Wall Art Frames, Free-Placement Decor & Arkadia Art Market
 * 6. Living NPC Schedules, Story Quests & Friendship Perks
 * 7. Shooting Range Co-op Wave Defense + Weapon Upgrades + High Scores
 * 8. Shared World Chronicle (Memories Album) & Active PetPets Treasure Sniffing
 */

import type { HeroRole, SceneId } from './mpLogic.ts';

// ── 1. Dynamic Weather System ──
export type WeatherKind = 'sunny' | 'rain' | 'snow' | 'golden_hour';

export interface WeatherState {
  kind: WeatherKind;
  label: string;
  emoji: string;
  effectText: string;
  gardenAutoWater: boolean;
  gardenGrowthMult: number;
  iceRinkMult: number;
  artValueMult: number;
  changedAt: number;
}

export const WEATHER_DEFS: Record<WeatherKind, Omit<WeatherState, 'changedAt'>> = {
  sunny: {
    kind: 'sunny',
    label: 'Słonecznie',
    emoji: '☀️',
    effectText: 'Idealna pogoda na spacer, Park Wschodni i szukanie skarbów z pieskami (+20% skarbów).',
    gardenAutoWater: false,
    gardenGrowthMult: 1.0,
    iceRinkMult: 1.0,
    artValueMult: 1.0,
  },
  rain: {
    kind: 'rain',
    label: 'Letni Deszcz',
    emoji: '🌧️',
    effectText: 'Deszcz sam podlewa ogródek w Domu i przyspiesza wzrost roślin (+35%)!',
    gardenAutoWater: true,
    gardenGrowthMult: 1.35,
    iceRinkMult: 1.0,
    artValueMult: 1.05,
  },
  snow: {
    kind: 'snow',
    label: 'Zimowy Śnieg',
    emoji: '❄️',
    effectText: 'Ślady stóp na śniegu i podwójne punkty (x2) na Lodowisku!',
    gardenAutoWater: false,
    gardenGrowthMult: 0.9,
    iceRinkMult: 2.0,
    artValueMult: 1.1,
  },
  golden_hour: {
    kind: 'golden_hour',
    label: 'Złota Godzina',
    emoji: '🌅',
    effectText: 'Magiczne złote światło: +40% wartości obrazów w Arkadii i zdjęć Polaroid!',
    gardenAutoWater: false,
    gardenGrowthMult: 1.15,
    iceRinkMult: 1.1,
    artValueMult: 1.4,
  },
};

export function pickWeatherForClock(day: number, mins: number, nowMs: number = Date.now()): WeatherState {
  const safeMins = ((Math.floor(mins) % 1440) + 1440) % 1440;
  // Golden hour naturally occurs around sunset (17:30 - 20:30) or sunrise (06:00 - 07:30)
  if ((safeMins >= 1050 && safeMins < 1230) || (safeMins >= 360 && safeMins < 450)) {
    return { ...WEATHER_DEFS.golden_hour, changedAt: nowMs };
  }
  const block = Math.floor(safeMins / 360); // 4 deterministic weather slots per day
  const seed = Math.abs(Math.floor(day) * 7 + block * 13);
  const cycle: WeatherKind[] = ['sunny', 'snow', 'rain', 'sunny', 'snow', 'rain'];
  const kind = cycle[seed % cycle.length];
  return { ...WEATHER_DEFS[kind], changedAt: nowMs };
}

// ── 2. Co-op Kitchen 2P (Garden -> Dishes -> Buffs & NPC Gifts) ──
export type FoodBuffKind = 'speed' | 'range_mult' | 'garden_boost' | 'coin_boost' | 'love_aura';

export interface CookingRecipe {
  id: string;
  name: string;
  emoji: string;
  ingredients: Array<{ cropId: string; qty: number; label: string }>;
  buffKind: FoodBuffKind;
  buffLabel: string;
  buffDurationSec: number;
  hungerRestore: number;
  energyRestore: number;
  coinValue: number;
  npcLoveBonus: number;
  difficulty: 1 | 2 | 3;
}

export const COOKING_RECIPES: CookingRecipe[] = [
  {
    id: 'radish_bruschetta',
    name: 'Grzanki z Rzodkiewką i Bazylią',
    emoji: '🥖',
    ingredients: [
      { cropId: 'radish', qty: 1, label: 'Rzodkiewka' },
      { cropId: 'basil', qty: 1, label: 'Bazylia' },
    ],
    buffKind: 'speed',
    buffLabel: '+25% prędkości biegu (3 min)',
    buffDurationSec: 180,
    hungerRestore: 38,
    energyRestore: 22,
    coinValue: 26,
    npcLoveBonus: 14,
    difficulty: 1,
  },
  {
    id: 'berry_parfait',
    name: 'Deser Truskawkowo-Malinowy',
    emoji: '🍨',
    ingredients: [
      { cropId: 'strawberry', qty: 2, label: 'Truskawka' },
    ],
    buffKind: 'love_aura',
    buffLabel: 'x2 punktów relacji Zus ♥ Piter (4 min)',
    buffDurationSec: 240,
    hungerRestore: 34,
    energyRestore: 35,
    coinValue: 34,
    npcLoveBonus: 20,
    difficulty: 1,
  },
  {
    id: 'golden_carrot_stew',
    name: 'Złoty Gulasz z Marchewką',
    emoji: '🍲',
    ingredients: [
      { cropId: 'carrot', qty: 2, label: 'Marchewka Złota' },
      { cropId: 'lettuce', qty: 1, label: 'Sałata' },
    ],
    buffKind: 'range_mult',
    buffLabel: '+30% punktów na Strzelnicy (4 min)',
    buffDurationSec: 240,
    hungerRestore: 55,
    energyRestore: 40,
    coinValue: 48,
    npcLoveBonus: 22,
    difficulty: 2,
  },
  {
    id: 'tomato_pasta',
    name: 'Makaron z Pomidorów Malinowych',
    emoji: '🍝',
    ingredients: [
      { cropId: 'tomato', qty: 2, label: 'Pomidor Malinowy' },
      { cropId: 'basil', qty: 1, label: 'Bazylia' },
    ],
    buffKind: 'coin_boost',
    buffLabel: '+25% monet w minigrach (4 min)',
    buffDurationSec: 240,
    hungerRestore: 60,
    energyRestore: 35,
    coinValue: 56,
    npcLoveBonus: 24,
    difficulty: 2,
  },
  {
    id: 'lavender_tea',
    name: 'Herbata Lawendowo-Borówkowa',
    emoji: '🫖',
    ingredients: [
      { cropId: 'lavender', qty: 1, label: 'Lawenda' },
      { cropId: 'blueberry', qty: 1, label: 'Borówka Leśna' },
    ],
    buffKind: 'garden_boost',
    buffLabel: '+50% szybkości wzrostu ogródka (5 min)',
    buffDurationSec: 300,
    hungerRestore: 25,
    energyRestore: 60,
    coinValue: 44,
    npcLoveBonus: 25,
    difficulty: 2,
  },
  {
    id: 'royal_pumpkin_soup',
    name: 'Krem z Dyni Królewskiej',
    emoji: '🎃',
    ingredients: [
      { cropId: 'pumpkin', qty: 1, label: 'Dynia Królewska' },
      { cropId: 'pepper', qty: 1, label: 'Papryka Słodka' },
    ],
    buffKind: 'range_mult',
    buffLabel: '+50% punktów na Strzelnicy i +20% monet (5 min)',
    buffDurationSec: 300,
    hungerRestore: 85,
    energyRestore: 75,
    coinValue: 135,
    npcLoveBonus: 36,
    difficulty: 3,
  },
  {
    id: 'moonflower_elixir',
    name: 'Eliksir Kwiatu Księżycowego',
    emoji: '✨',
    ingredients: [
      { cropId: 'moonflower', qty: 1, label: 'Kwiat Księżycowy' },
      { cropId: 'peach', qty: 1, label: 'Brzoskwinia Złota' },
    ],
    buffKind: 'love_aura',
    buffLabel: 'Mistrzowska Aura Pary: x2 Serca + Speed (6 min)',
    buffDurationSec: 360,
    hungerRestore: 90,
    energyRestore: 95,
    coinValue: 190,
    npcLoveBonus: 50,
    difficulty: 3,
  },
];

export interface ActiveFoodBuff {
  id: string;
  recipeId: string;
  name: string;
  emoji: string;
  kind: FoodBuffKind;
  label: string;
  expiresAt: number;
}

export interface CookingSessionState {
  recipeId: string;
  phase: 'prep' | 'cooking' | 'done';
  startedBy: HeroRole;
  startedAt: number;
  chopsDone: number;
  chopsTarget: number;
  heatLevel: number; // 0 .. 100 (ideal sweet spot 42 .. 72)
  heatQualitySum: number;
  heatTicks: number;
  spiceAddedBy: HeroRole[];
  finalQuality: number; // 0 .. 100
  starsEarned: 1 | 2 | 3;
}

export function canCookRecipe(
  recipeId: string,
  harvest: Record<string, number>,
  useStarterPantry: boolean = false
): boolean {
  const rec = COOKING_RECIPES.find((r) => r.id === recipeId);
  if (!rec) return false;
  if (useStarterPantry && rec.difficulty === 1) return true;
  return rec.ingredients.every((ing) => (harvest[ing.cropId] || 0) >= ing.qty);
}

export function createCookingSession(recipeId: string, startedBy: HeroRole, nowMs: number = Date.now()): CookingSessionState {
  const rec = COOKING_RECIPES.find((r) => r.id === recipeId) || COOKING_RECIPES[0];
  return {
    recipeId: rec.id,
    phase: 'cooking',
    startedBy,
    startedAt: nowMs,
    chopsDone: 0,
    chopsTarget: 8 + rec.difficulty * 4,
    heatLevel: 55,
    heatQualitySum: 0,
    heatTicks: 0,
    spiceAddedBy: [],
    finalQuality: 0,
    starsEarned: 1,
  };
}

export function evaluateCookingResult(session: CookingSessionState): { quality: number; stars: 1 | 2 | 3; duoBonus: boolean } {
  const chopRatio = Math.min(1, session.chopsDone / Math.max(1, session.chopsTarget));
  const avgHeat = session.heatTicks > 0 ? session.heatQualitySum / session.heatTicks : 0.72;
  const duoBonus = session.spiceAddedBy.includes('girl') && session.spiceAddedBy.includes('boy');
  const raw = Math.round((chopRatio * 55 + avgHeat * 40 + (duoBonus ? 12 : 0)));
  const quality = Math.max(10, Math.min(100, raw));
  const stars: 1 | 2 | 3 = quality >= 85 ? 3 : quality >= 60 ? 2 : 1;
  return { quality, stars, duoBonus };
}

// ── 3. Daily Duo Quests / Contracts ──
export interface DuoQuestDef {
  id: string;
  title: string;
  desc: string;
  emoji: string;
  target: number;
  rewardCoins: number;
  rewardLove: number;
  unlockDecorId?: string;
}

export const DUO_QUEST_POOL: DuoQuestDef[] = [
  { id: 'cook_together', title: 'Wspólna Kolacja', desc: 'Przygotujcie 1 danie w Kuchni 2P', emoji: '🍳', target: 1, rewardCoins: 45, rewardLove: 18, unlockDecorId: 'candle_table' },
  { id: 'range_score', title: 'Strzelcy Wyborowi', desc: 'Zdobądźcie łącznie 600 pkt na Strzelnicy', emoji: '🎯', target: 600, rewardCoins: 55, rewardLove: 15, unlockDecorId: 'neon_target' },
  { id: 'paint_art', title: 'Mistrzowie Pędzla', desc: 'Namalujcie i zapiszcie obraz w Pracowni', emoji: '🎨', target: 1, rewardCoins: 50, rewardLove: 20, unlockDecorId: 'gold_frame' },
  { id: 'garden_care', title: 'Zielony Ogródek', desc: 'Zasadźcie lub zbierzcie 3 rośliny w Domu', emoji: '🌱', target: 3, rewardCoins: 40, rewardLove: 14, unlockDecorId: 'bonsai_lamp' },
  { id: 'arkadia_date', title: 'Randka w Arkadii', desc: 'Odwiedźcie strefy Arkadii lub sprzedajcie obraz', emoji: '🛍️', target: 2, rewardCoins: 45, rewardLove: 16 },
  { id: 'pet_treasure', title: 'Przytulny Dom', desc: 'Udekorujcie Dom lub spędźcie czas razem z pupilami', emoji: '🏡', target: 2, rewardCoins: 35, rewardLove: 14, unlockDecorId: 'pet_bed_lux' },
];

export interface DuoQuestBoard {
  day: number;
  questIds: string[];
  progress: Record<string, number>;
  claimed: Record<string, boolean>;
}

export function createDailyQuestBoard(day: number): DuoQuestBoard {
  const safeDay = Math.max(1, Math.floor(day));
  const start = ((safeDay - 1) * 2) % DUO_QUEST_POOL.length;
  const questIds: string[] = [];
  for (let i = 0; i < 4; i++) {
    questIds.push(DUO_QUEST_POOL[(start + i) % DUO_QUEST_POOL.length].id);
  }
  return { day: safeDay, questIds, progress: {}, claimed: {} };
}

export function incrementDuoQuest(board: DuoQuestBoard, questId: string, amount: number): DuoQuestBoard {
  if (!board.questIds.includes(questId) || amount <= 0) return board;
  const def = DUO_QUEST_POOL.find((q) => q.id === questId);
  if (!def) return board;
  const cur = board.progress[questId] || 0;
  const next = Math.min(def.target, cur + Math.round(amount));
  return {
    ...board,
    progress: { ...board.progress, [questId]: next },
  };
}

// ── 4. Grand Prix Par (Linked Multi-Minigame Tournament) ──
export type TournamentEventId = 'range' | 'paint' | 'kitchen' | 'kart' | 'icerink';

export interface TournamentStageDef {
  id: TournamentEventId;
  title: string;
  emoji: string;
  scene: SceneId;
  hint: string;
}

export const TOURNAMENT_STAGES: TournamentStageDef[] = [
  { id: 'range', title: 'Strzelnica 4-Torowa', emoji: '🎯', scene: 'range', hint: 'Kto zdobędzie więcej punktów na strzelnicy!' },
  { id: 'paint', title: 'Pojedynek Malarski', emoji: '🎨', scene: 'home', hint: 'Kto lepiej narysuje temat w Pracowni!' },
  { id: 'kitchen', title: 'Kuchnia Mistrzów', emoji: '🍳', scene: 'home', hint: 'Wspólne gotowanie na 3 gwiazdki!' },
  { id: 'icerink', title: 'Lodowisko Freestyle', emoji: '⛸️', scene: 'icerink', hint: 'Trik za trikiem na tafli lodu!' },
  { id: 'kart', title: 'Diuna Kart Sprint', emoji: '🏎️', scene: 'kart', hint: 'Szybki wyścig gokartami!' },
];

export interface TournamentState {
  id: string;
  phase: 'active' | 'finished';
  stages: TournamentEventId[];
  currentIndex: number;
  scores: Record<HeroRole, number>;
  stageHistory: Array<{
    stageId: TournamentEventId;
    girlPts: number;
    boyPts: number;
    winner: HeroRole | 'tie';
  }>;
  winner: HeroRole | 'tie' | null;
  trophyId: string;
  startedAt: number;
}

export function createTournament(stageCount: 3 | 5 = 3, nowMs: number = Date.now()): TournamentState {
  const chosen = TOURNAMENT_STAGES.slice(0, stageCount).map((s) => s.id);
  return {
    id: `gp_${nowMs.toString(36)}`,
    phase: 'active',
    stages: chosen,
    currentIndex: 0,
    scores: { girl: 0, boy: 0 },
    stageHistory: [],
    winner: null,
    trophyId: stageCount === 5 ? 'trophy_grand_master' : 'trophy_daily_cup',
    startedAt: nowMs,
  };
}

export function recordTournamentStage(
  t: TournamentState,
  girlPts: number,
  boyPts: number
): TournamentState {
  if (t.phase !== 'active') return t;
  const stageId = t.stages[t.currentIndex];
  const g = Math.max(0, Math.round(girlPts));
  const b = Math.max(0, Math.round(boyPts));
  const stageWinner: HeroRole | 'tie' = g > b ? 'girl' : b > g ? 'boy' : 'tie';
  const nextScores: Record<HeroRole, number> = {
    girl: t.scores.girl + g + (stageWinner === 'girl' ? 100 : 50),
    boy: t.scores.boy + b + (stageWinner === 'boy' ? 100 : 50),
  };
  const nextHistory = [...t.stageHistory, { stageId, girlPts: g, boyPts: b, winner: stageWinner }];
  const nextIdx = t.currentIndex + 1;
  const finished = nextIdx >= t.stages.length;
  const overallWinner: HeroRole | 'tie' | null = finished
    ? nextScores.girl > nextScores.boy
      ? 'girl'
      : nextScores.boy > nextScores.girl
        ? 'boy'
        : 'tie'
    : null;
  return {
    ...t,
    phase: finished ? 'finished' : 'active',
    currentIndex: finished ? t.stages.length - 1 : nextIdx,
    scores: nextScores,
    stageHistory: nextHistory,
    winner: overallWinner,
  };
}

// ── 5. Home Free-Placement Decor, Wall Art Frames & Arkadia Art Market ──
export interface DecorCatalogItem {
  id: string;
  name: string;
  emoji: string;
  price: number;
  category: 'furniture' | 'lighting' | 'plant' | 'trophy';
  width: number;
  height: number;
  glowColor?: string;
}

export const DECOR_CATALOG: DecorCatalogItem[] = [
  { id: 'velvet_sofa', name: 'Aksamitna Sofa 2026', emoji: '🛋️', price: 45, category: 'furniture', width: 76, height: 34 },
  { id: 'floor_lamp', name: 'Złota Lampa Łukowa', emoji: '🪔', price: 32, category: 'lighting', width: 28, height: 52, glowColor: '#fde68a' },
  { id: 'monstera_pot', name: 'Monstera w Donicy', emoji: '🪴', price: 24, category: 'plant', width: 30, height: 42 },
  { id: 'neon_heart', name: 'Neonowe Serce Pary', emoji: '💖', price: 40, category: 'lighting', width: 36, height: 32, glowColor: '#f472b6' },
  { id: 'record_player', name: 'Gramofon Winyl', emoji: '📻', price: 38, category: 'furniture', width: 38, height: 30 },
  { id: 'candle_table', name: 'Stolik ze Świecami', emoji: '🕯️', price: 35, category: 'lighting', width: 42, height: 28, glowColor: '#fbbf24' },
  { id: 'bonsai_lamp', name: 'Drzewko Bonsai LED', emoji: '🌳', price: 48, category: 'plant', width: 34, height: 40, glowColor: '#86efac' },
  { id: 'pet_bed_lux', name: 'Legowisko VIP Mika/Nela', emoji: '🛏️', price: 30, category: 'furniture', width: 46, height: 26 },
  { id: 'trophy_daily_cup', name: 'Puchar Turnieju Dnia', emoji: '🏆', price: 0, category: 'trophy', width: 28, height: 36, glowColor: '#facc15' },
  { id: 'trophy_grand_master', name: 'Złota Korona Grand Prix', emoji: '👑', price: 0, category: 'trophy', width: 32, height: 36, glowColor: '#fde047' },
];

export interface PlacedDecorItem {
  uid: string;
  itemId: string;
  room: string; // 'living' | 'bedroom' | 'kitchen' | 'conservatory'
  x: number; // 40 .. 600
  y: number; // 140 .. 310
  flipped?: boolean;
}

export interface WallArtSlot {
  slotId: 'living_left' | 'living_center' | 'living_right' | 'bedroom_main';
  paintingId: string;
  title: string;
  authorName: string;
  imageDataUrl: string;
  frameStyle: 'gold' | 'obsidian' | 'oak';
  hungAt: number;
  room?: string;
  x?: number;
  y?: number;
}

export interface HomeDecorState {
  ownedIds: string[];
  placed: PlacedDecorItem[];
  wallArt: WallArtSlot[];
  trophies: string[];
}

export function createInitialHomeDecor(): HomeDecorState {
  return {
    ownedIds: ['monstera_pot', 'floor_lamp'],
    placed: [
      { uid: 'init_plant_1', itemId: 'monstera_pot', room: 'living', x: 118, y: 218 },
      { uid: 'init_lamp_1', itemId: 'floor_lamp', room: 'living', x: 520, y: 210 },
    ],
    wallArt: [],
    trophies: [],
  };
}

export function computeArkadiaArtOffer(
  baseScore: number,
  weather: WeatherKind,
  arkadiaDiscountTier: number = 0
): { price: number; collectorName: string; quote: string } {
  const weatherMult = WEATHER_DEFS[weather]?.artValueMult || 1.0;
  const clampedScore = Math.max(20, Math.min(100, Math.round(baseScore || 65)));
  const price = Math.round((22 + clampedScore * 0.95) * weatherMult * (1 + arkadiaDiscountTier * 0.08));
  const collectors = [
    { name: 'Kurator Arkadii', quote: 'Niesamowite światło i kompozycja — biorę do głównego atrium!' },
    { name: 'Olka z Kawiarni', quote: 'Ten obraz idealnie rozświetli ścianę nad naszym ekspresem!' },
    { name: 'Hayka Stylistka', quote: 'Prawdziwy vibe 2026! Klientki w salonie oszaleją!' },
    { name: 'Mecenas Kuna', quote: 'Świetny dobór barw, płacę od ręki w złotych monetach!' },
  ];
  const pick = collectors[clampedScore % collectors.length];
  return { price, collectorName: pick.name, quote: pick.quote };
}

// ── 6. Living NPC Schedule, Story Quests & Perks ──
export interface NpcScheduleEntry {
  npcId: string;
  name: string;
  emoji: string;
  morningScene: SceneId;
  dayScene: SceneId;
  eveningScene: SceneId;
  questTitle: string;
  questDesc: string;
  questItemLabel: string;
  questRewardCoins: number;
  questRewardRel: number;
  perkTitle: string;
  perkDesc: string;
}

export const LIVING_NPCS: NpcScheduleEntry[] = [
  {
    npcId: 'olka',
    name: 'Olka',
    emoji: '☕',
    morningScene: 'cafe',
    dayScene: 'cafe',
    eveningScene: 'arkadia',
    questTitle: 'Aromatyczny Poranek',
    questDesc: 'Przynieś świeże plony z ogródka lub przygotuj deser w Kuchni 2P.',
    questItemLabel: 'Dowolny plon lub danie',
    questRewardCoins: 42,
    questRewardRel: 22,
    perkTitle: 'VIP Kawiarni Olki',
    perkDesc: '+20% energii z napojów i dań w Domu.',
  },
  {
    npcId: 'hayka',
    name: 'Hayka',
    emoji: '💇',
    morningScene: 'hayka',
    dayScene: 'arkadia',
    eveningScene: 'sylwester',
    questTitle: 'Wystawa w Arkadii',
    questDesc: 'Namaluj obraz w Pracowni i pokaż swój styl na wystawie w Arkadii.',
    questItemLabel: '1 obraz z Pracowni',
    questRewardCoins: 50,
    questRewardRel: 24,
    perkTitle: 'Karta Zniżkowa Arkadii',
    perkDesc: '-15% cen mebli i ubrań + wyższe oferty za obrazy.',
  },
  {
    npcId: 'klimka',
    name: 'Dr Klimka',
    emoji: '🩺',
    morningScene: 'clinic',
    dayScene: 'park',
    eveningScene: 'home',
    questTitle: 'Spacer po Zdrowie',
    questDesc: 'Znajdź skarb z pieskami w Parku Wschodnim lub przejdź rundę Strzelnicy.',
    questItemLabel: 'Aktywność sportowa',
    questRewardCoins: 46,
    questRewardRel: 20,
    perkTitle: 'Witalność 2026',
    perkDesc: 'Wolniejszy spadek głodu i energii podczas eksploracji.',
  },
  {
    npcId: 'ogrodnik',
    name: 'Pan Ogrodnik',
    emoji: '🌱',
    morningScene: 'nursery',
    dayScene: 'nursery',
    eveningScene: 'park',
    questTitle: 'Mistrzostwo Botaniki',
    questDesc: 'Podlej grządki w Domu lub zbierz 2 dojrzałe rośliny.',
    questItemLabel: 'Opieka nad ogródkiem',
    questRewardCoins: 48,
    questRewardRel: 25,
    perkTitle: 'Egzotyczne Nasiona',
    perkDesc: '+20% plonów ze zbiorów w ogródku Domu.',
  },
];

export function getNpcCurrentScene(npcId: string, mins: number): SceneId {
  const npc = LIVING_NPCS.find((n) => n.npcId === npcId);
  if (!npc) return 'map';
  const m = ((Math.floor(mins) % 1440) + 1440) % 1440;
  if (m < 660) return npc.morningScene; // 00:00 - 11:00
  if (m < 1080) return npc.dayScene;    // 11:00 - 18:00
  return npc.eveningScene;              // 18:00 - 24:00
}

// ── 7. Shooting Range Co-op Wave Defense + Upgrades + Leaderboard ──
export interface RangeUpgrades {
  laserSight: boolean;  // renders crisp red/gold laser aim line
  fastReload: boolean;  // -45% reload time & +3 mag size
  goldBarrel: boolean;  // +25% bonus score on headshots & VIP targets
}

export interface RangeCoopWaveState {
  active: boolean;
  wave: number;
  maxWaves: number;
  hearts: number;
  maxHearts: number;
  waveRemaining: number;
  teamScore: number;
  duoCombos: number;
  lastHitBy: HeroRole | null;
  lastHitAt: number;
  phase: 'idle' | 'wave' | 'victory' | 'defeat';
}

export function createInitialRangeCoop(): RangeCoopWaveState {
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
    phase: 'idle',
  };
}

export function startRangeCoopWave(wave: number = 1, prevScore: number = 0, hearts: number = 5, duoCombos: number = 0): RangeCoopWaveState {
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
    phase: 'wave',
  };
}

export function applyRangeCoopHit(
  state: RangeCoopWaveState,
  byRole: HeroRole,
  basePts: number,
  nowMs: number = Date.now()
): { next: RangeCoopWaveState; triggeredDuoCombo: boolean; waveCleared: boolean } {
  if (!state.active || state.phase !== 'wave') {
    return { next: state, triggeredDuoCombo: false, waveCleared: false };
  }
  const triggeredDuoCombo = Boolean(state.lastHitBy && state.lastHitBy !== byRole && nowMs - state.lastHitAt <= 1400);
  const gained = triggeredDuoCombo ? Math.round(basePts * 1.5) : Math.round(basePts);
  const remaining = Math.max(0, state.waveRemaining - 1);
  const waveCleared = remaining === 0;
  const isVictory = waveCleared && state.wave >= state.maxWaves;

  const next: RangeCoopWaveState = {
    ...state,
    teamScore: state.teamScore + gained,
    duoCombos: state.duoCombos + (triggeredDuoCombo ? 1 : 0),
    lastHitBy: byRole,
    lastHitAt: nowMs,
    waveRemaining: remaining,
    phase: isVictory ? 'victory' : 'wave',
    active: !isVictory,
  };
  return { next, triggeredDuoCombo, waveCleared };
}

export function applyRangeCoopLeak(state: RangeCoopWaveState): RangeCoopWaveState {
  if (!state.active || state.phase !== 'wave') return state;
  const nextHearts = Math.max(0, state.hearts - 1);
  return {
    ...state,
    hearts: nextHearts,
    phase: nextHearts <= 0 ? 'defeat' : 'wave',
    active: nextHearts > 0,
  };
}

// ── 8. Shared World Chronicle & PetPets Treasure Sniffing ──
export interface ChronicleEntry {
  id: string;
  day: number;
  title: string;
  desc: string;
  category: 'art' | 'cooking' | 'range' | 'tournament' | 'love' | 'pet';
  emoji: string;
  imageDataUrl?: string;
  createdAt: number;
}

export function createChronicleEntry(
  partial: Omit<ChronicleEntry, 'id' | 'createdAt'>,
  nowMs: number = Date.now()
): ChronicleEntry {
  return {
    ...partial,
    id: `chr_${nowMs.toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    createdAt: nowMs,
  };
}

export function rollPetTreasure(weather: WeatherKind, randVal: number = Math.random()): {
  kind: 'coins' | 'seed' | 'fertilizer';
  amount: number;
  seedId?: string;
  label: string;
  emoji: string;
} {
  const r = Math.max(0, Math.min(0.9999, randVal));
  const sunnyBonus = weather === 'sunny' ? 1.2 : 1.0;
  if (r < 0.5) {
    const coins = Math.round((8 + Math.floor(r * 24)) * sunnyBonus);
    return { kind: 'coins', amount: coins, label: `+${coins} zakopanych monet`, emoji: '🪙' };
  }
  if (r < 0.82) {
    const seeds = ['strawberry', 'carrot', 'rose', 'blueberry', 'sunflower', 'moonflower'];
    const seedId = seeds[Math.floor((r - 0.5) / 0.32 * seeds.length) % seeds.length];
    return { kind: 'seed', amount: 1, seedId, label: `Rzadkie nasionko (${seedId})`, emoji: '🌱' };
  }
  return { kind: 'fertilizer', amount: 1, label: 'Super Nawóz VIP', emoji: '✨' };
}
