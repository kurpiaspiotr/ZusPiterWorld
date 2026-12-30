import React, { useEffect, useRef, useState } from 'react';
import { Send, Sparkles, X, Loader2 } from 'lucide-react';
import {
  VISION_MAX_QUESTION_LEN,
  VISION_STARTER_QUESTIONS,
  type VisionChatTurn,
  type VisionWorldContext,
} from '../shared/visionElf.ts';

interface VisionElfModalProps {
  open: boolean;
  worldContext: VisionWorldContext;
  onClose: () => void;
  onReply?: (replyText: string) => void;
}

/**
 * Animated detailed pixel-art portrait of Vision drawn directly on a crisp canvas,
 * matching the in-world dancing elf beside the village Christmas tree.
 */
const VisionPortraitCanvas: React.FC<{ thinking: boolean }> = ({ thinking }) => {
  const ref = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    let raf = 0;
    let t0 = performance.now();

    const draw = (now: number) => {
      const t = (now - t0) / 1000;
      const W = 56;
      const H = 64;
      ctx.clearRect(0, 0, W, H);
      ctx.imageSmoothingEnabled = false;

      // Soft warm glowing aura behind Vision
      const grad = ctx.createRadialGradient(28, 30, 4, 28, 30, 28);
      grad.addColorStop(0, thinking ? 'rgba(253,224,71,0.45)' : 'rgba(52,211,153,0.34)');
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, W, H);

      const bounce = Math.round(Math.abs(Math.sin(t * (thinking ? 7.5 : 4.2))) * (thinking ? 3 : 2));
      const sway = Math.round(Math.sin(t * 2.8) * 1.4);
      const px = (x: number, y: number, w: number, h: number, c: string) => {
        ctx.fillStyle = c;
        ctx.fillRect(Math.round(x), Math.round(y), w, h);
      };

      const bx = 28 + sway;
      const by = 50 - bounce;

      // Ground shadow
      ctx.fillStyle = 'rgba(0,0,0,0.35)';
      ctx.beginPath();
      ctx.ellipse(28, 56, 13 - bounce * 0.6, 3, 0, 0, Math.PI * 2);
      ctx.fill();

      // Curled elf boots
      px(bx - 11, by + 2, 8, 4, '#1b110d');
      px(bx - 10, by + 3, 6, 2, '#6b2c1a');
      px(bx - 12, by + 1, 2, 2, '#fbbf24');
      px(bx + 3, by + 2, 8, 4, '#1b110d');
      px(bx + 4, by + 3, 6, 2, '#6b2c1a');
      px(bx + 10, by + 1, 2, 2, '#fbbf24');

      // Candy-cane stockings
      px(bx - 7, by - 5, 5, 7, '#f8fafc');
      px(bx - 7, by - 4, 5, 2, '#dc2626');
      px(bx - 7, by - 1, 5, 1, '#dc2626');
      px(bx + 2, by - 5, 5, 7, '#f8fafc');
      px(bx + 2, by - 4, 5, 2, '#dc2626');
      px(bx + 2, by - 1, 5, 1, '#dc2626');

      // Emerald & gold holiday tunic (outlined)
      px(bx - 10, by - 19, 20, 15, '#0b1e14');
      px(bx - 9, by - 18, 18, 13, '#15803d');
      px(bx - 8, by - 18, 6, 11, '#22c55e'); // sunlit highlight
      px(bx + 4, by - 18, 5, 12, '#0f5132'); // shaded side
      // White fluffy hem & crimson jagged collar
      for (let i = -9; i <= 7; i += 4) px(bx + i, by - 6, 3, 2, '#f8fafc');
      px(bx - 8, by - 19, 16, 4, '#b91c1c');
      px(bx - 6, by - 15, 3, 3, '#b91c1c');
      px(bx + 3, by - 15, 3, 3, '#b91c1c');
      // Gold belt & buckle
      px(bx - 9, by - 11, 18, 3, '#2b160a');
      px(bx - 3, by - 12, 6, 5, '#fbbf24');
      px(bx - 1, by - 10, 2, 2, '#451a03');

      // Animated waving arms
      const waveY = thinking ? -Math.round(Math.sin(t * 10) * 3) : Math.round(Math.sin(t * 4.5) * 2);
      px(bx - 14, by - 19 + waveY, 5, 9, '#0b1e14');
      px(bx - 13, by - 18 + waveY, 3, 6, '#16a34a');
      px(bx - 13, by - 12 + waveY, 3, 3, '#fde0c8');
      px(bx + 9, by - 21 - waveY, 5, 9, '#0b1e14');
      px(bx + 10, by - 20 - waveY, 3, 6, '#15803d');
      px(bx + 10, by - 22 - waveY, 3, 3, '#fde0c8');
      // Tiny glowing star wand in right hand
      px(bx + 12, by - 28 - waveY, 2, 7, '#d97706');
      px(bx + 11, by - 31 - waveY, 4, 4, '#fde047');
      px(bx + 12, by - 30 - waveY, 2, 2, '#ffffff');

      // Head + pointy elf ears
      px(bx - 13, by - 29, 4, 3, '#1f120d');
      px(bx - 12, by - 28, 3, 2, '#fbcfe8');
      px(bx + 9, by - 29, 4, 3, '#1f120d');
      px(bx + 9, by - 28, 3, 2, '#fbcfe8');

      px(bx - 9, by - 34, 18, 15, '#1f120d');
      px(bx - 8, by - 33, 16, 13, '#fcd7bd');
      px(bx - 7, by - 33, 6, 4, '#fee9d7');
      // Warm blush cheeks
      px(bx - 6, by - 25, 3, 2, '#f9a8d4');
      px(bx + 3, by - 25, 3, 2, '#f9a8d4');
      // Curly golden fringe
      px(bx - 8, by - 33, 4, 3, '#f59e0b');
      px(bx + 4, by - 33, 4, 3, '#f59e0b');
      px(bx - 4, by - 34, 3, 3, '#fbbf24');
      // Eyes (blink every ~4s)
      const blink = Math.floor(t * 2.2) % 9 === 0;
      if (blink) {
        px(bx - 5, by - 27, 3, 1, '#1f120d');
        px(bx + 2, by - 27, 3, 1, '#1f120d');
      } else {
        px(bx - 5, by - 29, 3, 4, '#102a43');
        px(bx + 2, by - 29, 3, 4, '#102a43');
        px(bx - 4, by - 29, 1, 2, '#ffffff');
        px(bx + 3, by - 29, 1, 2, '#ffffff');
      }
      // Happy grin
      px(bx - 2, by - 23, 4, 2, '#9f1239');
      px(bx - 1, by - 23, 2, 1, '#ffffff');

      // Festive pointed crimson hat with fluffy cuff & bouncing golden jingle bell
      px(bx - 10, by - 36, 20, 4, '#e2e8f0');
      px(bx - 9, by - 36, 18, 3, '#ffffff');
      px(bx - 8, by - 42, 16, 6, '#b91c1c');
      px(bx - 6, by - 47, 11, 5, '#dc2626');
      px(bx - 3, by - 51, 7, 4, '#ef4444');
      const tipSw = Math.round(Math.sin(t * 5.2) * 2.5);
      px(bx + 3 + tipSw, by - 52, 5, 4, '#dc2626');
      px(bx + 7 + tipSw, by - 49, 4, 4, '#fbbf24');
      px(bx + 8 + tipSw, by - 48, 2, 2, '#fef9c3');

      // Holly berries & leaves on hat cuff
      px(bx - 7, by - 38, 4, 2, '#15803d');
      px(bx - 4, by - 38, 3, 2, '#16a34a');
      px(bx - 5, by - 37, 2, 2, '#dc2626');

      // Orbiting sparkles
      for (let i = 0; i < 3; i++) {
        const ang = t * 2.8 + i * 2.1;
        const sx = 28 + Math.cos(ang) * 21;
        const sy = 26 + Math.sin(ang) * 14;
        px(sx, sy, 2, 2, i % 2 === 0 ? '#fef08a' : '#6ee7b7');
      }

      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [thinking]);

  return (
    <canvas
      ref={ref}
      width={56}
      height={64}
      className="h-16 w-14 shrink-0 rounded-xl border border-amber-300/30 bg-[#0d1f18]/90 shadow-inner"
      style={{ imageRendering: 'pixelated' }}
    />
  );
};

export const VisionElfModal: React.FC<VisionElfModalProps> = ({
  open,
  worldContext,
  onClose,
  onReply,
}) => {
  const [turns, setTurns] = useState<VisionChatTurn[]>([
    {
      role: 'model',
      text: 'Ho ho, cześć! Jestem Vision! Tańczę tu przy wielkiej choince — zapytaj mnie o cokolwiek chcesz! 🎄✨',
    },
  ]);
  const [question, setQuestion] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (open && listRef.current) {
      listRef.current.scrollTop = listRef.current.scrollHeight;
    }
  }, [open, turns, loading]);

  useEffect(() => {
    if (open) {
      setTimeout(() => inputRef.current?.focus(), 80);
    }
  }, [open]);

  if (!open) return null;

  const askVision = async (rawText: string) => {
    const trimmed = rawText.trim().slice(0, VISION_MAX_QUESTION_LEN);
    if (!trimmed || loading) return;

    const historyToSend = turns.slice(-6);
    setTurns((prev) => [...prev, { role: 'user', text: trimmed }]);
    setQuestion('');
    setError(null);
    setLoading(true);

    try {
      const resp = await fetch('/api/vision-elf', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          question: trimmed,
          history: historyToSend,
          context: worldContext,
        }),
      });
      const data = (await resp.json().catch(() => ({}))) as { reply?: string; error?: string };
      if (!resp.ok || !data.reply) {
        setError(data.error || 'Vision nie mógł teraz odpowiedzieć. Spróbuj ponownie za chwilę.');
        return;
      }
      setTurns((prev) => [...prev, { role: 'model', text: data.reply! }]);
      onReply?.(data.reply);
    } catch {
      setError('Brak połączenia z serwerem. Spróbuj ponownie za chwilę.');
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void askVision(question);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-3 backdrop-blur-[2px]"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Rozmowa z elfem Vision"
      data-testid="vision-modal"
    >
      <div
        className="zpw-panel zpw-pop-in flex w-[min(520px,calc(100vw-24px))] max-h-[min(580px,calc(100dvh-28px))] flex-col overflow-hidden rounded-2xl border border-amber-300/35 bg-[#121f1c]/95 text-[#faf6ef] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header with live animated pixel-art portrait */}
        <div className="flex items-center gap-3 border-b border-amber-200/15 bg-gradient-to-r from-emerald-950/85 via-[#162822] to-red-950/75 px-4 py-3">
          <VisionPortraitCanvas thinking={loading} />
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5">
              <Sparkles className="h-4 w-4 shrink-0 text-amber-300" />
              <h2 className="truncate text-base font-bold tracking-wide text-amber-100">
                Elf Vision
              </h2>
            </div>
            <p className="mt-0.5 text-xs text-emerald-100/80">
              {loading
                ? 'Układa świąteczną odpowiedź…'
                : 'Tańczy przy głównej choince i odpowiada na Twoje pytania'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Zamknij rozmowę z elfem Vision"
            data-testid="vision-close-btn"
            className="rounded-xl p-2 text-amber-100/75 transition hover:bg-white/10 hover:text-white cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Chat history */}
        <div
          ref={listRef}
          className="flex-1 space-y-2.5 overflow-y-auto px-4 py-3"
          style={{ minHeight: '160px' }}
          data-testid="vision-messages"
        >
          {turns.map((turn, idx) => {
            const isElf = turn.role === 'model';
            return (
              <div
                key={idx}
                className={`flex ${isElf ? 'justify-start' : 'justify-end'}`}
              >
                <div
                  className={`max-w-[85%] rounded-2xl px-3.5 py-2 text-sm leading-relaxed ${
                    isElf
                      ? 'rounded-bl-sm border border-emerald-400/25 bg-emerald-950/70 text-amber-50'
                      : 'rounded-br-sm border border-amber-300/30 bg-amber-500/25 text-white'
                  }`}
                >
                  {isElf && (
                    <div className="mb-0.5 text-[10px] font-bold uppercase tracking-wider text-amber-300">
                      Vision
                    </div>
                  )}
                  <span className="whitespace-pre-wrap break-words">{turn.text}</span>
                </div>
              </div>
            );
          })}
          {loading && (
            <div className="flex justify-start">
              <div className="inline-flex items-center gap-2 rounded-2xl rounded-bl-sm border border-amber-300/25 bg-emerald-950/60 px-3.5 py-2 text-xs text-amber-200">
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                <span>Vision myśli między piruetami…</span>
              </div>
            </div>
          )}
        </div>

        {/* Error banner */}
        {error && (
          <div
            role="alert"
            data-testid="vision-error"
            className="mx-4 mb-2 rounded-xl border border-rose-400/40 bg-rose-950/65 px-3 py-2 text-xs text-rose-100"
          >
            {error}
          </div>
        )}

        {/* Quick starter prompts */}
        <div className="zpw-no-scrollbar flex items-center gap-1.5 overflow-x-auto border-t border-white/10 bg-black/20 px-4 py-2">
          {VISION_STARTER_QUESTIONS.map((q) => (
            <button
              key={q}
              type="button"
              disabled={loading}
              onClick={() => void askVision(q)}
              className="shrink-0 rounded-full border border-amber-300/25 bg-emerald-900/45 px-2.5 py-1 text-[11px] font-medium text-amber-100 transition hover:bg-emerald-800/70 disabled:opacity-50 cursor-pointer"
            >
              {q}
            </button>
          ))}
        </div>

        {/* Question input */}
        <form
          onSubmit={handleSubmit}
          className="flex items-center gap-2 border-t border-white/10 bg-black/30 px-3.5 py-3"
        >
          <input
            ref={inputRef}
            type="text"
            value={question}
            maxLength={VISION_MAX_QUESTION_LEN}
            disabled={loading}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="Zadaj pytanie elfowi Vision…"
            data-testid="vision-input"
            className="min-w-0 flex-1 rounded-xl border border-amber-200/25 bg-black/35 px-3.5 py-2.5 text-sm text-white placeholder:text-amber-100/40 focus:border-amber-300/65 focus:outline-none disabled:opacity-60"
          />
          <button
            type="submit"
            disabled={loading || !question.trim()}
            data-testid="vision-send-btn"
            className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-xl bg-gradient-to-r from-emerald-600 to-amber-600 px-4 text-sm font-bold text-white shadow transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
          >
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
            <span>Zapytaj</span>
          </button>
        </form>
      </div>
    </div>
  );
};
