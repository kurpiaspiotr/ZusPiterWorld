import React, { useState } from 'react';
import { Send, X, Check, Ban, Copy } from 'lucide-react';
import {
  ARKADIA_ZONES,
  HOME_ROOMS,
  INVITE_SCENES,
  SCENE_CATALOG,
  type SceneId,
  type SceneInvite,
} from '../shared/mpLogic.ts';
import { computePopoverPlacement, type DockPoint, type RectSize } from '../shared/dockLayout.ts';

interface InvitePanelProps {
  open: boolean;
  roomCode: string | null;
  partnerOnline: boolean;
  dockAnchor?: { pos: DockPoint; size: RectSize } | null;
  onClose: () => void;
  onSendInvite: (scene: SceneId, subScene?: string) => void;
}

export const InvitePanel: React.FC<InvitePanelProps> = ({
  open,
  roomCode,
  partnerOnline,
  dockAnchor,
  onClose,
  onSendInvite,
}) => {
  const [selectedScene, setSelectedScene] = useState<SceneId>('2p');
  const [homeRoom, setHomeRoom] = useState<string>('garden');
  const [arkZone, setArkZone] = useState<string>('atrium');
  const [coopLevel, setCoopLevel] = useState<number>(0);
  const [copied, setCopied] = useState(false);

  if (!open) return null;

  const vp =
    typeof window !== 'undefined'
      ? { width: window.innerWidth, height: window.innerHeight }
      : { width: 1280, height: 720 };

  const placement = dockAnchor
    ? computePopoverPlacement(
        dockAnchor.pos,
        dockAnchor.size,
        { width: Math.min(368, vp.width - 16), height: 420 },
        vp
      )
    : null;

  const mainScenes = INVITE_SCENES.filter((id) => SCENE_CATALOG[id].group === 'main');
  const miniScenes = INVITE_SCENES.filter((id) => SCENE_CATALOG[id].group === 'minigame');

  const shareUrl = roomCode
    ? `${window.location.origin}${window.location.pathname}?room=${encodeURIComponent(roomCode)}`
    : '';

  const handleCopy = async () => {
    if (!shareUrl) return;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  const handleSend = () => {
    const subScene =
      selectedScene === 'home'
        ? homeRoom
        : selectedScene === 'arkadia'
          ? arkZone
          : selectedScene === '2p'
            ? String(coopLevel)
            : undefined;
    onSendInvite(selectedScene, subScene);
    onClose();
  };

  const renderSceneBtn = (sceneId: SceneId) => {
    const meta = SCENE_CATALOG[sceneId];
    const active = selectedScene === sceneId;
    return (
      <button
        key={sceneId}
        type="button"
        onClick={() => setSelectedScene(sceneId)}
        className={`flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-left text-[11px] font-semibold transition cursor-pointer ${
          active
            ? 'border-[#e8c987]/70 bg-[#e8c987]/18 text-[#fff6e0] shadow-[inset_0_1px_0_rgba(255,245,220,0.2)]'
            : 'border-white/[0.08] bg-white/[0.03] text-[#faf6ef]/78 hover:border-white/20 hover:bg-white/[0.07]'
        }`}
      >
        <span className="shrink-0">{meta.emoji}</span>
        <span className="truncate">{meta.shortLabel}</span>
      </button>
    );
  };

  return (
    <div
      className="zpw-panel zpw-pop-in zpw-scroll fixed z-40 w-[min(368px,calc(100vw-16px))] overflow-y-auto rounded-2xl p-3.5 text-[#faf6ef]"
      style={
        placement
          ? {
              left: `${placement.left}px`,
              top: `${placement.top}px`,
              maxHeight: `${placement.maxHeight}px`,
            }
          : {
              bottom: '56px',
              left: '50%',
              transform: 'translateX(-50%)',
            }
      }
      role="dialog"
      aria-label="Zaproś partnera"
    >
      <div className="mb-2.5 flex items-center justify-between">
        <span className="text-xs font-bold tracking-wide text-[#e8c987]">
          Zaproś do wspólnej gry
        </span>
        <button
          type="button"
          onClick={onClose}
          aria-label="Zamknij zaproszenia"
          className="rounded-lg p-1 text-[#faf6ef]/60 hover:bg-white/10 hover:text-white transition cursor-pointer"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {roomCode && (
        <div className="mb-2.5 flex items-center justify-between rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2">
          <div>
            <div className="text-[9.5px] font-semibold uppercase tracking-wider text-[#faf6ef]/50">
              Kod pokoju
            </div>
            <div className="font-mono text-xs font-bold tracking-[0.2em] text-white tabular-nums">
              {roomCode}
            </div>
          </div>
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/[0.08] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-white/[0.15] transition cursor-pointer"
          >
            {copied ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
            <span>{copied ? 'OK' : 'Kopiuj'}</span>
          </button>
        </div>
      )}

      <div className="zpw-scroll mb-2.5 max-h-[210px] space-y-2.5 overflow-y-auto pr-0.5">
        <div>
          <div className="mb-1 text-[9.5px] font-semibold uppercase tracking-wider text-[#faf6ef]/45">
            Główne miejsca
          </div>
          <div className="grid grid-cols-2 gap-1">{mainScenes.map(renderSceneBtn)}</div>
        </div>
        <div>
          <div className="mb-1 text-[9.5px] font-semibold uppercase tracking-wider text-[#faf6ef]/45">
            Wszystkie minigry
          </div>
          <div className="grid grid-cols-3 gap-1">{miniScenes.map(renderSceneBtn)}</div>
        </div>
      </div>

      {selectedScene === 'home' && (
        <div className="mb-2.5">
          <label
            htmlFor="invite-home-room"
            className="mb-1 block text-[10px] font-semibold uppercase tracking-wider text-[#faf6ef]/55"
          >
            Pokój w domu
          </label>
          <select
            id="invite-home-room"
            value={homeRoom}
            onChange={(e) => setHomeRoom(e.target.value)}
            className="zpw-input w-full rounded-xl px-3 py-1.5 text-xs"
          >
            {HOME_ROOMS.map((r) => (
              <option key={r.id} value={r.id} className="bg-[#14111a] text-white">
                {r.emoji} {r.label}
              </option>
            ))}
          </select>
        </div>
      )}

      {selectedScene === 'arkadia' && (
        <div className="mb-2.5">
          <label
            htmlFor="invite-ark-zone"
            className="mb-1 block text-[10px] font-semibold uppercase tracking-wider text-[#faf6ef]/55"
          >
            Strefa w Galerii Arkadia
          </label>
          <select
            id="invite-ark-zone"
            value={arkZone}
            onChange={(e) => setArkZone(e.target.value)}
            className="zpw-input w-full rounded-xl px-3 py-1.5 text-xs"
          >
            {ARKADIA_ZONES.map((z) => (
              <option key={z.id} value={z.id} className="bg-[#14111a] text-white">
                {z.emoji} {z.label}
              </option>
            ))}
          </select>
        </div>
      )}

      {selectedScene === '2p' && (
        <div className="mb-2.5">
          <label
            htmlFor="invite-coop-level"
            className="mb-1 block text-[10px] font-semibold uppercase tracking-wider text-[#faf6ef]/55"
          >
            Poziom Ogień i Woda
          </label>
          <select
            id="invite-coop-level"
            value={coopLevel}
            onChange={(e) => setCoopLevel(Number(e.target.value))}
            className="zpw-input w-full rounded-xl px-3 py-1.5 text-xs"
          >
            {Array.from({ length: 15 }, (_, i) => (
              <option key={i} value={i} className="bg-[#14111a] text-white">
                Poziom {i + 1}
              </option>
            ))}
          </select>
        </div>
      )}

      <button
        type="button"
        disabled={!partnerOnline}
        onClick={handleSend}
        className="zpw-btn-primary flex w-full items-center justify-center gap-2 rounded-xl px-4 py-2 text-xs font-bold disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
      >
        <Send className="h-3.5 w-3.5" />
        <span>
          {partnerOnline
            ? `Wyślij zaproszenie: ${SCENE_CATALOG[selectedScene].shortLabel}`
            : 'Poczekaj, aż partner dołączy'}
        </span>
      </button>
    </div>
  );
};

interface IncomingInviteBannerProps {
  invite: SceneInvite | null;
  onRespond: (inviteId: string, accept: boolean) => void;
}

export const IncomingInviteBanner: React.FC<IncomingInviteBannerProps> = ({
  invite,
  onRespond,
}) => {
  if (!invite || invite.status !== 'pending') return null;
  const meta = SCENE_CATALOG[invite.scene];
  const subLabel =
    invite.scene === 'home' && invite.subScene
      ? ` · ${HOME_ROOMS.find((r) => r.id === invite.subScene)?.label || invite.subScene}`
      : invite.scene === 'arkadia' && invite.subScene
        ? ` · ${ARKADIA_ZONES.find((z) => z.id === invite.subScene)?.label || invite.subScene}`
        : invite.scene === '2p' && invite.subScene !== undefined
          ? ` · Poziom ${Number(invite.subScene) + 1}`
          : '';

  return (
    <div
      className="zpw-panel zpw-pop-in fixed left-1/2 top-4 z-50 flex w-[min(420px,calc(100vw-24px))] -translate-x-1/2 items-center justify-between gap-3 rounded-2xl px-4 py-3 text-[#faf6ef]"
      role="alert"
    >
      <div className="min-w-0">
        <div className="text-[10.5px] font-semibold uppercase tracking-wider text-[#e8c987]">
          Zaproszenie od {invite.fromName}
        </div>
        <div className="truncate text-sm font-bold text-white">
          {meta.emoji} {meta.label}
          {subLabel}
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-1.5">
        <button
          type="button"
          data-accept-invite="true"
          onClick={() => onRespond(invite.id, true)}
          className="inline-flex items-center gap-1 rounded-xl bg-emerald-400 px-3 py-1.5 text-xs font-extrabold text-[#052e16] hover:bg-emerald-300 transition cursor-pointer"
        >
          <Check className="h-3.5 w-3.5" />
          <span>Akceptuj</span>
        </button>
        <button
          type="button"
          data-decline-invite="true"
          onClick={() => onRespond(invite.id, false)}
          aria-label="Odrzuć zaproszenie"
          className="inline-flex items-center justify-center rounded-xl border border-white/15 bg-white/[0.06] p-1.5 text-[#faf6ef]/75 hover:bg-white/12 hover:text-white transition cursor-pointer"
        >
          <Ban className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
};
