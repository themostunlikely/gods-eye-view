import assert from 'node:assert/strict';
import test from 'node:test';
import {
  solarSystemBodies,
  solarSystemBelts,
  flareImpact,
  schematicAltitudeM,
  parseIssPosition,
  SUN_DISPLAY_ALTITUDE_M,
  SUN_DISPLAY_PIXEL_SIZE,
} from './solarSystem.js';
test('bodies: sun moon 7 planets 6 asteroids, sane ranges', () => {
  const b = solarSystemBodies(new Date('2026-12-20T12:00:00Z'));
  assert.equal(b.length, 15);
  for (const x of b) { assert.ok(Math.abs(x.lat) <= 90, x.name); assert.ok(Math.abs(x.lon) <= 180); assert.ok(x.distanceAu > 0); }
  const sun = b[0]; assert.ok(Math.abs(sun.distanceAu - 1) < 0.02);
  assert.ok(Math.abs(sun.lat + 23.4) < 1.5, `Dec solstice sun lat ${sun.lat}`);
  assert.ok(b.find(x=>x.name==='Moon').distanceAu < 0.01);
  // Sun drawn bigger/further out (schematic), coronal-hole scale noted
  assert.equal(sun.pixelSize, SUN_DISPLAY_PIXEL_SIZE);
  assert.ok(sun.pixelSize > Math.max(...b.slice(1).map(x=>x.pixelSize)) * 2);
  assert.equal(sun.displayAltitudeM, SUN_DISPLAY_ALTITUDE_M);
  assert.ok(sun.displayAltitudeM > schematicAltitudeM(sun.distanceAu));
  assert.match(sun.scaleNote, /coronal holes.*Earth/);
});
test('flare impact only M/X', () => {
  assert.equal(flareImpact({live:{fluxClass:'M2.1'}}).active, true);
  assert.equal(flareImpact({live:{fluxClass:'C4'}}).active, false);
  assert.equal(flareImpact(null).active, false);
});
test('altitude schematic monotonic', () => assert.ok(schematicAltitudeM(5) > schematicAltitudeM(0.01)));
test('belts: asteroid inside Jupiter, Kuiper beyond Neptune', () => {
  const belts = solarSystemBelts(new Date('2026-12-20T12:00:00Z'));
  assert.deepEqual(belts.map((b) => b.name), ['Asteroid Belt', 'Kuiper Belt']);
  for (const belt of belts) {
    assert.equal(belt.points.length, 72);
    for (const p of belt.points) {
      assert.ok(Math.abs(p.lat) <= 90); assert.ok(Math.abs(p.lon) <= 180);
    }
  }
  const ast = belts[0].points.map((p) => p.distanceAu);
  assert.ok(Math.min(...ast) > 1 && Math.max(...ast) < 4.5);
  const kui = belts[1].points.map((p) => p.distanceAu);
  assert.ok(Math.min(...kui) > 35 && Math.max(...kui) < 52);
});

test('iss: parse live position, reject junk', () => {
  const iss = parseIssPosition({
    latitude: -9.99,
    longitude: 71.04,
    altitude: 423.98,
    velocity: 27558.4,
    timestamp: 1797793938,
  });
  assert.equal(iss.name, 'ISS');
  assert.ok(Math.abs(iss.lat + 9.99) < 0.01);
  assert.ok(iss.altitudeKm > 400 && iss.altitudeKm < 450);
  assert.equal(
    parseIssPosition({ latitude: 999, longitude: 0, altitude: 420 }),
    null,
  );
  assert.equal(parseIssPosition(null), null);
  assert.equal(parseIssPosition({}), null);
});
