import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildValidFrameIndices,
  calculateSetupCount,
  calculateSetupTotal,
  computeFrameMetrics,
  computePinCardPlacement,
  easeTrip,
  formatEuro,
  headingBottomUnits,
  projectFrameToScreen,
  resizerUrl,
  sampleMinimapPath,
  samplePlaybackTable,
  tripDuration,
} from './tourMath';
import { CLIPS, NODES } from '../data/tourData';

test('easeTrip starts at 0, ends at 1, and is symmetric around 0.5', () => {
  assert.equal(easeTrip(0), 0);
  assert.equal(easeTrip(1), 1);
  assert.ok(Math.abs(easeTrip(0.5) - 0.5) < 1e-6);
  assert.ok(easeTrip(0.25) < 0.25);
  assert.ok(easeTrip(0.75) > 0.75);
});

test('tripDuration matches spec formula', () => {
  assert.equal(tripDuration(1, 2), 3.5);
  assert.equal(tripDuration(1, 6), 6.5); // min(6.5, 2.1*5+0.9)
  assert.ok(Math.abs(tripDuration(2, 4) - 5.1) < 1e-6); // 2.1*2 + 0.9
});

test('samplePlaybackTable interpolates smoothly between endpoints', () => {
  const table = CLIPS[0].table;
  assert.equal(samplePlaybackTable(table, 0), 0);
  assert.equal(samplePlaybackTable(table, 1), 1);
  const mid = samplePlaybackTable(table, 1 / 16);
  assert.ok(Math.abs(mid - table[1]) < 1e-6);
  const qtr = samplePlaybackTable(table, 0.5 / 16);
  assert.ok(Math.abs(qtr - table[1] * 0.5) < 1e-6);
});

test('buildValidFrameIndices removes duplicate frames for all clips', () => {
  const valid = buildValidFrameIndices(130, [24, 49, 74, 99, 129]);
  assert.equal(valid.length, 125);
  assert.equal(valid.includes(24), false);
  assert.equal(valid.includes(49), false);
  assert.equal(valid.includes(74), false);
  assert.equal(valid.includes(99), false);
  assert.equal(valid.includes(129), false);
  assert.equal(valid[0], 0);
  assert.equal(valid[valid.length - 1], 128);
});

test('sampleMinimapPath maps exact waypoints and look offset', () => {
  const street = sampleMinimapPath(2, 0);
  assert.ok(Math.abs(street.photoX - 0.48) < 1e-6);
  assert.ok(Math.abs(street.photoY - 0.9) < 1e-6);
  assert.equal(street.headingDeg, 0);

  const benchLookRight = sampleMinimapPath(4, 0.2);
  assert.ok(Math.abs(benchLookRight.photoX - 0.42) < 1e-6);
  assert.ok(Math.abs(benchLookRight.headingDeg - (-90 + 22)) < 1e-6);

  const bowl = sampleMinimapPath(6, 0);
  assert.ok(Math.abs(bowl.photoX - 0.6) < 1e-6);
  assert.ok(Math.abs(bowl.photoY - 0.33) < 1e-6);
});

test('computeFrameMetrics shrinks dollhouse on narrow screens and shifts desktop right', () => {
  const deskModel = computeFrameMetrics(1440, 800, 1);
  assert.ok(Math.abs(deskModel.shiftX - -0.045) < 1e-6);
  assert.equal(deskModel.maxLook, 0);

  const deskPlan = computeFrameMetrics(1440, 800, 0);
  assert.ok(Math.abs(deskPlan.shiftX - -0.05) < 1e-6);
  assert.ok(deskPlan.frameW < deskModel.frameW);

  const deskRoom = computeFrameMetrics(1440, 900, 3);
  assert.equal(deskRoom.shiftX, 0);
  assert.ok(deskRoom.maxLook > 0.25);

  const mobModel = computeFrameMetrics(390, 844, 1);
  assert.equal(mobModel.shiftX, 0);
  assert.ok(mobModel.frameW <= 390 / 0.66 + 0.01);
});

test('Deck wall complete pin (x=0.150) and Mini ramp helmet pin (x=-0.093) are reachable', () => {
  const m = computeFrameMetrics(1440, 900, 5);
  const helmetLeft = projectFrameToScreen(-0.093, 0.723, m, -m.maxLook, 0);
  assert.ok(helmetLeft.x >= 0 && helmetLeft.x <= 1440);

  const padRight = projectFrameToScreen(0.971, 0.358, m, m.maxLook, 0);
  assert.ok(padRight.x >= 0 && padRight.x <= 1440);
});

test('computePinCardPlacement opens left past 62% width and down in top 36%', () => {
  assert.deepEqual(computePinCardPlacement(400, 500, 1440, 900), { alignX: 'right', alignY: 'up' });
  assert.deepEqual(computePinCardPlacement(1000, 200, 1440, 900), { alignX: 'left', alignY: 'down' });
  assert.deepEqual(computePinCardPlacement(200, 500, 390, 844), { alignX: 'center', alignY: 'up' });
});

test('headingBottomUnits and setup math', () => {
  assert.equal(headingBottomUnits(3), 268);
  assert.equal(headingBottomUnits(1), 184);
  assert.equal(formatEuro(65), '€65.00');
  assert.equal(formatEuro(2.5), '€2.50');

  const items = [
    { id: 'a', title: 'Drip deck 8.25', price: 65, qty: 1 },
    { id: 'b', title: 'Cold can', price: 2.5, qty: 2 },
  ];
  assert.equal(calculateSetupCount(items), 3);
  assert.equal(calculateSetupTotal(items), 70);
});

test('resizerUrl encodes source URL with images.higgs.ai parameters', () => {
  const out = resizerUrl(NODES[0].photos.base, 900);
  assert.ok(out.startsWith('https://images.higgs.ai/?default=1&output=webp&url='));
  assert.ok(out.includes('&w=900&q=86'));
});
