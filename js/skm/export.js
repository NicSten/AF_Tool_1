// Writes the SKM network built by model.js as Data Exchange CSV files.
// Returns [{ name, text }] so the caller can put them in a ZIP (or tests can read them).

import { csvCell } from '../csv.js';
import { FILES } from './columns.js';
import { buildNetwork } from './model.js';

// No byte-order mark: a BOM would become part of the first header name for
// importers that expect plain ASCII/UTF-8 headers.
const toCsv = (rows) => rows.map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n';

export function skmFiles(pins, options) {
  const { records, issues } = buildNetwork(pins, options);
  const files = [];
  for (const [kind, { file, columns }] of Object.entries(FILES)) {
    const list = records[kind];
    if (!list.length) continue;
    list.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
    files.push({ name: file, text: toCsv([columns.map(([h]) => h), ...list.map((r) => columns.map(([, k]) => r[k] ?? ''))]) });
  }
  const order = { error: 0, warning: 1, info: 2 };
  issues.sort((a, b) => order[a.severity] - order[b.severity] || String(a.tag).localeCompare(String(b.tag), undefined, { numeric: true }));
  files.push({ name: 'Issues.csv', text: toCsv([['Severity', 'Device', 'Problem'], ...issues.map((i) => [i.severity, i.tag, i.message])]) });
  const errors = issues.filter((i) => i.severity === 'error').length;
  files.push({ name: 'README.txt', text: [
    'SKM PowerTools Data Exchange files from AF Field',
    '',
    `Errors: ${errors}. Fix every row marked "error" in Issues.csv before importing.`,
    'Import order: Bus, then Utility/Generator, Transformer2, Cable, ProtectiveDevice, InductionMotor.',
    'Column headers are provisional until checked against a PTW Data Exchange export (see js/skm/columns.js).',
    'Devices matched to EXAMPLE library entries must be checked against your SKM library.',
    '',
  ].join('\r\n') });
  return { files, issues, errors };
}
