import test from 'node:test';
import assert from 'node:assert/strict';
import {
  VISION_MAX_HISTORY_TURNS,
  VISION_MAX_QUESTION_LEN,
  VISION_TREE_HOME,
  buildVisionSystemInstruction,
  createInitialVisionState,
  pickNextVisionWaypoint,
  sanitizeVisionContext,
  sanitizeVisionHistory,
  sanitizeVisionQuestion,
  stepVisionBehavior,
} from './visionElf.ts';

test('sanitizeVisionQuestion trims, strips control chars, and caps length', () => {
  assert.equal(sanitizeVisionQuestion('  Cześć\u0000\nVision!  '), 'Cześć Vision!');
  assert.equal(sanitizeVisionQuestion(42), '');
  assert.equal(sanitizeVisionQuestion('a'.repeat(VISION_MAX_QUESTION_LEN + 50)).length, VISION_MAX_QUESTION_LEN);
});

test('sanitizeVisionHistory keeps only valid bounded turns', () => {
  const dirty = Array.from({ length: 14 }, (_, i) => ({
    role: i % 2 === 0 ? 'user' : 'model',
    text: `Wiadomość ${i}\u0007`,
  }));
  dirty.push({ role: 'system', text: 'bad role' } as unknown as { role: string; text: string });
  dirty.push({ role: 'user', text: '   ' });

  const clean = sanitizeVisionHistory(dirty);
  assert.ok(clean.length <= VISION_MAX_HISTORY_TURNS);
  assert.ok(clean.every((t) => (t.role === 'user' || t.role === 'model') && t.text.length > 0));
  assert.ok(clean.every((t) => !t.text.includes('\u0007')));
});

test('sanitizeVisionContext and buildVisionSystemInstruction preserve Polish elf persona and context', () => {
  const ctx = sanitizeVisionContext({ playerName: 'Zus\n', day: 3.9, timeText: '18:20', weather: 'śnieg' });
  assert.equal(ctx.playerName, 'Zus');
  assert.equal(ctx.day, 3);
  const prompt = buildVisionSystemInstruction(ctx);
  assert.match(prompt, /Vision/);
  assert.match(prompt, /choince/);
  assert.match(prompt, /Zus/);
  assert.match(prompt, /dzień 3/);
  assert.match(prompt, /18:20/);
});

test('Vision behavior starts dancing beside main tree and transitions smoothly between dance and walk', () => {
  let state = createInitialVisionState();
  assert.equal(state.mode, 'dance');
  assert.ok(Math.hypot(state.x - VISION_TREE_HOME.x, state.y - VISION_TREE_HOME.y) < 75);

  // Force walk transition
  state.modeTimer = 0.01;
  state = stepVisionBehavior(state, 0.05, () => 0.9);
  assert.equal(state.mode, 'walk');

  // Walk closer toward target
  const startDist = Math.hypot(state.targetX - state.x, state.targetY - state.y);
  if (startDist > 5) {
    state = stepVisionBehavior(state, 0.1, () => 0.2);
    const nextDist = Math.hypot(state.targetX - state.x, state.targetY - state.y);
    assert.ok(nextDist < startDist);
  }

  // Waypoint picker stays weighted around the plaza
  const treeWp = pickNextVisionWaypoint(0.1);
  assert.ok(Math.hypot(treeWp.x - VISION_TREE_HOME.x, treeWp.y - VISION_TREE_HOME.y) < 80);
});
