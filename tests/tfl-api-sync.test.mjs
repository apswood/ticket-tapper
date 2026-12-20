import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { execFileSync } from 'node:child_process';
import {
  TFL_LICENCE,
  TFL_STATION_DATA_ZIP_URL,
  TFL_THAMESLINK_STOPPOINTS_URL,
  validateTflApiUrl,
  redactSecret,
  validateJourneyParams,
  validateZipEntryName,
  extractZipSafe,
  safeTflFetch,
  syncTflStationDataZip,
  syncThameslinkStopPoints,
  fetchTflJourneySample,
} from '../scripts/sync-tfl-api.mjs';

const SYNC_SCRIPT = path.resolve(import.meta.dirname, '..', 'scripts', 'sync-tfl-api.mjs');

/**
 * Helper to build a minimal valid ZIP buffer in pure Node for offline tests.
 */
function buildTestZip(entries) {
  const localParts = [];
  const cdParts = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBuf = Buffer.from(entry.name, 'utf8');
    const rawData = Buffer.isBuffer(entry.data) ? entry.data : Buffer.from(entry.data ?? '', 'utf8');
    const method = entry.method ?? 0;
    const payload = method === 8 ? zlib.deflateRawSync(rawData) : rawData;
    const flags = entry.flags ?? 0;
    const externalAttrs = entry.externalAttrs ?? 0;

    // Local File Header
    const lfh = Buffer.alloc(30);
    lfh.writeUInt32LE(0x04034b50, 0);
    lfh.writeUInt16LE(20, 4);
    lfh.writeUInt16LE(flags, 6);
    lfh.writeUInt16LE(method, 8);
    lfh.writeUInt32LE(payload.length, 18);
    lfh.writeUInt32LE(rawData.length, 22);
    lfh.writeUInt16LE(nameBuf.length, 26);
    lfh.writeUInt16LE(0, 28);
    localParts.push(lfh, nameBuf, payload);

    // Central Directory File Header
    const cd = Buffer.alloc(46);
    cd.writeUInt32LE(0x02014b50, 0);
    cd.writeUInt16LE(0x031e, 4); // version made by: Unix
    cd.writeUInt16LE(20, 6);
    cd.writeUInt16LE(flags, 8);
    cd.writeUInt16LE(method, 10);
    cd.writeUInt32LE(payload.length, 20);
    cd.writeUInt32LE(rawData.length, 24);
    cd.writeUInt16LE(nameBuf.length, 28);
    cd.writeUInt32LE(externalAttrs >>> 0, 38);
    cd.writeUInt32LE(offset, 42);
    cdParts.push(cd, nameBuf);

    offset += lfh.length + nameBuf.length + payload.length;
  }

  const cdBuf = Buffer.concat(cdParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(cdBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);

  return Buffer.concat([...localParts, cdBuf, eocd]);
}

function makeTempDir(prefix = 'tfl-sync-test-') {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

describe('validateTflApiUrl', () => {
  it('accepts official https://api.tfl.gov.uk endpoints', () => {
    assert.equal(validateTflApiUrl(TFL_STATION_DATA_ZIP_URL), TFL_STATION_DATA_ZIP_URL);
    assert.equal(validateTflApiUrl(TFL_THAMESLINK_STOPPOINTS_URL), TFL_THAMESLINK_STOPPOINTS_URL);
    assert.equal(
      validateTflApiUrl('https://api.tfl.gov.uk:443/Line/thameslink/StopPoints'),
      'https://api.tfl.gov.uk/Line/thameslink/StopPoints'
    );
  });

  it('rejects http, untrusted hosts, credentials, non-443 ports, backslashes, and control chars', () => {
    assert.throws(() => validateTflApiUrl('http://api.tfl.gov.uk/Line/thameslink/StopPoints'), /https:/);
    assert.throws(() => validateTflApiUrl('https://evil.example.com/stationdata'), /host/);
    assert.throws(() => validateTflApiUrl('https://api.tfl.gov.uk.evil.com/x'), /host/);
    assert.throws(() => validateTflApiUrl('https://user:pass@api.tfl.gov.uk/x'), /credentials/);
    assert.throws(() => validateTflApiUrl('https://api.tfl.gov.uk:8443/x'), /port/);
    assert.throws(() => validateTflApiUrl('https://api.tfl.gov.uk/x\\y'), /backslash/);
    assert.throws(() => validateTflApiUrl('https://api.tfl.gov.uk/x\r\nInjected: 1'), /control/);
    assert.throws(() => validateTflApiUrl(''), /non-empty/);
  });
});

describe('validateJourneyParams', () => {
  it('sanitises and clamps valid journey params', () => {
    const out = validateJourneyParams({
      from: '940GZZLUOXC',
      to: 'HUBPAD',
      date: '20261221',
      time: '0830',
      maxWalkingMinutes: 999,
      walkingSpeed: 'FAST',
      mode: 'tube,walking',
      accessibilityPreference: 'StepFreeToPlatform',
    });
    assert.equal(out.from, '940GZZLUOXC');
    assert.equal(out.to, 'HUBPAD');
    assert.deepEqual(out.query, {
      date: '20261221',
      time: '0830',
      maxWalkingMinutes: 120,
      walkingSpeed: 'fast',
      accessibilityPreference: 'StepFreeToPlatform',
      mode: 'tube,walking',
    });

    const low = validateJourneyParams({ from: 'SW1A 1AA', to: '51.5,-0.1', maxWalkingMinutes: -10 });
    assert.equal(low.query.maxWalkingMinutes, 0);
  });

  it('rejects invalid date, time, walkingSpeed, mode, and path traversal in from/to', () => {
    assert.throws(() => validateJourneyParams({ from: '../admin', to: 'HUBPAD' }), /path/);
    assert.throws(() => validateJourneyParams({ from: 'A', to: 'B', date: '2026-12-21' }), /yyyyMMdd/);
    assert.throws(() => validateJourneyParams({ from: 'A', to: 'B', date: '20260230' }), /calendar/);
    assert.throws(() => validateJourneyParams({ from: 'A', to: 'B', time: '2599' }), /hours/);
    assert.throws(() => validateJourneyParams({ from: 'A', to: 'B', walkingSpeed: 'sprint' }), /walkingSpeed/);
    assert.throws(() => validateJourneyParams({ from: 'A', to: 'B', mode: 'teleport' }), /mode/);
  });
});

describe('secret redaction', () => {
  it('redacts TFL_APP_KEY from error messages and query strings', async () => {
    const secret = 'super-secret-tfl-key-12345';
    assert.equal(
      redactSecret(`https://api.tfl.gov.uk/x?app_key=${secret}&foo=1`, secret),
      'https://api.tfl.gov.uk/x?app_key=[REDACTED]&foo=1'
    );

    const mockFetch = async () => ({ ok: false, status: 403 });
    await assert.rejects(
      () =>
        safeTflFetch(`https://api.tfl.gov.uk/Line/thameslink/StopPoints?app_key=${secret}`, {
          fetchImpl: mockFetch,
          appKey: secret,
        }),
      (err) => {
        assert.ok(!err.message.includes(secret), 'secret must not appear in error message');
        assert.match(err.message, /HTTP 403/);
        assert.match(err.message, /\[REDACTED\]/);
        return true;
      }
    );
  });
});

describe('safe pure-Node ZIP extraction', () => {
  it('extracts stored and deflated files cleanly', () => {
    const dir = makeTempDir();
    try {
      const zip = buildTestZip([
        { name: 'Stations.csv', data: 'UniqueId,Name\n1,Oxford Circus\n', method: 8 },
        { name: 'sub/FeedInfo.csv', data: 'FeedStartDate\n2026-12-20\n', method: 0 },
      ]);
      const result = extractZipSafe(zip, dir);
      assert.deepEqual(result.extractedFiles.sort(), ['Stations.csv', 'sub/FeedInfo.csv']);
      assert.equal(fs.readFileSync(path.join(dir, 'Stations.csv'), 'utf8'), 'UniqueId,Name\n1,Oxford Circus\n');
      assert.equal(fs.readFileSync(path.join(dir, 'sub/FeedInfo.csv'), 'utf8'), 'FeedStartDate\n2026-12-20\n');
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('rejects Zip-Slip traversal, absolute paths, symlinks, encrypted entries, and entry limits', () => {
    assert.throws(() => validateZipEntryName('../evil.txt'), /traversal/);
    assert.throws(() => validateZipEntryName('a/../../evil.txt'), /traversal/);
    assert.throws(() => validateZipEntryName('/etc/passwd'), /absolute/);
    assert.throws(() => validateZipEntryName('C:/Windows/System32/x'), /absolute/);
    assert.throws(() => validateZipEntryName('sub\\evil.txt'), /backslash/);

    const dir = makeTempDir();
    try {
      const zipSlip = buildTestZip([{ name: '../evil.txt', data: 'pwned' }]);
      assert.throws(() => extractZipSafe(zipSlip, dir), /traversal/);

      const symlinkZip = buildTestZip([
        { name: 'link', data: '/etc/passwd', externalAttrs: (0o120777 << 16) >>> 0 },
      ]);
      assert.throws(() => extractZipSafe(symlinkZip, dir), /symlink/);

      const encryptedZip = buildTestZip([{ name: 'secret.csv', data: 'x', flags: 0x01 }]);
      assert.throws(() => extractZipSafe(encryptedZip, dir), /encrypted/);

      const manyZip = buildTestZip([
        { name: 'a.txt', data: '1' },
        { name: 'b.txt', data: '2' },
        { name: 'c.txt', data: '3' },
      ]);
      assert.throws(() => extractZipSafe(manyZip, dir, { maxEntries: 2 }), /entry count/);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('mocked sync helpers', () => {
  it('syncs ZIP + provenance metadata without leaking app_key', async () => {
    const dir = makeTempDir();
    const secret = 'key-never-written-to-disk';
    try {
      const zip = buildTestZip([{ name: 'Stations.csv', data: 'UniqueId\n1\n', method: 8 }]);
      let seenInit = null;
      const mockFetch = async (_url, init) => {
        seenInit = init;
        return { ok: true, arrayBuffer: async () => zip };
      };
      const res = await syncTflStationDataZip({ outDir: dir, fetchImpl: mockFetch, appKey: secret });
      assert.equal(seenInit.redirect, 'error');
      assert.equal(res.meta.licence, TFL_LICENCE);
      const rawMeta = fs.readFileSync(res.metaPath, 'utf8');
      assert.ok(!rawMeta.includes(secret));
      assert.equal(JSON.parse(rawMeta).extractedFileCount, 1);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('syncs Thameslink StopPoints JSON with OGL v2 provenance', async () => {
    const dir = makeTempDir();
    try {
      const mockFetch = async () => ({
        ok: true,
        json: async () => [{ id: '910GBLFR', commonName: 'Blackfriars', lat: 51.5119, lon: -0.103 }],
      });
      const res = await syncThameslinkStopPoints({ outDir: dir, fetchImpl: mockFetch, appKey: '' });
      const doc = JSON.parse(fs.readFileSync(res.outPath, 'utf8'));
      assert.equal(doc.stopCount, 1);
      assert.equal(doc.licence, TFL_LICENCE);
      assert.equal(doc.stopPoints[0].commonName, 'Blackfriars');
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('fetchTflJourneySample returns normalised journey summary without leaking app_key', async () => {
    const secret = 'journey-secret-999';
    const mockFetch = async (url, init) => {
      assert.equal(init.redirect, 'error');
      assert.ok(url.includes(`app_key=${secret}`));
      return {
        ok: true,
        json: async () => ({
          journeys: [
            {
              duration: 12,
              startDateTime: '2026-12-21T08:30:00',
              arrivalDateTime: '2026-12-21T08:42:00',
              legs: [{ duration: 12, mode: { id: 'walking' }, instruction: { summary: 'Walk to station' } }],
            },
          ],
        }),
      };
    };
    const res = await fetchTflJourneySample({
      from: '940GZZLUOXC',
      to: 'HUBPAD',
      maxWalkingMinutes: 20,
      walkingSpeed: 'average',
      fetchImpl: mockFetch,
      appKey: secret,
    });
    assert.equal(res.journeys.length, 1);
    assert.equal(res.journeys[0].duration, 12);
    assert.ok(!res.endpoint.includes(secret));
  });
});

describe('CLI --dry-run smoke', () => {
  it('runs --dry-run cleanly with zero network or disk side effects', () => {
    const dir = makeTempDir();
    try {
      const out = execFileSync(process.execPath, [SYNC_SCRIPT, '--dry-run', '--out', dir, '--build'], {
        encoding: 'utf8',
        env: { ...process.env, TFL_APP_KEY: 'do-not-print-this-key' },
      });
      assert.match(out, /\[dry-run\] GET https:\/\/api\.tfl\.gov\.uk\/stationdata\/tfl-stationdata-detailed\.zip/);
      assert.match(out, /\[dry-run\] GET https:\/\/api\.tfl\.gov\.uk\/Line\/thameslink\/StopPoints/);
      assert.match(out, /app_key=set/);
      assert.ok(!out.includes('do-not-print-this-key'));
      assert.deepEqual(fs.readdirSync(dir), []);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
