/**
 * Pure domain logic for:
 * 1. Advanced Home Garden & Gardener Shop (18 crops, 1-10 in-game growth days, watering, fertilizing, harvesting, market prices)
 * 2. Couple Relationship Progression (Zus & Piter love tiers, daily quests, milestones)
 * 3. Resident Gift Preferences (including homegrown garden produce)
 */

export type CropCategory = 'veg' | 'fruit' | 'flower';

export interface CropDef {
  id: string;
  name: string;
  emoji: string;
  category: CropCategory;
  growDays: number; // 1 .. 10 in-game days
  seedPrice: number;
  sellPrice: number;
  yieldMin: number;
  yieldMax: number;
  color: string;
  accent: string;
  desc: string;
}

export const CROP_CATALOG: CropDef[] = [
  // Warzywa (6)
  { id: 'radish',    name: 'Rzodkiewka',        emoji: '🫜', category: 'veg',    growDays: 1,  seedPrice: 4,  sellPrice: 9,  yieldMin: 2, yieldMax: 3, color: '#ef4444', accent: '#bbf7d0', desc: 'Błyskawiczny plon w 1 dzień!' },
  { id: 'lettuce',   name: 'Sałata Chrupiąca',  emoji: '🥬', category: 'veg',    growDays: 2,  seedPrice: 6,  sellPrice: 14, yieldMin: 1, yieldMax: 2, color: '#4ade80', accent: '#dcfce7', desc: 'Świeża zieleń idealna do kuchni.' },
  { id: 'carrot',    name: 'Marchewka Złota',   emoji: '🥕', category: 'veg',    growDays: 3,  seedPrice: 8,  sellPrice: 19, yieldMin: 2, yieldMax: 3, color: '#f97316', accent: '#22c55e', desc: 'Słodka marchewka, uwielbiana przez psy.' },
  { id: 'tomato',    name: 'Pomidor Malinowy',  emoji: '🍅', category: 'veg',    growDays: 5,  seedPrice: 12, sellPrice: 30, yieldMin: 2, yieldMax: 4, color: '#dc2626', accent: '#fde047', desc: 'Soczyste krzaki pomidorów szklarniowych.' },
  { id: 'pepper',    name: 'Papryka Słodka',    emoji: '🫑', category: 'veg',    growDays: 7,  seedPrice: 16, sellPrice: 44, yieldMin: 2, yieldMax: 3, color: '#eab308', accent: '#16a34a', desc: 'Aromatyczna złota papryka premium.' },
  { id: 'pumpkin',   name: 'Dynia Królewska',   emoji: '🎃', category: 'veg',    growDays: 10, seedPrice: 26, sellPrice: 88, yieldMin: 1, yieldMax: 2, color: '#ea580c', accent: '#fde047', desc: 'Gigantyczna nagrodowa dynia (10 dni).' },

  // Owoce (6)
  { id: 'strawberry', name: 'Truskawka',        emoji: '🍓', category: 'fruit',  growDays: 2,  seedPrice: 7,  sellPrice: 16, yieldMin: 2, yieldMax: 4, color: '#f43f5e', accent: '#4ade80', desc: 'Słodkie owoce na romantyczny deser.' },
  { id: 'blueberry',  name: 'Borówka Leśna',    emoji: '🫐', category: 'fruit',  growDays: 4,  seedPrice: 11, sellPrice: 26, yieldMin: 2, yieldMax: 4, color: '#3b82f6', accent: '#93c5fd', desc: 'Krzew pełen granatowych jagód.' },
  { id: 'raspberry',  name: 'Malina Ogrodowa',  emoji: '🍇', category: 'fruit',  growDays: 4,  seedPrice: 11, sellPrice: 27, yieldMin: 2, yieldMax: 4, color: '#db2777', accent: '#fbcfe8', desc: 'Pachnące owoce do domowej herbaty.' },
  { id: 'melon',      name: 'Arbuz Letni',      emoji: '🍉', category: 'fruit',  growDays: 6,  seedPrice: 16, sellPrice: 46, yieldMin: 1, yieldMax: 2, color: '#16a34a', accent: '#fb7185', desc: 'Chrupiący i orzeźwiający klasyk.' },
  { id: 'grapes',     name: 'Winogrona VIP',    emoji: '🍇', category: 'fruit',  growDays: 8,  seedPrice: 22, sellPrice: 68, yieldMin: 2, yieldMax: 3, color: '#9333ea', accent: '#e9d5ff', desc: 'Szachetne grona na domowy toast.' },
  { id: 'peach',      name: 'Brzoskwinia Złota',emoji: '🍑', category: 'fruit',  growDays: 10, seedPrice: 28, sellPrice: 95, yieldMin: 2, yieldMax: 3, color: '#fb923c', accent: '#fef08a', desc: 'Rzadkie drzewko owocowe (10 dni).' },

  // Kwiaty & Egzotyka (6)
  { id: 'basil',      name: 'Bazylia Świeża',   emoji: '🌿', category: 'flower', growDays: 1,  seedPrice: 5,  sellPrice: 11, yieldMin: 2, yieldMax: 3, color: '#22c55e', accent: '#bbf7d0', desc: 'Pachnące zioło gotowe następnego dnia.' },
  { id: 'lavender',   name: 'Lawenda Prowans.', emoji: '🪻', category: 'flower', growDays: 3,  seedPrice: 9,  sellPrice: 22, yieldMin: 2, yieldMax: 3, color: '#a855f7', accent: '#e9d5ff', desc: 'Kojący zapach do domowego SPA.' },
  { id: 'sunflower',  name: 'Słonecznik',       emoji: '🌻', category: 'flower', growDays: 4,  seedPrice: 10, sellPrice: 26, yieldMin: 1, yieldMax: 3, color: '#facc15', accent: '#78350f', desc: 'Rozświetla cały ogródek blaskiem.' },
  { id: 'rose',       name: 'Róża Królewska',   emoji: '🌹', category: 'flower', growDays: 6,  seedPrice: 15, sellPrice: 45, yieldMin: 1, yieldMax: 2, color: '#e11d48', accent: '#fda4af', desc: 'Ulubiony kwiat na romantyczny bukiet.' },
  { id: 'orchid',     name: 'Orchidea Złota',   emoji: '🌺', category: 'flower', growDays: 8,  seedPrice: 22, sellPrice: 70, yieldMin: 1, yieldMax: 2, color: '#ec4899', accent: '#fde047', desc: 'Egzotyczny kwiat o luksusowym aromacie.' },
  { id: 'moonflower', name: 'Kwiat Księżycowy', emoji: '🪷', category: 'flower', growDays: 10, seedPrice: 30, sellPrice: 105, yieldMin: 1, yieldMax: 2, color: '#38bdf8', accent: '#fef08a', desc: 'Świeci w nocy magicznym światłem (10 dni)!' },
];

export const CROP_MAP: Record<string, CropDef> = Object.fromEntries(CROP_CATALOG.map((c) => [c.id, c]));

export interface GardenPlot {
  cropId: string | null;
  progress: number; // accumulated growth days (0 .. crop.growDays)
  wateredDay: number;
  fertilized: boolean;
  golden: boolean;
}

export interface GardenState {
  unlockedPlots: number; // 6 .. 12
  sprinkler: boolean;
  richSoil: boolean;
  lastTickDay: number;
  plots: GardenPlot[];
  seeds: Record<string, number>;
  harvest: Record<string, number>;
  fertilizer: number;
  superFertilizer: number;
}

export function createEmptyPlot(): GardenPlot {
  return { cropId: null, progress: 0, wateredDay: 0, fertilized: false, golden: false };
}

export function createInitialGarden(currentDay: number = 1): GardenState {
  return {
    unlockedPlots: 6,
    sprinkler: false,
    richSoil: false,
    lastTickDay: Math.max(1, Math.floor(currentDay)),
    plots: Array.from({ length: 12 }, () => createEmptyPlot()),
    seeds: { radish: 2, strawberry: 2, rose: 1 },
    harvest: {},
    fertilizer: 2,
    superFertilizer: 1,
  };
}

export function advanceGardenDay(garden: GardenState, newDay: number): GardenState {
  const safeDay = Math.max(garden.lastTickDay, Math.floor(newDay));
  const delta = safeDay - garden.lastTickDay;
  if (delta <= 0) return garden;

  const plots = garden.plots.map((p, idx) => {
    if (!p.cropId || idx >= garden.unlockedPlots) return p;
    const def = CROP_MAP[p.cropId];
    if (!def) return p;
    const wateredBonus = garden.sprinkler || p.wateredDay >= garden.lastTickDay ? 0.25 : 0;
    const soilBonus = garden.richSoil ? 0.15 : 0;
    const step = delta * (1 + wateredBonus + soilBonus);
    return {
      ...p,
      progress: Math.min(def.growDays, Math.round((p.progress + step) * 100) / 100),
      wateredDay: garden.sprinkler ? safeDay : p.wateredDay,
    };
  });

  return { ...garden, lastTickDay: safeDay, plots };
}

export function getPlotStage(plot: GardenPlot): { ready: boolean; ratio: number; daysLeft: number; stage: number } {
  if (!plot.cropId) return { ready: false, ratio: 0, daysLeft: 0, stage: 0 };
  const def = CROP_MAP[plot.cropId];
  if (!def) return { ready: false, ratio: 0, daysLeft: 0, stage: 0 };
  const ratio = Math.max(0, Math.min(1, plot.progress / def.growDays));
  const ready = plot.progress >= def.growDays;
  const daysLeft = Math.max(0, Math.ceil(def.growDays - plot.progress));
  const stage = ready ? 4 : ratio >= 0.7 ? 3 : ratio >= 0.35 ? 2 : 1;
  return { ready, ratio, daysLeft, stage };
}

export function waterGardenPlot(garden: GardenState, plotIdx: number, currentDay: number): { garden: GardenState; changed: boolean } {
  const p = garden.plots[plotIdx];
  if (!p || !p.cropId || plotIdx >= garden.unlockedPlots) return { garden, changed: false };
  const def = CROP_MAP[p.cropId];
  if (!def) return { garden, changed: false };
  if (p.wateredDay >= currentDay) return { garden, changed: false };
  const nextPlots = garden.plots.slice();
  nextPlots[plotIdx] = {
    ...p,
    wateredDay: currentDay,
    progress: Math.min(def.growDays, Math.round((p.progress + 0.5) * 100) / 100),
  };
  return { garden: { ...garden, plots: nextPlots }, changed: true };
}

export function fertilizeGardenPlot(garden: GardenState, plotIdx: number, isSuper: boolean): { garden: GardenState; ok: boolean } {
  const p = garden.plots[plotIdx];
  if (!p || !p.cropId || plotIdx >= garden.unlockedPlots) return { garden, ok: false };
  const def = CROP_MAP[p.cropId];
  if (!def) return { garden, ok: false };
  if (isSuper ? garden.superFertilizer <= 0 : garden.fertilizer <= 0) return { garden, ok: false };

  const boost = isSuper ? 2 : 1;
  const nextPlots = garden.plots.slice();
  nextPlots[plotIdx] = {
    ...p,
    fertilized: true,
    golden: p.golden || isSuper,
    progress: Math.min(def.growDays, Math.round((p.progress + boost) * 100) / 100),
  };
  return {
    garden: {
      ...garden,
      fertilizer: isSuper ? garden.fertilizer : garden.fertilizer - 1,
      superFertilizer: isSuper ? garden.superFertilizer - 1 : garden.superFertilizer,
      plots: nextPlots,
    },
    ok: true,
  };
}

export function harvestGardenPlot(
  garden: GardenState,
  plotIdx: number,
  randVal: number = Math.random()
): { garden: GardenState; crop: CropDef | null; qty: number; golden: boolean } {
  const p = garden.plots[plotIdx];
  if (!p || !p.cropId || plotIdx >= garden.unlockedPlots) return { garden, crop: null, qty: 0, golden: false };
  const def = CROP_MAP[p.cropId];
  if (!def || p.progress < def.growDays) return { garden, crop: null, qty: 0, golden: false };

  const span = Math.max(0, def.yieldMax - def.yieldMin);
  const baseQty = def.yieldMin + Math.floor(Math.max(0, Math.min(0.9999, randVal)) * (span + 1));
  const qty = baseQty + (garden.richSoil ? 1 : 0);
  const golden = p.golden || (p.fertilized && randVal > 0.65);

  const nextPlots = garden.plots.slice();
  nextPlots[plotIdx] = createEmptyPlot();
  const nextHarvest = { ...garden.harvest, [def.id]: (garden.harvest[def.id] || 0) + qty };
  return { garden: { ...garden, plots: nextPlots, harvest: nextHarvest }, crop: def, qty, golden };
}

export function getDailyFeaturedCropId(day: number): string {
  const safeIdx = Math.abs(Math.floor(day) * 5 + 3) % CROP_CATALOG.length;
  return CROP_CATALOG[safeIdx].id;
}

export function getCropSellPrice(cropId: string, day: number): number {
  const def = CROP_MAP[cropId];
  if (!def) return 0;
  const featured = getDailyFeaturedCropId(day) === cropId;
  return featured ? Math.round(def.sellPrice * 1.4) : def.sellPrice;
}

// ── Couple Relationship System (Zus ♥ Piter) ──

export interface CoupleTier {
  level: number;
  title: string;
  badge: string;
  minPts: number;
  nextPts: number;
  perk: string;
  color: string;
}

export const COUPLE_TIERS: CoupleTier[] = [
  { level: 1,  title: 'Iskierka Uczuć',    badge: '✨', minPts: 0,    nextPts: 50,   perk: 'Start wspólnej historii', color: '#fbcfe8' },
  { level: 2,  title: 'Słodka Para',       badge: '💕', minPts: 50,   nextPts: 130,  perk: '+10% serc w Domu',       color: '#f9a8d4' },
  { level: 3,  title: 'Zakochani po Uszy', badge: '💖', minPts: 130,  nextPts: 250,  perk: 'Złota aura przytulasów', color: '#f472b6' },
  { level: 4,  title: 'Bratnie Dusze',     badge: '💞', minPts: 250,  nextPts: 420,  perk: '+15% monet ze zbiorów',  color: '#fb7185' },
  { level: 5,  title: 'Królewska Para',    badge: '👑', minPts: 420,  nextPts: 650,  perk: 'Specjalne fajerwerki',   color: '#fde047' },
  { level: 6,  title: 'Wieczna Miłość',    badge: '💍', minPts: 650,  nextPts: 1000, perk: 'Mistrzowska Więź 2P',    color: '#fef08a' },
];

export function getCoupleTier(points: number): CoupleTier {
  const pts = Math.max(0, Math.floor(points));
  let cur = COUPLE_TIERS[0];
  for (const tier of COUPLE_TIERS) {
    if (pts >= tier.minPts) cur = tier;
  }
  return cur;
}
