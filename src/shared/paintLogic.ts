export type PaintRole = 'girl' | 'boy';

export type PaintTool =
  | 'brush'
  | 'watercolor'
  | 'pencil'
  | 'spray'
  | 'marker'
  | 'line'
  | 'rect'
  | 'circle'
  | 'fill'
  | 'eraser'
  | 'eyedropper';

export type DrawablePaintTool = Exclude<PaintTool, 'eyedropper'>;

export interface PaintPoint {
  x: number;
  y: number;
}

export interface PaintStroke {
  id: string;
  author: PaintRole;
  tool: DrawablePaintTool;
  color: string;
  size: number;
  opacity: number;
  points: PaintPoint[];
  createdAt: number;
}

export interface PaintBackgroundOption {
  id: 'canvas_white' | 'parchment' | 'midnight' | 'blush';
  label: string;
  hex: string;
  grainHex: string;
}

export interface PaintTheme {
  id: string;
  title: string;
  hint: string;
  category: 'Romantyczne' | 'Natura' | 'Fantazja' | 'Codzienne' | 'Zwierzęta';
  palette: string[];
}

export interface PaintMetrics {
  coverage: number;
  distinctColors: number;
  paletteMatch: number;
  strokeCount: number;
  artistryScore: number; // 0..50
  breakdown: {
    kompozycja: number; // 0..15
    kolory: number; // 0..15
    detale: number; // 0..10
    zgodnosc: number; // 0..10
  };
}

export interface PaintSubmission {
  role: PaintRole;
  imageDataUrl: string;
  metrics: PaintMetrics;
  submittedAt: number;
}

export interface PaintRoundResult {
  round: number;
  themeId: string;
  themeTitle: string;
  girlScore: number;
  boyScore: number;
  girlArtistry: number;
  boyArtistry: number;
  girlPeerBonus: number;
  boyPeerBonus: number;
  winner: PaintRole | 'draw';
}

export interface PaintMatchState {
  id: string;
  phase: 'lobby' | 'drawing' | 'judging' | 'match_end';
  round: number;
  totalRounds: number;
  roundDurationSec: number;
  themeIds: string[];
  currentThemeId: string;
  roundStartedAt: number;
  roundEndsAt: number;
  submissions: {
    girl: PaintSubmission | null;
    boy: PaintSubmission | null;
  };
  votes: {
    // girl's vote rates boy's painting (1..5), boy's vote rates girl's painting (1..5)
    girl: number | null;
    boy: number | null;
  };
  roundHistory: PaintRoundResult[];
  totalScores: {
    girl: number;
    boy: number;
  };
  roundWins: {
    girl: number;
    boy: number;
  };
  winner: PaintRole | 'draw' | null;
}

export interface SavedPainting {
  id: string;
  title: string;
  mode: 'coop' | 'battle';
  authorLabel: string;
  themeTitle?: string;
  score?: number;
  imageDataUrl: string;
  createdAt: number;
}

export const PAINT_CANVAS_W = 900;
export const PAINT_CANVAS_H = 580;
export const PAINTINGS_STORAGE_KEY = 'arrakis_paintings_v1';

export const PAINT_BACKGROUNDS: PaintBackgroundOption[] = [
  { id: 'canvas_white', label: 'Płótno', hex: '#FAF8F4', grainHex: '#EFECE5' },
  { id: 'parchment', label: 'Pergamin', hex: '#F3E7CE', grainHex: '#E5D5B4' },
  { id: 'midnight', label: 'Nocne', hex: '#141B2D', grainHex: '#1D2842' },
  { id: 'blush', label: 'Pastel', hex: '#FBE9EE', grainHex: '#F3D6DF' },
];

export const PAINT_PALETTE: string[] = [
  '#14161F',
  '#FFFFFF',
  '#E11D48',
  '#FB7185',
  '#F97316',
  '#F59E0B',
  '#FACC15',
  '#84CC16',
  '#10B981',
  '#14B8A6',
  '#06B6D4',
  '#3B82F6',
  '#4F46E5',
  '#8B5CF6',
  '#D946EF',
  '#EC4899',
  '#FDE68A',
  '#FDBA74',
  '#C2410C',
  '#78350F',
  '#64748B',
  '#CBD5E1',
  '#D4AF37',
  '#A7F3D0',
];

export const PAINT_THEMES: PaintTheme[] = [
  {
    id: 'sunset_sea',
    title: 'Zachód słońca nad morzem',
    hint: 'Pomarańczowe niebo, fale i odbicie słońca na wodzie',
    category: 'Natura',
    palette: ['#F97316', '#FACC15', '#E11D48', '#3B82F6', '#4F46E5'],
  },
  {
    id: 'mika_nela_walk',
    title: 'Mika i Nela na spacerze',
    hint: 'Dwa urocze pieski w parku wśród drzewek i kwiatków',
    category: 'Zwierzęta',
    palette: ['#FFFFFF', '#78350F', '#10B981', '#F59E0B', '#3B82F6'],
  },
  {
    id: 'candle_dinner',
    title: 'Romantyczna kolacja przy świecach',
    hint: 'Stolik, płomyki świec, kieliszki i serduszka w tle',
    category: 'Romantyczne',
    palette: ['#E11D48', '#F59E0B', '#FDE68A', '#78350F', '#14161F'],
  },
  {
    id: 'winter_tree',
    title: 'Zimowa choinka z prezentami',
    hint: 'Zielone gałązki, kolorowe bombki, gwiazda i paczki pod drzewkiem',
    category: 'Codzienne',
    palette: ['#10B981', '#E11D48', '#D4AF37', '#3B82F6', '#FFFFFF'],
  },
  {
    id: 'space_rocket',
    title: 'Kosmiczna rakieta wśród planet',
    hint: 'Rakieta z ogniem, pierścienie Saturna i migoczące gwiazdy',
    category: 'Fantazja',
    palette: ['#14161F', '#4F46E5', '#F97316', '#FACC15', '#06B6D4'],
  },
  {
    id: 'cloud_castle',
    title: 'Zamek w chmurach',
    hint: 'Wysokie wieże, chorągiewki, puszyste obłoki i tęcza',
    category: 'Fantazja',
    palette: ['#CBD5E1', '#8B5CF6', '#3B82F6', '#FACC15', '#FB7185'],
  },
  {
    id: 'olka_cafe',
    title: 'Przytulna kawiarnia z latte',
    hint: 'Gorąca kawa ze wzorkiem, rogalik, ciepła lampa i okno',
    category: 'Codzienne',
    palette: ['#78350F', '#FDBA74', '#FDE68A', '#FFFFFF', '#C2410C'],
  },
  {
    id: 'garden_roses',
    title: 'Ogródek pełen róż i dyń',
    hint: 'Grządki, pomarańczowe dynie, czerwone róże i konewka',
    category: 'Natura',
    palette: ['#10B981', '#84CC16', '#F97316', '#E11D48', '#78350F'],
  },
  {
    id: 'wroclaw_fireworks',
    title: 'Sylwester i fajerwerki nad miastem',
    hint: 'Sylwetki kamienic i kolorowe rozbłyski na nocnym niebie',
    category: 'Romantyczne',
    palette: ['#14161F', '#FACC15', '#EC4899', '#06B6D4', '#D946EF'],
  },
  {
    id: 'dragon_treasure',
    title: 'Smok pilnujący skarbu',
    hint: 'Skrzydlaty smok, góra złotych monet i ognisty oddech',
    category: 'Fantazja',
    palette: ['#10B981', '#E11D48', '#D4AF37', '#F97316', '#64748B'],
  },
  {
    id: 'storm_lighthouse',
    title: 'Latarnia morska w burzy',
    hint: 'Biało-czerwona wieża, snop światła i wzburzone fale',
    category: 'Natura',
    palette: ['#E11D48', '#FFFFFF', '#FACC15', '#3B82F6', '#64748B'],
  },
  {
    id: 'hot_air_balloon',
    title: 'Balon na gorące powietrze',
    hint: 'Kolorowa czasza w paski unosząca się nad wzgórzami',
    category: 'Romantyczne',
    palette: ['#EC4899', '#F97316', '#FACC15', '#06B6D4', '#10B981'],
  },
  {
    id: 'mountain_cabin',
    title: 'Chatka w zaśnieżonych górach',
    hint: 'Drewniany domek z dymem z komina, świerki i ośnieżone szczyty',
    category: 'Natura',
    palette: ['#78350F', '#FFFFFF', '#3B82F6', '#10B981', '#F59E0B'],
  },
  {
    id: 'coral_reef',
    title: 'Rafa koralowa z rybkami',
    hint: 'Kolorowe koralowce, bąbelki powietrza i żółte rybki',
    category: 'Zwierzęta',
    palette: ['#06B6D4', '#3B82F6', '#FB7185', '#FACC15', '#14B8A6'],
  },
  {
    id: 'magic_mushrooms',
    title: 'Magiczny las ze świetlikami',
    hint: 'Świecące muchomory, wielkie drzewa i złote iskierki',
    category: 'Fantazja',
    palette: ['#8B5CF6', '#10B981', '#E11D48', '#FACC15', '#14B8A6'],
  },
  {
    id: 'pizza_sushi',
    title: 'Uczta: pizza i sushi',
    hint: 'Trójkąty pizzy z serem, rolki sushi i pałeczki',
    category: 'Codzienne',
    palette: ['#F59E0B', '#E11D48', '#14161F', '#FFFFFF', '#84CC16'],
  },
  {
    id: 'supercar_night',
    title: 'Neonowy supersamochód',
    hint: 'Sportowa sylwetka, świecące reflektory i mokry asfalt',
    category: 'Codzienne',
    palette: ['#E11D48', '#06B6D4', '#D946EF', '#14161F', '#FACC15'],
  },
  {
    id: 'partner_portrait',
    title: 'Portret drugiej połówki',
    hint: 'Narysuj swoją drugą połówkę w najbardziej uroczy sposób!',
    category: 'Romantyczne',
    palette: ['#FDBA74', '#FB7185', '#F59E0B', '#3B82F6', '#78350F'],
  },
  {
    id: 'waterfall_rainbow',
    title: 'Tęcza nad wodospadem',
    hint: 'Kaskada wody, zielone skały i siedem kolorów łuku',
    category: 'Natura',
    palette: ['#06B6D4', '#10B981', '#E11D48', '#FACC15', '#8B5CF6'],
  },
  {
    id: 'moon_cat',
    title: 'Kot na dachu pod księżycem',
    hint: 'Sylwetka kota patrzącego na wielki złoty księżyc',
    category: 'Zwierzęta',
    palette: ['#14161F', '#FACC15', '#4F46E5', '#CBD5E1', '#F59E0B'],
  },
  {
    id: 'tropical_island',
    title: 'Tropikalna wyspa z palmami',
    hint: 'Złoty piasek, pochylone palmy, turkusowa woda i hamak',
    category: 'Natura',
    palette: ['#FDE68A', '#14B8A6', '#10B981', '#78350F', '#F97316'],
  },
  {
    id: 'sunflower_vase',
    title: 'Słoneczniki w ceramicznym wazonie',
    hint: 'Duże żółte płatki, ciemne środki i elegancki wazon',
    category: 'Natura',
    palette: ['#FACC15', '#F59E0B', '#78350F', '#10B981', '#3B82F6'],
  },
  {
    id: 'ice_snowman',
    title: 'Bałwanek na lodowisku',
    hint: 'Trzy kule śniegu, marchewkowy nos, szalik i łyżwy',
    category: 'Codzienne',
    palette: ['#FFFFFF', '#06B6D4', '#F97316', '#E11D48', '#14161F'],
  },
  {
    id: 'lavender_bike',
    title: 'Rower z koszykiem kwiatów',
    hint: 'Retro rower pośród fioletowych pól lawendy',
    category: 'Romantyczne',
    palette: ['#8B5CF6', '#D946EF', '#10B981', '#FDE68A', '#FB7185'],
  },
];

const VALID_DRAWABLE_TOOLS = new Set<DrawablePaintTool>([
  'brush',
  'watercolor',
  'pencil',
  'spray',
  'marker',
  'line',
  'rect',
  'circle',
  'fill',
  'eraser',
]);

const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

export function isValidHexColor(hex: unknown): hex is string {
  return typeof hex === 'string' && HEX_COLOR_RE.test(hex);
}

export function hexToRgb(hex: string): [number, number, number] {
  const clean = isValidHexColor(hex) ? hex.slice(1) : '000000';
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

export function rgbDistance(a: [number, number, number], b: [number, number, number]): number {
  const dr = a[0] - b[0];
  const dg = a[1] - b[1];
  const db = a[2] - b[2];
  return Math.sqrt(dr * dr + dg * dg + db * db);
}

export function getThemeById(id: string): PaintTheme {
  return PAINT_THEMES.find((t) => t.id === id) || PAINT_THEMES[0];
}

export function getBackgroundById(id: string): PaintBackgroundOption {
  return PAINT_BACKGROUNDS.find((b) => b.id === id) || PAINT_BACKGROUNDS[0];
}

export function pickUniqueThemeIds(count: number, seed?: number): string[] {
  const targetCount = Math.max(1, Math.min(PAINT_THEMES.length, Math.floor(count)));
  const pool = PAINT_THEMES.map((t) => t.id);
  let rngState = typeof seed === 'number' && Number.isFinite(seed) ? Math.abs(Math.floor(seed)) || 1 : Date.now() % 2147483647;
  const nextRand = () => {
    rngState = (rngState * 48271) % 2147483647;
    return rngState / 2147483647;
  };
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(nextRand() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool.slice(0, targetCount);
}

export function sanitizePaintStroke(raw: unknown, fallbackAuthor: PaintRole = 'girl'): PaintStroke | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const tool = typeof obj.tool === 'string' && VALID_DRAWABLE_TOOLS.has(obj.tool as DrawablePaintTool)
    ? (obj.tool as DrawablePaintTool)
    : null;
  if (!tool) return null;

  const rawPoints = Array.isArray(obj.points) ? obj.points : [];
  const maxPoints = tool === 'fill' ? 1 : 400;
  const points: PaintPoint[] = [];
  for (let i = 0; i < Math.min(rawPoints.length, maxPoints); i++) {
    const pt = rawPoints[i] as Record<string, unknown> | null;
    if (!pt || typeof pt.x !== 'number' || typeof pt.y !== 'number') continue;
    if (!Number.isFinite(pt.x) || !Number.isFinite(pt.y)) continue;
    points.push({
      x: Math.round(Math.max(0, Math.min(PAINT_CANVAS_W, pt.x)) * 10) / 10,
      y: Math.round(Math.max(0, Math.min(PAINT_CANVAS_H, pt.y)) * 10) / 10,
    });
  }
  if (points.length === 0) return null;

  const author: PaintRole = obj.author === 'girl' || obj.author === 'boy' ? obj.author : fallbackAuthor;
  const color = isValidHexColor(obj.color) ? obj.color.toUpperCase() : '#14161F';
  const size = typeof obj.size === 'number' && Number.isFinite(obj.size)
    ? Math.max(1, Math.min(72, Math.round(obj.size)))
    : 8;
  const opacity = typeof obj.opacity === 'number' && Number.isFinite(obj.opacity)
    ? Math.max(0.05, Math.min(1, Math.round(obj.opacity * 100) / 100))
    : 1;
  const id = typeof obj.id === 'string' && obj.id.trim().length > 0
    ? obj.id.slice(0, 64)
    : `st_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

  return {
    id,
    author,
    tool,
    color,
    size,
    opacity,
    points,
    createdAt: typeof obj.createdAt === 'number' && Number.isFinite(obj.createdAt) ? obj.createdAt : Date.now(),
  };
}

export function evaluateCanvasMetrics(params: {
  pixels: Uint8ClampedArray;
  width: number;
  height: number;
  bgHex: string;
  themePalette: string[];
  strokeCount: number;
}): PaintMetrics {
  const { pixels, width, height, bgHex, themePalette, strokeCount } = params;
  const bgRgb = hexToRgb(bgHex);
  const paletteRgb = themePalette.map(hexToRgb);

  const step = Math.max(1, Math.floor(Math.sqrt((width * height) / 3600)));
  let sampled = 0;
  let painted = 0;
  let matchedPalette = 0;
  let edges = 0;
  const colorBuckets = new Set<number>();

  for (let y = 0; y < height; y += step) {
    let prevLuma = -1;
    for (let x = 0; x < width; x += step) {
      const idx = (y * width + x) * 4;
      const r = pixels[idx] ?? bgRgb[0];
      const g = pixels[idx + 1] ?? bgRgb[1];
      const b = pixels[idx + 2] ?? bgRgb[2];
      const a = pixels[idx + 3] ?? 255;
      sampled++;

      const luma = 0.299 * r + 0.587 * g + 0.114 * b;
      if (prevLuma >= 0 && Math.abs(luma - prevLuma) > 28) {
        edges++;
      }
      prevLuma = luma;

      if (a < 20) continue;
      const distBg = rgbDistance([r, g, b], bgRgb);
      if (distBg > 24) {
        painted++;
        const bucket = ((r >> 5) << 6) | ((g >> 5) << 3) | (b >> 5);
        colorBuckets.add(bucket);
        if (paletteRgb.some((p) => rgbDistance([r, g, b], p) < 95)) {
          matchedPalette++;
        }
      }
    }
  }

  const coverage = sampled > 0 ? painted / sampled : 0;
  const distinctColors = colorBuckets.size;
  const paletteMatch = painted > 0 ? matchedPalette / painted : 0;
  const edgeDensity = sampled > 0 ? edges / sampled : 0;

  // Empty or near-empty canvas gets near-zero score
  if (painted < 6 || strokeCount <= 0) {
    return {
      coverage: 0,
      distinctColors: 0,
      paletteMatch: 0,
      strokeCount: Math.max(0, strokeCount),
      artistryScore: 0,
      breakdown: { kompozycja: 0, kolory: 0, detale: 0, zgodnosc: 0 },
    };
  }

  // Optimal coverage bell curve (peak between 15% and 78% of canvas)
  let compFactor = 0;
  if (coverage < 0.15) compFactor = coverage / 0.15;
  else if (coverage <= 0.78) compFactor = 1;
  else compFactor = Math.max(0.55, 1 - (coverage - 0.78) * 1.4);
  const kompozycja = Math.round(Math.min(15, Math.max(2, compFactor * 15)));

  // Color richness (sweet spot 4..18 distinct buckets)
  const kolory = Math.round(Math.min(15, Math.max(2, (Math.min(distinctColors, 16) / 16) * 15)));

  // Detail & stroke effort
  const strokeEffort = Math.min(1, strokeCount / 18);
  const edgeEffort = Math.min(1, edgeDensity / 0.14);
  const detale = Math.round(Math.min(10, Math.max(1, (strokeEffort * 0.55 + edgeEffort * 0.45) * 10)));

  // Theme color harmony
  const zgodnosc = Math.round(Math.min(10, Math.max(2, paletteMatch * 10)));

  const artistryScore = Math.min(50, kompozycja + kolory + detale + zgodnosc);

  return {
    coverage: Math.round(coverage * 1000) / 1000,
    distinctColors,
    paletteMatch: Math.round(paletteMatch * 1000) / 1000,
    strokeCount,
    artistryScore,
    breakdown: { kompozycja, kolory, detale, zgodnosc },
  };
}

export function createPaintMatch(params: {
  totalRounds?: number;
  roundDurationSec?: number;
  nowMs?: number;
  seed?: number;
}): PaintMatchState {
  const totalRounds = Math.max(1, Math.min(5, Math.floor(params.totalRounds ?? 3)));
  const roundDurationSec = Math.max(30, Math.min(150, Math.floor(params.roundDurationSec ?? 60)));
  const now = params.nowMs ?? Date.now();
  const themeIds = pickUniqueThemeIds(totalRounds, params.seed ?? now);
  return {
    id: `pm_${now}_${Math.random().toString(36).slice(2, 6)}`,
    phase: 'drawing',
    round: 1,
    totalRounds,
    roundDurationSec,
    themeIds,
    currentThemeId: themeIds[0],
    roundStartedAt: now,
    roundEndsAt: now + roundDurationSec * 1000,
    submissions: { girl: null, boy: null },
    votes: { girl: null, boy: null },
    roundHistory: [],
    totalScores: { girl: 0, boy: 0 },
    roundWins: { girl: 0, boy: 0 },
    winner: null,
  };
}

export function resolvePaintRound(match: PaintMatchState): PaintRoundResult {
  const theme = getThemeById(match.currentThemeId);
  const girlArtistry = match.submissions.girl?.metrics.artistryScore ?? 0;
  const boyArtistry = match.submissions.boy?.metrics.artistryScore ?? 0;

  // boy's vote rates girl's painting (1..5 -> 10..50); girl's vote rates boy's painting
  const girlPeerBonus = match.votes.boy !== null ? Math.max(1, Math.min(5, match.votes.boy)) * 10 : (match.submissions.girl ? Math.round(girlArtistry * 0.85) : 0);
  const boyPeerBonus = match.votes.girl !== null ? Math.max(1, Math.min(5, match.votes.girl)) * 10 : (match.submissions.boy ? Math.round(boyArtistry * 0.85) : 0);

  const girlScore = girlArtistry + girlPeerBonus;
  const boyScore = boyArtistry + boyPeerBonus;

  let winner: PaintRole | 'draw' = 'draw';
  if (girlScore > boyScore) winner = 'girl';
  else if (boyScore > girlScore) winner = 'boy';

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
    winner,
  };
}

export function resolvePaintMatchWinner(
  totalScores: { girl: number; boy: number },
  roundWins: { girl: number; boy: number },
): PaintRole | 'draw' {
  if (totalScores.girl > totalScores.boy) return 'girl';
  if (totalScores.boy > totalScores.girl) return 'boy';
  if (roundWins.girl > roundWins.boy) return 'girl';
  if (roundWins.boy > roundWins.girl) return 'boy';
  return 'draw';
}

export function advancePaintMatchAfterJudging(match: PaintMatchState, nowMs = Date.now()): PaintMatchState {
  const result = resolvePaintRound(match);
  const nextHistory = [...match.roundHistory, result];
  const nextTotalScores = {
    girl: match.totalScores.girl + result.girlScore,
    boy: match.totalScores.boy + result.boyScore,
  };
  const nextRoundWins = {
    girl: match.roundWins.girl + (result.winner === 'girl' ? 1 : 0),
    boy: match.roundWins.boy + (result.winner === 'boy' ? 1 : 0),
  };

  if (match.round >= match.totalRounds) {
    return {
      ...match,
      phase: 'match_end',
      roundHistory: nextHistory,
      totalScores: nextTotalScores,
      roundWins: nextRoundWins,
      winner: resolvePaintMatchWinner(nextTotalScores, nextRoundWins),
    };
  }

  const nextRound = match.round + 1;
  const nextThemeId = match.themeIds[nextRound - 1] || match.themeIds[0];
  return {
    ...match,
    phase: 'drawing',
    round: nextRound,
    currentThemeId: nextThemeId,
    roundStartedAt: nowMs,
    roundEndsAt: nowMs + match.roundDurationSec * 1000,
    submissions: { girl: null, boy: null },
    votes: { girl: null, boy: null },
    roundHistory: nextHistory,
    totalScores: nextTotalScores,
    roundWins: nextRoundWins,
    winner: null,
  };
}
