#!/usr/bin/env node
/**
 * Zero-dependency dataset verification script for public/js/data.js.
 * Validates fare uniqueness, price bounds, monotonic PAYG caps,
 * season fares, ROUTE_META boundaries, and FARES_META counts.
 *
 * Usage: node scripts/verify-fares.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as defaultData from '../public/js/data.js';
import { priceCrossLondonPath as defaultPriceCrossLondonPath } from '../public/js/pathfinder.js';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const REQUIRED_NR_MIXED_KEYS = ['1', '1/2', '2', '2/3', '3', '3/4', '4', '4/5', '5', '5/6', '6', '6/7'];
const WEEKLY_CAP_5X_TOLERANCE = 0.25;

/**
 * Known zonal / tariff PAYG cap plateaus where consecutive corridor stations
 * share the same cap (verified against National Rail / TfL PAYG cap tables).
 * Key format: `${route}:${prevStation}->${nextStation}:${capField}`
 */
export const ALLOWED_CAP_PLATEAUS = new Set([
  // Bushey (order 3) shares the Zone 6 £16.30 off-peak daily cap with Harrow & Wealdstone (order 2)
  'WCML:Harrow & Wealdstone->Bushey:paygDailyOffPeakCap',
  // Finsbury Park (order 2) sits in Zone 2 and shares the Zone 1-2 cap with order-1 London termini
  'ECML:London King\'s Cross->Finsbury Park:paygDailyPeakCap',
  'ECML:London King\'s Cross->Finsbury Park:paygDailyOffPeakCap',
  'ECML:London King\'s Cross->Finsbury Park:paygWeeklyCap',
  'ECML:London St Pancras->Finsbury Park:paygDailyPeakCap',
  'ECML:London St Pancras->Finsbury Park:paygDailyOffPeakCap',
  'ECML:London St Pancras->Finsbury Park:paygWeeklyCap',
  'ECML:London Moorgate->Finsbury Park:paygDailyPeakCap',
  'ECML:London Moorgate->Finsbury Park:paygDailyOffPeakCap',
  'ECML:London Moorgate->Finsbury Park:paygWeeklyCap',
  // Welwyn Garden City & Welwyn North share Hatfield's £24.20 off-peak daily cap
  'ECML:Hatfield->Welwyn Garden City:paygDailyOffPeakCap',
  'ECML:Welwyn Garden City->Welwyn North:paygDailyOffPeakCap',
  // Luton Airport Parkway, Luton, and Leagrave share Harpenden's £29.20 off-peak daily cap
  'MML:Harpenden->Luton Airport Parkway:paygDailyOffPeakCap',
  'MML:Luton Airport Parkway->Luton:paygDailyOffPeakCap',
  // Luton & Leagrave share identical National Rail PAYG caps (£48.50 / £29.20 / £172.50)
  'MML:Luton->Leagrave:paygDailyPeakCap',
  'MML:Luton->Leagrave:paygDailyOffPeakCap',
  'MML:Luton->Leagrave:paygWeeklyCap',
  // SWR Zone 6 stations (Kingston->Teddington->Fulwell->Hampton and Surbiton->Thames Ditton->Hampton Court) share TfL Zone 6 caps
  'SHP:Kingston->Teddington:paygDailyPeakCap',
  'SHP:Kingston->Teddington:paygDailyOffPeakCap',
  'SHP:Kingston->Teddington:paygWeeklyCap',
  'SHP:Teddington->Fulwell:paygDailyPeakCap',
  'SHP:Teddington->Fulwell:paygDailyOffPeakCap',
  'SHP:Teddington->Fulwell:paygWeeklyCap',
  'SHP:Fulwell->Hampton:paygDailyPeakCap',
  'SHP:Fulwell->Hampton:paygDailyOffPeakCap',
  'SHP:Fulwell->Hampton:paygWeeklyCap',
  'SHP:Upper Halliford->Shepperton:paygDailyOffPeakCap',
  'HMC:Surbiton->Thames Ditton:paygDailyPeakCap',
  'HMC:Surbiton->Thames Ditton:paygDailyOffPeakCap',
  'HMC:Surbiton->Thames Ditton:paygWeeklyCap',
  'HMC:Thames Ditton->Hampton Court:paygDailyPeakCap',
  'HMC:Thames Ditton->Hampton Court:paygDailyOffPeakCap',
  'HMC:Thames Ditton->Hampton Court:paygWeeklyCap',
]);

function checkFareRows(faresDb, stationByName, errors) {
  const seenTuples = new Map();
  for (const fare of faresDb) {
    const label = `FARES_DB#${fare.id} (${fare.route}: ${fare.origin} -> ${fare.destination}, "${fare.ticketType}", ${fare.operator}, ${fare.travelWindow})`;

    if (!stationByName.has(fare.origin)) {
      errors.push(`${label}: unknown origin station "${fare.origin}"`);
    }
    if (!stationByName.has(fare.destination)) {
      errors.push(`${label}: unknown destination station "${fare.destination}"`);
    }

    const tupleKey = JSON.stringify([
      fare.route,
      fare.origin,
      fare.destination,
      fare.ticketType,
      fare.operator,
      fare.travelWindow,
    ]);
    if (seenTuples.has(tupleKey)) {
      errors.push(`${label}: duplicate (route, origin, destination, ticketType, operator, travelWindow) tuple; first seen at FARES_DB#${seenTuples.get(tupleKey)}`);
    } else {
      seenTuples.set(tupleKey, fare.id);
    }

    if (!Number.isFinite(fare.baseAdultFare) || fare.baseAdultFare <= 0) {
      errors.push(`${label}: baseAdultFare must be > 0 (got ${fare.baseAdultFare})`);
    }
    if (fare.singleFare !== null) {
      if (!Number.isFinite(fare.singleFare) || fare.singleFare <= 0) {
        errors.push(`${label}: singleFare must be null or > 0 (got ${fare.singleFare})`);
      } else if (Number.isFinite(fare.baseAdultFare) && fare.singleFare > fare.baseAdultFare) {
        errors.push(`${label}: singleFare (£${fare.singleFare}) exceeds baseAdultFare (£${fare.baseAdultFare})`);
      }
    }
  }
}

function checkStationCaps(stations, mainRoutes, errors) {
  for (const s of stations) {
    if (s.contactlessValid) {
      if (!Number.isFinite(s.paygDailyPeakCap) || s.paygDailyPeakCap <= 0) {
        errors.push(`Station "${s.name}" (${s.route}): contactlessValid is true but paygDailyPeakCap is invalid (${s.paygDailyPeakCap})`);
      }
      if (!Number.isFinite(s.paygDailyOffPeakCap) || s.paygDailyOffPeakCap <= 0) {
        errors.push(`Station "${s.name}" (${s.route}): contactlessValid is true but paygDailyOffPeakCap is invalid (${s.paygDailyOffPeakCap})`);
      }
      if (!Number.isFinite(s.paygWeeklyCap) || s.paygWeeklyCap <= 0) {
        errors.push(`Station "${s.name}" (${s.route}): contactlessValid is true but paygWeeklyCap is invalid (${s.paygWeeklyCap})`);
      }
      if (
        Number.isFinite(s.paygDailyOffPeakCap) &&
        Number.isFinite(s.paygDailyPeakCap) &&
        s.paygDailyOffPeakCap > s.paygDailyPeakCap
      ) {
        errors.push(`Station "${s.name}" (${s.route}): paygDailyOffPeakCap (£${s.paygDailyOffPeakCap}) > paygDailyPeakCap (£${s.paygDailyPeakCap})`);
      }
      if (
        Number.isFinite(s.paygWeeklyCap) &&
        Number.isFinite(s.paygDailyPeakCap) &&
        s.paygWeeklyCap <= s.paygDailyPeakCap
      ) {
        errors.push(`Station "${s.name}" (${s.route}): paygWeeklyCap (£${s.paygWeeklyCap}) <= paygDailyPeakCap (£${s.paygDailyPeakCap})`);
      }
      if (s.paygYouthOffPeakDailyCap != null) {
        if (!Number.isFinite(s.paygYouthOffPeakDailyCap) || s.paygYouthOffPeakDailyCap <= 0) {
          errors.push(`Station "${s.name}" (${s.route}): paygYouthOffPeakDailyCap must be > 0 (got ${s.paygYouthOffPeakDailyCap})`);
        } else if (Number.isFinite(s.paygDailyOffPeakCap) && s.paygYouthOffPeakDailyCap > s.paygDailyOffPeakCap) {
          errors.push(`Station "${s.name}" (${s.route}): paygYouthOffPeakDailyCap (£${s.paygYouthOffPeakDailyCap}) > paygDailyOffPeakCap (£${s.paygDailyOffPeakCap})`);
        }
      }
    } else if (s.paygDailyPeakCap != null || s.paygDailyOffPeakCap != null || s.paygWeeklyCap != null) {
      errors.push(`Station "${s.name}" (${s.route}): contactlessValid is false but PAYG caps are non-null`);
    }
  }

  const capFields = ['paygDailyPeakCap', 'paygDailyOffPeakCap', 'paygWeeklyCap'];
  for (const route of mainRoutes) {
    const corridorStations = stations
      .filter((s) => (s.route === route || (s.alsoRoutes || []).includes(route)) && s.contactlessValid)
      .sort((a, b) => a.order - b.order);

    const byOrder = new Map();
    for (const s of corridorStations) {
      if (!byOrder.has(s.order)) byOrder.set(s.order, []);
      byOrder.get(s.order).push(s);
    }
    const orders = [...byOrder.keys()].sort((a, b) => a - b);

    for (let i = 1; i < orders.length; i++) {
      const prevGroup = byOrder.get(orders[i - 1]);
      const currGroup = byOrder.get(orders[i]);
      for (const prev of prevGroup) {
        for (const curr of currGroup) {
          for (const field of capFields) {
            const prevVal = prev[field];
            const currVal = curr[field];
            if (!Number.isFinite(prevVal) || !Number.isFinite(currVal)) continue;
            if (currVal < prevVal) {
              errors.push(
                `Corridor ${route} cap decrease (${field}): ${prev.name} (order ${prev.order}, £${prevVal}) -> ${curr.name} (order ${curr.order}, £${currVal})`
              );
            } else if (currVal === prevVal) {
              const plateauKey = `${route}:${prev.name}->${curr.name}:${field}`;
              if (!ALLOWED_CAP_PLATEAUS.has(plateauKey)) {
                errors.push(
                  `Corridor ${route} unexpected cap plateau (${field}): ${prev.name} (order ${prev.order}, £${prevVal}) -> ${curr.name} (order ${curr.order}, £${currVal}) [allowlist key: "${plateauKey}"]`
                );
              }
            }
          }
        }
      }
    }
  }
}

function checkSeasonFares(seasonFares, stationByName, errors) {
  const seenStations = new Set();
  for (const sf of seasonFares) {
    const stn = stationByName.get(sf.station);
    if (!stn) {
      errors.push(`SEASON_FARES "${sf.station}": station does not exist in STATIONS`);
    } else if (sf.crs && stn.crs !== sf.crs) {
      errors.push(`SEASON_FARES "${sf.station}": CRS mismatch (got "${sf.crs}", expected "${stn.crs}")`);
    }
    if (seenStations.has(sf.station)) {
      errors.push(`SEASON_FARES "${sf.station}": duplicate station entry`);
    }
    seenStations.add(sf.station);

    if (!Number.isFinite(sf.sevenDay) || sf.sevenDay <= 0) {
      errors.push(`SEASON_FARES "${sf.station}": sevenDay must be > 0 (got ${sf.sevenDay})`);
    }
    if (!Number.isFinite(sf.flexi8) || sf.flexi8 <= sf.sevenDay) {
      errors.push(`SEASON_FARES "${sf.station}": flexi8 (£${sf.flexi8}) must be > sevenDay (£${sf.sevenDay})`);
    }
    if (sf.thameslinkOnly) {
      if (!Number.isFinite(sf.thameslinkOnly.sevenDay) || sf.thameslinkOnly.sevenDay <= 0) {
        errors.push(`SEASON_FARES "${sf.station}" thameslinkOnly: sevenDay must be > 0 (got ${sf.thameslinkOnly.sevenDay})`);
      }
      if (!Number.isFinite(sf.thameslinkOnly.flexi8) || sf.thameslinkOnly.flexi8 <= sf.thameslinkOnly.sevenDay) {
        errors.push(`SEASON_FARES "${sf.station}" thameslinkOnly: flexi8 (£${sf.thameslinkOnly.flexi8}) must be > sevenDay (£${sf.thameslinkOnly.sevenDay})`);
      }
    }
  }
}

function checkRouteMeta(routeMeta, stations, stationByName, errors) {
  for (const [routeId, meta] of Object.entries(routeMeta)) {
    if (meta.through) {
      if (meta.defaultTerminal !== null) {
        errors.push(`ROUTE_META.${routeId}: expected defaultTerminal to be null (got ${JSON.stringify(meta.defaultTerminal)})`);
      }
      if (meta.oysterLastOrder !== null || meta.contactlessLastOrder !== null) {
        errors.push(`ROUTE_META.${routeId}: expected oysterLastOrder and contactlessLastOrder to be null`);
      }
      continue;
    }

    if (typeof meta.defaultTerminal !== 'string' || !stationByName.has(meta.defaultTerminal)) {
      errors.push(`ROUTE_META.${routeId}: invalid defaultTerminal "${meta.defaultTerminal}" (missing from STATIONS)`);
    } else {
      const term = stationByName.get(meta.defaultTerminal);
      const termRoutes = [term.route, ...(term.alsoRoutes || [])];
      if (!termRoutes.includes(routeId)) {
        errors.push(`ROUTE_META.${routeId}: defaultTerminal "${meta.defaultTerminal}" does not serve route ${routeId}`);
      }
      if (term.order !== 1) {
        errors.push(`ROUTE_META.${routeId}: defaultTerminal "${meta.defaultTerminal}" has order ${term.order} (expected 1)`);
      }
      if (meta.terminusCrs && term.crs !== meta.terminusCrs) {
        errors.push(`ROUTE_META.${routeId}: terminusCrs "${meta.terminusCrs}" does not match "${term.name}" CRS "${term.crs}"`);
      }
    }

    const corridorStations = stations.filter((s) => s.route === routeId || (s.alsoRoutes || []).includes(routeId));
    const maxOrder = corridorStations.reduce((max, s) => Math.max(max, s.order), 0);

    if (!Number.isInteger(meta.oysterLastOrder) || meta.oysterLastOrder < 1 || meta.oysterLastOrder > maxOrder) {
      errors.push(`ROUTE_META.${routeId}: oysterLastOrder (${meta.oysterLastOrder}) out of bounds [1..${maxOrder}]`);
    } else {
      const oysterBoundary = corridorStations.filter((s) => s.order === meta.oysterLastOrder);
      if (oysterBoundary.length === 0 || !oysterBoundary.some((s) => s.oysterValid)) {
        errors.push(`ROUTE_META.${routeId}: no oysterValid station at oysterLastOrder=${meta.oysterLastOrder}`);
      }
    }

    if (
      !Number.isInteger(meta.contactlessLastOrder) ||
      meta.contactlessLastOrder < 1 ||
      meta.contactlessLastOrder > maxOrder ||
      (Number.isInteger(meta.oysterLastOrder) && meta.contactlessLastOrder < meta.oysterLastOrder)
    ) {
      errors.push(
        `ROUTE_META.${routeId}: contactlessLastOrder (${meta.contactlessLastOrder}) must be within [${meta.oysterLastOrder ?? 1}..${maxOrder}]`
      );
    } else {
      const clBoundary = corridorStations.filter((s) => s.order === meta.contactlessLastOrder);
      if (clBoundary.length === 0 || !clBoundary.some((s) => s.contactlessValid)) {
        errors.push(`ROUTE_META.${routeId}: no contactlessValid station at contactlessLastOrder=${meta.contactlessLastOrder}`);
      }
    }
  }
}

function checkFaresMeta(faresMeta, faresDb, stations, errors) {
  if (faresMeta.fareCount !== faresDb.length) {
    errors.push(`FARES_META.fareCount (${faresMeta.fareCount}) !== FARES_DB.length (${faresDb.length})`);
  }
  if (faresMeta.stationCount !== stations.length) {
    errors.push(`FARES_META.stationCount (${faresMeta.stationCount}) !== STATIONS.length (${stations.length})`);
  }
}

function checkTflTariffSsot(data, errors) {
  const {
    STATIONS,
    TFL_PAYG_ZONAL_FARES,
    TFL_DAILY_CAPS_BY_ZONE,
    TFL_WEEKLY_CAPS_BY_ZONE,
    TFL_WEEKLY_CAPS_EXCL_ZONE1,
    TFL_DAY_TRAVELCARDS,
    NR_MIXED_TARIFFS,
    FARE_PROVENANCE,
    oysterDiscountSingle,
  } = data;

  if (!TFL_PAYG_ZONAL_FARES || !TFL_DAILY_CAPS_BY_ZONE || !TFL_WEEKLY_CAPS_BY_ZONE || !TFL_WEEKLY_CAPS_EXCL_ZONE1 || !NR_MIXED_TARIFFS || !oysterDiscountSingle) {
    errors.push('Missing canonical TfL Zone 1-6 tariff exports from data.js');
    return;
  }

  for (const [label, table, maxKey] of [
    ['via1', TFL_PAYG_ZONAL_FARES.via1, 6],
    ['notVia1', TFL_PAYG_ZONAL_FARES.notVia1, 5],
  ]) {
    let prevPeak = 0;
    let prevOff = 0;
    for (let z = 1; z <= maxKey; z++) {
      const row = Object.hasOwn(table, z) ? table[z] : null;
      if (!row || !Number.isFinite(row.peak) || !Number.isFinite(row.offPeak) || row.peak <= 0 || row.offPeak <= 0) {
        errors.push(`TFL_PAYG_ZONAL_FARES.${label}[${z}]: missing or invalid fare`);
        continue;
      }
      if (row.offPeak > row.peak) errors.push(`TFL_PAYG_ZONAL_FARES.${label}[${z}]: offPeak (£${row.offPeak}) > peak (£${row.peak})`);
      if (row.peak < prevPeak) errors.push(`TFL_PAYG_ZONAL_FARES.${label}[${z}]: peak decreased (£${prevPeak} -> £${row.peak})`);
      if (row.offPeak < prevOff) errors.push(`TFL_PAYG_ZONAL_FARES.${label}[${z}]: offPeak decreased (£${prevOff} -> £${row.offPeak})`);
      prevPeak = row.peak;
      prevOff = row.offPeak;
    }
  }

  let prevDaily = 0;
  let prevRcDaily = 0;
  let prevWeekly = 0;
  for (let z = 1; z <= 6; z++) {
    const d = Object.hasOwn(TFL_DAILY_CAPS_BY_ZONE, z) ? TFL_DAILY_CAPS_BY_ZONE[z] : null;
    const w = Object.hasOwn(TFL_WEEKLY_CAPS_BY_ZONE, z) ? TFL_WEEKLY_CAPS_BY_ZONE[z] : null;
    if (!d || !Number.isFinite(d.peak) || !Number.isFinite(d.offPeak) || !Number.isFinite(d.railcardOffPeak)) {
      errors.push(`TFL_DAILY_CAPS_BY_ZONE[${z}]: missing or invalid cap`);
      continue;
    }
    if (d.offPeak > d.peak) errors.push(`TFL_DAILY_CAPS_BY_ZONE[${z}]: offPeak (£${d.offPeak}) > peak (£${d.peak})`);
    const expectedRc = oysterDiscountSingle(d.offPeak);
    if (d.railcardOffPeak !== expectedRc) {
      errors.push(`TFL_DAILY_CAPS_BY_ZONE[${z}]: railcardOffPeak (£${d.railcardOffPeak}) !== oysterDiscountSingle(£${d.offPeak}) (£${expectedRc})`);
    }
    if (d.peak < prevDaily) errors.push(`TFL_DAILY_CAPS_BY_ZONE[${z}]: peak decreased (£${prevDaily} -> £${d.peak})`);
    if (d.railcardOffPeak < prevRcDaily) errors.push(`TFL_DAILY_CAPS_BY_ZONE[${z}]: railcardOffPeak decreased (£${prevRcDaily} -> £${d.railcardOffPeak})`);
    prevDaily = d.peak;
    prevRcDaily = d.railcardOffPeak;

    if (!Number.isFinite(w) || w <= 0) {
      errors.push(`TFL_WEEKLY_CAPS_BY_ZONE[${z}]: missing or invalid weekly cap`);
      continue;
    }
    if (w < d.peak || w > 5 * d.peak + WEEKLY_CAP_5X_TOLERANCE) {
      errors.push(`TFL_WEEKLY_CAPS_BY_ZONE[${z}]: £${w} outside [£${d.peak}, 5x£${d.peak}+£${WEEKLY_CAP_5X_TOLERANCE}]`);
    }
    if (w < prevWeekly) errors.push(`TFL_WEEKLY_CAPS_BY_ZONE[${z}]: weekly cap decreased (£${prevWeekly} -> £${w})`);
    prevWeekly = w;
  }

  let prevExcl = 0;
  for (let z = 2; z <= 6; z++) {
    const we = Object.hasOwn(TFL_WEEKLY_CAPS_EXCL_ZONE1, z) ? TFL_WEEKLY_CAPS_EXCL_ZONE1[z] : null;
    if (!Number.isFinite(we) || we <= 0) {
      errors.push(`TFL_WEEKLY_CAPS_EXCL_ZONE1[${z}]: missing or invalid cap`);
      continue;
    }
    if (we > TFL_WEEKLY_CAPS_BY_ZONE[z]) {
      errors.push(`TFL_WEEKLY_CAPS_EXCL_ZONE1[${z}]: £${we} > incl. Zone 1 £${TFL_WEEKLY_CAPS_BY_ZONE[z]}`);
    }
    if (we < prevExcl) errors.push(`TFL_WEEKLY_CAPS_EXCL_ZONE1[${z}]: cap decreased (£${prevExcl} -> £${we})`);
    prevExcl = we;
  }

  if (TFL_DAY_TRAVELCARDS) {
    let prevAny = 0;
    let prevOff = 0;
    for (let z = 4; z <= 6; z++) {
      const tc = Object.hasOwn(TFL_DAY_TRAVELCARDS, z) ? TFL_DAY_TRAVELCARDS[z] : null;
      if (!tc || !Number.isFinite(tc.anytime) || !Number.isFinite(tc.offPeak)) {
        errors.push(`TFL_DAY_TRAVELCARDS[${z}]: missing or invalid entry`);
        continue;
      }
      if (tc.offPeak > tc.anytime) errors.push(`TFL_DAY_TRAVELCARDS[${z}]: offPeak (£${tc.offPeak}) > anytime (£${tc.anytime})`);
      if (tc.anytime < prevAny) errors.push(`TFL_DAY_TRAVELCARDS[${z}]: anytime decreased`);
      if (tc.offPeak < prevOff) errors.push(`TFL_DAY_TRAVELCARDS[${z}]: offPeak decreased`);
      prevAny = tc.anytime;
      prevOff = tc.offPeak;
    }
  }

  let prevNrPeak = 0;
  for (const key of REQUIRED_NR_MIXED_KEYS) {
    const row = Object.hasOwn(NR_MIXED_TARIFFS, key) ? NR_MIXED_TARIFFS[key] : null;
    if (!row) {
      errors.push(`NR_MIXED_TARIFFS["${key}"]: missing required Zone 1-6 / dual-zone key`);
      continue;
    }
    const baseZone = Number(key.split('/')[0]);
    const expDaily = TFL_DAILY_CAPS_BY_ZONE[baseZone];
    const expWeekly = TFL_WEEKLY_CAPS_BY_ZONE[baseZone];
    if (!Number.isFinite(row.peakSingle) || row.peakSingle <= 0) {
      errors.push(`NR_MIXED_TARIFFS["${key}"]: invalid peakSingle (${row.peakSingle})`);
    } else if (!key.includes('/')) {
      if (row.peakSingle < prevNrPeak) errors.push(`NR_MIXED_TARIFFS["${key}"]: peakSingle decreased (£${prevNrPeak} -> £${row.peakSingle})`);
      prevNrPeak = row.peakSingle;
    }
    if (row.offPeakSingle === null) {
      if (row.youthOffPeakSingle !== null) {
        errors.push(`NR_MIXED_TARIFFS["${key}"]: youthOffPeakSingle must be null when offPeakSingle is null`);
      }
      if (FARE_PROVENANCE && row.offPeakProvenance !== FARE_PROVENANCE.CHECK_CONTACTLESS) {
        errors.push(`NR_MIXED_TARIFFS["${key}"]: null offPeakSingle must carry offPeakProvenance="${FARE_PROVENANCE.CHECK_CONTACTLESS}"`);
      }
    } else {
      if (!Number.isFinite(row.offPeakSingle) || row.offPeakSingle <= 0 || row.offPeakSingle > row.peakSingle) {
        errors.push(`NR_MIXED_TARIFFS["${key}"]: invalid offPeakSingle (${row.offPeakSingle})`);
      }
      const expYouth = oysterDiscountSingle(row.offPeakSingle);
      if (row.youthOffPeakSingle !== expYouth) {
        errors.push(`NR_MIXED_TARIFFS["${key}"]: youthOffPeakSingle (£${row.youthOffPeakSingle}) !== oysterDiscountSingle(£${row.offPeakSingle}) (£${expYouth})`);
      }
    }
    if (row.dailyPeakCap !== expDaily.peak || row.dailyOffPeakCap !== expDaily.offPeak || row.youthOffPeakDailyCap !== expDaily.railcardOffPeak || row.weeklyCap !== expWeekly) {
      errors.push(`NR_MIXED_TARIFFS["${key}"]: caps do not match Zone ${baseZone} canonical TfL caps`);
    }
    if (row.weeklyCap > 5 * row.dailyPeakCap + WEEKLY_CAP_5X_TOLERANCE) {
      errors.push(`NR_MIXED_TARIFFS["${key}"]: weeklyCap (£${row.weeklyCap}) > 5 * dailyPeakCap + £${WEEKLY_CAP_5X_TOLERANCE}`);
    }
  }

  for (let z = 1; z <= 6; z++) {
    const stn = STATIONS.find((s) => s.name === `TfL Zone ${z}`);
    if (!stn) {
      errors.push(`STATIONS missing "TfL Zone ${z}"`);
      continue;
    }
    const via1 = TFL_PAYG_ZONAL_FARES.via1[z];
    const daily = TFL_DAILY_CAPS_BY_ZONE[z];
    const expYouth = oysterDiscountSingle(stn.tubeOffPeakSingle);
    if (stn.tubePeakSingle !== via1.peak || stn.tubeOffPeakSingle !== via1.offPeak) {
      errors.push(`STATIONS "TfL Zone ${z}": singles (${stn.tubePeakSingle}/${stn.tubeOffPeakSingle}) !== TFL_PAYG_ZONAL_FARES.via1[${z}] (${via1.peak}/${via1.offPeak})`);
    }
    if (stn.tubeYouthOffPeakSingle !== expYouth) {
      errors.push(`STATIONS "TfL Zone ${z}": tubeYouthOffPeakSingle (£${stn.tubeYouthOffPeakSingle}) !== oysterDiscountSingle(£${stn.tubeOffPeakSingle}) (£${expYouth})`);
    }
    if (stn.paygDailyPeakCap !== daily.peak || stn.paygDailyOffPeakCap !== daily.offPeak || stn.paygYouthOffPeakDailyCap !== daily.railcardOffPeak || stn.paygWeeklyCap !== TFL_WEEKLY_CAPS_BY_ZONE[z]) {
      errors.push(`STATIONS "TfL Zone ${z}": caps disagree with canonical Zone ${z} cap tables`);
    }
  }
}

function checkPathfinderParity(data, priceFn, errors) {
  const { TFL_PAYG_ZONAL_FARES, NR_MIXED_TARIFFS, oysterDiscountSingle } = data;
  if (typeof priceFn !== 'function') return;

  for (let z = 1; z <= 6; z++) {
    const via1 = TFL_PAYG_ZONAL_FARES.via1[z];
    const p = priceFn({ minZone: 1, maxZone: z, enteredZone1: true, usedNR: false, usedTfL: true, window: 'peak', railcard: 'None' });
    const o = priceFn({ minZone: 1, maxZone: z, enteredZone1: true, usedNR: false, usedTfL: true, window: 'offpeak', railcard: 'None' });
    const rc = priceFn({ minZone: 1, maxZone: z, enteredZone1: true, usedNR: false, usedTfL: true, window: 'offpeak', railcard: '16-25 Railcard' });
    const rcLegacy = priceFn({ minZone: 1, maxZone: z, enteredZone1: true, usedNR: false, usedTfL: true, window: 'offpeak', railcard: '16-25' });
    if (p !== via1.peak) errors.push(`pathfinder via1 Z1-${z} peak (${p}) !== data.js (${via1.peak})`);
    if (o !== via1.offPeak) errors.push(`pathfinder via1 Z1-${z} offPeak (${o}) !== data.js (${via1.offPeak})`);
    if (rc !== oysterDiscountSingle(via1.offPeak) || rcLegacy !== rc) {
      errors.push(`pathfinder via1 Z1-${z} railcard (${rc}/${rcLegacy}) !== oysterDiscountSingle (${oysterDiscountSingle(via1.offPeak)})`);
    }

    const nr = NR_MIXED_TARIFFS[String(z)];
    const np = priceFn({ minZone: 1, maxZone: z, enteredZone1: true, usedNR: true, usedTfL: true, window: 'peak', railcard: 'None' });
    const no = priceFn({ minZone: 1, maxZone: z, enteredZone1: true, usedNR: true, usedTfL: true, window: 'offpeak', railcard: 'None' });
    if (np !== nr.peakSingle) errors.push(`pathfinder NR mixed Z1-${z} peak (${np}) !== data.js (${nr.peakSingle})`);
    if (no !== nr.offPeakSingle) errors.push(`pathfinder NR mixed Z1-${z} offPeak (${no}) !== data.js (${nr.offPeakSingle})`);
  }

  for (let zLow = 2; zLow <= 6; zLow++) {
    for (let zHigh = zLow; zHigh <= 6; zHigh++) {
      const expected = TFL_PAYG_ZONAL_FARES.notVia1[zHigh - zLow + 1];
      const p = priceFn({ minZone: zLow, maxZone: zHigh, enteredZone1: false, usedNR: false, usedTfL: true, window: 'peak', railcard: 'None' });
      const o = priceFn({ minZone: zLow, maxZone: zHigh, enteredZone1: false, usedNR: false, usedTfL: true, window: 'offpeak', railcard: 'None' });
      if (p !== expected.peak) errors.push(`pathfinder notVia1 Z${zLow}-${zHigh} peak (${p}) !== data.js (${expected.peak})`);
      if (o !== expected.offPeak) errors.push(`pathfinder notVia1 Z${zLow}-${zHigh} offPeak (${o}) !== data.js (${expected.offPeak})`);
    }
  }

  const z7 = priceFn({ minZone: 1, maxZone: 7, enteredZone1: true, usedNR: false, usedTfL: true, window: 'peak', railcard: 'None' });
  if (z7 !== null) errors.push(`pathfinder Z1-7 must return null rather than clamping/falling back (got ${z7})`);
}

function checkNoDuplicateTariffTables(errors) {
  const jsDir = path.join(ROOT_DIR, 'public', 'js');
  if (!fs.existsSync(jsDir)) return;
  const dupTableRe = /\bconst\s+(TFL_ONLY_FARES|NR_MIXED_FARES|TFL_PAYG_ZONAL_FARES|NR_MIXED_TARIFFS)\b/;
  for (const file of fs.readdirSync(jsDir)) {
    if (!file.endsWith('.js') || file === 'data.js') continue;
    const src = fs.readFileSync(path.join(jsDir, file), 'utf8');
    if (dupTableRe.test(src)) {
      errors.push(`public/js/${file}: contains duplicate hardcoded TfL fare table (must import from data.js)`);
    }
    // Note: engine.js's duplicate floorTo5p is removed in TICK-P13-08 (Wave 13.3); guard pathfinder.js now.
    if (file === 'pathfinder.js' && /\bfunction\s+floorTo5p\s*\(/.test(src)) {
      errors.push('public/js/pathfinder.js: contains duplicate floorTo5p() (must import from data.js)');
    }
  }
}

export function verifyFares(data = defaultData, opts = {}) {
  const {
    FARES_DB,
    STATIONS,
    SEASON_FARES,
    ROUTE_META,
    MAIN_ROUTES,
    FARES_META,
  } = data;

  const stationByName = new Map(STATIONS.map((s) => [s.name, s]));
  const errors = [];

  checkFareRows(FARES_DB, stationByName, errors);
  checkStationCaps(STATIONS, MAIN_ROUTES, errors);
  checkSeasonFares(SEASON_FARES, stationByName, errors);
  checkRouteMeta(ROUTE_META, STATIONS, stationByName, errors);
  checkFaresMeta(FARES_META, FARES_DB, STATIONS, errors);
  if (data === defaultData || opts.checkTflSsot) {
    checkTflTariffSsot(data, errors);
    checkPathfinderParity(data, opts.priceCrossLondonPath || defaultPriceCrossLondonPath, errors);
  }
  if (data === defaultData || opts.checkDuplicateTables) {
    checkNoDuplicateTariffTables(errors);
  }

  return {
    ok: errors.length === 0,
    errors,
    summary: {
      stations: STATIONS.length,
      corridors: MAIN_ROUTES.length,
      routesTotal: Object.keys(ROUTE_META).length,
      fares: FARES_DB.length,
      seasonFares: SEASON_FARES.length,
      allowedPlateaus: ALLOWED_CAP_PLATEAUS.size,
      tariffPeriod: FARES_META.tariffPeriod,
      lastVerified: FARES_META.lastVerified,
    },
  };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const result = verifyFares();
  if (!result.ok) {
    console.error(`Fare dataset verification FAILED (${result.errors.length} error${result.errors.length === 1 ? '' : 's'}):`);
    for (const err of result.errors) {
      console.error(`  - ${err}`);
    }
    process.exit(1);
  }
  const s = result.summary;
  console.log(
    `Fare verification passed: ${s.stations} stations across ${s.corridors} corridors (${s.routesTotal} routes), ${s.fares} fares, ${s.seasonFares} season rows (${s.allowedPlateaus} known cap plateaus allowlisted; tariff ${s.tariffPeriod}, verified ${s.lastVerified}).`
  );
}
