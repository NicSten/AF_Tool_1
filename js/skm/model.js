// Turns field device pins into an SKM network: buses, branches (cables,
// transformers) between buses, protective devices on buses, and loads/sources.
//
// Connectivity comes from each device's "Fed from" field (cables may use
// "From" / "To" instead), holding the tag of the upstream device. Walking those
// links upstream gives each device the bus it hangs off. SKM needs a bus at both
// ends of every branch, so where the field data has none (a cable straight to a
// motor, a utility source) an implicit bus is created and reported.
//
// Pure functions, no DOM: tested in tests/skm.test.mjs.

import { matchLibrary, LIBRARY } from './library.js';
import { blank, conductorSize, kva, material, norm, num, volts } from './parse.js';

const BRANCH = new Set(['cable', 'transformer']);
const SOURCE = new Set(['utility', 'generator']);

// Value of the first field whose name matches one of the candidates
// (case, spacing and punctuation ignored).
export function field(pin, ...names) {
  const wanted = names.map(norm);
  for (const want of wanted) {
    const f = pin.fields.find((x) => norm(x.name) === want && !blank(x.value));
    if (f) return String(f.value).trim();
  }
  return '';
}

export function classify(pin) {
  const preset = norm(pin.presetName);
  switch (pin.type) {
    case 'panel': return 'bus';
    case 'cable': return 'cable';
    case 'transformer': return 'transformer';
    case 'breaker': case 'fuse': return 'pd';
    default:
      if (preset === 'MOTOR' || field(pin, 'HP')) return 'motor';
      if (preset === 'GENERATOR') return 'generator';
      if (preset === 'UTILITY') return 'utility';
      if (preset === 'DISCONNECT') return 'pd';
      return null;
  }
}

const upstreamTag = (pin) => field(pin, 'Fed from', 'Fed by', 'Source', 'From', 'Upstream');

export function buildNetwork(pins, { library = LIBRARY } = {}) {
  const issues = [];
  const issue = (tag, severity, message) => issues.push({ tag, severity, message });
  const nodes = new Map();          // lower-case tag -> node
  for (const pin of pins) {
    const kind = classify(pin);
    if (!kind) {
      issue(pin.tag, 'warning', `not exported: cannot tell which SKM component a "${pin.presetName || pin.type}" is`);
      continue;
    }
    nodes.set(pin.tag.toLowerCase(), { pin, kind, tag: pin.tag, parent: null, children: [] });
  }

  // Link each node to its parent.
  for (const node of nodes.values()) {
    const up = upstreamTag(node.pin);
    if (!up) continue;
    const parent = nodes.get(up.toLowerCase());
    if (!parent) { issue(node.tag, 'error', `"Fed from" names ${up}, which is not a device in this project`); continue; }
    if (parent === node) { issue(node.tag, 'error', '"Fed from" names the device itself'); continue; }
    node.parent = parent;
  }
  // Cables may name their load in "To" instead of the load naming the cable.
  for (const node of nodes.values()) {
    if (node.kind !== 'cable') continue;
    const down = field(node.pin, 'To');
    const child = down && nodes.get(down.toLowerCase());
    if (down && !child) issue(node.tag, 'error', `"To" names ${down}, which is not a device in this project`);
    else if (child && !child.parent) child.parent = node;
    else if (child && child.parent !== node)
      issue(node.tag, 'warning', `"To" says ${child.tag}, but ${child.tag} is fed from ${child.parent.tag}; using ${child.parent.tag}`);
  }
  // Break cycles so the walks below terminate.
  for (const node of nodes.values()) {
    const seen = new Set();
    for (let n = node; n; n = n.parent) {
      if (seen.has(n)) {
        issue(node.tag, 'error', '"Fed from" links form a loop; connection removed');
        node.parent = null;
        break;
      }
      seen.add(n);
    }
  }
  for (const node of nodes.values()) node.parent?.children.push(node);

  // Buses: real ones, plus implicit buses where SKM needs a node.
  const buses = [];
  const busNames = new Set([...nodes.values()].map((n) => n.tag.toLowerCase()));
  const implicitBus = (forTag, reason, voltsGuess = null) => {
    let name = forTag + '-BUS';
    for (let i = 2; busNames.has(name.toLowerCase()); i++) name = `${forTag}-BUS${i}`;
    busNames.add(name.toLowerCase());
    const bus = { name, implicit: true, volts: voltsGuess, reason };
    buses.push(bus);
    issue(forTag, 'info', `added bus ${name} (${reason})`);
    return bus;
  };
  for (const node of nodes.values()) if (node.kind === 'bus') {
    node.bus = { name: node.tag, implicit: false, node, volts: volts(field(node.pin, 'Voltage (V)', 'Voltage', 'Volts')) };
    buses.push(node.bus);
  }
  // A real bus is the "to" end of the first branch above it.
  for (const node of nodes.values()) if (node.kind === 'bus') {
    for (let n = node.parent; n; n = n.parent) {
      if (n.kind === 'bus') break;
      if (BRANCH.has(n.kind)) {
        if (n.toBus) issue(n.tag, 'error', `feeds two buses (${n.toBus.name} and ${node.tag}); SKM branches connect exactly two buses`);
        else n.toBus = node.bus;
        break;
      }
    }
  }
  for (const node of nodes.values()) {
    if (BRANCH.has(node.kind) && !node.toBus) {
      const load = node.children[0];
      node.toBus = implicitBus(load && !BRANCH.has(load.kind) ? load.tag : node.tag,
        `${node.tag} has no downstream panel or bus`);
    }
    if (SOURCE.has(node.kind) && !node.parent)
      node.sourceBus = implicitBus(node.tag, `terminal bus for ${node.tag}`, volts(field(node.pin, 'Voltage (V)', 'Voltage')));
  }
  // The bus a device connects to: walk upstream to the nearest bus or branch end.
  const termBus = (node) => {
    for (let n = node.parent; n; n = n.parent) {
      if (n.kind === 'bus') return n.bus;
      if (BRANCH.has(n.kind)) return n.toBus;
      if (n.sourceBus) return n.sourceBus;
    }
    return null;
  };

  const out = { bus: [], cable: [], transformer: [], pd: [], motor: [], generator: [], utility: [] };
  const common = (node) => ({ name: node.tag, tag: node.tag, notes: node.pin.notes || '' });
  const needsFeed = (node, what) => {
    const bus = termBus(node);
    if (!bus) issue(node.tag, 'error', `no "Fed from": SKM cannot connect this ${what}`);
    return bus?.name ?? '';
  };

  for (const node of nodes.values()) {
    const p = node.pin, f = (...n) => field(p, ...n);
    switch (node.kind) {
      case 'bus': {
        if (node.bus.volts == null) issue(node.tag, 'error', 'bus voltage is blank or unreadable');
        if (!node.parent) issue(node.tag, 'warning', 'no "Fed from": bus is isolated in SKM');
        out.bus.push({
          ...common(node), volts: node.bus.volts ?? '', description: p.presetName,
          busType: { PANELBOARD: 'Panel', SWITCHBOARDGEAR: 'Switchboard', MCC: 'MCC' }[norm(p.presetName)] ?? '',
          busAmps: num(f('Bus (A)', 'Horizontal bus (A)', 'Ampacity (A)')) ?? '',
          bracingKa: num(f('Bus bracing (kA)', 'SCCR (kA)')) ?? '',
          manufacturer: f('Manufacturer'),
        });
        break;
      }
      case 'cable': {
        const size = conductorSize(f('Size'));
        const length = num(f('Length (ft)', 'Length'));
        if (!size && norm(p.presetName) !== 'BUSWAY') issue(node.tag, 'error', 'conductor size is blank or unreadable');
        if (length == null) issue(node.tag, 'error', 'length is blank');
        out.cable.push({
          ...common(node), fromBus: needsFeed(node, 'cable'), toBus: node.toBus.name,
          size: size ?? '', sets: num(f('Sets per phase', 'Conductors per phase')) ?? 1,
          length: length ?? '', lengthUnit: 'ft', material: material(f('Material (Cu/Al)', 'Material')) ?? '',
          insulation: norm(p.presetName) === 'BUSWAY' ? 'Busway' : f('Insulation'), raceway: f('Raceway'),
        });
        break;
      }
      case 'transformer': {
        const rec = {
          ...common(node), fromBus: needsFeed(node, 'transformer'), toBus: node.toBus.name,
          kva: kva(f('kVA')), primaryVolts: volts(f('Primary (V)', 'Primary')),
          secondaryVolts: volts(f('Secondary (V)', 'Secondary')), percentZ: num(f('%Z', 'Impedance')),
          connection: f('Connection'), manufacturer: f('Manufacturer'),
        };
        for (const [key, label] of [['kva', 'kVA'], ['primaryVolts', 'primary voltage'], ['secondaryVolts', 'secondary voltage'], ['percentZ', '%Z']])
          if (rec[key] == null) { issue(node.tag, 'error', `${label} is blank or unreadable`); rec[key] = ''; }
        if (node.toBus.implicit && node.toBus.volts == null) node.toBus.volts = rec.secondaryVolts || null;
        out.transformer.push(rec);
        break;
      }
      case 'pd': out.pd.push(protectiveDevice(node, termBus, issue, library)); break;
      case 'motor':
        if (!num(f('HP'))) issue(node.tag, 'error', 'HP is blank');
        out.motor.push({ ...common(node), bus: needsFeed(node, 'motor'), hp: num(f('HP')) ?? '',
          volts: volts(f('Voltage (V)', 'Voltage')) ?? '', fla: num(f('FLA')) ?? '', starter: f('Starter type', 'Starter') });
        break;
      case 'generator':
        out.generator.push({ ...common(node), bus: node.sourceBus?.name ?? needsFeed(node, 'generator'),
          rating: f('kW / kVA', 'kW', 'kVA'), volts: volts(f('Voltage (V)', 'Voltage')) ?? '',
          xdpp: num(f("X''d", 'Xd"', 'Subtransient reactance')) ?? '', manufacturer: f('Manufacturer') });
        break;
      case 'utility':
        out.utility.push({ ...common(node), bus: node.sourceBus?.name ?? needsFeed(node, 'utility'),
          volts: volts(f('Voltage (V)', 'Voltage')) ?? '', faultKa: num(f('Fault (kA)', 'Available fault (kA)', '3PH fault (kA)')) ?? '',
          xr: num(f('X/R')) ?? '' });
        break;
    }
  }
  // Implicit buses inherit the voltage of whatever is upstream when known.
  for (const bus of buses.filter((b) => b.implicit)) {
    if (bus.volts == null) issue(bus.name, 'warning', 'voltage unknown for added bus; set it in SKM');
    out.bus.push({ name: bus.name, tag: '', notes: bus.reason, volts: bus.volts ?? '', description: 'Added by AF Field export',
      busType: '', busAmps: '', bracingKa: '', manufacturer: '' });
  }
  return { records: out, issues };
}

function protectiveDevice(node, termBus, issue, library) {
  const p = node.pin, f = (...n) => field(p, ...n);
  const kind = p.type === 'fuse' ? 'fuse' : p.type === 'breaker' ? 'breaker' : 'switch';
  const bus = termBus(node);
  if (!bus) issue(node.tag, 'error', 'no "Fed from": SKM cannot place this device on a bus');
  const feeds = node.children.map((c) => c.tag).join('; ');
  const trip = f('Trip (A)', 'Amps', 'Fuse (A)', 'E / K rating', 'Continuous (A)', 'Rating (A)');
  const rec = {
    name: node.tag, tag: node.tag, notes: p.notes || '', bus: bus?.name ?? '', feeds,
    deviceType: { breaker: 'Breaker', fuse: 'Fuse', switch: 'Switch' }[kind],
    frame: num(f('Frame (A)', 'Frame')) ?? '', trip: num(trip) ?? '',
    sensor: num(f('Sensor / plug (A)', 'Sensor (A)', 'Plug (A)')) ?? '',
    ltpu: f('LTPU'), ltd: f('LTD'), stpu: f('STPU'), std: f('STD'), inst: f('INST'), gf: f('GF'),
    aicKa: num(f('Interrupting (kA)', 'AIC (kA)')) ?? '',
    libManufacturer: '', libType: '', libStyle: '', libStatus: '',
  };
  // A selection made directly from the SKM library in the field wins.
  const picked = { manufacturer: f('SKM manufacturer'), type: f('SKM type'), style: f('SKM style') };
  if (picked.manufacturer && picked.style) {
    Object.assign(rec, { libManufacturer: picked.manufacturer, libType: picked.type, libStyle: picked.style, libStatus: 'picked in field' });
    return rec;
  }
  if (kind === 'switch') { rec.libStatus = 'not required'; return rec; }
  const result = matchLibrary({
    kind, manufacturer: f('Manufacturer'),
    model: f('Type / model', 'Model', 'Type', 'Catalog no.', 'Class', 'Style'),
    frame: rec.frame, trip: rec.trip,
  }, library);
  if (result.status === 'matched') {
    const { skm } = result.entry;
    Object.assign(rec, { libManufacturer: skm.manufacturer, libType: skm.type, libStyle: skm.style });
    rec.libStatus = result.entry.example ? 'matched (EXAMPLE library entry: verify)' : 'matched';
    if (result.entry.example) issue(node.tag, 'warning', `matched example library entry "${skm.style}"; confirm it against your SKM library`);
  } else {
    rec.libStatus = result.status;
    issue(node.tag, 'error', `library ${result.status}: ${result.reason}`);
  }
  return rec;
}
