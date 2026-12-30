export type RangeRole = 'girl' | 'boy';

export interface RangeRoundConfig {
  round: number;
  title: string;
  subtitle: string;
  durationSec: number;
  speedMult: number;
  goldenEnabled: boolean;
  scoreMult: number;
}

export interface RangeRoundRecord {
  round: number;
  girlScore: number;
  boyScore: number;
  girlHits: number;
  boyHits: number;
  girlHeadshots: number;
  boyHeadshots: number;
  winner: RangeRole | 'draw';
}

export interface RangeMatchState {
  id: string;
  active: boolean;
  phase: 'practice' | 'countdown' | 'round' | 'round_end' | 'match_end';
  round: number;
  totalRounds: number;
  phaseStartedAt: number;
  phaseEndsAt: number;
  roundScores: { girl: number; boy: number };
  roundHits: { girl: number; boy: number };
  roundHeadshots: { girl: number; boy: number };
  totalScores: { girl: number; boy: number };
  roundWins: { girl: number; boy: number };
  history: RangeRoundRecord[];
  winner: RangeRole | 'draw' | null;
}

export const RANGE_COUNTDOWN_MS = 3200;
export const RANGE_ROUND_BREAK_MS = 4500;

export const RANGE_ROUND_CONFIGS: RangeRoundConfig[] = [
  {
    round: 1,
    title: 'Runda 1 · Rozgrzewka',
    subtitle: '4 tory strzeleckie — celuj precyzyjnie w dziesiątkę',
    durationSec: 30,
    speedMult: 1.0,
    goldenEnabled: false,
    scoreMult: 1,
  },
  {
    round: 2,
    title: 'Runda 2 · Ruchome Cele',
    subtitle: 'Podwójne szyny przyspieszają + pojawiają się złote cele VIP!',
    durationSec: 30,
    speedMult: 1.35,
    goldenEnabled: true,
    scoreMult: 1,
  },
  {
    round: 3,
    title: 'Runda 3 · Finał x1.5',
    subtitle: 'Maksymalne tempo, złote cele x2 i bonus finałowy +50%!',
    durationSec: 30,
    speedMult: 1.65,
    goldenEnabled: true,
    scoreMult: 1.5,
  },
];

export function getRangeRoundConfig(round: number): RangeRoundConfig {
  const idx = Math.max(0, Math.min(RANGE_ROUND_CONFIGS.length - 1, Math.floor(round) - 1));
  return RANGE_ROUND_CONFIGS[idx];
}

export function createInitialRangeMatch(): RangeMatchState {
  return {
    id: '',
    active: false,
    phase: 'practice',
    round: 0,
    totalRounds: 3,
    phaseStartedAt: 0,
    phaseEndsAt: 0,
    roundScores: { girl: 0, boy: 0 },
    roundHits: { girl: 0, boy: 0 },
    roundHeadshots: { girl: 0, boy: 0 },
    totalScores: { girl: 0, boy: 0 },
    roundWins: { girl: 0, boy: 0 },
    history: [],
    winner: null,
  };
}

export function startRangeMatch(nowMs = Date.now(), totalRounds = 3): RangeMatchState {
  const clampedRounds = Math.max(1, Math.min(3, Math.floor(totalRounds)));
  return {
    id: `rng_${nowMs}_${Math.random().toString(36).slice(2, 6)}`,
    active: true,
    phase: 'countdown',
    round: 1,
    totalRounds: clampedRounds,
    phaseStartedAt: nowMs,
    phaseEndsAt: nowMs + RANGE_COUNTDOWN_MS,
    roundScores: { girl: 0, boy: 0 },
    roundHits: { girl: 0, boy: 0 },
    roundHeadshots: { girl: 0, boy: 0 },
    totalScores: { girl: 0, boy: 0 },
    roundWins: { girl: 0, boy: 0 },
    history: [],
    winner: null,
  };
}

export function beginRangeRound(match: RangeMatchState, nowMs = Date.now()): RangeMatchState {
  const cfg = getRangeRoundConfig(match.round);
  return {
    ...match,
    phase: 'round',
    phaseStartedAt: nowMs,
    phaseEndsAt: nowMs + cfg.durationSec * 1000,
    roundScores: { girl: 0, boy: 0 },
    roundHits: { girl: 0, boy: 0 },
    roundHeadshots: { girl: 0, boy: 0 },
  };
}

export function applyRangeRoundScore(
  match: RangeMatchState,
  role: RangeRole,
  points: number,
  isHeadshot = false,
): RangeMatchState {
  if (!match.active || match.phase !== 'round') return match;
  const safePts = Math.max(0, Math.min(5000, Math.round(points)));
  if (safePts <= 0) return match;
  return {
    ...match,
    roundScores: {
      ...match.roundScores,
      [role]: match.roundScores[role] + safePts,
    },
    roundHits: {
      ...match.roundHits,
      [role]: match.roundHits[role] + 1,
    },
    roundHeadshots: {
      ...match.roundHeadshots,
      [role]: match.roundHeadshots[role] + (isHeadshot ? 1 : 0),
    },
    totalScores: {
      ...match.totalScores,
      [role]: match.totalScores[role] + safePts,
    },
  };
}

export function resolveRangeMatchWinner(
  totalScores: { girl: number; boy: number },
  roundWins: { girl: number; boy: number },
): RangeRole | 'draw' {
  if (totalScores.girl > totalScores.boy) return 'girl';
  if (totalScores.boy > totalScores.girl) return 'boy';
  if (roundWins.girl > roundWins.boy) return 'girl';
  if (roundWins.boy > roundWins.girl) return 'boy';
  return 'draw';
}

export function finalizeRangeRound(match: RangeMatchState, nowMs = Date.now()): RangeMatchState {
  if (!match.active || match.phase !== 'round') return match;
  const gScore = match.roundScores.girl;
  const bScore = match.roundScores.boy;
  const roundWinner: RangeRole | 'draw' = gScore > bScore ? 'girl' : bScore > gScore ? 'boy' : 'draw';
  const record: RangeRoundRecord = {
    round: match.round,
    girlScore: gScore,
    boyScore: bScore,
    girlHits: match.roundHits.girl,
    boyHits: match.roundHits.boy,
    girlHeadshots: match.roundHeadshots.girl,
    boyHeadshots: match.roundHeadshots.boy,
    winner: roundWinner,
  };
  const nextWins = {
    girl: match.roundWins.girl + (roundWinner === 'girl' ? 1 : 0),
    boy: match.roundWins.boy + (roundWinner === 'boy' ? 1 : 0),
  };
  const nextHistory = [...match.history, record];
  const isFinal = match.round >= match.totalRounds;

  if (isFinal) {
    return {
      ...match,
      phase: 'match_end',
      phaseStartedAt: nowMs,
      phaseEndsAt: 0,
      roundWins: nextWins,
      history: nextHistory,
      winner: resolveRangeMatchWinner(match.totalScores, nextWins),
    };
  }

  return {
    ...match,
    phase: 'round_end',
    phaseStartedAt: nowMs,
    phaseEndsAt: nowMs + RANGE_ROUND_BREAK_MS,
    roundWins: nextWins,
    history: nextHistory,
  };
}

export function advanceRangeToNextRound(match: RangeMatchState, nowMs = Date.now()): RangeMatchState {
  if (!match.active || match.phase !== 'round_end') return match;
  const nextRound = Math.min(match.totalRounds, match.round + 1);
  return {
    ...match,
    round: nextRound,
    phase: 'countdown',
    phaseStartedAt: nowMs,
    phaseEndsAt: nowMs + RANGE_COUNTDOWN_MS,
    roundScores: { girl: 0, boy: 0 },
    roundHits: { girl: 0, boy: 0 },
    roundHeadshots: { girl: 0, boy: 0 },
  };
}

export function formatRangeTimer(msRemaining: number): string {
  const sec = Math.max(0, Math.ceil(msRemaining / 1000));
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function computeRangeRewards(
  winner: RangeRole | 'draw' | null,
  role: RangeRole,
  playerTotalScore: number,
): { coins: number; stars: number; lovePts: number } {
  const baseCoins = Math.max(15, Math.min(180, Math.round(playerTotalScore / 22)));
  const isWinner = winner === role;
  const isDraw = winner === 'draw';
  const bonusCoins = isWinner ? 60 : isDraw ? 35 : 20;
  return {
    coins: baseCoins + bonusCoins,
    stars: isWinner ? 5 : isDraw ? 3 : 2,
    lovePts: 14,
  };
}
