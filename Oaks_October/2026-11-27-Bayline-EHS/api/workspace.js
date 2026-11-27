import { InputError, buildIncident, day, defaultConfig, seedWorkspace } from '../public/domain.js';
import { parseConfiguration, validateConfig } from '../lib/config.mjs';
import { reportCsv, runReport } from '../lib/report.mjs';

const bodyLimit = 180_000;
const operations = {
  health: ['GET'],
  seed: ['GET'],
  'incident-preview': ['POST'],
  'config-validate': ['POST'],
  'config-preview': ['POST'],
  'site-report': ['GET', 'POST'],
  'report-csv': ['GET', 'POST']
};

function send(res, status, body) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(body));
}

function invalid(status, field, message) {
  const error = new InputError([{ field, message }]);
  error.status = status;
  return error;
}

async function readBody(req, format) {
  const type = (req.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
  if (format === 'xml' ? !['application/xml', 'text/xml'].includes(type) : type !== 'application/json') {
    throw invalid(415, 'content-type', 'Send ' + (format === 'xml' ? 'application/xml' : 'application/json') + '.');
  }
  const max = format === 'xml' ? 12000 : bodyLimit;
  if (Number(req.headers['content-length']) > max) throw invalid(413, 'body', 'The request body is too large.');
  let body = req.body;
  if (body === undefined) {
    const chunks = [];
    let bytes = 0;
    for await (const chunk of req) {
      bytes += Buffer.byteLength(chunk);
      if (bytes > max) throw invalid(413, 'body', 'The request body is too large.');
      chunks.push(Buffer.from(chunk));
    }
    body = Buffer.concat(chunks).toString('utf8');
  }
  if (Buffer.isBuffer(body)) body = body.toString('utf8');
  if (typeof body === 'string' && Buffer.byteLength(body) > max) throw invalid(413, 'body', 'The request body is too large.');
  if (format === 'xml') return body;
  try {
    const value = typeof body === 'string' ? JSON.parse(body) : body;
    if (!value || Array.isArray(value) || typeof value !== 'object') throw new Error('Expected JSON object');
    return value;
  } catch {
    throw invalid(400, 'body', 'Send a valid JSON object.');
  }
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  const params = new URL(req.url, 'https://bayline.invalid').searchParams;
  const operation = params.get('op') || 'health';
  if (!Object.hasOwn(operations, operation)) return send(res, 404, { error: 'Unknown operation.' });
  if (!operations[operation].includes(req.method)) {
    res.setHeader('Allow', operations[operation].join(', '));
    return send(res, 405, { error: 'Method not supported for this operation.' });
  }

  try {
    if (operation === 'health') return send(res, 200, { service: 'Bayline EHS', status: 'ok', data: 'synthetic demo', storage: 'browser workspace' });
    if (operation === 'seed') return send(res, 200, seedWorkspace());
    if (operation === 'config-preview') return send(res, 200, { config: parseConfiguration(await readBody(req, 'xml')) });
    if (operation === 'config-validate') return send(res, 200, { config: validateConfig(await readBody(req, 'json')) });
    if (operation === 'incident-preview') {
      const { incident, config } = await readBody(req, 'json');
      return send(res, 200, buildIncident(incident, config === undefined ? defaultConfig : validateConfig(config)));
    }

    const snapshot = req.method === 'POST' ? await readBody(req, 'json') : seedWorkspace();
    const site = params.get('site') || 'All sites';
    const asOf = day();
    const rows = runReport(snapshot, site, asOf);
    if (operation === 'report-csv') {
      res.statusCode = 200;
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="bayline-ehs-site-report.csv"');
      return res.end(reportCsv(rows));
    }
    return send(res, 200, { asOf, site, rows });
  } catch (error) {
    if (error instanceof InputError) return send(res, error.status || 422, { error: 'Validation failed.', issues: error.issues });
    return send(res, 500, { error: 'The workspace could not process this request.' });
  }
}
