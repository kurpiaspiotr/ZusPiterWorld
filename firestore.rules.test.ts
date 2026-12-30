import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

/**
 * Security TDD verification for the Dirty Dozen payloads against our rules invariants
 * and blueprint schema constraints (Validation Synchronicity).
 */
const blueprintPath = path.resolve(process.cwd(), 'firebase-blueprint.json');
const rulesPath = path.resolve(process.cwd(), 'firestore.rules');
const draftRulesPath = path.resolve(process.cwd(), 'DRAFT_firestore.rules');

interface MockAuth {
  uid: string;
  emailVerified: boolean;
}

const VALID_WORLD_KEYS = new Set([
  'worldId', 'name', 'inviteCode', 'roomCode', 'ownerId', 'partnerId',
  'memberIds', 'day', 'mins', 'coins', 'stars', 'loveLevel',
  'lastSavedBy', 'lastSavedRole', 'version', 'state', 'createdAt', 'updatedAt',
]);

function canCreateWorld(auth: MockAuth | null, worldId: string, data: Record<string, unknown>, serverTime: number): boolean {
  if (!auth || !auth.emailVerified) return false;
  if (!/^[a-zA-Z0-9_\-]{4,64}$/.test(worldId)) return false;
  const keys = Object.keys(data);
  if (keys.length !== VALID_WORLD_KEYS.size) return false;
  for (const k of keys) if (!VALID_WORLD_KEYS.has(k)) return false;
  if (data.worldId !== worldId) return false;
  if (typeof data.name !== 'string' || data.name.length < 1 || data.name.length > 60) return false;
  if (typeof data.inviteCode !== 'string' || !/^[A-Z0-9]{6,10}$/.test(data.inviteCode)) return false;
  if (typeof data.roomCode !== 'string' || !/^[A-Z0-9]{0,8}$/.test(data.roomCode)) return false;
  if (data.ownerId !== auth.uid || data.partnerId !== '') return false;
  if (!Array.isArray(data.memberIds) || data.memberIds.length !== 1 || data.memberIds[0] !== auth.uid) return false;
  if (typeof data.day !== 'number' || data.day < 1) return false;
  if (typeof data.mins !== 'number' || data.mins < 0 || data.mins > 1440) return false;
  if (typeof data.coins !== 'number' || data.coins < 0) return false;
  if (typeof data.stars !== 'number' || data.stars < 0) return false;
  if (typeof data.loveLevel !== 'number' || data.loveLevel < 1 || data.loveLevel > 100) return false;
  if (typeof data.lastSavedBy !== 'string' || data.lastSavedBy.length < 1 || data.lastSavedBy.length > 40) return false;
  if (data.lastSavedRole !== 'girl' && data.lastSavedRole !== 'boy') return false;
  if (data.version !== 1) return false;
  if (!data.state || typeof data.state !== 'object' || Array.isArray(data.state)) return false;
  if (data.createdAt !== serverTime || data.updatedAt !== serverTime) return false;
  return true;
}

function makeValidWorld(uid: string, now: number): Record<string, unknown> {
  return {
    worldId: 'w_zuspiter_01',
    name: 'Świat Zusa i Pitera',
    inviteCode: 'ZPW8K4M2',
    roomCode: 'ZUS42P',
    ownerId: uid,
    partnerId: '',
    memberIds: [uid],
    day: 3,
    mins: 600,
    coins: 240,
    stars: 12,
    loveLevel: 2,
    lastSavedBy: 'Zus',
    lastSavedRole: 'girl',
    version: 1,
    state: { clock: { day: 3, mins: 600 } },
    createdAt: now,
    updatedAt: now,
  };
}

test('blueprint defines all 3 required entities and collections', () => {
  const bp = JSON.parse(fs.readFileSync(blueprintPath, 'utf8'));
  assert.ok(bp.entities.UserProfile);
  assert.ok(bp.entities.SharedWorld);
  assert.ok(bp.entities.WorldInviteCode);
  assert.ok(bp.firestore['/users/{userId}']);
  assert.ok(bp.firestore['/worlds/{worldId}']);
  assert.ok(bp.firestore['/worldCodes/{code}']);
});

test('rules file enforces default-deny, verified auth, no blanket list, and blueprint constraints', () => {
  const target = fs.existsSync(rulesPath) ? rulesPath : draftRulesPath;
  const src = fs.readFileSync(target, 'utf8');
  assert.match(src, /rules_version\s*=\s*'2'/);
  assert.match(src, /match \/\{document=\*\*\}\s*\{\s*allow read, write: if false;/);
  assert.match(src, /request\.auth\.token\.email_verified == true/);
  assert.match(src, /allow list:\s*if false;/);
  assert.match(src, /request\.auth\.uid in resource\.data\.memberIds/);
  assert.match(src, /existsAfter\(/);
  assert.match(src, /affectedKeys\(\)\.hasOnly\(/);
});

test('Dirty Dozen payloads are strictly rejected by validation invariants', () => {
  const now = 1_700_000_000;
  const owner: MockAuth = { uid: 'uid_zus_1', emailVerified: true };

  // Baseline valid payload succeeds
  assert.equal(canCreateWorld(owner, 'w_zuspiter_01', makeValidWorld(owner.uid, now), now), true);

  // 1. Unauthenticated
  assert.equal(canCreateWorld(null, 'w_zuspiter_01', makeValidWorld(owner.uid, now), now), false);
  // 2. Unverified email
  assert.equal(canCreateWorld({ uid: 'uid_zus_1', emailVerified: false }, 'w_zuspiter_01', makeValidWorld(owner.uid, now), now), false);
  // 3. Identity spoofing
  assert.equal(canCreateWorld({ uid: 'uid_attacker', emailVerified: true }, 'w_zuspiter_01', makeValidWorld('uid_victim', now), now), false);
  // 4. Shadow / ghost field injection
  assert.equal(canCreateWorld(owner, 'w_zuspiter_01', { ...makeValidWorld(owner.uid, now), isAdmin: true }, now), false);
  // 5. ID poisoning (too long / invalid chars)
  assert.equal(canCreateWorld(owner, '../evil/path', makeValidWorld(owner.uid, now), now), false);
  assert.equal(canCreateWorld(owner, 'a'.repeat(120), makeValidWorld(owner.uid, now), now), false);
  // 6. Member array overflow
  assert.equal(canCreateWorld(owner, 'w_zuspiter_01', { ...makeValidWorld(owner.uid, now), memberIds: ['uid_zus_1', 'uid_piter', 'uid_3'] }, now), false);
  // 7. Timestamp spoofing
  assert.equal(canCreateWorld(owner, 'w_zuspiter_01', { ...makeValidWorld(owner.uid, now), updatedAt: now - 5000 }, now), false);
  // 8. Value poisoning (role, negative coins, huge name, stringified JSON state)
  assert.equal(canCreateWorld(owner, 'w_zuspiter_01', { ...makeValidWorld(owner.uid, now), lastSavedRole: 'admin' }, now), false);
  assert.equal(canCreateWorld(owner, 'w_zuspiter_01', { ...makeValidWorld(owner.uid, now), coins: -10 }, now), false);
  assert.equal(canCreateWorld(owner, 'w_zuspiter_01', { ...makeValidWorld(owner.uid, now), name: 'x'.repeat(65) }, now), false);
  assert.equal(canCreateWorld(owner, 'w_zuspiter_01', { ...makeValidWorld(owner.uid, now), state: '{"json":"bad"}' }, now), false);
});
