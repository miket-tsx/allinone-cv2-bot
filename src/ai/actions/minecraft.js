// Minecraft game-server control through the panel console. The bot can already run
// any console command (minecraft_command below); the named actions exist because
// the router and the model both pick tools by their descriptions — "deop zAngel"
// should map to a tool that says deop in it, not to a generic string slot.
const { PermissionFlagsBits: P } = require('discord.js');
const panel = require('../../lib/panel');
const { UserError } = require('../../lib/util');

const admin = { perms: [P.ManageGuild], confirm: true };

function playerName(v) {
  const s = String(v || '').trim();
  if (/^@(a|p|r|e)(\[.*\])?$/.test(s)) return s; // selector like @a or @p
  if (!/^[A-Za-z0-9_]{3,16}$/.test(s))
    throw new UserError(
      `"${v}" doesn't look like a Minecraft username (3-16 letters, numbers, underscores).`,
    );
  return s;
}

function groupName(v) {
  const s = String(v || '')
    .trim()
    .toLowerCase();
  if (!/^[a-z0-9_.\-+]+$/.test(s))
    throw new UserError(`"${v}" doesn't look like a LuckPerms group/track name.`);
  return s;
}

function permNode(v) {
  const s = String(v || '')
    .trim()
    .toLowerCase();
  if (!/^[a-z0-9_.\-*]+$/.test(s) || s.startsWith('.'))
    throw new UserError(`"${v}" doesn't look like a permission node.`);
  return s;
}

const cleanText = (v, max = 80) =>
  String(v || '')
    .replace(/[\r\n]+/g, ' ')
    .trim()
    .slice(0, max);

async function run(command) {
  if (!panel.configured()) return "Couldn't do it: the Minecraft panel connection isn't configured.";
  await panel.sendCommand(command);
  return `Sent to the Minecraft console: \`${command.slice(0, 200)}\``;
}

// Console commands mostly answer into the server log, not back to us, so read-only
// questions are answered by sending the command and fishing the line out of the log.
async function logLine(command, pattern, waitMs = 1600) {
  await panel.sendCommand(command);
  await new Promise((r) => setTimeout(r, waitMs));
  const text = await panel.readFile('/logs/latest.log').catch(() => '');
  const re = pattern.global ? pattern : new RegExp(pattern.source, pattern.flags + 'g');
  const matches = [...text.matchAll(re)];
  return matches.length ? matches[matches.length - 1][1] || matches[matches.length - 1][0] : null;
}

// For commands whose answer is a block of lines in the log (LuckPerms info etc.),
// remember where the log ended, run the command, then hand back just the new lines.
async function logTailAfter(command, waitMs = 1800, maxLines = 30) {
  const before = await panel.readFile('/logs/latest.log').catch(() => '');
  await panel.sendCommand(command);
  await new Promise((r) => setTimeout(r, waitMs));
  const after = await panel.readFile('/logs/latest.log').catch(() => '');
  const tail = after.length > before.length ? after.slice(before.length) : after.slice(-3000);
  return tail
    .split(/\r?\n/)
    .filter(Boolean)
    .map((l) => l.replace(/^\[[^\]]*\]\s*\[[^\]]*\]\s*:?\s*/, ''))
    .slice(-maxLines)
    .join('\n')
    .slice(0, 1800);
}

module.exports = [
  {
    name: 'minecraft_command',
    description:
      'Run one console command on the Minecraft game server, e.g. "gamemode survival qSura", "tp qSura 100 64 100", "weather clear", "whitelist add qSura". Use this for anything game-server related that has no dedicated tool below.',
    params: { command: 's! Console command, without the slash' },
    ...admin,
    danger: true,
    async run(env, a) {
      const command = cleanText(a.command, 300).replace(/^\//, '');
      if (!command) return 'No command given.';
      if (/^stop(\s|$)/i.test(command))
        return "Couldn't do it: stopping the server goes through the panel power controls, not chat.";
      return run(command);
    },
  },
  {
    name: 'set_gamemode',
    description:
      'Change a player\'s Minecraft gamemode: "gamemode survival qSura", creative, adventure or spectator',
    params: { player: 's! Player name', mode: 's! survival, creative, adventure or spectator' },
    ...admin,
    async run(env, a) {
      const mode = String(a.mode || '').toLowerCase();
      if (!['survival', 'creative', 'adventure', 'spectator'].includes(mode))
        return 'Mode has to be survival, creative, adventure or spectator.';
      return run(`gamemode ${mode} ${playerName(a.player)}`);
    },
  },
  {
    name: 'teleport_player',
    description:
      'Teleport a player in Minecraft, to another player or to coordinates: "tp qSura Blade" or "tp qSura 100 64 -220"',
    params: { player: 's! Player to teleport', destination: 's! Player name or "x y z" coordinates' },
    ...admin,
    async run(env, a) {
      const dest = String(a.destination || '').trim();
      const coords = dest.match(/^(-?\d+)\s+(-?\d+)\s+(-?\d+)$/);
      const target = coords ? coords[0] : playerName(dest);
      return run(`tp ${playerName(a.player)} ${target}`);
    },
  },
  {
    name: 'kick_player',
    description: 'Kick a player out of the Minecraft server',
    params: { player: 's! Player name', reason: 's Kick message' },
    ...admin,
    async run(env, a) {
      return run(`kick ${playerName(a.player)}${a.reason ? ' ' + cleanText(a.reason) : ''}`);
    },
  },
  {
    name: 'ban_player',
    description: 'Ban a player from the Minecraft server',
    params: { player: 's! Player name', reason: 's Ban reason' },
    ...admin,
    danger: true,
    async run(env, a) {
      return run(`ban ${playerName(a.player)}${a.reason ? ' ' + cleanText(a.reason) : ''}`);
    },
  },
  {
    name: 'pardon_player',
    description: 'Unban a player on the Minecraft server',
    params: { player: 's! Player name' },
    ...admin,
    async run(env, a) {
      return run(`pardon ${playerName(a.player)}`);
    },
  },
  {
    name: 'op_player',
    description: 'Give a player operator status on the Minecraft server',
    params: { player: 's! Player name' },
    ...admin,
    danger: true,
    async run(env, a) {
      return run(`op ${playerName(a.player)}`);
    },
  },
  {
    name: 'deop_player',
    description:
      'Remove operator status from a player on the Minecraft server ("deop zAngel"), i.e. strip their OP',
    params: { player: 's! Player name' },
    ...admin,
    danger: true,
    async run(env, a) {
      return run(`deop ${playerName(a.player)}`);
    },
  },
  {
    name: 'whitelist_set',
    description: 'Manage the Minecraft whitelist: add or remove a player, or turn the whitelist on/off',
    params: { action: 's! add, remove, on or off', player: 's Player (only for add/remove)' },
    ...admin,
    async run(env, a) {
      const action = String(a.action || '').toLowerCase();
      if (!['add', 'remove', 'on', 'off'].includes(action)) return 'Action has to be add, remove, on or off.';
      const needsPlayer = action === 'add' || action === 'remove';
      return run(`whitelist ${action}${needsPlayer ? ' ' + playerName(a.player) : ''}`);
    },
  },
  {
    name: 'give_item',
    description:
      'Give a Minecraft item to a player, e.g. give qSura 64x diamond, "give qSura minecraft:diamond 64"',
    params: {
      player: 's! Player name',
      item: 's! Item id, like minecraft:diamond or just diamond',
      amount: 'n How many (default 1)',
    },
    ...admin,
    async run(env, a) {
      const item = String(a.item || '')
        .trim()
        .toLowerCase();
      if (!/^[a-z0-9_]+(:[a-z0-9_]+)?$/.test(item)) return `"${a.item}" doesn't look like an item id.`;
      const n = Math.min(9999, Math.max(1, Math.floor(a.amount || 1)));
      return run(`give ${playerName(a.player)} ${item.includes(':') ? item : 'minecraft:' + item} ${n}`);
    },
  },
  {
    name: 'clear_inventory',
    description: "Clear a player's whole inventory on the Minecraft server",
    params: { player: 's! Player name' },
    ...admin,
    danger: true,
    async run(env, a) {
      return run(`clear ${playerName(a.player)}`);
    },
  },
  {
    name: 'weather_set',
    description: 'Set Minecraft weather: clear, rain or thunder',
    params: { weather: 's! clear, rain or thunder' },
    ...admin,
    async run(env, a) {
      const w = String(a.weather || '').toLowerCase();
      if (!['clear', 'rain', 'thunder'].includes(w)) return 'Weather has to be clear, rain or thunder.';
      return run(`weather ${w}`);
    },
  },
  {
    name: 'set_time',
    description: 'Set Minecraft time: day, night, noon, midnight, or a tick number',
    params: { time: 's! day, night, noon, midnight or a number' },
    ...admin,
    async run(env, a) {
      const t = String(a.time || '')
        .trim()
        .toLowerCase();
      if (!/^(day|night|noon|midnight|-?\d+)$/.test(t))
        return 'Time has to be day, night, noon, midnight or a number.';
      return run(`time set ${t}`);
    },
  },
  {
    name: 'set_difficulty',
    description: 'Set Minecraft difficulty: peaceful, easy, normal or hard',
    params: { level: 's! peaceful, easy, normal or hard' },
    ...admin,
    danger: true,
    async run(env, a) {
      const d = String(a.level || '').toLowerCase();
      if (!['peaceful', 'easy', 'normal', 'hard'].includes(d))
        return 'Difficulty has to be peaceful, easy, normal or hard.';
      return run(`difficulty ${d}`);
    },
  },
  {
    name: 'gamerule_set',
    description:
      'Change a Minecraft gamerule, e.g. keepInventory true, doDaylightCycle false, mobGriefing false',
    params: { rule: 's! Gamerule name', value: 's! true, false or a number' },
    ...admin,
    danger: true,
    async run(env, a) {
      const rule = String(a.rule || '').trim();
      const value = String(a.value || '').trim();
      if (!/^[A-Za-z][A-Za-z0-9_]*$/.test(rule)) return `"${a.rule}" doesn't look like a gamerule name.`;
      if (!/^[A-Za-z0-9.-]+$/.test(value)) return 'Value has to be true, false or a number.';
      return run(`gamerule ${rule} ${value}`);
    },
  },
  {
    name: 'broadcast',
    description: 'Broadcast a message to everyone on the Minecraft server (in-game chat announcement)',
    params: { message: 's! Message to broadcast' },
    perms: [P.ManageGuild],
    async run(env, a) {
      const msg = cleanText(a.message, 200);
      if (!msg) return 'No message given.';
      return run(`say ${msg}`);
    },
  },
  {
    name: 'list_players',
    description: 'List who is online on the Minecraft server right now',
    params: {},
    perms: [P.ManageGuild],
    async run() {
      if (!panel.configured()) return "Couldn't do it: the Minecraft panel connection isn't configured.";
      const line = await logLine('list', /(There are \d+ of a max of \d+ players online:[^\n]*)/);
      return line || 'Could not read the player list back from the server log.';
    },
  },
  {
    name: 'whitelist_list',
    description: 'Show the Minecraft whitelist (who is allowed on the server)',
    params: {},
    perms: [P.ManageGuild],
    async run() {
      if (!panel.configured()) return "Couldn't do it: the Minecraft panel connection isn't configured.";
      const line = await logLine('whitelist list', /(There are \d+ whitelisted players?:[^\n]*)/i);
      return line || 'Could not read the whitelist back from the server log.';
    },
  },
  {
    name: 'server_seed',
    description: 'Get the Minecraft world seed',
    params: {},
    perms: [P.ManageGuild],
    async run() {
      if (!panel.configured()) return "Couldn't do it: the Minecraft panel connection isn't configured.";
      const line = await logLine('seed', /(Seed: \[-?\d+\])/);
      return line || 'Could not read the seed back from the server log.';
    },
  },
  {
    name: 'server_tps',
    description: 'Get the Minecraft server TPS/MSPT performance numbers',
    params: {},
    perms: [P.ManageGuild],
    async run() {
      if (!panel.configured()) return "Couldn't do it: the Minecraft panel connection isn't configured.";
      await panel.sendCommand('tps');
      await new Promise((r) => setTimeout(r, 1800));
      const text = await panel.readFile('/logs/latest.log').catch(() => '');
      const tps = [...text.matchAll(/(TPS from last[^\n]*)/g)].pop()?.[1];
      const mspt = [...text.matchAll(/(MSPT[^\n]*)/g)].pop()?.[1];
      const out = [tps, mspt].filter(Boolean).join('\n');
      return out || 'Could not read TPS back from the server log.';
    },
  },
  {
    name: 'luckperms_parent_add',
    description:
      'LuckPerms: add a player to a group, e.g. put qSura in the vip group ("lp user qSura parent add vip")',
    params: { player: 's! Player name', group: 's! LuckPerms group, like vip or default' },
    ...admin,
    async run(env, a) {
      return run(`lp user ${playerName(a.player)} parent add ${groupName(a.group)}`);
    },
  },
  {
    name: 'luckperms_parent_remove',
    description: 'LuckPerms: remove a player from a group ("lp user qSura parent remove vip")',
    params: { player: 's! Player name', group: 's! LuckPerms group' },
    ...admin,
    danger: true,
    async run(env, a) {
      return run(`lp user ${playerName(a.player)} parent remove ${groupName(a.group)}`);
    },
  },
  {
    name: 'luckperms_parent_set',
    description: 'LuckPerms: set a player\'s primary group ("lp user qSura parent set vip")',
    params: { player: 's! Player name', group: 's! LuckPerms group' },
    ...admin,
    danger: true,
    async run(env, a) {
      return run(`lp user ${playerName(a.player)} parent set ${groupName(a.group)}`);
    },
  },
  {
    name: 'luckperms_permission_set',
    description:
      'LuckPerms: give or remove a permission node for a player, e.g. essentials.fly true/false ("lp user qSura permission set essentials.fly true")',
    params: {
      player: 's! Player name',
      permission: 's! Permission node, like essentials.fly',
      value: 's! true or false',
    },
    ...admin,
    async run(env, a) {
      const v = String(a.value || '').toLowerCase();
      if (!['true', 'false'].includes(v)) return 'Value has to be true or false.';
      return run(`lp user ${playerName(a.player)} permission set ${permNode(a.permission)} ${v}`);
    },
  },
  {
    name: 'luckperms_permission_unset',
    description:
      'LuckPerms: remove a permission node override from a player ("lp user qSura permission unset essentials.fly")',
    params: { player: 's! Player name', permission: 's! Permission node' },
    ...admin,
    async run(env, a) {
      return run(`lp user ${playerName(a.player)} permission unset ${permNode(a.permission)}`);
    },
  },
  {
    name: 'luckperms_group_permission_set',
    description:
      'LuckPerms: give or remove a permission node for a whole group, e.g. essentials.warp true for the member group',
    params: { group: 's! LuckPerms group', permission: 's! Permission node', value: 's! true or false' },
    ...admin,
    async run(env, a) {
      const v = String(a.value || '').toLowerCase();
      if (!['true', 'false'].includes(v)) return 'Value has to be true or false.';
      return run(`lp group ${groupName(a.group)} permission set ${permNode(a.permission)} ${v}`);
    },
  },
  {
    name: 'luckperms_group_permission_unset',
    description: 'LuckPerms: remove a permission node override from a whole group',
    params: { group: 's! LuckPerms group', permission: 's! Permission node' },
    ...admin,
    async run(env, a) {
      return run(`lp group ${groupName(a.group)} permission unset ${permNode(a.permission)}`);
    },
  },
  {
    name: 'luckperms_create_group',
    description: 'LuckPerms: create a new group',
    params: { group: 's! New group name' },
    ...admin,
    async run(env, a) {
      return run(`lp creategroup ${groupName(a.group)}`);
    },
  },
  {
    name: 'luckperms_delete_group',
    description: 'LuckPerms: delete a group (players in it lose that group)',
    params: { group: 's! Group to delete' },
    ...admin,
    danger: true,
    async run(env, a) {
      return run(`lp group ${groupName(a.group)} delete`);
    },
  },
  {
    name: 'luckperms_group_parent_add',
    description: 'LuckPerms: make a group inherit another group, e.g. member inherits default',
    params: { group: 's! Group that inherits', parent: 's! Group to inherit from' },
    ...admin,
    async run(env, a) {
      return run(`lp group ${groupName(a.group)} parent add ${groupName(a.parent)}`);
    },
  },
  {
    name: 'luckperms_group_parent_remove',
    description: 'LuckPerms: stop a group inheriting another group',
    params: { group: 's! Group', parent: 's! Group it should no longer inherit' },
    ...admin,
    danger: true,
    async run(env, a) {
      return run(`lp group ${groupName(a.group)} parent remove ${groupName(a.parent)}`);
    },
  },
  {
    name: 'luckperms_promote',
    description: 'LuckPerms: promote a player along a track (next group up the ladder)',
    params: { player: 's! Player name', track: 's! Track name, like ranks' },
    ...admin,
    async run(env, a) {
      return run(`lp user ${playerName(a.player)} promote ${groupName(a.track)}`);
    },
  },
  {
    name: 'luckperms_demote',
    description: 'LuckPerms: demote a player along a track (one group down)',
    params: { player: 's! Player name', track: 's! Track name, like ranks' },
    ...admin,
    danger: true,
    async run(env, a) {
      return run(`lp user ${playerName(a.player)} demote ${groupName(a.track)}`);
    },
  },
  {
    name: 'luckperms_reload',
    description: 'LuckPerms: reload LuckPerms data from storage',
    params: {},
    ...admin,
    async run() {
      return run('lp reload');
    },
  },
  {
    name: 'luckperms_user_info',
    description: "LuckPerms: show a player's groups, primary group and permissions",
    params: { player: 's! Player name' },
    perms: [P.ManageGuild],
    async run(env, a) {
      if (!panel.configured()) return "Couldn't do it: the Minecraft panel connection isn't configured.";
      const out = await logTailAfter(`lp user ${playerName(a.player)} info`);
      return out || `Could not read LuckPerms info for ${a.player} back from the server log.`;
    },
  },
  {
    name: 'luckperms_permission_check',
    description: 'LuckPerms: check whether a player effectively has a permission node, and why',
    params: { player: 's! Player name', permission: 's! Permission node' },
    perms: [P.ManageGuild],
    async run(env, a) {
      if (!panel.configured()) return "Couldn't do it: the Minecraft panel connection isn't configured.";
      const out = await logTailAfter(
        `lp user ${playerName(a.player)} permission check ${permNode(a.permission)}`,
      );
      return out || 'Could not read the permission check back from the server log.';
    },
  },
  {
    name: 'luckperms_list_groups',
    description: 'LuckPerms: list every group on the server',
    params: {},
    perms: [P.ManageGuild],
    async run() {
      if (!panel.configured()) return "Couldn't do it: the Minecraft panel connection isn't configured.";
      const out = await logTailAfter('lp listgroups');
      return out || 'Could not read the group list back from the server log.';
    },
  },
];
