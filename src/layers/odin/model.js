/**
 * Odin-SCPM grid model — pure functions only.
 *
 * The numbers and rules here are Jason's model, as handed to this layer.
 * They are data and formulas, not the model's locked code. Density is a
 * recorded variable only (Jason 2026-12-17): no density threshold gates
 * anything here, and the former threshold of 10 was removed from this
 * public code 2026-12-19. The raw lag estimate is lag = 1450 / Np for
 * any positive density — a recorded number, not an activation claim.
 * The verdict
 * is the longitude's deviation from the -120.5 axis meridian (<=1.2 Direct,
 * <=10 Grid, else Ghost); the ground extension is a first-pass scaling
 * Jason corrects. Nothing here runs or reproduces the locked model file.
 */

/** The axis meridian: verdicts are deviations from this longitude. */
export const ODIN_AXIS_MERIDIAN = -120.5;
/** Lag-estimate constant: lag_minutes = base / density (record-only). */
export const ODIN_BASE_CONSTANT = 1450;
/** Quiet-day reference values for the ground-absorption scaling. */
export const ODIN_TELLURIC_REF = 100;
export const ODIN_CONDUCTIVITY_REF = 0.01;

export const ODIN_LAYER_ID = 'odin';
export const ODIN_OVERLAY_SOURCE_ID = 'odin-points';
export const ODIN_STATUS_SOURCE_ID = 'odin-status';
export const ODIN_CARD_SOURCE_ID = 'odin-card';

/** Marker colours: high-contrast, colourblind-safe (white / cyan / yellow / magenta). */
export const ODIN_COLORS = Object.freeze({
  /** Known (Sanderson) points. */
  known: '#ffffff',
  /** Cross points (Norse-named face centres). */
  cross: '#00e5ff',
  /** v2 nodes: open question whether they sit on grid points. */
  v2: '#ffe600',
  /** Axis meridian line. */
  axis: '#00e5ff',
  /** Direct corridor band. */
  corridor: '#ff00ff',
  /** Centres. */
  centre: '#ffffff',
  /** Watch-zone outlines. */
  zone: '#ffe600',
  /** Auto-IMF prediction flag rings (magenta, largest shape on the globe). */
  autoImf: '#ff00ff',
  /** Moving-sensor aggregate density cells (cyan squares in the panel). */
  movingSensor: '#00e5ff',
});

const isFiniteNumber = (value) =>
  typeof value === 'number' && Number.isFinite(value);

/**
 * A longitude's verdict against the axis meridian.
 * @param {number} lon
 * @returns {{verdict: 'Direct'|'Grid'|'Ghost', deviation: number}}
 */
export function verdictForLongitude(lon, axisMeridian = ODIN_AXIS_MERIDIAN) {
  let deviation = Math.abs(Number(lon) - axisMeridian);
  if (deviation > 180) deviation = 360 - deviation;
  if (deviation <= 1.2) return { verdict: 'Direct', deviation };
  if (deviation <= 10) return { verdict: 'Grid', deviation };
  return { verdict: 'Ghost', deviation };
}

/**
 * Raw lag estimate in minutes for a solar plasma density: 1450 / Np for
 * any positive finite density, null only when density is missing or
 * non-positive. Density is recorded, not gated — this number carries no
 * activation claim (Jason 2026-12-17; threshold removed 2026-12-19).
 * @param {number|null|undefined} density protons/cm3
 * @returns {number|null}
 */
export function lagMinutes(density, baseConstant = ODIN_BASE_CONSTANT) {
  if (!isFiniteNumber(density) || density <= 0) return null;
  return baseConstant / density;
}

/**
 * Ground-absorption score from the two ground inputs, or null when either
 * is missing. 1.0 is typical ground; higher absorbs more charge.
 */
export function groundAbsorption(
  telluricMvPerKm,
  conductivitySPerM,
  telluricRef = ODIN_TELLURIC_REF,
  conductivityRef = ODIN_CONDUCTIVITY_REF,
) {
  if (!isFiniteNumber(telluricMvPerKm) || !isFiniteNumber(conductivitySPerM))
    return null;
  return (
    (telluricMvPerKm / telluricRef) * (conductivitySPerM / conductivityRef)
  );
}

const VERDICT_STEPS = ['Direct', 'Grid', 'Ghost'];

/**
 * A verdict moved one step by ground absorption: >= 1.0 upgrades a step,
 * < 0.25 downgrades a step, anything else (or no data) leaves it.
 */
export function adjustVerdict(verdict, absorption) {
  const step = VERDICT_STEPS.indexOf(verdict);
  if (step < 0) return verdict;
  // Signed telluric values carry direction (Jason, BGS Dec 10); a negative
  // absorption is direction information, not a magnitude, so it must not
  // downgrade the verdict. Treat it as no magnitude data until Jason
  // decides how sign and absorption relate.
  if (!isFiniteNumber(absorption) || absorption < 0) return verdict;
  if (absorption >= 1.0) return VERDICT_STEPS[Math.max(0, step - 1)];
  if (absorption < 0.25) return VERDICT_STEPS[Math.min(2, step + 1)];
  return verdict;
}

/** A lag shortened by ground absorption; null stays null. */
export function adjustLag(lag, absorption) {
  if (!isFiniteNumber(lag)) return null;
  // Guard the signed-field edge case GPT flagged 2026-12-12: absorption
  // -1 (e.g. telluric -100 mV/km at reference conductivity) made the
  // denominator zero. Negative absorption is direction, not magnitude;
  // leave the lag unadjusted rather than dividing by zero or flipping it.
  if (!isFiniteNumber(absorption) || absorption < 0) return lag;
  return lag / (1 + absorption);
}

/** GOES X-ray flux class (C 1e-7..1e-6, M 1e-6..1e-5, X >= 1e-5 W/m2). */
export function fluxClass(flux) {
  if (!isFiniteNumber(flux) || flux <= 0) return null;
  const mantissa = flux / 10 ** Math.floor(Math.log10(flux));
  const band =
    flux < 1e-7
      ? 'A'
      : flux < 1e-6
        ? 'B'
        : flux < 1e-5
          ? 'C'
          : flux < 1e-4
            ? 'M'
            : 'X';
  return `${band}${mantissa.toFixed(1)}`;
}

const validPoint = (point) =>
  point &&
  typeof point.name === 'string' &&
  point.name.trim() !== '' &&
  isFiniteNumber(point.lat) &&
  point.lat >= -90 &&
  point.lat <= 90 &&
  isFiniteNumber(point.lon) &&
  point.lon >= -180 &&
  point.lon <= 180;

const normalizePoints = (rows) =>
  Array.isArray(rows)
    ? rows.filter(validPoint).map((point) => ({
        name: point.name.trim(),
        lat: point.lat,
        lon: point.lon,
        ...(typeof point.note === 'string' && point.note
          ? { note: point.note }
          : {}),
      }))
    : [];

const normalizeHuggsTriangle = (section) => {
  if (!section || typeof section !== 'object') return null;
  const vertices = normalizePoints(section.vertices);
  const odessa = normalizePoints([section.odessa])[0] ?? null;
  if (vertices.length !== 3 || !odessa) return null;
  return {
    label: textOrNull(section.label) ?? 'Huggs Triangle',
    note: textOrNull(section.note),
    created: textOrNull(section.created) ?? 'Christmas 2026',
    vertices,
    odessa,
  };
};

const normalizeOdinThor = (section) => {
  if (!section || typeof section !== 'object' || !Array.isArray(section.nodes))
    return null;
  const nodes = section.nodes
    .filter(
      (node) =>
        validPoint(node) &&
        ['sanderson', 'cross'].includes(node.set) &&
        typeof node.antipode === 'string' &&
        node.antipode.trim() !== '',
    )
    .map((node) => ({
      name: node.name.trim(),
      set: node.set,
      lat: node.lat,
      lon: node.lon,
      antipode: node.antipode.trim(),
    }));
  if (nodes.length !== 32) return null;
  const byName = new Map(nodes.map((node) => [node.name, node]));
  const pairs = nodes.filter((node) => node.name < node.antipode);
  if (
    pairs.length !== 16 ||
    nodes.some((node) => {
      const opposite = byName.get(node.antipode);
      if (!opposite || opposite.antipode !== node.name) return true;
      if (Math.abs(node.lat + opposite.lat) > 0.01) return true;
      if (Math.abs(Math.abs(node.lat) - 90) < 0.01) return false;
      let delta = Math.abs(node.lon - opposite.lon) % 360;
      if (delta > 180) delta = 360 - delta;
      return Math.abs(delta - 180) > 0.01;
    })
  )
    return null;
  return {
    referenceEpoch: textOrNull(section.reference_epoch),
    anchor: textOrNull(section.anchor),
    nodeMotion: textOrNull(section.node_motion),
    transitionRule: textOrNull(section.transition_rule),
    magneticPolesRole: textOrNull(section.magnetic_poles_role),
    nodes,
    antipodalPairs: 16,
    bobsCrackTip: normalizePoints(section.bobs_crack_tip),
    bobsCrackLower: normalizePoints(section.bobs_crack_lower),
    huggsTriangle: normalizeHuggsTriangle(section.huggs_triangle),
  };
};

const HEX_COLOR = /^#[0-9a-fA-F]{6}$/;

/**
 * Radial layer definitions, display only: they are drawn as schematic
 * rings and never feed any verdict, lag, or ground calculation.
 * A missing or malformed layers section simply draws nothing.
 */
const validLayer = (layer) =>
  layer &&
  Number.isInteger(layer.number) &&
  layer.number >= 1 &&
  layer.number <= 5 &&
  isFiniteNumber(layer.min_km) &&
  isFiniteNumber(layer.max_km) &&
  layer.max_km > layer.min_km &&
  typeof layer.color === 'string' &&
  HEX_COLOR.test(layer.color) &&
  typeof layer.label === 'string' &&
  layer.label.trim() !== '';

const normalizeLayers = (rows) =>
  Array.isArray(rows)
    ? rows
        .filter(validLayer)
        .map((layer) => ({
          number: layer.number,
          minKm: layer.min_km,
          maxKm: layer.max_km,
          color: layer.color.toLowerCase(),
          label: layer.label.trim(),
        }))
        .sort((a, b) => a.number - b.number)
    : [];

const validLonLat = (pair) =>
  Array.isArray(pair) &&
  pair.length === 2 &&
  isFiniteNumber(pair[0]) &&
  pair[0] >= -180 &&
  pair[0] <= 180 &&
  isFiniteNumber(pair[1]) &&
  pair[1] >= -90 &&
  pair[1] <= 90;

/** Watch zones: named polygon outlines, display + panel only. */
const normalizeZones = (rows) =>
  Array.isArray(rows)
    ? rows
        .filter(
          (zone) =>
            zone &&
            typeof zone.name === 'string' &&
            zone.name.trim() !== '' &&
            Array.isArray(zone.polygons),
        )
        .map((zone) => ({
          name: zone.name.trim(),
          polygons: zone.polygons
            .filter((ring) => Array.isArray(ring) && ring.length >= 3)
            .map((ring) => ring.filter(validLonLat)),
        }))
        .filter((zone) => zone.polygons.length > 0)
    : [];

const textOrNull = (value) =>
  typeof value === 'string' && value ? value : null;

/**
 * Shock / Type II radio record (added 2026-12-11): record-first variable,
 * no role in lag or verdict. Missing fields stay null, never invented.
 */
const normalizeShock = (shock) => {
  if (!shock || typeof shock !== 'object') return null;
  return {
    event: textOrNull(shock.event),
    flareBeginUtc: textOrNull(shock.flare_begin_utc),
    flarePeakClass: textOrNull(shock.flare_peak_class),
    flarePeakUtc: textOrNull(shock.flare_peak_utc),
    typeIiPresent:
      typeof shock.type_ii_present === 'boolean' ? shock.type_ii_present : null,
    shockVelocityKms: isFiniteNumber(shock.shock_velocity_kms)
      ? shock.shock_velocity_kms
      : null,
    radioBeginUtc: textOrNull(shock.radio_begin_utc),
    spectrumStation: textOrNull(shock.spectrum_station),
    laneDrift: textOrNull(shock.lane_drift),
    direction: textOrNull(shock.direction),
    note: textOrNull(shock.note),
  };
};

/**
 * Atmosphere-to-ground charge-time timestamps (Jason, 2026-12-11).
 * Null until measured; charge time = ground response - sudden impulse.
 */
const normalizeChargeTime = (chargeTime) => {
  if (!chargeTime || typeof chargeTime !== 'object') return null;
  return {
    radioBeginUtc: textOrNull(chargeTime.radio_begin_utc),
    l1ArrivalUtc: textOrNull(chargeTime.l1_arrival_utc),
    suddenImpulseUtc: textOrNull(chargeTime.sudden_impulse_utc),
    groundResponseUtc: textOrNull(chargeTime.ground_response_utc),
    weatherAtZones: textOrNull(chargeTime.weather_at_zones),
    note: textOrNull(chargeTime.note),
  };
};

/**
 * Auto-IMF predictions (predictions/auto-imf-log.json contract
 * auto-imf-globe-flag/v1). Flagged zones render as rings; outcome null =
 * pending. The frozen 3/10 scoreboard display was retired by Jason
 * 2026-12-16 — accuracy shown is auto-IMF graded/hits/leaks/misses only.
 */
const normalizeAutoImf = (autoImf) => {
  if (!autoImf || typeof autoImf !== 'object') return null;
  const board = autoImf.scoreboard ?? {};
  const count = (v) => (Number.isInteger(v) && v >= 0 ? v : 0);
  const entries = Array.isArray(autoImf.entries)
    ? autoImf.entries
        .filter((e) => e && e.status === 'prediction')
        .map((e) => ({
          score: isFiniteNumber(e.score) ? e.score : null,
          spikeTimeUtc: textOrNull(e.spike_time_utc),
          arrivalUtc: textOrNull(e.arrival_utc),
          windowStartUtc: textOrNull(e.window_start_utc),
          windowEndUtc: textOrNull(e.window_end_utc),
          magnitudeFloor: isFiniteNumber(e.magnitude_floor)
            ? e.magnitude_floor
            : null,
          outcome: ['hit', 'leak', 'miss'].includes(e.outcome)
            ? e.outcome
            : null,
          predictionHash: textOrNull(e.prediction_hash),
          flagged: Array.isArray(e.flagged)
            ? e.flagged
                .filter(
                  (f) =>
                    f &&
                    typeof f.zone === 'string' &&
                    isFiniteNumber(f.lat) &&
                    isFiniteNumber(f.lon),
                )
                .map((f) => ({
                  zone: f.zone,
                  lat: f.lat,
                  lon: f.lon,
                  releaseMode: ['full', 'leak', 'unknown'].includes(
                    f.release_mode,
                  )
                    ? f.release_mode
                    : 'unknown',
                  closestPole: textOrNull(f.closest_pole),
                  poleBearingDeg: isFiniteNumber(f.pole_bearing_deg)
                    ? f.pole_bearing_deg
                    : null,
                  saturation: isFiniteNumber(f.saturation)
                    ? f.saturation
                    : null,
                }))
            : [],
        }))
    : [];
  return {
    scoreboard: {
      graded: count(board.graded),
      hits: count(board.hits),
      leaks: count(board.leaks),
      misses: count(board.misses),
      abstentions: count(board.abstentions),
    },
    entries,
  };
};

/**
 * Moving-sensor aggregate cells (moving_sensors contract). Anti-tracking
 * (Jason 2026-12-16): aggregate density cells only — any flag carrying an
 * individual identifier field is dropped, never rendered.
 */
const IDENTIFIER_KEYS = ['icao24', 'callsign', 'tail', 'mmsi', 'vessel_id'];
const movingSensorAgeBand = (flag, generatedAt, nowMs) => {
  const generatedMs = Date.parse(generatedAt);
  if (!isFiniteNumber(flag.age_hours) || flag.age_hours < 0 ||
      !Number.isFinite(generatedMs) || !Number.isFinite(nowMs)) return 'expired';
  const effectiveAgeHours = flag.age_hours +
    Math.max(0, nowMs - generatedMs) / 3600000;
  if (effectiveAgeHours <= 6) return 'fresh';
  if (effectiveAgeHours <= 24) return 'current';
  if (effectiveAgeHours <= 48) return 'aging';
  if (effectiveAgeHours <= 96) return 'stale';
  return 'expired';
};
const normalizeMovingSensors = (moving, nowMs = Date.now()) => {
  if (!moving || typeof moving !== 'object') return null;
  const flags = Array.isArray(moving.flags)
    ? moving.flags
        .filter(
          (f) =>
            f &&
            isFiniteNumber(f.lat) &&
            isFiniteNumber(f.lon) &&
            !IDENTIFIER_KEYS.some((k) => k in f || k in (f.values ?? {})),
        )
        .map((f) => ({
          kind: textOrNull(f.kind) ?? 'aggregate_cell',
          lat: f.lat,
          lon: f.lon,
          ageBand: movingSensorAgeBand(f, moving.generated_at, nowMs),
          count: isFiniteNumber(f.values?.aircraft_count_in_cell)
            ? f.values.aircraft_count_in_cell
            : null,
          cellDeg: isFiniteNumber(f.values?.cell_deg)
            ? f.values.cell_deg
            : null,
        }))
    : [];
  const coverage = moving.coverage ?? {};
  return {
    generatedAt: textOrNull(moving.generated_at),
    flags,
    cellsObserved: Number.isInteger(coverage.cells_observed)
      ? coverage.cells_observed
      : null,
    cellsTotal: Number.isInteger(coverage.cells_total)
      ? coverage.cells_total
      : null,
  };
};

/**
 * Running-model prediction log entries. Issued before outcomes, scored
 * separately from the frozen model. Malformed entries drop out; a missing
 * outcome stays null while status is pending.
 */
const normalizePredictions = (rows) =>
  Array.isArray(rows)
    ? rows
        .filter(
          (entry) =>
            entry &&
            typeof entry.id === 'string' &&
            entry.id.trim() !== '' &&
            typeof entry.issued_utc === 'string' &&
            entry.issued_utc !== '',
        )
        .map((entry) => ({
          id: entry.id.trim(),
          issuedUtc: entry.issued_utc,
          basis:
            entry.basis && typeof entry.basis === 'object'
              ? {
                  flareClass: textOrNull(entry.basis.flare_class),
                  density: isFiniteNumber(entry.basis.density)
                    ? entry.basis.density
                    : null,
                  shockVelocityKms: isFiniteNumber(
                    entry.basis.shock_velocity_kms,
                  )
                    ? entry.basis.shock_velocity_kms
                    : null,
                  radioBeginUtc: textOrNull(entry.basis.radio_begin_utc),
                  note: textOrNull(entry.basis.note),
                }
              : null,
          predictedZones: Array.isArray(entry.predicted_zones)
            ? entry.predicted_zones.filter(
                (zone) => typeof zone === 'string' && zone.trim() !== '',
              )
            : [],
          windowStartUtc: textOrNull(entry.window_start_utc),
          windowEndUtc: textOrNull(entry.window_end_utc),
          lagMinutes: isFiniteNumber(entry.lag_minutes)
            ? entry.lag_minutes
            : null,
          status: ['pending', 'hit', 'miss', 'partial'].includes(entry.status)
            ? entry.status
            : 'pending',
          outcome: textOrNull(entry.outcome),
          inputSnapshot:
            entry.input_snapshot && typeof entry.input_snapshot === 'object'
              ? entry.input_snapshot
              : null,
          provenance: textOrNull(entry.provenance),
          geometryVersion: textOrNull(entry.geometry_version),
          windowSemantics: textOrNull(entry.window_semantics),
          uncertainty: textOrNull(entry.uncertainty),
          coverage: textOrNull(entry.coverage),
        }))
    : [];

/**
 * Effects ledger (Jason, 2026-12-11): trigger-free measurement in the
 * running model. Every event recorded with measured inputs and measured
 * ground effects; thresholds are findings, not gates. Nulls stay null.
 */
const normalizeEffectsLedger = (rows) =>
  Array.isArray(rows)
    ? rows
        .filter(
          (entry) =>
            entry &&
            typeof entry.id === 'string' &&
            entry.id.trim() !== '' &&
            typeof entry.recorded_utc === 'string' &&
            entry.recorded_utc !== '',
        )
        .map((entry) => {
          const inputs = entry.inputs ?? {};
          const effects = entry.effects ?? {};
          return {
            id: entry.id.trim(),
            recordedUtc: entry.recorded_utc,
            status: entry.status === 'complete' ? 'complete' : 'measuring',
            inputs: {
              flarePeakFlux: isFiniteNumber(inputs.flare_peak_flux)
                ? inputs.flare_peak_flux
                : null,
              flarePeakClass: textOrNull(inputs.flare_peak_class),
              flareBeginUtc: textOrNull(inputs.flare_begin_utc),
              flarePeakUtc: textOrNull(inputs.flare_peak_utc),
              densityPeak: isFiniteNumber(inputs.density_peak)
                ? inputs.density_peak
                : null,
              densityDurationMin: isFiniteNumber(inputs.density_duration_min)
                ? inputs.density_duration_min
                : null,
              shockVelocityKms: isFiniteNumber(inputs.shock_velocity_kms)
                ? inputs.shock_velocity_kms
                : null,
              typeIiPresent:
                typeof inputs.type_ii_present === 'boolean'
                  ? inputs.type_ii_present
                  : null,
              radioBeginUtc: textOrNull(inputs.radio_begin_utc),
              kpPeak: isFiniteNumber(inputs.kp_peak) ? inputs.kp_peak : null,
              saturationNote: textOrNull(inputs.saturation_note),
              xrayFluenceJM2: isFiniteNumber(inputs.xray_fluence_j_m2)
                ? inputs.xray_fluence_j_m2
                : null,
              densityExposure: isFiniteNumber(inputs.density_exposure_p_min_cm3)
                ? inputs.density_exposure_p_min_cm3
                : null,
              solarWindSpeedKms: isFiniteNumber(inputs.solar_wind_speed_kms)
                ? inputs.solar_wind_speed_kms
                : null,
              imfBtNt: isFiniteNumber(inputs.imf_bt_nt)
                ? inputs.imf_bt_nt
                : null,
              imfBzNt: isFiniteNumber(inputs.imf_bz_nt)
                ? inputs.imf_bz_nt
                : null,
            },
            effects: {
              telluricExcursion: textOrNull(effects.telluric_excursion),
              groundResponseUtc: textOrNull(effects.ground_response_utc),
              quakes: Array.isArray(effects.quakes)
                ? effects.quakes.filter(
                    (quake) =>
                      quake &&
                      typeof quake.zone === 'string' &&
                      isFiniteNumber(quake.magnitude),
                  )
                : [],
              note: textOrNull(effects.note),
            },
            stages: (() => {
              const stages = entry.stages ?? {};
              return {
                radioBeginUtc: textOrNull(stages.radio_begin_utc),
                l1ArrivalUtc: textOrNull(stages.l1_arrival_utc),
                magnetosphereImpulseUtc: textOrNull(
                  stages.magnetosphere_impulse_utc,
                ),
                ionosphereResponseUtc: textOrNull(
                  stages.ionosphere_response_utc,
                ),
                groundEResponseUtc: textOrNull(stages.ground_e_response_utc),
                seismicEffectUtc: textOrNull(stages.seismic_effect_utc),
              };
            })(),
            provenance:
              entry.provenance && typeof entry.provenance === 'object'
                ? {
                    sources: Array.isArray(entry.provenance.sources)
                      ? entry.provenance.sources.filter(
                          (source) => typeof source === 'string',
                        )
                      : [],
                    uncertainty: textOrNull(entry.provenance.uncertainty),
                  }
                : null,
          };
        })
    : [];

/** Quiet/control intervals: same measured fields, nothing-happened baseline. */
const normalizeControlIntervals = (rows) =>
  Array.isArray(rows)
    ? rows
        .filter(
          (entry) =>
            entry &&
            typeof entry.id === 'string' &&
            entry.id.trim() !== '' &&
            typeof entry.start_utc === 'string' &&
            typeof entry.end_utc === 'string',
        )
        .map((entry) => ({
          id: entry.id.trim(),
          startUtc: entry.start_utc,
          endUtc: entry.end_utc,
          densityPeak: isFiniteNumber(entry.density_peak)
            ? entry.density_peak
            : null,
          kpPeak: isFiniteNumber(entry.kp_peak) ? entry.kp_peak : null,
          flarePeakClass: textOrNull(entry.flare_peak_class),
          quakesLogged: Number.isInteger(entry.quakes_logged)
            ? entry.quakes_logged
            : null,
          note: textOrNull(entry.note),
        }))
    : [];

/**
 * Research-state summary for the live experimental globe. This is descriptive
 * context only: it never changes geometry, thresholds, scoring, or verdicts.
 */
const normalizeResearchStatus = (research) => {
  if (!research || typeof research !== 'object') return null;
  const geology = research.geology ?? {};
  const latest = research.latest_check ?? {};
  return {
    asOfUtc: textOrNull(research.as_of_utc),
    mode: textOrNull(research.mode),
    monitoringVariableTarget: Number.isInteger(
      research.monitoring_variable_target,
    )
      ? research.monitoring_variable_target
      : null,
    causalChain: Array.isArray(research.causal_chain)
      ? research.causal_chain.filter((item) => typeof item === 'string')
      : [],
    physicalStates: Array.isArray(research.physical_states)
      ? research.physical_states.filter((item) => typeof item === 'string')
      : [],
    geology: {
      mappedZones: Number.isInteger(geology.mapped_zones)
        ? geology.mapped_zones
        : null,
      zonePolygons: Number.isInteger(geology.zone_polygons)
        ? geology.zone_polygons
        : null,
      substrateRows: Number.isInteger(geology.substrate_rows)
        ? geology.substrate_rows
        : null,
      gemFeaturesDeclared: Number.isInteger(geology.gem_features_declared)
        ? geology.gem_features_declared
        : null,
      gemFeaturesCommitted: Number.isInteger(geology.gem_features_committed)
        ? geology.gem_features_committed
        : null,
      gemPartsCommitted: Number.isInteger(geology.gem_parts_committed)
        ? geology.gem_parts_committed
        : null,
      gemPartsExpected: Number.isInteger(geology.gem_parts_expected)
        ? geology.gem_parts_expected
        : null,
      upperLayerMiles: isFiniteNumber(geology.upper_layer_miles)
        ? geology.upper_layer_miles
        : null,
      deepPlateHypothesisCount: Number.isInteger(
        geology.deep_plate_hypothesis_count,
      )
        ? geology.deep_plate_hypothesis_count
        : null,
      deepPlateHypothesisStatus: textOrNull(
        geology.deep_plate_hypothesis_status,
      ),
    },
    workstreams: Array.isArray(research.workstreams)
      ? research.workstreams
          .filter((item) => item && typeof item.name === 'string')
          .map((item) => ({
            name: item.name,
            status: textOrNull(item.status),
            detail: textOrNull(item.detail),
            nextStep: textOrNull(item.next_step),
          }))
      : [],
    monitoring: Array.isArray(research.monitoring)
      ? research.monitoring
          .filter((item) => item && typeof item.name === 'string')
          .map((item) => ({
            name: item.name,
            status: textOrNull(item.status),
            detail: textOrNull(item.detail),
          }))
      : [],
    latestCheck: {
      checkedUtc: textOrNull(latest.checked_utc),
      source: textOrNull(latest.source),
      density: isFiniteNumber(latest.density_p_cm3)
        ? latest.density_p_cm3
        : null,
      kp: isFiniteNumber(latest.kp) ? latest.kp : null,
      imfBtNt: isFiniteNumber(latest.imf_bt_nt) ? latest.imf_bt_nt : null,
      imfBzGsmNt: isFiniteNumber(latest.imf_bz_gsm_nt)
        ? latest.imf_bz_gsm_nt
        : null,
      xrayFlux: isFiniteNumber(latest.xray_flux_w_m2)
        ? latest.xray_flux_w_m2
        : null,
      radioStatus: textOrNull(latest.radio_status),
      schumannStatus: textOrNull(latest.schumann_status),
      note: textOrNull(latest.note),
    },
    predictionSummary: textOrNull(research.prediction_summary),
    modelNotes: Array.isArray(research.model_notes)
      ? research.model_notes.filter((item) => typeof item === 'string')
      : [],
  };
};

/**
 * Validate a fetched Odin snapshot before it can replace what is drawn.
 * The grid is fixed (12 known, 20 cross, 4 v2); the live section is
 * allowed to be partial — a missing live value stays missing, never 0.
 * @param {unknown} payload
 * @returns {object|null} Normalized snapshot, or null when unusable.
 */
export function normalizeOdinSnapshot(payload, nowMs = Date.now()) {
  if (!payload || typeof payload !== 'object') return null;
  const knownPoints = normalizePoints(payload.known_points);
  const crossPoints = normalizePoints(payload.cross_points);
  const v2Nodes = normalizePoints(payload.v2_nodes);
  const odinThor = normalizeOdinThor(payload.odin_thor);
  if (
    knownPoints.length !== 12 ||
    crossPoints.length !== 20 ||
    v2Nodes.length !== 4 ||
    odinThor?.nodes.length !== 32
  )
    return null;
  const axisMeridian = isFiniteNumber(payload.axis_meridian)
    ? payload.axis_meridian
    : ODIN_AXIS_MERIDIAN;
  const corridor = payload.direct_corridor ?? {};
  const live = payload.live ?? {};
  const ground = payload.ground ?? {};
  const density = isFiniteNumber(live.density) ? live.density : null;
  const lag = lagMinutes(density);
  const absorption = groundAbsorption(
    ground.telluric_mV_per_km,
    ground.conductivity_S_per_m,
  );
  return {
    name:
      typeof payload.name === 'string' && payload.name
        ? payload.name
        : 'Odin Solar-Capacitor Projection Model',
    description:
      typeof payload.description === 'string' ? payload.description : '',
    axisMeridian,
    directCorridor: {
      lonMin: isFiniteNumber(corridor.lon_min) ? corridor.lon_min : -121.7,
      lonMax: isFiniteNumber(corridor.lon_max) ? corridor.lon_max : -119.3,
    },
    knownPoints,
    crossPoints,
    v2Nodes,
    odinThor,
    centres: normalizePoints(payload.centres),
    zones: normalizeZones(payload.zones),
    autoImf: normalizeAutoImf(payload.auto_imf),
    movingSensors: normalizeMovingSensors(payload.moving_sensors, nowMs),
    shock: normalizeShock(payload.shock),
    chargeTime: normalizeChargeTime(payload.charge_time),
    predictions: normalizePredictions(payload.predictions),
    effectsLedger: normalizeEffectsLedger(payload.effects_ledger),
    controlIntervals: normalizeControlIntervals(payload.control_intervals),
    layers: normalizeLayers(payload.layers),
    researchStatus: normalizeResearchStatus(payload.research_status),
    live: {
      density,
      speedKms: isFiniteNumber(live.speed_kms) ? live.speed_kms : null,
      flux: isFiniteNumber(live.flux) ? live.flux : null,
      fluxClass:
        typeof live.flux_class === 'string' && live.flux_class
          ? live.flux_class
          : fluxClass(isFiniteNumber(live.flux) ? live.flux : null),
      kp: isFiniteNumber(live.kp) ? live.kp : null,
      kpEstimated: isFiniteNumber(live.kp_estimated) ? live.kp_estimated : null,
      // Density is a recorded variable only — no threshold, no
      // charging/dissipating verdict. Collector states pass through;
      // otherwise RECORDING when a density is present, UNKNOWN when not.
      // i18n-ignore: collector status enum, shown as-is
      status: ['RECORDING', 'STALE', 'UNAVAILABLE', 'PARTIAL'].includes(
        live.status,
      )
        ? live.status
        : density === null
          ? 'UNKNOWN'
          : 'RECORDING',
      lagMinutes: adjustLag(lag, absorption),
      densityObservedUtc: textOrNull(live.density_observed_utc),
      windSourceStatus: textOrNull(live.wind_source_status),
      windAgeMinutes: isFiniteNumber(live.wind_age_minutes)
        ? live.wind_age_minutes
        : null,
      kpObservedUtc: textOrNull(live.kp_observed_utc),
      fluxObservedUtc: textOrNull(live.flux_observed_utc),
      imfObservedUtc: textOrNull(live.imf_observed_utc),
      imfSourceStatus: textOrNull(live.imf_source_status),
      imfAgeMinutes: isFiniteNumber(live.imf_age_minutes)
        ? live.imf_age_minutes
        : null,
      fetchedUtc: textOrNull(live.fetched_utc),
      g1Window: typeof live.g1_window === 'string' ? live.g1_window : '',
      notes: typeof live.notes === 'string' ? live.notes : '',
      updatedUtc: typeof live.updated_utc === 'string' ? live.updated_utc : '',
    },
    ground: {
      telluricMvPerKm: isFiniteNumber(ground.telluric_mV_per_km)
        ? ground.telluric_mV_per_km
        : null,
      conductivitySPerM: isFiniteNumber(ground.conductivity_S_per_m)
        ? ground.conductivity_S_per_m
        : null,
      absorption,
    },
  };
}

/** The corridor's verdict, with the ground adjustment applied when known. */
export function corridorVerdict(snapshot) {
  if (!snapshot) return null;
  // The corridor is defined around the canonical axis meridian, so with
  // the axis at its canonical value this is Direct by construction — it
  // is a definitional status, not a measurement. It only moves if a
  // snapshot carries a different axis meridian (deviation from canonical)
  // or ground absorption adjusts it. Panel wording should say so.
  const plain = verdictForLongitude(snapshot.axisMeridian, ODIN_AXIS_MERIDIAN);
  return {
    ...plain,
    adjusted: adjustVerdict(plain.verdict, snapshot.ground?.absorption),
  };
}

/** One-line live status for the readout, in plain words. */
export function odinStatusLine(snapshot) {
  if (!snapshot) return 'Odin data unavailable';
  const live = snapshot.live;
  const verdict = corridorVerdict(snapshot);
  const density = live.density === null ? '—' : `${live.density} p/cm³`;
  const lag =
    live.lagMinutes === null
      ? 'lag estimate unavailable'
      : `lag estimate ${live.lagMinutes.toFixed(1)} min (${(live.lagMinutes / 1440).toFixed(2)} d)`;
  const kp = live.kp === null ? '—' : `Kp ${live.kp}`;
  return `ODIN · ${live.status} · Np ${density} · ${lag} · ${kp} · corridor ${verdict.adjusted}`;
}

/** A grid point's card title and detail lines. */
export function describeOdinPoint(point, kind) {
  const kindLabel =
    kind === 'crackTip'
      ? "Bob's Crack · upturned tip (provisional)"
      : kind === 'crackLower'
        ? "Bob's Crack · suspect lower plate (provisional)"
        : kind === 'huggsStar'
          ? 'Odessa · Huggs Triangle (cosmetic)'
          : kind === 'node'
      ? 'Odin-Thor node'
      : kind === 'known'
        ? 'Known point'
        : kind === 'cross'
          ? 'Cross point'
          : kind === 'v2'
            ? 'v2 node (open question)'
            : 'Centre';
  const verdict = verdictForLongitude(point.lon);
  const details = [
    `${kindLabel} · ${point.lat.toFixed(2)}°, ${point.lon.toFixed(2)}°`,
    `Axis deviation ${verdict.deviation.toFixed(2)}° · ${verdict.verdict}`,
  ];
  if (point.antipode) details.push(`Antipode: ${point.antipode}`);
  if (point.note) details.push(point.note);
  return { title: point.name, details };
}
