import React, { useEffect, useState } from 'react';
import {
  Award,
  BookOpen,
  CloudSun,
  Compass,
  Frame,
  Sparkles,
  Trophy,
  X,
  Check,
  Navigation,
  ShoppingBag,
} from 'lucide-react';
import { SCENE_CATALOG, type HeroRole, type SceneId } from '../shared/mpLogic.ts';
import {
  DECOR_CATALOG,
  DUO_QUEST_POOL,
  LIVING_NPCS,
  TOURNAMENT_STAGES,
  computeArkadiaArtOffer,
  getNpcCurrentScene,
  type ChronicleEntry,
  type DuoQuestBoard,
  type HomeDecorState,
  type TournamentState,
  type WeatherState,
} from '../shared/ecosystemLogic.ts';

export interface SavedArtworkItem {
  id: string;
  title: string;
  authorName: string;
  imageDataUrl: string;
  score?: number;
  createdAt: number;
}

type HubTab = 'quests' | 'tournament' | 'npcs' | 'arkadia_art' | 'chronicle';

interface WorldHubModalProps {
  open: boolean;
  initialTab?: HubTab;
  online: boolean;
  partnerOnline: boolean;
  selfRole: HeroRole;
  partnerName: string | null;
  day: number;
  mins: number;
  coins: number;
  weather: WeatherState;
  duoQuests: DuoQuestBoard;
  tournament: TournamentState | null;
  homeDecor: HomeDecorState;
  chronicle: ChronicleEntry[];
  savedPaintings: SavedArtworkItem[];
  completedNpcQuests: Record<string, boolean>;
  onClose: () => void;
  onCycleWeather: () => void;
  onClaimQuest: (questId: string, coins: number, love: number, unlockDecorId?: string) => void;
  onStartTournament: (stageCount: 3 | 5) => void;
  onLaunchTournamentStage: (scene: SceneId, stageId: string) => void;
  onRecordDemoStage: (girlPts: number, boyPts: number) => void;
  onEndTournament: () => void;
  onCompleteNpcQuest: (npcId: string, coins: number, relPts: number) => void;
  onTravelScene: (scene: SceneId) => void;
  onBuyDecor: (itemId: string, price: number) => void;
  onHangPaintingInHome: (art: SavedArtworkItem, slotId: 'living_left' | 'living_center' | 'living_right' | 'bedroom_main') => void;
  onSellPaintingInArkadia: (art: SavedArtworkItem, price: number, collectorName: string) => void;
  onAddMemoryNote: (title: string, desc: string) => void;
}

export const WorldHubModal: React.FC<WorldHubModalProps> = ({
  open,
  initialTab = 'quests',
  partnerOnline,
  partnerName,
  day,
  mins,
  coins,
  weather,
  duoQuests,
  tournament,
  homeDecor,
  chronicle,
  savedPaintings,
  completedNpcQuests,
  onClose,
  onCycleWeather,
  onClaimQuest,
  onStartTournament,
  onLaunchTournamentStage,
  onRecordDemoStage,
  onEndTournament,
  onCompleteNpcQuest,
  onTravelScene,
  onBuyDecor,
  onHangPaintingInHome,
  onSellPaintingInArkadia,
  onAddMemoryNote,
}) => {
  const [tab, setTab] = useState<HubTab>(initialTab);
  const [noteTitle, setNoteTitle] = useState('');
  const [noteDesc, setNoteDesc] = useState('');

  useEffect(() => {
    if (open) setTab(initialTab);
  }, [open, initialTab]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const hasHaykaPerk = Boolean(completedNpcQuests['hayka']);
  const discountMult = hasHaykaPerk ? 0.85 : 1.0;

  const tabs: Array<{ id: HubTab; label: string; icon: React.ReactNode }> = [
    { id: 'quests', label: 'Kontrakty 2P', icon: <Award className="h-4 w-4" /> },
    { id: 'tournament', label: 'Turniej Par', icon: <Trophy className="h-4 w-4" /> },
    { id: 'npcs', label: 'Mieszkańcy & Pogoda', icon: <CloudSun className="h-4 w-4" /> },
    { id: 'arkadia_art', label: 'Galeria & Meble', icon: <ShoppingBag className="h-4 w-4" /> },
    { id: 'chronicle', label: 'Kronika Świata', icon: <BookOpen className="h-4 w-4" /> },
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-2.5 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-label="Centrum Świata Zus & Piter"
      data-testid="world-hub-modal"
    >
      <div className="flex max-h-[92dvh] w-full max-w-5xl flex-col overflow-hidden rounded-3xl border border-[#e8c987]/25 bg-[#120f17] text-[#faf6ef] shadow-[0_24px_70px_rgba(0,0,0,0.75)]">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-white/10 px-5 py-4">
          <div className="min-w-0">
            <h2 className="font-serif text-lg sm:text-xl font-bold tracking-wide text-[#faf6ef] truncate">
              Centrum Świata — Dzień {day}
            </h2>
            <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-[#faf6ef]/65 tabular-nums">
              <span>{weather.emoji} {weather.label}</span>
              <span aria-hidden="true">·</span>
              <span>🪙 {coins} monet</span>
              <span aria-hidden="true">·</span>
              <span>{partnerOnline && partnerName ? `Razem z ${partnerName}` : 'Tryb Solo'}</span>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Zamknij centrum świata"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-white/15 bg-white/5 text-[#faf6ef]/80 hover:bg-white/12 hover:text-white active:scale-95 transition cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Tablet-Friendly Scrollable Segmented Tabs (>=44px height) */}
        <div className="flex items-center gap-1.5 overflow-x-auto border-b border-white/10 bg-black/25 px-4 py-2.5">
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              data-hub-tab={t.id}
              onClick={() => setTab(t.id)}
              className={`inline-flex min-h-[44px] shrink-0 items-center gap-2 rounded-xl px-4 text-xs sm:text-sm font-semibold whitespace-nowrap transition cursor-pointer ${
                tab === t.id
                  ? 'bg-[#e8c987] text-[#141016] shadow-sm'
                  : 'text-[#faf6ef]/75 hover:bg-white/8 hover:text-white'
              }`}
            >
              {t.icon}
              <span>{t.label}</span>
            </button>
          ))}
        </div>

        {/* Content Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6">
          {/* TAB 1: DAILY DUO CONTRACTS */}
          {tab === 'quests' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-base font-bold text-white">Wspólne Kontrakty Dnia</h3>
                  <p className="text-xs text-[#faf6ef]/65">
                    Postęp jest wspólny dla Zusa i Pitera. Ukończone kontrakty odblokowują meble i złote monety.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {duoQuests.questIds.map((qid) => {
                  const def = DUO_QUEST_POOL.find((q) => q.id === qid);
                  if (!def) return null;
                  const prog = Math.min(def.target, duoQuests.progress[qid] || 0);
                  const done = prog >= def.target;
                  const claimed = Boolean(duoQuests.claimed[qid]);
                  const pct = Math.round((prog / Math.max(1, def.target)) * 100);
                  return (
                    <div key={qid} className="flex flex-col justify-between rounded-2xl border border-white/10 bg-white/[0.03] p-4">
                      <div>
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-2.5">
                            <span className="text-2xl">{def.emoji}</span>
                            <div>
                              <h4 className="text-sm font-bold text-white">{def.title}</h4>
                              <p className="text-xs text-[#faf6ef]/65">{def.desc}</p>
                            </div>
                          </div>
                          <span className="text-xs font-mono tabular-nums text-[#e8c987]">
                            {prog}/{def.target}
                          </span>
                        </div>
                        <div className="mt-3 h-2.5 w-full overflow-hidden rounded-full bg-white/10">
                          <div
                            className={`h-full rounded-full transition-all ${done ? 'bg-emerald-400' : 'bg-[#e8c987]'}`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>

                      <div className="mt-4 flex items-center justify-between gap-3">
                        <span className="text-xs text-[#faf6ef]/70 tabular-nums">
                          Nagroda: +{def.rewardCoins}🪙 · +{def.rewardLove}♥
                          {def.unlockDecorId ? ' · Meble VIP' : ''}
                        </span>
                        <button
                          type="button"
                          disabled={!done || claimed}
                          onClick={() => onClaimQuest(def.id, def.rewardCoins, def.rewardLove, def.unlockDecorId)}
                          className={`min-h-[44px] rounded-xl px-4 text-xs font-bold whitespace-nowrap transition cursor-pointer ${
                            claimed
                              ? 'border border-emerald-400/25 bg-emerald-500/10 text-emerald-300 cursor-default'
                              : done
                                ? 'bg-[#e8c987] text-[#141016] hover:bg-[#f6e1ad] active:scale-95'
                                : 'border border-white/10 bg-white/5 text-white/35 cursor-not-allowed'
                          }`}
                        >
                          {claimed ? 'Odebrano ✓' : done ? 'Odbierz nagrodę' : 'W trakcie'}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* TAB 2: GRAND PRIX PAR TOURNAMENT */}
          {tab === 'tournament' && (
            <div className="space-y-5">
              {!tournament ? (
                <div className="mx-auto max-w-2xl rounded-2xl border border-[#e8c987]/25 bg-white/[0.03] p-6 text-center">
                  <Trophy className="mx-auto h-12 w-12 text-[#e8c987]" />
                  <h3 className="mt-3 font-serif text-2xl font-bold text-white">Grand Prix Zus & Piter</h3>
                  <p className="mt-1.5 text-sm text-[#faf6ef]/70">
                    Rozegrajcie serię powiązanych konkurencji (Strzelnica → Malowanie → Kuchnia → Lodowisko → Kart). Zwycięzca zdobywa Puchar stawiany na półce w Domu!
                  </p>
                  <div className="mt-6 flex flex-wrap justify-center gap-3">
                    <button
                      type="button"
                      data-start-gp="3"
                      onClick={() => onStartTournament(3)}
                      className="min-h-[52px] rounded-2xl bg-[#e8c987] px-6 text-sm font-extrabold text-[#141016] hover:bg-[#f6e1ad] active:scale-[0.98] transition cursor-pointer"
                    >
                      🏆 Szybki Turniej (3 konkurencje)
                    </button>
                    <button
                      type="button"
                      data-start-gp="5"
                      onClick={() => onStartTournament(5)}
                      className="min-h-[52px] rounded-2xl border border-[#e8c987]/40 bg-[#e8c987]/12 px-6 text-sm font-bold text-[#f6e1ad] hover:bg-[#e8c987]/20 active:scale-[0.98] transition cursor-pointer"
                    >
                      👑 Wielki Szlem (5 konkurencji)
                    </button>
                  </div>
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#e8c987]/30 bg-white/[0.04] p-4">
                    <div>
                      <div className="text-xs font-semibold text-[#e8c987]">
                        {tournament.phase === 'finished'
                          ? 'Turniej Zakończony · Puchar trafił do Domu!'
                          : `Etap ${tournament.currentIndex + 1} z ${tournament.stages.length}`}
                      </div>
                      <div className="mt-1 flex items-center gap-5 text-lg font-bold tabular-nums">
                        <span className="text-pink-300">Zus: {tournament.scores.girl} pkt</span>
                        <span className="text-white/30">vs</span>
                        <span className="text-sky-300">Piter: {tournament.scores.boy} pkt</span>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={onEndTournament}
                      className="min-h-[44px] rounded-xl border border-white/15 bg-white/5 px-4 text-xs font-semibold text-white/80 hover:bg-white/10 cursor-pointer"
                    >
                      Zakończ turniej
                    </button>
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    {tournament.stages.map((sid, idx) => {
                      const st = TOURNAMENT_STAGES.find((s) => s.id === sid);
                      if (!st) return null;
                      const hist = tournament.stageHistory[idx];
                      const isCurrent = tournament.phase === 'active' && idx === tournament.currentIndex;
                      return (
                        <div
                          key={`${sid}_${idx}`}
                          className={`flex flex-col justify-between rounded-2xl border p-4 ${
                            isCurrent
                              ? 'border-[#e8c987] bg-[#e8c987]/10'
                              : hist
                                ? 'border-emerald-400/25 bg-emerald-500/[0.06]'
                                : 'border-white/10 bg-white/[0.02] opacity-70'
                          }`}
                        >
                          <div>
                            <div className="flex items-center justify-between text-xs text-[#faf6ef]/65">
                              <span>Etap {idx + 1}</span>
                              {hist && <span className="text-emerald-300">Ukończono ✓</span>}
                            </div>
                            <h4 className="mt-1.5 text-sm font-bold text-white">
                              {st.emoji} {st.title}
                            </h4>
                            <p className="mt-1 text-xs text-[#faf6ef]/65">{st.hint}</p>
                            {hist && (
                              <p className="mt-2 text-xs font-mono tabular-nums text-[#f6e1ad]">
                                Zus {hist.girlPts} : {hist.boyPts} Piter
                              </p>
                            )}
                          </div>

                          {isCurrent && (
                            <div className="mt-4 flex flex-col gap-2">
                              <button
                                type="button"
                                onClick={() => onLaunchTournamentStage(st.scene, st.id)}
                                className="min-h-[44px] w-full rounded-xl bg-[#e8c987] px-3 text-xs font-bold text-[#141016] hover:bg-[#f6e1ad] active:scale-95 cursor-pointer"
                              >
                                Przejdź do konkurencji →
                              </button>
                              <button
                                type="button"
                                onClick={() => onRecordDemoStage(180 + idx * 40, partnerOnline ? 160 + idx * 35 : 0)}
                                className="min-h-[40px] w-full rounded-xl border border-white/15 bg-white/5 px-3 text-[11px] font-semibold text-[#faf6ef]/80 hover:bg-white/10 cursor-pointer"
                              >
                                Zapisz wynik etapu i dalej
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* TAB 3: LIVING NPCs, SCHEDULES & DYNAMIC WEATHER */}
          {tab === 'npcs' && (
            <div className="space-y-5">
              {/* Weather Control Card */}
              <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-white/12 bg-white/[0.03] p-4">
                <div className="flex items-center gap-3.5">
                  <span className="text-3xl">{weather.emoji}</span>
                  <div>
                    <h3 className="text-sm font-bold text-white">Aktualna Pogoda: {weather.label}</h3>
                    <p className="text-xs text-[#faf6ef]/70">{weather.effectText}</p>
                  </div>
                </div>
                <button
                  type="button"
                  data-cycle-weather="true"
                  onClick={onCycleWeather}
                  className="min-h-[46px] rounded-xl border border-[#e8c987]/35 bg-[#e8c987]/12 px-4 text-xs font-bold text-[#f6e1ad] hover:bg-[#e8c987]/22 active:scale-95 transition cursor-pointer"
                >
                  Zmień pogodę (Sync 2P)
                </button>
              </div>

              {/* Living NPCs with Real-Time Location & Quests */}
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {LIVING_NPCS.map((npc) => {
                  const curScene = getNpcCurrentScene(npc.npcId, mins);
                  const meta = SCENE_CATALOG[curScene];
                  const done = Boolean(completedNpcQuests[npc.npcId]);
                  return (
                    <div key={npc.npcId} className="flex flex-col justify-between rounded-2xl border border-white/10 bg-white/[0.03] p-4">
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2.5">
                            <span className="text-2xl">{npc.emoji}</span>
                            <div>
                              <h4 className="text-sm font-bold text-white">{npc.name}</h4>
                              <p className="text-xs text-sky-300">
                                Teraz w: {meta.emoji} {meta.label}
                              </p>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              onTravelScene(curScene);
                              onClose();
                            }}
                            className="inline-flex min-h-[40px] items-center gap-1 rounded-xl border border-white/15 bg-white/5 px-3 text-xs font-semibold text-white hover:bg-white/10 cursor-pointer"
                          >
                            <Navigation className="h-3.5 w-3.5" />
                            <span>Idź</span>
                          </button>
                        </div>

                        <div className="mt-3 border-t border-white/8 pt-3">
                          <div className="text-xs font-bold text-[#f6e1ad]">Zadanie: {npc.questTitle}</div>
                          <p className="mt-0.5 text-xs text-[#faf6ef]/70">{npc.questDesc}</p>
                          <p className="mt-2 text-[11px] text-emerald-300">
                            Profit przyjaźni: <strong>{npc.perkTitle}</strong> — {npc.perkDesc}
                          </p>
                        </div>
                      </div>

                      <div className="mt-4 flex items-center justify-between gap-2">
                        <span className="text-xs text-[#faf6ef]/65 tabular-nums">
                          +{npc.questRewardCoins}🪙 · +{npc.questRewardRel} relacji
                        </span>
                        <button
                          type="button"
                          disabled={done}
                          onClick={() => onCompleteNpcQuest(npc.npcId, npc.questRewardCoins, npc.questRewardRel)}
                          className={`min-h-[44px] rounded-xl px-4 text-xs font-bold transition cursor-pointer ${
                            done
                              ? 'border border-emerald-400/30 bg-emerald-500/12 text-emerald-300 cursor-default'
                              : 'bg-[#e8c987] text-[#141016] hover:bg-[#f6e1ad] active:scale-95'
                          }`}
                        >
                          {done ? 'Profit aktywny ✓' : 'Oddaj zadanie'}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* TAB 4: ARKADIA ART EXHIBITION & HOME DECOR SHOP */}
          {tab === 'arkadia_art' && (
            <div className="space-y-6">
              {/* Saved Paintings -> Hang in Home OR Sell in Arkadia */}
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-base font-bold text-white">Twoje Obrazy z Pracowni</h3>
                    <p className="text-xs text-[#faf6ef]/65">
                      Powieś obraz w złotej ramie na ścianie Domu albo wystaw go w Galerii Arkadia!
                      {weather.kind === 'golden_hour' ? ' 🌅 Złota Godzina: +40% ceny w Arkadii!' : ''}
                    </p>
                  </div>
                </div>

                {savedPaintings.length === 0 ? (
                  <div className="mt-3 rounded-2xl border border-white/10 bg-white/[0.02] p-5 text-center text-xs text-[#faf6ef]/60">
                    Brak zapisanych obrazów. Wejdź do <strong>Pracowni Malarskiej w Domu</strong> i namaluj swoje pierwsze dzieło!
                  </div>
                ) : (
                  <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                    {savedPaintings.slice(0, 8).map((art) => {
                      const offer = computeArkadiaArtOffer(art.score || 72, weather.kind, hasHaykaPerk ? 1 : 0);
                      return (
                        <div key={art.id} className="flex gap-3 rounded-2xl border border-white/10 bg-white/[0.03] p-3">
                          <img
                            src={art.imageDataUrl}
                            alt={art.title}
                            referrerPolicy="no-referrer"
                            className="h-24 w-32 shrink-0 rounded-xl border border-[#e8c987]/35 bg-white object-cover"
                          />
                          <div className="flex flex-1 flex-col justify-between min-w-0">
                            <div>
                              <h4 className="text-sm font-bold text-white truncate">{art.title}</h4>
                              <p className="text-[11px] text-[#faf6ef]/60 truncate">
                                Autor: {art.authorName} · {offer.collectorName}: „{offer.price}🪙”
                              </p>
                            </div>
                            <div className="mt-2 flex flex-wrap gap-2">
                              <button
                                type="button"
                                onClick={() => onHangPaintingInHome(art, 'living_center')}
                                className="inline-flex min-h-[40px] items-center gap-1 rounded-xl border border-[#e8c987]/40 bg-[#e8c987]/15 px-3 text-xs font-bold text-[#f6e1ad] hover:bg-[#e8c987]/25 cursor-pointer"
                              >
                                <Frame className="h-3.5 w-3.5" />
                                <span>Powieś w Domu</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => onSellPaintingInArkadia(art, offer.price, offer.collectorName)}
                                className="inline-flex min-h-[40px] items-center gap-1 rounded-xl bg-emerald-400 px-3 text-xs font-bold text-[#0c1a12] hover:bg-emerald-300 cursor-pointer"
                              >
                                <span>Sprzedaj (+{offer.price}🪙)</span>
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Arkadia Furniture & Lighting Shop */}
              <div>
                <h3 className="text-base font-bold text-white">
                  Salon Meblowy Arkadii — Dekoracje Domu {hasHaykaPerk ? '(Zniżka -15% Hayki!)' : ''}
                </h3>
                <p className="text-xs text-[#faf6ef]/65">
                  Kupione meble i lampki ustawisz dowolnie wewnątrz Domu w trybie „🛋️ Dekoruj” (zsynchronizowane 2P).
                </p>
                <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  {DECOR_CATALOG.filter((d) => d.price > 0).map((item) => {
                    const owned = homeDecor.ownedIds.includes(item.id);
                    const finalPrice = Math.round(item.price * discountMult);
                    return (
                      <div key={item.id} className="flex flex-col justify-between rounded-2xl border border-white/10 bg-white/[0.03] p-3.5">
                        <div>
                          <div className="text-2xl">{item.emoji}</div>
                          <h4 className="mt-1.5 text-sm font-bold text-white">{item.name}</h4>
                          <p className="text-xs text-[#e8c987] tabular-nums">{finalPrice} monet</p>
                        </div>
                        <button
                          type="button"
                          disabled={owned || coins < finalPrice}
                          onClick={() => onBuyDecor(item.id, finalPrice)}
                          className={`mt-3 min-h-[42px] w-full rounded-xl text-xs font-bold transition cursor-pointer ${
                            owned
                              ? 'border border-emerald-400/25 bg-emerald-500/10 text-emerald-300 cursor-default'
                              : coins >= finalPrice
                                ? 'bg-[#e8c987] text-[#141016] hover:bg-[#f6e1ad] active:scale-95'
                                : 'border border-white/10 bg-white/5 text-white/35 cursor-not-allowed'
                          }`}
                        >
                          {owned ? 'Posiadasz ✓' : `Kup (${finalPrice}🪙)`}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* TAB 5: SHARED WORLD CHRONICLE (MEMORIES ALBUM) */}
          {tab === 'chronicle' && (
            <div className="space-y-5">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!noteTitle.trim()) return;
                  onAddMemoryNote(noteTitle.trim(), noteDesc.trim() || 'Wspólna chwila Zusa i Pitera');
                  setNoteTitle('');
                  setNoteDesc('');
                }}
                className="grid grid-cols-1 gap-2.5 rounded-2xl border border-white/12 bg-white/[0.03] p-4 sm:grid-cols-[1fr_1.4fr_auto]"
              >
                <input
                  type="text"
                  value={noteTitle}
                  onChange={(e) => setNoteTitle(e.target.value)}
                  placeholder="Tytuł wspomnienia (np. Pierwsza kolacja)"
                  maxLength={50}
                  className="min-h-[46px] rounded-xl border border-white/15 bg-black/30 px-3.5 text-sm text-white placeholder:text-white/35"
                />
                <input
                  type="text"
                  value={noteDesc}
                  onChange={(e) => setNoteDesc(e.target.value)}
                  placeholder="Krótki opis chwili..."
                  maxLength={120}
                  className="min-h-[46px] rounded-xl border border-white/15 bg-black/30 px-3.5 text-sm text-white placeholder:text-white/35"
                />
                <button
                  type="submit"
                  className="inline-flex min-h-[46px] items-center justify-center gap-1.5 rounded-xl bg-[#e8c987] px-5 text-xs font-bold text-[#141016] hover:bg-[#f6e1ad] active:scale-95 cursor-pointer"
                >
                  <Sparkles className="h-4 w-4" />
                  <span>Zapisz w Kronice</span>
                </button>
              </form>

              {chronicle.length === 0 ? (
                <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-8 text-center text-sm text-[#faf6ef]/60">
                  <Compass className="mx-auto mb-2 h-8 w-8 text-[#e8c987]/60" />
                  Wasza wspólna Kronika Świata zapisuje wygrane turnieje, obrazy, dania z Kuchni 2P i Wasze wpisy — dodajcie pierwszy wpis powyżej!
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {chronicle.map((entry) => (
                    <div key={entry.id} className="flex gap-3 rounded-2xl border border-white/10 bg-white/[0.03] p-4">
                      {entry.imageDataUrl ? (
                        <img
                          src={entry.imageDataUrl}
                          alt={entry.title}
                          referrerPolicy="no-referrer"
                          className="h-20 w-24 shrink-0 rounded-xl border border-[#e8c987]/35 object-cover"
                        />
                      ) : (
                        <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-[#e8c987]/12 text-2xl">
                          {entry.emoji}
                        </div>
                      )}
                      <div className="min-w-0">
                        <div className="text-[11px] font-semibold text-[#e8c987]">Dzień {entry.day}</div>
                        <h4 className="text-sm font-bold text-white truncate">{entry.title}</h4>
                        <p className="mt-0.5 text-xs text-[#faf6ef]/70">{entry.desc}</p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
