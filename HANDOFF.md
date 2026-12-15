# AF Field: project handoff

Written 2026-12-15 so work can resume after a break. Start here, then read `README.md` for how the app is used.

## 1. Where things stand

| Item | State |
|---|---|
| `main` | Batches 1–3 merged (PRs #2, #4, #5). This is what GitHub Pages serves to the tablets. |
| `ccr-520bb63c-btbl9e` | **Not merged.** SKM Data Exchange export framework, demo PDFs, this handoff. Ahead of `main` by the SKM commit and the handoff commits. |
| Open pull requests | None. |
| CI | `.github/workflows/verify.yml` runs on every push and PR: syntax check, `npm test`, and a check that `sw.js` was regenerated. Green on `main`. |
| Tests | 21 automated tests, all passing on the branch. |
| Tablet QA | 2 of 12 Batch 3 checks pass. The camera is broken (see section 3). The rest haven't been run. |

**First thing to decide when you're back:** merge `ccr-520bb63c-btbl9e` into `main` (open a PR from it) or keep it separate until the SKM column names are confirmed. Merging is safe for field use. The SKM files are an extra folder in the export ZIP and don't change anything that already works. The tablets also gain a **Fed from** field on device presets and a **Utility** preset.

Old branches (`fix/data-safety-batch-1`, `fix/correctness-batch-2`, `claude/serene-pascal-uyu1ea`, `fix/field-quality-batch-3`) are all merged and can be deleted.

## 2. What the app is

Offline-first PWA for arc flash field surveys on Android tablets (Chrome, active stylus). Single-line PDFs are marked up with a pen. Device pins (breaker, fuse, cable, panel, transformer, other) hold nameplate fields and photos. Everything is stored on the tablet in IndexedDB; there is no server.

- **Hosting:** GitHub Pages from `main`, root folder. Tablets install it with Chrome's **Install app**.
- **No build step.** Plain ES modules, vendored libraries in `vendor/` (pdf.js, pdf-lib, fflate).
- **Outputs:**
  - **Export ZIP:** CSV per device type, photos, annotated PDFs and now `skm/`.
  - **Backup ZIP:** a full project, which **Restore** rebuilds.

### Code map

| Path | What it does |
|---|---|
| `index.html`, `css/app.css` | All screens and dialogs |
| `js/app.js` | Projects, drawings, device list, presets, routing, update banner |
| `js/viewer.js` | PDF viewer, pen/touch input, ink, pins, lasso |
| `js/radial.js` | Radial menu for dropping pins |
| `js/pins.js` | Pin detail sheet and the camera (`class Camera`) |
| `js/db.js` | IndexedDB (schema `DB_VERSION = 3`), atomic tag allocation, restore staging |
| `js/exporter.js` | Export ZIP, annotated PDF, backup and restore |
| `js/backup-validation.js` | Pure checks run on a backup before restore replaces anything |
| `js/csv.js`, `js/pdf-text.js`, `js/photo-names.js` | CSV formula escaping, non-Latin PDF labels, collision-free photo names |
| `js/types.js` | Device types, default presets, `NEEDS_FED_FROM` |
| `js/skm/` | SKM export (section 4) |
| `sw.js` | **Generated** offline cache list. Never edit by hand. |
| `tools/gen-sw.mjs` | Regenerates `sw.js`. Run after changing any app file. |
| `tools/make-demo-pdf.mjs` | Rebuilds `tests/fixtures/AF-Demo-Plant-Drawings.pdf` |
| `tests/*.test.mjs` | Node tests. `db.test.mjs` uses `fake-indexeddb`. |
| `tests/BATCH*-QA.md` | Manual tablet checklists per batch. Batch 3 includes the results so far. |
| `tests/fixtures/` | Demo drawings for tablet testing (section 5) |

### Daily workflow

```
npm install                    # once; dev dependency only (fake-indexeddb)
npm run check && npm test      # syntax check + all tests
node tools/gen-sw.mjs          # after ANY change to index.html, css, js, icons, vendor
python3 -m http.server 8765    # then open http://localhost:8765/
```

CI fails if `sw.js` wasn't regenerated, so always run `gen-sw.mjs` before committing.

## 3. Open bugs (fix these first)

From tablet testing on 2026-12-15 (`tests/BATCH3-QA.md`):

### Bug A: "Use camera app" does nothing (QA #4)

**Probable cause, not yet confirmed on the tablet:** `#camera-file` (the hidden `<input type="file" capture>`, about line 200 of `index.html`) sits **outside** `<dialog id="camera">`. Batch 3 now opens the camera dialog with `showModal()` *before* anything else. While a modal dialog is open, everything outside it is inert, so `this.fileInput.click()` in the `useApp` click handler (`js/pins.js`, Camera constructor) is ignored. Before Batch 3 the input was clicked before the dialog opened, which is why this used to work.

**Likely fix:** move `<input id="camera-file">` inside `<dialog id="camera">`. Keep the `.click()` call synchronous inside the click handler, because Android needs the user's tap. Then test on the tablet. The regression test `camera fallback is user-click activated…` in `tests/field-quality.test.mjs` only checks the source text. It can't catch the inert problem, so add a Playwright check if possible.

### Bug B: in-app camera never asks for permission (QA #3)

Not diagnosed. Two questions to answer on the tablet first:
1. What does the camera dialog show: "Requesting camera access…", "The in-app camera is unavailable…", or nothing?
2. In Chrome's site settings for the app (the icon left of the address bar, then **Permissions**), is Camera **Blocked**? If it is, Chrome never asks again. Reset it and retest before changing any code.

`Camera.open()` in `js/pins.js` calls `getUserMedia` after showing the dialog. If it rejects, the dialog switches to the fallback message. Chrome's remote debugging (`chrome://inspect` with USB) will show the `console.warn('In-app camera unavailable', err)` reason.

### Still to test on the tablet once the camera works
QA #5–#12 in `tests/BATCH3-QA.md`:
- photo resolution, light and zoom
- backup round trip
- restoring a backup made before Batch 2 (duplicate tags get renamed)
- a bad ZIP is rejected cleanly
- CSV formulas open as text in Excel
- non-Latin labels in the PDF
- labels on a rotated sheet

### Minor known issues
- `backup-validation.js` does not check that pin `x`/`y` are finite numbers. A corrupt backup could write NaN into an exported PDF.
- `README.md` still says photos are 1600 px. Since Batch 3, camera JPEGs are kept at full sensor resolution, and other images are capped at 6000 px.

## 4. SKM PowerTools export (in progress, on the branch)

**Goal (from the user):** field redlines become CSV files that SKM PTW 11's **Data Exchange** imports, with each protective device's **library selection and size already set** when it opens in SKM.

### How it works
- `js/skm/model.js` builds a network from the pins:
  - **Buses:** pins of type `panel` (panelboard, switchboard, MCC).
  - **Branches:** `cable` and `transformer`, each with a from bus and a to bus.
  - **Protective devices:** `breaker`, `fuse` and the "Disconnect" preset, placed on their upstream bus and listing what they feed.
  - **Loads and sources:** "Motor", "Generator" and "Utility" presets under `other`.
  - **Connectivity:** each device's **Fed from** field holds the tag of its upstream device. Cables may use **From** / **To** instead. The pin sheet suggests tags for these fields (`CONNECTION_FIELD` in `pins.js`).
  - **Added buses:** where SKM needs a bus the field data doesn't have, the model adds one and reports it as `info`. Cases: a cable feeding a motor directly (`M-1-BUS`), or a utility or generator terminal (`UTIL-BUS`).
  - **Problems** go to `Issues.csv` (error, warning or info) and are never dropped silently:
    - a missing or unknown Fed from
    - a loop
    - a branch feeding two buses
    - blank voltage, kVA, size or length
    - an unreadable value
    - a library mismatch
- `js/skm/library.js` holds the library table and `matchLibrary()`. It matches on:
  - manufacturer, including aliases (Schneider is Square D)
  - model, or a catalog number prefix (`HDL36100` matches `HD`)
  - frame size
  - trip or fuse rating

  The result is `matched`, `ambiguous` or `unmatched`, with a reason. A device whose fields `SKM manufacturer`, `SKM type` and `SKM style` are filled skips matching and is exported as "picked in field". `manufacturers()` and `entriesFor()` are ready to feed pick-lists in the field later.
- `js/skm/columns.js` holds one CSV layout per SKM component, as `[header, recordKey]` pairs.
- `js/skm/export.js` (`skmFiles(pins)`) writes `Bus.csv`, `Cable.csv`, `Transformer2.csv`, `ProtectiveDevice.csv`, `InductionMotor.csv`, `Generator.csv`, `Utility.csv`, `Issues.csv` and `README.txt`. The files have no BOM and use CRLF line endings. `exportProject()` in `exporter.js` puts them under `skm/` in the export ZIP.
- `js/skm/parse.js` reads field text such as `13.8 kV`, `480Y/277`, `500 kcmil`, `#4/0`, `1.5 MVA` and `Cu`/`Aluminum`.
- **Presets:** `db.addSkmPresetFields()` runs once at startup (guarded by the `localStorage` key `af-skm-presets-v1`). On tablets installed before this change, it adds **Fed from** to device presets and adds a **Utility** preset. Pins already placed don't get the field; add it by hand on those devices.

### What's provisional
SKM's documentation couldn't be reached during development: the host was blocked from the build environment, and most of it sits behind SKM's customer login. So:
1. **CSV headers in `js/skm/columns.js` are guesses.** Replace them with the exact field names from a PTW 11 Data Exchange export. That is the only edit needed; values come from `model.js`.
2. **The four library entries in `js/skm/library.js` are examples** (`example: true`), and every device matched to one is flagged "verify". The `skm` strings in each entry (manufacturer, type, style) must match the SKM library **exactly**, or PTW won't link the curve.
3. The SKM file names (`Transformer2.csv`, `InductionMotor.csv`, …) and the import order in `README.txt` are also unconfirmed.

### Next steps, in order
1. **Get a sample from PTW 11:** a Data Exchange export (CSV or Excel) of a small project with a bus, a cable, a transformer, and several breakers and fuses that already have library selections.
2. **Match the headers:** update `columns.js` to that export's headers, and change `tests/skm.test.mjs` if any keys move.
3. **Fill the library:** build the real library table from the devices you see most often, copying the strings from SKM (Component Editor → TCC). Set `example: false` once an entry is verified.
4. **Do a round trip:** export a project from the app, import into a copy of a PTW project, and confirm that buses connect, devices sit on the right buses, and library curves appear with the correct frame and trip.
5. **Decide the field workflow.** Options: pick-lists in the pin sheet that write `SKM manufacturer/type/style` (the user hasn't decided whether to choose in the field or match at export), or keep free-text matching.
6. **Not yet handled:**
   - converting settings (LTPU/LTD/STPU/STD/INST/GF are exported as typed, not in SKM's setting format)
   - relays
   - 3-winding transformers
   - loads other than motors
   - panel schedules

## 5. Test fixtures

- `tests/fixtures/AF-Demo-Plant-Drawings.pdf` has three sheets:
  - **E-001:** a single-line diagram with utility, XFMR-1, MSB with 7 feeders, MCC-1, GEN-1/ATS-1, and motors.
  - **E-002:** the MCC-1 elevation and the PP-1A panel schedule.
  - **E-003:** a sheet stored portrait with `/Rotate 90`, used to test labels on rotated sheets.

  The SKM test (`tests/skm.test.mjs`, `demo()`) models E-001.
- `tests/fixtures/AF-Demo-Offset-Header.pdf` is the same PDF with bytes before `%PDF-`. It should import, back up and restore. (Restore used to reject it; that was fixed in PR #5.)

## 6. Things that bite

- **Always regenerate `sw.js`** (`node tools/gen-sw.mjs`) after changing app files, or CI fails and tablets keep old cached files.
- **Tablets update only when the user taps "Reload to update"** (atomic cache, Batch 2). After merging to `main`, open the app online on each tablet.
- **Default presets are written only when the database is first created.** To change presets on installed tablets, use a guarded top-up like `addSkmPresetFields()`. Don't bump `DB_VERSION` unless you must: an upgrade is blocked while another tab holds an older version.
- **Restore is atomic.** It validates first (`backup-validation.js`), stages the files, then swaps the project in one transaction. Duplicate tags from older projects are renamed (`renameDuplicateTags`), not rejected, and the user is told before confirming.
- **Tags are unique per project, ignoring case,** and enforced in `db.putPin()`.
- **CSV cells starting with `=`, `+`, `-` or `@` get an apostrophe** (`csv.js`). The same escaping applies to SKM CSVs. A tag like `-1` would therefore be exported as `'-1`.
- **Backup format version is 1** (`BACKUP_VERSION` in `exporter.js`). Bump it, and teach `validateBackup` about it, if you change what a backup holds.

## 7. History

| PR | Content |
|---|---|
| #1 | Initial app import (branch `ccr-4276b235-uqn75s`) |
| #2 | Batch 1: backup and restore data safety (verified saves, streaming ZIPs, atomic restore) |
| #3, #4 | Batch 2: atomic PWA updates, unique tags, unique export names, stable IndexedDB (#4 is the reconciled merge) |
| #5 | Batch 3: camera rework, restore validation, CSV formula safety, non-Latin PDF labels, full-resolution photos, plus fixes for legacy duplicate tags and offset PDF headers |
| *(branch)* | SKM export framework, demo fixtures, this handoff |
