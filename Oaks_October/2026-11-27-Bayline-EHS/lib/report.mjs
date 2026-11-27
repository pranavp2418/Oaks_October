import { DatabaseSync } from 'node:sqlite';
import { InputError, sites, day } from '../public/domain.js';

const allowedStatuses = ['Open', 'In review', 'In progress', 'Closed'];
const validDate = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;

const invalidReport = message => new InputError([{ field: 'report', message }]);

export function runReport(snapshot, site = 'All sites', asOf = day()) {
  if (site !== 'All sites' && !sites.includes(site)) throw invalidReport('Choose a known report site.');
  if (!validDate(asOf)) throw invalidReport('Use a valid report date (YYYY-MM-DD).');
  const { incidents, inspections, actions } = snapshot;
  if (![incidents, inspections, actions].every(rows => Array.isArray(rows) && rows.length <= 250)) {
    throw invalidReport('Use up to 250 records per report table.');
  }
  if (incidents.some(row => !sites.includes(row?.site) || !allowedStatuses.includes(row?.status) ||
      !Number.isInteger(row?.score) || row.score < 1 || row.score > 25 || !validDate(row?.date)) ||
      inspections.some(row => !sites.includes(row?.site) || !Number.isInteger(row?.findings) ||
      row.findings < 0 || row.findings > 4 || !validDate(row?.date)) ||
      actions.some(row => !sites.includes(row?.site) || !allowedStatuses.includes(row?.status) || !validDate(row?.due))) {
    throw invalidReport('One or more records contain invalid report fields.');
  }
  const db = new DatabaseSync(':memory:');
  try {
    db.exec(`
      CREATE TABLE sites (name TEXT PRIMARY KEY);
      CREATE TABLE incidents (site TEXT, occurred TEXT, status TEXT, score INTEGER);
      CREATE TABLE inspections (site TEXT, inspected TEXT, findings INTEGER);
      CREATE TABLE actions (site TEXT, status TEXT, due TEXT);
    `);
    const addSite = db.prepare('INSERT INTO sites VALUES (?)');
    const addIncident = db.prepare('INSERT INTO incidents VALUES (?, ?, ?, ?)');
    const addInspection = db.prepare('INSERT INTO inspections VALUES (?, ?, ?)');
    const addAction = db.prepare('INSERT INTO actions VALUES (?, ?, ?)');
    for (const name of sites) addSite.run(name);
    for (const row of incidents) addIncident.run(row.site, row.date, row.status, row.score);
    for (const row of inspections) addInspection.run(row.site, row.date, row.findings);
    for (const row of actions) addAction.run(row.site, row.status, row.due);
    return db.prepare(`
      WITH incident_totals AS (
        SELECT site, COUNT(*) AS incidents, SUM(status <> 'Closed') AS open_incidents,
               MAX(score) AS highest_risk
        FROM incidents WHERE occurred <= ? GROUP BY site
      ), inspection_totals AS (
        SELECT site, COUNT(*) AS inspections, SUM(findings) AS findings
        FROM inspections WHERE inspected <= ? GROUP BY site
      ), action_totals AS (
        SELECT site, SUM(status <> 'Closed') AS open_actions,
               SUM(status <> 'Closed' AND due < ?) AS overdue_actions
        FROM actions GROUP BY site
      )
      SELECT sites.name AS site, COALESCE(incidents, 0) AS incidents,
             COALESCE(open_incidents, 0) AS openIncidents, COALESCE(highest_risk, 0) AS highestRisk,
             COALESCE(inspections, 0) AS inspections, COALESCE(findings, 0) AS findings,
             COALESCE(open_actions, 0) AS openActions, COALESCE(overdue_actions, 0) AS overdueActions
      FROM sites
      LEFT JOIN incident_totals ON incident_totals.site = sites.name
      LEFT JOIN inspection_totals ON inspection_totals.site = sites.name
      LEFT JOIN action_totals ON action_totals.site = sites.name
      WHERE (? = 'All sites' OR sites.name = ?)
      ORDER BY sites.name
    `).all(asOf, asOf, asOf, site, site);
  } finally {
    db.close();
  }
}

export function reportCsv(rows) {
  const columns = [
    ['site', 'Site'], ['incidents', 'Incidents'], ['openIncidents', 'Open incidents'],
    ['highestRisk', 'Highest risk'], ['inspections', 'Inspections'], ['findings', 'Findings'],
    ['openActions', 'Open actions'], ['overdueActions', 'Overdue actions']
  ];
  const cell = value => '"' + String(value).replaceAll('"', '""') + '"';
  return columns.map(([, label]) => cell(label)).join(',') + '\r\n' +
    rows.map(row => columns.map(([key]) => cell(row[key])).join(',')).join('\r\n') + '\r\n';
}
