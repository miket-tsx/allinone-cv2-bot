// Quick unit converters: `!kg2lb 70`, `!psi2bar 32`, `!gib2gb 16` and so on.
// Every pair inside each list below becomes a command. Names already used by the hand-written
// converters in convert.js are skipped automatically.
const { card, C } = require('../lib/ui');

const D = {
  length: {
    icon: '📏',
    units: {
      mm: ['millimetres', 0.001],
      cm: ['centimetres', 0.01],
      m: ['metres', 1],
      km: ['kilometres', 1000],
      in: ['inches', 0.0254],
      ft: ['feet', 0.3048],
      yd: ['yards', 0.9144],
      mi: ['miles', 1609.344],
    },
  },
  mass: {
    icon: '⚖️',
    units: {
      g: ['grams', 0.001],
      kg: ['kilograms', 1],
      oz: ['ounces', 0.028349523125],
      lb: ['pounds', 0.45359237],
      st: ['stone', 6.35029318],
      t: ['tonnes', 1000],
    },
  },
  volume: {
    icon: '🧪',
    units: {
      ml: ['millilitres', 0.001],
      l: ['litres', 1],
      tsp: ['teaspoons (US)', 0.00492892159],
      tbsp: ['tablespoons (US)', 0.0147867648],
      floz: ['fluid ounces (US)', 0.0295735296],
      cup: ['cups (US)', 0.2365882365],
      gal: ['gallons (US)', 3.785411784],
    },
  },
  speed: {
    icon: '💨',
    units: {
      ms: ['metres/second', 1],
      kmh: ['km/hour', 1 / 3.6],
      mph: ['miles/hour', 0.44704],
      knot: ['knots', 0.514444],
      mach: ['mach (sea level)', 343],
    },
  },
  area: {
    icon: '🗺️',
    units: {
      m2: ['square metres', 1],
      ft2: ['square feet', 0.09290304],
      acre: ['acres', 4046.8564224],
      ha: ['hectares', 10000],
      km2: ['square kilometres', 1e6],
      mi2: ['square miles', 2589988.110336],
    },
  },
  data: {
    icon: '💾',
    units: {
      kb: ['kilobytes', 1e3],
      mb: ['megabytes', 1e6],
      gb: ['gigabytes', 1e9],
      tb: ['terabytes', 1e12],
      mib: ['mebibytes', 1048576],
      gib: ['gibibytes', 1073741824],
      tib: ['tebibytes', 1099511627776],
    },
  },
  energy: {
    icon: '⚡',
    units: {
      j: ['joules', 1],
      kj: ['kilojoules', 1000],
      cal: ['calories', 4.184],
      kcal: ['kilocalories', 4184],
      kwh: ['kilowatt-hours', 3.6e6],
      btu: ['BTU', 1055.05585],
    },
  },
  pressure: {
    icon: '🌡️',
    units: {
      kpa: ['kilopascals', 1000],
      bar: ['bar', 100000],
      psi: ['psi', 6894.757293],
      atm: ['atmospheres', 101325],
      mmhg: ['mmHg', 133.322387],
    },
  },
  power: {
    icon: '🔋',
    units: {
      w: ['watts', 1],
      kw: ['kilowatts', 1000],
      hp: ['horsepower', 745.699872],
      btuh: ['BTU/hour', 0.29307107],
    },
  },
  angle: {
    icon: '📐',
    units: {
      deg: ['degrees', Math.PI / 180],
      rad: ['radians', 1],
      grad: ['gradians', Math.PI / 200],
      turn: ['turns', 2 * Math.PI],
    },
  },
  time: {
    icon: '⏱️',
    units: {
      ms: ['milliseconds', 0.001],
      sec: ['seconds', 1],
      hr: ['hours', 3600],
      wk: ['weeks', 604800],
      mo: ['months (avg)', 2629746],
      yr: ['years', 31556952],
    },
  },
};

// Temperature isn't a plain factor, so it gets its own formulas through kelvin
const TEMP = {
  c: ['°C', (v) => v + 273.15, (k) => k - 273.15],
  f: ['°F', (v) => ((v - 32) * 5) / 9 + 273.15, (k) => ((k - 273.15) * 9) / 5 + 32],
  k: ['K', (v) => v, (k) => k],
  r: ['°R', (v) => (v * 5) / 9, (k) => (k * 9) / 5],
};

const fmt = (x) =>
  Math.abs(x) >= 1e12 || (Math.abs(x) < 1e-6 && x !== 0)
    ? x.toExponential(4)
    : Number(x.toPrecision(8)).toLocaleString('en-US', { maximumFractionDigits: 8 });

function make(name, label, convert, icon, fromName, toName) {
  return {
    name,
    description: `Convert ${fromName} to ${toName}`,
    category: 'units',
    generated: true,
    options: [{ name: 'value', type: 'number', required: true, description: `Amount in ${fromName}` }],
    run(ctx, a) {
      return card({
        description: `${icon} **${fmt(a.value)}** ${fromName} = **${fmt(convert(a.value))}** ${toName}`,
        color: C.info,
        footer: label,
      });
    },
  };
}

const out = [];
for (const [dim, { icon, units }] of Object.entries(D))
  for (const [a, [an, af]] of Object.entries(units))
    for (const [b, [bn, bf]] of Object.entries(units))
      if (a !== b) out.push(make(`${a}2${b}`, dim, (v) => (v * af) / bf, icon, an, bn));
for (const [a, [an, toK]] of Object.entries(TEMP))
  for (const [b, [bn, , fromK]] of Object.entries(TEMP))
    if (a !== b)
      out.push(
        make(
          `${a}2${b}`.replace(/^c2|^f2|^k2|^r2/, (m) => m),
          'temperature',
          (v) => fromK(toK(v)),
          '🌡️',
          an,
          bn,
        ),
      );

module.exports = out;
