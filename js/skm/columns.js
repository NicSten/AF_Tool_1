// Column layout of the SKM Data Exchange CSV files.
//
// One CSV per SKM component type. Each column is [header, key] where key names a
// property of the exported record built in model.js.
//
// THE HEADERS ARE PROVISIONAL. They were written without access to a PTW Data
// Exchange template. Before the first real import, export a small project from
// PTW (Data Exchange -> Export to CSV/Excel) and change each header below to the
// exact PTW field name. That is the only change needed: model.js produces the
// values and export.js writes whatever headers are listed here.

export const FILES = {
  bus: {
    file: 'Bus.csv',
    columns: [
      ['Name', 'name'],
      ['Nominal Voltage', 'volts'],
      ['Description', 'description'],
      ['Bus Type', 'busType'],
      ['Continuous Rating (A)', 'busAmps'],
      ['Bracing (kA)', 'bracingKa'],
      ['Manufacturer', 'manufacturer'],
      ['Field Tag', 'tag'],
      ['Field Notes', 'notes'],
    ],
  },
  cable: {
    file: 'Cable.csv',
    columns: [
      ['Name', 'name'],
      ['From Bus', 'fromBus'],
      ['To Bus', 'toBus'],
      ['Size', 'size'],
      ['Conductors Per Phase', 'sets'],
      ['Length', 'length'],
      ['Length Unit', 'lengthUnit'],
      ['Material', 'material'],
      ['Insulation', 'insulation'],
      ['Raceway', 'raceway'],
      ['Field Tag', 'tag'],
      ['Field Notes', 'notes'],
    ],
  },
  transformer: {
    file: 'Transformer2.csv',
    columns: [
      ['Name', 'name'],
      ['From Bus', 'fromBus'],
      ['To Bus', 'toBus'],
      ['Nominal kVA', 'kva'],
      ['Primary Voltage', 'primaryVolts'],
      ['Secondary Voltage', 'secondaryVolts'],
      ['Percent Impedance', 'percentZ'],
      ['Connection', 'connection'],
      ['Manufacturer', 'manufacturer'],
      ['Field Tag', 'tag'],
      ['Field Notes', 'notes'],
    ],
  },
  pd: {
    file: 'ProtectiveDevice.csv',
    columns: [
      ['Name', 'name'],
      ['Bus', 'bus'],
      ['Feeds', 'feeds'],
      ['Device Type', 'deviceType'],
      ['TCC Manufacturer', 'libManufacturer'],
      ['TCC Type', 'libType'],
      ['TCC Style', 'libStyle'],
      ['Frame', 'frame'],
      ['Trip / Size', 'trip'],
      ['Sensor / Plug', 'sensor'],
      ['LTPU', 'ltpu'],
      ['LTD', 'ltd'],
      ['STPU', 'stpu'],
      ['STD', 'std'],
      ['INST', 'inst'],
      ['GF', 'gf'],
      ['Interrupting (kA)', 'aicKa'],
      ['Library Match', 'libStatus'],
      ['Field Tag', 'tag'],
      ['Field Notes', 'notes'],
    ],
  },
  motor: {
    file: 'InductionMotor.csv',
    columns: [
      ['Name', 'name'],
      ['Bus', 'bus'],
      ['HP', 'hp'],
      ['Rated Voltage', 'volts'],
      ['FLA', 'fla'],
      ['Starter', 'starter'],
      ['Field Tag', 'tag'],
      ['Field Notes', 'notes'],
    ],
  },
  generator: {
    file: 'Generator.csv',
    columns: [
      ['Name', 'name'],
      ['Bus', 'bus'],
      ['Rated kW / kVA', 'rating'],
      ['Rated Voltage', 'volts'],
      ["X''d", 'xdpp'],
      ['Manufacturer', 'manufacturer'],
      ['Field Tag', 'tag'],
      ['Field Notes', 'notes'],
    ],
  },
  utility: {
    file: 'Utility.csv',
    columns: [
      ['Name', 'name'],
      ['Bus', 'bus'],
      ['Nominal Voltage', 'volts'],
      ['Three Phase Fault (kA)', 'faultKa'],
      ['X/R', 'xr'],
      ['Field Tag', 'tag'],
      ['Field Notes', 'notes'],
    ],
  },
};
