import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CROP_CATALOG,
  CROP_MAP,
  COUPLE_TIERS,
  createInitialGarden,
  advanceGardenDay,
  getPlotStage,
  waterGardenPlot,
  fertilizeGardenPlot,
  harvestGardenPlot,
  getCropSellPrice,
  getDailyFeaturedCropId,
  getCoupleTier,
} from './worldSystems.ts';

test('crop catalog has 18 crops across veg, fruit, and flower with 1..10 grow days', () => {
  assert.equal(CROP_CATALOG.length, 18);
  const cats = new Set(CROP_CATALOG.map((c) => c.category));
  assert.deepEqual([...cats].sort(), ['flower', 'fruit', 'veg']);
  for (const c of CROP_CATALOG) {
    assert.ok(c.growDays >= 1 && c.growDays <= 10, `${c.id} growDays in 1..10`);
    assert.ok(c.sellPrice > c.seedPrice, `${c.id} profitable`);
    assert.ok(CROP_MAP[c.id] === c);
  }
  assert.ok(CROP_CATALOG.some((c) => c.growDays === 1), 'has 1-day fast crop');
  assert.ok(CROP_CATALOG.some((c) => c.growDays === 10), 'has 10-day master crop');
});

test('garden planting, watering, fertilizing, day advancement, and harvesting work accurately', () => {
  let g = createInitialGarden(1);
  assert.equal(g.unlockedPlots, 6);
  g.plots[0] = { cropId: 'pumpkin', progress: 0, wateredDay: 0, fertilized: false, golden: false };
  g.plots[1] = { cropId: 'radish', progress: 0, wateredDay: 0, fertilized: false, golden: false };

  // Water plot 0 (+0.5 day)
  const w1 = waterGardenPlot(g, 0, 1);
  assert.equal(w1.changed, true);
  g = w1.garden;
  assert.equal(g.plots[0].progress, 0.5);
  // Watering again same day is idempotent
  const w2 = waterGardenPlot(g, 0, 1);
  assert.equal(w2.changed, false);

  // Super fertilize plot 0 (+2 days + golden)
  const f1 = fertilizeGardenPlot(g, 0, true);
  assert.equal(f1.ok, true);
  g = f1.garden;
  assert.equal(g.plots[0].progress, 2.5);
  assert.equal(g.plots[0].golden, true);
  assert.equal(g.superFertilizer, 0);

  // Advance 1 day -> radish (1 day) ready, pumpkin (10 days) still growing
  g = advanceGardenDay(g, 2);
  assert.equal(getPlotStage(g.plots[1]).ready, true);
  assert.equal(getPlotStage(g.plots[0]).ready, false);

  // Harvest radish
  const hr = harvestGardenPlot(g, 1, 0.5);
  assert.equal(hr.crop?.id, 'radish');
  assert.ok(hr.qty >= 2 && hr.qty <= 3);
  g = hr.garden;
  assert.equal(g.plots[1].cropId, null);
  assert.equal(g.harvest.radish, hr.qty);

  // Advance 8 more days -> pumpkin matures at day 10
  g = advanceGardenDay(g, 10);
  assert.equal(getPlotStage(g.plots[0]).ready, true);
  const hp = harvestGardenPlot(g, 0, 0.1);
  assert.equal(hp.crop?.id, 'pumpkin');
  assert.equal(hp.golden, true);
});

test('daily featured crop gets +40% market sell bonus', () => {
  const featuredId = getDailyFeaturedCropId(5);
  const def = CROP_MAP[featuredId];
  assert.equal(getCropSellPrice(featuredId, 5), Math.round(def.sellPrice * 1.4));
  const other = CROP_CATALOG.find((c) => c.id !== featuredId)!;
  assert.equal(getCropSellPrice(other.id, 5), other.sellPrice);
});

test('couple relationship tiers advance cleanly with love points', () => {
  assert.equal(getCoupleTier(0).level, 1);
  assert.equal(getCoupleTier(60).level, 2);
  assert.equal(getCoupleTier(300).level, 4);
  assert.equal(getCoupleTier(999).level, COUPLE_TIERS[COUPLE_TIERS.length - 1].level);
});
