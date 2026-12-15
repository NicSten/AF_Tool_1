// Parsers for the free-text values typed in the field ("400A", "13.8 kV",
// "500 kcmil", "480Y/277"). Each returns null when the value is blank or
// cannot be read, so validation can flag it instead of exporting garbage.

export const blank = (v) => !String(v ?? '').trim();

// Upper-case and strip everything but letters and digits: "PowerPact H" -> "POWERPACTH".
export const norm = (v) => String(v ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');

// First number in the text; commas as thousands separators are allowed.
export function num(v) {
  const m = /-?\d[\d,]*(?:\.\d+)?|-?\.\d+/.exec(String(v ?? ''));
  if (!m) return null;
  const n = Number(m[0].replace(/,/g, ''));
  return Number.isFinite(n) ? n : null;
}

// Volts. "13.8kV" -> 13800, "480Y/277" -> 480, "208/120V" -> 208, "4160" -> 4160.
export function volts(v) {
  const text = String(v ?? '');
  const n = num(text);
  if (n == null) return null;
  if (/\d\s*kv/i.test(text) || (n > 0 && n < 50 && !/v\b/i.test(text))) return Math.round(n * 1000);
  return n;
}

// kVA. "1500 kVA" -> 1500, "1.5 MVA" -> 1500.
export function kva(v) {
  const text = String(v ?? '');
  const n = num(text);
  if (n == null) return null;
  return /mva/i.test(text) ? n * 1000 : n;
}

// Conductor size as SKM writes it: "500", "4/0", "12". Accepts "500 kcmil",
// "500MCM", "#12 AWG", "4/0 Cu".
export function conductorSize(v) {
  const text = String(v ?? '').toUpperCase();
  const aught = /(\d)\s*\/\s*0/.exec(text);
  if (aught) return aught[1] + '/0';
  const n = num(text.replace(/#/g, ''));
  return n == null ? null : String(n);
}

// 'CU' / 'AL' from "Cu", "copper", "Aluminum", "AL".
export function material(v) {
  const text = String(v ?? '').toUpperCase();
  if (/\bAL|ALUM/.test(text)) return 'AL';
  if (/\bCU|COPPER/.test(text)) return 'CU';
  return null;
}
