import React, { useEffect, useState } from 'react';
import {
  Cloud,
  CloudUpload,
  FolderOpen,
  LogIn,
  LogOut,
  Plus,
  KeyRound,
  Copy,
  Check,
  Trash2,
  RefreshCw,
  X,
  Users,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import { formatClock } from '../shared/mpLogic.ts';
import { normalizeWorldInviteCode, type SharedWorldRecord } from '../shared/worldSave.ts';

interface SharedWorldModalProps {
  open: boolean;
  user: User | null;
  authReady: boolean;
  roomCode: string | null;
  partnerOnline: boolean;
  activeWorld: SharedWorldRecord | null;
  worlds: SharedWorldRecord[];
  roomActiveWorldHint: { worldId?: string; worldName: string; inviteCode?: string; version?: number } | null;
  busy: boolean;
  error: string | null;
  statusMsg: string | null;
  onClose: () => void;
  onSignInGoogle: () => void;
  onSignOut: () => void;
  onCreateWorld: (name: string) => void;
  onJoinWorldByCode: (code: string) => void;
  onSaveActiveWorld: () => void;
  onLoadWorld: (world: SharedWorldRecord) => void;
  onDeleteWorld: (world: SharedWorldRecord) => void;
  onRefreshWorlds: () => void;
  onSyncRoomNow: () => void;
}

export const SharedWorldModal: React.FC<SharedWorldModalProps> = ({
  open,
  user,
  authReady,
  roomCode,
  partnerOnline,
  activeWorld,
  worlds,
  roomActiveWorldHint,
  busy,
  error,
  statusMsg,
  onClose,
  onSignInGoogle,
  onSignOut,
  onCreateWorld,
  onJoinWorldByCode,
  onSaveActiveWorld,
  onLoadWorld,
  onDeleteWorld,
  onRefreshWorlds,
  onSyncRoomNow,
}) => {
  const [newName, setNewName] = useState('Świat Zusa i Pitera');
  const [joinCode, setJoinCode] = useState('');
  const [copiedCode, setCopiedCode] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const copyCode = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedCode(code);
      setTimeout(() => setCopiedCode(null), 1800);
    } catch {
      setCopiedCode(null);
    }
  };

  const handleCreateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    onCreateWorld(newName.trim() || 'Świat Zusa i Pitera');
  };

  const handleJoinSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const clean = normalizeWorldInviteCode(joinCode);
    if (clean.length < 6) return;
    onJoinWorldByCode(clean);
    setJoinCode('');
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#060508]/82 p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="shared-world-title"
    >
      <div className="zpw-panel zpw-pop-in zpw-scroll relative max-h-[90dvh] w-full max-w-lg overflow-y-auto rounded-3xl p-5 text-[#faf6ef]">
        <button
          type="button"
          onClick={onClose}
          aria-label="Zamknij zapis świata"
          className="absolute right-4 top-4 rounded-full border border-white/10 bg-white/[0.04] p-1.5 text-[#faf6ef]/70 hover:bg-white/10 hover:text-white transition cursor-pointer"
        >
          <X className="h-4 w-4" />
        </button>

        {/* Header */}
        <div className="mb-4 pr-8">
          <div className="mb-1 inline-flex items-center gap-1.5 text-[10.5px] font-semibold uppercase tracking-[0.2em] text-[#e8c987]">
            <Cloud className="h-3.5 w-3.5" />
            <span>Wspólny Świat 2 Graczy</span>
          </div>
          <h2
            id="shared-world-title"
            className="text-xl font-bold tracking-wide text-white"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            Zapis Wspólnego Świata
          </h2>
          <p className="mt-1 text-xs text-[#faf6ef]/62">
            Zapisuje dzień, zegar, monety, ogródek, wystrój domu, relacje pary, sąsiadów i postępy — dostępne dla obojga graczy na każdym urządzeniu.
          </p>
        </div>

        {/* Error / Success Feedback */}
        {error && (
          <div className="mb-3 rounded-xl border border-rose-400/35 bg-rose-950/60 px-3.5 py-2 text-xs text-rose-200">
            {error}
          </div>
        )}
        {statusMsg && (
          <div className="mb-3 rounded-xl border border-emerald-400/35 bg-emerald-950/55 px-3.5 py-2 text-xs text-emerald-200">
            {statusMsg}
          </div>
        )}

        {/* Partner's Room World Hint */}
        {roomActiveWorldHint?.inviteCode &&
          (!activeWorld || activeWorld.inviteCode !== roomActiveWorldHint.inviteCode) && (
            <div className="mb-3 flex items-center justify-between gap-2 rounded-2xl border border-sky-400/35 bg-sky-500/12 px-3.5 py-2.5">
              <div className="min-w-0">
                <div className="text-[10px] font-bold uppercase tracking-wider text-sky-300">
                  Partner używa świata w tym pokoju
                </div>
                <div className="truncate text-xs font-bold text-white">
                  {roomActiveWorldHint.worldName} · Kod:{' '}
                  <span className="font-mono tracking-wider text-[#f6e1ad]">
                    {roomActiveWorldHint.inviteCode}
                  </span>
                </div>
              </div>
              {user && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => onJoinWorldByCode(roomActiveWorldHint.inviteCode!)}
                  className="shrink-0 rounded-xl bg-sky-400 px-3 py-1.5 text-[11px] font-extrabold text-[#082f49] hover:bg-sky-300 disabled:opacity-50 transition cursor-pointer"
                >
                  Połącz
                </button>
              )}
            </div>
          )}

        {/* Cloud Auth Section */}
        {!authReady ? (
          <div className="mb-4 rounded-2xl border border-white/10 bg-white/[0.03] p-4 text-center text-xs text-[#faf6ef]/60">
            Łączenie z chmurą zapisów...
          </div>
        ) : !user ? (
          <div className="mb-4 rounded-2xl border border-[#e8c987]/28 bg-white/[0.04] p-4">
            <div className="mb-2 text-xs font-bold text-white">
              Trwały zapis w chmurze dla 2 graczy
            </div>
            <p className="mb-3 text-[11.5px] leading-relaxed text-[#faf6ef]/65">
              Zaloguj się przez Google, aby utworzyć wspólny zapis świata lub połączyć się z zapisem partnera kodem. Oboje możecie zapisywać i wczytywać ten sam świat z dowolnego urządzenia.
            </p>
            <button
              type="button"
              data-google-signin="true"
              disabled={busy}
              onClick={onSignInGoogle}
              className="zpw-btn-primary flex w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs font-bold cursor-pointer disabled:opacity-50"
            >
              <LogIn className="h-4 w-4" />
              <span>Zaloguj się przez Google</span>
            </button>
          </div>
        ) : (
          <>
            {/* Signed-in User Bar */}
            <div className="mb-3 flex items-center justify-between gap-2 rounded-2xl border border-white/10 bg-white/[0.04] px-3.5 py-2">
              <div className="min-w-0">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-emerald-300/85">
                  ● Chmura aktywna
                </div>
                <div className="truncate text-xs font-semibold text-white">
                  {user.displayName || 'Gracz Google'}
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-1.5">
                <button
                  type="button"
                  disabled={busy}
                  onClick={onRefreshWorlds}
                  title="Odśwież listę zapisów"
                  aria-label="Odśwież listę zapisów"
                  className="rounded-xl border border-white/12 bg-white/[0.05] p-1.5 text-[#faf6ef]/80 hover:bg-white/12 hover:text-white transition cursor-pointer"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${busy ? 'animate-spin' : ''}`} />
                </button>
                <button
                  type="button"
                  onClick={onSignOut}
                  title="Wyloguj"
                  aria-label="Wyloguj z Google"
                  className="inline-flex items-center gap-1 rounded-xl border border-white/12 bg-white/[0.05] px-2.5 py-1.5 text-[11px] font-semibold text-[#faf6ef]/80 hover:bg-white/12 hover:text-white transition cursor-pointer"
                >
                  <LogOut className="h-3 w-3" />
                  <span>Wyloguj</span>
                </button>
              </div>
            </div>

            {/* Active Linked Shared World */}
            {activeWorld && (
              <div className="mb-4 rounded-2xl border border-[#e8c987]/40 bg-[#e8c987]/[0.08] p-3.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-[#f6e1ad]">
                      Aktywny wspólny świat · v{activeWorld.version}
                    </div>
                    <div className="truncate text-sm font-bold text-white">{activeWorld.name}</div>
                    <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px] text-[#faf6ef]/72">
                      <span>Dzień {activeWorld.day} ({formatClock(activeWorld.mins)})</span>
                      <span>🪙 {activeWorld.coins}</span>
                      <span>❤️ Poz. {activeWorld.loveLevel}</span>
                      <span className="inline-flex items-center gap-1">
                        <Users className="h-3 w-3 text-[#e8c987]" />
                        {activeWorld.memberIds.length}/2 graczy
                      </span>
                    </div>
                    <div className="mt-0.5 text-[10px] text-[#faf6ef]/50">
                      Ostatni zapis: {activeWorld.lastSavedBy} ({activeWorld.lastSavedRole === 'girl' ? 'Zus' : 'Piter'})
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => copyCode(activeWorld.inviteCode)}
                    title="Kopiuj kod wspólnego świata dla partnera"
                    className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-[#e8c987]/40 bg-black/30 px-2.5 py-1.5 font-mono text-[11px] font-bold tracking-wider text-[#f6e1ad] hover:bg-black/50 transition cursor-pointer"
                  >
                    {copiedCode === activeWorld.inviteCode ? (
                      <Check className="h-3 w-3 text-emerald-400" />
                    ) : (
                      <Copy className="h-3 w-3" />
                    )}
                    <span>{activeWorld.inviteCode}</span>
                  </button>
                </div>

                <div className="mt-3 grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    data-save-world-now="true"
                    disabled={busy}
                    onClick={onSaveActiveWorld}
                    className="zpw-btn-primary inline-flex items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-bold cursor-pointer disabled:opacity-50"
                  >
                    <CloudUpload className="h-3.5 w-3.5" />
                    <span>Zapisz teraz</span>
                  </button>
                  <button
                    type="button"
                    data-load-world-now="true"
                    disabled={busy}
                    onClick={() => onLoadWorld(activeWorld)}
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-white/[0.08] px-3 py-2 text-xs font-bold text-white hover:bg-white/[0.15] transition cursor-pointer disabled:opacity-50"
                  >
                    <FolderOpen className="h-3.5 w-3.5" />
                    <span>Wczytaj (2P)</span>
                  </button>
                </div>
              </div>
            )}

            {/* Create New Shared World */}
            <form onSubmit={handleCreateSubmit} className="mb-3">
              <label
                htmlFor="zpw-world-name"
                className="mb-1 block text-[10px] font-semibold uppercase tracking-wider text-[#faf6ef]/55"
              >
                Utwórz nowy wspólny zapis świata
              </label>
              <div className="flex gap-2">
                <input
                  id="zpw-world-name"
                  type="text"
                  maxLength={60}
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  onKeyDown={(e) => e.stopPropagation()}
                  placeholder="Nazwa świata (np. Nasz Wrocław)"
                  className="zpw-input flex-1 rounded-xl px-3 py-2 text-xs"
                />
                <button
                  type="submit"
                  data-create-world="true"
                  disabled={busy}
                  className="zpw-btn-primary inline-flex shrink-0 items-center gap-1 rounded-xl px-3.5 py-2 text-xs font-bold cursor-pointer disabled:opacity-50"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Utwórz</span>
                </button>
              </div>
            </form>

            {/* Join Partner's Shared World via Code */}
            <form onSubmit={handleJoinSubmit} className="mb-4">
              <label
                htmlFor="zpw-world-code"
                className="mb-1 block text-[10px] font-semibold uppercase tracking-wider text-[#faf6ef]/55"
              >
                Dołącz do świata partnera kodem
              </label>
              <div className="flex gap-2">
                <input
                  id="zpw-world-code"
                  type="text"
                  maxLength={10}
                  value={joinCode}
                  onChange={(e) => setJoinCode(normalizeWorldInviteCode(e.target.value))}
                  onKeyDown={(e) => e.stopPropagation()}
                  placeholder="KOD ŚWIATA (np. ZPW8K4M2)"
                  className="zpw-input flex-1 rounded-xl px-3 py-2 font-mono text-xs uppercase tracking-widest"
                />
                <button
                  type="submit"
                  data-join-world="true"
                  disabled={busy || joinCode.length < 6}
                  className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-white/15 bg-white/[0.08] px-3.5 py-2 text-xs font-bold text-white hover:bg-white/[0.15] transition cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  <KeyRound className="h-3.5 w-3.5" />
                  <span>Połącz</span>
                </button>
              </div>
            </form>

            {/* List of My Shared Worlds */}
            <div>
              <div className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-[#faf6ef]/50">
                Twoje wspólne światy ({worlds.length})
              </div>
              {worlds.length === 0 ? (
                <div className="rounded-xl border border-white/8 bg-white/[0.02] px-3 py-4 text-center text-[11px] text-[#faf6ef]/48">
                  Nie masz jeszcze zapisanego świata w chmurze. Utwórz nowy powyżej lub wpisz kod partnera.
                </div>
              ) : (
                <div className="space-y-2">
                  {worlds.map((w) => {
                    const isCurrent = activeWorld?.worldId === w.worldId;
                    const isOwner = w.ownerId === user.uid;
                    return (
                      <div
                        key={w.worldId}
                        className={`flex items-center justify-between gap-2 rounded-2xl border px-3 py-2.5 ${
                          isCurrent
                            ? 'border-[#e8c987]/50 bg-[#e8c987]/[0.08]'
                            : 'border-white/10 bg-white/[0.03]'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="truncate text-xs font-bold text-white">{w.name}</span>
                            <span className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-[9.5px] text-[#f6e1ad]">
                              {w.inviteCode}
                            </span>
                          </div>
                          <div className="mt-0.5 text-[10.5px] text-[#faf6ef]/60">
                            Dzień {w.day} · 🪙 {w.coins} · ❤️ Poz. {w.loveLevel} · {w.memberIds.length}/2 graczy · v{w.version}
                          </div>
                        </div>
                        <div className="flex shrink-0 items-center gap-1">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => onLoadWorld(w)}
                            className="rounded-lg border border-sky-400/35 bg-sky-500/15 px-2.5 py-1 text-[11px] font-bold text-sky-200 hover:bg-sky-500/28 transition cursor-pointer"
                          >
                            Wczytaj
                          </button>
                          {isOwner && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => onDeleteWorld(w)}
                              aria-label={`Usuń świat ${w.name}`}
                              title="Usuń świat"
                              className="rounded-lg border border-rose-400/25 bg-rose-500/10 p-1.5 text-rose-300 hover:bg-rose-500/22 transition cursor-pointer"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </>
        )}

        {/* Instant Room State Sync (works live in any 2P room even before cloud login) */}
        {roomCode && (
          <div className="mt-4 border-t border-white/10 pt-3">
            <div className="flex items-center justify-between gap-2">
              <div className="text-[11px] text-[#faf6ef]/65">
                {partnerOnline
                  ? `Pokój ${roomCode}: prześlij swój aktualny stan świata partnerowi na żywo`
                  : `Pokój ${roomCode}: poczekaj aż partner dołączy, aby zsynchronizować stan`}
              </div>
              <button
                type="button"
                data-sync-room-now="true"
                disabled={busy || !partnerOnline}
                onClick={onSyncRoomNow}
                className="shrink-0 rounded-xl border border-white/15 bg-white/[0.08] px-3 py-1.5 text-[11px] font-bold text-white hover:bg-white/[0.15] disabled:opacity-40 transition cursor-pointer"
              >
                Wyślij 2P
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
