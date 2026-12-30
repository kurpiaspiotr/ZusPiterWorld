/**
 * Pure conversion & validation utilities for Shared 2-Player Cloud World Saves.
 * Strictly synchronized with firebase-blueprint.json constraints and native Firestore Map storage.
 */
import { clampNumber, normalizeRoomCode, sanitizeText, type HeroRole, type SharedSceneState, type WorldClock } from './mpLogic.ts';

export const WORLD_NAME_MAX_LEN = 60;
export const WORLD_SAVED_BY_MAX_LEN = 40;
export const WORLD_CODE_REGEX = /^[A-Z0-9]{6,10}$/;
export const WORLD_ID_REGEX = /^[a-zA-Z0-9_\-]{4,64}$/;

const WORLD_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export type FirestoreValue =
  | string
  | number
  | boolean
  | null
  | FirestoreValue[]
  | { [key: string]: FirestoreValue };

export interface RawGameWorldExport {
  coins: number;
  stars: number;
  loveLevel: number;
  day: number;
  mins: number;
  storage: Record<string, string>; // raw arrakis_* localStorage entries
}

export interface SharedWorldStateMap {
  clock: { day: number; mins: number };
  storage: Record<string, FirestoreValue>;
  roomShared?: Record<string, FirestoreValue>;
}

export interface SharedWorldRecord {
  worldId: string;
  name: string;
  inviteCode: string;
  roomCode: string;
  ownerId: string;
  partnerId: string;
  memberIds: string[];
  day: number;
  mins: number;
  coins: number;
  stars: number;
  loveLevel: number;
  lastSavedBy: string;
  lastSavedRole: HeroRole;
  version: number;
  state: SharedWorldStateMap;
  updatedAtMs?: number;
}

export function generateWorldInviteCode(length: number = 8): string {
  let out = '';
  for (let i = 0; i < length; i++) {
    out += WORLD_CODE_ALPHABET[Math.floor(Math.random() * WORLD_CODE_ALPHABET.length)];
  }
  return out;
}

export function generateWorldId(): string {
  const rand = Math.random().toString(36).slice(2, 10);
  const ts = Date.now().toString(36);
  return `w_${ts}_${rand}`.replace(/[^a-zA-Z0-9_\-]/g, '').slice(0, 48);
}

export function normalizeWorldInviteCode(raw: string): string {
  return String(raw || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 10);
}

export function isValidWorldInviteCode(code: string): boolean {
  return WORLD_CODE_REGEX.test(code);
}

export function sanitizeWorldName(raw: string): string {
  const clean = sanitizeText(raw, WORLD_NAME_MAX_LEN);
  return clean.length >= 1 ? clean : 'Świat Zusa i Pitera';
}

export function sanitizeSavedBy(raw: string, role: HeroRole): string {
  const clean = sanitizeText(raw, WORLD_SAVED_BY_MAX_LEN);
  return clean.length >= 1 ? clean : role === 'girl' ? 'Zus' : 'Piter';
}

/**
 * Recursively strips undefined, NaN, Infinity, nested arrays (unsupported directly by Firestore),
 * and enforces safe volumetric bounds so Firestore writes always succeed cleanly.
 */
export function toFirestoreSafeValue(val: unknown, depth: number = 0): FirestoreValue {
  if (depth > 8) return null;
  if (val === null || val === undefined) return null;
  if (typeof val === 'boolean') return val;
  if (typeof val === 'number') return Number.isFinite(val) ? val : 0;
  if (typeof val === 'string') return val.slice(0, 2000);
  if (Array.isArray(val)) {
    return val.slice(0, 120).map((item) => {
      if (Array.isArray(item)) {
        // Firestore forbids directly nested arrays; wrap inner arrays as an indexed map
        const wrapped: Record<string, FirestoreValue> = { __arr: true };
        item.slice(0, 40).forEach((sub, idx) => {
          wrapped[String(idx)] = toFirestoreSafeValue(sub, depth + 1);
        });
        return wrapped;
      }
      return toFirestoreSafeValue(item, depth + 1);
    });
  }
  if (typeof val === 'object') {
    const out: Record<string, FirestoreValue> = {};
    const entries = Object.entries(val as Record<string, unknown>).slice(0, 80);
    for (const [k, v] of entries) {
      if (!k || k.length > 80 || v === undefined) continue;
      out[k] = toFirestoreSafeValue(v, depth + 1);
    }
    return out;
  }
  return null;
}

/**
 * Restores any wrapped inner arrays produced by toFirestoreSafeValue.
 */
export function unwrapFirestoreValue(val: FirestoreValue): unknown {
  if (val === null || typeof val !== 'object') return val;
  if (Array.isArray(val)) return val.map(unwrapFirestoreValue);
  const obj = val as Record<string, FirestoreValue>;
  if (obj.__arr === true) {
    const arr: unknown[] = [];
    for (const [k, v] of Object.entries(obj)) {
      if (k === '__arr') continue;
      const idx = Number(k);
      if (Number.isInteger(idx) && idx >= 0) arr[idx] = unwrapFirestoreValue(v);
    }
    return arr;
  }
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    out[k] = unwrapFirestoreValue(v);
  }
  return out;
}

/**
 * Converts raw `arrakis_*` localStorage entries into a native Firestore Map
 * (parsed JSON objects/arrays/primitives, NO JSON-stringified blobs).
 */
export function encodeStorageToNativeMap(rawStorage: Record<string, string>): Record<string, FirestoreValue> {
  const out: Record<string, FirestoreValue> = {};
  const entries = Object.entries(rawStorage || {});
  let count = 0;
  for (const [k, rawVal] of entries) {
    if (!k.startsWith('arrakis_') || k === 'arrakis_save_slots_v1' || k === 'arrakis_perf_v1') continue;
    if (count >= 35) break;
    if (typeof rawVal !== 'string') continue;
    let parsed: unknown = rawVal;
    const trimmed = rawVal.trim();
    if (
      (trimmed.startsWith('{') && trimmed.endsWith('}')) ||
      (trimmed.startsWith('[') && trimmed.endsWith(']')) ||
      trimmed === 'true' ||
      trimmed === 'false'
    ) {
      try {
        parsed = JSON.parse(trimmed);
      } catch {
        parsed = rawVal;
      }
    }
    out[k] = toFirestoreSafeValue(parsed, 0);
    count += 1;
  }
  return out;
}

/**
 * Restores a native Firestore storage Map back into stringified `arrakis_*` localStorage entries.
 */
export function decodeNativeMapToStorage(storageMap: Record<string, FirestoreValue> | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!storageMap || typeof storageMap !== 'object') return out;
  for (const [k, val] of Object.entries(storageMap)) {
    if (!k.startsWith('arrakis_') || k === 'arrakis_save_slots_v1') continue;
    const unwrapped = unwrapFirestoreValue(val);
    if (typeof unwrapped === 'string') {
      out[k] = unwrapped;
    } else {
      out[k] = JSON.stringify(unwrapped);
    }
  }
  return out;
}

export function buildSharedWorldStateMap(
  exported: RawGameWorldExport,
  clock: WorldClock,
  roomShared?: SharedSceneState | null
): SharedWorldStateMap {
  const safeClock = {
    day: Math.max(1, Math.floor(clampNumber(clock.day ?? exported.day, 1, 999999, 1))),
    mins: clampNumber(clock.mins ?? exported.mins, 0, 1440, 540),
  };
  const stateMap: SharedWorldStateMap = {
    clock: safeClock,
    storage: encodeStorageToNativeMap(exported.storage),
  };
  if (roomShared) {
    stateMap.roomShared = toFirestoreSafeValue(
      {
        home: roomShared.home,
        cafe: roomShared.cafe,
        coop2p: { level: roomShared.coop2p.level },
        arkadia: roomShared.minigames?.arkadia?.state || {},
        homeDecor: roomShared.homeDecor,
        duoQuests: roomShared.duoQuests,
        chronicle: roomShared.chronicle,
        rangeBest: roomShared.range?.bestScores || { pvp: 0, coop: 0 },
      },
      0
    ) as Record<string, FirestoreValue>;
  }
  return stateMap;
}

export function sanitizeWorldSummaryFields(
  exported: RawGameWorldExport,
  clock: WorldClock,
  roomCode: string | null,
  worldName: string,
  savedBy: string,
  savedRole: HeroRole
) {
  return {
    name: sanitizeWorldName(worldName),
    roomCode: roomCode ? normalizeRoomCode(roomCode) : '',
    day: Math.max(1, Math.floor(clampNumber(clock.day ?? exported.day, 1, 999999, 1))),
    mins: Math.round(clampNumber(clock.mins ?? exported.mins, 0, 1440, 540)),
    coins: Math.max(0, Math.floor(clampNumber(exported.coins, 0, 99999999, 0))),
    stars: Math.max(0, Math.floor(clampNumber(exported.stars, 0, 99999999, 0))),
    loveLevel: Math.max(1, Math.floor(clampNumber(exported.loveLevel, 1, 100, 1))),
    lastSavedBy: sanitizeSavedBy(savedBy, savedRole),
    lastSavedRole: savedRole,
  };
}
