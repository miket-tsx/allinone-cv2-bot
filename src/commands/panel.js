// Panel controls for the Minecraft server (Pterodactyl client API).
const { PermissionFlagsBits: P } = require('discord.js');
const panel = require('../lib/panel');
const { card, ok, C } = require('../lib/ui');
const { assert } = require('../lib/util');

const admin = { guildOnly: true, perms: [P.ManageGuild] };

function need() {
  assert(
    panel.configured(),
    'Panel API is not set up. Add `PANEL_URL`, `PANEL_API_KEY` and `PANEL_SERVER_ID` to the bot `.env` (or the plugin config), then restart.',
  );
}

function uptime(ms) {
  const s = Math.floor((ms || 0) / 1000);
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  return [d ? `${d}d` : null, h ? `${h}h` : null, `${m}m`].filter(Boolean).join(' ');
}

module.exports = [
  {
    name: 'mcpanel',
    description: 'Show the Minecraft server status from the hosting panel',
    aliases: ['mcp'],
    ...admin,
    defer: true,
    async run() {
      need();
      const [r, info] = await Promise.all([panel.resources(), panel.serverInfo().catch(() => ({}))]);
      const state = r.current_state || 'unknown';
      const cpu = r.resources?.cpu_absolute;
      const mem = r.resources?.memory_bytes;
      const disk = r.resources?.disk_bytes;
      const net = r.resources?.network;
      const mb = (b) => (b == null ? '?' : `${(b / 1024 / 1024).toFixed(0)} MB`);
      return card({
        title: `${state === 'running' ? '🟢' : state === 'starting' ? '🟡' : '🔴'} ${info.name || 'Minecraft'} — ${state}`,
        description: `Uptime: **${uptime(r.resources?.uptime)}**`,
        color: state === 'running' ? C.success : state === 'starting' ? C.warn : C.error,
        fields: [
          ['CPU', cpu == null ? '?' : `${cpu.toFixed(1)}%`],
          ['Memory', mb(mem)],
          ['Disk', mb(disk)],
          ['Network', net ? `↓ ${mb(net.rx_bytes)} · ↑ ${mb(net.tx_bytes)}` : '?'],
        ],
        footer: 'via panel API',
      });
    },
  },
  {
    name: 'mcstart',
    description: 'Start the Minecraft server through the panel',
    ...admin,
    defer: true,
    async run() {
      need();
      await panel.power('start');
      return ok('Start signal sent. Give it a moment to boot.');
    },
  },
  {
    name: 'mcstop',
    description: 'Stop the Minecraft server through the panel',
    ...admin,
    defer: true,
    async run() {
      need();
      await panel.power('stop');
      return ok('Stop signal sent.');
    },
  },
  {
    name: 'mcrestart',
    description: 'Restart the Minecraft server through the panel',
    ...admin,
    defer: true,
    async run() {
      need();
      await panel.power('restart');
      return ok('Restart signal sent.');
    },
  },
  {
    name: 'mccommand',
    description: 'Run a console command on the Minecraft server',
    ...admin,
    defer: true,
    options: [
      {
        name: 'command',
        type: 'string',
        required: true,
        rest: true,
        description: 'Console command, without the slash',
      },
    ],
    async run(ctx, a) {
      need();
      await panel.sendCommand(a.command.replace(/^\//, ''));
      ctx.message?.delete().catch(() => {});
      return ok(`Sent to console: \`${a.command.replace(/^\//, '').slice(0, 200)}\``);
    },
  },
];
