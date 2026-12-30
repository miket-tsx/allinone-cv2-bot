// Formula calculators: geometry, physics, money, health, electronics, chemistry, stats, cooking,
// travel and more. Each one is a single line in the table below: name, what it does, the inputs
// it needs and the formula. Adding a calculator is adding a line.
const { card, C } = require('../lib/ui');
const { assert } = require('../lib/util');

const n = (x, d = 4) => {
  if (!Number.isFinite(x)) return String(x);
  if (Math.abs(x) >= 1e9 || (Math.abs(x) < 1e-4 && x !== 0)) return x.toExponential(3);
  return Number(x.toFixed(d)).toLocaleString('en-US', { maximumFractionDigits: d });
};
const money = (x) =>
  Number(x).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const PI = Math.PI;
const G = 6.674e-11;
const g0 = 9.80665;
const c = 299792458;
const R = 8.314462618;
const NA = 6.02214076e23;
const kB = 1.380649e-23;
const h = 6.62607015e-34;
const ke = 8.9875517923e9;

// [name, description, inputs ("name:label"), formula returning [label, value] rows or a string, section]
const T = [];
const def = (section, list) => list.forEach((x) => T.push([...x, section]));

def('geometry', [
  [
    'circlearea',
    'Area of a circle from its radius',
    ['radius'],
    (r) => [
      ['Area', n(PI * r * r)],
      ['Circumference', n(2 * PI * r)],
    ],
  ],
  [
    'circlefromarea',
    'Radius and diameter of a circle with a given area',
    ['area'],
    (a) => [
      ['Radius', n(Math.sqrt(a / PI))],
      ['Diameter', n(2 * Math.sqrt(a / PI))],
    ],
  ],
  [
    'circumference',
    'Circumference of a circle from its diameter',
    ['diameter'],
    (d) => [['Circumference', n(PI * d)]],
  ],
  [
    'arclength',
    'Length of an arc',
    ['radius', 'degrees'],
    (r, d) => [['Arc length', n((d / 360) * 2 * PI * r)]],
  ],
  [
    'sectorarea',
    'Area of a circle sector',
    ['radius', 'degrees'],
    (r, d) => [['Sector area', n((d / 360) * PI * r * r)]],
  ],
  [
    'chord',
    'Chord length for a central angle',
    ['radius', 'degrees'],
    (r, d) => [['Chord', n(2 * r * Math.sin((d * PI) / 360))]],
  ],
  [
    'annulus',
    'Area of a ring between two circles',
    ['outer', 'inner'],
    (o, i) => [['Ring area', n(PI * (o * o - i * i))]],
  ],
  [
    'ellipse',
    'Area and approximate perimeter of an ellipse',
    ['a', 'b'],
    (a, b) => [
      ['Area', n(PI * a * b)],
      ['Perimeter (Ramanujan)', n(PI * (3 * (a + b) - Math.sqrt((3 * a + b) * (a + 3 * b))))],
    ],
  ],
  [
    'rectangle',
    'Area, perimeter and diagonal of a rectangle',
    ['width', 'height'],
    (w, l) => [
      ['Area', n(w * l)],
      ['Perimeter', n(2 * (w + l))],
      ['Diagonal', n(Math.hypot(w, l))],
    ],
  ],
  [
    'squarecalc',
    'Area, perimeter and diagonal of a square',
    ['side'],
    (s) => [
      ['Area', n(s * s)],
      ['Perimeter', n(4 * s)],
      ['Diagonal', n(s * Math.SQRT2)],
    ],
  ],
  [
    'trapezoid',
    'Area of a trapezoid',
    ['base1', 'base2', 'height'],
    (a, b, hh) => [['Area', n(((a + b) / 2) * hh)]],
  ],
  ['parallelogram', 'Area of a parallelogram', ['base', 'height'], (b, hh) => [['Area', n(b * hh)]]],
  [
    'rhombus',
    'Area of a rhombus from its diagonals',
    ['d1', 'd2'],
    (a, b) => [
      ['Area', n((a * b) / 2)],
      ['Side', n(Math.hypot(a / 2, b / 2))],
    ],
  ],
  [
    'heron',
    'Triangle area from three sides (Heron)',
    ['a', 'b', 'c'],
    (a, b, cc) => {
      const s = (a + b + cc) / 2;
      const A = Math.sqrt(s * (s - a) * (s - b) * (s - cc));
      assert(A > 0, "Those sides can't make a triangle.");
      return [
        ['Area', n(A)],
        ['Perimeter', n(2 * s)],
      ];
    },
  ],
  [
    'trianglearea',
    'Triangle area from base and height',
    ['base', 'height'],
    (b, hh) => [['Area', n((b * hh) / 2)]],
  ],
  [
    'equilateral',
    'Area, height and perimeter of an equilateral triangle',
    ['side'],
    (s) => [
      ['Area', n((Math.sqrt(3) / 4) * s * s)],
      ['Height', n((Math.sqrt(3) / 2) * s)],
      ['Perimeter', n(3 * s)],
    ],
  ],
  [
    'lawofcosines',
    'Third side of a triangle from two sides and the angle between',
    ['a', 'b', 'degrees'],
    (a, b, d) => [['Third side', n(Math.sqrt(a * a + b * b - 2 * a * b * Math.cos((d * PI) / 180)))]],
  ],
  [
    'pythagoras',
    'Missing leg of a right triangle from the hypotenuse and one leg',
    ['hypotenuse', 'leg'],
    (hy, l) => {
      assert(hy > l, 'The hypotenuse has to be the longest side.');
      return [['Other leg', n(Math.sqrt(hy * hy - l * l))]];
    },
  ],
  [
    'polygon',
    'Area and interior angle of a regular polygon',
    ['sides', 'length'],
    (k, s) => [
      ['Area', n((k * s * s) / (4 * Math.tan(PI / k)))],
      ['Interior angle', `${n(((k - 2) * 180) / k)}°`],
      ['Perimeter', n(k * s)],
    ],
  ],
  ['hexagon', 'Area of a regular hexagon', ['side'], (s) => [['Area', n(((3 * Math.sqrt(3)) / 2) * s * s)]]],
  [
    'cubecalc',
    'Volume, surface and diagonal of a cube',
    ['side'],
    (s) => [
      ['Volume', n(s ** 3)],
      ['Surface', n(6 * s * s)],
      ['Space diagonal', n(s * Math.sqrt(3))],
    ],
  ],
  [
    'box',
    'Volume and surface of a box (cuboid)',
    ['length', 'width', 'height'],
    (l, w, hh) => [
      ['Volume', n(l * w * hh)],
      ['Surface', n(2 * (l * w + l * hh + w * hh))],
      ['Diagonal', n(Math.sqrt(l * l + w * w + hh * hh))],
    ],
  ],
  [
    'cylinder',
    'Volume and surface of a cylinder',
    ['radius', 'height'],
    (r, hh) => [
      ['Volume', n(PI * r * r * hh)],
      ['Surface', n(2 * PI * r * (r + hh))],
    ],
  ],
  [
    'cone',
    'Volume and surface of a cone',
    ['radius', 'height'],
    (r, hh) => [
      ['Volume', n((PI * r * r * hh) / 3)],
      ['Slant', n(Math.hypot(r, hh))],
      ['Surface', n(PI * r * (r + Math.hypot(r, hh)))],
    ],
  ],
  [
    'frustum',
    'Volume of a truncated cone',
    ['r1', 'r2', 'height'],
    (a, b, hh) => [['Volume', n((PI * hh * (a * a + a * b + b * b)) / 3)]],
  ],
  ['pyramid', 'Volume of a pyramid', ['basearea', 'height'], (b, hh) => [['Volume', n((b * hh) / 3)]]],
  [
    'hemisphere',
    'Volume and surface of a hemisphere',
    ['radius'],
    (r) => [
      ['Volume', n((2 / 3) * PI * r ** 3)],
      ['Surface (with base)', n(3 * PI * r * r)],
    ],
  ],
  [
    'torus',
    'Volume and surface of a torus',
    ['major', 'minor'],
    (a, b) => [
      ['Volume', n(2 * PI * PI * a * b * b)],
      ['Surface', n(4 * PI * PI * a * b)],
    ],
  ],
  [
    'capsule',
    'Volume of a capsule (cylinder with round ends)',
    ['radius', 'length'],
    (r, l) => [['Volume', n(PI * r * r * ((4 / 3) * r + l))]],
  ],
  [
    'ellipsoid',
    'Volume of an ellipsoid',
    ['a', 'b', 'c'],
    (a, b, cc) => [['Volume', n((4 / 3) * PI * a * b * cc)]],
  ],
  [
    'distance2d',
    'Distance between two points',
    ['x1', 'y1', 'x2', 'y2'],
    (a, b, x, y) => [
      ['Distance', n(Math.hypot(x - a, y - b))],
      ['Midpoint', `(${n((a + x) / 2)}, ${n((b + y) / 2)})`],
    ],
  ],
  [
    'distance3d',
    'Distance between two points in 3D',
    ['x1', 'y1', 'z1', 'x2', 'y2', 'z2'],
    (a, b, cc, x, y, z) => [['Distance', n(Math.hypot(x - a, y - b, z - cc))]],
  ],
  [
    'slope',
    'Slope and line equation through two points',
    ['x1', 'y1', 'x2', 'y2'],
    (a, b, x, y) => {
      assert(x !== a, 'That line is vertical, so the slope is undefined.');
      const m = (y - b) / (x - a);
      return [
        ['Slope', n(m)],
        ['Line', `y = ${n(m)}x + ${n(b - m * a)}`],
        ['Angle', `${n((Math.atan(m) * 180) / PI)}°`],
      ];
    },
  ],
  [
    'polar',
    'Convert x, y to polar coordinates',
    ['x', 'y'],
    (x, y) => [
      ['r', n(Math.hypot(x, y))],
      ['θ', `${n((Math.atan2(y, x) * 180) / PI)}°`],
    ],
  ],
  [
    'cartesian',
    'Convert polar coordinates to x, y',
    ['r', 'degrees'],
    (r, d) => [
      ['x', n(r * Math.cos((d * PI) / 180))],
      ['y', n(r * Math.sin((d * PI) / 180))],
    ],
  ],
  [
    'haversine',
    'Distance between two latitude/longitude points',
    ['lat1', 'lon1', 'lat2', 'lon2'],
    (a, b, x, y) => {
      const rad = (v) => (v * PI) / 180;
      const d =
        2 *
        6371 *
        Math.asin(
          Math.sqrt(
            Math.sin(rad(x - a) / 2) ** 2 +
              Math.cos(rad(a)) * Math.cos(rad(x)) * Math.sin(rad(y - b) / 2) ** 2,
          ),
        );
      return [['Distance', `${n(d, 2)} km (${n(d * 0.621371, 2)} mi)`]];
    },
  ],
  [
    'aspectratio',
    'New height for a width that keeps the same aspect ratio',
    ['width', 'height', 'newwidth'],
    (w, hh, nw) => [['New height', n((hh / w) * nw, 2)]],
  ],
  [
    'screensize',
    'Width and height of a screen from its diagonal and ratio',
    ['diagonal', 'ratiow', 'ratioh'],
    (d, a, b) => {
      const k = d / Math.hypot(a, b);
      return [
        ['Width', n(k * a, 2)],
        ['Height', n(k * b, 2)],
        ['Area', n(k * a * k * b, 2)],
      ];
    },
  ],
  [
    'ppi',
    'Pixel density of a screen',
    ['pxwidth', 'pxheight', 'inches'],
    (w, hh, d) => [['PPI', n(Math.hypot(w, hh) / d, 1)]],
  ],
  [
    'roofpitch',
    'Roof pitch angle from rise and run',
    ['rise', 'run'],
    (r, u) => [
      ['Angle', `${n((Math.atan(r / u) * 180) / PI, 2)}°`],
      ['Pitch', `${n((r / u) * 12, 2)}/12`],
      ['Rafter', n(Math.hypot(r, u))],
    ],
  ],
]);

def('physics', [
  ['speedcalc', 'Speed from distance and time', ['distance', 'time'], (d, t) => [['Speed', n(d / t)]]],
  [
    'traveltime',
    'Time to cover a distance at a speed',
    ['distance', 'speed'],
    (d, s) => [['Time', n(d / s)]],
  ],
  [
    'acceleration',
    'Acceleration from a change in speed over time',
    ['v0', 'v1', 'time'],
    (a, b, t) => [['Acceleration', n((b - a) / t)]],
  ],
  [
    'force',
    'Force from mass and acceleration (F = ma)',
    ['mass', 'accel'],
    (m, a) => [['Force', `${n(m * a)} N`]],
  ],
  ['weight', 'Weight of a mass on Earth', ['kg'], (m) => [['Weight', `${n(m * g0)} N`]]],
  [
    'planetweight',
    'Your weight on every planet',
    ['kg'],
    (m) =>
      Object.entries({
        Mercury: 0.378,
        Venus: 0.907,
        Earth: 1,
        Moon: 0.166,
        Mars: 0.377,
        Jupiter: 2.36,
        Saturn: 0.916,
        Uranus: 0.889,
        Neptune: 1.12,
        Pluto: 0.071,
      }).map(([p, f]) => [p, `${n(m * f, 1)} kg`]),
  ],
  [
    'momentum',
    'Momentum of a moving mass',
    ['mass', 'velocity'],
    (m, v) => [['Momentum', `${n(m * v)} kg·m/s`]],
  ],
  [
    'kinetic',
    'Kinetic energy of a moving mass',
    ['mass', 'velocity'],
    (m, v) => [['Kinetic energy', `${n(0.5 * m * v * v)} J`]],
  ],
  [
    'potential',
    'Gravitational potential energy',
    ['mass', 'height'],
    (m, hh) => [['Potential energy', `${n(m * g0 * hh)} J`]],
  ],
  [
    'workdone',
    'Work done by a force over a distance',
    ['force', 'distance'],
    (f, d) => [['Work', `${n(f * d)} J`]],
  ],
  ['powercalc', 'Power from work and time', ['joules', 'seconds'], (w, t) => [['Power', `${n(w / t)} W`]]],
  [
    'pressure',
    'Pressure from force over an area',
    ['force', 'area'],
    (f, a) => [['Pressure', `${n(f / a)} Pa`]],
  ],
  ['density', 'Density from mass and volume', ['mass', 'volume'], (m, v) => [['Density', n(m / v)]]],
  [
    'freefall',
    'Fall time and impact speed from a height',
    ['height'],
    (hh) => [
      ['Time', `${n(Math.sqrt((2 * hh) / g0))} s`],
      ['Speed', `${n(Math.sqrt(2 * g0 * hh))} m/s`],
    ],
  ],
  [
    'projectile',
    'Range, peak and flight time of a projectile',
    ['speed', 'degrees'],
    (v, d) => {
      const t = (d * PI) / 180;
      return [
        ['Range', `${n((v * v * Math.sin(2 * t)) / g0)} m`],
        ['Peak', `${n((v * Math.sin(t)) ** 2 / (2 * g0))} m`],
        ['Flight time', `${n((2 * v * Math.sin(t)) / g0)} s`],
      ];
    },
  ],
  [
    'pendulum',
    'Period of a simple pendulum',
    ['length'],
    (l) => [['Period', `${n(2 * PI * Math.sqrt(l / g0))} s`]],
  ],
  [
    'spring',
    "Spring force from Hooke's law",
    ['k', 'stretch'],
    (k, x) => [
      ['Force', `${n(k * x)} N`],
      ['Energy stored', `${n(0.5 * k * x * x)} J`],
    ],
  ],
  [
    'gravity',
    'Gravitational force between two masses',
    ['m1', 'm2', 'distance'],
    (a, b, r) => [['Force', `${n((G * a * b) / (r * r))} N`]],
  ],
  [
    'escapevelocity',
    'Escape velocity from a body',
    ['mass', 'radius'],
    (m, r) => [['Escape velocity', `${n(Math.sqrt((2 * G * m) / r))} m/s`]],
  ],
  [
    'orbitalperiod',
    'Orbital period around a body (Kepler)',
    ['mass', 'radius'],
    (m, r) => [['Period', `${n((2 * PI * Math.sqrt(r ** 3 / (G * m))) / 3600)} hours`]],
  ],
  [
    'centripetal',
    'Centripetal force on a body moving in a circle',
    ['mass', 'speed', 'radius'],
    (m, v, r) => [['Force', `${n((m * v * v) / r)} N`]],
  ],
  ['torque', 'Torque from force and lever arm', ['force', 'arm'], (f, r) => [['Torque', `${n(f * r)} N·m`]]],
  ['impulse', 'Impulse from force and time', ['force', 'time'], (f, t) => [['Impulse', `${n(f * t)} N·s`]]],
  [
    'emc2',
    "Energy in a mass (Einstein's E = mc²)",
    ['kg'],
    (m) => [
      ['Energy', `${n(m * c * c)} J`],
      ['TNT', `${n((m * c * c) / 4.184e9)} tons`],
    ],
  ],
  [
    'lorentz',
    'Time dilation factor at a speed (fraction of light speed)',
    ['fraction'],
    (f) => {
      assert(f >= 0 && f < 1, 'Use a fraction of light speed between 0 and 1.');
      return [['γ', n(1 / Math.sqrt(1 - f * f), 6)]];
    },
  ],
  [
    'wavespeed',
    'Wave speed from frequency and wavelength',
    ['frequency', 'wavelength'],
    (f, l) => [['Speed', `${n(f * l)} m/s`]],
  ],
  [
    'wavelength',
    'Wavelength of light or radio at a frequency',
    ['hertz'],
    (f) => [['Wavelength', `${n(c / f)} m`]],
  ],
  [
    'photonenergy',
    'Energy of a photon at a wavelength in nm',
    ['nm'],
    (l) => [
      ['Energy', `${n((h * c) / (l * 1e-9))} J`],
      ['eV', n((h * c) / (l * 1e-9) / 1.602176634e-19)],
    ],
  ],
  [
    'doppler',
    'Observed frequency from a moving source (sound)',
    ['frequency', 'sourcespeed'],
    (f, v) => [
      ['Approaching', `${n((f * 343) / (343 - v))} Hz`],
      ['Moving away', `${n((f * 343) / (343 + v))} Hz`],
    ],
  ],
  [
    'decibels',
    'Decibel difference between two power levels',
    ['p1', 'p2'],
    (a, b) => [['Difference', `${n(10 * Math.log10(b / a))} dB`]],
  ],
  [
    'soundtime',
    'How far away lightning was from the seconds until thunder',
    ['seconds'],
    (s) => [['Distance', `${n(s * 0.343, 2)} km (${n(s * 0.2131, 2)} mi)`]],
  ],
  [
    'heatenergy',
    'Heat needed to warm a mass (Q = mcΔT)',
    ['mass', 'specificheat', 'deltat'],
    (m, cc, t) => [['Heat', `${n(m * cc * t)} J`]],
  ],
  [
    'waterheat',
    'Energy and kettle time to heat water',
    ['litres', 'fromc', 'toc', 'watts'],
    (l, a, b, w) => {
      const q = l * 4186 * (b - a);
      return [
        ['Energy', `${n(q / 3.6e6, 3)} kWh`],
        ['Time', `${n(q / w / 60, 1)} minutes`],
      ];
    },
  ],
  [
    'idealgas',
    'Pressure of an ideal gas (PV = nRT)',
    ['moles', 'kelvin', 'litres'],
    (m, t, v) => [['Pressure', `${n((m * R * t) / (v / 1000))} Pa`]],
  ],
  [
    'buoyancy',
    'Buoyant force on a submerged volume of water',
    ['litres'],
    (v) => [['Buoyant force', `${n(v * 0.998 * g0)} N`]],
  ],
  [
    'efficiency',
    'Efficiency from energy out and energy in',
    ['out', 'in'],
    (o, i) => [['Efficiency', `${n((o / i) * 100, 2)}%`]],
  ],
  [
    'halflife',
    'Amount left after radioactive decay',
    ['amount', 'halflife', 'time'],
    (a, hl, t) => [['Remaining', n(a * 0.5 ** (t / hl))]],
  ],
  [
    'coulomb',
    'Electric force between two charges',
    ['q1', 'q2', 'distance'],
    (a, b, r) => [['Force', `${n((ke * a * b) / (r * r))} N`]],
  ],
  [
    'lightyears',
    'Light travel time over a distance in km',
    ['km'],
    (d) => [
      ['Light time', `${n(d / (c / 1000))} s`],
      ['Light years', n(d / 9.4607e12, 8)],
    ],
  ],
]);

def('money', [
  [
    'compoundinterest',
    'Compound interest on a deposit',
    ['principal', 'ratepct', 'years', 'perYear'],
    (p, r, y, k) => {
      const A = p * (1 + r / 100 / k) ** (k * y);
      return [
        ['Final amount', money(A)],
        ['Interest earned', money(A - p)],
      ];
    },
  ],
  [
    'simpleinterest',
    'Simple interest on an amount',
    ['principal', 'ratepct', 'years'],
    (p, r, y) => [
      ['Interest', money((p * r * y) / 100)],
      ['Total', money(p + (p * r * y) / 100)],
    ],
  ],
  [
    'savingsgoal',
    'Monthly saving needed to reach a goal',
    ['goal', 'ratepct', 'years'],
    (g, r, y) => {
      const i = r / 100 / 12;
      const m = y * 12;
      return [['Per month', money(i ? (g * i) / ((1 + i) ** m - 1) : g / m)]];
    },
  ],
  [
    'futurevalue',
    'What monthly deposits grow into',
    ['monthly', 'ratepct', 'years'],
    (d, r, y) => {
      const i = r / 100 / 12;
      const m = y * 12;
      const fv = i ? d * (((1 + i) ** m - 1) / i) : d * m;
      return [
        ['Future value', money(fv)],
        ['Deposited', money(d * m)],
        ['Growth', money(fv - d * m)],
      ];
    },
  ],
  [
    'presentvalue',
    'What a future amount is worth today',
    ['amount', 'ratepct', 'years'],
    (a, r, y) => [['Present value', money(a / (1 + r / 100) ** y)]],
  ],
  [
    'mortgagecalc',
    'Monthly mortgage payment and total interest',
    ['amount', 'ratepct', 'years'],
    (p, r, y) => {
      const i = r / 100 / 12;
      const m = y * 12;
      const pay = i ? (p * i) / (1 - (1 + i) ** -m) : p / m;
      return [
        ['Monthly', money(pay)],
        ['Total paid', money(pay * m)],
        ['Interest', money(pay * m - p)],
      ];
    },
  ],
  [
    'payoff',
    'Months to pay off a debt at a fixed payment',
    ['balance', 'ratepct', 'payment'],
    (b, r, p) => {
      const i = r / 100 / 12;
      assert(p > b * i, "That payment doesn't even cover the interest.");
      const m = i ? -Math.log(1 - (b * i) / p) / Math.log(1 + i) : b / p;
      return [
        ['Months', n(Math.ceil(m), 0)],
        ['Total paid', money(p * m)],
        ['Interest', money(p * m - b)],
      ];
    },
  ],
  [
    'apr2apy',
    'Turn an APR into the yearly rate you really get',
    ['aprpct', 'perYear'],
    (a, k) => [['APY', `${n(((1 + a / 100 / k) ** k - 1) * 100, 3)}%`]],
  ],
  [
    'cagr',
    'Compound annual growth rate between two values',
    ['start', 'end', 'years'],
    (a, b, y) => [['CAGR', `${n(((b / a) ** (1 / y) - 1) * 100, 2)}%`]],
  ],
  [
    'roi',
    'Return on investment',
    ['cost', 'value'],
    (a, b) => [
      ['ROI', `${n(((b - a) / a) * 100, 2)}%`],
      ['Profit', money(b - a)],
    ],
  ],
  [
    'rule72',
    'Years for money to double at a rate',
    ['ratepct'],
    (r) => [
      ['Rule of 72', `${n(72 / r, 1)} years`],
      ['Exact', `${n(Math.log(2) / Math.log(1 + r / 100), 2)} years`],
    ],
  ],
  [
    'inflation',
    'What an amount costs after years of inflation',
    ['amount', 'ratepct', 'years'],
    (a, r, y) => [
      ['Future cost', money(a * (1 + r / 100) ** y)],
      ['Buying power left', money(a / (1 + r / 100) ** y)],
    ],
  ],
  [
    'margin',
    'Profit margin and markup from cost and price',
    ['cost', 'price'],
    (cc, p) => [
      ['Margin', `${n(((p - cc) / p) * 100, 2)}%`],
      ['Markup', `${n(((p - cc) / cc) * 100, 2)}%`],
      ['Profit', money(p - cc)],
    ],
  ],
  [
    'markup',
    'Selling price from cost and markup %',
    ['cost', 'markuppct'],
    (cc, m) => [['Price', money(cc * (1 + m / 100))]],
  ],
  [
    'pricefrommargin',
    'Selling price needed for a target margin',
    ['cost', 'marginpct'],
    (cc, m) => {
      assert(m < 100, 'A margin has to be under 100%.');
      return [['Price', money(cc / (1 - m / 100))]];
    },
  ],
  [
    'breakeven',
    'Units needed to break even',
    ['fixedcosts', 'price', 'unitcost'],
    (f, p, u) => [['Units', n(Math.ceil(f / (p - u)), 0)]],
  ],
  [
    'salestax',
    'Price with sales tax / VAT added',
    ['price', 'taxpct'],
    (p, t) => [
      ['Tax', money((p * t) / 100)],
      ['Total', money(p * (1 + t / 100))],
    ],
  ],
  [
    'removetax',
    'Price before tax from a tax-included price',
    ['total', 'taxpct'],
    (p, t) => [
      ['Before tax', money(p / (1 + t / 100))],
      ['Tax part', money(p - p / (1 + t / 100))],
    ],
  ],
  [
    'splitbill',
    'Split a bill with tip between people',
    ['total', 'tippct', 'people'],
    (t, p, k) => [
      ['Each pays', money((t * (1 + p / 100)) / k)],
      ['Tip total', money((t * p) / 100)],
    ],
  ],
  [
    'hourly2salary',
    'Yearly pay from an hourly wage',
    ['hourly', 'hoursPerWeek'],
    (w, hh) => [
      ['Yearly', money(w * hh * 52)],
      ['Monthly', money((w * hh * 52) / 12)],
      ['Weekly', money(w * hh)],
    ],
  ],
  [
    'salary2hourly',
    'Hourly wage from a yearly salary',
    ['yearly', 'hoursPerWeek'],
    (y, hh) => [
      ['Hourly', money(y / 52 / hh)],
      ['Monthly', money(y / 12)],
    ],
  ],
  [
    'raise',
    'New salary after a raise',
    ['salary', 'raisepct'],
    (s, r) => [
      ['New salary', money(s * (1 + r / 100))],
      ['Difference', money((s * r) / 100)],
    ],
  ],
  [
    'overtime',
    'Pay including overtime',
    ['rate', 'hours', 'multiplier'],
    (r, hh, m) => [['Pay', money(Math.min(hh, 40) * r + Math.max(0, hh - 40) * r * m)]],
  ],
  [
    'unitprice',
    'Compare two package prices per unit',
    ['price1', 'size1', 'price2', 'size2'],
    (a, x, b, y) => [
      ['Option 1', `${money(a / x)} per unit`],
      ['Option 2', `${money(b / y)} per unit`],
      ['Better deal', a / x <= b / y ? 'Option 1' : 'Option 2'],
    ],
  ],
  [
    'dividend',
    'Dividend income and yield',
    ['shares', 'perShare', 'price'],
    (s, d, p) => [
      ['Yearly income', money(s * d)],
      ['Yield', `${n((d / p) * 100, 2)}%`],
    ],
  ],
  [
    'stockprofit',
    'Profit from buying and selling shares',
    ['shares', 'buy', 'sell', 'fees'],
    (s, b, x, f) => [
      ['Profit', money(s * (x - b) - f)],
      ['Return', `${n(((s * (x - b) - f) / (s * b)) * 100, 2)}%`],
    ],
  ],
  [
    'averagecost',
    'Average price after buying more shares',
    ['shares1', 'price1', 'shares2', 'price2'],
    (a, x, b, y) => [
      ['Average price', money((a * x + b * y) / (a + b))],
      ['Total shares', n(a + b)],
    ],
  ],
  [
    'depreciation',
    'Straight-line depreciation per year',
    ['cost', 'salvage', 'years'],
    (cc, s, y) => [['Per year', money((cc - s) / y)]],
  ],
  [
    'carloan',
    'Monthly car payment after a down payment',
    ['price', 'down', 'ratepct', 'months'],
    (p, d, r, m) => {
      const i = r / 100 / 12;
      const L = p - d;
      const pay = i ? (L * i) / (1 - (1 + i) ** -m) : L / m;
      return [
        ['Monthly', money(pay)],
        ['Total interest', money(pay * m - L)],
      ];
    },
  ],
  [
    'creditcard',
    'Months to clear a card paying a fixed amount',
    ['balance', 'aprpct', 'payment'],
    (b, r, p) => {
      const i = r / 100 / 12;
      assert(p > b * i, "That payment doesn't cover the monthly interest.");
      return [['Months', n(Math.ceil(-Math.log(1 - (b * i) / p) / Math.log(1 + i)), 0)]];
    },
  ],
  [
    'retirement',
    'Savings at retirement with monthly contributions',
    ['current', 'monthly', 'ratepct', 'years'],
    (cur, d, r, y) => {
      const i = r / 100 / 12;
      const m = y * 12;
      return [['At retirement', money(cur * (1 + i) ** m + (i ? d * (((1 + i) ** m - 1) / i) : d * m))]];
    },
  ],
  [
    'fourpercent',
    'Safe yearly withdrawal from savings (4% rule)',
    ['savings'],
    (s) => [
      ['Per year', money(s * 0.04)],
      ['Per month', money((s * 0.04) / 12)],
    ],
  ],
  [
    'fireNumber'.toLowerCase(),
    'Savings needed to retire on a yearly spend (25x rule)',
    ['yearlyspend'],
    (s) => [['Target', money(s * 25)]],
  ],
  [
    'emergencyfund',
    'Emergency fund size for some months of expenses',
    ['monthly', 'months'],
    (m, k) => [['Fund', money(m * k)]],
  ],
  [
    'budget503020',
    'Split income with the 50/30/20 rule',
    ['income'],
    (i) => [
      ['Needs (50%)', money(i * 0.5)],
      ['Wants (30%)', money(i * 0.3)],
      ['Savings (20%)', money(i * 0.2)],
    ],
  ],
]);

def('health', [
  [
    'bmr',
    'Calories burned at rest (Mifflin-St Jeor). Sex: 1 male, 0 female',
    ['kg', 'cm', 'age', 'male'],
    (w, hh, a, m) => [['BMR', `${n(10 * w + 6.25 * hh - 5 * a + (m ? 5 : -161), 0)} kcal/day`]],
  ],
  [
    'tdee',
    'Daily calories from BMR and activity (1.2 to 1.9)',
    ['bmr', 'activity'],
    (b, a) => [
      ['Maintain', `${n(b * a, 0)} kcal`],
      ['Lose 0.5 kg/week', `${n(b * a - 500, 0)} kcal`],
      ['Gain 0.5 kg/week', `${n(b * a + 500, 0)} kcal`],
    ],
  ],
  [
    'idealweight',
    'Ideal weight range for a height (BMI 18.5 to 25)',
    ['cm'],
    (hh) => [['Range', `${n(18.5 * (hh / 100) ** 2, 1)} to ${n(24.9 * (hh / 100) ** 2, 1)} kg`]],
  ],
  [
    'bodyfat',
    'Body fat % (US Navy method, male)',
    ['waistcm', 'neckcm', 'heightcm'],
    (w, nk, hh) => [
      [
        'Body fat',
        `${n(495 / (1.0324 - 0.19077 * Math.log10(w - nk) + 0.15456 * Math.log10(hh)) - 450, 1)}%`,
      ],
    ],
  ],
  ['waisthip', 'Waist-to-hip ratio', ['waist', 'hip'], (w, hh) => [['Ratio', n(w / hh, 2)]]],
  [
    'heartrate',
    'Heart rate training zones from your age',
    ['age'],
    (a) => {
      const max = 220 - a;
      return [
        ['Max', `${max} bpm`],
        ['Fat burn (60-70%)', `${n(max * 0.6, 0)}-${n(max * 0.7, 0)}`],
        ['Cardio (70-85%)', `${n(max * 0.7, 0)}-${n(max * 0.85, 0)}`],
      ];
    },
  ],
  [
    'onerepmax',
    'Estimated one-rep max (Epley)',
    ['weight', 'reps'],
    (w, r) => [['1RM', n(w * (1 + r / 30), 1)]],
  ],
  [
    'pace',
    'Running pace per km from distance and minutes',
    ['km', 'minutes'],
    (d, m) => {
      const p = m / d;
      return [
        ['Pace', `${Math.floor(p)}:${String(Math.round((p % 1) * 60)).padStart(2, '0')} /km`],
        ['Speed', `${n((d / m) * 60, 2)} km/h`],
      ];
    },
  ],
  [
    'racetime',
    'Predicted race time for another distance (Riegel)',
    ['km', 'minutes', 'targetkm'],
    (d, t, x) => [['Predicted', `${n(t * (x / d) ** 1.06, 1)} minutes`]],
  ],
  ['water', 'Daily water target from body weight', ['kg'], (w) => [['Water', `${n(w * 0.033, 1)} litres`]]],
  [
    'protein',
    'Daily protein range from body weight',
    ['kg'],
    (w) => [
      ['Sedentary', `${n(w * 0.8, 0)} g`],
      ['Active', `${n(w * 1.6, 0)}-${n(w * 2.2, 0)} g`],
    ],
  ],
  [
    'macros',
    'Grams of protein, carbs and fat for a calorie goal (30/40/30)',
    ['calories'],
    (k) => [
      ['Protein', `${n((k * 0.3) / 4, 0)} g`],
      ['Carbs', `${n((k * 0.4) / 4, 0)} g`],
      ['Fat', `${n((k * 0.3) / 9, 0)} g`],
    ],
  ],
  [
    'caloriesburned',
    'Calories burned by activity (MET x kg x hours)',
    ['met', 'kg', 'minutes'],
    (m, w, t) => [['Burned', `${n((m * w * t) / 60, 0)} kcal`]],
  ],
  [
    'steps2km',
    'Distance from a step count',
    ['steps', 'heightcm'],
    (s, hh) => [['Distance', `${n((s * hh * 0.415) / 100000, 2)} km`]],
  ],
  [
    'sleepcycles',
    'Good wake-up times if you fall asleep at an hour (0-23.5)',
    ['bedhour'],
    (b) => [
      [
        'Wake up at',
        [4, 5, 6]
          .map((k) => {
            const t = (b + 0.25 + k * 1.5) % 24;
            return `${Math.floor(t)}:${String(Math.round((t % 1) * 60)).padStart(2, '0')}`;
          })
          .join(', '),
      ],
    ],
  ],
  [
    'bac',
    'Rough blood alcohol estimate (Widmark). Not for deciding to drive',
    ['drinks', 'kg', 'hours', 'male'],
    (d, w, t, m) => [
      ['BAC', `${n(Math.max(0, ((d * 14) / (w * 1000 * (m ? 0.68 : 0.55))) * 100 - 0.015 * t), 3)}%`],
    ],
  ],
  [
    'duedate',
    'Pregnancy due date from the last period (days ago)',
    ['daysago'],
    (d) => [
      ['Due', new Date(Date.now() + (280 - d) * 86400000).toDateString()],
      ['Week', n(Math.floor(d / 7), 0)],
    ],
  ],
  [
    'dogyears',
    'Dog age in human years',
    ['dogage'],
    (a) => [['Human years', n(a <= 0 ? 0 : 16 * Math.log(a) + 31, 0)]],
  ],
  [
    'catyears',
    'Cat age in human years',
    ['catage'],
    (a) => [['Human years', n(a <= 1 ? a * 15 : a <= 2 ? 24 : 24 + (a - 2) * 4, 0)]],
  ],
  [
    'bsa',
    'Body surface area (Mosteller)',
    ['cm', 'kg'],
    (hh, w) => [['BSA', `${n(Math.sqrt((hh * w) / 3600), 2)} m²`]],
  ],
]);

def('electronics', [
  [
    'ohm',
    "Ohm's law: current and power from voltage and resistance",
    ['volts', 'ohms'],
    (v, r) => [
      ['Current', `${n(v / r)} A`],
      ['Power', `${n((v * v) / r)} W`],
    ],
  ],
  [
    'ohmcurrent',
    'Voltage and power from current and resistance',
    ['amps', 'ohms'],
    (i, r) => [
      ['Voltage', `${n(i * r)} V`],
      ['Power', `${n(i * i * r)} W`],
    ],
  ],
  ['watts', 'Power from voltage and current', ['volts', 'amps'], (v, i) => [['Power', `${n(v * i)} W`]]],
  ['amps', 'Current drawn by a device', ['watts', 'volts'], (p, v) => [['Current', `${n(p / v)} A`]]],
  [
    'series',
    'Total of resistors in series (up to 6)',
    ['r1', 'r2', 'r3?', 'r4?', 'r5?', 'r6?'],
    (...r) => [['Total', `${n(r.filter(Number.isFinite).reduce((s, x) => s + x, 0))} Ω`]],
  ],
  [
    'parallel',
    'Total of resistors in parallel (up to 6)',
    ['r1', 'r2', 'r3?', 'r4?', 'r5?', 'r6?'],
    (...r) => [['Total', `${n(1 / r.filter(Number.isFinite).reduce((s, x) => s + 1 / x, 0))} Ω`]],
  ],
  [
    'voltagedivider',
    'Output of a voltage divider',
    ['vin', 'r1', 'r2'],
    (v, a, b) => [['Vout', `${n((v * b) / (a + b))} V`]],
  ],
  [
    'ledresistor',
    'Resistor for an LED',
    ['supply', 'ledvolts', 'milliamps'],
    (s, l, m) => [
      ['Resistor', `${n((s - l) / (m / 1000), 1)} Ω`],
      ['Power', `${n((s - l) * (m / 1000), 3)} W`],
    ],
  ],
  [
    'rctime',
    'RC time constant and 99% charge time',
    ['ohms', 'farads'],
    (r, cc) => [
      ['τ', `${n(r * cc)} s`],
      ['~99% charged', `${n(5 * r * cc)} s`],
    ],
  ],
  [
    'capenergy',
    'Energy stored in a capacitor',
    ['farads', 'volts'],
    (cc, v) => [['Energy', `${n(0.5 * cc * v * v)} J`]],
  ],
  [
    'resonance',
    'Resonant frequency of an LC circuit',
    ['henries', 'farads'],
    (l, cc) => [['Frequency', `${n(1 / (2 * PI * Math.sqrt(l * cc)))} Hz`]],
  ],
  [
    'batterylife',
    'Battery life from capacity and load',
    ['mah', 'loadma'],
    (cap, l) => [['Runtime', `${n((cap / l) * 0.85, 2)} hours (with 15% margin)`]],
  ],
  [
    'wh2mah',
    'Watt-hours to mAh at a voltage',
    ['wh', 'volts'],
    (w, v) => [['Capacity', `${n((w / v) * 1000, 0)} mAh`]],
  ],
  [
    'mah2wh',
    'mAh to watt-hours at a voltage',
    ['mah', 'volts'],
    (m, v) => [['Energy', `${n((m * v) / 1000, 2)} Wh`]],
  ],
  [
    'chargetime',
    'Time to charge a battery',
    ['mah', 'chargerma'],
    (m, cc) => [['Time', `${n((m / cc) * 1.2, 1)} hours`]],
  ],
  [
    'energycost',
    'Running cost of an appliance',
    ['watts', 'hoursPerDay', 'pricePerKwh'],
    (w, hh, p) => [
      ['Per day', money((w * hh * p) / 1000)],
      ['Per month', money((w * hh * p * 30) / 1000)],
      ['Per year', money((w * hh * p * 365) / 1000)],
    ],
  ],
  [
    'wiredrop',
    'Voltage drop over copper wire',
    ['amps', 'metres', 'mm2'],
    (i, l, a) => [['Drop', `${n((2 * l * 0.0175 * i) / a, 3)} V`]],
  ],
  [
    'dbm',
    'dBm to milliwatts and watts',
    ['dbm'],
    (d) => [
      ['mW', n(10 ** (d / 10))],
      ['W', n(10 ** (d / 10) / 1000)],
    ],
  ],
  ['mw2dbm', 'Milliwatts to dBm', ['mw'], (m) => [['dBm', n(10 * Math.log10(m), 2)]]],
  [
    'solar',
    'Daily energy from solar panels',
    ['panelwatts', 'panels', 'sunhours'],
    (w, k, s) => [['Per day', `${n((w * k * s * 0.8) / 1000, 2)} kWh (80% efficiency)`]],
  ],
]);

def('chemistry', [
  ['molarity', 'Molarity of a solution', ['moles', 'litres'], (m, l) => [['Molarity', `${n(m / l)} M`]]],
  [
    'moles',
    'Moles from mass and molar mass',
    ['grams', 'molarmass'],
    (g, m) => [
      ['Moles', n(g / m)],
      ['Particles', n((g / m) * NA)],
    ],
  ],
  [
    'dilution',
    'Volume of stock for a dilution (C1V1 = C2V2)',
    ['c1', 'c2', 'v2'],
    (a, b, v) => [
      ['Stock volume', n((b * v) / a)],
      ['Add solvent', n(v - (b * v) / a)],
    ],
  ],
  [
    'phcalc',
    'pH from hydrogen ion concentration',
    ['concentration'],
    (cc) => [
      ['pH', n(-Math.log10(cc), 3)],
      ['pOH', n(14 + Math.log10(cc), 3)],
    ],
  ],
  ['hplus', 'Hydrogen ion concentration from pH', ['ph'], (p) => [['[H+]', `${n(10 ** -p)} M`]]],
  [
    'percentyield',
    'Percent yield of a reaction',
    ['actual', 'theoretical'],
    (a, t) => [['Yield', `${n((a / t) * 100, 2)}%`]],
  ],
  [
    'gaslaw',
    'New volume when temperature changes (Charles)',
    ['v1', 'k1', 'k2'],
    (v, a, b) => [['New volume', n((v * b) / a)]],
  ],
  [
    'boyle',
    'New pressure when volume changes (Boyle)',
    ['p1', 'v1', 'v2'],
    (p, a, b) => [['New pressure', n((p * a) / b)]],
  ],
  [
    'kinetictemp',
    'Average kinetic energy of a gas molecule at a temperature',
    ['kelvin'],
    (t) => [['Energy', `${n(1.5 * kB * t)} J`]],
  ],
  [
    'massfraction',
    'Mass percent of a solute',
    ['solute', 'solution'],
    (a, b) => [['Mass %', `${n((a / b) * 100, 3)}%`]],
  ],
  [
    'ppm',
    'Parts per million from mass of solute and solution',
    ['solute', 'solution'],
    (a, b) => [['ppm', n((a / b) * 1e6, 2)]],
  ],
  ['avogadro', 'Particles in a number of moles', ['moles'], (m) => [['Particles', n(m * NA)]]],
  [
    'halflifefind',
    'Half-life from start and end amounts over a time',
    ['start', 'end', 'time'],
    (a, b, t) => [['Half-life', n((t * Math.log(2)) / Math.log(a / b))]],
  ],
  [
    'boilingpoint',
    'Water boiling point at an altitude in metres',
    ['metres'],
    (m) => [['Boils at', `${n(100 - m * 0.0033, 1)} °C`]],
  ],
  [
    'dewpoint',
    'Dew point from temperature and humidity',
    ['celsius', 'humidity'],
    (t, rh) => {
      const a = (17.27 * t) / (237.7 + t) + Math.log(rh / 100);
      return [['Dew point', `${n((237.7 * a) / (17.27 - a), 1)} °C`]];
    },
  ],
]);

def('stats', [
  ['zscore', 'Z-score of a value', ['value', 'mean', 'stdev'], (x, m, s) => [['Z', n((x - m) / s, 3)]]],
  [
    'normalcdf',
    'Chance a normal value is below x',
    ['x', 'mean', 'stdev'],
    (x, m, s) => {
      const z = (x - m) / s / Math.SQRT2;
      const t = 1 / (1 + 0.3275911 * Math.abs(z));
      const erf =
        1 -
        ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) *
          t *
          Math.exp(-z * z);
      return [['P(X < x)', `${n(((1 + Math.sign(z) * erf) / 2) * 100, 2)}%`]];
    },
  ],
  [
    'binomial',
    'Chance of exactly k successes in n tries',
    ['n', 'k', 'p'],
    (N, k, p) => {
      let comb = 1;
      for (let i = 1; i <= k; i++) comb = (comb * (N - k + i)) / i;
      return [['Probability', `${n(comb * p ** k * (1 - p) ** (N - k) * 100, 4)}%`]];
    },
  ],
  [
    'atleastone',
    'Chance of at least one success in n tries',
    ['p', 'tries'],
    (p, t) => [['Chance', `${n((1 - (1 - p) ** t) * 100, 3)}%`]],
  ],
  [
    'triesneeded',
    'Tries needed for a 50/90/99% chance of at least one hit',
    ['p'],
    (p) => [50, 90, 99].map((x) => [`${x}%`, n(Math.ceil(Math.log(1 - x / 100) / Math.log(1 - p)), 0)]),
  ],
  [
    'samplesize',
    'Survey sample size for a margin of error (95%)',
    ['marginpct', 'population'],
    (e, N) => {
      const n0 = (1.96 ** 2 * 0.25) / (e / 100) ** 2;
      return [['Sample size', n(Math.ceil(n0 / (1 + (n0 - 1) / N)), 0)]];
    },
  ],
  [
    'marginoferror',
    'Margin of error for a survey result (95%)',
    ['samplesize', 'percent'],
    (N, p) => [['Margin', `±${n(1.96 * Math.sqrt(((p / 100) * (1 - p / 100)) / N) * 100, 2)}%`]],
  ],
  [
    'expectedvalue',
    'Expected value of a bet',
    ['winchance', 'win', 'lose'],
    (p, w, l) => [['Expected value', n(p * w - (1 - p) * l)]],
  ],
  [
    'odds',
    'Turn decimal odds into implied chance',
    ['decimalodds'],
    (o) => [
      ['Implied chance', `${n(100 / o, 2)}%`],
      ['Fractional', `${n(o - 1, 2)}/1`],
    ],
  ],
  [
    'weightedavg',
    'Weighted average of up to 3 value/weight pairs',
    ['v1', 'w1', 'v2', 'w2', 'v3?', 'w3?'],
    (a, x, b, y, cc = 0, z = 0) => [
      ['Weighted average', n((a * x + b * y + (cc || 0) * (z || 0)) / (x + y + (z || 0)))],
    ],
  ],
  [
    'growth',
    'Exponential growth after periods',
    ['start', 'ratepct', 'periods'],
    (s, r, p) => [['Result', n(s * (1 + r / 100) ** p)]],
  ],
  [
    'doublingtime',
    'Doubling time at a growth rate',
    ['ratepct'],
    (r) => [['Doubling time', `${n(Math.log(2) / Math.log(1 + r / 100), 2)} periods`]],
  ],
  ['ratio', 'Solve a ratio a:b = c:x', ['a', 'b', 'c'], (a, b, cc) => [['x', n((b * cc) / a)]]],
  [
    'proportion',
    'Share an amount in a ratio of two parts',
    ['amount', 'part1', 'part2'],
    (a, x, y) => [
      ['Part 1', n((a * x) / (x + y))],
      ['Part 2', n((a * y) / (x + y))],
    ],
  ],
  [
    'gradecalc',
    'Score needed on the final to reach a target grade',
    ['current', 'target', 'finalweightpct'],
    (cur, t, w) => [['Needed on final', `${n((t - cur * (1 - w / 100)) / (w / 100), 1)}%`]],
  ],
  [
    'gpa',
    'GPA from percentage (US 4.0 scale, rough)',
    ['percent'],
    (p) => [
      [
        'GPA',
        p >= 93
          ? '4.0'
          : p >= 90
            ? '3.7'
            : p >= 87
              ? '3.3'
              : p >= 83
                ? '3.0'
                : p >= 80
                  ? '2.7'
                  : p >= 77
                    ? '2.3'
                    : p >= 73
                      ? '2.0'
                      : p >= 70
                        ? '1.7'
                        : p >= 67
                          ? '1.3'
                          : p >= 65
                            ? '1.0'
                            : '0.0',
      ],
    ],
  ],
]);

def('everyday', [
  [
    'fuelcost',
    'Fuel cost for a trip',
    ['km', 'litresPer100km', 'pricePerLitre'],
    (d, e, p) => [
      ['Fuel', `${n((d * e) / 100, 2)} L`],
      ['Cost', money(((d * e) / 100) * p)],
    ],
  ],
  ['mpg', 'Miles per gallon to litres per 100 km', ['mpg'], (m) => [['L/100km', n(235.215 / m, 2)]]],
  [
    'l100km',
    'Litres per 100 km to miles per gallon',
    ['litresPer100km'],
    (l) => [
      ['MPG (US)', n(235.215 / l, 2)],
      ['MPG (UK)', n(282.481 / l, 2)],
    ],
  ],
  [
    'evcost',
    'Electric car charging cost for a distance',
    ['km', 'kwhPer100km', 'pricePerKwh'],
    (d, e, p) => [
      ['Energy', `${n((d * e) / 100, 2)} kWh`],
      ['Cost', money(((d * e) / 100) * p)],
    ],
  ],
  [
    'eta',
    'Arrival time for a trip starting now',
    ['km', 'kmh'],
    (d, s) => [
      ['Driving time', `${Math.floor(d / s)} h ${Math.round(((d / s) % 1) * 60)} min`],
      ['Arrives', `<t:${Math.floor(Date.now() / 1000 + (d / s) * 3600)}:t>`],
    ],
  ],
  [
    'paint',
    'Paint needed for a wall',
    ['widthm', 'heightm', 'coats'],
    (w, hh, k) => [['Paint', `${n((w * hh * k) / 10, 2)} L (at 10 m²/L)`]],
  ],
  [
    'tiles',
    'Tiles needed for a floor',
    ['aream2', 'tilecm', 'wastepct'],
    (a, t, w) => [['Tiles', n(Math.ceil((a / (t / 100) ** 2) * (1 + w / 100)), 0)]],
  ],
  [
    'flooring',
    'Flooring boxes needed',
    ['aream2', 'boxm2'],
    (a, b) => [['Boxes', n(Math.ceil((a * 1.1) / b), 0)]],
  ],
  [
    'concrete',
    'Concrete for a slab',
    ['lengthm', 'widthm', 'depthcm'],
    (l, w, d) => [
      ['Volume', `${n(l * w * (d / 100), 3)} m³`],
      ['60 lb bags (approx.)', n(Math.ceil((l * w * (d / 100)) / 0.0127), 0)],
    ],
  ],
  [
    'recipe',
    'Scale a recipe amount to more servings',
    ['amount', 'servings', 'newservings'],
    (a, s, x) => [['New amount', n((a * x) / s, 2)]],
  ],
  [
    'cooktime',
    'Roasting time by weight (minutes per kg)',
    ['kg', 'minPerKg'],
    (w, m) => [['Time', `${Math.floor((w * m) / 60)} h ${Math.round((w * m) % 60)} min`]],
  ],
  [
    'ovenconvert',
    'Fan oven temperature from a conventional one (°C)',
    ['celsius'],
    (t) => [
      ['Fan', `${n(t - 20, 0)} °C`],
      ['Fahrenheit', `${n((t * 9) / 5 + 32, 0)} °F`],
    ],
  ],
  [
    'rice',
    'Water for rice',
    ['cupsRice'],
    (r) => [['Water', `${n(r * 1.5, 2)} cups (white) / ${n(r * 2, 2)} cups (brown)`]],
  ],
  ['coffeeratio', 'Coffee for a brew at 1:16', ['waterml'], (w) => [['Coffee', `${n(w / 16, 1)} g`]]],
  [
    'pizza',
    'Which pizza is the better deal by area',
    ['diameter1', 'price1', 'diameter2', 'price2'],
    (a, x, b, y) => {
      const p1 = x / (PI * (a / 2) ** 2);
      const p2 = y / (PI * (b / 2) ** 2);
      return [
        ['Pizza 1', `${money(p1 * 100)} per 100 units²`],
        ['Pizza 2', `${money(p2 * 100)} per 100 units²`],
        ['Better deal', p1 <= p2 ? 'Pizza 1' : 'Pizza 2'],
      ];
    },
  ],
  [
    'tipcalc',
    'Tip at 10, 15, 18, 20 and 25%',
    ['bill'],
    (b) =>
      [10, 15, 18, 20, 25].map((p) => [
        `${p}%`,
        `${money((b * p) / 100)} (total ${money(b * (1 + p / 100))})`,
      ]),
  ],
  [
    'discountstack',
    'Price after two stacked discounts',
    ['price', 'firstpct', 'secondpct'],
    (p, a, b) => [
      ['Final price', money(p * (1 - a / 100) * (1 - b / 100))],
      ['Total discount', `${n((1 - (1 - a / 100) * (1 - b / 100)) * 100, 2)}%`],
    ],
  ],
  [
    'saleprice',
    'Original price from a sale price and discount',
    ['saleprice', 'discountpct'],
    (s, d) => [['Original', money(s / (1 - d / 100))]],
  ],
  [
    'downloadtime',
    'Download time for a file size at a speed',
    ['megabytes', 'mbps'],
    (s, v) => {
      const t = (s * 8) / v;
      return [
        [
          'Time',
          t > 3600 ? `${n(t / 3600, 2)} hours` : t > 60 ? `${n(t / 60, 1)} minutes` : `${n(t, 1)} seconds`,
        ],
      ];
    },
  ],
  [
    'streamdata',
    'Data used streaming video for hours at a quality (1 SD, 2 HD, 3 4K)',
    ['hours', 'quality'],
    (hh, q) => [['Data', `${n(hh * ({ 1: 0.7, 2: 3, 3: 7 }[q] || 3), 1)} GB`]],
  ],
  [
    'typingspeed',
    'Words per minute from characters and seconds',
    ['characters', 'seconds'],
    (k, s) => [['WPM', n(k / 5 / (s / 60), 1)]],
  ],
  [
    'readingtime',
    'Reading and speaking time for a word count',
    ['words'],
    (w) => [
      ['Reading', `${n(w / 238, 1)} min`],
      ['Speaking', `${n(w / 140, 1)} min`],
    ],
  ],
  [
    'agediff',
    'Age gap and the "half your age plus seven" rule',
    ['age1', 'age2'],
    (a, b) => [
      ['Gap', `${Math.abs(a - b)} years`],
      ['Min age for older', n(Math.max(a, b) / 2 + 7, 1)],
    ],
  ],
  [
    'windchill',
    'Wind chill from °C and wind km/h',
    ['celsius', 'kmh'],
    (t, v) => [['Feels like', `${n(13.12 + 0.6215 * t - 11.37 * v ** 0.16 + 0.3965 * t * v ** 0.16, 1)} °C`]],
  ],
  [
    'heatindex',
    'Heat index from °C and humidity',
    ['celsius', 'humidity'],
    (t, rh) => {
      const f = (t * 9) / 5 + 32;
      const hi =
        -42.379 +
        2.04901523 * f +
        10.14333127 * rh -
        0.22475541 * f * rh -
        0.00683783 * f * f -
        0.05481717 * rh * rh +
        0.00122874 * f * f * rh +
        0.00085282 * f * rh * rh -
        0.00000199 * f * f * rh * rh;
      return [['Feels like', `${n(((f < 80 ? f : hi) - 32) * (5 / 9), 1)} °C`]];
    },
  ],
  [
    'horizon',
    'Distance to the horizon from an eye height in metres',
    ['metres'],
    (m) => [['Horizon', `${n(3.57 * Math.sqrt(m), 2)} km`]],
  ],
]);

def('numbers', [
  [
    'percentoff',
    'What percent one number is of another',
    ['part', 'whole'],
    (a, b) => [['Percent', `${n((a / b) * 100, 3)}%`]],
  ],
  [
    'increaseby',
    'Increase a number by a percent',
    ['number', 'pct'],
    (x, p) => [['Result', n(x * (1 + p / 100))]],
  ],
  [
    'decreaseby',
    'Decrease a number by a percent',
    ['number', 'pct'],
    (x, p) => [['Result', n(x * (1 - p / 100))]],
  ],
  [
    'reversepercent',
    'Original number before a percent increase',
    ['result', 'pct'],
    (x, p) => [['Original', n(x / (1 + p / 100))]],
  ],
  [
    'percentpoint',
    'Percentage points vs percent change between two rates',
    ['oldpct', 'newpct'],
    (a, b) => [
      ['Points', n(b - a, 3)],
      ['Relative change', `${n(((b - a) / a) * 100, 2)}%`],
    ],
  ],
  [
    'lerp',
    'Value part way between two numbers',
    ['from', 'to', 't'],
    (a, b, t) => [['Result', n(a + (b - a) * t)]],
  ],
  [
    'maprange',
    'Map a value from one range to another',
    ['value', 'inmin', 'inmax', 'outmin', 'outmax'],
    (v, a, b, x, y) => [['Mapped', n(x + ((v - a) * (y - x)) / (b - a))]],
  ],
  [
    'clamp',
    'Clamp a number between a min and max',
    ['value', 'min', 'max'],
    (v, a, b) => [['Clamped', n(Math.min(b, Math.max(a, v)))]],
  ],
  [
    'rootn',
    'The nth root of a number',
    ['number', 'n'],
    (x, k) => [['Root', n(Math.sign(x) * Math.abs(x) ** (1 / k), 8)]],
  ],
  [
    'logn',
    'Logarithm of a number in any base',
    ['number', 'base'],
    (x, b) => [['Log', n(Math.log(x) / Math.log(b), 8)]],
  ],
  [
    'sigfig',
    'Round a number to significant figures',
    ['number', 'figures'],
    (x, k) => [['Result', String(Number(x.toPrecision(k)))]],
  ],
  [
    'scientific',
    'Write a number in scientific notation',
    ['number'],
    (x) => [
      ['Scientific', x.toExponential()],
      [
        'Engineering',
        (() => {
          const e = Math.floor(Math.log10(Math.abs(x)) / 3) * 3;
          return `${n(x / 10 ** e, 6)} × 10^${e}`;
        })(),
      ],
    ],
  ],
  ['triangular', 'The nth triangular number', ['n'], (k) => [['Result', n((k * (k + 1)) / 2, 0)]]],
  [
    'arithmetic',
    'Nth term and sum of an arithmetic sequence',
    ['first', 'difference', 'n'],
    (a, d, k) => [
      ['Nth term', n(a + (k - 1) * d)],
      ['Sum', n((k / 2) * (2 * a + (k - 1) * d))],
    ],
  ],
  [
    'geometric',
    'Nth term and sum of a geometric sequence',
    ['first', 'ratio', 'n'],
    (a, r, k) => [
      ['Nth term', n(a * r ** (k - 1))],
      ['Sum', n(r === 1 ? a * k : (a * (1 - r ** k)) / (1 - r))],
    ],
  ],
  ['linear', 'Solve ax + b = c', ['a', 'b', 'c'], (a, b, cc) => [['x', n((cc - b) / a)]]],
  [
    'system2',
    'Solve two linear equations a1x + b1y = c1, a2x + b2y = c2',
    ['a1', 'b1', 'c1', 'a2', 'b2', 'c2'],
    (a, b, cc, d, e, f) => {
      const det = a * e - b * d;
      assert(det !== 0, 'Those equations have no single solution.');
      return [
        ['x', n((cc * e - b * f) / det)],
        ['y', n((a * f - cc * d) / det)],
      ];
    },
  ],
  [
    'cubic',
    'Real roots of ax³ + bx² + cx + d = 0',
    ['a', 'b', 'c', 'd'],
    (a, b, cc, d) => {
      const roots = [];
      const f = (x) => ((a * x + b) * x + cc) * x + d;
      for (let x = -1000; x < 1000; x += 0.5) {
        let [lo, hi] = [x, x + 0.5];
        if (f(lo) === 0) roots.push(lo);
        else if (f(lo) * f(hi) < 0) {
          for (let i = 0; i < 80; i++) {
            const m = (lo + hi) / 2;
            if (f(lo) * f(m) <= 0) hi = m;
            else lo = m;
          }
          roots.push((lo + hi) / 2);
        }
      }
      return [['Real roots', roots.map((r) => n(r, 6)).join(', ') || 'none between -1000 and 1000']];
    },
  ],
  [
    'vector',
    'Length and angle of a 2D vector',
    ['x', 'y'],
    (x, y) => [
      ['Length', n(Math.hypot(x, y))],
      ['Angle', `${n((Math.atan2(y, x) * 180) / PI, 3)}°`],
    ],
  ],
  [
    'dotproduct',
    'Dot product and angle between two 3D vectors',
    ['x1', 'y1', 'z1', 'x2', 'y2', 'z2'],
    (a, b, cc, x, y, z) => {
      const dot = a * x + b * y + cc * z;
      return [
        ['Dot', n(dot)],
        ['Angle', `${n((Math.acos(dot / (Math.hypot(a, b, cc) * Math.hypot(x, y, z))) * 180) / PI, 3)}°`],
      ];
    },
  ],
  [
    'crossproduct',
    'Cross product of two 3D vectors',
    ['x1', 'y1', 'z1', 'x2', 'y2', 'z2'],
    (a, b, cc, x, y, z) => [['Cross', `(${n(b * z - cc * y)}, ${n(cc * x - a * z)}, ${n(a * y - b * x)})`]],
  ],
  [
    'det3',
    'Determinant of a 3x3 matrix (row by row)',
    ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i'],
    (a, b, cc, d, e, f, gg, hh, i) => [
      ['Determinant', n(a * (e * i - f * hh) - b * (d * i - f * gg) + cc * (d * hh - e * gg))],
    ],
  ],
  [
    'harmonic',
    'Harmonic and geometric mean of two numbers',
    ['a', 'b'],
    (a, b) => [
      ['Harmonic', n((2 * a * b) / (a + b))],
      ['Geometric', n(Math.sqrt(a * b))],
      ['Arithmetic', n((a + b) / 2)],
    ],
  ],
  [
    'golden',
    'Split a length by the golden ratio',
    ['length'],
    (l) => [
      ['Longer', n(l / 1.6180339887)],
      ['Shorter', n(l - l / 1.6180339887)],
    ],
  ],
]);

def('computing', [
  [
    'bitrate',
    'File size for a bitrate and duration',
    ['kbps', 'seconds'],
    (k, s) => [['Size', `${n((k * s) / 8 / 1024, 2)} MB`]],
  ],
  [
    'videosize',
    'Bitrate needed to fit a video into a size',
    ['megabytes', 'seconds'],
    (m, s) => [['Total bitrate', `${n((m * 8 * 1024) / s, 0)} kbps`]],
  ],
  [
    'imagesize',
    'Uncompressed image size in memory',
    ['width', 'height', 'bitsPerPixel'],
    (w, hh, b) => [['Size', `${n((w * hh * b) / 8 / 1048576, 2)} MB`]],
  ],
  [
    'raid',
    'Usable space for a RAID level (0, 1, 5, 6, 10)',
    ['disks', 'tbEach', 'level'],
    (d, s, l) => [
      ['Usable', `${n({ 0: d * s, 1: s, 5: (d - 1) * s, 6: (d - 2) * s, 10: (d * s) / 2 }[l] ?? NaN, 2)} TB`],
    ],
  ],
  [
    'uptimecalc',
    'Allowed downtime for an uptime %',
    ['pct'],
    (p) => [
      ['Per year', `${n((1 - p / 100) * 525600, 1)} min`],
      ['Per month', `${n((1 - p / 100) * 43800, 1)} min`],
      ['Per day', `${n((1 - p / 100) * 86400, 1)} s`],
    ],
  ],
  ['fps2ms', 'Frame time for a frame rate', ['fps'], (f) => [['Frame time', `${n(1000 / f, 3)} ms`]]],
  [
    'mousedpi',
    'eDPI and cm/360 from DPI and sensitivity (Valorant/CS scale)',
    ['dpi', 'sens'],
    (d, s) => [
      ['eDPI', n(d * s, 1)],
      ['cm/360 (CS2)', n((2.54 * 360) / (d * s * 0.022), 2)],
    ],
  ],
  [
    'sens',
    'Convert game sensitivity (CS2 to Valorant and back)',
    ['cs2sens'],
    (s) => [
      ['Valorant', n(s / 3.181818, 3)],
      ['From Valorant x', n(s * 3.181818, 3)],
    ],
  ],
  [
    'gpuvram',
    'VRAM needed for an AI model (billions of params, bits)',
    ['billions', 'bits'],
    (b, k) => [['VRAM', `${n(((b * k) / 8) * 1.2, 1)} GB (with 20% overhead)`]],
  ],
  [
    'tokencost',
    'Cost of LLM tokens at a price per million',
    ['tokens', 'pricePerMillion'],
    (t, p) => [['Cost', money((t / 1e6) * p)]],
  ],
  [
    'hashrate',
    'Expected time to find a hash at a difficulty',
    ['difficulty', 'hashesPerSecond'],
    (d, hh) => [['Time', `${n((d * 2 ** 32) / hh / 3600, 2)} hours`]],
  ],
  [
    'entropy',
    'Password strength for a length and character set size',
    ['length', 'charset'],
    (l, k) => {
      const bits = l * Math.log2(k);
      return [
        ['Entropy', `${n(bits, 1)} bits`],
        ['Crack time at 10B/s', `${n(2 ** bits / 1e10 / 31557600, 2)} years`],
      ];
    },
  ],
]);

const SECTION_ICON = {
  geometry: '📐',
  physics: '🧲',
  money: '💰',
  health: '❤️',
  electronics: '🔌',
  chemistry: '⚗️',
  stats: '📊',
  everyday: '🏠',
  numbers: '🔢',
  computing: '💻',
};

module.exports = T.map(([name, description, inputs, fn, section]) => {
  const options = inputs.map((spec) => {
    const optional = spec.endsWith('?');
    const key = spec.replace('?', '').toLowerCase();
    return { name: key, type: 'number', required: !optional, description: key };
  });
  return {
    name,
    description,
    category: 'calculators',
    section,
    options,
    run(ctx, a) {
      const vals = options.map((o) => (a[o.name] === undefined ? NaN : a[o.name]));
      const rows = fn(...vals);
      for (const [, v] of rows)
        assert(!/NaN|Infinity/.test(String(v)), "Those numbers don't work for this formula.");
      return card({
        title: `${SECTION_ICON[section]} ${name}`,
        description: `${options
          .map((o) => `**${o.name}** ${vals[options.indexOf(o)]}`)
          .filter((s) => !s.endsWith('NaN'))
          .join(' · ')}\n\n${rows.map(([k, v]) => `**${k}:** ${v}`).join('\n')}`,
        color: C.info,
      });
    },
  };
});
