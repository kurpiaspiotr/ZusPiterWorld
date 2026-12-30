import React, { useEffect, useRef, useState } from 'react';
import { Send, X } from 'lucide-react';
import { QUICK_CHAT_PHRASES, QUICK_EMOTES, type ChatMessage, type HeroRole } from '../shared/mpLogic.ts';
import { computePopoverPlacement, type DockPoint, type RectSize } from '../shared/dockLayout.ts';

interface ChatDrawerProps {
  open: boolean;
  messages: ChatMessage[];
  selfRole: HeroRole;
  partnerOnline: boolean;
  dockAnchor?: { pos: DockPoint; size: RectSize } | null;
  onClose: () => void;
  onSend: (text: string) => void;
  onEmote: (emoteId: string, emoji: string, label: string) => void;
}

function formatMsgTime(ts: number): string {
  const d = new Date(ts);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export const ChatDrawer: React.FC<ChatDrawerProps> = ({
  open,
  messages,
  selfRole,
  partnerOnline,
  dockAnchor,
  onClose,
  onSend,
  onEmote,
}) => {
  const [text, setText] = useState('');
  const listRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (open && listRef.current) {
      listRef.current.scrollTop = listRef.current.scrollHeight;
    }
  }, [open, messages]);

  useEffect(() => {
    if (open) {
      setTimeout(() => inputRef.current?.focus(), 60);
    }
  }, [open]);

  if (!open) return null;

  const vp =
    typeof window !== 'undefined'
      ? { width: window.innerWidth, height: window.innerHeight }
      : { width: 1280, height: 720 };

  const placement = dockAnchor
    ? computePopoverPlacement(
        dockAnchor.pos,
        dockAnchor.size,
        { width: Math.min(348, vp.width - 16), height: Math.min(430, vp.height - 96) },
        vp
      )
    : null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = text.trim();
    if (!trimmed) return;
    onSend(trimmed);
    setText('');
  };

  return (
    <aside
      className="zpw-panel zpw-pop-in fixed z-40 flex w-[min(348px,calc(100vw-16px))] flex-col overflow-hidden rounded-2xl text-[#faf6ef]"
      style={
        placement
          ? {
              left: `${placement.left}px`,
              top: `${placement.top}px`,
              height: `${placement.maxHeight}px`,
            }
          : {
              bottom: '56px',
              right: '12px',
              height: 'min(420px, calc(100dvh - 120px))',
            }
      }
      aria-label="Czat tekstowy"
    >
      <div className="flex items-center justify-between border-b border-white/10 bg-white/[0.03] px-3.5 py-2.5">
        <div className="flex items-center gap-2">
          <span
            className={`h-2 w-2 rounded-full ${
              partnerOnline
                ? 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.65)]'
                : 'bg-amber-400/75'
            }`}
          />
          <span className="text-xs font-bold tracking-wide text-white">Czat 2 Graczy</span>
          <span className="text-[10.5px] font-medium text-[#faf6ef]/50">
            {selfRole === 'girl' ? 'Zus' : 'Piter'}
          </span>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Zamknij czat"
          className="rounded-lg p-1 text-[#faf6ef]/60 hover:bg-white/10 hover:text-white transition cursor-pointer"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Quick Emotes Row */}
      <div className="zpw-no-scrollbar flex items-center gap-1 overflow-x-auto border-b border-white/[0.07] bg-black/20 px-2.5 py-1.5">
        {QUICK_EMOTES.map((em) => (
          <button
            key={em.id}
            type="button"
            title={em.label}
            aria-label={em.label}
            onClick={() => onEmote(em.id, em.emoji, em.label)}
            className="shrink-0 rounded-lg px-1.5 py-1 text-base hover:bg-white/10 active:scale-90 transition cursor-pointer"
          >
            {em.emoji}
          </button>
        ))}
      </div>

      {/* Messages */}
      <div ref={listRef} className="zpw-scroll flex-1 space-y-2 overflow-y-auto px-3 py-2.5">
        {messages.length === 0 ? (
          <div className="px-4 pt-10 text-center text-xs leading-relaxed text-[#faf6ef]/48">
            Brak wiadomości. Napisz do partnera — wiadomość pojawi się też jako dymek nad postacią!
          </div>
        ) : (
          messages.map((m) => {
            if (m.kind === 'system') {
              return (
                <div
                  key={m.id}
                  className="px-2 py-0.5 text-center text-[10.5px] font-medium text-[#e8c987]/70"
                >
                  {m.text}
                </div>
              );
            }
            const isGirl = m.role === 'girl';
            return (
              <div
                key={m.id}
                className={`rounded-2xl border px-3 py-2 ${
                  isGirl
                    ? 'border-pink-400/18 bg-pink-500/[0.06]'
                    : 'border-sky-400/18 bg-sky-500/[0.06]'
                }`}
              >
                <div className="flex items-center justify-between gap-2 text-[10px]">
                  <span className={`font-bold ${isGirl ? 'text-pink-300' : 'text-sky-300'}`}>
                    {m.name} ({isGirl ? 'Zus' : 'Piter'})
                  </span>
                  <span className="tabular-nums text-[#faf6ef]/40">{formatMsgTime(m.ts)}</span>
                </div>
                <div className="mt-0.5 break-words text-xs leading-relaxed text-[#faf6ef]/95">
                  {m.text}
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Quick Phrases */}
      <div className="zpw-no-scrollbar flex gap-1 overflow-x-auto border-t border-white/[0.07] bg-black/20 px-2.5 py-1.5">
        {QUICK_CHAT_PHRASES.slice(0, 5).map((phrase) => (
          <button
            key={phrase}
            type="button"
            onClick={() => onSend(phrase)}
            className="shrink-0 rounded-full border border-white/10 bg-white/[0.05] px-2.5 py-0.5 text-[10px] font-medium text-[#faf6ef]/80 hover:border-[#e8c987]/40 hover:bg-white/10 hover:text-white transition cursor-pointer"
          >
            {phrase}
          </button>
        ))}
      </div>

      {/* Input */}
      <form
        onSubmit={handleSubmit}
        className="flex items-center gap-1.5 border-t border-white/10 bg-white/[0.03] p-2.5"
      >
        <input
          ref={inputRef}
          type="text"
          maxLength={220}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => e.stopPropagation()}
          placeholder="Napisz wiadomość..."
          className="zpw-input flex-1 rounded-xl px-3 py-2 text-xs placeholder:text-[#faf6ef]/35"
        />
        <button
          type="submit"
          aria-label="Wyślij wiadomość"
          className="zpw-btn-primary inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl cursor-pointer"
        >
          <Send className="h-3.5 w-3.5" />
        </button>
      </form>
    </aside>
  );
};
