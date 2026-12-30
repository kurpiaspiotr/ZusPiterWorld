/**
 * Shared pure multiplayer protocol, 15-minute RP day clock math,
 * smooth interpolation helpers, invite rules, strict presence checks,
 * and input sanitization.
 * Safe to import from both browser (React/Vite) and Node.js (server.ts).
 */

import type { PaintBackgroundOption, PaintMatchState, PaintStroke } from './paintLogic.ts';
import { createInitialRangeMatch, type RangeMatchState } from './rangeLogic.ts';
import { createInitialArkadiaState, type ArkadiaSharedState } from './arkadiaLogic.ts';
import {
  createDailyQuestBoard,
  createInitialHomeDecor,
  createInitialRangeCoop,
  pickWeatherForClock,
  type ActiveFoodBuff,
  type ChronicleEntry,
  type CookingSessionState,
  type DuoQuestBoard,
  type HomeDecorState,
  type RangeCoopWaveState,
  type TournamentState,
  type WeatherState,
} from './ecosystemLogic.ts';

export type HeroRole = 'girl' | 'boy'; // 'girl' = Zus (+ Mika), 'boy' = Piter (+ Nela)

export type SceneId =
  | 'map'
  | 'home'
  | 'park'
  | 'cafe'
  | '2p'
  | 'range'
  | 'arkadia'
  | 'nursery'
  | 'icerink'
  | 'sylwester'
  | 'jarmark'
  | 'gym'
  | 'cinema'
  | 'pool'
  | 'newtouch'
  | 'herbs'
  | 'zoo'
  | 'duel'
  | 'stable'
  | 'ferris'
  | 'npc_home'
  | 'hayka'
  | 'pharmacy'
  | 'tower'
  | 'kart'
  | 'vizja'
  | 'pet'
  | 'clinic'
  | 'tirana_drive'
  | 'tirana_flight'
  | 'other';

export interface SceneMeta {
  id: SceneId;
  label: string;
  shortLabel: string;
  emoji: string;
  invitable: boolean;
  group: 'main' | 'minigame';
}

export const SCENE_CATALOG: Record<SceneId, SceneMeta> = {
  map: { id: 'map', label: 'Mapa Wioski', shortLabel: 'Mapa', emoji: '🗺️', invitable: true, group: 'main' },
  home: { id: 'home', label: 'Dom', shortLabel: 'Dom', emoji: '🏠', invitable: true, group: 'main' },
  park: { id: 'park', label: 'Park Wschodni', shortLabel: 'Park', emoji: '🌳', invitable: true, group: 'main' },
  cafe: { id: 'cafe', label: 'Kawiarnia u Olki', shortLabel: 'Kawiarnia', emoji: '☕', invitable: true, group: 'main' },
  '2p': { id: '2p', label: 'Ogień i Woda', shortLabel: 'Ogień i Woda', emoji: '🔥', invitable: true, group: 'main' },
  range: { id: 'range', label: 'Strzelnica', shortLabel: 'Strzelnica', emoji: '🎯', invitable: true, group: 'main' },
  arkadia: { id: 'arkadia', label: 'Galeria Arkadia', shortLabel: 'Arkadia', emoji: '🛍️', invitable: true, group: 'main' },
  nursery: { id: 'nursery', label: 'Sklep Ogrodnika', shortLabel: 'Ogrodnik', emoji: '🌱', invitable: true, group: 'main' },
  tower: { id: 'tower', label: 'Wieża', shortLabel: 'Wieża', emoji: '🗼', invitable: true, group: 'minigame' },
  kart: { id: 'kart', label: 'Diuna Kart', shortLabel: 'Kart', emoji: '🏎️', invitable: true, group: 'minigame' },
  icerink: { id: 'icerink', label: 'Lodowisko', shortLabel: 'Lodowisko', emoji: '⛸️', invitable: true, group: 'minigame' },
  sylwester: { id: 'sylwester', label: 'Sylwester WR', shortLabel: 'Sylwester', emoji: '🎆', invitable: true, group: 'minigame' },
  jarmark: { id: 'jarmark', label: 'Jarmark Świąteczny', shortLabel: 'Jarmark', emoji: '🎄', invitable: true, group: 'minigame' },
  gym: { id: 'gym', label: 'Siłownia WellFitness', shortLabel: 'Siłownia', emoji: '💪', invitable: true, group: 'minigame' },
  cinema: { id: 'cinema', label: 'CinemaCity', shortLabel: 'Kino', emoji: '🎬', invitable: true, group: 'minigame' },
  pool: { id: 'pool', label: 'Basen Marecki', shortLabel: 'Basen', emoji: '🏊', invitable: true, group: 'minigame' },
  ferris: { id: 'ferris', label: 'Diabelski Młyn', shortLabel: 'Młyn', emoji: '🎡', invitable: true, group: 'minigame' },
  newtouch: { id: 'newtouch', label: 'Klub NewTouch', shortLabel: 'NewTouch', emoji: '🎧', invitable: true, group: 'minigame' },
  herbs: { id: 'herbs', label: 'Ziołowe Przyprawy', shortLabel: 'Zioła', emoji: '🌿', invitable: true, group: 'minigame' },
  zoo: { id: 'zoo', label: 'KunaZoo', shortLabel: 'Zoo', emoji: '🦁', invitable: true, group: 'minigame' },
  duel: { id: 'duel', label: 'Pojedynek', shortLabel: 'Pojedynek', emoji: '⚔️', invitable: true, group: 'minigame' },
  stable: { id: 'stable', label: 'Stadnina StarStable', shortLabel: 'Stadnina', emoji: '🐴', invitable: true, group: 'minigame' },
  vizja: { id: 'vizja', label: 'Szkoła Vizja', shortLabel: 'Vizja', emoji: '🏫', invitable: true, group: 'minigame' },
  pet: { id: 'pet', label: 'Pieski Mika & Nela', shortLabel: 'Pieski', emoji: '🐶', invitable: true, group: 'minigame' },
  clinic: { id: 'clinic', label: 'Klinika Klimki', shortLabel: 'Klinika', emoji: '🩺', invitable: true, group: 'minigame' },
  tirana_drive: { id: 'tirana_drive', label: 'Podróż do Tirany', shortLabel: 'Tirana Auto', emoji: '🚗', invitable: true, group: 'minigame' },
  tirana_flight: { id: 'tirana_flight', label: 'Lot z Tirany', shortLabel: 'Tirana Lot', emoji: '✈️', invitable: true, group: 'minigame' },
  npc_home: { id: 'npc_home', label: 'Dom Sąsiada', shortLabel: 'Sąsiad', emoji: '🏡', invitable: false, group: 'minigame' },
  hayka: { id: 'hayka', label: 'Salon Hayka', shortLabel: 'Hayka', emoji: '💇', invitable: false, group: 'minigame' },
  pharmacy: { id: 'pharmacy', label: 'Apteka Abofam', shortLabel: 'Apteka', emoji: '💊', invitable: false, group: 'minigame' },
  other: { id: 'other', label: 'W grze', shortLabel: 'W grze', emoji: '🎮', invitable: false, group: 'minigame' },
};

export interface HomeRoomOption {
  id: string;
  label: string;
  emoji: string;
}

export const HOME_ROOMS: HomeRoomOption[] = [
  { id: 'yard', label: 'Podwórko', emoji: '🌿' },
  { id: 'garden', label: 'Ogródek', emoji: '🌱' },
  { id: 'living', label: 'Salon', emoji: '🛋️' },
  { id: 'kitchen', label: 'Kuchnia', emoji: '🍳' },
  { id: 'bedroom', label: 'Sypialnia', emoji: '🛏️' },
  { id: 'spa', label: 'Łazienka SPA', emoji: '🛁' },
  { id: 'conservatory', label: 'Oranżeria', emoji: '🌺' },
  { id: 'gaming', label: 'Pokój Gier', emoji: '🎮' },
  { id: 'zoopets', label: 'Kącik Zwierzaków', emoji: '🐾' },
  { id: 'redroom', label: 'Red Room', emoji: '✨' },
];

export const INVITE_SCENES: SceneId[] = [
  'home', 'park', 'cafe', 'arkadia', 'nursery', '2p', 'range', 'map',
  'tower', 'kart', 'icerink', 'sylwester', 'jarmark', 'gym',
  'cinema', 'pool', 'ferris', 'newtouch', 'zoo', 'duel',
  'stable', 'vizja', 'pet', 'clinic', 'herbs', 'tirana_drive', 'tirana_flight',
];

export const ARKADIA_ZONES: HomeRoomOption[] = [
  { id: 'atrium', label: 'Atrium', emoji: '🏛️' },
  { id: 'fashion', label: 'Butiki', emoji: '👗' },
  { id: 'foodcourt', label: 'Jedzenie', emoji: '🍕' },
  { id: 'arcade', label: 'Arcade', emoji: '🕹️' },
  { id: 'tech', label: 'Tech Hub', emoji: '🎧' },
  { id: 'rooftop', label: 'Taras', emoji: '🌃' },
];

export interface EmoteOption {
  id: string;
  emoji: string;
  label: string;
}

export const QUICK_EMOTES: EmoteOption[] = [
  { id: 'wave', emoji: '👋', label: 'Machaj' },
  { id: 'hug', emoji: '🤗', label: 'Przytul' },
  { id: 'kiss', emoji: '💋', label: 'Buziak' },
  { id: 'heart', emoji: '❤️', label: 'Serduszko' },
  { id: 'clap', emoji: '🎉', label: 'Brawo' },
  { id: 'laugh', emoji: '😂', label: 'Śmiech' },
  { id: 'dance', emoji: '💃', label: 'Taniec' },
  { id: 'fire', emoji: '🔥', label: 'Ogień' },
];

export const QUICK_CHAT_PHRASES: string[] = [
  'Hej! 👋',
  'Chodź do domu!',
  'Idziemy do parku?',
  'Kawa u Olki? ☕',
  'Ogień i Woda!',
  'Chodź na strzelnicę!',
  'Czekam tutaj 😊',
  'Super gra! 🔥',
];

// ── 15-minute In-Game Day/Night Clock ──
export const DAY_DURATION_SEC = 900; // 15 real minutes = 24 in-game hours (1440 mins)
export const MINS_PER_DAY = 1440;
export const MINS_PER_REAL_SEC = MINS_PER_DAY / DAY_DURATION_SEC; // 1.6 in-game mins per real sec

export interface WorldClock {
  day: number;
  mins: number; // 0 .. 1439.999
  updatedAt: number; // epoch ms
}

export function createInitialClock(nowMs: number = Date.now()): WorldClock {
  return { day: 1, mins: 540, updatedAt: nowMs }; // 09:00 Day 1
}

export function advanceClock(clock: WorldClock, elapsedSec: number, nowMs: number = Date.now()): WorldClock {
  const safeDt = Math.max(0, Math.min(elapsedSec, 3600 * 24));
  let totalMins = clock.mins + safeDt * MINS_PER_REAL_SEC;
  let day = clock.day;
  while (totalMins >= MINS_PER_DAY) {
    totalMins -= MINS_PER_DAY;
    day += 1;
  }
  return { day, mins: totalMins, updatedAt: nowMs };
}

export function computeSleepTargetClock(clock: WorldClock, nowMs: number = Date.now()): WorldClock {
  const safeDay = Math.max(1, Math.floor(clock.day || 1));
  const wrapped = ((clock.mins % MINS_PER_DAY) + MINS_PER_DAY) % MINS_PER_DAY;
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

export function computeNapTargetClock(clock: WorldClock, nowMs: number = Date.now()): WorldClock {
  const safeDay = Math.max(1, Math.floor(clock.day || 1));
  const wrapped = ((clock.mins % MINS_PER_DAY) + MINS_PER_DAY) % MINS_PER_DAY;
  let nextMins = wrapped + 120;
  let nextDay = safeDay;
  while (nextMins >= MINS_PER_DAY) {
    nextMins -= MINS_PER_DAY;
    nextDay += 1;
  }
  return { day: nextDay, mins: nextMins, updatedAt: nowMs };
}

export function formatClock(mins: number): string {
  const wrapped = ((Math.floor(mins) % MINS_PER_DAY) + MINS_PER_DAY) % MINS_PER_DAY;
  const hh = Math.floor(wrapped / 60);
  const mm = wrapped % 60;
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

export function getDayPeriod(mins: number): { id: 'morning' | 'day' | 'sunset' | 'night'; label: string; emoji: string } {
  const wrapped = ((mins % MINS_PER_DAY) + MINS_PER_DAY) % MINS_PER_DAY;
  if (wrapped >= 360 && wrapped < 600) return { id: 'morning', label: 'Poranek', emoji: '🌅' };
  if (wrapped >= 600 && wrapped < 1080) return { id: 'day', label: 'Dzień', emoji: '☀️' };
  if (wrapped >= 1080 && wrapped < 1260) return { id: 'sunset', label: 'Wieczór', emoji: '🌇' };
  return { id: 'night', label: 'Noc', emoji: '🌙' };
}

// ── Room Codes & Sanitization ──
const ROOM_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function generateRoomCode(length: number = 6): string {
  let out = '';
  for (let i = 0; i < length; i++) {
    out += ROOM_ALPHABET[Math.floor(Math.random() * ROOM_ALPHABET.length)];
  }
  return out;
}

export function normalizeRoomCode(raw: string): string {
  return String(raw || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 8);
}

export function isValidRoomCode(raw: string): boolean {
  const code = normalizeRoomCode(raw);
  return code.length >= 4 && code.length <= 8;
}

export function sanitizeText(raw: string, maxLen: number): string {
  return String(raw || '')
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

export function sanitizePlayerName(raw: string, role: HeroRole): string {
  const cleaned = sanitizeText(raw, 20);
  if (cleaned.length >= 2) return cleaned;
  return role === 'girl' ? 'Zus' : 'Piter';
}

export function sanitizeChatMessage(raw: string): string {
  return sanitizeText(raw, 220);
}

export function getRoleDisplayName(role: HeroRole): string {
  return role === 'girl' ? 'Zus' : 'Piter';
}

export function getPartnerRole(role: HeroRole): HeroRole {
  return role === 'girl' ? 'boy' : 'girl';
}

export function isValidScene(raw: string): raw is SceneId {
  return Object.prototype.hasOwnProperty.call(SCENE_CATALOG, raw);
}

// ── Strict Partner Presence Predicate ──
export function isPartnerInScene(
  online: boolean,
  partnerOnline: boolean,
  partnerSnap: Pick<PlayerSnapshot, 'scene' | 'subScene'> | null | undefined,
  scene: SceneId,
  subScene?: string
): boolean {
  if (!online || !partnerOnline || !partnerSnap) return false;
  if (partnerSnap.scene !== scene) return false;
  if (subScene !== undefined && subScene !== '' && partnerSnap.subScene !== subScene) return false;
  return true;
}

// ── Smooth Interpolation & Clamping ──
export function clampNumber(v: unknown, min: number, max: number, fallback: number): number {
  const n = typeof v === 'number' && Number.isFinite(v) ? v : fallback;
  return Math.max(min, Math.min(max, n));
}

export function interpolateValue(
  current: number,
  target: number,
  dt: number,
  speed: number = 16,
  snapDistance: number = 180
): number {
  const delta = target - current;
  if (Math.abs(delta) > snapDistance) return target;
  const safeDt = Math.max(0, Math.min(dt, 0.1));
  const alpha = 1 - Math.exp(-speed * safeDt);
  return current + delta * alpha;
}

// ── Simple Sliding-Window Rate Limiter ──
export interface RateBucket {
  timestamps: number[];
}

export function checkRateLimit(
  bucket: RateBucket,
  nowMs: number,
  maxEvents: number,
  windowMs: number
): boolean {
  bucket.timestamps = bucket.timestamps.filter((t) => nowMs - t < windowMs);
  if (bucket.timestamps.length >= maxEvents) return false;
  bucket.timestamps.push(nowMs);
  return true;
}

// ── Player & Network State Types ──
export interface PlayerSnapshot {
  scene: SceneId;
  subScene?: string; // home room id, park bench, 2p level index, gym station, cinema scene, pool phase, etc.
  x: number;
  y: number;
  vx?: number;
  vy?: number;
  facing?: number; // -1 or 1
  anim?: string;
  stateTag?: string; // short live action tag: 'lift', 'swim', 'skate', 'dance', 'jump', 'hit', 'eat', 'drive', 'fly', etc.
  angle?: number; // radians for kart / flight / ferris
  hp?: number;
  maxHp?: number;
  heightM?: number; // tower height
  progress?: number; // 0..100 or meters for pool race / tirana / stable
  lap?: number; // kart lap
  seated?: boolean;
  resting?: boolean;
  hop?: number;
  aimX?: number;
  aimY?: number;
  wpn?: number;
  score?: number;
  combo?: number;
  headshots?: number;
  dead?: boolean;
  onDoor?: boolean;
  barking?: boolean;
  cupCol?: string;
  smoking?: boolean;
  herbing?: boolean;
  herbKind?: string;
  herbColor?: string;
  spinning?: boolean;
  vomiting?: boolean;
  crawling?: boolean;
  wobbling?: boolean;
  activity?: string;
  coupleMode?: string;
  outfitId?: string;
  hairColor?: string;
  ts: number;
}

export interface WorldSyncPayload {
  worldId?: string;
  worldName: string;
  inviteCode?: string;
  version?: number;
  clock: WorldClock;
  storage: Record<string, string>;
}

export interface RoomPlayer {
  id: string;
  role: HeroRole;
  name: string;
  connected: boolean;
  snapshot: PlayerSnapshot;
}

export interface ChatMessage {
  id: string;
  fromId: string;
  role: HeroRole;
  name: string;
  text: string;
  kind: 'chat' | 'system' | 'emote' | 'action';
  ts: number;
}

export type InviteStatus = 'pending' | 'accepted' | 'declined' | 'expired';

export interface SceneInvite {
  id: string;
  fromId: string;
  fromRole: HeroRole;
  fromName: string;
  toRole: HeroRole;
  scene: SceneId;
  subScene?: string; // home room id or 2p level
  status: InviteStatus;
  createdAt: number;
  expiresAt: number;
}

export const INVITE_TTL_MS = 30_000;

export function isInviteExpired(invite: SceneInvite, nowMs: number = Date.now()): boolean {
  return invite.status === 'pending' && nowMs >= invite.expiresAt;
}

export interface SharedRangeTarget {
  id: number;
  hp: number;
  maxHp: number;
  downUntil: number; // epoch ms when target pops back up (0 = standing)
}

export interface SharedMinigameState {
  scores: Record<HeroRole, number>;
  state: Record<string, string | number | boolean | null>;
  lastAction: string;
  lastBy: HeroRole | null;
  updatedAt: number;
}

export interface SharedSceneState {
  home: {
    room: string;
    treeOn: boolean;
    discoOn: boolean;
    jacuzziOn: boolean;
    redVibe: boolean;
    tvChannel: number;
    servedFood: string | null;
    bitesLeft: number;
    sleeping: boolean;
    duneCinema: boolean;
    coupleMode: string | null;
    coupleBy: HeroRole | null;
    coupleUntil: number;
    polaroidAt: number;
  };
  park: {
    activeMusic?: boolean;
  };
  cafe: {
    items: Array<{ id: string; item: string; col: string; tableIdx: number; by: HeroRole; ts: number }>;
  };
  coop2p: {
    level: number;
    collectedOrnaments: number[];
    collectedPickups: number[];
    litCheckpoints: number[];
    levers: Record<string, boolean>;
    crates: Record<string, { x: number; y: number }>;
    deadByRole: Record<HeroRole, boolean>;
    restarts: number;
    cleared: boolean;
  };
  range: {
    scores: Record<HeroRole, number>;
    headshots: Record<HeroRole, number>;
    combo: Record<HeroRole, number>;
    targets: Record<string, SharedRangeTarget>;
    match: RangeMatchState;
    coop: RangeCoopWaveState;
    bestScores: { pvp: number; coop: number };
  };
  paint: {
    bgId: PaintBackgroundOption['id'];
    strokes: PaintStroke[];
    match: PaintMatchState | null;
  };
  weather: WeatherState;
  homeDecor: HomeDecorState;
  cooking: {
    session: CookingSessionState | null;
    activeBuffs: ActiveFoodBuff[];
  };
  duoQuests: DuoQuestBoard;
  tournament: TournamentState | null;
  chronicle: ChronicleEntry[];
  arkadia: ArkadiaSharedState;
  minigames: Record<string, SharedMinigameState>;
}

export function createInitialSharedState(): SharedSceneState {
  return {
    home: {
      room: 'yard',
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
      polaroidAt: 0,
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
      cleared: false,
    },
    range: {
      scores: { girl: 0, boy: 0 },
      headshots: { girl: 0, boy: 0 },
      combo: { girl: 0, boy: 0 },
      targets: {},
      match: createInitialRangeMatch(),
      coop: createInitialRangeCoop(),
      bestScores: { pvp: 0, coop: 0 },
    },
    paint: {
      bgId: 'canvas_white',
      strokes: [],
      match: null,
    },
    weather: pickWeatherForClock(1, 540, Date.now()),
    homeDecor: createInitialHomeDecor(),
    cooking: {
      session: null,
      activeBuffs: [],
    },
    duoQuests: createDailyQuestBoard(1),
    tournament: null,
    chronicle: [],
    arkadia: createInitialArkadiaState(),
    minigames: {},
  };
}

export function createInitialSnapshot(scene: SceneId = 'map'): PlayerSnapshot {
  return {
    scene,
    subScene: 'yard',
    x: 420,
    y: 420,
    vx: 0,
    vy: 0,
    facing: 1,
    anim: 'idle',
    ts: Date.now(),
  };
}

export function sanitizeMinigameBag(raw: unknown): Record<string, string | number | boolean | null> {
  const out: Record<string, string | number | boolean | null> = {};
  if (!raw || typeof raw !== 'object') return out;
  const entries = Object.entries(raw as Record<string, unknown>).slice(0, 12);
  for (const [k, v] of entries) {
    const key = sanitizeText(k, 24);
    if (!key) continue;
    if (v === null) out[key] = null;
    else if (typeof v === 'boolean') out[key] = v;
    else if (typeof v === 'number' && Number.isFinite(v)) out[key] = Math.max(-999999, Math.min(9999999, v));
    else if (typeof v === 'string') out[key] = sanitizeText(v, 48);
  }
  return out;
}

// ── Shared Action Payloads (discrete events relayed immediately) ──
export type ActionScope =
  | 'home'
  | 'park'
  | 'cafe'
  | '2p'
  | 'range'
  | 'couple'
  | 'gift'
  | 'minigame'
  | 'decor'
  | 'cooking'
  | 'quests'
  | 'tournament'
  | 'chronicle'
  | 'weather'
  | 'arkadia';

export interface SharedActionPayload {
  scope: ActionScope;
  action: string;
  scene?: SceneId; // required for scope === 'minigame'
  data?: Record<string, unknown>;
}

// ── Client -> Server Messages ──
export type ClientMessage =
  | { type: 'room:join'; roomCode?: string; role: HeroRole; name?: string }
  | { type: 'room:leave' }
  | { type: 'room:swap_role' }
  | { type: 'state:update'; snapshot: Partial<PlayerSnapshot> }
  | { type: 'chat:send'; text: string }
  | { type: 'emote:send'; emoteId: string; emoji: string; label?: string }
  | { type: 'invite:send'; scene: SceneId; subScene?: string }
  | { type: 'invite:respond'; inviteId: string; accept: boolean }
  | { type: 'action:send'; payload: SharedActionPayload }
  | { type: 'world:sync_save'; save: WorldSyncPayload }
  | { type: 'paint:stroke'; stroke: PaintStroke }
  | { type: 'paint:cursor'; x: number; y: number; color: string; size: number; drawing: boolean; tool: string }
  | { type: 'paint:action'; action: 'clear' | 'undo' | 'bg'; bgId?: PaintBackgroundOption['id']; strokeId?: string }
  | {
      type: 'paint:match';
      event: 'start' | 'submit' | 'vote' | 'next_round' | 'end';
      totalRounds?: number;
      roundDurationSec?: number;
      imageDataUrl?: string;
      metrics?: unknown;
      stars?: number;
    }
  | { type: 'follow:partner' }
  | { type: 'clock:sleep'; reason?: 'sleep' | 'nap' }
  | { type: 'ping'; clientTs: number };

// ── Server -> Client Messages ──
export type ServerMessage =
  | {
      type: 'room:welcome';
      roomCode: string;
      selfId: string;
      selfRole: HeroRole;
      selfName: string;
      players: RoomPlayer[];
      messages: ChatMessage[];
      clock: WorldClock;
      shared: SharedSceneState;
      activeInvite: SceneInvite | null;
      activeWorld?: { worldId?: string; worldName: string; inviteCode?: string; version?: number } | null;
    }
  | { type: 'room:players'; players: RoomPlayer[] }
  | { type: 'partner:state'; fromId: string; role: HeroRole; snapshot: PlayerSnapshot }
  | { type: 'chat:message'; message: ChatMessage }
  | { type: 'emote:received'; fromId: string; role: HeroRole; name: string; emoteId: string; emoji: string; label: string; ts: number }
  | { type: 'invite:received'; invite: SceneInvite }
  | { type: 'invite:updated'; invite: SceneInvite }
  | { type: 'scene:summon'; scene: SceneId; subScene?: string; reason: string; byRole: HeroRole }
  | { type: 'action:received'; fromId: string; role: HeroRole; payload: SharedActionPayload; shared: SharedSceneState }
  | { type: 'world:synced'; fromId: string; role: HeroRole; byName: string; save: WorldSyncPayload }
  | { type: 'paint:stroke'; fromId: string; role: HeroRole; stroke: PaintStroke }
  | { type: 'paint:cursor'; fromId: string; role: HeroRole; name: string; x: number; y: number; color: string; size: number; drawing: boolean; tool: string }
  | { type: 'paint:state'; bgId: PaintBackgroundOption['id']; strokes: PaintStroke[]; match: PaintMatchState | null; reason?: string }
  | { type: 'clock:sync'; clock: WorldClock }
  | { type: 'role:updated'; selfRole: HeroRole; players: RoomPlayer[] }
  | { type: 'error'; message: string }
  | { type: 'pong'; clientTs: number; serverTs: number };

export function sanitizeSnapshot(raw: Partial<PlayerSnapshot>, fallback: PlayerSnapshot): PlayerSnapshot {
  const scene = typeof raw.scene === 'string' && isValidScene(raw.scene) ? raw.scene : fallback.scene;
  const subScene = typeof raw.subScene === 'string' ? sanitizeText(raw.subScene, 32) : fallback.subScene;
  return {
    scene,
    subScene,
    x: clampNumber(raw.x, -1000, 12000, fallback.x),
    y: clampNumber(raw.y, -50000, 50000, fallback.y),
    vx: clampNumber(raw.vx, -2000, 2000, 0),
    vy: clampNumber(raw.vy, -2000, 2000, 0),
    facing: raw.facing === -1 ? -1 : 1,
    anim: typeof raw.anim === 'string' ? sanitizeText(raw.anim, 24) : 'idle',
    stateTag: typeof raw.stateTag === 'string' ? sanitizeText(raw.stateTag, 24) : undefined,
    angle: raw.angle !== undefined ? clampNumber(raw.angle, -Math.PI * 4, Math.PI * 4, 0) : undefined,
    hp: raw.hp !== undefined ? clampNumber(raw.hp, 0, 1000, 100) : undefined,
    maxHp: raw.maxHp !== undefined ? clampNumber(raw.maxHp, 1, 1000, 100) : undefined,
    heightM: raw.heightM !== undefined ? Math.floor(clampNumber(raw.heightM, 0, 99999, 0)) : undefined,
    progress: raw.progress !== undefined ? clampNumber(raw.progress, 0, 99999, 0) : undefined,
    lap: raw.lap !== undefined ? Math.floor(clampNumber(raw.lap, 0, 20, 0)) : undefined,
    seated: Boolean(raw.seated),
    resting: Boolean(raw.resting),
    hop: clampNumber(raw.hop, 0, 160, 0),
    aimX: raw.aimX !== undefined ? clampNumber(raw.aimX, 0, 640, 320) : undefined,
    aimY: raw.aimY !== undefined ? clampNumber(raw.aimY, 0, 360, 180) : undefined,
    wpn: raw.wpn !== undefined ? Math.floor(clampNumber(raw.wpn, 0, 20, 0)) : undefined,
    score: raw.score !== undefined ? Math.floor(clampNumber(raw.score, 0, 9999999, 0)) : undefined,
    combo: raw.combo !== undefined ? Math.floor(clampNumber(raw.combo, 0, 999, 0)) : undefined,
    headshots: raw.headshots !== undefined ? Math.floor(clampNumber(raw.headshots, 0, 99999, 0)) : undefined,
    dead: Boolean(raw.dead),
    onDoor: Boolean(raw.onDoor),
    barking: Boolean(raw.barking),
    cupCol: typeof raw.cupCol === 'string' ? sanitizeText(raw.cupCol, 24) : undefined,
    smoking: Boolean(raw.smoking),
    herbing: Boolean(raw.herbing),
    herbKind: typeof raw.herbKind === 'string' ? sanitizeText(raw.herbKind, 18) : undefined,
    herbColor: typeof raw.herbColor === 'string' ? sanitizeText(raw.herbColor, 20) : undefined,
    spinning: Boolean(raw.spinning),
    vomiting: Boolean(raw.vomiting),
    crawling: Boolean(raw.crawling),
    wobbling: Boolean(raw.wobbling),
    activity: typeof raw.activity === 'string' ? sanitizeText(raw.activity, 24) : undefined,
    coupleMode: typeof raw.coupleMode === 'string' ? sanitizeText(raw.coupleMode, 24) : undefined,
    outfitId: typeof raw.outfitId === 'string' ? sanitizeText(raw.outfitId, 32) : undefined,
    hairColor: typeof raw.hairColor === 'string' ? sanitizeText(raw.hairColor, 24) : undefined,
    ts: Date.now(),
  };
}

export function resolveOnlineHeroRole(
  online: boolean,
  selfRole: HeroRole,
  requestedRole: HeroRole
): { role: HeroRole; shouldRequestSwap: boolean } {
  if (!online) return { role: requestedRole, shouldRequestSwap: false };
  if (requestedRole === selfRole) return { role: selfRole, shouldRequestSwap: false };
  return { role: selfRole, shouldRequestSwap: true };
}
