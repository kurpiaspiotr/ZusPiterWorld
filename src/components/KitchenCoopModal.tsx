import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Flame, UtensilsCrossed, Sparkles, Check, X, Users, Gift } from 'lucide-react';
import type { HeroRole } from '../shared/mpLogic.ts';
import {
  COOKING_RECIPES,
  canCookRecipe,
  createCookingSession,
  evaluateCookingResult,
  type ActiveFoodBuff,
  type CookingRecipe,
  type CookingSessionState,
} from '../shared/ecosystemLogic.ts';

interface KitchenCoopModalProps {
  open: boolean;
  online: boolean;
  partnerOnline: boolean;
  selfRole: HeroRole;
  partnerName: string | null;
  harvest: Record<string, number>;
  remoteSession: CookingSessionState | null;
  activeBuffs: ActiveFoodBuff[];
  onClose: () => void;
  onDispatchCooking: (action: string, data?: Record<string, unknown>) => void;
  onCompleteDish: (payload: {
    recipe: CookingRecipe;
    stars: 1 | 2 | 3;
    quality: number;
    duoBonus: boolean;
    consumedHarvest: Array<{ cropId: string; qty: number }>;
    giftToNpc?: boolean;
  }) => void;
}

function playCookTone(freq: number, duration: number = 0.08, type: OscillatorType = 'triangle') {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, ctx.currentTime);
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + duration);
    setTimeout(() => ctx.close().catch(() => {}), 300);
  } catch {
    // ignore audio block
  }
}

export const KitchenCoopModal: React.FC<KitchenCoopModalProps> = ({
  open,
  online,
  partnerOnline,
  selfRole,
  partnerName,
  harvest,
  remoteSession,
  activeBuffs,
  onClose,
  onDispatchCooking,
  onCompleteDish,
}) => {
  const [localSession, setLocalSession] = useState<CookingSessionState | null>(null);
  const [usedStarterPantry, setUsedStarterPantry] = useState<boolean>(false);
  const [resultModal, setResultModal] = useState<{
    recipe: CookingRecipe;
    stars: 1 | 2 | 3;
    quality: number;
    duoBonus: boolean;
  } | null>(null);

  const session = online && partnerOnline ? remoteSession : localSession;
  const activeRecipe = useMemo(
    () => COOKING_RECIPES.find((r) => r.id === session?.recipeId) || null,
    [session?.recipeId]
  );

  // Escape key closes modal cleanly
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  // Heat drift loop while cooking
  const heatRef = useRef<number>(55);
  useEffect(() => {
    if (session) heatRef.current = session.heatLevel;
  }, [session?.heatLevel]);

  useEffect(() => {
    if (!open || !session || session.phase !== 'cooking') return;
    const id = setInterval(() => {
      const drift = -4.5 + Math.sin(Date.now() * 0.004) * 3.5;
      const nextHeat = Math.max(8, Math.min(96, Math.round(heatRef.current + drift)));
      heatRef.current = nextHeat;
      if (online && partnerOnline) {
        onDispatchCooking('heat', { heatLevel: nextHeat });
      } else {
        setLocalSession((prev) => {
          if (!prev || prev.phase !== 'cooking') return prev;
          const inZone = nextHeat >= 40 && nextHeat <= 74;
          return {
            ...prev,
            heatLevel: nextHeat,
            heatQualitySum: prev.heatQualitySum + (inZone ? 1 : 0.35),
            heatTicks: prev.heatTicks + 1,
          };
        });
      }
    }, 650);
    return () => clearInterval(id);
  }, [open, session?.phase, online, partnerOnline, onDispatchCooking]);

  if (!open) return null;

  const startRecipe = (rec: CookingRecipe, starterFallback: boolean) => {
    setResultModal(null);
    setUsedStarterPantry(starterFallback);
    playCookTone(520, 0.09);
    if (online && partnerOnline) {
      onDispatchCooking('start', { recipeId: rec.id });
    } else {
      setLocalSession(createCookingSession(rec.id, selfRole));
    }
  };

  const handleChop = () => {
    if (!session || session.phase !== 'cooking') return;
    playCookTone(340 + (session.chopsDone % 5) * 45, 0.06, 'square');
    if (online && partnerOnline) {
      onDispatchCooking('chop');
    } else {
      setLocalSession((prev) =>
        prev ? { ...prev, chopsDone: Math.min(prev.chopsTarget, prev.chopsDone + 1) } : prev
      );
    }
  };

  const handlePumpHeat = (delta: number) => {
    if (!session || session.phase !== 'cooking') return;
    const nextHeat = Math.max(5, Math.min(98, Math.round(heatRef.current + delta)));
    heatRef.current = nextHeat;
    playCookTone(delta > 0 ? 440 : 260, 0.05, 'sine');
    if (online && partnerOnline) {
      onDispatchCooking('heat', { heatLevel: nextHeat });
    } else {
      setLocalSession((prev) => {
        if (!prev) return prev;
        const inZone = nextHeat >= 40 && nextHeat <= 74;
        return {
          ...prev,
          heatLevel: nextHeat,
          heatQualitySum: prev.heatQualitySum + (inZone ? 1 : 0.35),
          heatTicks: prev.heatTicks + 1,
        };
      });
    }
  };

  const handleAddSpice = () => {
    if (!session || session.phase !== 'cooking') return;
    playCookTone(680, 0.1, 'triangle');
    if (online && partnerOnline) {
      onDispatchCooking('spice');
    } else {
      setLocalSession((prev) =>
        prev && !prev.spiceAddedBy.includes(selfRole)
          ? { ...prev, spiceAddedBy: [...prev.spiceAddedBy, selfRole] }
          : prev
      );
    }
  };

  const handleFinishDish = (giftToNpc: boolean = false) => {
    if (!session || !activeRecipe) return;
    const res = evaluateCookingResult(session);
    playCookTone(784, 0.18, 'triangle');
    const consumed = usedStarterPantry
      ? []
      : activeRecipe.ingredients.map((i) => ({ cropId: i.cropId, qty: i.qty }));

    if (online && partnerOnline) {
      onDispatchCooking('finish');
    } else {
      setLocalSession(null);
    }

    setResultModal({
      recipe: activeRecipe,
      stars: res.stars,
      quality: res.quality,
      duoBonus: res.duoBonus,
    });
    onCompleteDish({
      recipe: activeRecipe,
      stars: res.stars,
      quality: res.quality,
      duoBonus: res.duoBonus,
      consumedHarvest: consumed,
      giftToNpc,
    });
  };

  const now = Date.now();
  const liveBuffs = activeBuffs.filter((b) => b.expiresAt > now);
  const heatInSweetSpot = session ? session.heatLevel >= 40 && session.heatLevel <= 74 : false;
  const chopsReady = session ? session.chopsDone >= session.chopsTarget : false;
  const spiceAdded = session ? session.spiceAddedBy.includes(selfRole) : false;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-label="Kuchnia 2P w Domu"
      data-testid="kitchen-modal"
    >
      <div className="flex max-h-[92dvh] w-full max-w-5xl flex-col overflow-hidden rounded-3xl border border-[#e8c987]/25 bg-[#120f17] text-[#faf6ef] shadow-[0_24px_70px_rgba(0,0,0,0.75)]">
        {/* Top Bar */}
        <div className="flex items-center justify-between gap-4 border-b border-white/10 px-5 py-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#e8c987]/15 text-[#e8c987]">
              <UtensilsCrossed className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h2 className="font-serif text-lg sm:text-xl font-bold tracking-wide text-[#faf6ef] truncate">
                Kuchnia 2P — Z Ogródka na Stół
              </h2>
              <p className="text-xs text-[#faf6ef]/60 truncate">
                {partnerOnline && partnerName
                  ? `Wspólne gotowanie na żywo z ${partnerName} · Bonus Pary +12% jakości`
                  : 'Gotuj z własnych plonów z ogródka · Buffy i prezenty dla mieszkańców'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Zamknij kuchnię"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-white/15 bg-white/5 text-[#faf6ef]/80 hover:bg-white/12 hover:text-white active:scale-95 transition cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Active Buffs Strip (clean unboxed metadata) */}
        {liveBuffs.length > 0 && (
          <div className="flex flex-wrap items-center gap-4 border-b border-white/8 bg-emerald-950/25 px-5 py-2.5 text-xs text-emerald-200">
            <span className="font-semibold text-emerald-300">Aktywne premie z kuchni:</span>
            {liveBuffs.map((b) => {
              const secLeft = Math.max(0, Math.ceil((b.expiresAt - now) / 1000));
              const mm = Math.floor(secLeft / 60);
              const ss = String(secLeft % 60).padStart(2, '0');
              return (
                <span key={b.id} className="tabular-nums">
                  {b.emoji} {b.label} ({mm}:{ss})
                </span>
              );
            })}
          </div>
        )}

        {/* Main Content */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6">
          {resultModal ? (
            <div className="mx-auto max-w-xl rounded-2xl border border-[#e8c987]/35 bg-white/[0.04] p-6 text-center">
              <div className="text-5xl">{resultModal.recipe.emoji}</div>
              <h3 className="mt-3 font-serif text-2xl font-bold text-[#f6e1ad]">
                {resultModal.recipe.name}
              </h3>
              <div className="mt-2 text-2xl tracking-widest text-amber-300">
                {'★'.repeat(resultModal.stars)}
                {'☆'.repeat(3 - resultModal.stars)}
              </div>
              <p className="mt-2 text-sm text-[#faf6ef]/75 tabular-nums">
                Jakość dania: <strong className="text-white">{resultModal.quality}%</strong>
                {resultModal.duoBonus ? ' · Bonus Wspólnego Gotowania 2P!' : ''}
              </p>
              <div className="mt-4 rounded-xl border border-emerald-400/25 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-200">
                Aktywowano premię: <strong>{resultModal.recipe.buffLabel}</strong> · Głód +{resultModal.recipe.hungerRestore}% · Energia +{resultModal.recipe.energyRestore}%
              </div>
              <div className="mt-6 flex flex-wrap justify-center gap-3">
                <button
                  type="button"
                  onClick={() => setResultModal(null)}
                  className="min-h-[48px] rounded-xl bg-[#e8c987] px-6 py-3 text-sm font-bold text-[#141016] hover:bg-[#f6e1ad] active:scale-[0.98] transition cursor-pointer"
                >
                  Ugotuj kolejne danie
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="min-h-[48px] rounded-xl border border-white/15 bg-white/5 px-6 py-3 text-sm font-semibold text-white hover:bg-white/10 active:scale-[0.98] transition cursor-pointer"
                >
                  Wróć do Domu
                </button>
              </div>
            </div>
          ) : session && session.phase === 'cooking' && activeRecipe ? (
            /* Tablet Two-Thumb Co-op Cooking Arena */
            <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
              {/* Left Thumb Station: Chopping & Ingredients */}
              <div className="flex flex-col justify-between rounded-2xl border border-white/12 bg-white/[0.03] p-5">
                <div>
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-[#e8c987]">Stanowisko 1 · Przygotowanie</span>
                    <span className="text-xs text-[#faf6ef]/65 tabular-nums">
                      {session.chopsDone} / {session.chopsTarget} cięć
                    </span>
                  </div>
                  <h3 className="mt-1.5 text-lg font-bold text-white">
                    {activeRecipe.emoji} {activeRecipe.name}
                  </h3>
                  <div className="mt-3 h-3 w-full overflow-hidden rounded-full bg-white/10">
                    <div
                      className="h-full rounded-full bg-[#e8c987] transition-all duration-150"
                      style={{ width: `${Math.round((session.chopsDone / Math.max(1, session.chopsTarget)) * 100)}%` }}
                    />
                  </div>
                </div>

                <div className="mt-5 flex flex-col gap-3">
                  <button
                    type="button"
                    data-kitchen-chop="true"
                    onClick={handleChop}
                    disabled={chopsReady}
                    className={`min-h-[68px] w-full rounded-2xl text-base font-extrabold transition active:scale-[0.97] cursor-pointer ${
                      chopsReady
                        ? 'border border-emerald-400/35 bg-emerald-500/15 text-emerald-200 cursor-default'
                        : 'bg-[#e8c987] text-[#141016] shadow-[0_8px_24px_rgba(232,201,135,0.28)] hover:bg-[#f6e1ad]'
                    }`}
                  >
                    {chopsReady ? '✓ Składniki idealnie posiekane!' : '🔪 Posiekaj składniki (stukaj!)'}
                  </button>

                  <button
                    type="button"
                    data-kitchen-spice="true"
                    onClick={handleAddSpice}
                    disabled={spiceAdded}
                    className={`flex min-h-[52px] w-full items-center justify-center gap-2 rounded-xl border text-sm font-semibold transition active:scale-[0.98] cursor-pointer ${
                      spiceAdded
                        ? 'border-amber-300/35 bg-amber-500/15 text-amber-200 cursor-default'
                        : 'border-white/15 bg-white/[0.06] text-white hover:bg-white/12'
                    }`}
                  >
                    <Sparkles className="h-4 w-4" />
                    <span>
                      {spiceAdded
                        ? `Dodano tajną przyprawę (${session.spiceAddedBy.length}/${partnerOnline ? 2 : 1})`
                        : 'Dodaj tajną przyprawę (+Bonus Jakości)'}
                    </span>
                  </button>
                </div>
              </div>

              {/* Right Thumb Station: Flame Heat Control */}
              <div className="flex flex-col justify-between rounded-2xl border border-white/12 bg-white/[0.03] p-5">
                <div>
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-orange-300">Stanowisko 2 · Ogień i Temperatura</span>
                    <span className={`text-xs font-semibold tabular-nums ${heatInSweetSpot ? 'text-emerald-300' : 'text-amber-300'}`}>
                      {session.heatLevel}° {heatInSweetSpot ? '· Idealna strefa!' : '· Wyreguluj ogień'}
                    </span>
                  </div>

                  {/* Visual Heat Meter with Green Sweet Spot (40..74) */}
                  <div className="relative mt-4 h-10 w-full overflow-hidden rounded-xl border border-white/15 bg-[#1a1420]">
                    <div
                      className="absolute inset-y-0 bg-emerald-500/28 border-x border-emerald-400/50"
                      style={{ left: '40%', width: '34%' }}
                    />
                    <div
                      className="absolute top-1 bottom-1 w-3 -translate-x-1/2 rounded-full bg-amber-300 shadow-[0_0_12px_rgba(252,211,77,0.8)] transition-all duration-150"
                      style={{ left: `${session.heatLevel}%` }}
                    />
                  </div>
                  <div className="mt-1.5 flex justify-between text-[11px] text-[#faf6ef]/50">
                    <span>Za zimno</span>
                    <span className="text-emerald-300/90">Złota strefa (40°–74°)</span>
                    <span>Przypalenie</span>
                  </div>
                </div>

                <div className="mt-5 grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => handlePumpHeat(-14)}
                    className="min-h-[60px] rounded-2xl border border-sky-400/30 bg-sky-500/15 text-sm font-bold text-sky-100 hover:bg-sky-500/25 active:scale-[0.97] transition cursor-pointer"
                  >
                    ❄️ Zmniejsz ogień
                  </button>
                  <button
                    type="button"
                    data-kitchen-heat-up="true"
                    onClick={() => handlePumpHeat(15)}
                    className="flex min-h-[60px] items-center justify-center gap-1.5 rounded-2xl border border-orange-400/35 bg-orange-500/20 text-sm font-bold text-orange-100 hover:bg-orange-500/30 active:scale-[0.97] transition cursor-pointer"
                  >
                    <Flame className="h-4 w-4" />
                    <span>Podkręć ogień</span>
                  </button>
                </div>

                {/* Serve Controls */}
                <div className="mt-4 flex flex-col gap-2 border-t border-white/10 pt-4 sm:flex-row">
                  <button
                    type="button"
                    data-kitchen-serve="true"
                    disabled={!chopsReady}
                    onClick={() => handleFinishDish(false)}
                    className={`flex min-h-[52px] flex-1 items-center justify-center gap-2 rounded-xl px-4 text-sm font-bold transition cursor-pointer ${
                      chopsReady
                        ? 'bg-emerald-400 text-[#0c1a12] hover:bg-emerald-300 active:scale-[0.98]'
                        : 'bg-white/8 text-white/35 cursor-not-allowed'
                    }`}
                  >
                    <Check className="h-4 w-4" />
                    <span>Podaj i Zjedz (+Buff)</span>
                  </button>
                  <button
                    type="button"
                    disabled={!chopsReady}
                    onClick={() => handleFinishDish(true)}
                    className={`flex min-h-[52px] items-center justify-center gap-1.5 rounded-xl border px-4 text-sm font-semibold transition cursor-pointer ${
                      chopsReady
                        ? 'border-pink-400/40 bg-pink-500/18 text-pink-100 hover:bg-pink-500/28 active:scale-[0.98]'
                        : 'border-white/10 bg-white/5 text-white/30 cursor-not-allowed'
                    }`}
                  >
                    <Gift className="h-4 w-4" />
                    <span>Prezent dla NPC</span>
                  </button>
                </div>
              </div>
            </div>
          ) : (
            /* Recipe Selection Grid (Tablet 2-col friendly) */
            <div>
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2 text-xs text-[#faf6ef]/70">
                <span>
                  Wybierz przepis z plonów z ogródka. Pierwsze dwa proste przepisy możesz też ugotować z domowej spiżarni!
                </span>
                {partnerOnline && partnerName && (
                  <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-300">
                    <Users className="h-3.5 w-3.5" /> {partnerName} gotowy(-a) do pomocy
                  </span>
                )}
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {COOKING_RECIPES.map((rec) => {
                  const hasCrops = canCookRecipe(rec.id, harvest, false);
                  const canStarter = !hasCrops && rec.difficulty === 1;
                  const canStart = hasCrops || canStarter;
                  return (
                    <div
                      key={rec.id}
                      className="flex flex-col justify-between rounded-2xl border border-white/10 bg-white/[0.03] p-4"
                    >
                      <div>
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-2.5">
                            <span className="text-2xl leading-none">{rec.emoji}</span>
                            <div>
                              <h3 className="text-sm font-bold text-white">{rec.name}</h3>
                              <p className="text-xs text-[#e8c987]">{rec.buffLabel}</p>
                            </div>
                          </div>
                          <span className="text-xs text-[#faf6ef]/55 tabular-nums whitespace-nowrap">
                            +{rec.coinValue}🪙
                          </span>
                        </div>

                        <div className="mt-3 flex flex-wrap gap-x-3 gap-y-1 text-xs text-[#faf6ef]/70">
                          {rec.ingredients.map((ing) => {
                            const have = harvest[ing.cropId] || 0;
                            const ok = have >= ing.qty;
                            return (
                              <span key={ing.cropId} className={ok ? 'text-emerald-300' : 'text-[#faf6ef]/55'}>
                                {ing.label}: {have}/{ing.qty}
                              </span>
                            );
                          })}
                        </div>
                      </div>

                      <button
                        type="button"
                        data-recipe-start={rec.id}
                        disabled={!canStart}
                        onClick={() => startRecipe(rec, canStarter)}
                        className={`mt-4 min-h-[46px] w-full rounded-xl px-4 text-xs font-bold transition cursor-pointer ${
                          hasCrops
                            ? 'bg-[#e8c987] text-[#141016] hover:bg-[#f6e1ad] active:scale-[0.98]'
                            : canStarter
                              ? 'border border-[#e8c987]/40 bg-[#e8c987]/14 text-[#f6e1ad] hover:bg-[#e8c987]/22 active:scale-[0.98]'
                              : 'border border-white/10 bg-white/[0.03] text-white/35 cursor-not-allowed'
                        }`}
                      >
                        {hasCrops
                          ? 'Gotuj z własnych zbiorów'
                          : canStarter
                            ? 'Ugotuj z domowej spiżarni (Start)'
                            : 'Zbierz składniki w Ogródku Domu'}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
