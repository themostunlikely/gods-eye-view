import { fromDegrees } from '../../geo/ellipsoid.js';
import { drawOf } from '../../render/rendererOf.js';
import { hexColor } from '../../render/color.js';
import {
  isTrackingClickGesture,
  isTrackingSelectionGesture,
} from '../../data/trackingClickGesture.js';
import {
  ODIN_LAYER_ID,
  ODIN_OVERLAY_SOURCE_ID,
  ODIN_STATUS_SOURCE_ID,
  ODIN_CARD_SOURCE_ID,
  ODIN_COLORS,
  corridorVerdict,
  describeOdinPoint,
  odinStatusLine,
} from './model.js';
export * from './model.js';
export { createOdinSource } from './source.js';
import {
  solarSystemBodies,
  solarSystemBelts,
  fetchIssPosition,
  flareImpact,
  schematicAltitudeM,
} from './solarSystem.js';
export * from './solarSystem.js';

const msg = (text) => text;

/** The layer's id, name and icon as the catalog and layer list show them. */
export const ODIN_LAYER_NAME = 'Odin-Thor 32-Node Model';
export const ODIN_LAYER_ICON = '✦';
export const ODIN_LAYER_SOURCE = 'Odin-Thor · 32 canonical nodes';

const PICK_PREFIX = 'odin-point:';
const CARD_HOST_OPTIONS = Object.freeze({
  cohortLimit: 1,
  collisionCapacity: 1,
  moving: false,
});
/** 32 Odin-Thor node labels plus the status card. */
const LABEL_HOST_OPTIONS = Object.freeze({
  cohortLimit: 40,
  collisionCapacity: 40,
  moving: false,
});
let instances = 0;

const POINT_STYLE = Object.freeze({
  node: { pixelSize: 13, color: '#fbbf24' },
  crackTip: { pixelSize: 11, color: '#ffffff' },
  crackLower: { pixelSize: 11, color: '#ff00ff' },
  huggsStar: { pixelSize: 22, color: '#ffff00' },
  known: { pixelSize: 12, color: ODIN_COLORS.known },
  cross: { pixelSize: 9, color: ODIN_COLORS.cross },
  v2: { pixelSize: 15, color: ODIN_COLORS.v2 },
  centre: { pixelSize: 8, color: ODIN_COLORS.centre },
});
const LABEL_PRIORITY = Object.freeze({
  v2: 3000,
  node: 2200,
  crackTip: 2100,
  crackLower: 2050,
  huggsStar: 5000,
  known: 2000,
  cross: 1000,
  centre: 500,
});

/** The axis meridian as a draped line, sampled pole to pole. */
function axisLineItem(axisMeridian) {
  const positions = [];
  for (let lat = 90; lat >= -90; lat -= 10)
    positions.push(fromDegrees(axisMeridian, lat, 0));
  return {
    id: 'odin-axis',
    positions,
    widthPx: 2,
    mode: 'draped',
    style: { kind: 'solid', color: hexColor(ODIN_COLORS.axis, 0.9) },
  };
}

/**
 * One radial layer as a schematic ring around the South Pole: a latitude
 * circle, so each layer's radius — not its colour — tells it apart.
 * Layer 1 (innermost) sits at -80°, each next layer 10° further out.
 * The radii are schematic, not to scale; the km ranges are the image's.
 */
function layerRingItem(layer) {
  const lat = -90 + layer.number * 10;
  const positions = [];
  for (let lon = -180; lon <= 180; lon += 5)
    positions.push(fromDegrees(lon, lat, 0));
  return {
    id: `odin-layer-${layer.number}`,
    positions,
    widthPx: 3,
    mode: 'draped',
    style: { kind: 'solid', color: hexColor(layer.color, 0.9) },
  };
}

/** One watch-zone polygon as a draped outline (display only). */
function zoneOutlineItem(zone, zoneIndex, ringIndex) {
  return {
    id: `odin-zone-${zoneIndex}-${ringIndex}`,
    positions: zone.polygons[ringIndex].map(([lon, lat]) =>
      fromDegrees(lon, lat, 0),
    ),
    widthPx: 1,
    mode: 'draped',
    style: { kind: 'solid', color: hexColor(ODIN_COLORS.zone, 0.75) },
  };
}

/**
 * Auto-IMF flag: a large magenta ring (shape+size carry meaning, not
 * colour alone) around a flagged zone, radius ~6 degrees.
 */
function flagRingItem(flag, entryIndex, flagIndex) {
  const positions = [];
  for (let a = 0; a <= 360; a += 10) {
    const rad = (a * Math.PI) / 180;
    positions.push(
      fromDegrees(
        flag.lon + 6 * Math.sin(rad),
        Math.max(-89, Math.min(89, flag.lat + 6 * Math.cos(rad))),
        0,
      ),
    );
  }
  return {
    id: `odin-auto-imf-flag-${entryIndex}-${flagIndex}`,
    positions,
    widthPx: 4,
    mode: 'draped',
    style: { kind: 'solid', color: hexColor(ODIN_COLORS.autoImf, 0.95) },
  };
}

/** The Direct corridor as a ground band between its two longitudes. */
function corridorBandItem(lonMin, lonMax) {
  const ring = [];
  for (let lat = -89; lat <= 89; lat += 10) ring.push({ lon: lonMin, lat });
  ring.push({ lon: lonMin, lat: 89 });
  for (let lat = 89; lat >= -89; lat -= 10) ring.push({ lon: lonMax, lat });
  ring.push({ lon: lonMax, lat: -89 });
  return {
    id: 'odin-corridor',
    geometry: { kind: 'polygon', rings: [ring] },
    fill: hexColor(ODIN_COLORS.corridor, 0.1),
    outline: hexColor(ODIN_COLORS.corridor, 0.55),
    outlineWidth: 1,
    height: 'clampGround',
    clampTo: 'both',
  };
}

function pointItem(point, kind, index) {
  const style = POINT_STYLE[kind];
  return {
    id: `${PICK_PREFIX}${kind}:${index}`,
    pos: fromDegrees(point.lon, point.lat, 0),
    pixelSize: style.pixelSize,
    color: hexColor(style.color, 0.95),
    outlineColor: hexColor('#000000', 0.85),
    outlineWidth: 1,
    meta: { layerId: ODIN_LAYER_ID, kind, index },
  };
}

function labelEntry(point, kind, index) {
  const style = POINT_STYLE[kind];
  return {
    id: `${PICK_PREFIX}${kind}:${index}`,
    position: fromDegrees(point.lon, point.lat, 0),
    variant: 'label',
    title: kind === 'huggsStar' ? '★ Odessa' : point.name,
    accent: style.color,
    priority: LABEL_PRIORITY[kind],
    collisionGroup: 'ambient-label',
    paintLane: 'ambient-label',
    interactive: false,
    edgeFade: 'keyhole',
    horizonCull: true,
    terrainOcclusion: false,
    gapPx: 15,
    verticalOnly: true,
    placement: 'above',
  };
}

/**
 * Own one Odin grid display and its refresh lifecycle.
 *
 * The grid itself is fixed geometry from the bundled snapshot; only the
 * live section (density, lag, Kp) changes, so a refresh re-reads the file
 * and repaints the status readout. Clicking a marker shows its card.
 * @param {object} options
 * @param {object} options.source Snapshot source.
 * @param {object} options.overlayHost World-overlay host.
 * @param {(viewer: object) => {onClick: Function}} [options.input]
 * @param {{resolvePickId: Function, isOwnedByOtherLayer: Function,
 *   clickCard?: Function}} [options.picking]
 * @param {{isPointerFree: () => boolean}} [options.pointer]
 * @param {{requestWorldFocus: (detail: object) => boolean}} [options.focus]
 */
export function createOdinLayer({
  source,
  overlayHost,
  input = null,
  picking = null,
  pointer = null,
  focus = null,
} = {}) {
  if (typeof source?.getSnapshot !== 'function')
    throw new TypeError('Odin requires a snapshot source');
  if (!overlayHost) throw new TypeError('Odin requires an overlay host');
  let _viewer = null;
  let _request = null;
  let _points = null;
  let _lines = null;
  let _band = null;
  let _count = 0;
  let _lastUpdate = null;
  let _lastError = null;
  let _enabled = false;
  let _snapshot = null;
  let _pointById = new Map();
  let _selectedId = null;
  let _selectedCardId = null;
  let _clickHandler = null;
  const canSelect = () => Boolean(input && picking);

  function statusDetails(snapshot) {
    const live = snapshot.live;
    const verdict = corridorVerdict(snapshot);
    const lines = [
      '— Odin-Thor core model —',
      `32 moving nodes · 16 antipodal pairs · reference epoch ${snapshot.odinThor.referenceEpoch ?? 'not supplied'}`,
      `Fixed geometric anchor: ${snapshot.odinThor.anchor ?? "Earth's center"}`,
      'Electrical activity transitions from one node-associated zone to the next; this is a core model premise.',
      `Node positions: reference epoch; live motion feed ${snapshot.odinThor.nodeMotion ?? 'not connected'}`,
      `Magnetic poles: ${snapshot.odinThor.magneticPolesRole ?? 'comparison references, not the anchor'}`,
      '— Live observations (density recorded, no threshold) —',
      live.density === null
        ? 'Solar proton density Np —'
        : `Solar proton density Np ${live.density} p/cm³`,
      live.speedKms === null
        ? 'Solar-wind speed —'
        : `Solar-wind speed ${live.speedKms} km/s`,
      live.fluxClass ? `GOES X-ray ${live.fluxClass}` : 'GOES X-ray —',
      live.kp === null ? 'Kp —' : `Kp ${live.kp}`,
      `Data state: ${live.status}`,
      live.lagMinutes === null
        ? 'Lag estimate unavailable (no density recorded)'
        : `Lag estimate 1450/Np: ${live.lagMinutes.toFixed(1)} min (${(live.lagMinutes / 1440).toFixed(2)} d) — recorded value, not an activation claim`,
      live.densityObservedUtc
        ? `Np observed ${live.densityObservedUtc}`
        : 'Np observation time —',
      live.windSourceStatus
        ? `Solar-wind feed: ${live.windSourceStatus}${live.windAgeMinutes !== null ? ` · age ${live.windAgeMinutes} min` : ''}`
        : 'Solar-wind feed freshness —',
      live.imfSourceStatus
        ? `IMF feed: ${live.imfSourceStatus}${live.imfAgeMinutes !== null ? ` · age ${live.imfAgeMinutes} min` : ''}`
        : 'IMF feed freshness —',
      live.fetchedUtc
        ? `Fetched ${live.fetchedUtc}`
        : live.updatedUtc
          ? `Snapshot updated ${live.updatedUtc}`
          : 'Snapshot fetch time —',
      `Corridor geometry label ${verdict.adjusted} (axis deviation ${verdict.deviation.toFixed(2)}°; not a measured effect)`,
    ];
    if (snapshot.zones?.length)
      lines.push(`Watch zones outlined: ${snapshot.zones.length}`);
    if (snapshot.shock) {
      const shock = snapshot.shock;
      lines.push(
        `Shock/Type II: ${shock.event ?? '—'} · present ${
          shock.typeIiPresent === null
            ? '?'
            : shock.typeIiPresent
              ? 'yes'
              : 'no'
        }${shock.shockVelocityKms ? ` · ${shock.shockVelocityKms} km/s` : ''}`,
      );
      if (shock.radioBeginUtc) lines.push(`Radio begin ${shock.radioBeginUtc}`);
      if (shock.direction) lines.push(`Direction: ${shock.direction}`);
    }
    if (snapshot.chargeTime) {
      const ct = snapshot.chargeTime;
      const stamp = (label, value) => `${label} ${value ?? 'pending'}`;
      lines.push(
        'Charge time: ' +
          [
            stamp('radio', ct.radioBeginUtc),
            stamp('L1', ct.l1ArrivalUtc),
            stamp('impulse', ct.suddenImpulseUtc),
            stamp('ground', ct.groundResponseUtc),
          ].join(' · '),
      );
    }
    lines.push('— Running model (experimental, no trigger gates) —');
    if (snapshot.predictions) {
      const pending = snapshot.predictions.filter(
        (entry) => entry.status === 'pending',
      );
      lines.push(
        `Running-model predictions: ${snapshot.predictions.length} logged · ${pending.length} pending (scored separately from frozen)`,
      );
      const latest = pending.at(-1);
      if (latest)
        lines.push(
          `Latest pending: ${latest.predictedZones.join(', ') || 'zones TBD'} · window ${latest.windowStartUtc ?? '?'} → ${latest.windowEndUtc ?? '?'}`,
        );
    }
    if (snapshot.autoImf) {
      const b = snapshot.autoImf.scoreboard;
      const pending = snapshot.autoImf.entries.filter((e) => !e.outcome);
      lines.push(
        `Auto-IMF predictions: ${pending.length} pending · graded ${b.graded} (hits ${b.hits} · leaks ${b.leaks} · misses ${b.misses} · abstentions ${b.abstentions})`,
      );
      for (const entry of pending)
        for (const flag of entry.flagged)
          lines.push(
            `◎ FLAG ${flag.zone} ${flag.releaseMode} M${entry.magnitudeFloor ?? '?'}+ by ${entry.windowEndUtc ?? '?'} · pole ${flag.closestPole ?? '?'}${flag.poleBearingDeg !== null ? ` ${flag.poleBearingDeg}°` : ''} · spike ${entry.score ?? '?'}`,
          );
      const graded = snapshot.autoImf.entries.filter((e) => e.outcome);
      const last = graded.at(-1);
      if (last)
        lines.push(
          `Last graded auto-IMF: ${last.outcome} · ${last.flagged.map((f) => f.zone).join(', ')} · window ended ${last.windowEndUtc ?? '?'}`,
        );
    }
    if (snapshot.movingSensors) {
      const ms = snapshot.movingSensors;
      lines.push(
        `Moving-sensor cells (aggregate proxy, daily): ${ms.flags.length} shown · coverage ${ms.cellsObserved ?? '?'}/${ms.cellsTotal ?? '?'} cells · updated ${ms.generatedAt ?? '?'}`,
      );
    }
    if (snapshot.effectsLedger) {
      const measuring = snapshot.effectsLedger.filter(
        (entry) => entry.status === 'measuring',
      ).length;
      lines.push(
        `Effects ledger: ${snapshot.effectsLedger.length} events recorded · ${measuring} measuring (no trigger gates)`,
      );
      if (snapshot.controlIntervals)
        lines.push(
          `Control intervals: ${snapshot.controlIntervals.length} logged (quiet baseline)`,
        );
      const latest = snapshot.effectsLedger.at(-1);
      if (latest)
        lines.push(
          `Latest event: ${latest.inputs.flarePeakClass ?? '—'} flare · shock ${
            latest.inputs.shockVelocityKms
              ? `${latest.inputs.shockVelocityKms} km/s`
              : '—'
          } · ground quakes logged ${latest.effects.quakes.length}`,
        );
    }
    if (snapshot.researchStatus) {
      const research = snapshot.researchStatus;
      const geology = research.geology;
      lines.push('— Current research state (descriptive; no rule changes) —');
      if (research.mode) lines.push(research.mode);
      if (research.monitoringVariableTarget !== null)
        lines.push(
          `Monitoring inventory target: ${research.monitoringVariableTarget} variables across solar, IMF, transit, EMF, ionosphere, ground, geology, weather and response layers.`,
        );
      if (research.causalChain.length)
        lines.push(`Working sequence: ${research.causalChain.join(' → ')}`);
      if (research.physicalStates.length)
        lines.push(
          `Physical-state tracking: ${research.physicalStates.join(' · ')}`,
        );
      if (geology.mappedZones !== null)
        lines.push(
          `Geology map: ${geology.mappedZones} zones · ${geology.zonePolygons ?? '—'} polygons · ${geology.substrateRows ?? '—'} substrate rows`,
        );
      if (geology.gemFeaturesDeclared !== null)
        lines.push(
          `GEM fault inventory: ${geology.gemFeaturesCommitted ?? '—'}/${geology.gemFeaturesDeclared} features currently committed (${geology.gemPartsCommitted ?? '—'}/${geology.gemPartsExpected ?? '—'} parts)`,
        );
      if (geology.upperLayerMiles !== null)
        lines.push(
          `Depth framework: surface to ~${geology.upperLayerMiles} mi = mapped fault/fracture/substrate complexity; deeper seven-plate idea remains ${geology.deepPlateHypothesisStatus ?? 'hypothesis'}`,
        );
      if (research.workstreams.length) {
        lines.push(
          '— Research workstreams (read-only; separate from live observations) —',
        );
        const badge = (status) =>
          ({
            active: '🟢 ACTIVE',
            evidence: '🔵 EVIDENCE COLLECTED',
            verify: '🟡 NEEDS VERIFICATION',
            blocked: '🔴 BLOCKED / AWAITING SOURCE',
            queued: '⚪ QUEUED',
            protected: '🔒 PROTECTED / UNCHANGED',
          })[status] ?? '⚪ STATUS UNSET';
        for (const item of research.workstreams) {
          lines.push(`${badge(item.status)} · ${item.name}`);
          if (item.detail) lines.push(item.detail);
          if (item.nextStep) lines.push(`Next: ${item.nextStep}`);
        }
      }
      for (const item of research.monitoring)
        lines.push(
          `${item.name}: ${item.status ?? 'status unknown'} · ${item.detail ?? ''}`,
        );
      const check = research.latestCheck;
      if (check.checkedUtc) {
        lines.push(
          `Latest reported check ${check.checkedUtc} (${check.source ?? 'source unknown'}): Np ${check.density ?? '—'} p/cm³ · Kp ${check.kp ?? '—'} · Bt ${check.imfBtNt ?? '—'} nT · Bz GSM ${check.imfBzGsmNt ?? '—'} nT`,
        );
        if (check.radioStatus) lines.push(`Radio: ${check.radioStatus}`);
        if (check.xrayFlux !== null)
          lines.push(
            `GOES X-ray flux at reported check: ${check.xrayFlux} W/m² (class is side metadata)`,
          );
        if (check.schumannStatus)
          lines.push(`Schumann: ${check.schumannStatus}`);
        if (check.note) lines.push(check.note);
      }
      if (research.predictionSummary) lines.push(research.predictionSummary);
      for (const note of research.modelNotes) lines.push(note);
    }
    if (snapshot.layers?.length) {
      lines.push(
        'Radial layers (schematic — display only, no effect on the model):',
      );
      for (const layer of snapshot.layers)
        lines.push(
          `■ ${layer.label} · ${layer.minKm}–${layer.maxKm} km · ${layer.color}`,
        );
    }
    if (live.g1Window) lines.push(live.g1Window);
    if (live.updatedUtc) lines.push(`Updated ${live.updatedUtc}`);
    if (live.notes) lines.push(live.notes);
    return lines;
  }

  function publishStatus() {
    if (!_enabled || !_snapshot) return;
    const entry = {
      id: 'odin-status',
      position: fromDegrees(_snapshot.axisMeridian, 0, 0),
      title: odinStatusLine(_snapshot),
      details: statusDetails(_snapshot),
      accent: ODIN_COLORS.axis,
      priority: Number.MAX_SAFE_INTEGER,
      interactive: false,
      stateless: true,
      edgeFade: 'keyhole',
      horizonCull: true,
      terrainOcclusion: false,
      gapPx: 15,
      verticalOnly: true,
      placement: 'above',
    };
    overlayHost.setEntries(ODIN_STATUS_SOURCE_ID, [entry], {
      cohortLimit: 1,
      collisionCapacity: 1,
      moving: false,
    });
    overlayHost.setVisible(ODIN_STATUS_SOURCE_ID, true);
  }

  function pointOfPickId(pickId) {
    if (typeof pickId !== 'string' || !pickId.startsWith(PICK_PREFIX))
      return null;
    return _pointById.get(pickId) ?? null;
  }

  function pickedPoint(hit) {
    if (!hit || hit.surface || !_points || hit.set !== _points.id) return null;
    return pointOfPickId(hit.id);
  }

  function publishCard({ user = false } = {}) {
    const point = _selectedId ? _pointById.get(_selectedId) : null;
    if (!_enabled || !point) {
      clearSelection();
      return;
    }
    const { title, details } = describeOdinPoint(point.point, point.kind);
    const card = {
      id: `odin-card:${_selectedId}`,
      selected: true,
      interactive: true,
      title,
      details,
      accent: POINT_STYLE[point.kind].color,
      priority: Number.MAX_SAFE_INTEGER,
      gapPx: 15,
      verticalOnly: true,
      placement: 'above',
      stateless: true,
      horizonCull: true,
      position: fromDegrees(point.point.lon, point.point.lat, 0),
    };
    if (focus?.requestWorldFocus) {
      const pickId = _selectedId;
      card.accessibilityLabel = `Fly to ${title}`;
      card.activate = () => selectAndFocus(pickId);
    }
    _selectedCardId = card.id;
    overlayHost.setEntries(ODIN_CARD_SOURCE_ID, [card], CARD_HOST_OPTIONS);
    overlayHost.setVisible(ODIN_CARD_SOURCE_ID, true);
  }

  function clearSelection() {
    const had = _selectedId || _selectedCardId;
    _selectedId = null;
    _selectedCardId = null;
    if (had) overlayHost.setEntries(ODIN_CARD_SOURCE_ID, [], CARD_HOST_OPTIONS);
  }

  function selectAndFocus(pickId) {
    const point = _pointById.get(pickId);
    if (!_enabled || !point) return false;
    _selectedId = pickId;
    publishCard({ user: true });
    focus?.requestWorldFocus?.({
      kind: 'odin',
      id: pickId,
      label: point.point.name,
      position: fromDegrees(point.point.lon, point.point.lat, 0),
      radiusM: 500000,
    });
    return true;
  }

  function installClickHandler() {
    if (!canSelect() || _clickHandler || !_viewer) return;
    let clicks = null;
    try {
      clicks = input(_viewer) ?? null;
    } catch {
      clicks = null;
    }
    if (!clicks) return;
    _clickHandler = clicks.onClick((click) => {
      if (!_enabled || (pointer && !pointer.isPointerFree())) return;
      if (!isTrackingSelectionGesture(click.gesture)) return;
      const clean = isTrackingClickGesture(click.gesture);
      const top = picking.clickCard?.(click) ?? null;
      if (top?.sourceId === ODIN_CARD_SOURCE_ID) {
        if (top.entryId !== _selectedCardId) return;
        if (clean && focus?.requestWorldFocus && _selectedId)
          selectAndFocus(_selectedId);
        return;
      }
      if (top) return;
      const hit = click.hit;
      const pickId = picking.resolvePickId(hit);
      if (pickId && picking.isOwnedByOtherLayer(ODIN_LAYER_ID, pickId)) return;
      const point = pickedPoint(hit);
      if (point) {
        _selectedId = point.id;
        publishCard({ user: true });
        return;
      }
      if (clean) clearSelection();
    });
  }

  function removeClickHandler() {
    _clickHandler?.();
    _clickHandler = null;
  }

  const layer = {
    id: ODIN_LAYER_ID,
    name: ODIN_LAYER_NAME,
    icon: ODIN_LAYER_ICON,
    source: ODIN_LAYER_SOURCE,
    updateInterval: 300000,

    init(viewer) {
      if (_viewer === viewer) return;
      if (_viewer) throw new Error('Odin layer is already initialized');
      const draw = drawOf(viewer);
      _points = draw.points({
        id: `odin-points:${++instances}`,
        show: false,
      });
      _lines = draw.lines({
        id: `odin-lines:${instances}`,
        show: false,
      });
      _band = draw.shapes({
        id: `odin-band:${instances}`,
        show: false,
      });
      _viewer = viewer;
      _count = 0;
      _lastUpdate = null;
      _lastError = null;
      _enabled = false;
      overlayHost.setVisible(ODIN_OVERLAY_SOURCE_ID, false);
      overlayHost.setVisible(ODIN_STATUS_SOURCE_ID, false);
      console.log('[Data:Odin] Initialized');
    },

    enable(viewer) {
      _enabled = true;
      if (_points) _points.show = true;
      if (_lines) _lines.show = true;
      if (_band) _band.show = true;
      overlayHost.setVisible(ODIN_OVERLAY_SOURCE_ID, true);
      overlayHost.setVisible(ODIN_STATUS_SOURCE_ID, true);
      installClickHandler();
      if (_snapshot) publishStatus();
    },

    disable(viewer) {
      _request?.abort();
      _request = null;
      _enabled = false;
      if (_points) _points.show = false;
      if (_lines) _lines.show = false;
      if (_band) _band.show = false;
      removeClickHandler();
      clearSelection();
      overlayHost.clearSource(ODIN_CARD_SOURCE_ID);
      overlayHost.setVisible(ODIN_CARD_SOURCE_ID, false);
      overlayHost.clearSource(ODIN_OVERLAY_SOURCE_ID);
      overlayHost.setVisible(ODIN_OVERLAY_SOURCE_ID, false);
      overlayHost.clearSource(ODIN_STATUS_SOURCE_ID);
      overlayHost.setVisible(ODIN_STATUS_SOURCE_ID, false);
    },

    async update(viewer) {
      if (!_enabled || !_points) return false;
      _request?.abort();
      const request = new AbortController();
      _request = request;
      try {
        const [snapshot, iss] = await Promise.all([
          source.getSnapshot({ signal: request.signal }),
          fetchIssPosition(fetch, request.signal).catch(() => null),
        ]);
        if (request.signal.aborted || _request !== request || !_enabled)
          return false;
        _snapshot = snapshot;

        const points = [];
        const labels = [];
        const byId = new Map();
        const kinds = [
          ['known', snapshot.knownPoints],
          ['cross', snapshot.crossPoints],
          ['v2', snapshot.v2Nodes],
          ['centre', snapshot.centres],
          ['node', snapshot.odinThor.nodes],
          ['crackTip', snapshot.odinThor.bobsCrackTip],
          ['crackLower', snapshot.odinThor.bobsCrackLower],
          [
            'huggsStar',
            snapshot.odinThor.huggsTriangle
              ? [snapshot.odinThor.huggsTriangle.odessa]
              : [],
          ],
        ];
        for (const [kind, rows] of kinds) {
          rows.forEach((point, index) => {
            const id = `${PICK_PREFIX}${kind}:${index}`;
            points.push(pointItem(point, kind, index));
            labels.push(labelEntry(point, kind, index));
            byId.set(id, { id, point, kind });
          });
        }
        for (const [ci, cell] of (
          snapshot.movingSensors?.flags ?? []
        ).entries())
          points.push({
            id: `odin-moving-cell:${ci}`,
            pos: fromDegrees(cell.lon, cell.lat, 0),
            pixelSize: Math.min(18, 6 + Math.sqrt(cell.count ?? 1) * 1.5),
            color: hexColor(ODIN_COLORS.movingSensor, 0.8),
            outlineColor: hexColor('#ffffff', 0.9),
            outlineWidth: 1,
            meta: { layerId: ODIN_LAYER_ID, kind: 'moving-cell', index: ci },
          });
        const bodies = solarSystemBodies(new Date());
        const flare = flareImpact(snapshot);
        for (const [bi, body] of bodies.entries()) {
          const alt =
            body.displayAltitudeM ?? schematicAltitudeM(body.distanceAu);
          points.push({
            id: `odin-body:${body.name}`,
            pos: fromDegrees(body.lon, body.lat, alt),
            pixelSize: body.pixelSize,
            color: hexColor(body.color, 0.95),
            outlineColor: hexColor('#000000', 0.85),
            outlineWidth: 1,
            meta: { layerId: ODIN_LAYER_ID, kind: body.kind, index: bi },
          });
          labels.push({
            id: `odin-body:${body.name}`,
            position: fromDegrees(body.lon, body.lat, alt),
            variant: 'label',
            title:
              // i18n-ignore: proper name (Sun), flare class, scale note
              body.kind === 'sun'
                ? flare.active
                  ? `☀ Sun · ${flare.flareClass} flare · ${body.scaleNote}`
                  : `☀ Sun · ${body.scaleNote}`
                : body.name,
            accent: body.color,
            priority: body.kind === 'sun' ? 5000 : 1500,
            collisionGroup: 'ambient-label',
            paintLane: 'ambient-label',
            interactive: false,
            edgeFade: 'keyhole',
            horizonCull: false,
            terrainOcclusion: false,
            gapPx: 15,
            verticalOnly: true,
            placement: 'above',
          });
        }
        if (iss) {
          const alt = Math.round(iss.altitudeKm * 1000);
          points.push({
            id: 'odin-body:ISS',
            pos: fromDegrees(iss.lon, iss.lat, alt),
            pixelSize: iss.pixelSize,
            color: hexColor(iss.color, 0.95),
            outlineColor: hexColor('#ffffff', 0.9),
            outlineWidth: 1,
            meta: {
              layerId: ODIN_LAYER_ID,
              kind: iss.kind,
              index: bodies.length,
            },
          });
          labels.push({
            id: 'odin-body:ISS',
            position: fromDegrees(iss.lon, iss.lat, alt),
            variant: 'label',
            // i18n-ignore: proper name (ISS) plus altitude, not translated
            title: `ISS · ${Math.round(iss.altitudeKm)} km`,
            accent: iss.color,
            priority: 2500,
            collisionGroup: 'ambient-label',
            paintLane: 'ambient-label',
            interactive: false,
            edgeFade: 'keyhole',
            horizonCull: false,
            terrainOcclusion: false,
            gapPx: 15,
            verticalOnly: true,
            placement: 'above',
          });
        }
        for (const belt of solarSystemBelts(new Date())) {
          belt.points.forEach((p, pi) => {
            points.push({
              id: `odin-belt:${belt.kind}:${pi}`,
              pos: fromDegrees(p.lon, p.lat, schematicAltitudeM(p.distanceAu)),
              pixelSize: belt.pixelSize,
              color: hexColor(belt.color, 0.55),
              outlineColor: hexColor('#000000', 0.6),
              outlineWidth: 1,
              meta: { layerId: ODIN_LAYER_ID, kind: belt.kind, index: pi },
            });
          });
          const lp = belt.points[0];
          labels.push({
            id: `odin-belt:${belt.kind}`,
            position: fromDegrees(
              lp.lon,
              lp.lat,
              schematicAltitudeM(lp.distanceAu),
            ),
            variant: 'label',
            title: belt.name,
            accent: belt.color,
            priority: 1200,
            collisionGroup: 'ambient-label',
            paintLane: 'ambient-label',
            interactive: false,
            edgeFade: 'keyhole',
            horizonCull: false,
            terrainOcclusion: false,
            gapPx: 12,
            verticalOnly: true,
            placement: 'above',
          });
        }
        const sun = bodies[0];
        _points.set(points);
        _lines.set([
          {
            id: 'odin-sun-beam',
            positions: [
              fromDegrees(
                sun.lon,
                sun.lat,
                sun.displayAltitudeM ?? schematicAltitudeM(sun.distanceAu),
              ),
              fromDegrees(sun.lon, sun.lat, 0),
            ],
            widthPx: flare.active ? 5 : 2,
            mode: '3d',
            style: {
              kind: 'solid',
              color: hexColor('#ffe600', flare.active ? 0.95 : 0.4),
            },
          },
          axisLineItem(snapshot.axisMeridian),
          ...(snapshot.odinThor.bobsCrackTip.length > 1
            ? [{
                id: 'odin-bobs-crack-tip',
                positions: snapshot.odinThor.bobsCrackTip.map((point) =>
                  fromDegrees(point.lon, point.lat, 0),
                ),
                widthPx: 3,
                mode: 'draped',
                style: { kind: 'solid', color: hexColor('#ffffff', 0.95) },
              }]
            : []),
          ...(snapshot.odinThor.bobsCrackLower.length > 1
            ? [{
                id: 'odin-bobs-crack-lower',
                positions: snapshot.odinThor.bobsCrackLower.map((point) =>
                  fromDegrees(point.lon, point.lat, 0),
                ),
                widthPx: 3,
                mode: 'draped',
                style: { kind: 'solid', color: hexColor('#ff00ff', 0.95) },
              }]
            : []),
          ...(snapshot.odinThor.huggsTriangle
            ? [{
                id: 'odin-huggs-triangle',
                positions: [
                  ...snapshot.odinThor.huggsTriangle.vertices.map((point) =>
                    fromDegrees(point.lon, point.lat, 0),
                  ),
                  fromDegrees(
                    snapshot.odinThor.huggsTriangle.vertices[0].lon,
                    snapshot.odinThor.huggsTriangle.vertices[0].lat,
                    0,
                  ),
                ],
                widthPx: 3,
                mode: 'draped',
                style: { kind: 'solid', color: hexColor('#f0e000', 0.95) },
              }]
            : []),
          ...snapshot.layers.map(layerRingItem),
          ...(snapshot.zones ?? []).flatMap((zone, zoneIndex) =>
            zone.polygons.map((_, ringIndex) =>
              zoneOutlineItem(zone, zoneIndex, ringIndex),
            ),
          ),
          ...(snapshot.autoImf?.entries ?? [])
            .filter((entry) => !entry.outcome)
            .flatMap((entry, ei) =>
              entry.flagged.map((flag, fi) => flagRingItem(flag, ei, fi)),
            ),
        ]);
        _band.set([
          corridorBandItem(
            snapshot.directCorridor.lonMin,
            snapshot.directCorridor.lonMax,
          ),
        ]);
        for (const entry of snapshot.autoImf?.entries ?? [])
          if (!entry.outcome)
            for (const flag of entry.flagged)
              labels.push({
                id: `odin-auto-imf-flag:${flag.zone}`,
                position: fromDegrees(flag.lon, flag.lat, 0),
                variant: 'label',
                title: `◎ ${flag.zone} ${flag.releaseMode} M${entry.magnitudeFloor ?? '?'}+`,
                accent: ODIN_COLORS.autoImf,
                priority: 4000,
                collisionGroup: 'ambient-label',
                paintLane: 'ambient-label',
                interactive: false,
                edgeFade: 'keyhole',
                horizonCull: true,
                terrainOcclusion: false,
                gapPx: 15,
                verticalOnly: true,
                placement: 'above',
              });
        if (snapshot.odinThor.huggsTriangle) {
          const [a, b, c] = snapshot.odinThor.huggsTriangle.vertices;
          const centre = fromDegrees(
            (a.lon + b.lon + c.lon) / 3,
            (a.lat + b.lat + c.lat) / 3,
            0,
          );
          labels.push({
            id: 'odin-huggs-triangle-label',
            position: centre,
            variant: 'label',
            title: 'Huggs Triangle\nCreated Christmas 2026',
            accent: '#f0e000',
            priority: 4900,
            collisionGroup: 'ambient-label',
            paintLane: 'ambient-label',
            interactive: false,
            edgeFade: 'keyhole',
            horizonCull: true,
            terrainOcclusion: false,
            gapPx: 15,
            verticalOnly: true,
            placement: 'above',
          });
        }
        _pointById = byId;
        if (_selectedId) publishCard();
        overlayHost.setEntries(
          ODIN_OVERLAY_SOURCE_ID,
          labels,
          LABEL_HOST_OPTIONS,
        );
        publishStatus();
        _count = points.length;
        _lastUpdate = Date.now();
        _lastError = null;
        console.log(
          `[Data:Odin] Updated: ${_count} points (${snapshot.live.status})`,
        );
        return true;
      } catch (e) {
        if (request.signal.aborted || _request !== request || !_enabled)
          return false;
        console.warn('[Data:Odin] Fetch error:', e);
        _lastError = e?.message || msg('Odin source unavailable');
        return false;
      } finally {
        if (_request === request) _request = null;
      }
    },

    destroy(viewer = _viewer) {
      _request?.abort();
      _request = null;
      removeClickHandler();
      clearSelection();
      _viewer = null;
      _enabled = false;
      _snapshot = null;
      overlayHost.clearSource(ODIN_CARD_SOURCE_ID);
      overlayHost.setVisible(ODIN_CARD_SOURCE_ID, false);
      overlayHost.clearSource(ODIN_OVERLAY_SOURCE_ID);
      overlayHost.setVisible(ODIN_OVERLAY_SOURCE_ID, false);
      overlayHost.clearSource(ODIN_STATUS_SOURCE_ID);
      overlayHost.setVisible(ODIN_STATUS_SOURCE_ID, false);
      _points?.dispose();
      _lines?.dispose();
      _band?.dispose();
      _points = null;
      _lines = null;
      _band = null;
      _pointById = new Map();
      _count = 0;
      _lastUpdate = null;
      _lastError = null;
    },

    getStats() {
      return {
        count: _count,
        lastUpdate: _lastUpdate,
        error: _lastError,
      };
    },
  };
  return layer;
}
