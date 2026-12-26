import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ODIN_AXIS_MERIDIAN,
  verdictForLongitude,
  lagMinutes,
  groundAbsorption,
  adjustVerdict,
  adjustLag,
  fluxClass,
  normalizeOdinSnapshot,
  corridorVerdict,
  odinStatusLine,
} from './model.js';

const validPayload = () => ({
  axis_meridian: -120.5,
  direct_corridor: { lon_min: -121.7, lon_max: -119.3 },
  known_points: [
    { name: 'North Pole', lat: 90, lon: 0 },
    { name: 'South Pole', lat: -90, lon: 0 },
    { name: 'Bermuda', lat: 26.57, lon: -76.8 },
    { name: 'Algerian Sahara', lat: 26.57, lon: -4.8 },
    { name: 'Pakistan / Indus', lat: 26.57, lon: 67.2 },
    { name: "Devil's Sea", lat: 26.57, lon: 139.2 },
    { name: 'Hamakulia', lat: 26.57, lon: -148.8 },
    { name: 'S. Atlantic Anomaly', lat: -26.57, lon: -40.8 },
    { name: 'Eswatini', lat: -26.57, lon: 31.2 },
    { name: 'Wharton Basin', lat: -26.57, lon: 103.2 },
    { name: 'Loyalty Islands', lat: -26.57, lon: 175.2 },
    { name: 'Easter Island Fracture', lat: -26.57, lon: -112.8 },
  ],
  cross_points: Array.from({ length: 20 }, (_, index) => ({
    name: `Cross ${index + 1}`,
    lat: index < 10 ? 52.63 : -52.63,
    lon: -112.8 + index * 10,
  })),
  v2_nodes: [
    { name: 'Odin Axis', lat: -52.63, lon: -120.5 },
    { name: 'Loki Node', lat: -52.63, lon: 31.2 },
    { name: 'Freyja Node', lat: -10.81, lon: 103.2 },
    { name: 'Ran Node', lat: -10.81, lon: 139.2 },
  ],
  odin_thor: {
    reference_epoch: '2026-11-07',
    anchor: "Earth's center",
    node_motion: 'moving; transform pending',
    transition_rule: 'Electrical activity transitions from one node-associated zone to the next.',
    magnetic_poles_role: 'moving comparison references, not the geometric anchor',
    nodes: [{"name":"Bermuda","set":"sanderson","lat":26.57,"lon":-76.8,"antipode":"Wharton Basin"},{"name":"Algerian Sahara","set":"sanderson","lat":26.57,"lon":-4.8,"antipode":"Loyalty Is."},{"name":"Pakistan / Indus","set":"sanderson","lat":26.57,"lon":67.2,"antipode":"Easter Is. Fracture"},{"name":"Devil's Sea","set":"sanderson","lat":26.57,"lon":139.2,"antipode":"S. Atlantic Anomaly"},{"name":"Hamakulia","set":"sanderson","lat":26.57,"lon":-148.8,"antipode":"Eswatini"},{"name":"S. Atlantic Anomaly","set":"sanderson","lat":-26.57,"lon":-40.8,"antipode":"Devil's Sea"},{"name":"Eswatini","set":"sanderson","lat":-26.57,"lon":31.2,"antipode":"Hamakulia"},{"name":"Wharton Basin","set":"sanderson","lat":-26.57,"lon":103.2,"antipode":"Bermuda"},{"name":"Loyalty Is.","set":"sanderson","lat":-26.57,"lon":175.2,"antipode":"Algerian Sahara"},{"name":"Easter Is. Fracture","set":"sanderson","lat":-26.57,"lon":-112.8,"antipode":"Pakistan / Indus"},{"name":"North Pole","set":"sanderson","lat":90,"lon":0,"antipode":"South Pole"},{"name":"South Pole","set":"sanderson","lat":-90,"lon":0,"antipode":"North Pole"},{"name":"Odin","set":"cross","lat":52.63,"lon":-112.8,"antipode":"Forseti"},{"name":"Thor","set":"cross","lat":52.63,"lon":-40.8,"antipode":"Ran"},{"name":"Loki","set":"cross","lat":52.63,"lon":31.2,"antipode":"Vidar"},{"name":"Freyja","set":"cross","lat":52.63,"lon":103.2,"antipode":"Vali"},{"name":"Freyr","set":"cross","lat":52.63,"lon":175.2,"antipode":"Hodr"},{"name":"Baldr","set":"cross","lat":10.81,"lon":-112.8,"antipode":"Hel"},{"name":"Tyr","set":"cross","lat":10.81,"lon":-40.8,"antipode":"Ull"},{"name":"Heimdall","set":"cross","lat":10.81,"lon":31.2,"antipode":"Bragi"},{"name":"Frigg","set":"cross","lat":10.81,"lon":103.2,"antipode":"Njord"},{"name":"Idunn","set":"cross","lat":10.81,"lon":175.2,"antipode":"Skadi"},{"name":"Bragi","set":"cross","lat":-10.81,"lon":-148.8,"antipode":"Heimdall"},{"name":"Njord","set":"cross","lat":-10.81,"lon":-76.8,"antipode":"Frigg"},{"name":"Skadi","set":"cross","lat":-10.81,"lon":-4.8,"antipode":"Idunn"},{"name":"Hel","set":"cross","lat":-10.81,"lon":67.2,"antipode":"Baldr"},{"name":"Ull","set":"cross","lat":-10.81,"lon":139.2,"antipode":"Tyr"},{"name":"Vidar","set":"cross","lat":-52.63,"lon":-148.8,"antipode":"Loki"},{"name":"Vali","set":"cross","lat":-52.63,"lon":-76.8,"antipode":"Freyja"},{"name":"Hodr","set":"cross","lat":-52.63,"lon":-4.8,"antipode":"Freyr"},{"name":"Forseti","set":"cross","lat":-52.63,"lon":67.2,"antipode":"Odin"},{"name":"Ran","set":"cross","lat":-52.63,"lon":139.2,"antipode":"Thor"}],
  },
  live: {
    density: 4.8,
    speed_kms: 379,
    flux: 1.26e-7,
    flux_class: 'C1.3',
    kp: 1,
    kp_estimated: 1.33,
    updated_utc: '2026-11-25T07:00:00Z',
  },
  ground: { telluric_mV_per_km: null, conductivity_S_per_m: null },
});

test('Odin-Thor requires the canonical 32 nodes and 16 antipodal pairs', () => {
  const snapshot = normalizeOdinSnapshot(validPayload());
  assert.equal(snapshot.odinThor.nodes.length, 32);
  assert.equal(snapshot.odinThor.antipodalPairs, 16);
  assert.equal(snapshot.odinThor.anchor, "Earth's center");
  assert.equal(snapshot.odinThor.nodes.find((node) => node.name === 'Bermuda').antipode, 'Wharton Basin');
  const invalid = validPayload();
  invalid.odin_thor.nodes.pop();
  assert.equal(normalizeOdinSnapshot(invalid), null);
});

test('verdict is the longitude deviation from the -120.5 axis', () => {
  assert.deepEqual(verdictForLongitude(-120.5), {
    verdict: 'Direct',
    deviation: 0,
  });
  assert.equal(verdictForLongitude(-121.4).verdict, 'Direct');
  assert.equal(verdictForLongitude(-119.3).verdict, 'Grid');
  assert.equal(verdictForLongitude(-110.5).verdict, 'Grid');
  assert.equal(verdictForLongitude(0).verdict, 'Ghost');
  assert.equal(verdictForLongitude(ODIN_AXIS_MERIDIAN).deviation, 0);
});

test('lag is 1450/Np for any positive density, no threshold gate', () => {
  assert.equal(lagMinutes(10).toFixed(1), '145.0');
  assert.equal(lagMinutes(28.4).toFixed(1), '51.1');
  assert.equal(lagMinutes(58.9).toFixed(1), '24.6');
  assert.equal(lagMinutes(100).toFixed(1), '14.5');
  // Below the old threshold of 10 the raw estimate is still recorded.
  assert.equal(lagMinutes(9.9).toFixed(1), '146.5');
  assert.equal(lagMinutes(4.8).toFixed(1), '302.1');
  assert.equal(lagMinutes(1.63).toFixed(1), '889.6');
  assert.equal(lagMinutes(0), null);
  assert.equal(lagMinutes(-1), null);
  assert.equal(lagMinutes(null), null);
  assert.equal(lagMinutes(undefined), null);
});

test('ground absorption scales from the quiet-day references', () => {
  assert.equal(groundAbsorption(100, 0.01), 1);
  assert.equal(groundAbsorption(200, 0.02), 4);
  assert.equal(groundAbsorption(null, 0.01), null);
  assert.equal(groundAbsorption(100, null), null);
});

test('ground absorption moves the verdict one step', () => {
  assert.equal(adjustVerdict('Ghost', 1.0), 'Grid');
  assert.equal(adjustVerdict('Grid', 1.0), 'Direct');
  assert.equal(adjustVerdict('Direct', 1.0), 'Direct');
  assert.equal(adjustVerdict('Direct', 0.1), 'Grid');
  assert.equal(adjustVerdict('Grid', 0.1), 'Ghost');
  assert.equal(adjustVerdict('Grid', 0.5), 'Grid');
  assert.equal(adjustVerdict('Grid', null), 'Grid');
});

test('ground absorption shortens the lag', () => {
  assert.equal(adjustLag(24.6, 1.0).toFixed(1), '12.3');
  assert.equal(adjustLag(24.6, null), 24.6);
  assert.equal(adjustLag(null, 1.0), null);
});

test('flux class follows the GOES bands', () => {
  assert.equal(fluxClass(1.26e-7), 'B1.3');
  assert.equal(fluxClass(1e-6), 'C1.0');
  assert.equal(fluxClass(9.70520432019839e-6), 'C9.7');
  assert.equal(fluxClass(1e-5), 'M1.0');
  assert.equal(fluxClass(null), null);
});

test('a valid snapshot normalizes with the live state derived', () => {
  const snapshot = normalizeOdinSnapshot(validPayload());
  assert.ok(snapshot);
  assert.equal(snapshot.knownPoints.length, 12);
  assert.equal(snapshot.crossPoints.length, 20);
  assert.equal(snapshot.v2Nodes.length, 4);
  // Density 4.8 is below the old threshold of 10: still RECORDING, with
  // the raw lag estimate recorded and no dissipating verdict.
  assert.equal(snapshot.live.status, 'RECORDING');
  assert.equal(snapshot.live.lagMinutes.toFixed(1), '302.1');
  assert.equal(snapshot.ground.absorption, null);
  assert.equal(corridorVerdict(snapshot).adjusted, 'Direct');
  assert.match(odinStatusLine(snapshot), /RECORDING/);
  assert.doesNotMatch(odinStatusLine(snapshot), /DISSIPATING|CHARGING/);
});

test('observation-only snapshots record raw values, no verdict', () => {
  const payload = validPayload();
  payload.live.status = 'RECORDING';
  payload.live.density = 4.8;
  payload.live.density_observed_utc = '2026-12-17T12:00:00Z';
  payload.live.fetched_utc = '2026-12-17T12:01:00Z';
  payload.live.wind_source_status = 'ok';
  payload.live.wind_age_minutes = 1;
  const snapshot = normalizeOdinSnapshot(payload);
  assert.equal(snapshot.live.status, 'RECORDING');
  assert.equal(snapshot.live.lagMinutes.toFixed(1), '302.1');
  assert.equal(snapshot.live.densityObservedUtc, '2026-12-17T12:00:00Z');
  assert.equal(snapshot.live.fetchedUtc, '2026-12-17T12:01:00Z');
  assert.equal(snapshot.live.windSourceStatus, 'ok');
  assert.equal(snapshot.live.windAgeMinutes, 1);
  assert.match(odinStatusLine(snapshot), /RECORDING/);
  assert.match(odinStatusLine(snapshot), /lag estimate 302\.1 min/);
  assert.doesNotMatch(odinStatusLine(snapshot), /DISSIPATING|CHARGING/);
});

test('a high-density snapshot records the lag, still no charging verdict', () => {
  const payload = validPayload();
  payload.live.density = 58.9;
  const snapshot = normalizeOdinSnapshot(payload);
  assert.equal(snapshot.live.status, 'RECORDING');
  assert.equal(snapshot.live.lagMinutes.toFixed(1), '24.6');
});

test('missing density is UNKNOWN with no lag estimate', () => {
  const payload = validPayload();
  payload.live.density = null;
  const snapshot = normalizeOdinSnapshot(payload);
  assert.equal(snapshot.live.status, 'UNKNOWN');
  assert.equal(snapshot.live.lagMinutes, null);
  assert.match(odinStatusLine(snapshot), /lag estimate unavailable/);
});

test('a snapshot with the wrong grid counts is rejected', () => {
  const payload = validPayload();
  payload.known_points = payload.known_points.slice(0, 11);
  assert.equal(normalizeOdinSnapshot(payload), null);
  assert.equal(normalizeOdinSnapshot(null), null);
  assert.equal(normalizeOdinSnapshot({}), null);
});

test('radial layers pass through normalized, malformed ones drop out', () => {
  const payload = validPayload();
  payload.layers = [
    { number: 1, min_km: 0, max_km: 40, color: '#2563EB', label: 'Layer 1' },
    { number: 2, min_km: 40, max_km: 80, color: '#06b6d4', label: 'Layer 2' },
    { number: 3, min_km: 80, max_km: 120, color: '#22c55e', label: 'Layer 3' },
    { number: 4, min_km: 120, max_km: 160, color: '#f59e0b', label: 'Layer 4' },
    { number: 5, min_km: 160, max_km: 200, color: '#ef4444', label: 'Layer 5' },
    { number: 6, min_km: 200, max_km: 240, color: '#000000', label: 'Bogus' },
    { number: 2, min_km: 40, max_km: 40, color: 'red', label: '' },
  ];
  const snapshot = normalizeOdinSnapshot(payload);
  assert.equal(snapshot.layers.length, 5);
  assert.deepEqual(
    snapshot.layers.map((layer) => layer.number),
    [1, 2, 3, 4, 5],
  );
  assert.equal(snapshot.layers[0].color, '#2563eb');
  assert.equal(snapshot.layers[4].maxKm, 200);
});

test('a snapshot without layers still normalizes with none', () => {
  const snapshot = normalizeOdinSnapshot(validPayload());
  assert.deepEqual(snapshot.layers, []);
});

test('zones, shock and charge-time normalize, nulls stay null; 3/10 retired', () => {
  const payload = validPayload();
  payload.zones = [
    { name: 'Mu — Vanuatu', polygons: [[[168, -13], [172, -13], [172, -23], [168, -13]]] },
    { name: '', polygons: [[[0, 0], [1, 0], [1, 1]]] },
    { name: 'Broken', polygons: [[[999, 0]]] },
  ];
  payload.scoreboard = { hits: 3, total: 10 }; // retired display: ignored
  payload.shock = {
    event: '2026-12-12 C9.7 flare',
    type_ii_present: true,
    shock_velocity_kms: 1161,
    radio_begin_utc: '2026-12-12T00:35Z',
  };
  payload.charge_time = { radio_begin_utc: '2026-12-12T00:35Z' };
  const snapshot = normalizeOdinSnapshot(payload);
  assert.equal(snapshot.zones.length, 1);
  assert.equal(snapshot.zones[0].name, 'Mu — Vanuatu');
  assert.equal(snapshot.scoreboard, undefined);
  assert.equal(snapshot.shock.typeIiPresent, true);
  assert.equal(snapshot.shock.shockVelocityKms, 1161);
  assert.equal(snapshot.shock.direction, null);
  assert.equal(snapshot.chargeTime.radioBeginUtc, '2026-12-12T00:35Z');
  assert.equal(snapshot.chargeTime.groundResponseUtc, null);
});

test('missing zones/shock sections normalize to empty/null, not errors', () => {
  const snapshot = normalizeOdinSnapshot(validPayload());
  assert.deepEqual(snapshot.zones, []);
  assert.equal(snapshot.shock, null);
  assert.equal(snapshot.chargeTime, null);
  assert.equal(snapshot.autoImf, null);
  assert.equal(snapshot.movingSensors, null);
});

test('prediction log entries normalize; malformed drop, outcome stays null', () => {
  const payload = validPayload();
  payload.predictions = [
    {
      id: 'pred-20261212-001',
      issued_utc: '2026-12-12T02:20Z',
      basis: { flare_class: 'C9.7', density: 12.4, shock_velocity_kms: 1161 },
      predicted_zones: ['Mu — Japan active'],
      window_start_utc: '2026-12-12T06:00Z',
      window_end_utc: '2026-12-12T08:00Z',
      lag_minutes: 117,
      status: 'pending',
      outcome: null,
    },
    { id: '', issued_utc: '2026-12-12T02:20Z' },
    { id: 'pred-x' },
  ];
  const snapshot = normalizeOdinSnapshot(payload);
  assert.equal(snapshot.predictions.length, 1);
  assert.equal(snapshot.predictions[0].status, 'pending');
  assert.equal(snapshot.predictions[0].outcome, null);
  assert.equal(snapshot.predictions[0].basis.shockVelocityKms, 1161);
});

test('effects ledger rows normalize trigger-free; nulls stay null', () => {
  const payload = validPayload();
  payload.effects_ledger = [
    {
      id: 'evt-20261212-001',
      recorded_utc: '2026-12-12T02:18Z',
      status: 'measuring',
      inputs: { flare_peak_class: 'C9.7', shock_velocity_kms: 1161, kp_peak: 2 },
      effects: { quakes: [{ zone: 'Mu — Japan active', magnitude: 4.6 }, { zone: 3 }] },
    },
    { id: 'evt-bad' },
  ];
  const snapshot = normalizeOdinSnapshot(payload);
  assert.equal(snapshot.effectsLedger.length, 1);
  assert.equal(snapshot.effectsLedger[0].inputs.densityPeak, null);
  assert.equal(snapshot.effectsLedger[0].effects.quakes.length, 1);
  assert.equal(snapshot.effectsLedger[0].status, 'measuring');
});

test('hardened schema: stages, provenance, controls, prediction snapshot', () => {
  const payload = validPayload();
  payload.effects_ledger = [
    {
      id: 'evt-1',
      recorded_utc: '2026-12-12T02:18Z',
      inputs: { xray_fluence_j_m2: 0.42, imf_bz_nt: -3.2 },
      stages: { radio_begin_utc: '2026-12-12T00:35Z' },
      provenance: { sources: ['GOES-18'], uncertainty: 'primary record' },
      effects: { quakes: [] },
    },
  ];
  payload.control_intervals = [
    { id: 'ctl-1', start_utc: '2026-12-12T04:00Z', end_utc: '2026-12-12T10:00Z', quakes_logged: 0 },
    { id: 'ctl-bad' },
  ];
  payload.predictions = [
    {
      id: 'pred-1',
      issued_utc: '2026-12-12T02:20Z',
      status: 'partial',
      input_snapshot: { density: 12.4 },
      geometry_version: 'zones-2026-12-11',
    },
  ];
  const snapshot = normalizeOdinSnapshot(payload);
  assert.equal(snapshot.effectsLedger[0].inputs.xrayFluenceJM2, 0.42);
  assert.equal(snapshot.effectsLedger[0].stages.radioBeginUtc, '2026-12-12T00:35Z');
  assert.equal(snapshot.effectsLedger[0].stages.groundEResponseUtc, null);
  assert.deepEqual(snapshot.effectsLedger[0].provenance.sources, ['GOES-18']);
  assert.equal(snapshot.controlIntervals.length, 1);
  assert.equal(snapshot.predictions[0].status, 'partial');
  assert.equal(snapshot.predictions[0].geometryVersion, 'zones-2026-12-11');
});

test('signed telluric edge case: negative absorption never divides by zero or downgrades', () => {
  // GPT 2026-12-12: telluric -100 mV/km at reference conductivity.
  assert.equal(groundAbsorption(-100, 0.01), -1);
  assert.equal(adjustLag(145, -1), 145);
  assert.equal(adjustLag(145, -2), 145);
  assert.equal(adjustVerdict('Direct', -1), 'Direct');
  assert.equal(adjustVerdict('Grid', -0.5), 'Grid');
});

test('corridor verdict is definitional at the canonical axis, moves off-axis', () => {
  const onAxis = normalizeOdinSnapshot(validPayload());
  assert.equal(corridorVerdict(onAxis).verdict, 'Direct');
  assert.equal(corridorVerdict(onAxis).deviation, 0);
  const offPayload = validPayload();
  offPayload.axis_meridian = -100;
  const offAxis = normalizeOdinSnapshot(offPayload);
  assert.equal(corridorVerdict(offAxis).verdict, 'Ghost');
  assert.equal(corridorVerdict(offAxis).deviation, 20.5);
});

test('0-360 longitude input wraps against the axis', () => {
  // 239.5 in 0-360 convention is -120.5 signed.
  assert.equal(verdictForLongitude(239.5).verdict, 'Direct');
});

test('auto-IMF flags and moving-sensor cells normalize; identifiers dropped', () => {
  const payload = validPayload();
  payload.auto_imf = {
    scoreboard: { graded: 1, hits: 0, leaks: 1, misses: 0, abstentions: 0 },
    entries: [{
      status: 'prediction', score: 5.66, magnitude_floor: 5.0,
      window_end_utc: '2026-12-18T04:03Z', outcome: null,
      flagged: [{ zone: 'Mayon', lat: 13.25, lon: 123.5, release_mode: 'leak',
        closest_pole: "Devil's Sea", pole_bearing_deg: 45, saturation: 0.347 }],
    }],
  };
  payload.moving_sensors = {
    generated_at: '2026-12-17T03:48Z',
    coverage: { cells_observed: 8, cells_total: 648 },
    flags: [
      { kind: 'aircraft_density_cell', lat: 12.5, lon: 122.5, age_hours: 0, age_band: 'fresh',
        values: { aircraft_count_in_cell: 32, cell_deg: 5, identifiers_stored: false } },
      { kind: 'aircraft', lat: 0, lon: 0, values: { icao24: 'abc123' } },
    ],
  };
  const snapshot = normalizeOdinSnapshot(payload, Date.parse('2026-12-17T03:48Z'));
  assert.equal(snapshot.autoImf.entries[0].flagged[0].zone, 'Mayon');
  assert.equal(snapshot.autoImf.entries[0].outcome, null);
  assert.equal(snapshot.autoImf.scoreboard.leaks, 1);
  assert.equal(snapshot.movingSensors.flags.length, 1);
  assert.equal(snapshot.movingSensors.flags[0].count, 32);
  assert.equal(snapshot.movingSensors.cellsObserved, 8);
});

test('research status is descriptive and does not alter the frozen model', () => {
  const payload = validPayload();
  payload.research_status = {
    as_of_utc: '2026-12-16T09:53:00Z',
    mode: 'LIVE EXPERIMENTAL MODEL; frozen Model 1 remains the static anchor.',
    monitoring_variable_target: 34,
    causal_chain: ['IMF disturbance at L1', 'Earth EMF pulse', 'ground-current response'],
    physical_states: ['charging', 'approaching saturation', 'slow dissipation'],
    geology: {
      mapped_zones: 18,
      zone_polygons: 70,
      substrate_rows: 24,
      gem_features_declared: 13696,
      gem_features_committed: 6848,
      gem_parts_committed: 2,
      gem_parts_expected: 4,
      upper_layer_miles: 75,
      deep_plate_hypothesis_count: 7,
      deep_plate_hypothesis_status: 'unverified hypothesis',
    },
    monitoring: [{ name: 'BGS ground E-field', status: 'identified', detail: 'not connected' }],
    workstreams: [
      { name: 'ODIN-E01', status: 'active', detail: 'Research underway.', next_step: 'Run controls.' },
      { name: 'Muse archive', status: 'blocked', detail: 'Links not yet retrieved.' },
      { name: 'Model 1', status: 'protected', detail: 'Baseline unchanged.' },
    ],
    latest_check: {
      checked_utc: '2026-12-16T09:53:00Z',
      source: 'Hugsknungr handoff',
      density_p_cm3: 1.7,
      kp: 1,
      imf_bt_nt: 5.58,
      imf_bz_gsm_nt: -4.75,
      note: 'Check time is not a per-field observation timestamp.',
    },
    prediction_summary: 'Separate prediction ledger; not frozen-scoreboard data.',
    model_notes: ['No automatic inference from IMF to ground current.'],
  };
  const snapshot = normalizeOdinSnapshot(payload);
  assert.equal(snapshot.researchStatus.monitoringVariableTarget, 34);
  assert.deepEqual(snapshot.researchStatus.workstreams, [
    { name: 'ODIN-E01', status: 'active', detail: 'Research underway.', nextStep: 'Run controls.' },
    { name: 'Muse archive', status: 'blocked', detail: 'Links not yet retrieved.', nextStep: null },
    { name: 'Model 1', status: 'protected', detail: 'Baseline unchanged.', nextStep: null },
  ]);
  assert.equal(snapshot.researchStatus.geology.mappedZones, 18);
  assert.equal(snapshot.researchStatus.geology.deepPlateHypothesisStatus, 'unverified hypothesis');
  assert.equal(snapshot.researchStatus.latestCheck.density, 1.7);
  assert.deepEqual(snapshot.researchStatus.causalChain, [
    'IMF disturbance at L1', 'Earth EMF pulse', 'ground-current response',
  ]);
});


test('moving-sensor age band grows from generated_at, never fails fresh', () => {
  const payload = validPayload();
  const generated = '2026-12-17T03:48:01Z';
  const cases = [[2,0,'fresh'],[2,5,'current'],[20,5,'aging'],[40,10,'stale'],[90,10,'expired'],[6,0,'fresh'],[24,0,'current'],[96,0,'stale'],[96,0.01,'expired']];
  for (const [age, elapsed, band] of cases) {
    payload.moving_sensors = { generated_at: generated, flags: [{ kind: 'aircraft_density_cell', lat: 12.5, lon: 122.5, age_hours: age, age_band: 'fresh', values: { cell_deg: 5 } }] };
    const snap = normalizeOdinSnapshot(payload, Date.parse(generated) + elapsed * 3600000);
    assert.equal(snap.movingSensors.flags[0].ageBand, band);
  }
  payload.moving_sensors = { generated_at: 'not-a-date', flags: [{ kind: 'aircraft_density_cell', lat: 12.5, lon: 122.5, age_band: 'fresh', values: { cell_deg: 5 } }] };
  assert.equal(normalizeOdinSnapshot(payload).movingSensors.flags[0].ageBand, 'expired');
});
