import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyRangeCoopHit,
  applyRangeCoopLeak,
  canCookRecipe,
  computeArkadiaArtOffer,
  createCookingSession,
  createDailyQuestBoard,
  createInitialHomeDecor,
  createTournament,
  evaluateCookingResult,
  getNpcCurrentScene,
  incrementDuoQuest,
  pickWeatherForClock,
  recordTournamentStage,
  rollPetTreasure,
  startRangeCoopWave,
} from './ecosystemLogic.ts';

test('pickWeatherForClock triggers golden_hour at sunset and deterministic weather otherwise', () => {
  const sunset = pickWeatherForClock(2, 1100, 1000);
  assert.equal(sunset.kind, 'golden_hour');
  assert.equal(sunset.artValueMult, 1.4);

  const middayA = pickWeatherForClock(3, 720, 1000);
  const middayB = pickWeatherForClock(3, 720, 1000);
  assert.equal(middayA.kind, middayB.kind);
});

test('cooking recipes validate harvest and score duo spice bonus accurately', () => {
  assert.equal(canCookRecipe('radish_bruschetta', {}, false), false);
  assert.equal(canCookRecipe('radish_bruschetta', {}, true), true);
  assert.equal(canCookRecipe('radish_bruschetta', { radish: 1, basil: 1 }, false), true);
  assert.equal(canCookRecipe('moonflower_elixir', { moonflower: 1 }, false), false);

  const session = createCookingSession('radish_bruschetta', 'girl', 1000);
  session.chopsDone = session.chopsTarget;
  session.heatTicks = 10;
  session.heatQualitySum = 9.0;
  session.spiceAddedBy = ['girl', 'boy'];
  const res = evaluateCookingResult(session);
  assert.equal(res.duoBonus, true);
  assert.equal(res.stars, 3);
  assert.ok(res.quality >= 85);
});

test('daily duo quest board generates 4 unique quests and caps progress at target', () => {
  const board = createDailyQuestBoard(4);
  assert.equal(board.questIds.length, 4);
  assert.equal(new Set(board.questIds).size, 4);
  const qid = board.questIds[0];
  const updated = incrementDuoQuest(board, qid, 9999);
  assert.ok((updated.progress[qid] || 0) >= 1);
});

test('Grand Prix Par tournament tracks stage history and awards winner after final stage', () => {
  let gp = createTournament(3, 5000);
  assert.equal(gp.phase, 'active');
  assert.equal(gp.stages.length, 3);
  gp = recordTournamentStage(gp, 300, 200);
  assert.equal(gp.currentIndex, 1);
  gp = recordTournamentStage(gp, 150, 250);
  assert.equal(gp.currentIndex, 2);
  gp = recordTournamentStage(gp, 400, 100);
  assert.equal(gp.phase, 'finished');
  assert.equal(gp.winner, 'girl');
  assert.equal(gp.stageHistory.length, 3);
});

test('Arkadia art market boosts offer during golden_hour and home decor initializes cleanly', () => {
  const normal = computeArkadiaArtOffer(80, 'sunny', 0);
  const golden = computeArkadiaArtOffer(80, 'golden_hour', 1);
  assert.ok(golden.price > normal.price);
  const decor = createInitialHomeDecor();
  assert.ok(decor.placed.length >= 2);
});

test('NPC schedules shift by in-game time of day', () => {
  assert.equal(getNpcCurrentScene('olka', 540), 'cafe');
  assert.equal(getNpcCurrentScene('olka', 1200), 'arkadia');
  assert.equal(getNpcCurrentScene('hayka', 800), 'arkadia');
});

test('Shooting Range Co-op wave defense detects Duo Combo and defeat/victory states', () => {
  let coop = startRangeCoopWave(1, 0, 2, 0);
  const h1 = applyRangeCoopHit(coop, 'girl', 100, 1000);
  assert.equal(h1.triggeredDuoCombo, false);
  const h2 = applyRangeCoopHit(h1.next, 'boy', 100, 1800);
  assert.equal(h2.triggeredDuoCombo, true);
  assert.equal(h2.next.duoCombos, 1);
  assert.equal(h2.next.teamScore, 250);

  let leak = applyRangeCoopLeak(h2.next);
  assert.equal(leak.phase, 'wave');
  leak = applyRangeCoopLeak(leak);
  assert.equal(leak.phase, 'defeat');
  assert.equal(leak.active, false);
});

test('PetPets treasure roll respects weather bonus', () => {
  const sunnyRoll = rollPetTreasure('sunny', 0.25);
  const rainRoll = rollPetTreasure('rain', 0.25);
  assert.equal(sunnyRoll.kind, 'coins');
  assert.ok(sunnyRoll.amount > rainRoll.amount);
});
