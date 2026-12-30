// Everything the AI staff can do, in one catalogue: 100 direct server actions plus every
// bot command. Capabilities are grouped so the model only ever sees the few groups it needs.
const fs = require('fs');
const path = require('path');
const { PermissionsBitField } = require('discord.js');
const { usage } = require('../lib/args');

const GROUP_HINTS = {
  roles: 'create, edit, delete, assign and inspect roles',
  channels: 'create, edit, delete, lock, hide and organise channels and categories',
  members: 'member lookups, kick, ban, timeout, warn, nicknames, voice moderation',
  messages: 'read, post, announce, purge, pin, react, DM members',
  threads: 'create, archive, lock and delete threads',
  server: 'server settings, overview, audit log, pruning',
  emojis: 'custom emojis and stickers',
  invites: 'create, list and revoke invite links',
  webhooks: 'list, create and delete webhooks',
  automod: 'AutoMod word filters and rules',
  knowledge: "remember facts about the server, look things up in the server's own docs and FAQ",
  minecraft:
    'Minecraft game server: gamemode, teleport, kick/ban/pardon players, op/deop, whitelist, give items, weather, time, difficulty, gamerules, broadcast, online player list, seed and TPS, LuckPerms groups/permissions (parent add/remove, permission set/unset, promote/demote, create/delete groups, user info)',
};

const TYPE = { s: 'string', n: 'number', b: 'boolean' };
const CHUNK = 30;

// "s! Role name" -> required string described as "Role name"
function toSchema(params) {
  const properties = {};
  const required = [];
  for (const [name, spec] of Object.entries(params)) {
    const [, t, bang, desc] = spec.match(/^([snb])(!?)\s+(.*)$/);
    properties[name] = { type: TYPE[t], description: desc };
    if (bang) required.push(name);
  }
  return { type: 'object', properties, required };
}

function loadActions() {
  const dir = path.join(__dirname, 'actions');
  const actions = new Map();
  for (const file of fs
    .readdirSync(dir)
    .filter((f) => f.endsWith('.js'))
    .sort()) {
    const group = path.basename(file, '.js');
    for (const a of require(path.join(dir, file))) {
      if (actions.has(a.name)) throw new Error(`AI action "${a.name}" is defined twice`);
      actions.set(a.name, { ...a, group, kind: 'action', perms: a.perms || [], schema: toSchema(a.params) });
    }
  }
  return actions;
}

function build(commands) {
  const actions = loadActions();
  const groups = new Map();
  for (const a of actions.values()) {
    if (!groups.has(a.group))
      groups.set(a.group, { name: a.group, hint: GROUP_HINTS[a.group], actions: [], commands: [] });
    groups.get(a.group).actions.push(a);
  }
  // Big categories are split into chunks so one group never eats the whole token budget
  const byCat = new Map();
  for (const cmd of commands.values()) {
    if (cmd.ownerOnly || cmd.aiHidden) continue;
    if (!byCat.has(cmd.category)) byCat.set(cmd.category, []);
    byCat.get(cmd.category).push(cmd);
  }
  for (const [category, list] of byCat) {
    const parts = Math.ceil(list.length / CHUNK);
    for (let p = 0; p < parts; p++) {
      const name = parts > 1 ? `cmd_${category}_${p + 1}` : `cmd_${category}`;
      groups.set(name, { name, hint: '', actions: [], commands: list.slice(p * CHUNK, (p + 1) * CHUNK) });
    }
  }
  // Give each command group a better hint from its own command names
  for (const g of groups.values())
    if (g.commands.length)
      g.hint = `${g.commands.length} ${g.commands[0].category} commands, e.g. ${g.commands
        .slice(0, 10)
        .map((c) => c.name)
        .join(', ')}`;

  const ownerOnly = [...commands.values()].filter((c) => c.ownerOnly).length;
  return { actions, groups, total: actions.size + commands.size, ownerOnly };
}

// Command groups are exposed as a single tool each, so a 79-command category costs one tool slot.
function commandTool(group) {
  return {
    type: 'function',
    function: {
      name: `run_${group.name.slice(4)}_command`,
      description: `Run one of the bot's ${group.name.slice(4)} commands. The full list with usage is in the system message.`,
      parameters: {
        type: 'object',
        properties: {
          command: { type: 'string', enum: group.commands.map((c) => c.name) },
          args: {
            type: 'string',
            description: 'Arguments exactly as typed after the command, e.g. "@bob 10m spamming"',
          },
        },
        required: ['command'],
      },
    },
  };
}

const actionTool = (a) => ({
  type: 'function',
  function: { name: a.name, description: a.description, parameters: a.schema },
});

function commandCatalogue(group) {
  return group.commands
    .map(
      (c) =>
        `- ${usage(c, '')}: ${c.description.slice(0, 70)}${c.perms?.length ? ` (needs ${new PermissionsBitField(c.perms).toArray().join(', ')})` : ''}`,
    )
    .join('\n');
}

module.exports = { build, commandTool, actionTool, commandCatalogue, toSchema };
