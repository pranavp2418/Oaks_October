import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { createServer } from 'node:http';
import { once } from 'node:events';
import handler from '../api/workspace.js';
import { day, defaultConfig, buildIncident, buildInspection, seedWorkspace } from '../public/domain.js';
import { parseConfiguration } from '../lib/config.mjs';
import { runReport, reportCsv } from '../lib/report.mjs';

const xml = await readFile(new URL('../public/bayline-config.xml', import.meta.url), 'utf8');
const sample = { title:'Pallet shifted in staging lane', site:'Houston Plant', type:'Near miss', date:day(),
  severity:4, likelihood:4, details:'Synthetic test of a near miss and corrective action.', customValue:'WO-102' };

test('threshold equality routes an action and the due date is calculated from submission', () => {
  const { incident, action } = buildIncident({ ...sample, date:day(-6), severity:4, likelihood:3 });
  assert.equal(incident.score, 12);
  assert.equal(action.owner, defaultConfig.owner);
  assert.equal(action.source, incident.id);
  assert.equal(action.due, day(defaultConfig.dueDays));
  assert.equal(buildIncident({ ...sample, severity:1 }).action, null);
  assert.throws(() => buildIncident({ ...sample, date:day(1) }), /occurrence date/);
});

test('each failed inspection item creates one linked action', () => {
  const outcome = buildInspection({ site:'Houston Plant', inspector:'Alex Rivera', check0:'Fail', check1:'Pass', check2:'N/A', check3:'Fail' }, defaultConfig);
  assert.equal(outcome.inspection.findings, 2);
  assert.equal(outcome.actions.length, 2);
  assert.ok(outcome.actions.every(action => action.source === outcome.inspection.id));
});

test('XML validates schema and rejects unsupported markup and contradictory settings', () => {
  const config = parseConfiguration(xml);
  assert.equal(config.threshold, 10);
  assert.equal(config.field.required, true);
  assert.equal(parseConfiguration(xml.replace('Work order reference','R&amp;D reference')).field.label, 'R&D reference');
  assert.throws(() => parseConfiguration(xml.replace('enabled="true"','enabled="false"')), /required field must be enabled/);
  assert.throws(() => parseConfiguration(xml.replace('<?xml version="1.0" encoding="UTF-8"?>','<!DOCTYPE workspace>')), /cannot include a DTD/);
  assert.throws(() => parseConfiguration(xml.replace('</workspace>','</other>')), /malformed/);
  assert.throws(() => parseConfiguration(xml.replace('<risk threshold','<risk extra="1" threshold')), /attributes/);
  assert.throws(() => buildIncident({ ...sample, customValue:'' }, config), /work order reference/);
});

test('SQL reports do not multiply joined counts and exclude closed actions from overdue counts', () => {
  const state = seedWorkspace();
  const rows = runReport(state);
  assert.equal(rows.length, 3);
  assert.equal(rows.reduce((sum, row) => sum + row.incidents, 0), state.incidents.length);
  assert.equal(rows.reduce((sum, row) => sum + row.inspections, 0), state.inspections.length);
  assert.equal(rows.reduce((sum, row) => sum + row.overdueActions, 0), 2);
  assert.equal(runReport(state, 'Houston Plant')[0].highestRisk, 16);
  assert.throws(() => runReport(state, 'Unknown site'), /known report site/);
  assert.match(reportCsv(rows), /"Site","Incidents"/);
});

test('HTTP API returns JSON, XML validation errors, scoped reports, and download headers', async () => {
  const server = createServer(handler);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const base = 'http://127.0.0.1:' + server.address().port + '/api/workspace?op=';
  const post = (op, body, type = 'application/json') => fetch(base + op, { method:'POST',
    headers:{ 'Content-Type':type }, body:type === 'application/json' ? JSON.stringify(body) : body });
  try {
    const health = await fetch(base + 'health');
    assert.equal((await health.json()).status, 'ok');
    const preview = await post('incident-preview', { incident:sample });
    assert.equal((await preview.json()).incident.score, 16);
    const config = await post('config-preview', xml, 'application/xml');
    assert.equal((await config.json()).config.owner, 'Morgan Reed');
    assert.equal((await post('config-preview', '<invalid>', 'application/xml')).status, 422);
    assert.equal((await post('config-preview', 'invalid', 'text/plain')).status, 415);
    assert.equal((await post('config-preview', 'a'.repeat(12001), 'application/xml')).status, 413);
    assert.equal((await fetch(base + 'incident-preview')).status, 405);
    assert.equal((await fetch(base + 'constructor')).status, 404);
    const report = await fetch(base + 'site-report&site=Houston%20Plant');
    assert.equal((await report.json()).rows.length, 1);
    const csv = await post('report-csv', seedWorkspace());
    assert.match(csv.headers.get('content-disposition'), /attachment/);
    assert.match(await csv.text(), /"Houston Plant"/);
  } finally {
    server.close();
  }
});
