import React, { useState } from 'react';
import { Users, Copy, Check, LogIn, Sparkles, X } from 'lucide-react';
import { normalizeRoomCode, type HeroRole } from '../shared/mpLogic.ts';

interface LobbyModalProps {
  open: boolean;
  initialRoomCode: string;
  initialRole: HeroRole;
  roomCode: string | null;
  error: string | null;
  onClose: () => void;
  onCreateRoom: (role: HeroRole, name: string) => void;
  onJoinRoom: (code: string, role: HeroRole, name: string) => void;
  onPlaySolo: () => void;
}

export const LobbyModal: React.FC<LobbyModalProps> = ({
  open,
  initialRoomCode,
  initialRole,
  roomCode,
  error,
  onClose,
  onCreateRoom,
  onJoinRoom,
  onPlaySolo,
}) => {
  const [role, setRole] = useState<HeroRole>(initialRole);
  const [name, setName] = useState(initialRole === 'girl' ? 'Zus' : 'Piter');
  const [joinCode, setJoinCode] = useState(initialRoomCode);
  const [copied, setCopied] = useState(false);

  if (!open) return null;

  const selectRole = (r: HeroRole) => {
    setRole(r);
    if (name === 'Zus' || name === 'Piter' || !name.trim()) {
      setName(r === 'girl' ? 'Zus' : 'Piter');
    }
  };

  const shareUrl = roomCode
    ? `${window.location.origin}${window.location.pathname}?room=${encodeURIComponent(roomCode)}`
    : '';

  const copyShareLink = async () => {
    if (!shareUrl) return;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  const handleJoinSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const normalized = normalizeRoomCode(joinCode);
    if (normalized.length < 4) return;
    onJoinRoom(normalized, role, name.trim() || (role === 'girl' ? 'Zus' : 'Piter'));
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#060508]/80 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="lobby-title"
    >
      <div className="zpw-panel zpw-pop-in relative w-full max-w-md rounded-3xl p-6 text-[#faf6ef]">
        <button
          type="button"
          onClick={onClose}
          aria-label="Zamknij lobby"
          className="absolute right-4 top-4 rounded-full border border-white/10 bg-white/[0.04] p-1.5 text-[#faf6ef]/70 hover:bg-white/10 hover:text-white transition cursor-pointer"
        >
          <X className="h-4 w-4" />
        </button>

        <div className="mb-6 text-center">
          <div className="mb-1.5 inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.22em] text-[#e8c987]">
            <Users className="h-3.5 w-3.5" />
            <span>Tryb 2 Graczy Online</span>
          </div>
          <h2
            id="lobby-title"
            className="text-2xl font-bold tracking-wide text-white"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            ZusPiterWorld 2026
          </h2>
          <p className="mt-1.5 text-xs text-[#faf6ef]/65">
            Wspólny Dom z ogródkiem, Arkadia, Park, Ogień i Woda ·{' '}
            <span className="whitespace-nowrap text-[#f6e1ad]/90">Doba = 15 min</span>
          </p>
        </div>

        {/* Role Selector */}
        <div className="mb-4">
          <span className="mb-2 block text-[10.5px] font-semibold uppercase tracking-wider text-[#faf6ef]/55">
            Wybierz postać
          </span>
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => selectRole('girl')}
              data-role-pick="girl"
              className={`rounded-2xl border px-3.5 py-3 text-left transition cursor-pointer ${
                role === 'girl'
                  ? 'border-pink-400/70 bg-pink-500/16 shadow-[0_0_0_1px_rgba(244,114,182,0.3),0_10px_24px_rgba(244,114,182,0.12)]'
                  : 'border-white/10 bg-white/[0.03] hover:border-pink-400/35 hover:bg-white/[0.06]'
              }`}
            >
              <div className="text-sm font-bold text-pink-200">Zus + Mika</div>
              <div className="mt-0.5 text-[11px] text-[#faf6ef]/60">Ogień · Dom i Park</div>
            </button>
            <button
              type="button"
              onClick={() => selectRole('boy')}
              data-role-pick="boy"
              className={`rounded-2xl border px-3.5 py-3 text-left transition cursor-pointer ${
                role === 'boy'
                  ? 'border-sky-400/70 bg-sky-500/16 shadow-[0_0_0_1px_rgba(56,189,248,0.3),0_10px_24px_rgba(56,189,248,0.12)]'
                  : 'border-white/10 bg-white/[0.03] hover:border-sky-400/35 hover:bg-white/[0.06]'
              }`}
            >
              <div className="text-sm font-bold text-sky-200">Piter + Nela</div>
              <div className="mt-0.5 text-[11px] text-[#faf6ef]/60">Woda · Dom i Park</div>
            </button>
          </div>
        </div>

        {/* Display Name */}
        <div className="mb-4">
          <label
            htmlFor="zpw-player-name"
            className="mb-1.5 block text-[10.5px] font-semibold uppercase tracking-wider text-[#faf6ef]/55"
          >
            Nick na czacie
          </label>
          <input
            id="zpw-player-name"
            type="text"
            maxLength={20}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={role === 'girl' ? 'Zus' : 'Piter'}
            className="zpw-input w-full rounded-xl px-3.5 py-2.5 text-sm placeholder:text-[#faf6ef]/30"
          />
        </div>

        {error && (
          <div className="mb-3 rounded-xl border border-rose-400/35 bg-rose-950/60 px-3.5 py-2 text-xs text-rose-200">
            {error}
          </div>
        )}

        {roomCode ? (
          <div className="mb-4 rounded-2xl border border-[#e8c987]/30 bg-white/[0.04] p-3.5">
            <div className="flex items-center justify-between gap-2">
              <div>
                <div className="text-[10px] font-semibold uppercase tracking-widest text-[#e8c987]/80">
                  Aktywny kod pokoju
                </div>
                <div className="font-mono text-xl font-extrabold tracking-[0.2em] text-white tabular-nums">
                  {roomCode}
                </div>
              </div>
              <button
                type="button"
                onClick={copyShareLink}
                className="zpw-btn-primary inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold cursor-pointer"
              >
                {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                <span>{copied ? 'Skopiowano' : 'Kopiuj link'}</span>
              </button>
            </div>
            <p className="mt-2 text-[11px] text-[#faf6ef]/55">
              Wyślij ten link lub kod partnerowi — dołączy bezpośrednio do wspólnego świata.
            </p>
          </div>
        ) : null}

        {/* Create Room */}
        <button
          type="button"
          data-create-room="true"
          onClick={() => onCreateRoom(role, name.trim() || (role === 'girl' ? 'Zus' : 'Piter'))}
          className="zpw-btn-primary mb-3 flex w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-bold cursor-pointer"
        >
          <Sparkles className="h-4 w-4" />
          <span>{roomCode ? 'Utwórz nowy pokój' : 'Utwórz pokój dla 2 osób'}</span>
        </button>

        {/* Join Existing Room */}
        <form onSubmit={handleJoinSubmit} className="mb-3 flex gap-2">
          <input
            type="text"
            aria-label="Kod pokoju"
            maxLength={8}
            value={joinCode}
            onChange={(e) => setJoinCode(normalizeRoomCode(e.target.value))}
            placeholder="KOD POKOJU"
            className="zpw-input flex-1 rounded-xl px-3.5 py-2 font-mono text-sm uppercase tracking-widest placeholder:text-[#faf6ef]/28"
          />
          <button
            type="submit"
            data-join-room="true"
            disabled={normalizeRoomCode(joinCode).length < 4}
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/[0.08] px-4 py-2 text-xs font-bold text-white hover:bg-white/[0.14] disabled:opacity-40 transition cursor-pointer disabled:cursor-not-allowed"
          >
            <LogIn className="h-4 w-4" />
            <span>Dołącz</span>
          </button>
        </form>

        <button
          type="button"
          onClick={onPlaySolo}
          className="w-full rounded-xl py-1.5 text-xs font-medium text-[#faf6ef]/55 hover:text-[#faf6ef]/90 transition cursor-pointer"
        >
          Wróć do gry bez zamykania połączenia
        </button>
      </div>
    </div>
  );
};
