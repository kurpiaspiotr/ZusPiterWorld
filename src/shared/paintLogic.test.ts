import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PAINT_THEMES,
  PAINT_CANVAS_W,
  PAINT_CANVAS_H,
  pickUniqueThemeIds,
  sanitizePaintStroke,
  evaluateCanvasMetrics,
  createPaintMatch,
  resolvePaintRound,
  advancePaintMatchAfterJudging,
  resolvePaintMatchWinner,
} from './paintLogic.ts';

test('pickUniqueThemeIds returns unique valid themes', () => {
  const ids = pickUniqueThemeIds(5, 12345);
  assert.equal(ids.length, 5);
  assert.equal(new Set(ids).size, 5);
  for (const id of ids) {
    assert.ok(PAINT_THEMES.some((t) => t.id === id));
  }
});

test('sanitizePaintStroke clamps coordinates, sizes, and validates tools', () => {
  const bad = sanitizePaintStroke({ tool: 'eyedropper', points: [{ x: 10, y: 10 }] });
  assert.equal(bad, null);

  const ok = sanitizePaintStroke(
    {
      tool: 'brush',
      color: '#ff00aa',
      size: 200,
      opacity: 2,
      points: [
        { x: -50, y: 9999 },
        { x: 120.456, y: 310.123 },
      ],
    },
    'boy',
  );
  assert.ok(ok);
  assert.equal(ok.author, 'boy');
  assert.equal(ok.color, '#FF00AA');
  assert.equal(ok.size, 72);
  assert.equal(ok.opacity, 1);
  assert.deepEqual(ok.points[0], { x: 0, y: PAINT_CANVAS_H });
  assert.equal(ok.points[1].x, 120.5);
  assert.ok(ok.points[1].x <= PAINT_CANVAS_W);
});

test('evaluateCanvasMetrics scores empty canvas as 0 and colorful artwork highly', () => {
  const w = 60;
  const h = 40;
  const empty = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    empty[i * 4] = 250;
    empty[i * 4 + 1] = 248;
    empty[i * 4 + 2] = 244;
    empty[i * 4 + 3] = 255;
  }
  const emptyMetrics = evaluateCanvasMetrics({
    pixels: empty,
    width: w,
    height: h,
    bgHex: '#FAF8F4',
    themePalette: ['#F97316', '#3B82F6', '#FACC15'],
    strokeCount: 0,
  });
  assert.equal(emptyMetrics.artistryScore, 0);

  // Paint ~40% of canvas with rich theme colors
  const rich = new Uint8ClampedArray(empty);
  const colors: Array<[number, number, number]> = [
    [249, 115, 22],
    [250, 204, 21],
    [59, 130, 246],
    [225, 29, 72],
    [16, 185, 129],
  ];
  for (let y = 5; y < 30; y++) {
    for (let x = 5; x < 45; x++) {
      const c = colors[(x + y) % colors.length];
      const idx = (y * w + x) * 4;
      rich[idx] = c[0];
      rich[idx + 1] = c[1];
      rich[idx + 2] = c[2];
      rich[idx + 3] = 255;
    }
  }
  const richMetrics = evaluateCanvasMetrics({
    pixels: rich,
    width: w,
    height: h,
    bgHex: '#FAF8F4',
    themePalette: ['#F97316', '#3B82F6', '#FACC15', '#E11D48'],
    strokeCount: 22,
  });
  assert.ok(richMetrics.artistryScore >= 35, `Expected high artistry score, got ${richMetrics.artistryScore}`);
  assert.ok(richMetrics.coverage > 0.3);
  assert.ok(richMetrics.distinctColors >= 4);
});

test('paint battle resolves round winner and advances to match_end cleanly', () => {
  let match = createPaintMatch({ totalRounds: 2, roundDurationSec: 60, nowMs: 1000, seed: 42 });
  assert.equal(match.phase, 'drawing');
  assert.equal(match.round, 1);

  match.submissions.girl = {
    role: 'girl',
    imageDataUrl: 'data:image/jpeg;base64,AAA',
    metrics: {
      coverage: 0.4,
      distinctColors: 10,
      paletteMatch: 0.8,
      strokeCount: 20,
      artistryScore: 44,
      breakdown: { kompozycja: 14, kolory: 12, detale: 9, zgodnosc: 9 },
    },
    submittedAt: 2000,
  };
  match.submissions.boy = {
    role: 'boy',
    imageDataUrl: 'data:image/jpeg;base64,BBB',
    metrics: {
      coverage: 0.2,
      distinctColors: 4,
      paletteMatch: 0.5,
      strokeCount: 8,
      artistryScore: 28,
      breakdown: { kompozycja: 9, kolory: 7, detale: 6, zgodnosc: 6 },
    },
    submittedAt: 2100,
  };
  match.votes.boy = 5; // boy rates girl 5 stars -> +50
  match.votes.girl = 3; // girl rates boy 3 stars -> +30

  const r1 = resolvePaintRound(match);
  assert.equal(r1.girlScore, 94);
  assert.equal(r1.boyScore, 58);
  assert.equal(r1.winner, 'girl');

  match = advancePaintMatchAfterJudging(match, 5000);
  assert.equal(match.phase, 'drawing');
  assert.equal(match.round, 2);
  assert.equal(match.totalScores.girl, 94);
  assert.equal(match.roundWins.girl, 1);

  // Round 2 boy wins slightly, girl still wins match overall
  match.submissions.girl = {
    role: 'girl',
    imageDataUrl: 'data:image/jpeg;base64,CCC',
    metrics: { coverage: 0.3, distinctColors: 6, paletteMatch: 0.6, strokeCount: 10, artistryScore: 30, breakdown: { kompozycja: 10, kolory: 8, detale: 6, zgodnosc: 6 } },
    submittedAt: 6000,
  };
  match.submissions.boy = {
    role: 'boy',
    imageDataUrl: 'data:image/jpeg;base64,DDD',
    metrics: { coverage: 0.4, distinctColors: 8, paletteMatch: 0.7, strokeCount: 14, artistryScore: 35, breakdown: { kompozycja: 12, kolory: 9, detale: 7, zgodnosc: 7 } },
    submittedAt: 6100,
  };
  match.votes.boy = 4;
  match.votes.girl = 4;

  match = advancePaintMatchAfterJudging(match, 9000);
  assert.equal(match.phase, 'match_end');
  assert.equal(match.winner, 'girl');
  assert.equal(resolvePaintMatchWinner({ girl: 100, boy: 100 }, { girl: 1, boy: 1 }), 'draw');
});
