import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  advanceClock,
  computeSleepTargetClock,
  createInitialClock,
  formatClock,
  normalizeRoomCode,
  type ChatMessage,
  type HeroRole,
  type PlayerSnapshot,
  type RoomPlayer,
  type SceneId,
  type SceneInvite,
  type ServerMessage,
  type SharedActionPayload,
  type SharedSceneState,
  type WorldClock,
} from './shared/mpLogic.ts';
import { MultiplayerSocketClient } from './multiplayer/socketClient.ts';
import { LobbyModal } from './components/LobbyModal.tsx';
import { ChatDrawer } from './components/ChatDrawer.tsx';
import { IncomingInviteBanner, InvitePanel } from './components/InvitePanel.tsx';
import { MultiplayerOverlay, type DockAnchor } from './components/MultiplayerOverlay.tsx';

import { onAuthStateChanged, type User } from 'firebase/auth';
import { auth, signInWithGoogle, signOutFirebase } from './firebase.ts';
import {
  createSharedWorld,
  deleteSharedWorld,
  ensureUserProfile,
  joinSharedWorldByCode,
  listMySharedWorlds,
  saveSharedWorld,
  subscribeSharedWorld,
} from './firebase/worldSaveService.ts';
import {
  decodeNativeMapToStorage,
  type RawGameWorldExport,
  type SharedWorldRecord,
} from './shared/worldSave.ts';
import { SharedWorldModal } from './components/SharedWorldModal.tsx';
import {
  PaintingStudioModal,
  type PartnerPaintCursor,
} from './components/PaintingStudioModal.tsx';
import { KitchenCoopModal } from './components/KitchenCoopModal.tsx';
import { WorldHubModal, type SavedArtworkItem } from './components/WorldHubModal.tsx';
import { VisionElfModal } from './components/VisionElfModal.tsx';
import type {
  PaintBackgroundOption,
  PaintMatchState,
  PaintStroke,
} from './shared/paintLogic.ts';
import {
  WEATHER_DEFS,
  computeArkadiaArtOffer,
  createChronicleEntry,
  createDailyQuestBoard,
  createInitialHomeDecor,
  createTournament,
  incrementDuoQuest,
  pickWeatherForClock,
  recordTournamentStage,
  type ActiveFoodBuff,
  type ChronicleEntry,
  type CookingRecipe,
  type CookingSessionState,
  type DuoQuestBoard,
  type HomeDecorState,
  type TournamentState,
  type WeatherKind,
  type WeatherState,
} from './shared/ecosystemLogic.ts';

interface ZpwBridgeApi {
  setOnlineContext: (ctx: {
    online: boolean;
    roomCode: string | null;
    selfRole: HeroRole;
    partnerRole: HeroRole;
    partnerName: string | null;
    partnerOnline: boolean;
  }) => void;
  setPartnerState: (snap: PlayerSnapshot | null) => void;
  setClock: (clock: WorldClock, isSleepJump?: boolean) => void;
  triggerSleep?: (skipHostNotify?: boolean) => void;
  enterScene: (scene: SceneId, subScene?: string) => void;
  showChatBubble: (role: HeroRole, name: string, text: string) => void;
  showEmote: (role: HeroRole, emoji: string, label?: string) => void;
  applySharedAction: (role: HeroRole, payload: SharedActionPayload, shared: SharedSceneState) => void;
  syncSharedState?: (shared: SharedSceneState) => void;
  exportWorldSave?: () => RawGameWorldExport;
  importWorldSave?: (storage: Record<string, string>, clock?: WorldClock) => boolean;
  onPaintingReward?: (coins: number, stars: number, lovePts: number, msg: string) => void;
  setWeather?: (weather: WeatherState) => void;
  setHomeDecor?: (decor: HomeDecorState) => void;
  setActiveBuffs?: (buffs: ActiveFoodBuff[]) => void;
  getGardenHarvest?: () => Record<string, number>;
  consumeGardenHarvest?: (items: Array<{ cropId: string; qty: number }>) => void;
  grantEcosystemReward?: (payload: {
    coins?: number;
    stars?: number;
    lovePts?: number;
    hunger?: number;
    energy?: number;
    npcId?: string;
    npcRelPts?: number;
    msg?: string;
  }) => void;
  setHandlers: (handlers: {
    onLocalSnapshot: (snap: Partial<PlayerSnapshot>) => void;
    onLocalAction: (payload: SharedActionPayload) => void;
    onRequestInvite: (scene: SceneId, subScene?: string) => void;
    onRequestSwapRole?: () => void;
    onClockChange?: (payload: { day: number; mins: number; reason?: 'sleep' | 'nap' | 'sync' }) => void;
    onOpenSharedSave?: () => void;
    onOpenPaintingStudio?: () => void;
    onOpenKitchenCoop?: () => void;
    onOpenWorldHub?: (tab?: 'quests' | 'tournament' | 'npcs' | 'arkadia_art' | 'chronicle') => void;
    onQuestProgress?: (questId: string, amount: number) => void;
    onAddChronicle?: (entry: { title: string; desc: string; category: string; emoji: string }) => void;
    onOpenVisionElf?: () => void;
  }) => void;
  setVisionBubble?: (text: string) => void;
}

interface GameWindow extends Window {
  ZPW_NET?: ZpwBridgeApi;
}

function getQueryParam(key: string): string {
  try {
    return new URLSearchParams(window.location.search).get(key) || '';
  } catch {
    return '';
  }
}

export default function App() {
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const clientRef = useRef<MultiplayerSocketClient | null>(null);

  const initialRoomParam = useMemo(() => normalizeRoomCode(getQueryParam('room')), []);
  const autostart = useMemo(() => getQueryParam('autostart') === '1', []);
  const roleParam = useMemo<HeroRole>(() => (getQueryParam('role') === 'boy' ? 'boy' : 'girl'), []);

  const [roomCode, setRoomCode] = useState<string | null>(null);
  const [selfId, setSelfId] = useState<string | null>(null);
  const [selfRole, setSelfRole] = useState<HeroRole>(roleParam);
  const [players, setPlayers] = useState<RoomPlayer[]>([]);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [clock, setClock] = useState<WorldClock>(() => {
    try {
      const raw = window.localStorage.getItem('arrakis_rp_v1');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed.day === 'number' && typeof parsed.mins === 'number' && Number.isFinite(parsed.mins)) {
          return {
            day: Math.max(1, Math.floor(parsed.day)),
            mins: ((parsed.mins % 1440) + 1440) % 1440,
            updatedAt: Date.now(),
          };
        }
      }
    } catch {
      // ignore storage read error
    }
    return createInitialClock();
  });
  const [pingMs, setPingMs] = useState<number>(0);
  const [activeInvite, setActiveInvite] = useState<SceneInvite | null>(null);
  const [selfScene, setSelfScene] = useState<SceneId>('map');
  const [toast, setToast] = useState<string | null>(null);
  const [lobbyError, setLobbyError] = useState<string | null>(null);

  // Open/closed UI states
  const [lobbyOpen, setLobbyOpen] = useState<boolean>(() => !autostart && Boolean(initialRoomParam));
  const [chatOpen, setChatOpen] = useState<boolean>(false);
  const [inviteOpen, setInviteOpen] = useState<boolean>(false);
  const [interactionsOpen, setInteractionsOpen] = useState<boolean>(false);
  const [worldModalOpen, setWorldModalOpen] = useState<boolean>(false);
  const [paintingOpen, setPaintingOpen] = useState<boolean>(false);
  const [kitchenOpen, setKitchenOpen] = useState<boolean>(false);
  const [hubOpen, setHubOpen] = useState<boolean>(false);
  const [hubInitialTab, setHubInitialTab] = useState<'quests' | 'tournament' | 'npcs' | 'arkadia_art' | 'chronicle'>('quests');
  const [visionOpen, setVisionOpen] = useState<boolean>(false);

  // Connected Ecosystem State (persisted to arrakis_* for Shared Cloud Saves + live WS synced)
  const [weather, setWeather] = useState<WeatherState>(() => pickWeatherForClock(1, 540));
  const [homeDecor, setHomeDecor] = useState<HomeDecorState>(() => {
    try {
      const raw = window.localStorage.getItem('arrakis_home_decor_v1');
      if (raw) return { ...createInitialHomeDecor(), ...JSON.parse(raw) };
    } catch {
      // ignore
    }
    return createInitialHomeDecor();
  });
  const [cookingSession, setCookingSession] = useState<CookingSessionState | null>(null);
  const [activeBuffs, setActiveBuffs] = useState<ActiveFoodBuff[]>([]);
  const [duoQuests, setDuoQuests] = useState<DuoQuestBoard>(() => {
    try {
      const raw = window.localStorage.getItem('arrakis_duo_quests_v1');
      if (raw) return JSON.parse(raw);
    } catch {
      // ignore
    }
    return createDailyQuestBoard(1);
  });
  const [tournament, setTournament] = useState<TournamentState | null>(null);
  const [chronicle, setChronicle] = useState<ChronicleEntry[]>(() => {
    try {
      const raw = window.localStorage.getItem('arrakis_chronicle_v1');
      if (raw) return JSON.parse(raw);
    } catch {
      // ignore
    }
    return [];
  });
  const [completedNpcQuests, setCompletedNpcQuests] = useState<Record<string, boolean>>(() => {
    try {
      const raw = window.localStorage.getItem('arrakis_npc_quests_v1');
      if (raw) return JSON.parse(raw);
    } catch {
      // ignore
    }
    return {};
  });
  const [paintBgId, setPaintBgId] = useState<PaintBackgroundOption['id']>('canvas_white');
  const [paintStrokes, setPaintStrokes] = useState<PaintStroke[]>([]);
  const [paintMatch, setPaintMatch] = useState<PaintMatchState | null>(null);
  const [partnerPaintCursor, setPartnerPaintCursor] = useState<PartnerPaintCursor | null>(null);
  const [unreadCount, setUnreadCount] = useState<number>(0);
  const [dockAnchor, setDockAnchor] = useState<DockAnchor | null>(null);

  // Firebase Auth & Shared 2P World Save states
  const [fbUser, setFbUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState<boolean>(false);
  const [worlds, setWorlds] = useState<SharedWorldRecord[]>([]);
  const [activeWorld, setActiveWorld] = useState<SharedWorldRecord | null>(null);
  const [roomActiveWorldHint, setRoomActiveWorldHint] = useState<{
    worldId?: string;
    worldName: string;
    inviteCode?: string;
    version?: number;
  } | null>(null);
  const [worldBusy, setWorldBusy] = useState<boolean>(false);
  const [worldError, setWorldError] = useState<string | null>(null);
  const [worldStatus, setWorldStatus] = useState<string | null>(null);

  const chatOpenRef = useRef(chatOpen);
  chatOpenRef.current = chatOpen;
  const selfIdRef = useRef(selfId);
  selfIdRef.current = selfId;
  const selfRoleRef = useRef(selfRole);
  selfRoleRef.current = selfRole;
  const playersRef = useRef(players);
  playersRef.current = players;
  const roomCodeRef = useRef(roomCode);
  roomCodeRef.current = roomCode;
  const clockRef = useRef(clock);
  clockRef.current = clock;
  const sharedStateRef = useRef<SharedSceneState | null>(null);
  const selfSceneRef = useRef<SceneId>(selfScene);
  selfSceneRef.current = selfScene;
  const activeWorldVersionRef = useRef<number>(0);
  activeWorldVersionRef.current = activeWorld?.version || 0;

  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const showToast = useCallback((text: string) => {
    setToast(text);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToast(null), 3200);
  }, []);

  const getBridge = useCallback((): ZpwBridgeApi | null => {
    try {
      const win = iframeRef.current?.contentWindow as GameWindow | null | undefined;
      return win?.ZPW_NET || null;
    } catch {
      return null;
    }
  }, []);

  const pushContextToBridge = useCallback(
    (
      nextRoomCode: string | null,
      nextSelfRole: HeroRole,
      nextPlayers: RoomPlayer[],
      nextSelfId: string | null
    ) => {
      const bridge = getBridge();
      if (!bridge) return;
      const partnerObj = nextPlayers.find((p) => p.id !== nextSelfId) || null;
      bridge.setOnlineContext({
        online: Boolean(nextRoomCode),
        roomCode: nextRoomCode,
        selfRole: nextSelfRole,
        partnerRole: nextSelfRole === 'girl' ? 'boy' : 'girl',
        partnerName: partnerObj ? partnerObj.name : null,
        partnerOnline: Boolean(partnerObj),
      });
      bridge.setPartnerState(partnerObj ? partnerObj.snapshot : null);
    },
    [getBridge]
  );

  // Sync iframe bridge handlers once iframe loads
  const attachBridgeHandlers = useCallback(() => {
    const bridge = getBridge();
    if (!bridge) return;
    bridge.setHandlers({
      onLocalSnapshot: (snap) => {
        if (snap.scene) {
          setSelfScene((prev) => (prev === snap.scene ? prev : snap.scene!));
        }
        clientRef.current?.sendState(snap);
      },
      onLocalAction: (payload) => {
        clientRef.current?.sendAction(payload);
      },
      onRequestInvite: (scene, subScene) => {
        clientRef.current?.sendInvite(scene, subScene);
      },
      onRequestSwapRole: () => {
        clientRef.current?.swapRole();
      },
      onClockChange: (payload) => {
        if (!payload || typeof payload.day !== 'number' || typeof payload.mins !== 'number') return;
        const nextClock: WorldClock = {
          day: Math.max(1, Math.floor(payload.day)),
          mins: ((payload.mins % 1440) + 1440) % 1440,
          updatedAt: Date.now(),
        };
        clockRef.current = nextClock;
        setClock(nextClock);
        if (roomCodeRef.current && (payload.reason === 'sleep' || payload.reason === 'nap')) {
          clientRef.current?.sleepTogether(payload.reason);
        }
      },
      onOpenSharedSave: () => {
        setWorldModalOpen(true);
      },
      onOpenPaintingStudio: () => {
        setPaintingOpen(true);
      },
      onOpenKitchenCoop: () => {
        setKitchenOpen(true);
      },
      onOpenWorldHub: (tab) => {
        if (tab) setHubInitialTab(tab);
        setHubOpen(true);
      },
      onOpenVisionElf: () => {
        setVisionOpen(true);
      },
      onQuestProgress: (questId, amount) => {
        setDuoQuests((prev) => incrementDuoQuest(prev, questId, amount));
        if (roomCodeRef.current) {
          clientRef.current?.sendAction({ scope: 'quests', action: 'progress', data: { questId, amount } });
        }
      },
      onAddChronicle: (entry) => {
        const validCat = ['art', 'cooking', 'range', 'tournament', 'love', 'pet'].includes(entry.category)
          ? (entry.category as ChronicleEntry['category'])
          : 'love';
        const nextEntry = createChronicleEntry({
          day: clockRef.current.day,
          title: entry.title,
          desc: entry.desc,
          category: validCat,
          emoji: entry.emoji,
        });
        setChronicle((prev) => [nextEntry, ...prev].slice(0, 30));
        if (roomCodeRef.current) {
          clientRef.current?.sendAction({
            scope: 'chronicle',
            action: 'add',
            data: { title: entry.title, desc: entry.desc, category: validCat, emoji: entry.emoji },
          });
        }
      },
    });
    pushContextToBridge(
      roomCodeRef.current,
      selfRoleRef.current,
      playersRef.current,
      selfIdRef.current
    );
    bridge.setClock(clockRef.current);
    bridge.setWeather?.(weather);
    bridge.setHomeDecor?.(homeDecor);
    bridge.setActiveBuffs?.(activeBuffs);
  }, [getBridge, pushContextToBridge, weather, homeDecor, activeBuffs]);

  // Persist ecosystem state locally under arrakis_* keys so Shared Cloud Saves capture them seamlessly
  useEffect(() => {
    try {
      window.localStorage.setItem('arrakis_home_decor_v1', JSON.stringify(homeDecor));
    } catch {
      // ignore quota
    }
    getBridge()?.setHomeDecor?.(homeDecor);
  }, [homeDecor, getBridge]);

  useEffect(() => {
    try {
      window.localStorage.setItem('arrakis_duo_quests_v1', JSON.stringify(duoQuests));
    } catch {
      // ignore
    }
  }, [duoQuests]);

  useEffect(() => {
    try {
      window.localStorage.setItem('arrakis_chronicle_v1', JSON.stringify(chronicle));
    } catch {
      // ignore
    }
  }, [chronicle]);

  useEffect(() => {
    try {
      window.localStorage.setItem('arrakis_npc_quests_v1', JSON.stringify(completedNpcQuests));
    } catch {
      // ignore
    }
  }, [completedNpcQuests]);

  useEffect(() => {
    getBridge()?.setWeather?.(weather);
  }, [weather, getBridge]);

  useEffect(() => {
    getBridge()?.setActiveBuffs?.(activeBuffs);
  }, [activeBuffs, getBridge]);

  // Smooth local ticking of the 15-min clock between authoritative server syncs
  useEffect(() => {
    const timer = setInterval(() => {
      setClock((prev) => advanceClock(prev, 1, Date.now()));
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  // Push clock into game iframe when updated & rotate daily quest board on new day
  useEffect(() => {
    getBridge()?.setClock(clock);
    setDuoQuests((prev) => (prev.day !== clock.day ? createDailyQuestBoard(clock.day) : prev));
  }, [clock, getBridge]);

  // Mirror game state on body for testing hooks
  useEffect(() => {
    document.body.dataset.state = roomCode ? 'playing' : 'title';
    document.body.dataset.room = roomCode || '';
    document.body.dataset.role = selfRole;
  }, [roomCode, selfRole]);

  // Initialize WebSocket client
  useEffect(() => {
    const client = new MultiplayerSocketClient();
    clientRef.current = client;

    const offPing = client.onPing((ms) => setPingMs(ms));
    const offMsg = client.onMessage((msg: ServerMessage) => {
      if (msg.type === 'room:welcome') {
        setLobbyError(null);
        setRoomCode(msg.roomCode);
        setSelfId(msg.selfId);
        setSelfRole(msg.selfRole);
        setPlayers(msg.players);
        setMessages(msg.messages);
        setClock(msg.clock);
        setActiveInvite(msg.activeInvite);
        setRoomActiveWorldHint(msg.activeWorld || null);
        sharedStateRef.current = msg.shared;
        if (msg.shared?.paint) {
          setPaintBgId(msg.shared.paint.bgId || 'canvas_white');
          setPaintStrokes(Array.isArray(msg.shared.paint.strokes) ? msg.shared.paint.strokes : []);
          setPaintMatch(msg.shared.paint.match || null);
        }
        if (msg.shared?.weather) setWeather(msg.shared.weather);
        if (msg.shared?.homeDecor) setHomeDecor(msg.shared.homeDecor);
        if (msg.shared?.cooking) {
          setCookingSession(msg.shared.cooking.session || null);
          setActiveBuffs(msg.shared.cooking.activeBuffs || []);
        }
        if (msg.shared?.duoQuests) setDuoQuests(msg.shared.duoQuests);
        if (msg.shared?.tournament !== undefined) setTournament(msg.shared.tournament);
        if (Array.isArray(msg.shared?.chronicle) && msg.shared.chronicle.length > 0) {
          setChronicle(msg.shared.chronicle);
        }
        setLobbyOpen(false);
        pushContextToBridge(msg.roomCode, msg.selfRole, msg.players, msg.selfId);
        getBridge()?.setClock(msg.clock);
        getBridge()?.syncSharedState?.(msg.shared);
        showToast(`Połączono z pokojem ${msg.roomCode} (${msg.selfRole === 'girl' ? 'Zus' : 'Piter'})`);
      } else if (msg.type === 'room:players') {
        setPlayers(msg.players);
        pushContextToBridge(
          roomCodeRef.current,
          selfRoleRef.current,
          msg.players,
          selfIdRef.current
        );
      } else if (msg.type === 'role:updated') {
        setSelfRole(msg.selfRole);
        setPlayers(msg.players);
        pushContextToBridge(
          roomCodeRef.current,
          msg.selfRole,
          msg.players,
          selfIdRef.current
        );
        showToast(`Zamieniono role — grasz jako ${msg.selfRole === 'girl' ? 'Zus' : 'Piter'}`);
      } else if (msg.type === 'partner:state') {
        // Directly update bridge at full WS speed without forcing extra React layout churn
        getBridge()?.setPartnerState(msg.snapshot);
        setPlayers((prev) => {
          let changedScene = false;
          const next = prev.map((p) => {
            if (p.id !== msg.fromId) return p;
            if (p.snapshot.scene !== msg.snapshot.scene || p.snapshot.subScene !== msg.snapshot.subScene) changedScene = true;
            return { ...p, snapshot: msg.snapshot };
          });
          return changedScene ? next : prev;
        });
        // Keep partner position fresh in ref without re-render thrashing
        playersRef.current = playersRef.current.map((p) =>
          p.id === msg.fromId ? { ...p, snapshot: msg.snapshot } : p
        );
      } else if (msg.type === 'chat:message') {
        setMessages((prev) => [...prev.slice(-79), msg.message]);
        if (msg.message.kind === 'chat') {
          getBridge()?.showChatBubble(msg.message.role, msg.message.name, msg.message.text);
          if (!chatOpenRef.current && msg.message.fromId !== selfIdRef.current) {
            setUnreadCount((c) => c + 1);
            showToast(`💬 ${msg.message.name}: ${msg.message.text}`);
          }
        }
      } else if (msg.type === 'emote:received') {
        getBridge()?.showEmote(msg.role, msg.emoji, msg.label);
        if (msg.fromId !== selfIdRef.current) {
          showToast(`${msg.emoji} ${msg.name}${msg.label ? ` — ${msg.label}` : ''}`);
        }
      } else if (msg.type === 'invite:received') {
        if (msg.invite.fromId !== selfIdRef.current) {
          setActiveInvite(msg.invite);
        } else {
          showToast('Zaproszenie wysłane! Czekam na odpowiedź...');
        }
      } else if (msg.type === 'invite:updated') {
        setActiveInvite((prev) =>
          prev && prev.id === msg.invite.id
            ? msg.invite.status === 'pending'
              ? msg.invite
              : null
            : prev
        );
      } else if (msg.type === 'scene:summon') {
        setActiveInvite(null);
        setSelfScene(msg.scene);
        getBridge()?.enterScene(msg.scene, msg.subScene);
        showToast(msg.reason);
      } else if (msg.type === 'action:received') {
        sharedStateRef.current = msg.shared;
        getBridge()?.applySharedAction(msg.role, msg.payload, msg.shared);
        if (msg.shared?.weather) setWeather(msg.shared.weather);
        if (msg.shared?.homeDecor) setHomeDecor(msg.shared.homeDecor);
        if (msg.shared?.cooking) {
          setCookingSession(msg.shared.cooking.session || null);
          setActiveBuffs(msg.shared.cooking.activeBuffs || []);
          if (msg.payload.scope === 'cooking' && msg.payload.action === 'start' && selfSceneRef.current === 'home') {
            setKitchenOpen(true);
          }
        }
        if (msg.shared?.duoQuests) setDuoQuests(msg.shared.duoQuests);
        if (msg.shared?.tournament !== undefined) setTournament(msg.shared.tournament);
        if (Array.isArray(msg.shared?.chronicle)) setChronicle(msg.shared.chronicle);
        if (msg.payload.scope === 'gift' && msg.fromId !== selfIdRef.current) {
          showToast('🎁 Otrzymano prezent (+5 monet) od partnera!');
        }
      } else if (msg.type === 'world:synced') {
        setClock(msg.save.clock);
        getBridge()?.setClock(msg.save.clock);
        if (msg.save.inviteCode || msg.save.worldName) {
          setRoomActiveWorldHint({
            worldId: msg.save.worldId,
            worldName: msg.save.worldName,
            inviteCode: msg.save.inviteCode,
            version: msg.save.version,
          });
        }
        getBridge()?.importWorldSave?.(msg.save.storage, msg.save.clock);
        showToast(`💾 ${msg.byName} zsynchronizował(a) świat „${msg.save.worldName}”!`);
      } else if (msg.type === 'paint:stroke') {
        setPaintStrokes((prev) => {
          if (prev.some((s) => s.id === msg.stroke.id)) return prev;
          return [...prev.slice(-449), msg.stroke];
        });
      } else if (msg.type === 'paint:cursor') {
        setPartnerPaintCursor({
          role: msg.role,
          name: msg.name,
          x: msg.x,
          y: msg.y,
          color: msg.color,
          size: msg.size,
          drawing: msg.drawing,
          tool: msg.tool,
          ts: Date.now(),
        });
      } else if (msg.type === 'paint:state') {
        setPaintBgId(msg.bgId || 'canvas_white');
        setPaintStrokes(Array.isArray(msg.strokes) ? msg.strokes : []);
        setPaintMatch(msg.match || null);
        if (msg.reason === 'match_start') {
          if (selfSceneRef.current === 'home') {
            setPaintingOpen(true);
          }
          showToast('🎨 Pojedynek Malarski wystartował w Pracowni Domu!');
        }
      } else if (msg.type === 'clock:sync') {
        const prevTotal = clockRef.current.day * 1440 + clockRef.current.mins;
        const nextTotal = msg.clock.day * 1440 + msg.clock.mins;
        const isSleepJump = Math.abs(nextTotal - prevTotal) >= 60;
        clockRef.current = msg.clock;
        setClock(msg.clock);
        getBridge()?.setClock(msg.clock, isSleepJump);
      } else if (msg.type === 'error') {
        setLobbyError(msg.message);
        showToast(msg.message);
      }
    });

    // If ?room=CODE is present and autostart is set, auto-connect silently
    if (initialRoomParam && autostart) {
      client.connect({
        roomCode: initialRoomParam,
        role: roleParam,
        name: roleParam === 'girl' ? 'Zus' : 'Piter',
      });
    }

    return () => {
      offPing();
      offMsg();
      client.disconnect();
    };
  }, [autostart, initialRoomParam, roleParam, getBridge, pushContextToBridge, showToast]);

  // Firebase Auth readiness gate & load user's shared worlds
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (u) => {
      setFbUser(u);
      setAuthReady(true);
      if (u) {
        void ensureUserProfile(selfRoleRef.current).catch(() => {});
        void listMySharedWorlds()
          .then((list) => {
            setWorlds(list);
            setActiveWorld((prev) => prev || list[0] || null);
          })
          .catch(() => {});
      } else {
        setWorlds([]);
        setActiveWorld(null);
      }
    });
    return () => unsub();
  }, []);

  // Live Firestore subscription for the active shared 2P world
  const activeWorldId = activeWorld?.worldId || '';
  useEffect(() => {
    if (!authReady || !fbUser || !activeWorldId) return;
    const unsub = subscribeSharedWorld(activeWorldId, (updated) => {
      setActiveWorld(updated);
      setWorlds((prev) => {
        const exists = prev.some((w) => w.worldId === updated.worldId);
        return exists
          ? prev.map((w) => (w.worldId === updated.worldId ? updated : w))
          : [updated, ...prev];
      });
      if (updated.version > activeWorldVersionRef.current && activeWorldVersionRef.current > 0) {
        const storage = decodeNativeMapToStorage(updated.state?.storage);
        const nextClock: WorldClock = {
          day: updated.day,
          mins: updated.mins,
          updatedAt: Date.now(),
        };
        setClock(nextClock);
        getBridge()?.setClock(nextClock);
        getBridge()?.importWorldSave?.(storage, nextClock);
        showToast(`☁️ Zaktualizowano wspólny świat „${updated.name}” (v${updated.version})`);
      }
    });
    return () => unsub();
  }, [authReady, fbUser, activeWorldId, getBridge, showToast]);

  const partner = useMemo(
    () => players.find((p) => p.id !== selfId) || null,
    [players, selfId]
  );
  const sameScene = partner ? partner.snapshot.scene === selfScene : true;

  const gameIframeSrc = useMemo(() => {
    const params = new URLSearchParams();
    if (autostart) params.set('autostart', '1');
    params.set('role', selfRole);
    return `/game.html?${params.toString()}`;
    // Keep iframe src stable after initial mount so swapping role/room doesn't reload the game
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleCreateRoom = (role: HeroRole, name: string) => {
    setLobbyError(null);
    clientRef.current?.connect({ role, name });
  };

  const handleJoinRoom = (code: string, role: HeroRole, name: string) => {
    setLobbyError(null);
    clientRef.current?.connect({ roomCode: code, role, name });
  };

  const handleSendChat = (text: string) => {
    if (!roomCode) {
      showToast('Najpierw utwórz lub dołącz do pokoju online.');
      setLobbyOpen(true);
      return;
    }
    clientRef.current?.sendChat(text);
  };

  const handleSendEmote = (emoteId: string, emoji: string, label: string) => {
    if (!roomCode) {
      setLobbyOpen(true);
      return;
    }
    clientRef.current?.sendEmote(emoteId, emoji, label);
    getBridge()?.showEmote(selfRole, emoji, label);
  };

  const handleSendInvite = (scene: SceneId, subScene?: string) => {
    if (!roomCode) {
      setLobbyOpen(true);
      return;
    }
    clientRef.current?.sendInvite(scene, subScene);
  };

  const handleCoupleAction = (mode: string) => {
    if (!roomCode) return;
    if (mode === 'polaroid') {
      clientRef.current?.sendAction({ scope: 'home', action: 'polaroid' });
    } else {
      clientRef.current?.sendAction({ scope: 'couple', action: mode, data: { mode } });
    }
    setInteractionsOpen(false);
  };

  const handleSendGift = () => {
    if (!roomCode) return;
    clientRef.current?.sendAction({ scope: 'gift', action: 'coins', data: { coins: 5 } });
    setInteractionsOpen(false);
  };

  const handleToggleChat = () => {
    const next = !chatOpen;
    setChatOpen(next);
    if (next) {
      setUnreadCount(0);
      setInviteOpen(false);
      setInteractionsOpen(false);
    }
  };

  const handleToggleInvite = () => {
    const next = !inviteOpen;
    setInviteOpen(next);
    if (next) {
      setChatOpen(false);
      setInteractionsOpen(false);
    }
  };

  const handleToggleInteractions = () => {
    const next = !interactionsOpen;
    setInteractionsOpen(next);
    if (next) {
      setChatOpen(false);
      setInviteOpen(false);
    }
  };

  const readExportedWorld = (): RawGameWorldExport => {
    const exp = getBridge()?.exportWorldSave?.();
    if (exp) return exp;
    return {
      coins: 0,
      stars: 0,
      loveLevel: 1,
      day: clockRef.current.day,
      mins: clockRef.current.mins,
      storage: {},
    };
  };

  const applyAndBroadcastWorld = (world: SharedWorldRecord, broadcastToRoom: boolean) => {
    const storage = decodeNativeMapToStorage(world.state?.storage);
    const nextClock: WorldClock = {
      day: world.day || world.state?.clock?.day || 1,
      mins: world.mins ?? world.state?.clock?.mins ?? 540,
      updatedAt: Date.now(),
    };
    setClock(nextClock);
    getBridge()?.setClock(nextClock);
    getBridge()?.importWorldSave?.(storage, nextClock);
    if (broadcastToRoom && roomCodeRef.current) {
      clientRef.current?.sendWorldSync({
        worldId: world.worldId,
        worldName: world.name,
        inviteCode: world.inviteCode,
        version: world.version,
        clock: nextClock,
        storage,
      });
    }
  };

  const handleSignInGoogle = async () => {
    setWorldBusy(true);
    setWorldError(null);
    setWorldStatus(null);
    try {
      await signInWithGoogle();
      setWorldStatus('Zalogowano! Możesz teraz tworzyć i wczytywać wspólne światy.');
    } catch (err) {
      setWorldError(err instanceof Error ? err.message : 'Nie udało się zalogować przez Google.');
    } finally {
      setWorldBusy(false);
    }
  };

  const handleSignOutGoogle = async () => {
    setWorldBusy(true);
    setWorldError(null);
    try {
      await signOutFirebase();
      setWorldStatus('Wylogowano z chmury.');
    } catch {
      setWorldError('Błąd podczas wylogowywania.');
    } finally {
      setWorldBusy(false);
    }
  };

  const handleRefreshWorlds = async () => {
    if (!fbUser) return;
    setWorldBusy(true);
    setWorldError(null);
    try {
      const list = await listMySharedWorlds();
      setWorlds(list);
      if (activeWorld) {
        const refreshed = list.find((w) => w.worldId === activeWorld.worldId);
        if (refreshed) setActiveWorld(refreshed);
      }
    } catch (err) {
      setWorldError(err instanceof Error ? err.message : 'Nie udało się odświeżyć listy światów.');
    } finally {
      setWorldBusy(false);
    }
  };

  const handleCreateWorld = async (worldName: string) => {
    setWorldBusy(true);
    setWorldError(null);
    setWorldStatus(null);
    try {
      const exported = readExportedWorld();
      const created = await createSharedWorld({
        worldName,
        roomCode: roomCodeRef.current,
        exported,
        clock: clockRef.current,
        roomShared: sharedStateRef.current,
        savedBy: fbUser?.displayName || (selfRole === 'girl' ? 'Zus' : 'Piter'),
        savedRole: selfRole,
      });
      setActiveWorld(created);
      setWorlds((prev) => [created, ...prev.filter((w) => w.worldId !== created.worldId)]);
      if (roomCodeRef.current) {
        clientRef.current?.sendWorldSync({
          worldId: created.worldId,
          worldName: created.name,
          inviteCode: created.inviteCode,
          version: created.version,
          clock: clockRef.current,
          storage: exported.storage,
        });
      }
      setWorldStatus(`Utworzono wspólny świat „${created.name}”! Przekaż partnerowi kod: ${created.inviteCode}`);
      showToast(`☁️ Utworzono świat „${created.name}” (${created.inviteCode})`);
    } catch (err) {
      setWorldError(err instanceof Error ? err.message : 'Nie udało się utworzyć wspólnego zapisu.');
    } finally {
      setWorldBusy(false);
    }
  };

  const handleJoinWorldByCode = async (code: string) => {
    setWorldBusy(true);
    setWorldError(null);
    setWorldStatus(null);
    try {
      const joined = await joinSharedWorldByCode(code, selfRole);
      setActiveWorld(joined);
      setWorlds((prev) => [joined, ...prev.filter((w) => w.worldId !== joined.worldId)]);
      applyAndBroadcastWorld(joined, false);
      setWorldStatus(`Połączono ze wspólnym światem „${joined.name}” (Dzień ${joined.day})!`);
      showToast(`☁️ Wczytano wspólny świat „${joined.name}”!`);
    } catch (err) {
      setWorldError(err instanceof Error ? err.message : 'Nie udało się dołączyć do świata.');
    } finally {
      setWorldBusy(false);
    }
  };

  const handleSaveActiveWorld = async () => {
    if (!activeWorld) return;
    setWorldBusy(true);
    setWorldError(null);
    setWorldStatus(null);
    try {
      const exported = readExportedWorld();
      const updated = await saveSharedWorld({
        world: activeWorld,
        roomCode: roomCodeRef.current,
        exported,
        clock: clockRef.current,
        roomShared: sharedStateRef.current,
        savedBy: fbUser?.displayName || (selfRole === 'girl' ? 'Zus' : 'Piter'),
        savedRole: selfRole,
      });
      setActiveWorld(updated);
      setWorlds((prev) => prev.map((w) => (w.worldId === updated.worldId ? updated : w)));
      if (roomCodeRef.current) {
        clientRef.current?.sendWorldSync({
          worldId: updated.worldId,
          worldName: updated.name,
          inviteCode: updated.inviteCode,
          version: updated.version,
          clock: clockRef.current,
          storage: exported.storage,
        });
      }
      setWorldStatus(`Zapisano świat „${updated.name}” (v${updated.version}) dla obojga graczy!`);
      showToast(`💾 Zapisano wspólny świat „${updated.name}” (v${updated.version})`);
    } catch (err) {
      setWorldError(err instanceof Error ? err.message : 'Nie udało się zapisać świata.');
    } finally {
      setWorldBusy(false);
    }
  };

  const handleLoadWorld = (world: SharedWorldRecord) => {
    setActiveWorld(world);
    setWorldError(null);
    applyAndBroadcastWorld(world, true);
    setWorldStatus(`Wczytano świat „${world.name}” (Dzień ${world.day}, 🪙 ${world.coins})!`);
    showToast(`📂 Wczytano wspólny świat „${world.name}”!`);
  };

  const handleDeleteWorld = async (world: SharedWorldRecord) => {
    setWorldBusy(true);
    setWorldError(null);
    try {
      await deleteSharedWorld(world);
      setWorlds((prev) => prev.filter((w) => w.worldId !== world.worldId));
      setActiveWorld((prev) => (prev?.worldId === world.worldId ? null : prev));
      setWorldStatus(`Usunięto świat „${world.name}”.`);
    } catch (err) {
      setWorldError(err instanceof Error ? err.message : 'Nie udało się usunąć świata.');
    } finally {
      setWorldBusy(false);
    }
  };

  const handleSyncRoomNow = () => {
    if (!roomCodeRef.current) return;
    const exported = readExportedWorld();
    clientRef.current?.sendWorldSync({
      worldId: activeWorld?.worldId,
      worldName: activeWorld?.name || `Pokój ${roomCodeRef.current}`,
      inviteCode: activeWorld?.inviteCode,
      version: activeWorld?.version,
      clock: clockRef.current,
      storage: exported.storage,
    });
    setWorldStatus('Przesłano aktualny stan świata partnerowi w pokoju!');
    showToast('🔄 Zsynchronizowano stan świata z partnerem!');
  };

  return (
    <div className="relative h-[100dvh] w-screen overflow-hidden bg-[#0c0a0f]">
      <iframe
        ref={iframeRef}
        src={gameIframeSrc}
        title="ZusPiterWorld 2026"
        onLoad={attachBridgeHandlers}
        className="h-full w-full border-0 block"
        allow="autoplay; fullscreen"
      />

      <MultiplayerOverlay
        roomCode={roomCode}
        selfRole={selfRole}
        partner={partner}
        clock={clock}
        pingMs={pingMs}
        unreadCount={unreadCount}
        chatOpen={chatOpen}
        inviteOpen={inviteOpen}
        interactionsOpen={interactionsOpen}
        worldModalOpen={worldModalOpen}
        hubOpen={hubOpen}
        weatherEmoji={weather.emoji}
        weatherLabel={weather.label}
        hasActiveWorld={Boolean(activeWorld)}
        sameScene={sameScene}
        onAnchorChange={setDockAnchor}
        onOpenLobby={() => setLobbyOpen(true)}
        onToggleChat={handleToggleChat}
        onToggleInvite={handleToggleInvite}
        onToggleInteractions={handleToggleInteractions}
        onToggleHub={() => {
          setHubOpen((prev) => !prev);
          setChatOpen(false);
          setInviteOpen(false);
          setInteractionsOpen(false);
        }}
        onToggleWorldModal={() => {
          setWorldModalOpen((prev) => !prev);
          setWorldError(null);
          setWorldStatus(null);
        }}
        onFollowPartner={() => clientRef.current?.followPartner()}
        onSendEmote={handleSendEmote}
        onCoupleAction={handleCoupleAction}
        onSendGift={handleSendGift}
        onSleepTogether={() => {
          const next = computeSleepTargetClock(clockRef.current, Date.now());
          clockRef.current = next;
          setClock(next);
          if (roomCodeRef.current) {
            clientRef.current?.sleepTogether('sleep');
          }
          const bridge = getBridge();
          if (bridge?.triggerSleep) {
            bridge.triggerSleep(true);
          } else {
            bridge?.setClock(next, true);
          }
          showToast(`☀️ Przespano — Dzień ${next.day}, ${formatClock(next.mins)}!`);
        }}
      />

      <IncomingInviteBanner
        invite={activeInvite}
        onRespond={(inviteId, accept) => clientRef.current?.respondInvite(inviteId, accept)}
      />

      <InvitePanel
        open={inviteOpen}
        roomCode={roomCode}
        partnerOnline={Boolean(partner)}
        dockAnchor={dockAnchor}
        onClose={() => setInviteOpen(false)}
        onSendInvite={handleSendInvite}
      />

      <ChatDrawer
        open={chatOpen}
        messages={messages}
        selfRole={selfRole}
        partnerOnline={Boolean(partner)}
        dockAnchor={dockAnchor}
        onClose={() => setChatOpen(false)}
        onSend={handleSendChat}
        onEmote={handleSendEmote}
      />

      <LobbyModal
        open={lobbyOpen}
        initialRoomCode={initialRoomParam}
        initialRole={selfRole}
        roomCode={roomCode}
        error={lobbyError}
        onClose={() => setLobbyOpen(false)}
        onCreateRoom={handleCreateRoom}
        onJoinRoom={handleJoinRoom}
        onPlaySolo={() => setLobbyOpen(false)}
      />

      <SharedWorldModal
        open={worldModalOpen}
        user={fbUser}
        authReady={authReady}
        roomCode={roomCode}
        partnerOnline={Boolean(partner)}
        activeWorld={activeWorld}
        worlds={worlds}
        roomActiveWorldHint={roomActiveWorldHint}
        busy={worldBusy}
        error={worldError}
        statusMsg={worldStatus}
        onClose={() => setWorldModalOpen(false)}
        onSignInGoogle={handleSignInGoogle}
        onSignOut={handleSignOutGoogle}
        onCreateWorld={handleCreateWorld}
        onJoinWorldByCode={handleJoinWorldByCode}
        onSaveActiveWorld={handleSaveActiveWorld}
        onLoadWorld={handleLoadWorld}
        onDeleteWorld={handleDeleteWorld}
        onRefreshWorlds={handleRefreshWorlds}
        onSyncRoomNow={handleSyncRoomNow}
      />

      <PaintingStudioModal
        open={paintingOpen}
        online={Boolean(roomCode)}
        partnerOnline={Boolean(partner)}
        selfRole={selfRole}
        selfName={selfRole === 'girl' ? 'Zus' : 'Piter'}
        partnerName={partner ? partner.name : null}
        coopBgId={paintBgId}
        coopStrokes={paintStrokes}
        remoteMatch={paintMatch}
        partnerCursor={partnerPaintCursor}
        onClose={() => setPaintingOpen(false)}
        onSendCoopStroke={(stroke) => {
          setPaintStrokes((prev) => [...prev.slice(-449), stroke]);
          clientRef.current?.sendPaintStroke(stroke);
        }}
        onSendCoopCursor={(cursor) => {
          clientRef.current?.sendPaintCursor(cursor);
        }}
        onSendCoopAction={(action, opts) => {
          if (action === 'clear') setPaintStrokes([]);
          if (action === 'bg' && opts?.bgId) setPaintBgId(opts.bgId);
          clientRef.current?.sendPaintAction(action, opts);
        }}
        onSendMatchEvent={(payload) => {
          clientRef.current?.sendPaintMatch(payload);
        }}
        onReward={(coins, stars, lovePts, msg) => {
          getBridge()?.onPaintingReward?.(coins, stars, lovePts, msg);
          setDuoQuests((prev) => incrementDuoQuest(prev, 'paint_art', 1));
          if (roomCodeRef.current) {
            clientRef.current?.sendAction({ scope: 'quests', action: 'progress', data: { questId: 'paint_art', amount: 1 } });
          }
          showToast(msg);
        }}
        onHangInHome={(art) => {
          const slots: Array<'living_left' | 'living_center' | 'living_right' | 'bedroom_main'> = [
            'living_center',
            'living_left',
            'living_right',
            'bedroom_main',
          ];
          const used = new Set(homeDecor.wallArt.map((w) => w.slotId));
          const slotId = slots.find((s) => !used.has(s)) || 'living_center';
          const nextSlot = {
            slotId,
            paintingId: art.id,
            title: art.title,
            authorName: art.authorName,
            imageDataUrl: art.imageDataUrl,
            frameStyle: 'gold' as const,
            hungAt: Date.now(),
          };
          setHomeDecor((prev) => ({
            ...prev,
            wallArt: [...prev.wallArt.filter((w) => w.slotId !== slotId), nextSlot],
          }));
          if (roomCodeRef.current) {
            clientRef.current?.sendAction({ scope: 'decor', action: 'hang_art', data: nextSlot });
          }
          setChronicle((prev) => [
            createChronicleEntry({
              day: clockRef.current.day,
              title: `Obraz na ścianie: ${art.title}`,
              desc: `Powieszono w złotej ramie w Domu!`,
              category: 'art',
              emoji: '🖼️',
              imageDataUrl: art.imageDataUrl,
            }),
            ...prev,
          ].slice(0, 30));
          showToast(`🖼️ Powieszono „${art.title}” na ścianie Domu!`);
        }}
        onSellInArkadia={(art) => {
          const offer = computeArkadiaArtOffer(art.score || 74, weather.kind, completedNpcQuests['hayka'] ? 1 : 0);
          getBridge()?.grantEcosystemReward?.({
            coins: offer.price,
            stars: 25,
            lovePts: 8,
            msg: `🛍️ ${offer.collectorName} kupił(a) „${art.title}” za +${offer.price}🪙!`,
          });
          setDuoQuests((prev) => incrementDuoQuest(prev, 'arkadia_date', 1));
          if (roomCodeRef.current) {
            clientRef.current?.sendAction({ scope: 'quests', action: 'progress', data: { questId: 'arkadia_date', amount: 1 } });
          }
          showToast(`🛍️ Sprzedano w Arkadii za +${offer.price}🪙 (${offer.collectorName})!`);
        }}
      />

      <KitchenCoopModal
        open={kitchenOpen}
        online={Boolean(roomCode)}
        partnerOnline={Boolean(partner)}
        selfRole={selfRole}
        partnerName={partner ? partner.name : null}
        harvest={getBridge()?.getGardenHarvest?.() || {}}
        remoteSession={cookingSession}
        activeBuffs={activeBuffs}
        onClose={() => setKitchenOpen(false)}
        onDispatchCooking={(action, data) => {
          clientRef.current?.sendAction({ scope: 'cooking', action, data });
        }}
        onCompleteDish={({ recipe, stars, quality, duoBonus, consumedHarvest, giftToNpc }) => {
          if (consumedHarvest.length > 0) {
            getBridge()?.consumeGardenHarvest?.(consumedHarvest);
          }
          const newBuff: ActiveFoodBuff = {
            id: `buff_${recipe.buffKind}`,
            recipeId: recipe.id,
            name: recipe.name,
            emoji: recipe.emoji,
            kind: recipe.buffKind,
            label: recipe.buffLabel,
            expiresAt: Date.now() + recipe.buffDurationSec * 1000,
          };
          setActiveBuffs((prev) => [...prev.filter((b) => b.kind !== recipe.buffKind), newBuff]);
          setDuoQuests((prev) => incrementDuoQuest(prev, 'cook_together', 1));
          if (!roomCodeRef.current) {
            setChronicle((prev) => [
              createChronicleEntry({
                day: clockRef.current.day,
                title: `Kuchnia 2P: ${recipe.name}`,
                desc: `Ugotowano na ${stars}★ (${quality}%)${duoBonus ? ' z bonusem pary!' : ''}`,
                category: 'cooking',
                emoji: recipe.emoji,
              }),
              ...prev,
            ].slice(0, 30));
          }
          getBridge()?.grantEcosystemReward?.({
            coins: Math.round(recipe.coinValue * (0.6 + stars * 0.2)),
            stars: 20 * stars,
            lovePts: duoBonus ? 18 : 10,
            hunger: giftToNpc ? 15 : recipe.hungerRestore,
            energy: giftToNpc ? 15 : recipe.energyRestore,
            npcId: giftToNpc ? 'olka' : undefined,
            npcRelPts: giftToNpc ? recipe.npcLoveBonus : 0,
            msg: giftToNpc
              ? `🎁 Podarowano „${recipe.name}” mieszkańcom (+${recipe.npcLoveBonus} relacji)!`
              : `🍳 ${recipe.name} (${stars}★) — aktywowano premię: ${recipe.buffLabel}!`,
          });
          showToast(
            giftToNpc
              ? `🎁 Podarowano „${recipe.name}” (+${recipe.npcLoveBonus} relacji)!`
              : `🍳 ${recipe.name} (${stars}★) — aktywowano buff!`
          );
        }}
      />

      <WorldHubModal
        open={hubOpen}
        initialTab={hubInitialTab}
        online={Boolean(roomCode)}
        partnerOnline={Boolean(partner)}
        selfRole={selfRole}
        partnerName={partner ? partner.name : null}
        day={clock.day}
        mins={clock.mins}
        coins={getBridge()?.exportWorldSave?.().coins ?? 50}
        weather={weather}
        duoQuests={duoQuests}
        tournament={tournament}
        homeDecor={homeDecor}
        chronicle={chronicle}
        savedPaintings={(() => {
          try {
            const raw = window.localStorage.getItem('arrakis_paintings_v1');
            if (!raw) return [] as SavedArtworkItem[];
            const arr = JSON.parse(raw);
            return Array.isArray(arr)
              ? arr.map((p: { id: string; title: string; authorLabel?: string; imageDataUrl: string; score?: number; createdAt: number }) => ({
                  id: p.id,
                  title: p.title,
                  authorName: p.authorLabel || 'Zus & Piter',
                  imageDataUrl: p.imageDataUrl,
                  score: p.score,
                  createdAt: p.createdAt,
                }))
              : [];
          } catch {
            return [] as SavedArtworkItem[];
          }
        })()}
        completedNpcQuests={completedNpcQuests}
        onClose={() => setHubOpen(false)}
        onCycleWeather={() => {
          const order: WeatherKind[] = ['sunny', 'rain', 'snow', 'golden_hour'];
          const nextKind = order[(order.indexOf(weather.kind) + 1) % order.length];
          const nextWeather = { ...WEATHER_DEFS[nextKind], changedAt: Date.now() };
          setWeather(nextWeather);
          if (roomCodeRef.current) {
            clientRef.current?.sendAction({ scope: 'weather', action: 'cycle' });
          }
          showToast(`${nextWeather.emoji} Pogoda: ${nextWeather.label}`);
        }}
        onClaimQuest={(questId, rewardCoins, rewardLove, unlockDecorId) => {
          setDuoQuests((prev) => ({ ...prev, claimed: { ...prev.claimed, [questId]: true } }));
          if (unlockDecorId) {
            setHomeDecor((prev) =>
              prev.ownedIds.includes(unlockDecorId) ? prev : { ...prev, ownedIds: [...prev.ownedIds, unlockDecorId] }
            );
          }
          if (roomCodeRef.current) {
            clientRef.current?.sendAction({ scope: 'quests', action: 'claim', data: { questId, unlockDecorId } });
          }
          getBridge()?.grantEcosystemReward?.({
            coins: rewardCoins,
            stars: 40,
            lovePts: rewardLove,
            msg: `🏅 Odebrano kontrakt dnia: +${rewardCoins}🪙 +${rewardLove}♥!`,
          });
          showToast(`🏅 Odebrano nagrodę: +${rewardCoins}🪙 +${rewardLove}♥!`);
        }}
        onStartTournament={(stageCount) => {
          const gp = createTournament(stageCount);
          setTournament(gp);
          if (roomCodeRef.current) {
            clientRef.current?.sendAction({ scope: 'tournament', action: 'start', data: { stageCount } });
          }
          showToast(`🏆 Wystartowało Grand Prix Par (${stageCount} konkurencje)!`);
        }}
        onLaunchTournamentStage={(scene, stageId) => {
          setHubOpen(false);
          if (stageId === 'paint') {
            getBridge()?.enterScene('home', 'living');
            setPaintingOpen(true);
          } else if (stageId === 'kitchen') {
            getBridge()?.enterScene('home', 'kitchen');
            setKitchenOpen(true);
          } else {
            getBridge()?.enterScene(scene);
          }
        }}
        onRecordDemoStage={(girlPts, boyPts) => {
          if (!tournament) return;
          const updated = recordTournamentStage(tournament, girlPts, boyPts);
          setTournament(updated);
          if (roomCodeRef.current) {
            clientRef.current?.sendAction({ scope: 'tournament', action: 'stage_result', data: { girlPts, boyPts } });
          }
          if (updated.phase === 'finished') {
            const trophyId = updated.trophyId;
            setHomeDecor((prev) => ({
              ...prev,
              trophies: prev.trophies.includes(trophyId) ? prev.trophies : [...prev.trophies, trophyId],
              ownedIds: prev.ownedIds.includes(trophyId) ? prev.ownedIds : [...prev.ownedIds, trophyId],
            }));
            getBridge()?.grantEcosystemReward?.({
              coins: 85,
              stars: 100,
              lovePts: 30,
              msg: '🏆 Ukończono Grand Prix Par! Puchar trafił do Domu (+85🪙)!',
            });
            showToast('🏆 Grand Prix zakończone! Puchar dodany do Domu!');
          }
        }}
        onEndTournament={() => {
          setTournament(null);
          if (roomCodeRef.current) {
            clientRef.current?.sendAction({ scope: 'tournament', action: 'end' });
          }
        }}
        onCompleteNpcQuest={(npcId, rewardCoins, relPts) => {
          setCompletedNpcQuests((prev) => ({ ...prev, [npcId]: true }));
          getBridge()?.grantEcosystemReward?.({
            coins: rewardCoins,
            stars: 35,
            lovePts: 10,
            npcId,
            npcRelPts: relPts,
            msg: `✨ Ukończono zadanie mieszkańca (+${rewardCoins}🪙, odblokowano stały profit)!`,
          });
          showToast(`✨ Zadanie ukończone (+${rewardCoins}🪙) — profit aktywny!`);
        }}
        onTravelScene={(scene) => {
          getBridge()?.enterScene(scene);
        }}
        onBuyDecor={(itemId, price) => {
          setHomeDecor((prev) =>
            prev.ownedIds.includes(itemId) ? prev : { ...prev, ownedIds: [...prev.ownedIds, itemId] }
          );
          if (roomCodeRef.current) {
            clientRef.current?.sendAction({ scope: 'decor', action: 'buy', data: { itemId } });
          }
          getBridge()?.grantEcosystemReward?.({
            coins: -price,
            msg: `🛋️ Kupiono dekorację do Domu (-${price}🪙)! Ustaw ją w trybie Dekoruj.`,
          });
          showToast(`🛋️ Kupiono dekorację! Ustaw ją w Domu.`);
        }}
        onHangPaintingInHome={(art, slotId) => {
          const nextSlot = {
            slotId,
            paintingId: art.id,
            title: art.title,
            authorName: art.authorName,
            imageDataUrl: art.imageDataUrl,
            frameStyle: 'gold' as const,
            hungAt: Date.now(),
          };
          setHomeDecor((prev) => ({
            ...prev,
            wallArt: [...prev.wallArt.filter((w) => w.slotId !== slotId), nextSlot],
          }));
          if (roomCodeRef.current) {
            clientRef.current?.sendAction({ scope: 'decor', action: 'hang_art', data: nextSlot });
          }
          showToast(`🖼️ Obraz „${art.title}” wisi teraz na ścianie Domu!`);
        }}
        onSellPaintingInArkadia={(art, price, collectorName) => {
          getBridge()?.grantEcosystemReward?.({
            coins: price,
            stars: 25,
            lovePts: 8,
            msg: `🛍️ ${collectorName} kupił(a) obraz za +${price}🪙!`,
          });
          setDuoQuests((prev) => incrementDuoQuest(prev, 'arkadia_date', 1));
          if (roomCodeRef.current) {
            clientRef.current?.sendAction({ scope: 'quests', action: 'progress', data: { questId: 'arkadia_date', amount: 1 } });
          }
          showToast(`🛍️ Sprzedano w Arkadii za +${price}🪙!`);
        }}
        onAddMemoryNote={(title, desc) => {
          const entry = createChronicleEntry({
            day: clockRef.current.day,
            title,
            desc,
            category: 'love',
            emoji: '💖',
          });
          setChronicle((prev) => [entry, ...prev].slice(0, 30));
          if (roomCodeRef.current) {
            clientRef.current?.sendAction({
              scope: 'chronicle',
              action: 'add',
              data: { title, desc, category: 'love', emoji: '💖' },
            });
          }
          showToast('📖 Dodano wpis do wspólnej Kroniki Świata!');
        }}
      />

      <VisionElfModal
        open={visionOpen}
        worldContext={{
          playerName: selfRole === 'boy' ? 'Piter' : 'Zus',
          day: clock.day,
          timeText: formatClock(clock.mins),
          weather: weather?.label,
        }}
        onClose={() => setVisionOpen(false)}
        onReply={(replyText) => {
          getBridge()?.setVisionBubble?.(replyText);
        }}
      />

      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="zpw-panel zpw-pop-in pointer-events-none fixed left-1/2 top-14 z-50 max-w-[min(420px,calc(100vw-24px))] -translate-x-1/2 truncate rounded-full px-4 py-2 text-xs font-semibold text-[#faf6ef]"
        >
          {toast}
        </div>
      )}
    </div>
  );
}
