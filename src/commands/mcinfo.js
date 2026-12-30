// Minecraft + Discord server info, straight from the panel, the live console and the guild.
const panel = require('../lib/panel');
const { card, C } = require('../lib/ui');
const { assert, UserError, ts } = require('../lib/util');

const BRIDGE_CHANNEL = '1579055475922702336';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const clean = (s) =>
  String(s)
    .replace(/§[0-9a-fk-or]/gi, '')
    .replace(/^\[\d{2}:\d{2}:\d{2}\] \[[^\]]+\]: /, '')
    .replace(/^\[[^\]]+\]\s*/, '')
    .replace(/\s+/g, ' ')
    .trim();

// Panel console commands are fire-and-forget, so the answer comes back through the log:
// remember where the log ends, send the command, then collect the fresh lines it made.
async function runScrape(command, done, timeoutMs = 7000) {
  if (!panel.configured()) return [];
  // Slice by character count, not line count: a log ending in "\n" splits with a trailing
  // empty entry, and counting lines that way ate the first line of every reply (which,
  // for one-line replies like the player list, was the whole thing).
  const before = await panel.readFile('/logs/latest.log').catch(() => '');
  await panel.sendCommand(command);
  const deadline = Date.now() + timeoutMs;
  let fresh = [];
  while (Date.now() < deadline) {
    await sleep(800);
    const text = await panel.readFile('/logs/latest.log').catch(() => before);
    const appended = text.length >= before.length ? text.slice(before.length) : text;
    fresh = appended.split('\n').map(clean).filter(Boolean);
    if (done(fresh)) return fresh;
  }
  return fresh;
}

const pick = (lines, re) => lines.find((l) => re.test(l)) || null;

// Trim "[MVP] Steve"-style entries down to the bare username and drop anything that
// is not one (log chatter that happens to share the scrape window, trailing words...).
function parseNames(raw) {
  return String(raw || '')
    .split(',')
    .map((x) =>
      x
        .trim()
        .replace(/^\[[^\]]*\]\s*/, '')
        .replace(/^[\s'"]+/, '')
        .replace(/[\s'"]+$/, ''),
    )
    .map((x) => x.split(/\s+/).filter(Boolean).pop() || '')
    .filter((x) => /^[A-Za-z0-9_]{3,16}$/.test(x));
}

async function playerList() {
  const lines = await runScrape('list', (ls) => {
    const i = ls.findIndex((l) => /players online/i.test(l));
    if (i < 0) return false;
    const afterColon = ls[i].includes(':') ? ls[i].split(':').slice(1).join(':').trim() : '';
    if (afterColon) return true;
    if (/\bonly 0\b|\b0 of a max of\b/i.test(ls[i])) return true;
    return ls.slice(i + 1).some((l) => l.trim());
  });
  const countLine = pick(lines, /players online/i);
  let online = null;
  let max = null;
  let names = [];
  if (countLine) {
    const m =
      countLine.match(/(\d+)\s*(?:of a max of|max of|out of)\s*(\d+)/i) ||
      countLine.match(/(\d+)\s*\/\s*(\d+)/) ||
      countLine.match(/(\d+)\s+players?\s+online/i);
    if (m) {
      online = Number(m[1]);
      max = m[2] ? Number(m[2]) : null;
    }
    const idx = lines.indexOf(countLine);
    const chunks = [];
    const sameLine = countLine.includes(':') ? countLine.split(':').slice(1).join(':').trim() : '';
    if (sameLine) chunks.push(sameLine);
    for (let j = idx + 1; j < Math.min(lines.length, idx + 4); j++) {
      if (/players online|TPS from|This server is running|Paper version/i.test(lines[j])) break;
      chunks.push(lines[j]);
    }
    names = [...new Set(parseNames(chunks.join(', ')))];
    if (online == null && names.length) online = names.length;
  }
  return { online, max, names };
}

module.exports = [
  {
    name: 'info',
    description: 'Minecraft server and Discord server info in one card',
    category: 'minecraft',
    guildOnly: true,
    defer: true,
    cooldown: 5,
    async run(ctx) {
      const g = ctx.guild;
      const lines = [];

      lines.push('**🎮 Minecraft server**');
      if (!panel.configured()) {
        lines.push('Panel connection is not configured, so I cannot check the Minecraft side.');
      } else {
        const res = await panel.resources().catch(() => null);
        const state = res?.current_state || 'unknown';
        lines.push(`Status: ${state === 'running' ? '🟢 online' : `⚪ ${state}`}`);
        if (res?.memory_bytes != null && res?.memory_limit_bytes > 0) {
          const used = (res.memory_bytes / 1048576).toFixed(0);
          const limit = (res.memory_limit_bytes / 1048576).toFixed(0);
          lines.push(`RAM: ${used} MB / ${limit} MB`);
        }
        if (res?.uptime) {
          const mins = Math.floor(res.uptime / 60000);
          const h = Math.floor(mins / 60);
          const d = Math.floor(h / 24);
          lines.push(`Uptime: ${d ? `${d}d ` : ''}${h % 24}h ${mins % 60}m`);
        }
        const list = await playerList().catch(() => null);
        if (list?.online != null) {
          lines.push(`Players online: **${list.online}**${list.max ? ` / ${list.max}` : ''}`);
          if (list.names.length)
            lines.push(
              `In game now: ${list.names
                .map((n) => `**${n}**`)
                .join(', ')
                .slice(0, 1000)}`,
            );
          else if (list.online === 0) lines.push('In game now: nobody — server is quiet.');
        } else {
          lines.push('Players online: could not read the live list just now.');
        }
        const tpsLines = await runScrape('tps', (ls) => ls.some((l) => /TPS from last/i.test(l)), 6000).catch(
          () => [],
        );
        const tpsLine = pick(tpsLines, /TPS from last/i);
        if (tpsLine)
          lines.push(`TPS (1m, 5m, 15m): ${clean(tpsLine.replace(/.*TPS from last[^:]*:\s*/, ''))}`);
        const verLines = await runScrape(
          'version',
          (ls) => ls.some((l) => /This server is running/i.test(l)),
          5000,
        ).catch(() => []);
        const verLine = pick(verLines, /This server is running/i) || pick(verLines, /Paper version/i);
        if (verLine) lines.push(clean(verLine).replace(/^This server is running /, 'Running '));
      }

      const owner = await g.fetchOwner().catch(() => null);
      lines.push('', '**💬 Discord server**');
      lines.push(`Name: ${g.name}`);
      lines.push(`Members: ${g.memberCount.toLocaleString('en-US')}`);
      lines.push(`Created: ${ts(g.createdAt)}`);
      if (owner) lines.push(`Owner: ${owner.user.tag}`);
      lines.push(
        `Roles: ${g.roles.cache.size - 1} · Text channels: ${g.channels.cache.filter((c) => c.isTextBased()).size}`,
      );

      const bridge = g.channels.cache.get(BRIDGE_CHANNEL);
      if (bridge) lines.push('', `Minecraft ⇄ Discord chat bridge: <#${bridge.id}>`);

      return card({
        title: 'Server info',
        description: lines.join('\n'),
        color: C.info,
        thumbnail: g.iconURL({ size: 256 }) || undefined,
        footer: 'Info pulls live from the Minecraft console — give it a second to answer.',
      });
    },
  },
  {
    name: 'playerinfo',
    description: "Look up a Minecraft player's group, UUID, last seen and position",
    category: 'minecraft',
    guildOnly: true,
    defer: true,
    cooldown: 5,
    options: [{ name: 'player', type: 'string', required: true, description: 'Minecraft username' }],
    async run(ctx, args) {
      assert(
        panel.configured(),
        'The Minecraft panel connection is not configured, so I cannot look players up.',
      );
      const name = String(args.player || '').trim();
      if (!/^[A-Za-z0-9_]{3,16}$/.test(name))
        throw new UserError('That is not a Minecraft username — 3 to 16 letters, numbers or underscores.');

      let canonical = name;
      let uuid = null;
      try {
        const cache = JSON.parse(await panel.readFile('/usercache.json'));
        const hit = cache.find((e) => e.name?.toLowerCase() === name.toLowerCase());
        if (hit) {
          canonical = hit.name;
          uuid = hit.uuid || null;
        }
      } catch {}

      const lpLines = await runScrape(`lp user ${canonical} info`, (ls) =>
        ls.some((l) => /Username:|Primary Group:/i.test(l)),
      ).catch(() => []);
      const details = lpLines.filter((l) => /Username:|UUID:|Primary Group:/i.test(l)).slice(0, 4);
      const primary = details.find((l) => /Primary Group:/i.test(l))?.split(/Primary Group:\s*/i)[1] || null;
      if (!uuid)
        uuid =
          details
            .find((l) => /UUID:/i.test(l))
            ?.split(/UUID:\s*/i)[1]
            ?.trim() || null;

      const seenLines = await runScrape(`essentials:seen ${canonical}`, (ls) =>
        ls.some((l) => /has played|last seen|currently online|never joined/i.test(l)),
      ).catch(() => []);
      const seen = pick(seenLines, /has played|last seen|currently online|never joined/i);

      const list = await playerList().catch(() => null);
      const onlineNow =
        list?.names.some((n) => n.toLowerCase() === canonical.toLowerCase()) ||
        /currently online/i.test(seen || '');

      let position = null;
      if (onlineNow) {
        const posLines = await runScrape(`data get entity ${canonical} Pos`, (ls) =>
          ls.some((l) => /following entity data/i.test(l)),
        ).catch(() => []);
        const posLine = pick(posLines, /following entity data/i);
        const nums = posLine?.match(/\[(-?[\d.]+),\s*(-?[\d.]+),\s*(-?[\d.]+)\]/);
        if (nums)
          position = nums
            .slice(1)
            .map((n) => Math.round(Number(n)))
            .join(', ');
      }

      if (!uuid && !details.length && !seen)
        throw new UserError(
          `I could not find any record of **${name}** — they may never have joined this server.`,
        );

      const fields = [];
      if (primary) fields.push(['Primary group', primary]);
      if (uuid) fields.push(['UUID', uuid]);
      if (seen) fields.push(['Seen', clean(seen).slice(0, 300)]);
      if (position) fields.push(['Position', position]);

      return card({
        title: `${canonical} — ${onlineNow ? '🟢 online now' : '⚪ offline'}`,
        description: details.length ? details.join('\n') : `Minecraft player **${canonical}**.`,
        fields,
        color: C.info,
        thumbnail: `https://mc-heads.net/avatar/${encodeURIComponent(canonical)}/128`,
        footer: 'Group and seen info pull live from LuckPerms and Essentials.',
      });
    },
  },
];
