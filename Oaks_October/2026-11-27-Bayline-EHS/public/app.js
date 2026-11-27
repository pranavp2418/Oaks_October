import {
  sites, owners, incidentTypes, incidentStatuses, actionStatuses, inspectionChecks,
  day, buildInspection, buildAction, seedWorkspace, InputError
} from './domain.js';

const storageKey = 'bayline-ehs-workspace-v1';
const main = document.getElementById('main');
const roleControl = document.getElementById('role');
const dialog = document.getElementById('dialog');
const dialogTitle = document.getElementById('dialog-title');
const dialogContent = document.getElementById('dialog-content');
const toast = document.getElementById('toast');
const dateFormatter = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
const pages = ['overview', 'incidents', 'inspections', 'actions', 'reports', 'implementation'];

function loadState() {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey));
    if (saved?.config?.field && [saved.incidents, saved.inspections, saved.actions, saved.audit].every(Array.isArray)) return saved;
  } catch { /* A fresh workspace remains available when storage is blocked. */ }
  return seedWorkspace();
}

let workspace = loadState();
let page = activePage();
let role = 'lead';
let query = '';
let status = 'All statuses';
let selectedSite = 'All sites';
let reportSequence = 0;
let xmlCandidate = null;
let studioTab = 'configuration';
let toastTimeout;
let reportBusy = false;

function activePage() {
  const hash = location.hash.slice(1);
  return pages.includes(hash) ? hash : 'overview';
}

function save(event, detail) {
  workspace.audit.unshift({ event, detail, at: new Date().toISOString() });
  workspace.audit = workspace.audit.slice(0, 32);
  try {
    localStorage.setItem(storageKey, JSON.stringify(workspace));
  } catch {
    announce('Saved for this page session. Browser storage is unavailable.');
    return false;
  }
  return true;
}

function announce(message) {
  clearTimeout(toastTimeout);
  toast.textContent = message;
  toast.dataset.visible = 'true';
  toastTimeout = setTimeout(() => { toast.dataset.visible = 'false'; }, 4400);
}

function html(value) {
  return String(value ?? '').replace(/[&<>"']/g, char => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' })[char]);
}

const shortDate = date => dateFormatter.format(new Date(date + 'T00:00:00Z'));
const isOpen = row => row.status !== 'Closed';
const isOverdue = row => isOpen(row) && row.due < day();
const currentRecords = rows => selectedSite === 'All sites' ? rows : rows.filter(row => row.site === selectedSite);
const shownRecords = rows => currentRecords(rows).filter(row =>
  (status === 'All statuses' || row.status === status || (status === 'Overdue' && isOverdue(row))) &&
  (!query || [row.id, row.title, row.site, row.owner, row.inspector, row.type, row.source].some(value => String(value ?? '').toLowerCase().includes(query.toLowerCase())))
);

function options(values, selected) {
  return values.map(value => '<option' + (String(value) === String(selected) ? ' selected' : '') + '>' + html(value) + '</option>').join('');
}

function badge(text, color) {
  return '<span class="badge ' + color + '">' + html(text) + '</span>';
}

function statusBadge(value) {
  return badge(value, ({ 'Closed': 'green', 'Open': 'slate', 'In progress': 'blue', 'In review': 'amber' })[value] || 'slate');
}

function riskBadge(value) {
  const label = value >= workspace.config.threshold ? 'High' : value >= 6 ? 'Moderate' : 'Low';
  return badge(label + ' · ' + value, { High:'red', Moderate:'amber', Low:'green' }[label]);
}

function heading(title, description, action = '') {
  return '<div class="heading"><div><h1>' + title + '</h1><p>' + description + '</p></div>' + action + '</div>';
}

function button(label, action, variant = 'secondary') {
  return '<button type="button" class="button ' + variant + '" data-action="' + action + '">' + label + '</button>';
}

function siteControl() {
  return '<label class="inline-field"><span>Site</span><select data-filter="site">' + options(['All sites', ...sites], selectedSite) + '</select></label>';
}

function filters(placeholder, statuses) {
  return '<div class="filters"><label class="search"><span class="sr-only">Search records</span><input type="search" data-filter="search" placeholder="' + placeholder + '" value="' + html(query) + '"></label>' +
    siteControl() + (statuses ? '<label class="inline-field"><span>Status</span><select data-filter="status">' + options(['All statuses', ...statuses], status) + '</select></label>' : '') + '</div>';
}

function table(headers, rows, empty = 'No records match the current filters.') {
  return '<div class="table-scroll" tabindex="0" role="region" aria-label="Results table"><table><thead><tr>' +
    headers.map(label => '<th scope="col">' + html(label) + '</th>').join('') +
    '</tr></thead><tbody>' +
    (rows.length ? rows.map(fields => '<tr>' + fields.map(value => '<td>' + value + '</td>').join('') + '</tr>').join('')
      : '<tr><td class="empty" colspan="' + headers.length + '">' + html(empty) + '</td></tr>') + '</tbody></table></div>';
}

function recordLink(title, id, type) {
  return '<button type="button" class="record-link" data-action="' + type + '" data-id="' + html(id) + '">' + html(title) + '</button><small class="table-note">' + html(id) + '</small>';
}

function incidentRows(rows) {
  return rows.map(row => [
    recordLink(row.title, row.id, 'incident-detail'), html(row.site), html(row.type), riskBadge(row.score), statusBadge(row.status), shortDate(row.date)
  ]);
}

function metric(label, number, detail, link, accent = '') {
  return '<a class="metric card ' + accent + '" href="#' + link + '"><span class="metric-label">' + label + '</span>' +
    '<strong>' + number + '</strong><span class="metric-note">' + detail + '</span><span class="metric-arrow" aria-hidden="true"></span></a>';
}

function trend(incidents) {
  const buckets = [{ start: -27, end: -21 }, { start: -20, end: -14 }, { start: -13, end: -7 }, { start: -6, end: 0 }];
  const series = buckets.map(({ start, end }) => {
    const records = incidents.filter(row => row.date >= day(start) && row.date <= day(end));
    return { all: records.length, high: records.filter(row => row.score >= workspace.config.threshold).length, date: shortDate(day(start)) };
  });
  const peak = Math.max(4, ...series.map(x => x.all));
  return '<div class="chart">' + series.map(({ all, high, date }) => '<div class="bar-col" aria-label="' + date + ', ' + all + ' incidents, ' + high + ' high risk">' +
    '<div class="bar-track"><div class="bar" style="--all:' + all / peak * 100 + '%"><span>' + all + '</span><i style="--high:' + (all ? high / all * 100 : 0) + '%"></i></div></div>' +
    '<span class="bar-date">' + date + '</span></div>').join('') + '</div>';
}

function renderOverview() {
  const incidents = currentRecords(workspace.incidents);
  const actions = currentRecords(workspace.actions);
  const inspections = currentRecords(workspace.inspections);
  const overdue = actions.filter(isOverdue).length;
  const due = actions.filter(isOpen).sort((a, b) => a.due.localeCompare(b.due)).slice(0, 4);

  return heading('Safety overview', 'Track what happened, what needs attention, and who owns the follow-up.',
      button('＋ Report incident', 'new-incident', 'primary')) +
    '<div class="overview-strip"><div class="scope">' + siteControl() + '</div><span class="period">Workspace snapshot · ' + shortDate(day()) + '</span></div>' +
    '<section class="metrics" aria-label="Key measures">' +
    metric('Open incidents', incidents.filter(isOpen).length, incidents.filter(row => isOpen(row) && row.score >= workspace.config.threshold).length + ' high risk', 'incidents') +
    metric('Inspections logged', inspections.length, inspections.reduce((total, row) => total + row.findings, 0) + ' findings recorded', 'inspections') +
    metric('Open actions', actions.filter(isOpen).length, actions.filter(row => row.status === 'In progress').length + ' in progress', 'actions') +
    metric('Overdue actions', overdue, overdue ? 'Past assigned due date' : 'No overdue follow-ups', 'actions', overdue ? 'attention' : '') +
    '</section><div class="overview-grid"><section class="card panel trend-panel"><div class="panel-head"><div><h2>Incident activity</h2><p>Reports filed by week of occurrence</p></div><span class="period-tag">Last 28 days</span></div>' +
    trend(incidents) + '<div class="legend"><span><i></i>All incidents</span><span><i></i>High risk</span></div></section>' +
    '<section class="card panel"><div class="panel-head"><div><h2>Action queue</h2><p>Open items ordered by due date</p></div><a href="#actions" class="text-link">View all</a></div>' +
    (due.length ? '<ul class="queue">' + due.map(row => '<li><div>' + recordLink(row.title, row.id, 'action-detail') + '<span class="queue-owner">' + html(row.owner) + '</span></div>' +
      badge(shortDate(row.due), isOverdue(row) ? 'red' : 'slate') + '</li>').join('') + '</ul>' : '<p class="empty">No open actions for this site.</p>') +
    '</section></div><section class="card records"><div class="panel-head"><div><h2>Recent incidents</h2><p>Latest incident reports across your selected scope</p></div><a href="#incidents" class="text-link">View register</a></div>' +
    table(['Incident','Site','Type','Risk','Status','Occurred'], incidentRows(incidents.slice(0, 5))) + '</section>';
}

function listingContent() {
  if (page === 'incidents') {
    return table(['Incident','Site','Type','Risk','Status','Occurred'], incidentRows(shownRecords(workspace.incidents)));
  }
  if (page === 'inspections') {
    return table(['Inspection','Site','Inspector','Findings','Completed'], shownRecords(workspace.inspections).map(row => [
      recordLink('Site inspection', row.id, 'inspection-detail'), html(row.site), html(row.inspector),
      badge(row.findings ? row.findings + ' findings' : 'No findings', row.findings ? 'amber' : 'green'), shortDate(row.date)
    ]));
  }
  return table(['Corrective action','Site','Owner','Priority','Due','Status'], shownRecords(workspace.actions).map(row => [
    recordLink(row.title, row.id, 'action-detail'), html(row.site), html(row.owner), badge(row.priority, row.priority === 'High' ? 'red' : 'slate'),
    isOverdue(row) ? badge(shortDate(row.due) + ' · Overdue', 'red') : shortDate(row.due), statusBadge(row.status)
  ]));
}

function renderList() {
  const specs = {
    incidents: ['Incident register', 'Capture and review incident reports across your sites.', '＋ Report incident', 'new-incident', 'Search incidents', incidentStatuses],
    inspections: ['Inspections', 'Run a site checklist and route failed checks to corrective actions.', '＋ Run inspection', 'new-inspection', 'Search inspections', null],
    actions: ['Corrective actions', 'Assign owners, monitor due dates, and close out follow-ups.', '＋ New action', 'new-action', 'Search action, owner, or ID', [...actionStatuses, 'Overdue']]
  };
  const [title, description, label, action, placeholder, statuses] = specs[page];
  return heading(title, description, page !== 'actions' || role === 'lead' ? button(label, action, 'primary') : '') +
    '<section class="card records">' + filters(placeholder, statuses) + '<div id="listing-content">' + listingContent() + '</div></section>';
}

function renderReport() {
  return heading('Site reports', 'Review incident, inspection, and corrective action totals by site.') +
    '<section class="card records"><div class="filters report-filters">' + siteControl() +
    '<div class="cluster">' + button('Run report', 'run-report') + button('Download CSV ↓', 'download-report', 'primary') + '</div></div>' +
    '<div id="report-content" aria-live="polite"><p class="empty">Loading report…</p></div></section>' +
    '<div class="note"><strong>Report scope</strong><p>Reports run a SQL aggregation on the records in this browser workspace. The CSV opens in Excel.</p></div>';
}

const xmlUrl = '/bayline-config.xml';
const apiExamples = [
  ['health', 'Check service health', 'GET'],
  ['seed', 'Get sample records', 'GET'],
  ['incident-preview', 'Preview incident and follow-up', 'POST'],
  ['config-preview', 'Validate XML settings', 'POST'],
  ['site-report', 'Run SQL site report', 'GET'],
  ['report-csv', 'Export sample site report', 'GET']
];

function renderConfiguration() {
  const { site, owner, threshold, dueDays, field } = workspace.config;
  if (role !== 'lead') return '<section class="card panel"><h2>Safety Lead access</h2><p>Switch to Safety Lead to edit or import workspace settings.</p></section>';
  return '<div class="studio-grid"><form id="config-form" class="card panel"><div class="panel-head"><div><h2>Workspace settings</h2><p>Set defaults and tune how new follow-ups are created.</p></div></div>' +
    '<div class="form-grid">' +
    '<label>Default site<select name="site">' + options(sites, site) + '</select></label>' +
    '<label>Default action owner<select name="owner">' + options(owners, owner) + '</select></label>' +
    '<label>High-risk threshold<input name="threshold" type="number" min="1" max="25" value="' + threshold + '" required></label>' +
    '<label>Follow-up due in days<input name="dueDays" type="number" min="1" max="90" value="' + dueDays + '" required></label>' +
    '<label>Custom incident field<select name="key">' + options(['workOrder','department','shift','assetTag'], field.key) + '</select></label>' +
    '<label>Display label<input name="label" maxlength="45" value="' + html(field.label) + '" required></label></div>' +
    '<div class="check-row"><label><input type="checkbox" name="enabled"' + (field.enabled ? ' checked' : '') + '> Show field</label>' +
    '<label><input type="checkbox" name="required"' + (field.required ? ' checked' : '') + '> Require value</label></div>' +
    '<p class="hint">Risk score = severity × likelihood. At the threshold or higher, a new incident creates an assigned action.</p>' +
    '<p class="error" data-form-error role="alert"></p><button type="submit" class="button primary">Save settings</button></form>' +
    '<section class="card panel"><div class="panel-head"><div><h2>Import XML configuration</h2><p>Validate, preview, and apply a customer configuration.</p></div></div>' +
    '<label class="stack-field">Configuration XML<textarea id="xml-input" rows="8" maxlength="12000" spellcheck="false" placeholder="Paste XML or load the sample."></textarea></label>' +
    '<div class="cluster wrap">' + button('Load sample', 'sample-xml') + button('Validate XML', 'validate-xml', 'primary') + '</div>' +
    '<div id="xml-result" class="xml-result" aria-live="polite"></div></section></div>';
}

function renderImplementation() {
  return heading('Implementation', 'Configure this workspace and verify how client integrations behave.') +
    '<div class="segmented" aria-label="Implementation views">' +
    [['configuration','Configuration'], ['api','API & Postman'], ['audit','Audit activity']].map(([key, label]) =>
      '<button type="button" data-action="studio-tab" data-id="' + key + '"' + (studioTab === key ? ' aria-current="true"' : '') + '>' + label + '</button>').join('') + '</div>' +
    (studioTab === 'configuration' ? renderConfiguration() : studioTab === 'api' ?
      '<section class="card panel api-panel"><div class="panel-head"><div><h2>API test console</h2><p>Run sample requests or import the collection into Postman.</p></div></div>' +
      '<div class="api-controls"><label class="stack-field">Sample operation<select id="api-operation">' +
      apiExamples.map(([id, label, method]) => '<option value="' + id + '">' + method + ' · ' + label + '</option>').join('') + '</select></label>' +
      '<div class="cluster wrap">' + button('Run request', 'run-api', 'primary') +
      '<a class="button secondary" href="/bayline-postman.json" download>Postman collection ↓</a></div></div>' +
      '<div class="request-result" id="api-result" aria-live="polite"><p class="hint">Select an operation and run the request to inspect the response.</p></div></section>' :
      '<section class="card records"><div class="panel-head"><div><h2>Audit activity</h2><p>Recent changes in this browser workspace</p></div></div>' +
      table(['Event','Details','Time'], workspace.audit.map(row => [html(row.event), html(row.detail), html(new Date(row.at).toLocaleString())])) + '</section>') +
    '<p class="demo-notice">Demo roles and changes are local to this browser. Use fictional records only. ' +
      (role === 'lead' ? '<button type="button" class="text-link" data-action="reset">Reset demo data</button>' : '') + '</p>';
}

function render() {
  document.querySelectorAll('[data-page]').forEach(link => {
    if (link.dataset.page === page) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  });
  roleControl.value = role;
  main.innerHTML = ({
    overview: renderOverview,
    incidents: renderList,
    inspections: renderList,
    actions: renderList,
    reports: renderReport,
    implementation: renderImplementation
  })[page]();
  if (page === 'reports') refreshReport();
}

async function request(operation, { method = 'GET', body, raw = false, site } = {}) {
  const params = new URLSearchParams({ op: operation });
  if (site) params.set('site', site);
  const path = '/api/workspace?' + params;
  const response = await fetch(path, { method, body: body === undefined ? undefined : raw ? body : JSON.stringify(body),
    headers: body === undefined ? undefined : { 'Content-Type': raw ? 'application/xml' : 'application/json' } });
  const data = response.headers.get('Content-Type')?.includes('application/json') ? await response.json() : await response.text();
  if (!response.ok) throw new InputError(data?.issues || [{ message: data?.error || 'The service returned HTTP ' + response.status + '.' }]);
  return { data, status: response.status, path, method };
}

function snapshot() {
  const { incidents, inspections, actions } = workspace;
  return {
    incidents: incidents.map(({ site, status, score, date }) => ({ site, status, score, date })),
    inspections: inspections.map(({ site, findings, date }) => ({ site, findings, date })),
    actions: actions.map(({ site, status, due }) => ({ site, status, due }))
  };
}

async function refreshReport() {
  const output = document.getElementById('report-content');
  const sequence = ++reportSequence;
  output.innerHTML = '<p class="empty">Running report…</p>';
  try {
    const { data } = await request('site-report', { method:'POST', body:snapshot(), site:selectedSite });
    if (page !== 'reports' || sequence !== reportSequence || !output.isConnected) return;
    output.innerHTML = '<p class="report-timestamp">Generated as of ' + shortDate(data.asOf) + ' (UTC)</p>' +
      table(['Site','Incidents','Open incidents','Highest risk','Inspections','Findings','Open actions','Overdue actions'],
        data.rows.map(row => [html(row.site), row.incidents, row.openIncidents, row.highestRisk, row.inspections, row.findings, row.openActions, row.overdueActions]));
  } catch (error) {
    if (sequence === reportSequence && output.isConnected) output.innerHTML = '<p class="empty error">' + html(error.message) + '</p>';
  }
}

function download(data, type, filename) {
  const url = URL.createObjectURL(new Blob([data], {type}));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function showDialog(title, contents) {
  dialogTitle.textContent = title;
  dialogContent.innerHTML = contents;
  if (!dialog.open) dialog.showModal();
}

function fieldSelect(label, name, values, selected) {
  return '<label>' + label + '<select name="' + name + '">' + options(values, selected) + '</select></label>';
}

function formEnd(label) {
  return '<p class="error" data-form-error role="alert"></p><div class="dialog-actions">' +
    button('Cancel','close-dialog') + '<button type="submit" class="button primary">' + label + '</button></div></form>';
}

function newIncident() {
  const config = workspace.config;
  const field = config.field;
  showDialog('Report an incident', '<form id="incident-form"><div class="form-grid">' +
    '<label class="wide">Incident title<input name="title" required minlength="5" maxlength="100" placeholder="Briefly describe what happened"></label>' +
    fieldSelect('Site','site',sites, selectedSite === 'All sites' ? config.site : selectedSite) +
    fieldSelect('Incident type','type',incidentTypes) +
    '<label>Occurred on<input type="date" name="date" max="' + day() + '" required value="' + day() + '"></label>' +
    (field.enabled ? '<label>' + html(field.label) + '<input name="customValue" maxlength="70"' + (field.required ? ' required' : '') + '></label>' : '') +
    fieldSelect('Severity','severity',[1,2,3,4,5],3) + fieldSelect('Likelihood','likelihood',[1,2,3,4,5],3) +
    '<label class="wide">Description<textarea name="details" rows="3" minlength="10" maxlength="750" required placeholder="What was observed and what happened next?"></textarea></label></div>' +
    '<p class="hint" id="risk-hint"></p>' + formEnd('Submit incident'));
  updateRiskHint();
}

function updateRiskHint() {
  const form = document.getElementById('incident-form');
  if (!form) return;
  const score = Number(form.elements.severity.value) * Number(form.elements.likelihood.value);
  const threshold = workspace.config.threshold;
  document.getElementById('risk-hint').textContent = 'Risk score ' + score + '/25. ' +
    (score >= threshold ? 'This report creates a corrective action.' : 'Automatic action threshold: ' + threshold + '.');
}

function newInspection() {
  showDialog('Run a site inspection', '<form id="inspection-form"><div class="form-grid">' +
    fieldSelect('Site','site',sites, selectedSite === 'All sites' ? workspace.config.site : selectedSite) +
    fieldSelect('Inspector','inspector',owners,workspace.config.owner) + '</div>' +
    '<fieldset class="checklist"><legend>Inspection checklist</legend>' + inspectionChecks.map((check,index) =>
      '<div class="checklist-row"><span>' + html(check) + '</span><select aria-label="' + html(check) + '" name="check' + index + '">' + options(['Pass','Fail','N/A']) + '</select></div>').join('') +
    '</fieldset><p class="hint">Each failed check creates one corrective action.</p>' + formEnd('Complete inspection'));
}

function newAction() {
  showDialog('Create corrective action', '<form id="action-form"><div class="form-grid">' +
    '<label class="wide">Action title<input name="title" minlength="5" maxlength="100" required></label>' +
    fieldSelect('Site','site',sites, selectedSite === 'All sites' ? workspace.config.site : selectedSite) +
    fieldSelect('Owner','owner',owners,workspace.config.owner) +
    fieldSelect('Priority','priority',['High','Medium','Low'],'Medium') +
    '<label>Due date<input type="date" name="due" value="' + day(7) + '" min="' + day() + '" required></label></div>' + formEnd('Create action'));
}

function detailsList(rows) {
  return '<dl class="detail-grid">' + rows.map(([name, value]) => '<div><dt>' + html(name) + '</dt><dd>' + html(value) + '</dd></div>').join('') + '</dl>';
}

function recordStatusForm(type, id, values, current) {
  if (role !== 'lead') return '';
  return '<form id="status-form" data-id="' + html(id) + '" data-type="' + type + '">' +
    '<div class="cluster status-control">' + fieldSelect('Update status','status',values,current) +
    '<button type="submit" class="button primary">Save status</button></div><p class="error" data-form-error role="alert"></p></form>';
}

function showRecord(type, id) {
  if (type === 'incident-detail') {
    const row = workspace.incidents.find(item => item.id === id);
    if (!row) return;
    const matchingActions = workspace.actions.filter(action => action.source === row.id);
    showDialog(row.title, detailsList([
      ['ID', row.id], ['Site', row.site], ['Type', row.type], ['Occurred', shortDate(row.date)], ['Risk score', row.score + '/25'],
      ['Status', row.status], ...(row.customValue ? [[row.customLabel || 'Custom field', row.customValue]] : [])
    ]) + '<p class="description">' + html(row.details) + '</p>' +
      (matchingActions.length ? '<p class="hint">Linked corrective actions: ' + matchingActions.map(action => '<button type="button" class="text-link" data-action="action-detail" data-id="' + html(action.id) + '">' + html(action.id) + '</button>').join(', ') + '</p>' : '') +
      recordStatusForm('incident', row.id, incidentStatuses, row.status));
  } else if (type === 'inspection-detail') {
    const row = workspace.inspections.find(item => item.id === id);
    if (!row) return;
    const matchingActions = workspace.actions.filter(action => action.source === row.id);
    showDialog('Site inspection', detailsList([['ID',row.id], ['Site',row.site], ['Inspector',row.inspector], ['Completed',shortDate(row.date)]]) +
      table(['Inspection check','Result'], row.results.map(check => [html(check.check), badge(check.result, check.result === 'Fail' ? 'red' : check.result === 'Pass' ? 'green' : 'slate')])) +
      (matchingActions.length ? '<p class="hint">Linked corrective actions: ' + matchingActions.map(action => '<button type="button" class="text-link" data-action="action-detail" data-id="' + html(action.id) + '">' + html(action.id) + '</button>').join(', ') + '</p>' : ''));
  } else {
    const row = workspace.actions.find(item => item.id === id);
    if (!row) return;
    showDialog(row.title, detailsList([['ID',row.id],['Source',row.source],['Site',row.site],['Owner',row.owner],
      ['Due',shortDate(row.due)],['Priority',row.priority],['Status',row.status]]) + recordStatusForm('action', row.id, actionStatuses, row.status));
  }
}

async function sampleXml() {
  const response = await fetch(xmlUrl);
  if (!response.ok) throw new Error('The XML sample could not be loaded.');
  return response.text();
}

async function validateXml() {
  const input = document.getElementById('xml-input');
  const result = document.getElementById('xml-result');
  const submitted = input.value;
  xmlCandidate = null;
  result.textContent = 'Validating…';
  try {
    const { data } = await request('config-preview', { method:'POST', body:submitted, raw:true });
    if (!result.isConnected || input.value !== submitted) return;
    xmlCandidate = { text: submitted, config: data.config };
    const { site, owner, threshold, dueDays, field } = data.config;
    result.innerHTML = '<div class="preview-title">' + badge('Valid XML', 'green') + '<strong>Configuration preview</strong></div>' +
      detailsList([['Default site',site],['Action owner',owner],['Risk threshold',threshold],['Due window',dueDays + ' days'],
        ['Custom field',field.enabled ? field.label + (field.required ? ' (required)' : ' (optional)') : 'Disabled']]) +
      button('Apply configuration','apply-xml','primary');
  } catch (error) {
    if (result.isConnected && input.value === submitted) result.innerHTML = '<p class="error">' + html(error.message) + '</p>';
  }
}

function incidentExample() {
  return { title:'Demo near miss at staging lane', site:sites[0], type:'Near miss', date:day(), severity:4, likelihood:4,
    details:'Synthetic scenario used to validate risk scoring and corrective action routing.', customValue:'DEMO-101' };
}

async function runApi() {
  const result = document.getElementById('api-result');
  const operation = document.getElementById('api-operation').value;
  const current = apiExamples.find(example => example[0] === operation);
  if (!current) return;
  result.textContent = 'Sending request…';
  try {
    const args = { method:current[2] };
    if (operation === 'config-preview') Object.assign(args, { body:await sampleXml(), raw:true });
    if (operation === 'incident-preview') args.body = { incident:incidentExample() };
    const response = await request(operation, args);
    if (!result.isConnected) return;
    const content = typeof response.data === 'string' ? response.data : JSON.stringify(response.data, null, 2);
    result.innerHTML = '<div class="api-status">' + badge('HTTP ' + response.status,'green') + '<code>' + html(response.method + ' ' + response.path) +
      '</code></div><pre tabindex="0" aria-label="API response">' + html(content) + '</pre>';
  } catch (error) {
    if (result.isConnected) result.innerHTML = '<p class="error">' + html(error.message) + '</p>';
  }
}

function finish(event, detail, message) {
  const persisted = save(event, detail);
  if (dialog.open) dialog.close();
  render();
  if (persisted) announce(message);
}

async function onSubmit(event) {
  const form = event.target;
  if (!(form instanceof HTMLFormElement)) return;
  event.preventDefault();
  const submit = form.querySelector('[type=submit]');
  const errorNode = form.querySelector('[data-form-error]');
  const values = Object.fromEntries(new FormData(form));
  if (submit.disabled) return;
  submit.disabled = true;
  errorNode.textContent = '';
  try {
    if (form.id === 'incident-form') {
      const { data } = await request('incident-preview', { method:'POST', body:{ incident:values, config:workspace.config } });
      if (!form.isConnected || !dialog.open) return;
      const incident = { ...data.incident, customLabel:workspace.config.field.label };
      workspace.incidents.unshift(incident);
      if (data.action) workspace.actions.unshift(data.action);
      finish('Incident submitted', incident.id + ' at ' + incident.site, data.action ? 'Incident saved and corrective action assigned.' : 'Incident saved.');
    } else if (form.id === 'inspection-form') {
      const { inspection, actions } = buildInspection(values, workspace.config);
      workspace.inspections.unshift(inspection);
      workspace.actions.unshift(...actions);
      finish('Inspection completed', inspection.id + ' · ' + actions.length + ' findings', actions.length + ' follow-up actions created.');
    } else if (form.id === 'action-form' && role === 'lead') {
      const action = buildAction(values);
      workspace.actions.unshift(action);
      finish('Action assigned', action.id + ' assigned to ' + action.owner, 'Corrective action saved.');
    } else if (form.id === 'status-form' && role === 'lead') {
      const isIncident = form.dataset.type === 'incident';
      const row = (isIncident ? workspace.incidents : workspace.actions).find(item => item.id === form.dataset.id);
      if (!row || !(isIncident ? incidentStatuses : actionStatuses).includes(values.status)) return;
      const previous = row.status;
      row.status = values.status;
      finish('Status updated', row.id + ' · ' + previous + ' → ' + row.status, 'Status updated.');
    } else if (form.id === 'config-form' && role === 'lead') {
      const { data } = await request('config-validate', { method:'POST', body:{
        site:values.site, owner:values.owner, threshold:Number(values.threshold), dueDays:Number(values.dueDays),
        field:{ key:values.key, label:values.label, enabled:values.enabled === 'on', required:values.required === 'on' }
      } });
      if (role !== 'lead' || !form.isConnected) return;
      workspace.config = data.config;
      finish('Workspace settings updated', data.config.site + ' · threshold ' + data.config.threshold, 'Workspace settings saved.');
    }
  } catch (error) {
    if (errorNode.isConnected) errorNode.textContent = error.message;
  } finally {
    submit.disabled = false;
  }
}

async function buttonAction(event) {
  const control = event.target.closest('[data-action]');
  if (!control) return;
  const { action, id } = control.dataset;
  try {
    if (action === 'new-incident') newIncident();
    else if (action === 'new-inspection') newInspection();
    else if (action === 'new-action' && role === 'lead') newAction();
    else if (['incident-detail','inspection-detail','action-detail'].includes(action)) showRecord(action, id);
    else if (action === 'close-dialog') dialog.close();
    else if (action === 'run-report') await refreshReport();
    else if (action === 'download-report' && !reportBusy) {
      reportBusy = true;
      control.disabled = true;
      try {
        const { data } = await request('report-csv', { method:'POST', body:snapshot(), site:selectedSite });
        download(data, 'text/csv;charset=utf-8', 'bayline-ehs-site-report.csv');
        announce('Site report downloaded.');
      } finally {
        reportBusy = false;
        control.disabled = false;
      }
    } else if (action === 'studio-tab') {
      studioTab = id;
      xmlCandidate = null;
      render();
      main.querySelector('[data-id="' + id + '"]')?.focus();
    } else if (action === 'sample-xml' && role === 'lead') {
      const input = document.getElementById('xml-input');
      input.value = await sampleXml();
      if (input.isConnected) {
        xmlCandidate = null;
        document.getElementById('xml-result').textContent = '';
        input.focus();
      }
    } else if (action === 'validate-xml' && role === 'lead') {
      control.disabled = true;
      try { await validateXml(); } finally { control.disabled = false; }
    } else if (action === 'apply-xml' && role === 'lead' && xmlCandidate?.text === document.getElementById('xml-input')?.value) {
      workspace.config = xmlCandidate.config;
      xmlCandidate = null;
      finish('XML configuration applied', workspace.config.site + ' · ' + workspace.config.field.label, 'XML configuration applied.');
    } else if (action === 'run-api') {
      control.disabled = true;
      try { await runApi(); } finally { control.disabled = false; }
    } else if (action === 'reset' && role === 'lead') {
      showDialog('Reset demo data?', '<p class="description">This replaces the records and settings saved in this browser with the sample workspace.</p>' +
        '<div class="dialog-actions">' + button('Cancel','close-dialog') + button('Reset workspace','confirm-reset','primary') + '</div>');
    } else if (action === 'confirm-reset' && role === 'lead') {
      workspace = seedWorkspace();
      finish('Workspace reset', 'Sample records restored.', 'Demo workspace reset.');
    }
  } catch (error) {
    announce(error.message);
  }
}

function renderListingOnly() {
  const listing = document.getElementById('listing-content');
  if (listing) listing.innerHTML = listingContent();
}

main.addEventListener('input', event => {
  if (event.target.dataset.filter === 'search') {
    query = event.target.value;
    renderListingOnly();
  } else if (event.target.id === 'xml-input') {
    xmlCandidate = null;
    document.getElementById('xml-result').textContent = '';
  }
});

main.addEventListener('change', event => {
  if (event.target.dataset.filter === 'site') {
    selectedSite = event.target.value;
    if (page === 'reports') refreshReport();
    else if (page === 'overview') {
      render();
      main.querySelector('[data-filter=site]').focus();
    } else renderListingOnly();
  } else if (event.target.dataset.filter === 'status') {
    status = event.target.value;
    renderListingOnly();
  }
});

dialog.addEventListener('change', updateRiskHint);
for (const node of [main, dialog]) {
  node.addEventListener('click', buttonAction);
  node.addEventListener('submit', onSubmit);
}
document.getElementById('dialog-close').addEventListener('click', () => dialog.close());
roleControl.addEventListener('change', () => {
  role = roleControl.value;
  xmlCandidate = null;
  render();
});
window.addEventListener('hashchange', () => {
  if (location.hash === '#main') {
    main.focus();
    return;
  }
  page = activePage();
  query = '';
  status = 'All statuses';
  xmlCandidate = null;
  render();
  main.focus({ preventScroll:true });
  window.scrollTo(0, 0);
});
render();
