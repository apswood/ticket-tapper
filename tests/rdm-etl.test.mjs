import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeRdmStation, buildRdmStationsModule } from '../scripts/sync-rdm-knowledgebase.mjs';
import { RDM_STATIONS, RDM_STATIONS_META, getRdmStationInfo } from '../public/js/rdm-stations.js';
import { RDM_RESTRICTIONS_META, isRestrictionValidAt } from '../public/js/rdm-restrictions.js';

test('RDM stations metadata enforces ADR-0007 Open Licence attribution and disclaimer', () => {
  assert.equal(RDM_STATIONS_META.publisher, 'Rail Delivery Group');
  assert.equal(RDM_STATIONS_META.attribution, 'National Rail');
  assert.match(RDM_STATIONS_META.nonEndorsement, /endorses/i);
  assert.match(RDM_STATIONS_META.disclaimer, /as is/i);
  assert.ok(RDM_STATIONS_META.stationCount >= 35);
});

test('RDM stations cover key multi-terminus & orbital hubs', () => {
  for (const crs of ['STP', 'KGX', 'MOG', 'WGC', 'PUT', 'EUS', 'CLJ', 'WIJ', 'WBP']) {
    const info = getRdmStationInfo(crs);
    assert.ok(info, `Missing CRS ${crs}`);
    assert.equal(info.crs, crs);
  }
  assert.equal(getRdmStationInfo('CLJ').pinkReader, true);
  assert.equal(getRdmStationInfo('WIJ').pinkReader, true);
  assert.equal(getRdmStationInfo('WBP').pinkReader, true);
});

test('normalizeRdmStation rejects invalid CRS codes and normalises step-free', () => {
  assert.equal(normalizeRdmStation({ crs: 'INVALID' }), null);
  const norm = normalizeRdmStation({ crsCode: 'kgx', stationName: 'Kings Cross', stepFreeAccess: 'wholeStation' });
  assert.equal(norm.crs, 'KGX');
  assert.equal(norm.stepFree, 'full');
  const mod = buildRdmStationsModule([norm], { source: 'test', generatedAt: '2026-12-07T00:00:00Z' });
  assert.match(mod, /Rail Delivery Group/);
  assert.match(mod, /National Rail/);
});

test('RDM restrictions enforce attribution and evaluate peak/off-peak windows accurately', () => {
  assert.equal(RDM_RESTRICTIONS_META.publisher, 'Rail Delivery Group');
  assert.equal(RDM_RESTRICTIONS_META.attribution, 'National Rail');

  // C4 (ECML/GN): evening peak bar departing London 16:30-19:01
  const peakEvening = isRestrictionValidAt('C4', '17:15', { dayType: 'weekday', direction: 'fromLondon' });
  assert.equal(peakEvening.valid, false);
  assert.equal(peakEvening.nextValidTime, '19:01');

  const afterPeak = isRestrictionValidAt('C4', '19:05', { dayType: 'weekday', direction: 'fromLondon' });
  assert.equal(afterPeak.valid, true);

  // Weekend unrestricted
  const wknd = isRestrictionValidAt('C4', '17:15', { dayType: 'weekend', direction: 'fromLondon' });
  assert.equal(wknd.valid, true);

  // KM (WCML LNR Super Off-Peak) arrival time check
  const earlyIn = isRestrictionValidAt('KM', '10:35', { dayType: 'weekday', direction: 'toLondon', arriveHHMM: '11:10' });
  assert.equal(earlyIn.valid, false);
  const validIn = isRestrictionValidAt('KM', '10:45', { dayType: 'weekday', direction: 'toLondon', arriveHHMM: '11:20' });
  assert.equal(validIn.valid, true);
});
