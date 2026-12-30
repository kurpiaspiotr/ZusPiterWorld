import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  MessageSquare,
  Send,
  Users,
  HeartHandshake,
  Navigation,
  Gift,
  Camera,
  Moon,
  ChevronDown,
  ChevronUp,
  GripVertical,
  Cloud,
  Trophy,
} from 'lucide-react';
import {
  QUICK_EMOTES,
  SCENE_CATALOG,
  formatClock,
  getDayPeriod,
  type HeroRole,
  type RoomPlayer,
  type WorldClock,
} from '../shared/mpLogic.ts';
import {
  DOCK_POS_STORAGE_KEY,
  clampDockPosition,
  computePopoverPlacement,
  getDefaultDockPosition,
  isDragExceeded,
  parseStoredDockPosition,
  type DockPoint,
  type RectSize,
} from '../shared/dockLayout.ts';

export interface DockAnchor {
  pos: DockPoint;
  size: RectSize;
}

interface MultiplayerOverlayProps {
  roomCode: string | null;
  selfRole: HeroRole;
  partner: RoomPlayer | null;
  clock: WorldClock;
  pingMs: number;
  unreadCount: number;
  chatOpen: boolean;
  inviteOpen: boolean;
  interactionsOpen: boolean;
  worldModalOpen: boolean;
  hubOpen: boolean;
  weatherEmoji: string;
  weatherLabel: string;
  hasActiveWorld: boolean;
  sameScene: boolean;
  onAnchorChange?: (anchor: DockAnchor) => void;
  onOpenLobby: () => void;
  onToggleChat: () => void;
  onToggleInvite: () => void;
  onToggleInteractions: () => void;
  onToggleWorldModal: () => void;
  onToggleHub: () => void;
  onFollowPartner: () => void;
  onSendEmote: (emoteId: string, emoji: string, label: string) => void;
  onCoupleAction: (mode: string) => void;
  onSendGift: () => void;
  onSleepTogether: () => void;
}

function readViewport(): RectSize {
  if (typeof window === 'undefined') return { width: 1280, height: 720 };
  return { width: window.innerWidth, height: window.innerHeight };
}

export const MultiplayerOverlay: React.FC<MultiplayerOverlayProps> = ({
  roomCode,
  selfRole,
  partner,
  clock,
  pingMs,
  unreadCount,
  chatOpen,
  inviteOpen,
  interactionsOpen,
  worldModalOpen,
  hubOpen,
  weatherEmoji,
  weatherLabel,
  hasActiveWorld,
  sameScene,
  onAnchorChange,
  onOpenLobby,
  onToggleChat,
  onToggleInvite,
  onToggleInteractions,
  onToggleWorldModal,
  onToggleHub,
  onFollowPartner,
  onSendEmote,
  onCoupleAction,
  onSendGift,
  onSleepTogether,
}) => {
  const [collapsed, setCollapsed] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [dockPos, setDockPos] = useState<DockPoint | null>(() => {
    try {
      return parseStoredDockPosition(window.localStorage.getItem(DOCK_POS_STORAGE_KEY));
    } catch {
      return null;
    }
  });
  const [dockSize, setDockSize] = useState<RectSize>({ width: 290, height: 34 });
  const [viewport, setViewport] = useState<RectSize>(readViewport);

  const dockRef = useRef<HTMLDivElement | null>(null);
  const hasCustomPosRef = useRef<boolean>(dockPos !== null);
  const latestPosRef = useRef<DockPoint | null>(dockPos);
  const latestSizeRef = useRef<RectSize>(dockSize);
  const lastEmittedAnchorRef = useRef<DockAnchor | null>(null);
  const lastHandleTapRef = useRef<number>(0);
  const suppressClickRef = useRef<boolean>(false);
  const dragStateRef = useRef<{
    pointerId: number;
    startPointer: DockPoint;
    startPos: DockPoint;
    isHandle: boolean;
    moved: boolean;
  } | null>(null);

  const period = getDayPeriod(clock.mins);
  const partnerScene = partner ? SCENE_CATALOG[partner.snapshot.scene] : null;

  const emitAnchor = useCallback(
    (pos: DockPoint, size: RectSize) => {
      const prev = lastEmittedAnchorRef.current;
      if (
        prev &&
        Math.abs(prev.pos.x - pos.x) < 0.5 &&
        Math.abs(prev.pos.y - pos.y) < 0.5 &&
        Math.abs(prev.size.width - size.width) < 0.5 &&
        Math.abs(prev.size.height - size.height) < 0.5
      ) {
        return;
      }
      const anchor: DockAnchor = { pos, size };
      lastEmittedAnchorRef.current = anchor;
      onAnchorChange?.(anchor);
    },
    [onAnchorChange]
  );

  const measureAndClamp = useCallback(
    (candidate: DockPoint | null) => {
      const el = dockRef.current;
      const vp = readViewport();
      setViewport((prev) =>
        prev.width === vp.width && prev.height === vp.height ? prev : vp
      );
      const rect = el ? el.getBoundingClientRect() : null;
      const size: RectSize =
        rect && rect.width > 0 ? { width: rect.width, height: rect.height } : latestSizeRef.current;
      latestSizeRef.current = size;
      setDockSize((prev) =>
        Math.abs(prev.width - size.width) < 1 && Math.abs(prev.height - size.height) < 1 ? prev : size
      );
      const nextPos = candidate
        ? clampDockPosition(candidate, size, vp)
        : getDefaultDockPosition(size, vp, 10);
      latestPosRef.current = nextPos;
      setDockPos((prev) =>
        prev && Math.abs(prev.x - nextPos.x) < 0.5 && Math.abs(prev.y - nextPos.y) < 0.5
          ? prev
          : nextPos
      );
      emitAnchor(nextPos, size);
    },
    [emitAnchor]
  );

  // Measure dock size & keep clamped on mount, collapse toggle, partner/room state changes
  useLayoutEffect(() => {
    measureAndClamp(hasCustomPosRef.current ? latestPosRef.current : null);
  }, [collapsed, roomCode, Boolean(partner), sameScene, unreadCount, measureAndClamp]);

  // Keep dock safely inside viewport on window resize without calling setState inside a state updater
  useEffect(() => {
    const onResize = () => {
      measureAndClamp(hasCustomPosRef.current ? latestPosRef.current : null);
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [measureAndClamp]);

  const persistPos = (pos: DockPoint) => {
    try {
      window.localStorage.setItem(DOCK_POS_STORAGE_KEY, JSON.stringify(pos));
    } catch {
      // ignore storage quota errors
    }
  };

  const resetToDefault = () => {
    hasCustomPosRef.current = false;
    try {
      window.localStorage.removeItem(DOCK_POS_STORAGE_KEY);
    } catch {
      // ignore
    }
    measureAndClamp(null);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    const target = e.target as HTMLElement | null;
    const isHandle = Boolean(target?.closest('[data-dock-handle="true"]'));
    // Allow dragging immediately from the handle, or from anywhere on the dock (with threshold)
    const el = dockRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const startPos: DockPoint = { x: rect.left, y: rect.top };

    // On interactive buttons, let handle drag or threshold-guarded drag work without blocking focus
    if (!isHandle && target?.closest('button') && e.pointerType === 'mouse') {
      // Still allow dragging if user holds & moves past threshold on dock buttons
    }

    dragStateRef.current = {
      pointerId: e.pointerId,
      startPointer: { x: e.clientX, y: e.clientY },
      startPos,
      isHandle,
      moved: false,
    };
    if (isHandle) {
      el.setPointerCapture?.(e.pointerId);
      setDragging(true);
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const ds = dragStateRef.current;
    if (!ds || ds.pointerId !== e.pointerId) return;
    const el = dockRef.current;
    if (!el) return;

    const current = { x: e.clientX, y: e.clientY };
    if (!ds.moved) {
      if (!isDragExceeded(ds.startPointer, current)) return;
      ds.moved = true;
      suppressClickRef.current = true;
      el.setPointerCapture?.(e.pointerId);
      setDragging(true);
    }

    const rect = el.getBoundingClientRect();
    const size: RectSize = { width: rect.width, height: rect.height };
    const vp = readViewport();
    const nextPos = clampDockPosition(
      {
        x: ds.startPos.x + (current.x - ds.startPointer.x),
        y: ds.startPos.y + (current.y - ds.startPointer.y),
      },
      size,
      vp
    );
    hasCustomPosRef.current = true;
    latestPosRef.current = nextPos;
    latestSizeRef.current = size;
    setDockSize((prev) =>
      Math.abs(prev.width - size.width) < 1 && Math.abs(prev.height - size.height) < 1 ? prev : size
    );
    setDockPos(nextPos);
    emitAnchor(nextPos, size);
  };

  const finishDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    const ds = dragStateRef.current;
    if (!ds || ds.pointerId !== e.pointerId) return;
    dragStateRef.current = null;
    setDragging(false);
    dockRef.current?.releasePointerCapture?.(e.pointerId);
    if (ds.moved && latestPosRef.current) {
      lastHandleTapRef.current = 0;
      persistPos(latestPosRef.current);
      // Clear click suppression right after the synthetic click tick
      setTimeout(() => {
        suppressClickRef.current = false;
      }, 60);
    } else {
      suppressClickRef.current = false;
      if (ds.isHandle) {
        const now = Date.now();
        if (now - lastHandleTapRef.current < 360) {
          lastHandleTapRef.current = 0;
          resetToDefault();
        } else {
          lastHandleTapRef.current = now;
        }
      }
    }
  };

  const handleClickCapture = (e: React.MouseEvent<HTMLDivElement>) => {
    if (suppressClickRef.current) {
      e.preventDefault();
      e.stopPropagation();
    }
  };

  const safePos = dockPos ?? getDefaultDockPosition(dockSize, viewport, 10);
  const interactionsPlacement = computePopoverPlacement(
    safePos,
    dockSize,
    { width: Math.min(324, viewport.width - 16), height: 310 },
    viewport
  );

  const statusDotClass =
    roomCode && partner
      ? 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.7)]'
      : roomCode
        ? 'bg-amber-400 shadow-[0_0_8px_rgba(251,191,36,0.55)]'
        : 'bg-zinc-400';

  return (
    <>
      {/* Freely draggable 2026 obsidian floating dock */}
      <div
        ref={dockRef}
        data-floating-dock="true"
        data-dragging={dragging ? 'true' : 'false'}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={finishDrag}
        onPointerCancel={finishDrag}
        onClickCapture={handleClickCapture}
        style={{
          left: `${safePos.x}px`,
          top: `${safePos.y}px`,
          touchAction: 'none',
        }}
        className={`zpw-dock-glass fixed z-30 flex max-w-[calc(100vw-16px)] select-none items-center rounded-full text-[#faf6ef] ${
          dragging ? 'cursor-grabbing scale-[1.02]' : ''
        }`}
      >
        {/* Drag Handle — double-click resets position to bottom-center */}
        <div
          data-dock-handle="true"
          onDoubleClick={resetToDefault}
          title="Przeciągnij, aby przesunąć pasek · Kliknij dwukrotnie, aby wyśrodkować"
          aria-label="Uchwyt przesuwania paska online"
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') resetToDefault();
          }}
          className={`flex shrink-0 items-center justify-center rounded-l-full py-1.5 pl-2 pr-1 text-[#e8c987]/55 hover:text-[#f6e1ad] transition ${
            dragging ? 'cursor-grabbing text-[#f6e1ad]' : 'cursor-grab'
          }`}
        >
          <GripVertical className="h-3.5 w-3.5" />
        </div>

        {collapsed ? (
          <button
            type="button"
            onClick={() => setCollapsed(false)}
            data-expand-dock="true"
            title="Rozwiń pasek online"
            className="inline-flex h-7 items-center gap-1.5 rounded-r-full pr-2.5 pl-0.5 text-[11px] font-semibold text-[#faf6ef]/92 hover:text-white cursor-pointer"
          >
            <span className={`h-1.5 w-1.5 rounded-full ${statusDotClass}`} />
            <span className="font-mono tabular-nums tracking-tight text-[#f6e1ad]">
              {formatClock(clock.mins)}
            </span>
            {unreadCount > 0 && (
              <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-[#f472b6] px-1 text-[9px] font-extrabold text-[#120b12] tabular-nums">
                {unreadCount > 9 ? '9+' : unreadCount}
              </span>
            )}
            <ChevronUp className="h-3.5 w-3.5 text-[#e8c987]/80" />
          </button>
        ) : (
          <div className="zpw-no-scrollbar flex max-w-[calc(100vw-46px)] items-center gap-0.5 overflow-x-auto pr-1.5 py-1">
            {/* Compact 15-min Clock + Live Weather */}
            <div
              className="flex shrink-0 items-center gap-1.5 px-2 text-xs font-semibold"
              title={`Dzień ${clock.day} · ${weatherLabel} · 1 doba = 15 minut realnego czasu`}
            >
              <span className="text-xs leading-none">{weatherEmoji || period.emoji}</span>
              <span className="font-mono tabular-nums text-[#f6e1ad]" data-testid="dock-clock">
                D{clock.day} {formatClock(clock.mins)}
              </span>
              <button
                type="button"
                onClick={onSleepTogether}
                data-testid="dock-sleep-btn"
                title="Prześpij się (noc do 07:00, w dzień +7h)"
                aria-label="Prześpij noc"
                className="flex h-8 w-8 items-center justify-center rounded-full text-[#e8c987]/75 hover:bg-white/10 hover:text-white transition cursor-pointer"
              >
                <Moon className="h-3.5 w-3.5" />
              </button>
            </div>

            <div className="h-4 w-px shrink-0 bg-white/12" />

            {/* Room / Lobby Trigger */}
            <button
              type="button"
              onClick={onOpenLobby}
              data-open-lobby="true"
              title={
                roomCode
                  ? `Pokój ${roomCode}${pingMs > 0 ? ` (${pingMs} ms)` : ''}`
                  : 'Otwórz lobby 2 graczy'
              }
              className="flex shrink-0 items-center gap-1.5 rounded-full px-2 py-1 text-[11px] font-semibold text-[#faf6ef] hover:bg-white/10 transition cursor-pointer"
            >
              <span className={`h-1.5 w-1.5 rounded-full ${statusDotClass}`} />
              <Users className="h-3 w-3 text-[#e8c987]" />
              <span className={roomCode ? 'font-mono tracking-wider' : ''}>
                {roomCode ? roomCode : '2P'}
              </span>
            </button>

            {partner && !sameScene && partnerScene && (
              <button
                type="button"
                onClick={onFollowPartner}
                data-follow-partner="true"
                title={`Dołącz do ${partner.name} (${partnerScene.label})`}
                className="inline-flex shrink-0 items-center gap-1 rounded-full bg-sky-500/20 border border-sky-400/35 px-2 py-1 text-[10px] font-bold text-sky-200 hover:bg-sky-500/30 transition cursor-pointer"
              >
                <Navigation className="h-2.5 w-2.5" />
                <span>{partnerScene.emoji}</span>
              </button>
            )}

            <div className="h-3.5 w-px shrink-0 bg-white/12" />

            {/* Invite */}
            <button
              type="button"
              data-toggle-invite="true"
              onClick={onToggleInvite}
              title="Zaproś partnera"
              aria-label="Zaproś partnera"
              className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-1 text-[11px] font-semibold transition cursor-pointer ${
                inviteOpen
                  ? 'bg-[#e8c987] text-[#141016] shadow-[0_2px_10px_rgba(232,201,135,0.35)]'
                  : 'text-[#faf6ef]/90 hover:bg-white/10 hover:text-white'
              }`}
            >
              <Send className="h-3 w-3" />
              <span className="hidden sm:inline">Zaproś</span>
            </button>

            {/* Interactions */}
            {partner && (
              <button
                type="button"
                onClick={onToggleInteractions}
                data-toggle-interactions="true"
                title={`Interakcje z ${partner.name}`}
                aria-label={`Interakcje z ${partner.name}`}
                className={`inline-flex shrink-0 items-center justify-center rounded-full px-2 py-1 text-[11px] font-semibold transition cursor-pointer ${
                  interactionsOpen
                    ? 'bg-[#f472b6] text-[#1a0d16] shadow-[0_2px_10px_rgba(244,114,182,0.4)]'
                    : 'text-pink-200 hover:bg-pink-400/15'
                }`}
              >
                <HeartHandshake className="h-3.5 w-3.5" />
              </button>
            )}

            {/* Chat */}
            <button
              type="button"
              data-toggle-chat="true"
              onClick={onToggleChat}
              title="Czat tekstowy"
              aria-label="Czat tekstowy"
              className={`relative inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-1 text-[11px] font-semibold transition cursor-pointer ${
                chatOpen
                  ? 'bg-[#e8c987] text-[#141016] shadow-[0_2px_10px_rgba(232,201,135,0.35)]'
                  : 'text-[#faf6ef]/90 hover:bg-white/10 hover:text-white'
              }`}
            >
              <MessageSquare className="h-3 w-3" />
              <span className="hidden sm:inline">Czat</span>
              {unreadCount > 0 && (
                <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-[#f472b6] px-1 text-[9px] font-extrabold text-[#120b12] tabular-nums">
                  {unreadCount > 9 ? '9+' : unreadCount}
                </span>
              )}
            </button>

            {/* World Hub: Kontrakty 2P, Turniej Par, Pogoda, Kronika */}
            <button
              type="button"
              data-toggle-world-hub="true"
              onClick={onToggleHub}
              title="Centrum Świata: Kontrakty 2P, Turniej Par, Pogoda, Kronika"
              aria-label="Centrum Świata"
              className={`relative inline-flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold transition cursor-pointer ${
                hubOpen
                  ? 'bg-[#e8c987] text-[#141016] shadow-[0_2px_10px_rgba(232,201,135,0.35)]'
                  : 'text-[#f6e1ad] hover:bg-white/10 hover:text-white'
              }`}
            >
              <Trophy className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Centrum</span>
            </button>

            {/* Shared 2P World Save */}
            <button
              type="button"
              data-toggle-world-save="true"
              onClick={onToggleWorldModal}
              title="Wspólny zapis świata 2 graczy"
              aria-label="Wspólny zapis świata 2 graczy"
              className={`relative inline-flex min-h-[36px] shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold transition cursor-pointer ${
                worldModalOpen
                  ? 'bg-[#e8c987] text-[#141016] shadow-[0_2px_10px_rgba(232,201,135,0.35)]'
                  : 'text-[#faf6ef]/90 hover:bg-white/10 hover:text-white'
              }`}
            >
              <Cloud className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Zapis</span>
              {hasActiveWorld && (
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.85)]" />
              )}
            </button>

            {/* Collapse */}
            <button
              type="button"
              onClick={() => setCollapsed(true)}
              data-collapse-dock="true"
              title="Zwiń pasek"
              aria-label="Zwiń pasek"
              className="ml-0.5 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[#e8c987]/65 hover:bg-white/10 hover:text-white transition cursor-pointer"
            >
              <ChevronDown className="h-4 w-4" />
            </button>
          </div>
        )}
      </div>

      {/* Smart-anchored 2P Interactions Popover */}
      {interactionsOpen && partner && (
        <div
          className="zpw-panel zpw-pop-in fixed z-40 w-[min(324px,calc(100vw-16px))] overflow-y-auto rounded-2xl p-3.5 text-[#faf6ef] zpw-scroll"
          style={{
            left: `${interactionsPlacement.left}px`,
            top: `${interactionsPlacement.top}px`,
            maxHeight: `${interactionsPlacement.maxHeight}px`,
          }}
          role="dialog"
          aria-label="Interakcje 2 graczy"
        >
          <div className="mb-2.5 flex items-center justify-between text-[11px] font-semibold tracking-wide text-[#e8c987]">
            <span>
              {selfRole === 'girl' ? 'Zus' : 'Piter'} → {partner.name}
            </span>
            <span className="text-[10px] font-medium text-emerald-300/85">● Na żywo</span>
          </div>
          <div className="mb-3 grid grid-cols-4 gap-1.5">
            {QUICK_EMOTES.map((em) => (
              <button
                key={em.id}
                type="button"
                onClick={() => onSendEmote(em.id, em.emoji, em.label)}
                className="flex flex-col items-center rounded-xl border border-white/10 bg-white/[0.04] px-1 py-2 hover:border-[#e8c987]/45 hover:bg-white/[0.08] active:scale-95 cursor-pointer transition"
              >
                <span className="text-lg leading-none">{em.emoji}</span>
                <span className="mt-1 text-[9.5px] font-medium text-[#faf6ef]/75">{em.label}</span>
              </button>
            ))}
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={() => onCoupleAction('hug')}
              className="rounded-xl border border-pink-400/25 bg-pink-500/12 px-2.5 py-2 text-[11px] font-semibold text-pink-200 hover:bg-pink-500/22 active:scale-[0.98] transition cursor-pointer"
            >
              🤗 Przytul
            </button>
            <button
              type="button"
              onClick={() => onCoupleAction('kiss')}
              className="rounded-xl border border-pink-400/25 bg-pink-500/12 px-2.5 py-2 text-[11px] font-semibold text-pink-200 hover:bg-pink-500/22 active:scale-[0.98] transition cursor-pointer"
            >
              💋 Buziak
            </button>
            <button
              type="button"
              onClick={() => onCoupleAction('dance')}
              className="rounded-xl border border-[#e8c987]/25 bg-[#e8c987]/10 px-2.5 py-2 text-[11px] font-semibold text-[#f6e1ad] hover:bg-[#e8c987]/20 active:scale-[0.98] transition cursor-pointer"
            >
              💃 Taniec
            </button>
            <button
              type="button"
              onClick={() => onCoupleAction('polaroid')}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-sky-400/25 bg-sky-500/12 px-2.5 py-2 text-[11px] font-semibold text-sky-200 hover:bg-sky-500/22 active:scale-[0.98] transition cursor-pointer"
            >
              <Camera className="h-3.5 w-3.5" />
              <span>Selfie</span>
            </button>
            <button
              type="button"
              onClick={onSendGift}
              className="zpw-btn-primary col-span-2 inline-flex items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-[11px] font-bold cursor-pointer"
            >
              <Gift className="h-3.5 w-3.5" />
              <span>Wyślij prezent (+5 monet)</span>
            </button>
          </div>
        </div>
      )}
    </>
  );
};
