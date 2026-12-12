#!/usr/bin/env node
// Check saved reports, even on a busy machine. Elapsed times and sampled heap
// vary with scheduling and GC. Enforce the underlying work and transfer sizes.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

function journal({ count, results, transfers }) {
  assert(count >= 50, 'Expected a journal stress fixture');
  for (const action of ['capture', 'favorite']) {
    assert.equal(results[action].rowsWritten.p95, 2, action + ' should change one record and its scope');
  }
  assert.equal(results.unchangedAfterRestart.rowsWritten.p95, 0, 'Unchanged refresh rewrote the journal');
  assert.equal(results.unchangedAfterRestart.walBytes.p95, 0, 'Unchanged refresh grew the WAL');
  if (count >= 500) {
    const sparse = transfers.find(row => row.rows === 500 && row.missing === 110);
    assert(sparse && sparse.requests > 0 && sparse.requests <= 3 && sparse.gzipBytes > 0 && sparse.gzipBytes <= 20_000,
      'Refreshing 110 of 500 histories exceeded three requests or 20 KB gzipped');
  }
}

function guest({ media, dpr, viewport, runs, runsDetail }) {
  assert(media && dpr === 3 && viewport === '390x844', 'Use --resources 1 --media 1 --dpr 3 on a keyless guest export');
  assert(Number.isSafeInteger(runs) && runs > 0, 'Expected at least one guest run');
  // Allow about 10–15% growth over the measured bodies. Keep the artwork
  // manifest estimate separate from the actual same-origin transfer.
  for (const [name, limit] of [['cold', 1_850_000], ['throughDictionary', 2_300_000], ['throughWater', 2_500_000]]) {
    const visits = runsDetail.filter(row => row.name === name);
    assert.equal(visits.length, runs, 'Incomplete results for ' + name);
    assert.equal(new Set(visits.map(row => row.run)).size, runs, 'Repeated visit for ' + name);
    for (const visit of visits) {
      assert(visit.encodedBytes > 0 && visit.encodedBytes <= limit,
        name + ' transferred ' + visit.encodedBytes + ' bytes (limit ' + limit + ')');
      const readings = visit.files.filter(file => file.path.startsWith('/symbol-readings/'));
      if (name === 'throughWater') {
        assert(readings.length === 1 && readings[0].encoded > 0 && readings[0].path.endsWith('/en/water.json'), 'Expected only the English Water reading');
        assert(visit.artworkCatalogBytes > 0 && visit.artworkCatalogBytes <= 850_000, 'Reading artwork outside budget');
      } else {
        assert.equal(readings.length, 0, 'A full reading loaded before it was opened');
      }
    }
  }
}

const files = process.argv.slice(2);
assert(files.length, 'Pass one or more JSON reports from measure-journal or guest measure-web-fluidity');
for (const file of files) {
  const report = JSON.parse(await readFile(file, 'utf8'));
  if (report.results) journal(report);
  else guest(report);
  console.log('Within budget', file);
}
