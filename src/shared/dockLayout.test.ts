import test from 'node:test';
import assert from 'node:assert/strict';
import {
  clampDockPosition,
  computePopoverPlacement,
  getDefaultDockPosition,
  isDragExceeded,
  parseStoredDockPosition,
} from './dockLayout.ts';

test('isDragExceeded distinguishes quick clicks from real drags', () => {
  assert.equal(isDragExceeded({ x: 100, y: 100 }, { x: 102, y: 103 }), false);
  assert.equal(isDragExceeded({ x: 100, y: 100 }, { x: 105, y: 100 }), true);
  assert.equal(isDragExceeded({ x: 100, y: 100 }, { x: 96, y: 96 }), true);
});

test('clampDockPosition keeps the dock inside viewport safe margins', () => {
  const viewport = { width: 1440, height: 900 };
  const dock = { width: 280, height: 38 };

  assert.deepEqual(clampDockPosition({ x: -50, y: -20 }, dock, viewport), { x: 8, y: 8 });
  assert.deepEqual(clampDockPosition({ x: 2000, y: 1200 }, dock, viewport), { x: 1152, y: 854 });
  assert.deepEqual(clampDockPosition({ x: 400, y: 200 }, dock, viewport), { x: 400, y: 200 });
});

test('getDefaultDockPosition centers the dock along the bottom edge', () => {
  const pos = getDefaultDockPosition({ width: 300, height: 40 }, { width: 1440, height: 900 }, 12);
  assert.deepEqual(pos, { x: 570, y: 848 });
});

test('computePopoverPlacement opens above near bottom and flips below near top', () => {
  const viewport = { width: 1280, height: 720 };
  const dock = { width: 260, height: 36 };
  const pop = { width: 340, height: 360 };

  const bottom = computePopoverPlacement({ x: 510, y: 670 }, dock, pop, viewport);
  assert.equal(bottom.left, 470);
  assert.ok(bottom.top + bottom.maxHeight <= 670);

  const top = computePopoverPlacement({ x: 20, y: 16 }, dock, pop, viewport);
  assert.equal(top.left, 8);
  assert.ok(top.top >= 16 + 36);
  assert.ok(top.top + top.maxHeight <= viewport.height - 8);
});

test('parseStoredDockPosition validates JSON strictly', () => {
  assert.deepEqual(parseStoredDockPosition('{"x":120,"y":450}'), { x: 120, y: 450 });
  assert.equal(parseStoredDockPosition('{bad json'), null);
  assert.equal(parseStoredDockPosition('{"x":"12","y":4}'), null);
  assert.equal(parseStoredDockPosition('{"x":null,"y":4}'), null);
  assert.equal(parseStoredDockPosition(null), null);
});
