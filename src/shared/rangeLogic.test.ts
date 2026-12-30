import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createInitialRangeMatch,
  startRangeMatch,
  beginRangeRound,
  applyRangeRoundScore,
  finalizeRangeRound,
  advanceRangeToNextRound,
  formatRangeTimer,
  computeRangeRewards,
  getRangeRoundConfig,
} from './rangeLogic.ts';

test('range match progresses cleanly through 3 rounds and declares higher scorer as winner', () => {
  const init = createInitialRangeMatch();
  assert.equal(init.active, false);
  assert.equal(init.phase, 'practice');

  let m = startRangeMatch(1000, 3);
  assert.equal(m.active, true);
  assert.equal(m.phase, 'countdown');
  assert.equal(m.round, 1);

  // Round 1: Zus 320 vs Piter 240
  m = beginRangeRound(m, 4200);
  assert.equal(m.phase, 'round');
  m = applyRangeRoundScore(m, 'girl', 120, true);
  m = applyRangeRoundScore(m, 'girl', 200, false);
  m = applyRangeRoundScore(m, 'boy', 240, true);
  m = finalizeRangeRound(m, 34200);
  assert.equal(m.phase, 'round_end');
  assert.equal(m.roundWins.girl, 1);
  assert.equal(m.roundWins.boy, 0);
  assert.equal(m.history.length, 1);
  assert.equal(m.history[0].winner, 'girl');

  // Round 2: Piter dominates 500 vs 200
  m = advanceRangeToNextRound(m, 39000);
  assert.equal(m.round, 2);
  assert.equal(m.phase, 'countdown');
  assert.equal(getRangeRoundConfig(2).goldenEnabled, true);

  m = beginRangeRound(m, 42200);
  m = applyRangeRoundScore(m, 'boy', 500, true);
  m = applyRangeRoundScore(m, 'girl', 200, false);
  m = finalizeRangeRound(m, 72200);
  assert.equal(m.roundWins.boy, 1);
  assert.equal(m.totalScores.boy, 740);
  assert.equal(m.totalScores.girl, 520);

  // Round 3: Draw round -> Piter wins overall on total score
  m = advanceRangeToNextRound(m, 77000);
  m = beginRangeRound(m, 80200);
  m = applyRangeRoundScore(m, 'girl', 300, false);
  m = applyRangeRoundScore(m, 'boy', 300, false);
  m = finalizeRangeRound(m, 110200);
  assert.equal(m.phase, 'match_end');
  assert.equal(m.winner, 'boy');
  assert.equal(m.history.length, 3);
});

test('formatRangeTimer and computeRangeRewards behave accurately', () => {
  assert.equal(formatRangeTimer(29_400), '00:30');
  assert.equal(formatRangeTimer(5_001), '00:06');
  assert.equal(formatRangeTimer(0), '00:00');
  assert.equal(formatRangeTimer(-500), '00:00');

  const winReward = computeRangeRewards('girl', 'girl', 880);
  const loseReward = computeRangeRewards('girl', 'boy', 440);
  assert.ok(winReward.coins > loseReward.coins);
  assert.equal(winReward.stars, 5);
  assert.equal(loseReward.stars, 2);
});
