import 'dotenv/config';
import express from 'express';
import http from 'http';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { WebSocketServer, WebSocket } from 'ws';
import { GoogleGenAI } from '@google/genai';
import {
  INVITE_TTL_MS,
  SCENE_CATALOG,
  advanceClock,
  checkRateLimit,
  clampNumber,
  computeNapTargetClock,
  computeSleepTargetClock,
  createInitialClock,
  createInitialSharedState,
  createInitialSnapshot,
  formatClock,
  generateRoomCode,
  getPartnerRole,
  getRoleDisplayName,
  isInviteExpired,
  isValidRoomCode,
  isValidScene,
  normalizeRoomCode,
  sanitizeChatMessage,
  sanitizeMinigameBag,
  sanitizePlayerName,
  sanitizeSnapshot,
  sanitizeText,
  type ChatMessage,
  type ClientMessage,
  type HeroRole,
  type RateBucket,
  type RoomPlayer,
  type SceneInvite,
  type ServerMessage,
  type SharedActionPayload,
  type SharedSceneState,
  type WorldClock,
  type WorldSyncPayload,
} from './src/shared/mpLogic.ts';
import { applyArkadiaAction } from './src/shared/arkadiaLogic.ts';
import {
  PAINT_BACKGROUNDS,
  PAINT_CANVAS_H,
  PAINT_CANVAS_W,
  advancePaintMatchAfterJudging,
  createPaintMatch,
  getThemeById,
  isValidHexColor,
  sanitizePaintStroke,
  type PaintBackgroundOption,
  type PaintMetrics,
} from './src/shared/paintLogic.ts';
import {
  advanceRangeToNextRound,
  applyRangeRoundScore,
  beginRangeRound,
  createInitialRangeMatch,
  finalizeRangeRound,
  startRangeMatch,
} from './src/shared/rangeLogic.ts';
import {
  COOKING_RECIPES,
  DECOR_CATALOG,
  WEATHER_DEFS,
  applyRangeCoopHit,
  applyRangeCoopLeak,
  createChronicleEntry,
  createCookingSession,
  createDailyQuestBoard,
  createInitialRangeCoop,
  createTournament,
  evaluateCookingResult,
  incrementDuoQuest,
  pickWeatherForClock,
  recordTournamentStage,
  startRangeCoopWave,
  type WeatherKind,
} from './src/shared/ecosystemLogic.ts';
import {
  buildVisionSystemInstruction,
  sanitizeVisionContext,
  sanitizeVisionHistory,
  sanitizeVisionQuestion,
} from './src/shared/visionElf.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const isProd = process.env.NODE_ENV === 'production';

// Shared server-side Gemini client (API key stays strictly on the server)
let _geminiClient: GoogleGenAI | null = null;
let _geminiKeyUsed: string | undefined;
function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;
  if (!_geminiClient || _geminiKeyUsed !== apiKey) {
    _geminiClient = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
    _geminiKeyUsed = apiKey;
  }
  return _geminiClient;
}
const visionRateBuckets = new Map<string, RateBucket>();

interface ConnectedClient {
  id: string;
  ws: WebSocket;
  roomCode: string | null;
  role: HeroRole;
  name: string;
  chatBucket: RateBucket;
  inviteBucket: RateBucket;
  stateBucket: RateBucket;
}

interface RoomState {
  code: string;
  players: Map<string, RoomPlayer>;
  clients: Map<string, ConnectedClient>;
  messages: ChatMessage[];
  clock: WorldClock;
  shared: SharedSceneState;
  activeInvite: SceneInvite | null;
  activeWorld: { worldId?: string; worldName: string; inviteCode?: string; version?: number } | null;
  createdAt: number;
  lastActivityAt: number;
}

const rooms = new Map<string, RoomState>();

function randomId(prefix: string): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 10)}`;
}

function sendJson(ws: WebSocket, msg: ServerMessage): void {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(msg));
  }
}

function broadcast(room: RoomState, msg: ServerMessage, excludeId?: string): void {
  const payload = JSON.stringify(msg);
  for (const [cid, client] of room.clients.entries()) {
    if (excludeId && cid === excludeId) continue;
    if (client.ws.readyState === WebSocket.OPEN) {
      client.ws.send(payload);
    }
  }
}

function getOrCreateRoom(rawCode?: string): RoomState {
  let code = rawCode ? normalizeRoomCode(rawCode) : '';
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
  const room: RoomState = {
    code,
    players: new Map(),
    clients: new Map(),
    messages: [],
    clock: createInitialClock(Date.now()),
    shared: createInitialSharedState(),
    activeInvite: null,
    activeWorld: null,
    createdAt: Date.now(),
    lastActivityAt: Date.now(),
  };
  rooms.set(code, room);
  return room;
}

function tickRoomClock(room: RoomState, nowMs: number = Date.now()): void {
  const elapsedSec = (nowMs - room.clock.updatedAt) / 1000;
  if (elapsedSec > 0.05) {
    room.clock = advanceClock(room.clock, elapsedSec, nowMs);
  }
}

function appendSystemMessage(room: RoomState, text: string): ChatMessage {
  const msg: ChatMessage = {
    id: randomId('sys'),
    fromId: 'system',
    role: 'girl',
    name: 'System',
    text: sanitizeChatMessage(text),
    kind: 'system',
    ts: Date.now(),
  };
  room.messages.push(msg);
  if (room.messages.length > 80) room.messages.splice(0, room.messages.length - 80);
  broadcast(room, { type: 'chat:message', message: msg });
  return msg;
}

function roomPlayersList(room: RoomState): RoomPlayer[] {
  return Array.from(room.players.values());
}

function leaveCurrentRoom(client: ConnectedClient): void {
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
    applyArkadiaAction(room.shared.arkadia, player.role, 'leave', {}, Date.now());
    appendSystemMessage(room, `${player.name} (${getRoleDisplayName(player.role)}) wyszedł(-a) z pokoju.`);
  }
  broadcast(room, { type: 'room:players', players: roomPlayersList(room) });

  if (room.clients.size === 0) {
    // Keep room alive for 10 min via periodic cleanup so refresh/reconnect keeps clock & shared state
    room.lastActivityAt = Date.now();
  }
}

function applySharedAction(room: RoomState, role: HeroRole, payload: SharedActionPayload): void {
  const data = payload.data && typeof payload.data === 'object' ? payload.data : {};
  const now = Date.now();

  if (payload.scope === 'home') {
    const h = room.shared.home;
    switch (payload.action) {
      case 'room':
        if (typeof data.room === 'string') h.room = sanitizeText(data.room, 24);
        break;
      case 'toggle': {
        const key = String(data.key || data.actId || '');
        const hasVal = data.value !== undefined;
        if (key === 'treeOn' || key === 'tree') h.treeOn = hasVal ? Boolean(data.value) : !h.treeOn;
        if (key === 'discoOn' || key === 'music' || key === 'dj') h.discoOn = hasVal ? Boolean(data.value) : !h.discoOn;
        if (key === 'jacuzziOn' || key === 'jacuzzi') h.jacuzziOn = hasVal ? Boolean(data.value) : !h.jacuzziOn;
        if (key === 'redVibe' || key === 'vibe' || key === 'rgb') h.redVibe = hasVal ? Boolean(data.value) : !h.redVibe;
        if (key === 'sleeping' || key === 'sleep') h.sleeping = hasVal ? Boolean(data.value) : !h.sleeping;
        if (key === 'duneCinema' || key === 'dune_cinema') h.duneCinema = hasVal ? Boolean(data.value) : !h.duneCinema;
        if (key === 'tvChannel' || key === 'tv') h.tvChannel = hasVal ? Math.floor(clampNumber(data.value, 0, 10, 0)) : ((h.tvChannel + 1) % 6);
        break;
      }
      case 'food':
        h.servedFood = typeof data.food === 'string' ? sanitizeText(data.food, 32) : null;
        h.bitesLeft = Math.floor(clampNumber(data.bitesLeft, 0, 12, 4));
        break;
      case 'bite':
        h.bitesLeft = Math.max(0, h.bitesLeft - 1);
        if (h.bitesLeft <= 0) h.servedFood = null;
        break;
      case 'couple':
        h.coupleMode = typeof data.mode === 'string' ? sanitizeText(data.mode, 24) : null;
        h.coupleBy = role;
        h.coupleUntil = now + 4500;
        break;
      case 'polaroid':
        h.polaroidAt = now;
        break;
      case 'garden':
        if (!room.shared.minigames.home) {
          room.shared.minigames.home = { scores: { girl: 0, boy: 0 }, state: {}, lastAction: '', lastBy: null, updatedAt: now };
        }
        if (typeof data.gardenJson === 'string' && data.gardenJson.length <= 4096) {
          room.shared.minigames.home.state.gardenJson = data.gardenJson;
        }
        room.shared.minigames.home.lastAction = 'garden';
        room.shared.minigames.home.lastBy = role;
        room.shared.minigames.home.updatedAt = now;
        break;
      case 'decor':
        if (!room.shared.minigames.home) {
          room.shared.minigames.home = { scores: { girl: 0, boy: 0 }, state: {}, lastAction: '', lastBy: null, updatedAt: now };
        }
        if (typeof data.decorJson === 'string' && data.decorJson.length <= 2048) {
          room.shared.minigames.home.state.decorJson = data.decorJson;
        }
        room.shared.minigames.home.lastAction = 'decor';
        room.shared.minigames.home.lastBy = role;
        room.shared.minigames.home.updatedAt = now;
        break;
      default:
        break;
    }
  } else if (payload.scope === 'cafe') {
    if (payload.action === 'order') {
      const item = sanitizeText(String(data.item || 'Kawa'), 24);
      const col = sanitizeText(String(data.col || '#f59e0b'), 16);
      const tableIdx = Math.floor(clampNumber(data.tableIdx, 0, 3, 0));
      room.shared.cafe.items.push({
        id: randomId('cafe'),
        item,
        col,
        tableIdx,
        by: role,
        ts: now,
      });
      if (room.shared.cafe.items.length > 8) room.shared.cafe.items.shift();
    } else if (payload.action === 'clear') {
      room.shared.cafe.items = [];
    }
  } else if (payload.scope === '2p') {
    const c = room.shared.coop2p;
    if (payload.action === 'level') {
      const lvl = Math.floor(clampNumber(data.level, 0, 30, 0));
      c.level = lvl;
      c.collectedOrnaments = [];
      c.collectedPickups = [];
      c.litCheckpoints = [];
      c.levers = {};
      c.crates = {};
      c.deadByRole = { girl: false, boy: false };
      c.cleared = false;
    } else if (payload.action === 'ornament') {
      const idx = Math.floor(clampNumber(data.idx, 0, 200, -1));
      if (idx >= 0 && !c.collectedOrnaments.includes(idx)) c.collectedOrnaments.push(idx);
    } else if (payload.action === 'pickup') {
      const idx = Math.floor(clampNumber(data.idx, 0, 200, -1));
      if (idx >= 0 && !c.collectedPickups.includes(idx)) c.collectedPickups.push(idx);
    } else if (payload.action === 'checkpoint') {
      const idx = Math.floor(clampNumber(data.idx, 0, 100, -1));
      if (idx >= 0 && !c.litCheckpoints.includes(idx)) c.litCheckpoints.push(idx);
    } else if (payload.action === 'lever') {
      const idx = String(Math.floor(clampNumber(data.idx, 0, 50, 0)));
      c.levers[idx] = Boolean(data.on);
    } else if (payload.action === 'crate') {
      const idx = String(Math.floor(clampNumber(data.idx, 0, 50, 0)));
      c.crates[idx] = {
        x: clampNumber(data.x, 0, 3200, 0),
        y: clampNumber(data.y, 0, 1000, 0),
      };
    } else if (payload.action === 'dead') {
      c.deadByRole[role] = true;
    } else if (payload.action === 'respawn') {
      c.deadByRole[role] = false;
    } else if (payload.action === 'restart') {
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
    } else if (payload.action === 'clear') {
      c.cleared = true;
    }
  } else if (payload.scope === 'range') {
    const r = room.shared.range;
    if (payload.action === 'score') {
      r.scores[role] = Math.floor(clampNumber(data.score, 0, 9999999, r.scores[role]));
      if (data.headshots !== undefined) {
        r.headshots[role] = Math.floor(clampNumber(data.headshots, 0, 99999, r.headshots[role]));
      }
      if (data.combo !== undefined) {
        r.combo[role] = Math.floor(clampNumber(data.combo, 0, 999, r.combo[role]));
      }
    } else if (payload.action === 'target_hit') {
      const tid = String(Math.floor(clampNumber(data.targetId, 0, 30, -1)));
      if (tid !== '-1') {
        const maxHp = Math.floor(clampNumber(data.maxHp, 1, 200, 5));
        const hp = Math.floor(clampNumber(data.hp, 0, maxHp, maxHp));
        const downMs = clampNumber(data.downT, 0, 10, 0) * 1000;
        r.targets[tid] = {
          id: Number(tid),
          hp,
          maxHp,
          downUntil: downMs > 0 ? now + downMs : 0,
        };
      }
    } else if (payload.action === 'clear_decals') {
      r.targets = {};
    } else if (payload.action === 'reset') {
      r.scores = { girl: 0, boy: 0 };
      r.headshots = { girl: 0, boy: 0 };
      r.combo = { girl: 0, boy: 0 };
      r.targets = {};
    } else if (payload.action === 'match_start') {
      const totalRounds = Math.floor(clampNumber(data.totalRounds, 1, 3, 3));
      r.scores = { girl: 0, boy: 0 };
      r.headshots = { girl: 0, boy: 0 };
      r.combo = { girl: 0, boy: 0 };
      r.targets = {};
      r.match = startRangeMatch(now, totalRounds);
      appendSystemMessage(room, `🎯 ${getRoleDisplayName(role)} rozpoczął(-ęła) mecz na Strzelnicy (${totalRounds} rundy)!`);
    } else if (payload.action === 'match_stop') {
      r.match = createInitialRangeMatch();
    } else if (payload.action === 'round_next') {
      if (r.match.active && r.match.phase === 'round_end') {
        r.match = advanceRangeToNextRound(r.match, now);
      }
    } else if (payload.action === 'round_hit') {
      const pts = clampNumber(data.points, 0, 5000, 0);
      const isHead = Boolean(data.isHeadshot);
      r.match = applyRangeRoundScore(r.match, role, pts, isHead);
      r.scores[role] = r.match.totalScores[role];
      if (isHead) r.headshots[role] += 1;
      const topPvp = Math.max(r.match.totalScores.girl, r.match.totalScores.boy);
      if (topPvp > r.bestScores.pvp) r.bestScores.pvp = topPvp;
    } else if (payload.action === 'coop_start') {
      r.match = createInitialRangeMatch();
      r.coop = startRangeCoopWave(1, 0, 5, 0);
      appendSystemMessage(room, `🛡️ ${getRoleDisplayName(role)} uruchomił(-a) Strzelnicę Co-op (Obrona przed Falami)!`);
    } else if (payload.action === 'coop_hit') {
      const pts = clampNumber(data.points, 0, 5000, 100);
      const res = applyRangeCoopHit(r.coop, role, pts, now);
      r.coop = res.next;
      if (r.coop.teamScore > r.bestScores.coop) r.bestScores.coop = r.coop.teamScore;
      if (res.waveCleared && r.coop.phase === 'wave' && r.coop.wave < r.coop.maxWaves) {
        r.coop = startRangeCoopWave(r.coop.wave + 1, r.coop.teamScore, r.coop.hearts, r.coop.duoCombos);
      } else if (r.coop.phase === 'victory') {
        appendSystemMessage(room, `🏆 Zwycięstwo na Strzelnicy Co-op! Wynik drużyny: ${r.coop.teamScore} pkt!`);
      }
    } else if (payload.action === 'coop_leak') {
      r.coop = applyRangeCoopLeak(r.coop);
      if (r.coop.phase === 'defeat') {
        appendSystemMessage(room, `💥 Koniec fal na Strzelnicy Co-op (Fala ${r.coop.wave}, ${r.coop.teamScore} pkt).`);
      }
    } else if (payload.action === 'coop_stop') {
      r.coop = createInitialRangeCoop();
    }
  } else if (payload.scope === 'decor') {
    const hd = room.shared.homeDecor;
    if (payload.action === 'buy') {
      const itemId = sanitizeText(String(data.itemId || ''), 32);
      if (DECOR_CATALOG.some((d) => d.id === itemId) && !hd.ownedIds.includes(itemId)) {
        hd.ownedIds.push(itemId);
      }
    } else if (payload.action === 'place') {
      const itemId = sanitizeText(String(data.itemId || ''), 32);
      const roomId = sanitizeText(String(data.room || 'living'), 20);
      if (DECOR_CATALOG.some((d) => d.id === itemId) && hd.placed.length < 28) {
        hd.placed.push({
          uid: sanitizeText(String(data.uid || randomId('dec')), 32),
          itemId,
          room: roomId,
          x: clampNumber(data.x, 40, 600, 320),
          y: clampNumber(data.y, 130, 315, 225),
          flipped: Boolean(data.flipped),
        });
      }
    } else if (payload.action === 'move') {
      const uid = sanitizeText(String(data.uid || ''), 32);
      const found = hd.placed.find((p) => p.uid === uid);
      if (found) {
        found.x = clampNumber(data.x, 40, 600, found.x);
        found.y = clampNumber(data.y, 130, 315, found.y);
      }
    } else if (payload.action === 'flip') {
      const uid = sanitizeText(String(data.uid || ''), 32);
      const found = hd.placed.find((p) => p.uid === uid);
      if (found) found.flipped = !found.flipped;
    } else if (payload.action === 'remove') {
      const uid = sanitizeText(String(data.uid || ''), 32);
      hd.placed = hd.placed.filter((p) => p.uid !== uid);
    } else if (payload.action === 'hang_art') {
      const slotId = String(data.slotId || 'living_center');
      if (['living_left', 'living_center', 'living_right', 'bedroom_main'].includes(slotId)) {
        const img = typeof data.imageDataUrl === 'string' && data.imageDataUrl.startsWith('data:image/')
          ? data.imageDataUrl.slice(0, 140_000)
          : '';
        if (img) {
          hd.wallArt = hd.wallArt.filter((w) => w.slotId !== slotId);
          hd.wallArt.push({
            slotId: slotId as 'living_left' | 'living_center' | 'living_right' | 'bedroom_main',
            paintingId: sanitizeText(String(data.paintingId || randomId('art')), 40),
            title: sanitizeText(String(data.title || 'Obraz'), 48),
            authorName: sanitizeText(String(data.authorName || getRoleDisplayName(role)), 24),
            imageDataUrl: img,
            frameStyle: data.frameStyle === 'obsidian' || data.frameStyle === 'oak' ? data.frameStyle : 'gold',
            hungAt: now,
            room: typeof data.room === 'string' ? sanitizeText(data.room, 24) : undefined,
            x: typeof data.x === 'number' && Number.isFinite(data.x) ? Math.max(38, Math.min(602, Math.round(data.x))) : undefined,
            y: typeof data.y === 'number' && Number.isFinite(data.y) ? Math.max(46, Math.min(198, Math.round(data.y))) : undefined,
          });
          appendSystemMessage(room, `🖼️ ${getRoleDisplayName(role)} powiesił(-a) obraz „${sanitizeText(String(data.title || 'Dzieło'), 40)}” na ścianie Domu!`);
        }
      }
    } else if (payload.action === 'move_art') {
      const slotId = String(data.slotId || '');
      const target = hd.wallArt.find((w) => w.slotId === slotId);
      if (target) {
        if (typeof data.x === 'number' && Number.isFinite(data.x)) target.x = Math.max(38, Math.min(602, Math.round(data.x)));
        if (typeof data.y === 'number' && Number.isFinite(data.y)) target.y = Math.max(46, Math.min(198, Math.round(data.y)));
        if (typeof data.room === 'string' && data.room.trim()) target.room = sanitizeText(data.room.trim(), 24);
        if (data.frameStyle === 'obsidian' || data.frameStyle === 'oak' || data.frameStyle === 'gold') target.frameStyle = data.frameStyle;
      }
    } else if (payload.action === 'remove_art') {
      const slotId = String(data.slotId || '');
      hd.wallArt = hd.wallArt.filter((w) => w.slotId !== slotId);
    }
  } else if (payload.scope === 'cooking') {
    const ck = room.shared.cooking;
    if (payload.action === 'start') {
      const recipeId = sanitizeText(String(data.recipeId || ''), 36);
      ck.session = createCookingSession(recipeId, role, now);
      const rec = COOKING_RECIPES.find((r) => r.id === ck.session!.recipeId);
      appendSystemMessage(room, `🍳 ${getRoleDisplayName(role)} zaczyna gotować w Kuchni 2P: ${rec ? rec.name : recipeId}!`);
    } else if (payload.action === 'chop' && ck.session && ck.session.phase === 'cooking') {
      ck.session.chopsDone = Math.min(ck.session.chopsTarget, ck.session.chopsDone + 1);
    } else if (payload.action === 'heat' && ck.session && ck.session.phase === 'cooking') {
      ck.session.heatLevel = clampNumber(data.heatLevel, 0, 100, ck.session.heatLevel);
      const inZone = ck.session.heatLevel >= 40 && ck.session.heatLevel <= 74;
      ck.session.heatQualitySum += inZone ? 1 : 0.35;
      ck.session.heatTicks += 1;
    } else if (payload.action === 'spice' && ck.session && ck.session.phase === 'cooking') {
      if (!ck.session.spiceAddedBy.includes(role)) ck.session.spiceAddedBy.push(role);
    } else if (payload.action === 'finish' && ck.session) {
      const evalRes = evaluateCookingResult(ck.session);
      ck.session.phase = 'done';
      ck.session.finalQuality = evalRes.quality;
      ck.session.starsEarned = evalRes.stars;
      const rec = COOKING_RECIPES.find((r) => r.id === ck.session!.recipeId);
      if (rec) {
        const buffId = `buff_${rec.buffKind}`;
        ck.activeBuffs = ck.activeBuffs
          .filter((b) => b.expiresAt > now && b.kind !== rec.buffKind)
          .concat({
            id: buffId,
            recipeId: rec.id,
            name: rec.name,
            emoji: rec.emoji,
            kind: rec.buffKind,
            label: rec.buffLabel,
            expiresAt: now + rec.buffDurationSec * 1000,
          });
        room.shared.duoQuests = incrementDuoQuest(room.shared.duoQuests, 'cook_together', 1);
        room.shared.chronicle = [
          createChronicleEntry({
            day: room.clock.day,
            title: `Kuchnia 2P: ${rec.name}`,
            desc: `Ugotowano na ${evalRes.stars}★ (${evalRes.quality}%)${evalRes.duoBonus ? ' z bonusem pary!' : ''}`,
            category: 'cooking',
            emoji: rec.emoji,
          }, now),
          ...room.shared.chronicle,
        ].slice(0, 30);
      }
    } else if (payload.action === 'cancel') {
      ck.session = null;
    }
  } else if (payload.scope === 'quests') {
    if (payload.action === 'progress') {
      const qid = sanitizeText(String(data.questId || ''), 32);
      const amt = clampNumber(data.amount, 1, 5000, 1);
      room.shared.duoQuests = incrementDuoQuest(room.shared.duoQuests, qid, amt);
    } else if (payload.action === 'claim') {
      const qid = sanitizeText(String(data.questId || ''), 32);
      if (!room.shared.duoQuests.claimed[qid]) {
        room.shared.duoQuests.claimed[qid] = true;
        if (typeof data.unlockDecorId === 'string' && !room.shared.homeDecor.ownedIds.includes(data.unlockDecorId)) {
          room.shared.homeDecor.ownedIds.push(sanitizeText(data.unlockDecorId, 32));
        }
        appendSystemMessage(room, `🏅 Odebrano nagrodę za wspólny Kontrakt Dnia!`);
      }
    }
  } else if (payload.scope === 'tournament') {
    if (payload.action === 'start') {
      const count = data.stageCount === 5 ? 5 : 3;
      room.shared.tournament = createTournament(count, now);
      appendSystemMessage(room, `🏆 ${getRoleDisplayName(role)} rozpoczął(-ęła) Grand Prix Par (${count} konkurencje)!`);
    } else if (payload.action === 'stage_result' && room.shared.tournament) {
      const g = clampNumber(data.girlPts, 0, 99999, 0);
      const b = clampNumber(data.boyPts, 0, 99999, 0);
      room.shared.tournament = recordTournamentStage(room.shared.tournament, g, b);
      if (room.shared.tournament.phase === 'finished') {
        const trophyId = room.shared.tournament.trophyId;
        if (!room.shared.homeDecor.trophies.includes(trophyId)) {
          room.shared.homeDecor.trophies.push(trophyId);
          room.shared.homeDecor.ownedIds.push(trophyId);
        }
        const winTxt = room.shared.tournament.winner === 'girl' ? 'Zus' : room.shared.tournament.winner === 'boy' ? 'Piter' : 'Remis';
        room.shared.chronicle = [
          createChronicleEntry({
            day: room.clock.day,
            title: `Grand Prix Par — ${winTxt}`,
            desc: `Wynik końcowy: Zus ${room.shared.tournament.scores.girl} : ${room.shared.tournament.scores.boy} Piter`,
            category: 'tournament',
            emoji: '🏆',
          }, now),
          ...room.shared.chronicle,
        ].slice(0, 30);
        appendSystemMessage(room, `👑 Koniec Grand Prix Par! Puchar trafił do Domu (${winTxt})!`);
      }
    } else if (payload.action === 'end') {
      room.shared.tournament = null;
    }
  } else if (payload.scope === 'chronicle') {
    if (payload.action === 'add') {
      const cat = String(data.category || 'love');
      const validCat = ['art', 'cooking', 'range', 'tournament', 'love', 'pet'].includes(cat)
        ? (cat as 'art' | 'cooking' | 'range' | 'tournament' | 'love' | 'pet')
        : 'love';
      const img = typeof data.imageDataUrl === 'string' && data.imageDataUrl.startsWith('data:image/')
        ? data.imageDataUrl.slice(0, 120_000)
        : undefined;
      room.shared.chronicle = [
        createChronicleEntry({
          day: room.clock.day,
          title: sanitizeText(String(data.title || 'Wspomnienie'), 56),
          desc: sanitizeText(String(data.desc || ''), 140),
          category: validCat,
          emoji: sanitizeText(String(data.emoji || '✨'), 8),
          imageDataUrl: img,
        }, now),
        ...room.shared.chronicle,
      ].slice(0, 30);
    }
  } else if (payload.scope === 'weather') {
    if (payload.action === 'cycle') {
      const order: WeatherKind[] = ['sunny', 'rain', 'snow', 'golden_hour'];
      const curIdx = order.indexOf(room.shared.weather.kind);
      const nextKind = order[(curIdx + 1) % order.length];
      room.shared.weather = { ...WEATHER_DEFS[nextKind], changedAt: now };
      appendSystemMessage(room, `${room.shared.weather.emoji} Zmiana pogody: ${room.shared.weather.label}!`);
    }
  } else if (payload.scope === 'minigame') {
    const sc = payload.scene;
    if (sc && isValidScene(sc)) {
      if (!room.shared.minigames[sc]) {
        room.shared.minigames[sc] = {
          scores: { girl: 0, boy: 0 },
          state: {},
          lastAction: '',
          lastBy: null,
          updatedAt: now,
        };
      }
      const mg = room.shared.minigames[sc];
      if (data.score !== undefined) {
        mg.scores[role] = Math.floor(clampNumber(data.score, 0, 9999999, mg.scores[role]));
      }
      if (data.state && typeof data.state === 'object') {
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
  } else if (payload.scope === 'arkadia') {
    const res = applyArkadiaAction(room.shared.arkadia, role, payload.action, data, now);
    if (res.systemNote) appendSystemMessage(room, res.systemNote);
  } else if (payload.scope === 'couple') {
    room.shared.home.coupleMode = typeof data.mode === 'string' ? sanitizeText(data.mode, 24) : 'hug';
    room.shared.home.coupleBy = role;
    room.shared.home.coupleUntil = now + 4000;
  }
}

async function startServer(): Promise<void> {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '64kb' }));

  // Lightweight health & room status API (non-sensitive summary only)
  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, rooms: rooms.size, dayDurationSec: 900 });
  });

  app.get('/api/room/:code', (req, res) => {
    const code = normalizeRoomCode(req.params.code || '');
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
      clock: room.clock,
    });
  });

  // AI Christmas Elf "Vision" real Gemini chat endpoint
  app.post('/api/vision-elf', async (req, res) => {
    const ip = String(req.ip || req.socket.remoteAddress || 'unknown').slice(0, 64);
    let bucket = visionRateBuckets.get(ip);
    if (!bucket) {
      bucket = { timestamps: [] };
      visionRateBuckets.set(ip, bucket);
    }
    if (visionRateBuckets.size > 500) {
      visionRateBuckets.clear();
      visionRateBuckets.set(ip, bucket);
    }
    if (!checkRateLimit(bucket, Date.now(), 12, 60_000)) {
      res.status(429).json({
        error: 'Vision potrzebuje chwili oddechu od tańca i rozmowy. Spróbuj ponownie za moment.',
      });
      return;
    }

    const question = sanitizeVisionQuestion(req.body?.question);
    if (!question) {
      res.status(400).json({ error: 'Napisz pytanie dla elfa Vision.' });
      return;
    }
    const history = sanitizeVisionHistory(req.body?.history);
    const context = sanitizeVisionContext(req.body?.context);

    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error: 'Brak skonfigurowanego klucza API Gemini po stronie serwera. Ustaw go w Settings > Secrets.',
      });
      return;
    }

    const systemInstruction = buildVisionSystemInstruction(context);
    const input =
      history.length > 0
        ? [
            'Poprzednia rozmowa w wiosce:',
            ...history.map((turn) => `${turn.role === 'user' ? 'Gracz' : 'Vision'}: ${turn.text}`),
            '',
            `Nowe pytanie gracza: ${question}`,
          ].join('\n')
        : question;

    const callOnce = async () => {
      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        input,
        system_instruction: systemInstruction,
        generation_config: { thinking_level: 'minimal' },
        store: false,
      });
      return (interaction.output_text || '').trim();
    };

    try {
      let reply = '';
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
        res.status(502).json({ error: 'Vision nie zdążył ułożyć odpowiedzi. Spróbuj zadać pytanie jeszcze raz.' });
        return;
      }
      res.json({ reply: reply.slice(0, 800) });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.error('[vision-elf] Gemini error:', msg);
      if (/API_KEY_INVALID|PERMISSION_DENIED|403|401/i.test(msg)) {
        res.status(403).json({
          error: 'Klucz API Gemini jest nieprawidłowy lub brak uprawnień. Sprawdź Settings > Secrets.',
        });
        return;
      }
      if (/RESOURCE_EXHAUSTED|429/i.test(msg)) {
        res.status(429).json({
          error: 'Przekroczono limit zapytań Gemini. Odczekaj chwilę lub sprawdź limity w Settings > Secrets.',
        });
        return;
      }
      res.status(502).json({
        error: 'Nie udało się połączyć z elfem Vision. Spróbuj ponownie za chwilę.',
      });
    }
  });

  const httpServer = http.createServer(app);
  const wss = new WebSocketServer({ server: httpServer, path: '/ws', maxPayload: 512 * 1024 });

  // Fast 500ms authoritative match phase ticker for Shooting Range & Painting Battle timers
  setInterval(() => {
    const now = Date.now();
    for (const room of rooms.values()) {
      if (room.clients.size === 0) continue;

      const rm = room.shared.range.match;
      if (rm.active && rm.phaseEndsAt > 0 && now >= rm.phaseEndsAt) {
        if (rm.phase === 'countdown') {
          room.shared.range.match = beginRangeRound(rm, now);
        } else if (rm.phase === 'round') {
          room.shared.range.match = finalizeRangeRound(rm, now);
          if (room.shared.range.match.phase === 'match_end') {
            const w = room.shared.range.match.winner;
            const winTxt = w === 'girl' ? 'Wygrała Zus!' : w === 'boy' ? 'Wygrał Piter!' : 'Remis!';
            appendSystemMessage(
              room,
              `🏆 Koniec meczu na Strzelnicy! ${winTxt} (${room.shared.range.match.totalScores.girl} : ${room.shared.range.match.totalScores.boy})`,
            );
          }
        } else if (rm.phase === 'round_end') {
          room.shared.range.match = advanceRangeToNextRound(rm, now);
        }
        broadcast(room, {
          type: 'action:received',
          fromId: 'system',
          role: 'girl',
          payload: { scope: 'range', action: 'match_sync', data: {} },
          shared: room.shared,
        });
      }

      const pm = room.shared.paint.match;
      if (pm && pm.phase === 'drawing' && pm.roundEndsAt > 0 && now >= pm.roundEndsAt + 2000) {
        pm.phase = 'judging';
        broadcast(room, {
          type: 'paint:state',
          bgId: room.shared.paint.bgId,
          strokes: room.shared.paint.strokes,
          match: pm,
          reason: 'timeout',
        });
      }
    }
  }, 500);

  // Periodic authoritative 15-min clock broadcast & stale room cleanup
  setInterval(() => {
    const now = Date.now();
    for (const [code, room] of rooms.entries()) {
      tickRoomClock(room, now);
      if (room.activeInvite && isInviteExpired(room.activeInvite, now)) {
        room.activeInvite = { ...room.activeInvite, status: 'expired' };
        broadcast(room, { type: 'invite:updated', invite: room.activeInvite });
      }
      if (room.clients.size > 0) {
        broadcast(room, { type: 'clock:sync', clock: room.clock });
      } else if (now - room.lastActivityAt > 15 * 60 * 1000) {
        rooms.delete(code);
      }
    }
  }, 15_000);

  wss.on('connection', (ws) => {
    const client: ConnectedClient = {
      id: randomId('u'),
      ws,
      roomCode: null,
      role: 'girl',
      name: 'Zus',
      chatBucket: { timestamps: [] },
      inviteBucket: { timestamps: [] },
      stateBucket: { timestamps: [] },
    };

    ws.on('message', (rawBuf) => {
      let msg: ClientMessage;
      try {
        msg = JSON.parse(rawBuf.toString('utf8')) as ClientMessage;
      } catch {
        sendJson(ws, { type: 'error', message: 'Nieprawidłowy format wiadomości.' });
        return;
      }
      if (!msg || typeof msg.type !== 'string') return;

      if (msg.type === 'ping') {
        sendJson(ws, { type: 'pong', clientTs: Number(msg.clientTs) || Date.now(), serverTs: Date.now() });
        return;
      }

      if (msg.type === 'room:join') {
        leaveCurrentRoom(client);
        const room = getOrCreateRoom(msg.roomCode);
        tickRoomClock(room);

        if (room.players.size >= 2) {
          sendJson(ws, { type: 'error', message: `Pokój ${room.code} jest już pełny (max 2 graczy: Zus i Piter).` });
          return;
        }

        const requestedRole: HeroRole = msg.role === 'boy' ? 'boy' : 'girl';
        const takenRoles = new Set(Array.from(room.players.values()).map((p) => p.role));
        const finalRole: HeroRole = takenRoles.has(requestedRole) ? getPartnerRole(requestedRole) : requestedRole;
        const finalName = sanitizePlayerName(msg.name || '', finalRole);

        client.roomCode = room.code;
        client.role = finalRole;
        client.name = finalName;

        const player: RoomPlayer = {
          id: client.id,
          role: finalRole,
          name: finalName,
          connected: true,
          snapshot: createInitialSnapshot('map'),
        };

        room.clients.set(client.id, client);
        room.players.set(client.id, player);
        room.lastActivityAt = Date.now();

        sendJson(ws, {
          type: 'room:welcome',
          roomCode: room.code,
          selfId: client.id,
          selfRole: finalRole,
          selfName: finalName,
          players: roomPlayersList(room),
          messages: room.messages.slice(-50),
          clock: room.clock,
          shared: room.shared,
          activeInvite: room.activeInvite && !isInviteExpired(room.activeInvite) ? room.activeInvite : null,
          activeWorld: room.activeWorld,
        });

        appendSystemMessage(
          room,
          `${finalName} dołączył(-a) jako ${getRoleDisplayName(finalRole)}.`
        );
        broadcast(room, { type: 'room:players', players: roomPlayersList(room) }, client.id);
        return;
      }

      if (msg.type === 'room:leave') {
        leaveCurrentRoom(client);
        return;
      }

      if (!client.roomCode) return;
      const room = rooms.get(client.roomCode);
      if (!room) return;
      const selfPlayer = room.players.get(client.id);
      if (!selfPlayer) return;
      room.lastActivityAt = Date.now();

      if (msg.type === 'room:swap_role') {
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
          sendJson(c.ws, { type: 'role:updated', selfRole: c.role, players: updatedList });
        }
        appendSystemMessage(room, 'Gracze zamienili się rolami (Zus ↔ Piter).');
        return;
      }

      if (msg.type === 'state:update') {
        if (!checkRateLimit(client.stateBucket, Date.now(), 60, 1000)) return;
        const nextSnap = sanitizeSnapshot(msg.snapshot || {}, selfPlayer.snapshot);
        selfPlayer.snapshot = nextSnap;
        broadcast(
          room,
          { type: 'partner:state', fromId: client.id, role: client.role, snapshot: nextSnap },
          client.id
        );
        return;
      }

      if (msg.type === 'chat:send') {
        if (!checkRateLimit(client.chatBucket, Date.now(), 6, 3000)) {
          sendJson(ws, { type: 'error', message: 'Zwolnij z wysyłaniem wiadomości.' });
          return;
        }
        const text = sanitizeChatMessage(msg.text || '');
        if (!text) return;
        const chatMsg: ChatMessage = {
          id: randomId('m'),
          fromId: client.id,
          role: client.role,
          name: client.name,
          text,
          kind: 'chat',
          ts: Date.now(),
        };
        room.messages.push(chatMsg);
        if (room.messages.length > 80) room.messages.splice(0, room.messages.length - 80);
        broadcast(room, { type: 'chat:message', message: chatMsg });
        return;
      }

      if (msg.type === 'emote:send') {
        if (!checkRateLimit(client.chatBucket, Date.now(), 8, 3000)) return;
        const emoji = sanitizeText(msg.emoji || '👋', 8);
        const emoteId = sanitizeText(msg.emoteId || 'wave', 20);
        const label = sanitizeText(msg.label || '', 24);
        broadcast(room, {
          type: 'emote:received',
          fromId: client.id,
          role: client.role,
          name: client.name,
          emoteId,
          emoji,
          label,
          ts: Date.now(),
        });
        return;
      }

      if (msg.type === 'invite:send') {
        if (!checkRateLimit(client.inviteBucket, Date.now(), 4, 10_000)) {
          sendJson(ws, { type: 'error', message: 'Poczekaj chwilę przed kolejnym zaproszeniem.' });
          return;
        }
        if (!isValidScene(msg.scene)) return;
        const subScene = typeof msg.subScene === 'string' ? sanitizeText(msg.subScene, 24) : undefined;
        const invite: SceneInvite = {
          id: randomId('inv'),
          fromId: client.id,
          fromRole: client.role,
          fromName: client.name,
          toRole: getPartnerRole(client.role),
          scene: msg.scene,
          subScene,
          status: 'pending',
          createdAt: Date.now(),
          expiresAt: Date.now() + INVITE_TTL_MS,
        };
        room.activeInvite = invite;
        broadcast(room, { type: 'invite:received', invite });
        const meta = SCENE_CATALOG[msg.scene];
        appendSystemMessage(room, `${client.name} zaprasza do: ${meta.emoji} ${meta.label}!`);
        return;
      }

      if (msg.type === 'invite:respond') {
        const inv = room.activeInvite;
        if (!inv || inv.id !== msg.inviteId) return;
        if (inv.fromId === client.id) return;
        if (isInviteExpired(inv)) {
          inv.status = 'expired';
          broadcast(room, { type: 'invite:updated', invite: inv });
          return;
        }
        inv.status = msg.accept ? 'accepted' : 'declined';
        broadcast(room, { type: 'invite:updated', invite: inv });
        const meta = SCENE_CATALOG[inv.scene];
        if (msg.accept) {
          if (inv.scene === 'home' && inv.subScene) room.shared.home.room = inv.subScene;
          if (inv.scene === '2p' && inv.subScene !== undefined) {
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
            type: 'scene:summon',
            scene: inv.scene,
            subScene: inv.subScene,
            reason: `Wspólne przejście: ${meta.label}`,
            byRole: client.role,
          });
          appendSystemMessage(room, `${client.name} przyjął(-ęła) zaproszenie do: ${meta.emoji} ${meta.label}!`);
        } else {
          appendSystemMessage(room, `${client.name} odrzucił(-a) zaproszenie do: ${meta.label}.`);
        }
        return;
      }

      if (msg.type === 'follow:partner') {
        const partner = roomPlayersList(room).find((p) => p.id !== client.id);
        if (!partner) {
          sendJson(ws, { type: 'error', message: 'Partner nie jest jeszcze w pokoju.' });
          return;
        }
        sendJson(ws, {
          type: 'scene:summon',
          scene: partner.snapshot.scene,
          subScene: partner.snapshot.subScene,
          reason: `Dołączono do ${partner.name}`,
          byRole: partner.role,
        });
        return;
      }

      if (msg.type === 'action:send' && msg.payload) {
        const scope = msg.payload.scope;
        if (
          ![
            'home',
            'park',
            'cafe',
            '2p',
            'range',
            'couple',
            'gift',
            'minigame',
            'decor',
            'cooking',
            'quests',
            'tournament',
            'chronicle',
            'weather',
            'arkadia',
          ].includes(scope)
        )
          return;
        const safePayload: SharedActionPayload = {
          scope,
          action: sanitizeText(String(msg.payload.action || ''), 32),
          scene: typeof msg.payload.scene === 'string' && isValidScene(msg.payload.scene) ? msg.payload.scene : undefined,
          data: msg.payload.data && typeof msg.payload.data === 'object' ? msg.payload.data : {},
        };
        applySharedAction(room, client.role, safePayload);
        broadcast(room, {
          type: 'action:received',
          fromId: client.id,
          role: client.role,
          payload: safePayload,
          shared: room.shared,
        });
        if (safePayload.scope === 'gift') {
          const coins = Math.floor(clampNumber(safePayload.data?.coins, 1, 50, 5));
          appendSystemMessage(room, `🎁 ${client.name} wysyła prezent (+${coins} monet)!`);
        }
        return;
      }

      if (msg.type === 'world:sync_save' && msg.save && typeof msg.save === 'object') {
        const rawSave = msg.save as WorldSyncPayload;
        const cleanStorage: Record<string, string> = {};
        if (rawSave.storage && typeof rawSave.storage === 'object') {
          let count = 0;
          for (const [k, v] of Object.entries(rawSave.storage)) {
            if (count >= 40) break;
            if (k.startsWith('arrakis_') && k !== 'arrakis_save_slots_v1' && typeof v === 'string' && v.length <= 24000) {
              cleanStorage[k] = v;
              count += 1;
            }
          }
        }
        const safeDay = Math.max(1, Math.floor(clampNumber(rawSave.clock?.day, 1, 999999, room.clock.day)));
        const safeMins = clampNumber(rawSave.clock?.mins, 0, 1440, room.clock.mins);
        room.clock = { day: safeDay, mins: safeMins, updatedAt: Date.now() };
        const safeSave: WorldSyncPayload = {
          worldId: typeof rawSave.worldId === 'string' ? sanitizeText(rawSave.worldId, 64) : undefined,
          worldName: sanitizeText(String(rawSave.worldName || 'Świat Zusa i Pitera'), 60) || 'Świat Zusa i Pitera',
          inviteCode: typeof rawSave.inviteCode === 'string' ? sanitizeText(rawSave.inviteCode, 10) : undefined,
          version: typeof rawSave.version === 'number' ? Math.max(1, Math.floor(rawSave.version)) : undefined,
          clock: room.clock,
          storage: cleanStorage,
        };
        room.activeWorld = {
          worldId: safeSave.worldId,
          worldName: safeSave.worldName,
          inviteCode: safeSave.inviteCode,
          version: safeSave.version,
        };
        broadcast(room, { type: 'clock:sync', clock: room.clock });
        broadcast(
          room,
          { type: 'world:synced', fromId: client.id, role: client.role, byName: client.name, save: safeSave },
          client.id
        );
        appendSystemMessage(
          room,
          `💾 ${client.name} zsynchronizował(-a) wspólny zapis „${safeSave.worldName}” (Dzień ${room.clock.day})!`
        );
        return;
      }

      if (msg.type === 'paint:stroke') {
        const cleanStroke = sanitizePaintStroke(msg.stroke, client.role);
        if (!cleanStroke) return;
        room.shared.paint.strokes.push(cleanStroke);
        if (room.shared.paint.strokes.length > 450) {
          room.shared.paint.strokes.splice(0, room.shared.paint.strokes.length - 450);
        }
        broadcast(
          room,
          { type: 'paint:stroke', fromId: client.id, role: client.role, stroke: cleanStroke },
          client.id,
        );
        return;
      }

      if (msg.type === 'paint:cursor') {
        if (!checkRateLimit(client.stateBucket, Date.now(), 60, 1000)) return;
        broadcast(
          room,
          {
            type: 'paint:cursor',
            fromId: client.id,
            role: client.role,
            name: client.name,
            x: clampNumber(msg.x, 0, PAINT_CANVAS_W, 0),
            y: clampNumber(msg.y, 0, PAINT_CANVAS_H, 0),
            color: isValidHexColor(msg.color) ? msg.color : '#E11D48',
            size: Math.round(clampNumber(msg.size, 1, 72, 8)),
            drawing: Boolean(msg.drawing),
            tool: sanitizeText(String(msg.tool || 'brush'), 16),
          },
          client.id,
        );
        return;
      }

      if (msg.type === 'paint:action') {
        const paintState = room.shared.paint;
        if (msg.action === 'clear') {
          paintState.strokes = [];
        } else if (msg.action === 'undo') {
          const targetId = typeof msg.strokeId === 'string' ? msg.strokeId : '';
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
        } else if (msg.action === 'bg' && typeof msg.bgId === 'string') {
          const valid = PAINT_BACKGROUNDS.some((b) => b.id === msg.bgId);
          if (valid) paintState.bgId = msg.bgId as PaintBackgroundOption['id'];
        }
        broadcast(room, {
          type: 'paint:state',
          bgId: paintState.bgId,
          strokes: paintState.strokes,
          match: paintState.match,
          reason: msg.action,
        });
        return;
      }

      if (msg.type === 'paint:match') {
        const paintState = room.shared.paint;
        const now = Date.now();
        if (msg.event === 'start') {
          const totalRounds = Math.floor(clampNumber(msg.totalRounds, 1, 5, 3));
          const roundDurationSec = Math.floor(clampNumber(msg.roundDurationSec, 30, 120, 60));
          paintState.match = createPaintMatch({ totalRounds, roundDurationSec, nowMs: now });
          const firstTheme = getThemeById(paintState.match.currentThemeId);
          appendSystemMessage(
            room,
            `🎨 ${client.name} rozpoczął(-ęła) Pojedynek Malarski (${totalRounds} rundy) — Temat: „${firstTheme.title}”!`,
          );
          broadcast(room, {
            type: 'paint:state',
            bgId: paintState.bgId,
            strokes: paintState.strokes,
            match: paintState.match,
            reason: 'match_start',
          });
          return;
        }
        if (msg.event === 'end') {
          paintState.match = null;
          broadcast(room, {
            type: 'paint:state',
            bgId: paintState.bgId,
            strokes: paintState.strokes,
            match: null,
            reason: 'match_end',
          });
          return;
        }
        const match = paintState.match;
        if (!match) return;

        if (msg.event === 'submit' && match.phase === 'drawing') {
          const img = typeof msg.imageDataUrl === 'string' && msg.imageDataUrl.startsWith('data:image/')
            ? msg.imageDataUrl.slice(0, 260_000)
            : '';
          const rawM = (msg.metrics && typeof msg.metrics === 'object' ? msg.metrics : {}) as Record<string, unknown>;
          const rawB = (rawM.breakdown && typeof rawM.breakdown === 'object' ? rawM.breakdown : {}) as Record<string, unknown>;
          const metrics: PaintMetrics = {
            coverage: clampNumber(rawM.coverage, 0, 1, 0),
            distinctColors: Math.floor(clampNumber(rawM.distinctColors, 0, 256, 0)),
            paletteMatch: clampNumber(rawM.paletteMatch, 0, 1, 0),
            strokeCount: Math.floor(clampNumber(rawM.strokeCount, 0, 5000, 0)),
            artistryScore: Math.round(clampNumber(rawM.artistryScore, 0, 50, 0)),
            breakdown: {
              kompozycja: Math.round(clampNumber(rawB.kompozycja, 0, 15, 0)),
              kolory: Math.round(clampNumber(rawB.kolory, 0, 15, 0)),
              detale: Math.round(clampNumber(rawB.detale, 0, 10, 0)),
              zgodnosc: Math.round(clampNumber(rawB.zgodnosc, 0, 10, 0)),
            },
          };
          match.submissions[client.role] = {
            role: client.role,
            imageDataUrl: img,
            metrics,
            submittedAt: now,
          };
          const activeRoles = new Set(Array.from(room.players.values()).map((p) => p.role));
          const allSubmitted = Array.from(activeRoles).every((r) => match.submissions[r] !== null);
          if (allSubmitted) {
            match.phase = 'judging';
          }
          broadcast(room, {
            type: 'paint:state',
            bgId: paintState.bgId,
            strokes: paintState.strokes,
            match,
            reason: 'submit',
          });
          return;
        }

        if (msg.event === 'vote' && match.phase === 'judging') {
          const stars = Math.round(clampNumber(msg.stars, 1, 5, 4));
          match.votes[client.role] = stars;
          const activeRoles = Array.from(new Set(Array.from(room.players.values()).map((p) => p.role)));
          const allVoted = activeRoles.length >= 2
            ? activeRoles.every((r) => match.votes[r] !== null)
            : true;
          if (allVoted) {
            paintState.match = advancePaintMatchAfterJudging(match, now);
            if (paintState.match.phase === 'match_end') {
              const w = paintState.match.winner;
              const winTxt = w === 'girl' ? 'Wygrała Zus!' : w === 'boy' ? 'Wygrał Piter!' : 'Remis!';
              appendSystemMessage(
                room,
                `🏆 Koniec Pojedynku Malarskiego! ${winTxt} (${paintState.match.totalScores.girl} : ${paintState.match.totalScores.boy} pkt)`,
              );
            }
          }
          broadcast(room, {
            type: 'paint:state',
            bgId: paintState.bgId,
            strokes: paintState.strokes,
            match: paintState.match,
            reason: 'vote',
          });
          return;
        }

        if (msg.event === 'next_round' && match.phase === 'judging') {
          paintState.match = advancePaintMatchAfterJudging(match, now);
          broadcast(room, {
            type: 'paint:state',
            bgId: paintState.bgId,
            strokes: paintState.strokes,
            match: paintState.match,
            reason: 'next_round',
          });
          return;
        }
      }

      if (msg.type === 'clock:sleep') {
        tickRoomClock(room);
        const now = Date.now();
        const isNap = msg.reason === 'nap';
        room.clock = isNap
          ? computeNapTargetClock(room.clock, now)
          : computeSleepTargetClock(room.clock, now);
        broadcast(room, { type: 'clock:sync', clock: room.clock });
        const timeStr = formatClock(room.clock.mins);
        appendSystemMessage(
          room,
          isNap
            ? `😴 ${client.name} uciął(-ęła) drzemkę — Dzień ${room.clock.day}, ${timeStr}!`
            : `☀️ ${client.name} przespał(-a) noc — Dzień ${room.clock.day}, ${timeStr}!`
        );
        return;
      }
    });

    ws.on('close', () => {
      leaveCurrentRoom(client);
    });
  });

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexHtml = path.join(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Build not found');
      }
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`ZusPiterWorld 2026 Online server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
