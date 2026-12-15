import test from 'node:test';
import assert from 'node:assert/strict';
import { buildNetwork } from '../js/skm/model.js';
import { skmFiles } from '../js/skm/export.js';
import { matchLibrary } from '../js/skm/library.js';
import { conductorSize, volts, material, kva } from '../js/skm/parse.js';

let seq = 0;
const pin = (type, tag, presetName, fields = {}) => ({
  id: 'p' + ++seq, projectId: 'demo', type, tag, presetName, notes: '', created: seq, updated: seq,
  fields: Object.entries(fields).map(([name, value]) => ({ name, value })),
});

// The demo plant from AF-Demo-Plant-Drawings.pdf (sheet E-001).
const demo = () => [
  pin('other', 'UTIL', 'Utility', { 'Voltage (V)': '13.8 kV', 'Fault (kA)': '25', 'X/R': '15' }),
  pin('transformer', 'XFMR-1', 'Liquid filled', { kVA: '1500', 'Primary (V)': '13.8kV', 'Secondary (V)': '480Y/277', '%Z': '5.75', 'Fed from': 'UTIL' }),
  pin('breaker', 'MAIN-1', 'LV power breaker', { Manufacturer: 'Square D', Model: 'Masterpact NW', 'Frame (A)': '2000', 'Fed from': 'XFMR-1' }),
  pin('panel', 'MSB', 'Switchboard / gear', { 'Voltage (V)': '480', 'Bus (A)': '2000', 'Bus bracing (kA)': '65', 'Fed from': 'MAIN-1' }),
  pin('breaker', 'F-2', 'Molded case', { Manufacturer: 'Square D', 'Type / model': 'HDL36100', 'Frame (A)': '150', 'Trip (A)': '100A', 'Fed from': 'MSB' }),
  pin('cable', 'CBL-002', 'Feeder', { Size: '1/0 AWG', 'Sets per phase': '1', 'Material (Cu/Al)': 'Cu', 'Length (ft)': '120', From: 'F-2', To: 'PP-1A' }),
  pin('panel', 'PP-1A', 'Panelboard', { 'Voltage (V)': '480', 'Bus (A)': '225' }),
  pin('fuse', 'F-4', 'LV fuse', { Manufacturer: 'Bussmann', 'Catalog no.': 'LPJ-150SP', Amps: '150', 'Fed from': 'MSB' }),
  pin('cable', 'CBL-004', 'Feeder', { Size: '#1/0', 'Material (Cu/Al)': 'copper', 'Length (ft)': '80', From: 'F-4' }),
  pin('other', 'M-1', 'Motor', { HP: '75', 'Voltage (V)': '460', 'Fed from': 'CBL-004' }),
];

test('field values parse into SKM units', () => {
  assert.equal(volts('13.8 kV'), 13800);
  assert.equal(volts('480Y/277'), 480);
  assert.equal(volts('4.16'), 4160);
  assert.equal(conductorSize('500 kcmil'), '500');
  assert.equal(conductorSize('#4/0 AWG'), '4/0');
  assert.equal(conductorSize('12'), '12');
  assert.equal(material('Aluminum'), 'AL');
  assert.equal(material('cu'), 'CU');
  assert.equal(kva('1.5 MVA'), 1500);
});

test('library matching uses manufacturer aliases, catalog prefixes, frame and trip', () => {
  const ok = matchLibrary({ kind: 'breaker', manufacturer: 'Schneider Electric', model: 'HDL36100', frame: '150', trip: '100' });
  assert.equal(ok.status, 'matched');
  assert.equal(ok.entry.skm.manufacturer, 'SQUARE D');
  assert.equal(matchLibrary({ kind: 'breaker', manufacturer: 'Square D', model: 'HDL36100', trip: '175' }).status, 'unmatched');
  assert.equal(matchLibrary({ kind: 'breaker', manufacturer: 'Siemens', model: 'ED', trip: '100' }).status, 'unmatched');
  assert.equal(matchLibrary({ kind: 'fuse', manufacturer: 'Cooper Bussmann', model: 'LPJ-150SP', trip: '150' }).status, 'matched');
  assert.match(matchLibrary({ kind: 'breaker', manufacturer: 'Square D', model: 'HD' }).reason, /rating is blank/);
});

test('demo plant becomes a connected SKM network', () => {
  const { records, issues } = buildNetwork(demo());
  const byName = (list, name) => list.find((r) => r.name === name);

  // Utility gets a terminal bus; transformer runs from it to an added 480 V bus.
  assert.equal(byName(records.utility, 'UTIL').bus, 'UTIL-BUS');
  const x1 = byName(records.transformer, 'XFMR-1');
  assert.equal(x1.fromBus, 'UTIL-BUS');
  assert.equal(x1.primaryVolts, 13800);
  assert.equal(x1.secondaryVolts, 480);
  // MSB is fed through MAIN-1 from XFMR-1, so MSB is the transformer's secondary bus.
  assert.equal(x1.toBus, 'MSB');
  // The main breaker sits at the transformer secondary, on MSB, and feeds MSB.
  assert.equal(byName(records.pd, 'MAIN-1').bus, 'MSB');
  assert.equal(byName(records.pd, 'MAIN-1').feeds, 'MSB');

  // Feeder breaker on MSB -> cable -> PP-1A.
  const f2 = byName(records.pd, 'F-2');
  assert.equal(f2.bus, 'MSB');
  assert.equal(f2.feeds, 'CBL-002');
  assert.equal(f2.libManufacturer, 'SQUARE D');
  assert.match(f2.libStatus, /EXAMPLE/);
  const c2 = byName(records.cable, 'CBL-002');
  assert.deepEqual([c2.fromBus, c2.toBus, c2.size, c2.material], ['MSB', 'PP-1A', '1/0', 'CU']);

  // Cable straight to a motor gets a motor terminal bus.
  const c4 = byName(records.cable, 'CBL-004');
  assert.deepEqual([c4.fromBus, c4.toBus], ['MSB', 'M-1-BUS']);
  assert.equal(byName(records.motor, 'M-1').bus, 'M-1-BUS');
  assert.ok(byName(records.bus, 'M-1-BUS'));

  // MAIN-1 has no trip rating, so its library selection is flagged, not guessed.
  assert.ok(issues.some((i) => i.tag === 'MAIN-1' && i.severity === 'error' && /library/.test(i.message)));
});

test('broken connectivity is reported, never silently exported', () => {
  const pins = [
    pin('panel', 'A', 'Panelboard', { 'Voltage (V)': '208', 'Fed from': 'B' }),
    pin('panel', 'B', 'Panelboard', { 'Voltage (V)': '208', 'Fed from': 'A' }),
    pin('breaker', 'X', 'Molded case', { 'Fed from': 'NOPE' }),
    pin('other', 'G', 'Generic', {}),
  ];
  const { issues } = buildNetwork(pins);
  assert.ok(issues.some((i) => /loop/.test(i.message)));
  assert.ok(issues.some((i) => i.tag === 'X' && /NOPE/.test(i.message)));
  assert.ok(issues.some((i) => i.tag === 'G' && /not exported/.test(i.message)));
});

test('a library selection made in the field is exported as-is', () => {
  const pins = [
    pin('panel', 'P', 'Panelboard', { 'Voltage (V)': '480' }),
    pin('breaker', 'B', 'Molded case', { 'Fed from': 'P', 'SKM manufacturer': 'ABB', 'SKM type': 'MCCB', 'SKM style': 'Tmax T4' }),
  ];
  const b = buildNetwork(pins).records.pd[0];
  assert.deepEqual([b.libManufacturer, b.libType, b.libStyle, b.libStatus], ['ABB', 'MCCB', 'Tmax T4', 'picked in field']);
});

test('export writes one CSV per component type plus an issues report', () => {
  const { files, errors } = skmFiles(demo());
  const names = files.map((f) => f.name);
  for (const n of ['Bus.csv', 'Cable.csv', 'Transformer2.csv', 'ProtectiveDevice.csv', 'InductionMotor.csv', 'Utility.csv', 'Issues.csv', 'README.txt'])
    assert.ok(names.includes(n), n);
  const bus = files.find((f) => f.name === 'Bus.csv').text;
  assert.ok(bus.startsWith('Name,'), 'no BOM before the first header');
  assert.match(bus, /\r\nMSB,480,/);
  assert.ok(errors >= 1);
});
