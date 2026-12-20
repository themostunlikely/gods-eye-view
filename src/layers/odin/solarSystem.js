/**
 * Solar-system visual layer (record-only, no model rule).
 * Approximate Keplerian elements: JPL "Keplerian Elements for
 * Approximate Positions of the Major Planets" (Standish), Table 1,
 * valid 1800-2050. Moon: low-precision geocentric formula (Meeus).
 * Asteroids: J2000 osculating elements (MPC, rounded). Belts: schematic
 * asteroid (2.2-3.2 AU) and Kuiper (39-48 AU) rings. Positions are
 * geocentric directions; altitude is schematic log-distance so bodies
 * are visible around the globe, NOT to scale. ISS: live position from wheretheiss.at
 * (free, no key), shown at real altitude. Free/public data only.
 */
const D2R = Math.PI / 180;
// a[AU], e, I[deg], L[deg], ϖ[deg], Ω[deg] + rates/century
const PLANETS = [
  [
    'Mercury',
    '#ffffff',
    0.38709927,
    0.20563593,
    7.00497902,
    252.2503235,
    77.45779628,
    48.33076593,
    0.00000037,
    0.00001906,
    -0.00594749,
    149472.67411175,
    0.16047689,
    -0.12534081,
  ],
  [
    'Venus',
    '#ffe600',
    0.72333566,
    0.00677672,
    3.39467605,
    181.9790995,
    131.60246718,
    76.67984255,
    0.0000039,
    -0.00004107,
    -0.0007889,
    58517.81538729,
    0.00268329,
    -0.27769418,
  ],
  [
    'Earth',
    '#00e5ff',
    1.00000261,
    0.01671123,
    -0.00001531,
    100.46457166,
    102.93768193,
    0,
    0.00000562,
    -0.00004392,
    -0.01294668,
    35999.37244981,
    0.32327364,
    0,
  ],
  [
    'Mars',
    '#ff00ff',
    1.52371034,
    0.0933941,
    1.84969142,
    -4.55343205,
    -23.94362959,
    49.55953891,
    0.00001847,
    0.00007882,
    -0.00813131,
    19140.30268499,
    0.44441088,
    -0.29257343,
  ],
  [
    'Jupiter',
    '#ffe600',
    5.202887,
    0.04838624,
    1.30439695,
    34.39644051,
    14.72847983,
    100.47390909,
    -0.00011607,
    -0.00013253,
    -0.00183714,
    3034.74612775,
    0.21252668,
    0.20469106,
  ],
  [
    'Saturn',
    '#ffffff',
    9.53667594,
    0.05386179,
    2.48599187,
    49.95424423,
    92.59887831,
    113.66242448,
    -0.0012506,
    -0.00050991,
    0.00193609,
    1222.49362201,
    -0.41897216,
    -0.28867794,
  ],
  [
    'Uranus',
    '#00e5ff',
    19.18916464,
    0.04725744,
    0.77263783,
    313.23810451,
    170.9542763,
    74.01692503,
    -0.00196176,
    -0.00004397,
    -0.00242939,
    428.48202785,
    0.40805281,
    0.04240589,
  ],
  [
    'Neptune',
    '#00e5ff',
    30.06992276,
    0.00859048,
    1.77004347,
    -55.12002969,
    44.96476227,
    131.78422574,
    0.00026291,
    0.00005105,
    0.00035372,
    218.45945325,
    -0.32241464,
    -0.00508664,
  ],
];
// name, a, e, I, Ω, ω, M0(J2000), n[deg/day]
const ASTEROIDS = [
  ['Ceres', 2.765, 0.076, 10.59, 80.31, 73.6, 77.4, 0.214],
  ['Vesta', 2.362, 0.089, 7.14, 103.85, 151.2, 20.9, 0.271],
  ['Pallas', 2.773, 0.231, 34.84, 173.1, 310.2, 35.8, 0.213],
  ['Hygiea', 3.142, 0.112, 3.84, 283.2, 312.4, 238.1, 0.177],
  ['Eros', 1.458, 0.223, 10.83, 304.32, 178.82, 178.2, 0.56],
  ['Apophis', 0.922, 0.191, 3.34, 204.45, 126.4, 220.5, 1.112],
];
const norm360 = (x) => ((x % 360) + 360) % 360;
function kepler(Mdeg, e) {
  let M = norm360(Mdeg) * D2R;
  if (M > Math.PI) M -= 2 * Math.PI;
  let E = M + e * Math.sin(M);
  for (let i = 0; i < 8; i++)
    E -= (E - e * Math.sin(E) - M) / (1 - e * Math.cos(E));
  return E;
}
function heliocentric([, , a, e, I, L, wbar, Om, da, de, dI, dL, dw, dOm], T) {
  const A = a + da * T,
    Ecc = e + de * T,
    Inc = (I + dI * T) * D2R;
  const Lng = L + dL * T,
    Wbar = wbar + dw * T,
    Node = (Om + dOm * T) * D2R;
  const omega = (Wbar - (Om + dOm * T)) * D2R;
  const E = kepler(Lng - Wbar, Ecc);
  const xp = A * (Math.cos(E) - Ecc),
    yp = A * Math.sqrt(1 - Ecc * Ecc) * Math.sin(E);
  const cw = Math.cos(omega),
    sw = Math.sin(omega),
    cO = Math.cos(Node),
    sO = Math.sin(Node),
    ci = Math.cos(Inc),
    si = Math.sin(Inc);
  return [
    (cw * cO - sw * sO * ci) * xp + (-sw * cO - cw * sO * ci) * yp,
    (cw * sO + sw * cO * ci) * xp + (-sw * sO + cw * cO * ci) * yp,
    sw * si * xp + cw * si * yp,
  ];
}
function asteroidHelio([, a, e, I, Om, w, M0, n], days) {
  const E = kepler(M0 + n * days, e);
  const xp = a * (Math.cos(E) - e),
    yp = a * Math.sqrt(1 - e * e) * Math.sin(E);
  const cw = Math.cos(w * D2R),
    sw = Math.sin(w * D2R),
    cO = Math.cos(Om * D2R),
    sO = Math.sin(Om * D2R),
    ci = Math.cos(I * D2R),
    si = Math.sin(I * D2R);
  return [
    (cw * cO - sw * sO * ci) * xp + (-sw * cO - cw * sO * ci) * yp,
    (cw * sO + sw * cO * ci) * xp + (-sw * sO + cw * cO * ci) * yp,
    sw * si * xp + cw * si * yp,
  ];
}
/** Geocentric ecliptic vector -> lon/lat (equatorial, rotating Earth) + AU. */
export function directionOf(vec, date) {
  const [x, y, z] = vec,
    r = Math.hypot(x, y, z);
  const eps = 23.439 * D2R;
  const ye = y * Math.cos(eps) - z * Math.sin(eps),
    ze = y * Math.sin(eps) + z * Math.cos(eps);
  const ra = Math.atan2(ye, x) / D2R,
    dec = Math.asin(ze / r) / D2R;
  const jd = date.getTime() / 86400000 + 2440587.5;
  const gmst = norm360(280.46061837 + 360.98564736629 * (jd - 2451545));
  return { lon: norm360(ra - gmst + 180) - 180, lat: dec, distanceAu: r };
}
export const schematicAltitudeM = (au) =>
  Math.round(400000 + 3500000 * Math.log10(1 + Math.max(au, 0.002) * 20));
/**
 * Sun display override (schematic, NOT to scale): drawn bigger and
 * further out than the 1 AU log-distance altitude so it reads as the
 * Sun, not another planet dot. Scale context: coronal holes and large
 * sunspot groups can be Earth-size or much larger.
 */
export const SUN_DISPLAY_PIXEL_SIZE = 72;
export const SUN_DISPLAY_ALTITUDE_M = 8000000;
export const SUN_SCALE_NOTE = 'coronal holes \u2265 Earth-size';
/** All bodies at date: Sun, Moon, planets (geocentric), asteroids. */
export function solarSystemBodies(date = new Date()) {
  const jd = date.getTime() / 86400000 + 2440587.5,
    T = (jd - 2451545) / 36525;
  const earth = heliocentric(PLANETS[2], T),
    bodies = [];
  const sunDir = directionOf(
    earth.map((v) => -v),
    date,
  );
  bodies.push({
    name: 'Sun',
    kind: 'sun',
    color: '#ffe600',
    pixelSize: SUN_DISPLAY_PIXEL_SIZE,
    displayAltitudeM: SUN_DISPLAY_ALTITUDE_M,
    scaleNote: SUN_SCALE_NOTE,
    ...sunDir,
  });
  // Moon (Meeus low precision, geocentric ecliptic lon/lat)
  const d = jd - 2451545,
    Lm = norm360(218.316 + 13.176396 * d),
    Mm = (134.963 + 13.064993 * d) * D2R,
    F = (93.272 + 13.22935 * d) * D2R;
  const mlon = (Lm + 6.289 * Math.sin(Mm)) * D2R,
    mlat = 5.128 * Math.sin(F) * D2R,
    mdist = 0.00257;
  bodies.push({
    name: 'Moon',
    kind: 'moon',
    color: '#ffffff',
    pixelSize: 18,
    ...directionOf(
      [
        mdist * Math.cos(mlat) * Math.cos(mlon),
        mdist * Math.cos(mlat) * Math.sin(mlon),
        mdist * Math.sin(mlat),
      ],
      date,
    ),
  });
  for (const p of PLANETS) {
    if (p[0] === 'Earth') continue;
    const h = heliocentric(p, T);
    bodies.push({
      name: p[0],
      kind: 'planet',
      color: p[1],
      pixelSize: 14,
      ...directionOf(
        h.map((v, i) => v - earth[i]),
        date,
      ),
    });
  }
  for (const a of ASTEROIDS) {
    const h = asteroidHelio(a, d);
    bodies.push({
      name: a[0],
      kind: 'asteroid',
      color: '#ffffff',
      pixelSize: 8,
      ...directionOf(
        h.map((v, i) => v - earth[i]),
        date,
      ),
    });
  }
  return bodies;
}
/**
 * Belt rings (visual only): main asteroid belt between Mars and Jupiter
 * (~2.2-3.2 AU) and Kuiper belt beyond Neptune (~30-50 AU, classical
 * ring drawn 39-48 AU). Schematic heliocentric rings in the ecliptic
 * plane, shown as geocentric directions like the bodies — a ring of
 * dots around the Sun, NOT individual tracked objects.
 */
const BELTS = [
  {
    name: 'Asteroid Belt',
    kind: 'asteroid-belt',
    color: '#ffffff',
    innerAu: 2.2,
    outerAu: 3.2,
    pixelSize: 3,
  },
  {
    name: 'Kuiper Belt',
    kind: 'kuiper-belt',
    color: '#00e5ff',
    innerAu: 39,
    outerAu: 48,
    pixelSize: 3,
  },
];
export function solarSystemBelts(date = new Date()) {
  const jd = date.getTime() / 86400000 + 2440587.5,
    T = (jd - 2451545) / 36525;
  const earth = heliocentric(PLANETS[2], T);
  return BELTS.map((belt) => {
    const points = [];
    for (let i = 0; i < 72; i++) {
      const ring = i % 3;
      const r = belt.innerAu + ((belt.outerAu - belt.innerAu) * ring) / 2;
      const a = (Math.floor(i / 3) * 15 + ring * 5) * D2R;
      const h = [r * Math.cos(a), r * Math.sin(a), 0];
      points.push(
        directionOf(
          h.map((v, k) => v - earth[k]),
          date,
        ),
      );
    }
    return { ...belt, points };
  });
}
/** Flare impact visual state from snapshot live/shock (record-only). */
export function flareImpact(snapshot) {
  const cls =
    snapshot?.live?.fluxClass ?? snapshot?.shock?.flarePeakClass ?? null;
  const active = typeof cls === 'string' && /^[MX]/.test(cls);
  return {
    active,
    flareClass: cls,
    note: active
      ? `${cls} flare — sunward side lit (visual only)`
      : 'No M/X flare in snapshot',
  };
}

/** ISS live position (visual only). Free/public, no key: wheretheiss.at. */
export const ISS_API_URL = 'https://api.wheretheiss.at/v1/satellites/25544';
export function parseIssPosition(json) {
  const lat = Number(json?.latitude),
    lon = Number(json?.longitude),
    altitudeKm = Number(json?.altitude),
    velocityKmh = Number(json?.velocity),
    timestamp = Number(json?.timestamp);
  if (
    !Number.isFinite(lat) ||
    Math.abs(lat) > 90 ||
    !Number.isFinite(lon) ||
    Math.abs(lon) > 180 ||
    !Number.isFinite(altitudeKm) ||
    altitudeKm <= 0
  )
    return null;
  return {
    name: 'ISS',
    kind: 'iss',
    color: '#ff00ff',
    pixelSize: 12,
    lat,
    lon,
    altitudeKm,
    velocityKmh: Number.isFinite(velocityKmh) ? velocityKmh : null,
    timestamp: Number.isFinite(timestamp) ? timestamp : null,
  };
}
export async function fetchIssPosition(fetchImpl = fetch, signal) {
  const res = await fetchImpl(ISS_API_URL, { signal });
  if (!res.ok) return null;
  return parseIssPosition(await res.json());
}
