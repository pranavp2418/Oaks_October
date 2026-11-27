export const sites = ['Houston Plant', 'Pasadena Warehouse', 'Baytown Service Yard'];
export const incidentTypes = ['Near miss', 'Injury', 'Environmental', 'Property damage'];
export const incidentStatuses = ['Open', 'In review', 'Closed'];
export const actionStatuses = ['Open', 'In progress', 'Closed'];
export const inspectionChecks = ['Access routes', 'Equipment condition', 'Housekeeping', 'Storage & labeling'];
export const owners = ['Riley Chen', 'Morgan Reed', 'Alex Rivera'];
export const defaultConfig = {
  site: 'Houston Plant',
  owner: 'Riley Chen',
  threshold: 12,
  dueDays: 7,
  field: { key: 'workOrder', label: 'Work order', enabled: true, required: false }
};

export function day(offset = 0) {
  return new Date(Date.now() + offset * 86400000).toISOString().slice(0, 10);
}

function datePlus(date, offset) {
  return new Date(Date.parse(date + 'T00:00:00Z') + offset * 86400000).toISOString().slice(0, 10);
}

function makeId(prefix) {
  return prefix + '-' + globalThis.crypto.randomUUID().slice(0, 8).toUpperCase();
}

export class InputError extends Error {
  constructor(issues) {
    super(issues[0]?.message || 'Check the submitted fields.');
    this.issues = issues;
  }
}

export function validateIncident(input, config = defaultConfig) {
  const issues = [];
  const check = (field, condition, message) => {
    if (!condition) issues.push({ field, message });
  };
  const title = typeof input?.title === 'string' ? input.title.trim() : '';
  const details = typeof input?.details === 'string' ? input.details.trim() : '';
  const customValue = typeof input?.customValue === 'string' ? input.customValue.trim() : '';
  const severity = Number(input?.severity);
  const likelihood = Number(input?.likelihood);
  const date = input?.date;
  const validDate = typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date) &&
    Number.isFinite(Date.parse(date)) && new Date(date).toISOString().slice(0, 10) === date && date <= day();
  check('title', title.length >= 5 && title.length <= 100, 'Enter a title of 5–100 characters.');
  check('site', sites.includes(input?.site), 'Choose a site in this workspace.');
  check('type', incidentTypes.includes(input?.type), 'Choose a supported incident type.');
  check('date', validDate, 'Enter a valid occurrence date on or before today.');
  check('severity', Number.isInteger(severity) && severity >= 1 && severity <= 5, 'Severity must be an integer from 1 to 5.');
  check('likelihood', Number.isInteger(likelihood) && likelihood >= 1 && likelihood <= 5, 'Likelihood must be an integer from 1 to 5.');
  check('details', details.length >= 10 && details.length <= 750, 'Enter a description of 10–750 characters.');
  if (config.field.enabled) check(config.field.key, customValue.length <= 70 && (!config.field.required || customValue.length > 0), 'Check the ' + config.field.label.toLowerCase() + ' value (maximum 70 characters).');
  if (issues.length) throw new InputError(issues);
  return { title, details, site: input.site, type: input.type, date, severity, likelihood, customValue: config.field.enabled ? customValue : '' };
}

export function buildIncident(input, config = defaultConfig) {
  const values = validateIncident(input, config);
  const incident = { ...values, id: makeId('INC'), status: 'Open', score: values.severity * values.likelihood };
  const action = incident.score >= config.threshold
    ? { id: makeId('ACT'), source: incident.id, title: 'Review: ' + incident.title, site: incident.site, owner: config.owner, due: datePlus(day(), config.dueDays), status: 'Open', priority: 'High' }
    : null;
  return { incident, action };
}

export function buildInspection(input, config) {
  const results = inspectionChecks.map((check, index) => ({ check, result: input['check' + index] }));
  if (!sites.includes(input.site) || !owners.includes(input.inspector) || results.some(({ result }) => !['Pass', 'Fail', 'N/A'].includes(result))) {
    throw new InputError([{ field: 'checks', message: 'Choose a site, an inspector, and a result for every check.' }]);
  }
  const id = makeId('INS');
  const actions = results.filter(r => r.result === 'Fail').map(r => ({
    id: makeId('ACT'), source: id, title: 'Follow up: ' + r.check, site: input.site, owner: config.owner,
    due: datePlus(day(), config.dueDays), status: 'Open', priority: 'Medium'
  }));
  return {
    inspection: { id, site: input.site, date: day(), inspector: input.inspector, results, findings: actions.length },
    actions
  };
}

export function buildAction(input) {
  const title = typeof input.title === 'string' ? input.title.trim() : '';
  const due = input.due;
  const validDate = typeof due === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(due) &&
    Number.isFinite(Date.parse(due)) && new Date(due).toISOString().slice(0, 10) === due;
  if (title.length < 5 || title.length > 100 || !sites.includes(input.site) || !owners.includes(input.owner) ||
      !['High', 'Medium', 'Low'].includes(input.priority) || !validDate || due < day()) {
    throw new InputError([{ field: 'action', message: 'Enter a title, site, owner, priority, and a due date on or after today.' }]);
  }
  return { id: makeId('ACT'), source: 'Manual', title, site: input.site, owner: input.owner, due, status: 'Open', priority: input.priority };
}

export function seedWorkspace() {
  const incidentRows = [
    ['INC-1048', 'Pallet shifted during forklift transfer', 0, 0, 2, 'In review', 4, 4],
    ['INC-1047', 'Coolant observed near wash station', 1, 2, 3, 'Open', 4, 3],
    ['INC-1046', 'Loading bay walkway obstructed', 1, 0, 5, 'Open', 3, 3],
    ['INC-1045', 'Hand tool damaged during setup', 2, 3, 8, 'Closed', 2, 2],
    ['INC-1044', 'Minor hand injury at packing station', 0, 1, 13, 'In review', 3, 4],
    ['INC-1043', 'Cart rolled at staging area', 2, 0, 15, 'Closed', 2, 3],
    ['INC-1042', 'Damaged storage container found', 1, 3, 17, 'Closed', 3, 2],
    ['INC-1041', 'Clutter reported near marked exit', 0, 0, 21, 'Closed', 2, 3],
    ['INC-1040', 'Leak found during routine check', 2, 2, 23, 'Closed', 4, 3],
    ['INC-1039', 'Loose step edge identified', 0, 0, 27, 'Closed', 2, 3]
  ];
  const incidents = incidentRows.map(([id, title, site, type, age, status, severity, likelihood]) => ({
    id, title, site: sites[site], type: incidentTypes[type], date: day(-age), status, severity, likelihood,
    score: severity * likelihood, details: 'Fictional training record. The site team documented the observation and reviewed the affected area.',
    customValue: ''
  }));
  const actions = [
    ['ACT-028', 'Review forklift transfer procedure', 0, 0, -2, 'In progress', 'High', 'INC-1048'],
    ['ACT-027', 'Inspect wash station containment', 1, 1, -1, 'Open', 'High', 'INC-1047'],
    ['ACT-026', 'Mark loading bay staging boundaries', 1, 2, 2, 'Open', 'Medium', 'INC-1046'],
    ['ACT-025', 'Verify packing station follow-up', 0, 0, 4, 'In progress', 'High', 'INC-1044'],
    ['ACT-024', 'Restock labeling supplies', 2, 2, 5, 'Open', 'Medium', 'INS-201'],
    ['ACT-023', 'Replace damaged storage container', 1, 1, -5, 'Closed', 'Medium', 'INC-1042']
  ].map(([id, title, site, owner, offset, status, priority, source]) => ({
    id, title, site: sites[site], owner: owners[owner], due: day(offset), status, priority, source
  }));
  const inspections = [
    ['INS-203', 0, 0, 2, []],
    ['INS-202', 1, 1, 5, []],
    ['INS-201', 2, 2, 9, [3]],
    ['INS-200', 0, 1, 16, [1, 2]]
  ].map(([id, site, inspector, age, fails]) => ({
    id, site: sites[site], inspector: owners[inspector], date: day(-age), findings: fails.length,
    results: inspectionChecks.map((check, index) => ({ check, result: fails.includes(index) ? 'Fail' : 'Pass' }))
  }));
  return { incidents, actions, inspections, config: structuredClone(defaultConfig),
    audit: [{ event: 'Demo workspace initialized', detail: 'Synthetic site records loaded.', at: new Date().toISOString() }] };
}
