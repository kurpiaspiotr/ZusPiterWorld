import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DAY_DURATION_SEC,
  MINS_PER_REAL_SEC,
  SCENE_CATALOG,
  INVITE_SCENES,
  advanceClock,
  checkRateLimit,
  computeNapTargetClock,
  computeSleepTargetClock,
  createInitialClock,
  createInitialSharedState,
  createInitialSnapshot,
  formatClock,
  generateRoomCode,
  getDayPeriod,
  getPartnerRole,
  interpolateValue,
  isInviteExpired,
  isPartnerInScene,
  isValidRoomCode,
  isValidScene,
  normalizeRoomCode,
  resolveOnlineHeroRole,
  sanitizeChatMessage,
  sanitizeMinigameBag,
  sanitizePlayerName,
  sanitizeSnapshot,
  INVITE_TTL_MS,
} from './mpLogic.ts';

test('15-minute day cycle clock advances accurately and wraps days', () => {
  assert.equal(DAY_DURATION_SEC, 900);
  assert.equal(MINS_PER_REAL_SEC, 1.6);

  const start = createInitialClock(1000);
  assert.equal(start.day, 1);
  assert.equal(formatClock(start.mins), '09:00');

  const halfDay = advanceClock(start, 450, 451000);
  assert.equal(halfDay.day, 1);
  assert.equal(formatClock(halfDay.mins), '21:00');

  const nextDay = advanceClock(start, 900, 901000);
  assert.equal(nextDay.day, 2);
  assert.equal(formatClock(nextDay.mins), '09:00');
});

test('day period helper classifies morning, day, sunset, and night', () => {
  assert.equal(getDayPeriod(420).id, 'morning');
  assert.equal(getDayPeriod(780).id, 'day');
  assert.equal(getDayPeriod(1140).id, 'sunset');
  assert.equal(getDayPeriod(1380).id, 'night');
  assert.equal(getDayPeriod(120).id, 'night');
});

test('room code generation, normalization, and validation', () => {
  const code = generateRoomCode();
  assert.equal(code.length, 6);
  assert.equal(isValidRoomCode(code), true);
  assert.equal(normalizeRoomCode(' ab-12_cd '), 'AB12CD');
  assert.equal(isValidRoomCode('AB'), false);
  assert.equal(isValidRoomCode('ABCD12'), true);
});

test('chat and player name sanitization strips control chars and caps lengths', () => {
  const cleaned = sanitizeChatMessage('  Hej!\n\t   <script>alert(1)</script>  ');
  assert.equal(cleaned.includes('\n'), false);
  assert.ok(cleaned.length <= 220);

  const long = sanitizeChatMessage('a'.repeat(500));
  assert.equal(long.length, 220);

  assert.equal(sanitizePlayerName('', 'girl'), 'Zus');
  assert.equal(sanitizePlayerName(' ', 'boy'), 'Piter');
  assert.equal(sanitizePlayerName('PiterPro', 'boy'), 'PiterPro');
});

test('interpolation smoothly converges and snaps on large teleports', () => {
  const step1 = interpolateValue(0, 100, 0.016, 16, 180);
  assert.ok(step1 > 10 && step1 < 100);

  const step2 = interpolateValue(step1, 100, 0.2, 16, 180);
  assert.ok(step2 > 80 && step2 < 100);
  const step3 = interpolateValue(step2, 100, 0.1, 16, 180);
  assert.ok(step3 > 95 && step3 <= 100);

  const snap = interpolateValue(0, 400, 0.016, 16, 180);
  assert.equal(snap, 400);
});

test('rate limiter allows burst within cap and blocks excess', () => {
  const bucket = { timestamps: [] };
  assert.equal(checkRateLimit(bucket, 1000, 3, 2000), true);
  assert.equal(checkRateLimit(bucket, 1200, 3, 2000), true);
  assert.equal(checkRateLimit(bucket, 1400, 3, 2000), true);
  assert.equal(checkRateLimit(bucket, 1500, 3, 2000), false);
  assert.equal(checkRateLimit(bucket, 3100, 3, 2000), true);
});

test('invite expiration and partner role mapping', () => {
  assert.equal(getPartnerRole('girl'), 'boy');
  assert.equal(getPartnerRole('boy'), 'girl');

  const inv = {
    id: 'inv1',
    fromId: 'p1',
    fromRole: 'girl' as const,
    fromName: 'Zus',
    toRole: 'boy' as const,
    scene: 'home' as const,
    subScene: 'living',
    status: 'pending' as const,
    createdAt: 1000,
    expiresAt: 1000 + INVITE_TTL_MS,
  };
  assert.equal(isInviteExpired(inv, 2000), false);
  assert.equal(isInviteExpired(inv, 1000 + INVITE_TTL_MS + 1), true);
  assert.equal(isInviteExpired({ ...inv, status: 'accepted' }, 999999), false);
});

test('snapshot sanitizer clamps bounds and rejects invalid scenes', () => {
  const base = createInitialSnapshot('map');
  const next = sanitizeSnapshot(
    {
      scene: 'hacked' as never,
      x: 999999,
      y: -99999,
      facing: -1,
      score: 123.7,
      hp: -50,
      heightM: 42.9,
      stateTag: 'lift\n',
    },
    base
  );
  assert.equal(next.scene, 'map');
  assert.equal(next.x, 12000);
  assert.equal(next.y, -50000);
  assert.equal(next.facing, -1);
  assert.equal(next.score, 123);
  assert.equal(next.hp, 0);
  assert.equal(next.heightM, 42);
  assert.equal(next.stateTag, 'lift');
});

test('all minigame scenes exist in SCENE_CATALOG and INVITE_SCENES are valid', () => {
  const required = [
    'map', 'home', 'park', 'cafe', 'arkadia', 'nursery', '2p', 'range', 'tower', 'kart',
    'icerink', 'sylwester', 'jarmark', 'gym', 'cinema', 'pool', 'ferris',
    'newtouch', 'herbs', 'zoo', 'duel', 'stable', 'vizja', 'pet', 'clinic',
    'tirana_drive', 'tirana_flight', 'npc_home', 'hayka', 'pharmacy',
  ];
  for (const s of required) {
    assert.equal(isValidScene(s), true, `Missing scene: ${s}`);
    assert.ok(SCENE_CATALOG[s as keyof typeof SCENE_CATALOG].label.length > 0);
  }
  for (const inv of INVITE_SCENES) {
    assert.equal(isValidScene(inv), true);
  }
});

test('strict isPartnerInScene hides absent, offline, or mismatched room partners', () => {
  const snap = { scene: 'home' as const, subScene: 'living' };
  assert.equal(isPartnerInScene(true, true, snap, 'home', 'living'), true);
  assert.equal(isPartnerInScene(true, true, snap, 'home'), true);
  assert.equal(isPartnerInScene(true, true, snap, 'home', 'kitchen'), false);
  assert.equal(isPartnerInScene(true, true, snap, '2p'), false);
  assert.equal(isPartnerInScene(true, false, snap, 'home', 'living'), false);
  assert.equal(isPartnerInScene(false, true, snap, 'home', 'living'), false);
  assert.equal(isPartnerInScene(true, true, null, 'home', 'living'), false);
});

test('shared state initial shape and minigame bag sanitizer', () => {
  const shared = createInitialSharedState();
  assert.deepEqual(shared.coop2p.collectedPickups, []);
  assert.deepEqual(shared.coop2p.litCheckpoints, []);
  assert.deepEqual(shared.coop2p.deadByRole, { girl: false, boy: false });
  assert.deepEqual(shared.range.targets, {});
  assert.deepEqual(shared.minigames, {});

  const bag = sanitizeMinigameBag({
    station: 'bench',
    reps: 15,
    active: true,
    note: 'x'.repeat(100),
    bad: { nested: 1 } as never,
  });
  assert.equal(bag.station, 'bench');
  assert.equal(bag.reps, 15);
  assert.equal(bag.active, true);
  assert.equal((bag.note as string).length, 48);
  assert.equal('bad' in bag, false);
});

test('resolveOnlineHeroRole locks online role and signals swap request', () => {
  assert.deepEqual(resolveOnlineHeroRole(false, 'girl', 'boy'), { role: 'boy', shouldRequestSwap: false });
  assert.deepEqual(resolveOnlineHeroRole(true, 'girl', 'girl'), { role: 'girl', shouldRequestSwap: false });
  assert.deepEqual(resolveOnlineHeroRole(true, 'girl', 'boy'), { role: 'girl', shouldRequestSwap: true });
  assert.deepEqual(resolveOnlineHeroRole(true, 'boy', 'girl'), { role: 'boy', shouldRequestSwap: true });
});

test('computeSleepTargetClock handles evening, post-midnight, and daytime sleep without reverting or skipping days', () => {
  // Evening 22:30 -> next day 07:00
  const eve = computeSleepTargetClock({ day: 2, mins: 22 * 60 + 30, updatedAt: 1000 }, 2000);
  assert.equal(eve.day, 3);
  assert.equal(formatClock(eve.mins), '07:00');

  // Post-midnight 01:45 -> same day 07:00 (does NOT skip a day!)
  const lateNight = computeSleepTargetClock({ day: 4, mins: 1 * 60 + 45, updatedAt: 1000 }, 2000);
  assert.equal(lateNight.day, 4);
  assert.equal(formatClock(lateNight.mins), '07:00');

  // Morning 09:00 -> +7h -> same day 16:00
  const morning = computeSleepTargetClock({ day: 1, mins: 9 * 60, updatedAt: 1000 }, 2000);
  assert.equal(morning.day, 1);
  assert.equal(formatClock(morning.mins), '16:00');

  // Afternoon 17:30 -> +7h -> next day 00:30
  const afternoon = computeSleepTargetClock({ day: 1, mins: 17 * 60 + 30, updatedAt: 1000 }, 2000);
  assert.equal(afternoon.day, 2);
  assert.equal(formatClock(afternoon.mins), '00:30');
});

test('computeNapTargetClock advances by 2 hours and rolls over midnight', () => {
  const dayNap = computeNapTargetClock({ day: 1, mins: 10 * 60 + 15, updatedAt: 1000 }, 2000);
  assert.equal(dayNap.day, 1);
  assert.equal(formatClock(dayNap.mins), '12:15');

  const lateNap = computeNapTargetClock({ day: 3, mins: 23 * 60 + 10, updatedAt: 1000 }, 2000);
  assert.equal(lateNap.day, 4);
  assert.equal(formatClock(lateNap.mins), '01:10');
});

