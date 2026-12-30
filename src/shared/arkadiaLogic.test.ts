import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ARKADIA_FITTING_ROOMS,
  ARKADIA_TABLES,
  applyArkadiaAction,
  createInitialArkadiaState,
  findPlayerFittingRoom,
  findPlayerTable,
  getAdjacentZones,
} from './arkadiaLogic.ts';

test('Arkadia defines 3 food court tables (2 seats each) and 2 fitting rooms', () => {
  assert.equal(ARKADIA_TABLES.length, 3);
  assert.equal(ARKADIA_FITTING_ROOMS.length, 2);
  for (const t of ARKADIA_TABLES) assert.equal(t.seats.length, 2);
});

test('Both players can sit together at the same table and switch tables cleanly', () => {
  const st = createInitialArkadiaState(100);
  assert.equal(applyArkadiaAction(st, 'girl', 'sit_table', { tableIdx: 0 }).changed, true);
  assert.equal(applyArkadiaAction(st, 'boy', 'sit_table', { tableIdx: 0 }).changed, true);
  assert.deepEqual(st.tables[0].seats, ['girl', 'boy']);

  assert.equal(applyArkadiaAction(st, 'girl', 'sit_table', { tableIdx: 2 }).changed, true);
  assert.deepEqual(findPlayerTable(st, 'girl'), { tableIdx: 2, seatIdx: 0 });
  assert.equal(st.tables[0].seats[0], null);
  assert.equal(st.tables[0].seats[1], 'boy');
});

test('Ordered food stays isolated per table, shrinks per bite, and vanishes after final bite', () => {
  const st = createInitialArkadiaState(200);
  applyArkadiaAction(st, 'girl', 'order_food', { tableIdx: 0, itemId: 'pizza' });
  applyArkadiaAction(st, 'boy', 'order_food', { tableIdx: 1, itemId: 'sushi' });

  assert.equal(st.tables[0].dish?.itemId, 'pizza');
  assert.equal(st.tables[0].dish?.bitesLeft, 4);
  assert.equal(st.tables[1].dish?.itemId, 'sushi');
  assert.equal(st.tables[2].dish, null);

  applyArkadiaAction(st, 'girl', 'eat_bite', { tableIdx: 0 });
  applyArkadiaAction(st, 'girl', 'eat_bite', { tableIdx: 0 });
  assert.equal(st.tables[0].dish?.bitesLeft, 2);

  applyArkadiaAction(st, 'girl', 'eat_bite', { tableIdx: 0 });
  const done = applyArkadiaAction(st, 'girl', 'eat_bite', { tableIdx: 0 });
  assert.equal(done.changed, true);
  assert.equal(st.tables[0].dish, null);
  assert.equal(st.tables[1].dish?.bitesLeft, 4);
});

test('Fitting rooms lock occupant, animate curtain, apply outfit, and free on exit or leave', () => {
  const st = createInitialArkadiaState(300);
  assert.equal(applyArkadiaAction(st, 'girl', 'enter_fitting', { roomIdx: 0 }).changed, true);
  assert.equal(st.fittingRooms[0].occupant, 'girl');
  assert.equal(st.fittingRooms[0].curtainClosed, true);
  // Second player cannot barge into occupied room
  assert.equal(applyArkadiaAction(st, 'boy', 'enter_fitting', { roomIdx: 0 }).changed, false);

  assert.equal(applyArkadiaAction(st, 'girl', 'change_outfit', { roomIdx: 0, outfitId: 'pre_zus_glam' }).changed, true);
  assert.equal(st.playerOutfits.girl, 'pre_zus_glam');
  assert.equal(applyArkadiaAction(st, 'girl', 'toggle_curtain', { roomIdx: 0 }).changed, true);
  assert.equal(st.fittingRooms[0].curtainClosed, false);

  assert.equal(findPlayerFittingRoom(st, 'girl'), 0);
  assert.equal(applyArkadiaAction(st, 'girl', 'leave').changed, true);
  assert.equal(st.fittingRooms[0].occupant, null);
});

test('Adjacent zone archways wrap seamlessly around all 6 Arkadia zones', () => {
  assert.deepEqual(getAdjacentZones('atrium'), { left: 'rooftop', right: 'fashion' });
  assert.deepEqual(getAdjacentZones('rooftop'), { left: 'tech', right: 'atrium' });
});
