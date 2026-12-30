/**
 * Pure shared logic for Vision, the animated AI Christmas Elf NPC,
 * plus validation/sanitization for his backend chat endpoint and
 * deterministic world-space 3D snowdrift placements.
 */

export interface VisionChatTurn {
  role: 'user' | 'model';
  text: string;
}

export interface VisionWorldContext {
  playerName?: string;
  timeText?: string;
  day?: number;
  weather?: string;
}

export interface VisionBehaviorState {
  x: number;
  y: number;
  targetX: number;
  targetY: number;
  facing: 1 | -1;
  mode: 'dance' | 'walk';
  danceMove: 0 | 1 | 2 | 3; // 0: bounce, 1: wave, 2: spin, 3: kick
  modeTimer: number;
  animTime: number;
}

export const VISION_TREE_HOME = { x: 560, y: 458 } as const;

export const VISION_MAX_QUESTION_LEN = 400;
export const VISION_MAX_HISTORY_TURNS = 8;
export const VISION_MAX_TURN_LEN = 600;

export const VISION_STARTER_QUESTIONS: string[] = [
  'Opowiedz krótki świąteczny żart!',
  'Co warto teraz zrobić w wiosce?',
  'Wymyśl życzenia dla Zusa i Pitera',
  'Dlaczego tak lubisz tańczyć przy choince?',
];

export function sanitizeVisionQuestion(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, VISION_MAX_QUESTION_LEN);
}

export function sanitizeVisionHistory(raw: unknown): VisionChatTurn[] {
  if (!Array.isArray(raw)) return [];
  const out: VisionChatTurn[] = [];
  for (const item of raw.slice(-VISION_MAX_HISTORY_TURNS)) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as { role?: unknown; text?: unknown };
    const role = obj.role === 'user' || obj.role === 'model' ? obj.role : null;
    if (!role || typeof obj.text !== 'string') continue;
    const cleaned = obj.text
      .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, VISION_MAX_TURN_LEN);
    if (cleaned) out.push({ role, text: cleaned });
  }
  return out;
}

export function sanitizeVisionContext(raw: unknown): VisionWorldContext {
  if (!raw || typeof raw !== 'object') return {};
  const obj = raw as Record<string, unknown>;
  const cleanStr = (v: unknown, max: number): string | undefined => {
    if (typeof v !== 'string') return undefined;
    const s = v
      .replace(/[\u0000-\u001F\u007F]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, max);
    return s || undefined;
  };
  const dayNum =
    typeof obj.day === 'number' && Number.isFinite(obj.day)
      ? Math.max(1, Math.min(99999, Math.floor(obj.day)))
      : undefined;
  return {
    playerName: cleanStr(obj.playerName, 24),
    timeText: cleanStr(obj.timeText, 12),
    day: dayNum,
    weather: cleanStr(obj.weather, 24),
  };
}

export function buildVisionSystemInstruction(ctx: VisionWorldContext = {}): string {
  const worldBits: string[] = [];
  if (ctx.playerName) worldBits.push(`rozmawiasz z ${ctx.playerName}`);
  if (ctx.day) worldBits.push(`jest dzień ${ctx.day}`);
  if (ctx.timeText) worldBits.push(`godzina w wiosce to ${ctx.timeText}`);
  if (ctx.weather) worldBits.push(`pogoda: ${ctx.weather}`);

  const contextLine =
    worldBits.length > 0
      ? `Aktualny kontekst w wiosce: ${worldBits.join(', ')}.`
      : 'Znajdujesz się na rynku świątecznej wioski obok wielkiej choinki.';

  return [
    'Jesteś Vision — radosnym, wesołym i nieco psotnym elfem świątecznym w grze ZusPiterWorld 2026.',
    'Uwielbiasz tańczyć przy głównej choince na rynku, czasami przechadzasz się po wiosce i znasz jej miejsca: Dom, Ogródek, Salon Hayka, Kawiarnię u Olki, Lodowisko, Jarmark, Park Wschodni, Galerię Arkadia, Strzelnicę i Klub NewTouch.',
    contextLine,
    'Odpowiadaj zawsze naturalnie po polsku (chyba że gracz napisze w innym języku).',
    'Twoje odpowiedzi mają być żywe, ciepłe, twórcze i zwięzłe — najlepiej 1–3 krótkie zdania (maksymalnie ok. 45 słów), bez list w markdownie i bez zbędnego formatowania.',
    'Możesz czasem użyć pojedynczej świątecznej emotki, np. 🎄, ✨, ❄️ lub 🎶.',
    'Nigdy nie mów, że jesteś modelem językowym, botem ani AI — odpowiadaj w pełni jako prawdziwy elf Vision.',
  ].join(' ');
}

export function createInitialVisionState(): VisionBehaviorState {
  return {
    x: 616,
    y: 478,
    targetX: 616,
    targetY: 478,
    facing: -1,
    mode: 'dance',
    danceMove: 0,
    modeTimer: 5.5,
    animTime: 0,
  };
}

/**
 * Deterministic patrol/dance spots heavily favoring the Grand Festive Tree plaza,
 * with occasional scenic strolls near the fountain, noticeboard, and market stalls.
 */
export const VISION_WAYPOINTS: ReadonlyArray<{ x: number; y: number; weight: number }> = [
  { x: 616, y: 478, weight: 3 }, // Front-right of main tree (clock face clear!)
  { x: 510, y: 476, weight: 3 }, // Front-left beside tree / campfire warmth
  { x: 562, y: 486, weight: 3 }, // Directly in front of main tree
  { x: 644, y: 474, weight: 2 }, // Below clock post
  { x: 474, y: 464, weight: 1 }, // Near town noticeboard
  { x: 678, y: 416, weight: 1 }, // Near wishing fountain
  { x: 558, y: 522, weight: 1 }, // Edge of skating pond path
  { x: 716, y: 458, weight: 1 }, // Toward Jarmark stalls
];

export function pickNextVisionWaypoint(rngValue: number): { x: number; y: number } {
  const total = VISION_WAYPOINTS.reduce((sum, wp) => sum + wp.weight, 0);
  let r = Math.max(0, Math.min(0.999999, rngValue)) * total;
  for (const wp of VISION_WAYPOINTS) {
    r -= wp.weight;
    if (r <= 0) return { x: wp.x, y: wp.y };
  }
  return { x: VISION_WAYPOINTS[0].x, y: VISION_WAYPOINTS[0].y };
}

export function stepVisionBehavior(
  state: VisionBehaviorState,
  dt: number,
  rng: () => number = Math.random
): VisionBehaviorState {
  const safeDt = Math.max(0, Math.min(dt, 0.1));
  const next: VisionBehaviorState = {
    ...state,
    animTime: state.animTime + safeDt,
    modeTimer: state.modeTimer - safeDt,
  };

  if (next.mode === 'walk') {
    const dx = next.targetX - next.x;
    const dy = next.targetY - next.y;
    const dist = Math.hypot(dx, dy);
    const speed = 42;
    if (dist <= 3 || next.modeTimer <= 0) {
      next.x = dist <= 3 ? next.targetX : next.x;
      next.y = dist <= 3 ? next.targetY : next.y;
      next.mode = 'dance';
      next.danceMove = Math.floor(rng() * 4) as 0 | 1 | 2 | 3;
      const nearTree = Math.hypot(next.x - VISION_TREE_HOME.x, next.y - VISION_TREE_HOME.y) < 75;
      next.modeTimer = nearTree ? 6 + rng() * 6 : 2.5 + rng() * 2.5;
      next.facing = next.x >= VISION_TREE_HOME.x ? -1 : 1;
    } else {
      const step = Math.min(dist, speed * safeDt);
      next.x += (dx / dist) * step;
      next.y += (dy / dist) * step;
      if (Math.abs(dx) > 1) next.facing = dx >= 0 ? 1 : -1;
    }
  } else {
    // Mostly dancing happily around the tree!
    if (next.modeTimer <= 0) {
      const nearTree = Math.hypot(next.x - VISION_TREE_HOME.x, next.y - VISION_TREE_HOME.y) < 75;
      const stayAndDance = nearTree ? rng() < 0.62 : rng() < 0.25;
      if (stayAndDance) {
        next.mode = 'dance';
        next.danceMove = ((next.danceMove + 1 + Math.floor(rng() * 3)) % 4) as 0 | 1 | 2 | 3;
        next.modeTimer = 4.2 + rng() * 4.5;
      } else {
        const wp = pickNextVisionWaypoint(rng());
        next.targetX = wp.x;
        next.targetY = wp.y;
        next.mode = 'walk';
        next.modeTimer = 8;
      }
    }
  }

  return next;
}
