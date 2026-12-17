#!/usr/bin/env node
/**
 * update-odin-data.mjs — refresh the live section of public/data/odin.json.
 *
 *   node tools/update-odin-data.mjs
 *
 * Fetches the current numbers from NOAA SWPC (public, no sign-in):
 *   - NOAA real-time solar-wind plasma (proton density, speed, temperature)
 *   - Planetary Kp index (magnetic field level)
 *   - GOES X-ray flux, last 6 hours (flare class)
 *   - NOAA SWPC real-time solar-wind plasma and magnetic field (multi-spacecraft active/source metadata)
 *
 * This collector records observations only. It applies no proton-density
 * threshold, charging verdict, lag formula, or inferred trigger threshold.
 * If a source fails, the last good value is retained with a gap note; the
 * UI must show that value as stale until freshness validation is completed.
 * The fixed grid (12 known, 20 cross, 4 v2 nodes) is never
 * touched. Run it on a schedule or by hand; the globe re-reads the file
 * on its own 5-minute refresh.
 */
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const DATA_PATH = fileURLToPath(
  new URL('../public/data/odin.json', import.meta.url),
);
const FETCH_TIMEOUT_MS = 20000;
const STALE_AFTER_MINUTES = 30; // provisional, Jason can retune
const ageMinutes = (observedUtc, fetchedUtc) => {
  const age = (Date.parse(fetchedUtc) - Date.parse(observedUtc)) / 60000;
  return Number.isFinite(age) ? Math.round(age * 10) / 10 : null;
};
const isNumericValue = (value) =>
  value !== null && value !== undefined && value !== '' &&
  Number.isFinite(Number(value));

const fetchJson = async (url) => {
  const response = await fetch(url, {
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.json();
};

function latestWind(rows) {
  if (!Array.isArray(rows)) return null;
  const valid = rows.filter((row) =>
    row && typeof row.time_tag === 'string' &&
    isNumericValue(row.proton_density) &&
    isNumericValue(row.proton_speed)
  );
  const active = valid.filter((row) => row.active === true);
  // RTSW feeds are newest-first: sort ascending so at(-1) is latest and
  // slice(-60) is the last hour in chronological order (P0 fix 2026-12-15).
  const pool = (active.length ? active : valid)
    .slice()
    .sort((a, b) => a.time_tag.localeCompare(b.time_tag));
  const last = pool.at(-1);
  if (!last) return null;
  return {
    density: Number(last.proton_density),
    speed: Number(last.proton_speed),
    temperature: isNumericValue(last.proton_temperature)
      ? Number(last.proton_temperature) : null,
    timeTag: last.time_tag,
    source: last.source ?? null,
    active: last.active === true,
    series: pool.slice(-60).map((row) => ({
      time_tag: row.time_tag,
      proton_density: Number(row.proton_density),
      proton_speed: Number(row.proton_speed),
      proton_temperature: isNumericValue(row.proton_temperature)
        ? Number(row.proton_temperature) : null,
      source: row.source ?? null,
      active: row.active === true,
    })),
  };
}

function latestKp(rows) {
  if (!Array.isArray(rows)) return null;
  const sorted = rows.filter((r)=>r && typeof r.time_tag==='string').slice().sort((a,b)=>a.time_tag.localeCompare(b.time_tag));
  const last = sorted.at(-1) ?? rows.at(-1);
  if (!last || !isNumericValue(last.kp_index)) return null;
  return {
    kp: Number(last.kp_index),
    estimated: isNumericValue(last.estimated_kp)
      ? Number(last.estimated_kp)
      : null,
    timeTag: last.time_tag ?? null,
  };
}

function latestGoesFlux(rows) {
  if (!Array.isArray(rows)) return null;
  const band = rows.filter(
    (row) => row?.energy === '0.1-0.8nm' && isNumericValue(row.flux),
  );
  const last = band.slice().sort((a,b)=>String(a.time_tag).localeCompare(String(b.time_tag))).at(-1);
  if (!last) return null;
  return { flux: Number(last.flux), timeTag: last.time_tag ?? null };
}

function latestMag(rows) {
  if (!Array.isArray(rows)) return null;
  const valid = rows.filter((row) =>
    row && typeof row.time_tag === 'string' &&
    isNumericValue(row.bt) &&
    isNumericValue(row.bz_gsm)
  );
  const active = valid.filter((row) => row.active === true);
  // RTSW feeds are newest-first: sort ascending so at(-1) is latest and
  // slice(-60) is the last hour in chronological order (P0 fix 2026-12-15).
  const pool = (active.length ? active : valid)
    .slice()
    .sort((a, b) => a.time_tag.localeCompare(b.time_tag));
  const last = pool.at(-1);
  if (!last) return null;
  return {
    bt: Number(last.bt),
    bz: Number(last.bz_gsm),
    bx: isNumericValue(last.bx_gsm) ? Number(last.bx_gsm) : null,
    by: isNumericValue(last.by_gsm) ? Number(last.by_gsm) : null,
    timeTag: last.time_tag,
    source: last.source ?? null,
    active: last.active === true,
    series: pool.slice(-60).map((row) => ({
      time_tag: row.time_tag,
      bt: Number(row.bt),
      bz_gsm: Number(row.bz_gsm),
      bx_gsm: isNumericValue(row.bx_gsm) ? Number(row.bx_gsm) : null,
      by_gsm: isNumericValue(row.by_gsm) ? Number(row.by_gsm) : null,
      source: row.source ?? null,
      active: row.active === true,
    })),
  };
}

function fluxClass(flux) {
  if (!Number.isFinite(flux) || flux <= 0) return null;
  const mantissa = flux / 10 ** Math.floor(Math.log10(flux));
  const band = flux < 1e-7 ? 'A' : flux < 1e-6 ? 'B' : flux < 1e-5 ? 'C' : flux < 1e-4 ? 'M' : 'X';
  return `${band}${mantissa.toFixed(1)}`;
}

async function main() {
  const data = JSON.parse(await readFile(DATA_PATH, 'utf8'));
  const gaps = [];
  const now = new Date().toISOString();

  try {
    const wind = latestWind(
      await fetchJson('https://services.swpc.noaa.gov/json/rtsw/rtsw_wind_1m.json'),
    );
    if (wind) {
      data.live.density = wind.density;
      data.live.speed_kms = wind.speed;
      data.live.temperature_k = wind.temperature;
      data.live.density_observed_utc = wind.timeTag;
      data.live.wind_source = wind.source;
      data.live.wind_active = wind.active;
      data.live.wind_series = wind.series;
      data.live.wind_age_minutes = ageMinutes(wind.timeTag, now);
      data.live.wind_source_status =
        data.live.wind_age_minutes !== null && data.live.wind_age_minutes > STALE_AFTER_MINUTES ? 'stale' : 'ok';
    } else {
      data.live.wind_source_status = 'parse_failed';
      gaps.push('NOAA RTSW plasma feed parse failed; prior values retained');
    }
  } catch (error) {
    data.live.wind_source_status = 'unavailable';
    gaps.push(`NOAA RTSW plasma feed unavailable (${error.message}); prior values retained`);
  }

  try {
    const kp = latestKp(
      await fetchJson(
        'https://services.swpc.noaa.gov/json/planetary_k_index_1m.json',
      ),
    );
    if (kp) {
      data.live.kp = kp.kp;
      data.live.kp_estimated = kp.estimated;
      data.live.kp_observed_utc = kp.timeTag;
    } else {
      gaps.push('Kp parse failed; kept last Kp');
    }
  } catch (error) {
    gaps.push(`Kp unavailable (${error.message}); kept last Kp`);
  }

  try {
    const goes = latestGoesFlux(
      await fetchJson(
        'https://services.swpc.noaa.gov/json/goes/primary/xrays-6-hour.json',
      ),
    );
    if (goes) {
      data.live.flux = goes.flux;
      data.live.flux_class = fluxClass(goes.flux);
      data.live.flux_observed_utc = goes.timeTag;
    } else {
      gaps.push('GOES flux parse failed; kept last flux');
    }
  } catch (error) {
    gaps.push(`GOES flux unavailable (${error.message}); kept last flux`);
  }

  try {
    const mag = latestMag(
      await fetchJson('https://services.swpc.noaa.gov/json/rtsw/rtsw_mag_1m.json'),
    );
    if (mag) {
      data.live.imf_bt_nt = mag.bt;
      data.live.imf_bx_gsm_nt = mag.bx;
      data.live.imf_by_gsm_nt = mag.by;
      data.live.imf_bz_nt = mag.bz;
      data.live.imf_source = mag.source;
      data.live.imf_active = mag.active;
      data.live.imf_observed_utc = mag.timeTag;
      data.live.imf_series = mag.series;
      data.live.imf_age_minutes = ageMinutes(mag.timeTag, now);
      data.live.imf_source_status =
        data.live.imf_age_minutes !== null && data.live.imf_age_minutes > STALE_AFTER_MINUTES ? 'stale' : 'ok';
    } else {
      data.live.imf_source_status = 'parse_failed';
      gaps.push('IMF magnetometer feed parse failed; previous IMF values retained');
    }
  } catch (error) {
    data.live.imf_source_status = 'unavailable';
    gaps.push(`IMF magnetometer feed unavailable (${error.message}); previous IMF values retained`);
  }

  // Observation-only state. Missing/stale source values are not interpreted
  // as "no trigger", "dissipating", or "nothing charging".
  data.live.status = 'RECORDING';
  delete data.live.g1_window; // legacy verdict text, never carried forward
  data.live.lag_minutes = null;
  // updated_utc is the fetch/write time, NOT a measurement time; the
  // per-source *_observed_utc fields carry measurement times.
  data.live.updated_utc = now;
  data.live.fetched_utc = now;
  data.live.notes = gaps.length > 0
    ? gaps.join(' ')
    : 'Raw observations only. No density threshold, charging verdict, or trigger threshold applied.';

  await writeFile(DATA_PATH, `${JSON.stringify(data, null, 2)}\n`, 'utf8');
  console.log(
    `Odin live updated ${now}: Np ${data.live.density}, speed ${data.live.speed_kms} km/s, ` +
      `flux ${data.live.flux_class}, Kp ${data.live.kp}, status ${data.live.status}` +
      (gaps.length > 0 ? ` (gaps: ${gaps.join(' ')})` : ''),
  );
}

main().catch((error) => {
  console.error(`update-odin-data failed: ${error.message}`);
  process.exit(1);
});
