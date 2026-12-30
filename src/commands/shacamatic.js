// /shacamatic paste — drop a .litematic/.schem file into the world at given cords.
// The file gets parsed here, turned into a datapack function, and run from console.
const { PermissionFlagsBits: P } = require('discord.js');
const crypto = require('node:crypto');
const panel = require('../lib/panel');
const { card, C } = require('../lib/ui');
const { assert, UserError } = require('../lib/util');
const { extractSchematic, buildFunction, DIMENSIONS } = require('../lib/schematic');

const TARGET_GUILD = '1553749862288199802';
const MAX_BYTES = 10 * 1024 * 1024;
const MAX_BLOCKS = 120000;
const PACK_ROOT = '/world/datapacks/mystro_paste';

function attachmentOf(ctx, args) {
  let a = args.file;
  if (!a && ctx.message?.attachments?.size) a = ctx.message.attachments.first();
  if (!a) throw new UserError('Attach a .litematic or .schem file to the command.');
  if (typeof a === 'string') {
    const name = decodeURIComponent(a.split('/').pop().split('?')[0] || 'schematic.schem');
    return { url: a, name, size: 0 };
  }
  return a;
}

async function download(file) {
  if (file.size && file.size > MAX_BYTES)
    throw new UserError('That file is over 10 MB — trim the build down first.');
  let res;
  try {
    res = await fetch(file.url);
  } catch {
    throw new UserError("Couldn't download that attachment. Try uploading it again.");
  }
  if (!res.ok) throw new UserError(`Discord refused the download (${res.status}). Try uploading it again.`);
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length > MAX_BYTES) throw new UserError('That file is over 10 MB — trim the build down first.');
  return buf;
}

async function ensurePack() {
  for (const [root, name] of [
    ['/world/datapacks', 'mystro_paste'],
    [PACK_ROOT + '/data', 'mystro'],
    [PACK_ROOT + '/data/mystro', 'function'],
  ]) {
    try {
      await panel.makeDir(root, name);
    } catch {
      // already there
    }
  }
  try {
    await panel.readFile(PACK_ROOT + '/pack.mcmeta');
  } catch {
    await panel.writeFile(
      PACK_ROOT + '/pack.mcmeta',
      JSON.stringify(
        {
          pack: {
            pack_format: 61,
            description: 'MystroBot paste packs',
            supported_formats: { min_inclusive: 15, max_inclusive: 9999 },
          },
        },
        null,
        2,
      ),
    );
  }
}

async function run(ctx, args = {}) {
  assert(ctx.guild.id === TARGET_GUILD, 'This paste tool is for ᴍʏsᴛʀᴏ ･ ᴍᴄ only.');
  if (!panel.configured())
    throw new UserError('The Minecraft panel connection is not configured. Please contact staff.');
  const action = String(args.action || 'paste').toLowerCase();
  if (action !== 'paste') throw new UserError('Only `paste` exists so far.');

  const x = Math.trunc(Number(args.x));
  const y = Math.trunc(Number(args.y));
  const z = Math.trunc(Number(args.z));
  if (![x, y, z].every(Number.isFinite))
    throw new UserError('Cords need to be whole numbers, like `100 64 -220`.');
  if (y < -64 || y > 320) throw new UserError('`y` has to sit between -64 and 320.');
  const dimension = String(args.dimension || 'overworld').toLowerCase();
  if (!DIMENSIONS[dimension]) throw new UserError('Dimension has to be overworld, nether, or end.');

  const file = attachmentOf(ctx, args);
  const name = String(file.name || '').toLowerCase();
  if (!/\.(litematic|schem|schematic|nbt)$/.test(name))
    throw new UserError('That needs to be a .litematic, .schem, or structure .nbt file.');

  const buf = await download(file);
  let parsed;
  try {
    parsed = extractSchematic(buf);
  } catch (e) {
    throw new UserError(
      `Couldn't read that file — ${e.message}. Export it fresh from Litematica or WorldEdit.`,
    );
  }
  const { blocks, format, tileEntities, bounds } = parsed;
  if (!blocks.length) throw new UserError('That schematic is all air — nothing to paste.');
  if (blocks.length > MAX_BLOCKS)
    throw new UserError(
      `That's ${blocks.length.toLocaleString('en-US')} blocks — too chunky for one paste (max ${MAX_BLOCKS.toLocaleString('en-US')}). Split it in half.`,
    );

  const volume = bounds
    ? (bounds.max.x - bounds.min.x + 1) *
      (bounds.max.y - bounds.min.y + 1) *
      (bounds.max.z - bounds.min.z + 1)
    : 0;
  if (volume > 2_000_000)
    throw new UserError(
      `That schematic covers ${volume.toLocaleString('en-US')} blocks of space — too big to clear safely in one paste. Paste it in chunks.`,
    );
  const mc = buildFunction(blocks, { x, y, z }, dimension, tileEntities, bounds);
  const fn = 'paste_' + crypto.randomBytes(4).toString('hex');

  await ensurePack();
  await panel.writeFile(`${PACK_ROOT}/data/mystro/function/${fn}.mcfunction`, mc);
  // A pack created after server start isn't discovered until reload, and a function
  // file written into an enabled pack isn't picked up until the pack reloads — so
  // reload first, then cycle the pack, then run. Verify from the log instead of
  // claiming success: unknown-pack/function errors mean nothing was placed.
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  let ran = false;
  for (let attempt = 0; attempt < 2 && !ran; attempt++) {
    await panel.sendCommand('reload');
    await sleep(6000);
    await panel.sendCommand('datapack disable "file/mystro_paste"');
    await panel.sendCommand('datapack enable "file/mystro_paste"');
    const before = (await panel.readFile('/logs/latest.log').catch(() => '')).length;
    await panel.sendCommand('function mystro:' + fn);
    await sleep(3000);
    const seg = (await panel.readFile('/logs/latest.log').catch(() => '')).slice(before);
    ran = !/Unknown function|Unknown data pack/.test(seg);
  }
  // the function file can go once the server has had a moment to run it
  setTimeout(() => {
    panel.deleteFiles(PACK_ROOT + '/data/mystro/function', [fn + '.mcfunction']).catch(() => {});
  }, 30000);
  if (!ran)
    return card({
      title: 'Paste failed',
      description:
        'The server refused to run the paste function (datapack not loaded — see the server log for the datapack errors). Nothing was placed.',
      color: C.error,
    });

  return card({
    title: 'Pasted',
    description:
      `Dropped **${blocks.length.toLocaleString('en-US')}** blocks at \`${x} ${y} ${z}\` in the ${dimension} ` +
      `(${format}, ${mc.split('\n').length - 1} commands, volume cleared first).` +
      (tileEntities && tileEntities.length
        ? ` ${tileEntities.length} block entities merged in after placing (contents, signs).`
        : ' This file has no block entities to merge.'),
    color: C.success,
  });
}

module.exports = [
  {
    name: 'shacamatic',
    description: 'Paste a .litematic/.schem file at given cords',
    category: 'community',
    guildOnly: true,
    perms: [P.Administrator],
    botPerms: [P.SendMessages],
    defer: true,
    options: [
      { name: 'action', description: 'What to do', required: true, lower: true, choices: ['paste'] },
      { name: 'x', type: 'integer', required: true, min: -30000000, max: 30000000, description: 'Corner x' },
      { name: 'y', type: 'integer', required: true, min: -64, max: 320, description: 'Corner y' },
      { name: 'z', type: 'integer', required: true, min: -30000000, max: 30000000, description: 'Corner z' },
      {
        name: 'dimension',
        description: 'overworld, nether, or end',
        required: true,
        lower: true,
        choices: ['overworld', 'nether', 'end'],
      },
      { name: 'file', type: 'attachment', required: false, description: '.litematic or .schem file' },
    ],
    run,
  },
];
