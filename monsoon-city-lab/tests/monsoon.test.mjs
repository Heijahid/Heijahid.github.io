import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createStarterCity,
  greenRoofRetrofit,
  normalizeCity,
  simulateCity
} from '../monsoon.mjs';

const conditions = {
  rainfallMmPerHour: 80,
  durationMinutes: 60,
  drainCapacityMmPerHour: 50
};

test('starter city is a complete editable grid with drainage and green space', () => {
  const city = createStarterCity();
  assert.equal(city.cells.length, 120);
  assert.ok(city.cells.some((cell) => cell.landUse === 'drain'));
  assert.ok(city.cells.some((cell) => cell.landUse === 'canal'));
  assert.ok(city.cells.some((cell) => cell.landUse === 'park'));
});

test('simulation conserves rainfall across infiltration, drainage, and retained ponding', () => {
  const result = simulateCity(createStarterCity(), conditions);
  assert.ok(Math.abs(result.balanceErrorM3) < 1e-8);
  assert.ok(result.totalRainM3 > 0);
  assert.ok(result.infiltrationM3 > 0);
  assert.ok(result.drainedM3 > 0);
  assert.equal(result.hydrograph.length, 12);
});

test('green-roof retrofit changes the scenario and does not increase retained ponding', () => {
  const city = createStarterCity();
  const before = simulateCity(city, conditions);
  const retrofit = greenRoofRetrofit(city);
  const after = simulateCity(retrofit.city, conditions);
  assert.ok(retrofit.upgradedCount > 0);
  assert.ok(after.retainedM3 <= before.retainedM3 + 1e-8);
});

test('import normalization rejects invalid cell types and elevations', () => {
  const city = createStarterCity();
  const invalidCover = structuredClone(city);
  invalidCover.cells[0].landUse = 'unknown';
  assert.throws(() => normalizeCity(invalidCover), /unknown land cover/);

  const invalidElevation = structuredClone(city);
  invalidElevation.cells[0].elevation = 50;
  assert.throws(() => normalizeCity(invalidElevation), /between -5 m and 20 m/);
});
