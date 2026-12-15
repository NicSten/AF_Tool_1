// SKM protective-device library lookup.
//
// Each entry describes one SKM PTW TCC library selection and how to recognise
// it from what is written on a nameplate. The same table can drive pick-lists
// in the field (manufacturer -> model -> frame -> trip) and match free text at
// export time.
//
//   kind          'breaker' | 'fuse' | 'switch'
//   manufacturer  how the field crew writes it; aliases add other spellings
//   models        nameplate model/type spellings that identify this entry
//   frames        breaker frame sizes (A) this library style covers
//   trips         trip / fuse ampere ratings the library lists for it
//   skm           the exact strings PTW shows in its library for this entry.
//                 They must match your SKM library character for character,
//                 or PTW will not link the device to its curve on import.
//   example       true until someone checks the entry against PTW. Exports
//                 flag every device matched to an example entry.
//
// The entries below are EXAMPLES that show the format. Replace them with
// entries copied from your own SKM library (Component Editor -> TCC tab).

import { norm, num } from './parse.js';

export const LIBRARY = [
  {
    kind: 'breaker', manufacturer: 'Square D', aliases: ['Schneider', 'Schneider Electric', 'SQD'],
    models: ['PowerPact H', 'HD', 'HG', 'HJ', 'HL', 'HR'], frames: [150],
    trips: [15, 20, 25, 30, 35, 40, 45, 50, 60, 70, 80, 90, 100, 110, 125, 150],
    skm: { manufacturer: 'SQUARE D', type: 'MCCB', style: 'PowerPact H, 150A Frame' },
    example: true,
  },
  {
    kind: 'breaker', manufacturer: 'Square D', aliases: ['Schneider', 'Schneider Electric', 'SQD'],
    models: ['PowerPact L', 'LG', 'LJ', 'LL', 'LR'], frames: [400, 600],
    trips: [250, 300, 350, 400, 450, 500, 600],
    skm: { manufacturer: 'SQUARE D', type: 'MCCB', style: 'PowerPact L, Micrologic' },
    example: true,
  },
  {
    kind: 'breaker', manufacturer: 'Eaton', aliases: ['Cutler-Hammer', 'Cutler Hammer', 'CH', 'Westinghouse'],
    models: ['Series C F-Frame', 'FD', 'FDB', 'HFD', 'FDC'], frames: [150, 225],
    trips: [15, 20, 25, 30, 35, 40, 45, 50, 60, 70, 80, 90, 100, 110, 125, 150, 175, 200, 225],
    skm: { manufacturer: 'CUTLER-HAMMER', type: 'MCCB', style: 'FD, HFD, FDC' },
    example: true,
  },
  {
    kind: 'fuse', manufacturer: 'Bussmann', aliases: ['Cooper Bussmann', 'Eaton Bussmann', 'Buss'],
    models: ['LPJ', 'LPJ-SP', 'Class J'],
    trips: [1, 3, 6, 10, 15, 20, 25, 30, 40, 50, 60, 70, 80, 90, 100, 110, 125, 150, 175, 200, 225, 250, 300, 350, 400, 450, 500, 600],
    skm: { manufacturer: 'BUSSMANN', type: 'Class J', style: 'LPJ-SP' },
    example: true,
  },
];

const matchesManufacturer = (entry, text) => {
  const n = norm(text);
  return !!n && [entry.manufacturer, ...(entry.aliases || [])].some((a) => norm(a) === n);
};

const matchesModel = (entry, text) => {
  const n = norm(text);
  if (!n) return false;
  return entry.models.some((m) => {
    const mn = norm(m);
    // "HDL36100" (a full catalog number) starts with the "HD" prefix; "PowerPact H" equals itself.
    return n === mn || (mn.length >= 2 && n.startsWith(mn));
  });
};

// Find the library entry for a device.
//   query: { kind, manufacturer, model, frame, trip }
// Returns { status: 'matched' | 'ambiguous' | 'unmatched', entry?, candidates, reason }
export function matchLibrary(query, library = LIBRARY) {
  const frame = num(query.frame), trip = num(query.trip);
  const byKind = library.filter((e) => e.kind === query.kind);
  const byMfr = byKind.filter((e) => matchesManufacturer(e, query.manufacturer));
  if (!byMfr.length) {
    return { status: 'unmatched', candidates: [], reason: query.manufacturer
      ? `no ${query.kind} library entries for manufacturer "${query.manufacturer}"`
      : 'manufacturer is blank' };
  }
  let candidates = byMfr.filter((e) => matchesModel(e, query.model));
  if (!candidates.length) {
    return { status: 'unmatched', candidates: byMfr, reason: query.model
      ? `model "${query.model}" is not in the ${byMfr[0].manufacturer} library entries`
      : 'model / type is blank' };
  }
  if (frame != null && candidates.some((e) => e.frames)) {
    const sized = candidates.filter((e) => !e.frames || e.frames.includes(frame));
    if (!sized.length) return { status: 'unmatched', candidates, reason: `no entry covers a ${frame} A frame` };
    candidates = sized;
  }
  if (trip != null) {
    const rated = candidates.filter((e) => !e.trips || e.trips.includes(trip));
    if (!rated.length) return { status: 'unmatched', candidates, reason: `${trip} A is not a listed rating` };
    candidates = rated;
  } else {
    return { status: 'unmatched', candidates, reason: 'trip / fuse rating is blank' };
  }
  if (candidates.length > 1) {
    return { status: 'ambiguous', candidates, reason: `${candidates.length} library entries fit; add the frame or full model` };
  }
  return { status: 'matched', entry: candidates[0], candidates, reason: '' };
}

// Pick-list helpers for a field UI: each step narrows the next list.
export const manufacturers = (kind, library = LIBRARY) =>
  [...new Set(library.filter((e) => e.kind === kind).map((e) => e.manufacturer))].sort();
export const entriesFor = (kind, manufacturer, library = LIBRARY) =>
  library.filter((e) => e.kind === kind && matchesManufacturer(e, manufacturer));
