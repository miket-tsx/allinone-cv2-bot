// Reads .litematic and Sponge .schem files and turns them into block lists.
// No paste-side magic here — commands/shacamatic.js builds the mcfunction.
const zlib = require('node:zlib');

class Reader {
  constructor(buf) {
    this.b = buf;
    this.i = 0;
  }
  u8() {
    return this.b[this.i++];
  }
  i8() {
    const v = this.b.readInt8(this.i);
    this.i += 1;
    return v;
  }
  i16() {
    const v = this.b.readInt16BE(this.i);
    this.i += 2;
    return v;
  }
  u16() {
    const v = this.b.readUInt16BE(this.i);
    this.i += 2;
    return v;
  }
  i32() {
    const v = this.b.readInt32BE(this.i);
    this.i += 4;
    return v;
  }
  i64() {
    const v = this.b.readBigInt64BE(this.i);
    this.i += 8;
    return v;
  }
  f32() {
    const v = this.b.readFloatBE(this.i);
    this.i += 4;
    return v;
  }
  f64() {
    const v = this.b.readDoubleBE(this.i);
    this.i += 8;
    return v;
  }
  bytes(n) {
    const s = this.b.subarray(this.i, this.i + n);
    this.i += n;
    return s;
  }
  string() {
    const n = this.u16();
    return this.bytes(n).toString('utf8');
  }
}

function readPayload(r, type) {
  switch (type) {
    case 1:
      return r.i8();
    case 2:
      return r.i16();
    case 3:
      return r.i32();
    case 4:
      return Number(r.i64());
    case 5:
      return r.f32();
    case 6:
      return r.f64();
    case 7: {
      const n = r.i32();
      return r.bytes(n);
    }
    case 8:
      return r.string();
    case 9: {
      const et = r.u8();
      const n = r.i32();
      const arr = [];
      for (let k = 0; k < n; k++) arr.push(readPayload(r, et));
      return arr;
    }
    case 10: {
      const o = Object.create(null);
      for (;;) {
        const t = r.u8();
        if (!t) break;
        o[r.string()] = readPayload(r, t);
      }
      return o;
    }
    case 11: {
      const n = r.i32();
      const a = new Int32Array(n);
      for (let k = 0; k < n; k++) a[k] = r.i32();
      return a;
    }
    case 12: {
      const n = r.i32();
      const a = new BigInt64Array(n);
      for (let k = 0; k < n; k++) a[k] = r.i64();
      return a;
    }
    default:
      throw new Error(`unknown NBT tag ${type}`);
  }
}

function parseNBT(buf) {
  if (buf.length > 2 && buf[0] === 0x1f && buf[1] === 0x8b) buf = zlib.gunzipSync(buf);
  const r = new Reader(buf);
  const type = r.u8();
  r.string();
  if (type !== 10) throw new Error('not an NBT file');
  return readPayload(r, 10);
}

const AIR = new Set(['minecraft:air', 'minecraft:cave_air', 'minecraft:void_air']);
const isAir = (state) => AIR.has(String(state).split('[')[0]);

function varintIndices(bytes, expected) {
  const out = [];
  let val = 0;
  let shift = 0;
  for (const byte of bytes) {
    val |= (byte & 0x7f) << shift;
    if (!(byte & 0x80)) {
      out.push(val >>> 0);
      val = 0;
      shift = 0;
      if (out.length >= expected) break;
    } else {
      shift += 7;
      if (shift > 28) throw new Error('bad palette index');
    }
  }
  if (out.length < expected) throw new Error('schematic block data is truncated');
  return out;
}

function spongeBlocks(s) {
  const w = s.Width;
  const h = s.Height;
  const l = s.Length;
  if (!(w > 0 && h > 0 && l > 0)) throw new Error('bad schematic size');
  let palette;
  if (Array.isArray(s.Palette)) {
    palette = s.Palette.map(String);
  } else {
    palette = [];
    for (const [state, idx] of Object.entries(s.Palette || {})) palette[idx] = state;
  }
  const bd = s.BlockData;
  let indices;
  if (bd && typeof bd === 'object' && !(bd instanceof Uint8Array) && typeof bd[0] === 'number')
    indices = Array.from(bd);
  else if (bd) indices = varintIndices(bd, w * h * l);
  else throw new Error('no block data in schematic');
  const blocks = [];
  for (let i = 0; i < w * h * l; i++) {
    const state = palette[indices[i]];
    if (!state || isAir(state)) continue;
    blocks.push({ x: i % w, z: Math.floor(i / w) % l, y: Math.floor(i / (w * l)), state });
  }
  return blocks;
}

function paletteState(entry) {
  const name = entry.Name || 'minecraft:air';
  const props = entry.Properties ? Object.entries(entry.Properties).map(([k, v]) => `${k}=${v}`) : [];
  return props.length ? `${name}[${props.join(',')}]` : name;
}

function indexGetter(data, count, bits) {
  if (typeof data[0] === 'bigint') {
    const mask = (1n << BigInt(bits)) - 1n;
    return (i) => {
      const bp = i * bits;
      const li = Math.floor(bp / 64);
      const off = bp % 64;
      let v = BigInt(data[li]) >> BigInt(off);
      if (off + bits > 64 && li + 1 < data.length) v |= BigInt(data[li + 1]) << BigInt(64 - off);
      return Number(v & mask);
    };
  }
  if (data instanceof Uint8Array && data.length < count) {
    const mask = (1 << bits) - 1;
    return (i) => {
      const bp = i * bits;
      const bi = Math.floor(bp / 8);
      const off = bp % 8;
      let v = data[bi] >> off;
      if (off + bits > 8 && bi + 1 < data.length) v |= data[bi + 1] << (8 - off);
      return v & mask;
    };
  }
  // plain index array: one palette index per block
  return (i) => Number(data[i]) >>> 0;
}

function litematicBlocks(lit) {
  const regions = lit.Regions || {};
  const blocks = [];
  const tileEntities = [];
  let bounds = null;
  const grow = (min, max) => {
    bounds = bounds
      ? {
          min: {
            x: Math.min(bounds.min.x, min.x),
            y: Math.min(bounds.min.y, min.y),
            z: Math.min(bounds.min.z, min.z),
          },
          max: {
            x: Math.max(bounds.max.x, max.x),
            y: Math.max(bounds.max.y, max.y),
            z: Math.max(bounds.max.z, max.z),
          },
        }
      : { min: { ...min }, max: { ...max } };
  };
  for (const region of Object.values(regions)) {
    const pos = region.Position || { x: 0, y: 0, z: 0 };
    const size = region.Size || { x: 0, y: 0, z: 0 };
    const sx = Math.abs(size.x);
    const sy = Math.abs(size.y);
    const sz = Math.abs(size.z);
    const count = sx * sy * sz;
    if (!count) continue;
    const min = {
      x: size.x >= 0 ? pos.x : pos.x + size.x + 1,
      y: size.y >= 0 ? pos.y : pos.y + size.y + 1,
      z: size.z >= 0 ? pos.z : pos.z + size.z + 1,
    };
    grow(min, { x: min.x + sx - 1, y: min.y + sy - 1, z: min.z + sz - 1 });
    const palette = (region.BlockStatePalette || region.Palette || []).map(paletteState);
    if (!palette.length || palette.every(isAir)) continue;
    const data =
      region.BlockStates ?? region.BlockData ?? region.Blockdata ?? region.blockData ?? region.Data;
    // Empty/all-air regions in real files sometimes ship without block data — skip, don't fail the paste.
    if (!data || !data.length) continue;
    const bits = palette.length <= 1 ? 1 : Math.floor(Math.log2(palette.length - 1)) + 1;
    const getIndex = indexGetter(data, count, bits);
    for (let i = 0; i < count; i++) {
      const state = palette[getIndex(i)];
      if (!state || isAir(state)) continue;
      blocks.push({
        x: min.x + (i % sx),
        z: min.z + (Math.floor(i / sx) % sz),
        y: min.y + Math.floor(i / (sx * sz)),
        state,
      });
    }
    for (const te of region.TileEntities || []) tileEntities.push(te);
  }
  return { blocks, tileEntities, bounds };
}

function spongeTileEntities(list) {
  if (!Array.isArray(list)) return [];
  return list
    .filter((te) => te && Array.isArray(te.Pos))
    .map((te) => {
      const { Pos, ...rest } = te;
      return { x: Pos[0], y: Pos[1], z: Pos[2], ...rest };
    });
}

function snbt(v, keyHint) {
  if (Array.isArray(v) || ArrayBuffer.isView(v)) return '[' + [...v].map((x) => snbt(x)).join(',') + ']';
  if (v && typeof v === 'object')
    return (
      '{' +
      Object.entries(v)
        .map(([k, val]) => `${/^[A-Za-z0-9_.-]+$/.test(k) ? k : JSON.stringify(k)}:${snbt(val, k)}`)
        .join(',') +
      '}'
    );
  if (typeof v === 'string') return JSON.stringify(v);
  if (typeof v === 'bigint') return `${v}L`;
  if (typeof v === 'number') return keyHint === 'Slot' ? `${v}b` : String(v);
  return String(v);
}

function spongeBounds(s) {
  return s && s.Width
    ? { min: { x: 0, y: 0, z: 0 }, max: { x: s.Width - 1, y: s.Height - 1, z: s.Length - 1 } }
    : null;
}

function structureBlocks(s) {
  const palette = (s.palette || []).map(paletteState);
  const blocks = [];
  for (const b of s.blocks || []) {
    const state = palette[b.state];
    if (!state || isAir(state) || !Array.isArray(b.pos)) continue;
    blocks.push({ x: b.pos[0], y: b.pos[1], z: b.pos[2], state });
  }
  return blocks;
}

function extractSchematic(buf) {
  const root = parseNBT(buf);
  if (root.litematica) return { format: 'litematic', ...litematicBlocks(root.litematica) };
  if (root.Schematic)
    return {
      format: 'schem',
      blocks: spongeBlocks(root.Schematic),
      tileEntities: spongeTileEntities(root.Schematic.BlockEntities),
      bounds: spongeBounds(root.Schematic),
    };
  // Some writers skip the wrapper compound — check the root itself, then one level down.
  const inner = [root, ...Object.values(root)].find(
    (v) =>
      v &&
      typeof v === 'object' &&
      !Array.isArray(v) &&
      !ArrayBuffer.isView(v) &&
      (v.Regions || v.BlockData || v.blocks),
  );
  if (inner?.Regions) return { format: 'litematic', ...litematicBlocks(inner) };
  if (inner?.BlockData)
    return {
      format: 'schem',
      blocks: spongeBlocks(inner),
      tileEntities: spongeTileEntities(inner.BlockEntities),
      bounds: spongeBounds(inner),
    };
  if (inner?.blocks && inner?.palette)
    return {
      format: 'structure',
      blocks: structureBlocks(inner),
      bounds: Array.isArray(inner.size)
        ? {
            min: { x: 0, y: 0, z: 0 },
            max: { x: inner.size[0] - 1, y: inner.size[1] - 1, z: inner.size[2] - 1 },
          }
        : null,
    };
  if (root.Blocks)
    throw new Error('legacy .schematic (MCEdit) files are not supported \u2014 re-export as .schem');
  throw new Error(
    `unrecognized schematic (top-level keys: ${Object.keys(root).slice(0, 8).join(', ') || 'none'})`,
  );
}

const DIMENSIONS = {
  overworld: 'minecraft:overworld',
  nether: 'minecraft:the_nether',
  end: 'minecraft:the_end',
};

// Turns blocks into mcfunction lines. Runs of the same block along x become one fill.
function buildFunction(blocks, origin, dimension, tileEntities = [], bounds = null) {
  const dim = DIMENSIONS[dimension] || DIMENSIONS.overworld;
  // Placement order matters: every setblock/fill pings block updates, so redstone
  // placed next to already-placed TNT ignites it mid-build and the whole contraption
  // goes off before it's finished. Build structure first, liquids, redstone, TNT last
  // (tile-entity merges run after everything, in the block below).
  const REDSTONE = new Set([
    'redstone_wire',
    'repeater',
    'comparator',
    'observer',
    'piston',
    'sticky_piston',
    'lever',
    'redstone_torch',
    'redstone_wall_torch',
    'redstone_block',
    'daylight_detector',
    'target',
    'tripwire_hook',
    'tripwire',
    'sculk_sensor',
    'calibrated_sculk_sensor',
  ]);
  const phaseOf = (state) => {
    const name = state.split('[')[0].replace(/^minecraft:/, '');
    if (name === 'tnt') return 3;
    if (name === 'water' || name === 'lava') return 1;
    if (REDSTONE.has(name) || name.endsWith('_pressure_plate') || name.endsWith('_button')) return 2;
    return 0;
  };
  const abs = blocks
    .map((b) => ({ x: b.x + origin.x, y: b.y + origin.y, z: b.z + origin.z, state: b.state }))
    .sort((a, b) => phaseOf(a.state) - phaseOf(b.state) || a.y - b.y || a.z - b.z || a.x - b.x);
  const lines = [];
  let run = null;
  const flush = () => {
    if (!run) return;
    const pre = `execute in ${dim} run `;
    lines.push(
      run.x1 === run.x2
        ? `${pre}setblock ${run.x1} ${run.y} ${run.z} ${run.state}`
        : `${pre}fill ${run.x1} ${run.y} ${run.z} ${run.x2} ${run.y} ${run.z} ${run.state}`,
    );
    run = null;
  };
  if (bounds) {
    // Clear whatever is already in the volume first, or leftover terrain/blocks
    // end up inside the build. /fill caps at 32768 blocks, so slab along x.
    const x1 = bounds.min.x + origin.x;
    const y1 = bounds.min.y + origin.y;
    const z1 = bounds.min.z + origin.z;
    const x2 = bounds.max.x + origin.x;
    const y2 = bounds.max.y + origin.y;
    const z2 = bounds.max.z + origin.z;
    const slabW = Math.max(1, Math.floor(32768 / ((y2 - y1 + 1) * (z2 - z1 + 1))));
    for (let x = x1; x <= x2; x += slabW)
      lines.push(
        `execute in ${dim} run fill ${x} ${y1} ${z1} ${Math.min(x + slabW - 1, x2)} ${y2} ${z2} minecraft:air`,
      );
  }
  for (const b of abs) {
    if (run && b.state === run.state && b.y === run.y && b.z === run.z && b.x === run.x2 + 1) {
      run.x2 = b.x;
      continue;
    }
    flush();
    run = { state: b.state, y: b.y, z: b.z, x1: b.x, x2: b.x };
  }
  flush();
  if (tileEntities && tileEntities.length) {
    const byPos = new Map(
      abs.map((b) => [`${b.x - origin.x},${b.y - origin.y},${b.z - origin.z}`, b.state.split('[')[0]]),
    );
    for (const te of tileEntities) {
      if (te.x === undefined) continue;
      const id = te.id || byPos.get(`${te.x},${te.y},${te.z}`);
      if (!id) continue;
      const { x, y, z, components, ...rest } = te;
      const entry = { id, ...rest };
      if (components && Object.keys(components).length) entry.components = components;
      lines.push(
        `execute in ${dim} run data merge block ${origin.x + x} ${origin.y + y} ${origin.z + z} ${snbt(entry)}`,
      );
    }
  }
  return lines.join('\n') + '\n';
}

module.exports = { parseNBT, extractSchematic, buildFunction, DIMENSIONS };
