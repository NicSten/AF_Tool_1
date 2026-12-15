// Builds tests/fixtures/AF-Demo-Plant-Drawings.pdf:  node tools/make-demo-pdf.mjs tests/fixtures/AF-Demo-Plant-Drawings.pdf
import * as PDF from '../vendor/pdf-lib/pdf-lib.esm.min.js';
import { writeFileSync } from 'node:fs';
const { PDFDocument, StandardFonts, rgb, degrees } = PDF;
const out = process.argv[2];
const doc = await PDFDocument.create();
doc.setTitle('Demo Plant electrical drawings (test data)');
const font = await doc.embedFont(StandardFonts.Helvetica);
const bold = await doc.embedFont(StandardFonts.HelveticaBold);
const black = rgb(0, 0, 0), grey = rgb(0.45, 0.45, 0.45), blue = rgb(0.1, 0.25, 0.6);

// A drawing context that works in "display" coordinates (origin bottom-left of
// the sheet as the viewer sees it). For a /Rotate 90 page it maps back to user space.
function ctx(page, rotated) {
  const H = page.getWidth();
  const P = rotated ? (X, Y) => ({ x: H - Y, y: X }) : (X, Y) => ({ x: X, y: Y });
  const rot = rotated ? degrees(90) : degrees(0);
  return {
    line(x1, y1, x2, y2, w = 1.2, color = black) {
      page.drawLine({ start: P(x1, y1), end: P(x2, y2), thickness: w, color });
    },
    box(x, y, w, h, opts = {}) {
      const c = [P(x, y), P(x + w, y), P(x + w, y + h), P(x, y + h)];
      for (let i = 0; i < 4; i++) page.drawLine({ start: c[i], end: c[(i + 1) % 4], thickness: opts.w ?? 1.2, color: opts.color ?? black });
    },
    text(s, x, y, size = 9, f = font, color = black) {
      page.drawText(s, { ...P(x, y), size, font: f, color, rotate: rot });
    },
    circle(x, y, r) { page.drawCircle({ ...P(x, y), size: r, borderWidth: 1.2, borderColor: black }); },
  };
}

function titleBlock(c, W, sheet, title) {
  c.box(20, 20, W - 40, 0, { w: 0 });
  c.box(W - 300, 20, 280, 70, { w: 1.5 });
  c.line(W - 300, 55, W - 20, 55, 1);
  c.text('DEMO PLANT - ' + title, W - 292, 70, 10, bold);
  c.text('Sheet ' + sheet + '   Rev A   Test data for AF Field app', W - 292, 60, 7, font, grey);
  c.text('NOT FOR CONSTRUCTION - SAMPLE DRAWING', W - 292, 32, 8, bold, rgb(0.7, 0.1, 0.1));
}
function breaker(c, x, y, label, rating) {      // vertical feeder breaker centred at x, top at y
  c.line(x, y, x, y - 10);
  c.box(x - 7, y - 24, 14, 14);
  c.line(x, y - 24, x, y - 34);
  c.text(label, x + 10, y - 16, 7, bold);
  c.text(rating, x + 10, y - 24, 6.5, font, grey);
}

// ---- Sheet E-001: single-line diagram (11x17 landscape)
{
  const W = 1224, H = 792;
  const page = doc.addPage([W, H]);
  const c = ctx(page, false);
  c.box(20, 20, W - 40, H - 40, { w: 2 });
  c.text('SINGLE-LINE DIAGRAM', 40, H - 52, 16, bold);
  // Utility and transformer
  c.text('UTILITY 13.8 kV', 560, 720, 10, bold); c.text('Available fault: 25 kA', 560, 708, 7, font, grey);
  c.line(600, 700, 600, 670);
  breaker(c, 600, 670, 'HV-SW1', '600A fused switch');
  c.circle(600, 615, 14); c.circle(600, 593, 14);
  c.text('XFMR-1', 625, 610, 9, bold); c.text('1500 kVA  13.8kV-480Y/277V  Z=5.75%', 625, 600, 7, font, grey);
  c.line(600, 579, 600, 555);
  breaker(c, 600, 555, 'MAIN-1', '2000A LSIG');
  // Switchboard bus
  c.line(600, 521, 600, 500);
  c.line(140, 500, 1080, 500, 4);
  c.text('MSB  480V 3PH 4W  2000A BUS  65 kAIC', 140, 508, 9, bold);
  const feeders = [
    [180, 'F-1', '400A', 'MCC-1', 'Motor control centre 600A'],
    [330, 'F-2', '225A', 'PP-1A', 'Power panel 225A'],
    [480, 'F-3', '225A', 'PP-1B', 'Power panel 225A'],
    [630, 'F-4', '150A', 'VFD-1', 'AHU-1 supply fan 75 HP'],
    [780, 'F-5', '800A', 'ATS-1', 'Automatic transfer 800A'],
    [930, 'F-6', '100A', 'XFMR-T2', '45 kVA 480-208Y/120V'],
    [1060, 'F-7', '60A', 'SPARE', ''],
  ];
  for (const [x, tag, rating, load, desc] of feeders) {
    breaker(c, x, 500, tag, rating);
    c.line(x, 466, x, 400);
    if (load !== 'SPARE') {
      c.box(x - 45, 350, 90, 50, { w: 1.5 });
      c.text(load, x - 38, 384, 9, bold);
      c.text(desc.slice(0, 22), x - 38, 372, 6, font, grey);
      c.text(desc.slice(22), x - 38, 364, 6, font, grey);
    } else c.text('(spare)', x - 14, 390, 7, font, grey);
  }
  // Generator into ATS
  c.text('GEN-1  500 kW  480V', 860, 300, 9, bold);
  c.circle(780, 290, 16); c.text('G', 775, 286, 11, bold);
  c.line(780, 306, 780, 350);
  // MCC branches
  c.line(180, 350, 180, 320); c.line(110, 320, 250, 320, 2.5);
  [['M-1', 'P-101 pump 25 HP'], ['M-2', 'P-102 pump 25 HP'], ['M-3', 'CT-1 fan 15 HP']].forEach(([m, d], i) => {
    const x = 120 + i * 60;
    breaker(c, x, 320, 'B' + (i + 1), '50A');
    c.circle(x, 270, 10); c.text(m, x - 7, 267, 7, bold);
    c.text(d, x - 26, 250, 5.5, font, grey);
  });
  // Notes
  c.text('NOTES', 40, 200, 9, bold);
  ['1. Field-verify all nameplate data and breaker settings.',
   '2. Place a device pin on each breaker, transformer and panel.',
   '3. Photograph each nameplate; use the label boxes for tags.'].forEach((s, i) => c.text(s, 40, 186 - i * 12, 7.5));
  titleBlock(c, W, 'E-001', 'SINGLE-LINE DIAGRAM');
}

// ---- Sheet E-002: MCC elevation and panel schedule (letter portrait)
{
  const W = 612, H = 792;
  const page = doc.addPage([W, H]);
  const c = ctx(page, false);
  c.box(20, 20, W - 40, H - 40, { w: 2 });
  c.text('MCC-1 FRONT ELEVATION', 40, H - 52, 14, bold);
  const units = [['1A', 'MAIN 600A'], ['1B', 'M-1 FVNR SZ2'], ['1C', 'M-2 FVNR SZ2'], ['1D', 'M-3 FVNR SZ1'],
                 ['2A', 'VFD-2 20HP'], ['2B', 'LTG XFMR 15kVA'], ['2C', 'SPACE'], ['2D', 'SPACE']];
  units.forEach(([u, d], i) => {
    const col = Math.floor(i / 4), row = i % 4;
    const x = 60 + col * 130, y = 660 - row * 70;
    c.box(x, y, 120, 64, { w: 1.3 });
    c.text(u, x + 6, y + 50, 9, bold);
    c.text(d, x + 6, y + 36, 7.5);
    c.box(x + 90, y + 8, 22, 22, { w: 0.8, color: grey });
  });
  c.text('PP-1A PANEL SCHEDULE  208/120V 3PH 4W  225A MLO', 40, 330, 10, bold);
  const rows = [['1', 'Receptacles office', '20A'], ['3', 'Receptacles shop', '20A'], ['5', 'Welder outlet', '50A/2P'],
                ['7', 'Unit heater UH-1', '30A/3P'], ['9', 'Exhaust fan EF-1', '15A'], ['11', 'Spare', '20A']];
  c.box(40, 160, 532, 160, { w: 1 });
  rows.forEach(([n, d, r], i) => {
    const y = 300 - i * 22;
    c.text(n, 50, y, 8); c.text(d, 90, y, 8); c.text(r, 360, y, 8);
    c.line(40, y - 8, 572, y - 8, 0.4, grey);
  });
  titleBlock(c, W, 'E-002', 'MCC-1 / PP-1A');
}

// ---- Sheet E-003: rotated page (/Rotate 90) for label-position testing
{
  const page = doc.addPage([612, 792]);
  page.setRotation(degrees(90));
  const W = 792, H = 612;           // as displayed: landscape
  const c = ctx(page, true);
  c.box(20, 20, W - 40, H - 40, { w: 2 });
  c.text('LIGHTING DISTRIBUTION (ROTATED SHEET TEST)', 40, H - 52, 13, bold);
  c.text('This page is stored portrait with /Rotate 90; it should display landscape and upright.', 40, H - 68, 7.5, font, blue);
  c.text('PP-1B', 100, 440, 10, bold); c.box(80, 400, 90, 60, { w: 1.5 });
  c.line(170, 430, 260, 430); breaker(c, 260, 450, 'CB-12', '60A/3P'); c.line(260, 416, 260, 380);
  c.circle(260, 366, 12); c.circle(260, 348, 12);
  c.text('T-2  45 kVA 480-208Y/120V', 285, 360, 8, bold);
  c.line(260, 336, 260, 300);
  c.box(215, 250, 90, 50, { w: 1.5 }); c.text('LP-1', 235, 280, 10, bold); c.text('Lighting panel 125A', 222, 264, 6.5, font, grey);
  c.line(305, 275, 520, 275, 1);
  ['L-1', 'L-2', 'L-3', 'L-4'].forEach((l, i) => { const x = 360 + i * 45; c.line(x, 275, x, 240, 0.8); c.box(x - 12, 220, 24, 20, { w: 0.8 }); c.text(l, x - 8, 227, 6.5, bold); });
  c.text('Arrow points to top of sheet as displayed ->', 520, 520, 7.5, font, grey);
  c.line(690, 500, 690, 540, 2); c.line(690, 540, 682, 528, 2); c.line(690, 540, 698, 528, 2);
  titleBlock(c, W, 'E-003', 'LIGHTING (ROTATED)');
}

const bytes = await doc.save();
writeFileSync(out, bytes);
console.log('wrote', out, bytes.length, 'bytes');
