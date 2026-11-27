import { SaxesParser } from 'saxes';
import { InputError, sites, owners } from '../public/domain.js';

const invalid = (field, message) => new InputError([{ field, message }]);

export function validateConfig(input) {
  const field = input?.field;
  const threshold = input?.threshold;
  const dueDays = input?.dueDays;
  if (!sites.includes(input?.site)) throw invalid('site', 'Choose an existing site.');
  if (!owners.includes(input?.owner)) throw invalid('owner', 'Choose an existing action owner.');
  if (!Number.isInteger(threshold) || threshold < 1 || threshold > 25) throw invalid('threshold', 'Enter a risk threshold from 1 to 25.');
  if (!Number.isInteger(dueDays) || dueDays < 1 || dueDays > 90) throw invalid('dueDays', 'Enter a follow-up window from 1 to 90 days.');
  if (!['workOrder', 'department', 'shift', 'assetTag'].includes(field?.key)) throw invalid('field.key', 'Use workOrder, department, shift, or assetTag as the custom field key.');
  if (typeof field?.label !== 'string' || !field.label.trim() || field.label.trim().length > 45) throw invalid('field.label', 'Enter a field label of 1–45 characters.');
  if (typeof field.enabled !== 'boolean' || typeof field.required !== 'boolean' || (!field.enabled && field.required)) {
    throw invalid('field.required', 'A required field must be enabled.');
  }
  return { site: input.site, owner: input.owner, threshold, dueDays, field: { key: field.key, label: field.label.trim(), enabled: field.enabled, required: field.required } };
}

export function parseConfiguration(xml) {
  if (typeof xml !== 'string' || !xml.trim() || Buffer.byteLength(xml) > 12000) throw invalid('xml', 'Send an XML document of up to 12 KB.');
  const parser = new SaxesParser();
  const children = Object.create(null);
  const expected = { routing: ['site', 'owner'], risk: ['threshold', 'dueDays'], field: ['key', 'label', 'enabled', 'required'] };
  let depth = 0;
  let seenRoot = false;

  parser.on('doctype', () => { throw invalid('xml', 'Configuration XML cannot include a DTD.'); });
  parser.on('error', () => { throw invalid('xml', 'The XML is malformed. Check tag names, quotes, and closing tags.'); });
  parser.on('text', content => {
    if (content.trim()) throw invalid('xml', 'Configuration values belong in attributes.');
  });
  parser.on('cdata', () => { throw invalid('xml', 'CDATA is not supported in workspace settings.'); });
  parser.on('opentag', ({ name, attributes }) => {
    depth += 1;
    if (depth === 1) {
      if (seenRoot || name !== 'workspace' || attributes.version !== '1' || Object.keys(attributes).length !== 1) {
        throw invalid('xml', 'Use a single workspace root with version="1".');
      }
      seenRoot = true;
      return;
    }
    if (depth !== 2 || !Object.hasOwn(expected, name) || Object.hasOwn(children, name)) {
      throw invalid('xml', 'Use one routing, risk, and field element inside workspace.');
    }
    if (Object.keys(attributes).length !== expected[name].length || expected[name].some(key => typeof attributes[key] !== 'string')) {
      throw invalid(name, 'Check the attributes on the ' + name + ' element.');
    }
    children[name] = attributes;
  });
  parser.on('closetag', () => { depth -= 1; });
  parser.write(xml).close();
  if (Object.keys(children).length !== 3) throw invalid('xml', 'Include routing, risk, and field elements.');

  const toBoolean = (value, path) => {
    if (!['true', 'false'].includes(value)) throw invalid(path, 'Use true or false.');
    return value === 'true';
  };
  const { routing, risk, field } = children;
  return validateConfig({
    site: routing.site, owner: routing.owner, threshold: Number(risk.threshold), dueDays: Number(risk.dueDays),
    field: { key: field.key, label: field.label, enabled: toBoolean(field.enabled, 'field.enabled'), required: toBoolean(field.required, 'field.required') }
  });
}
