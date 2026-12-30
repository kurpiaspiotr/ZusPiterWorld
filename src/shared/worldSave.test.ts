import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildSharedWorldStateMap,
  decodeNativeMapToStorage,
  encodeStorageToNativeMap,
  generateWorldId,
  generateWorldInviteCode,
  isValidWorldInviteCode,
  normalizeWorldInviteCode,
  sanitizeWorldName,
  WORLD_ID_REGEX,
} from './worldSave.ts';

test('world ID and invite code generators match blueprint regexes', () => {
  const id = generateWorldId();
  const code = generateWorldInviteCode(8);
  assert.equal(WORLD_ID_REGEX.test(id), true);
  assert.equal(isValidWorldInviteCode(code), true);
  assert.equal(normalizeWorldInviteCode(' ab-c1 2345 '), 'ABC12345');
});

test('storage native map round-trips structured game saves without JSON strings', () => {
  const rawStorage: Record<string, string> = {
    arrakis_pet_v1: JSON.stringify({ coins: 350, owned: ['mika', 'nela'] }),
    arrakis_garden_v1: JSON.stringify({ day: 5, plots: [{ crop: 'pumpkin', days: 4 }, null] }),
    arrakis_nested_arr: JSON.stringify({ matrix: [[1, 2], [3, 4]] }),
    arrakis_fw_selfies: '7',
    arrakis_save_slots_v1: '{"ignored":true}',
    other_key: 'skip_me',
  };

  const nativeMap = encodeStorageToNativeMap(rawStorage);
  assert.equal(typeof nativeMap.arrakis_pet_v1, 'object');
  assert.equal((nativeMap.arrakis_pet_v1 as Record<string, unknown>).coins, 350);
  assert.equal(nativeMap.arrakis_save_slots_v1, undefined);
  assert.equal(nativeMap.other_key, undefined);

  const restored = decodeNativeMapToStorage(nativeMap);
  assert.deepEqual(JSON.parse(restored.arrakis_pet_v1), { coins: 350, owned: ['mika', 'nela'] });
  assert.deepEqual(JSON.parse(restored.arrakis_garden_v1), { day: 5, plots: [{ crop: 'pumpkin', days: 4 }, null] });
  assert.deepEqual(JSON.parse(restored.arrakis_nested_arr), { matrix: [[1, 2], [3, 4]] });
  assert.equal(restored.arrakis_fw_selfies, '7');
});

test('buildSharedWorldStateMap clamps clock and sanitizes world name', () => {
  const st = buildSharedWorldStateMap(
    { coins: 120, stars: 5, loveLevel: 3, day: 4, mins: 720, storage: { arrakis_pet_v1: '{"coins":120}' } },
    { day: 4, mins: 720, updatedAt: Date.now() },
    null
  );
  assert.equal(st.clock.day, 4);
  assert.equal(st.clock.mins, 720);
  assert.equal(sanitizeWorldName('   '), 'Świat Zusa i Pitera');
  assert.equal(sanitizeWorldName('a'.repeat(90)).length, 60);
});
