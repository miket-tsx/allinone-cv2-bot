// Server utilities for staff and members: lookups, audits and bulk role tools. Read-only unless
// the description says otherwise, and anything that changes the server needs the right permission.
const { PermissionFlagsBits: P, ChannelType, PermissionsBitField } = require('discord.js');
const { card, ok, C, trunc } = require('../lib/ui');
const { assert, ts, fmtDur } = require('../lib/util');

const role = (name = 'role', required = true) => ({ name, type: 'role', required, description: 'Role' });
const user = (name = 'user', required = true) => ({ name, type: 'user', required, description: 'Member' });
const chan = (name = 'channel', required = false) => ({
  name,
  type: 'channel',
  required,
  description: 'Channel',
});
const base = { guildOnly: true, category: 'serverutils' };
const list = (title, rows, empty = 'Nothing to show.') =>
  card({ title, description: rows.length ? trunc(rows.join('\n'), 3500) : empty, color: C.info });
const members = async (g) =>
  g.members.cache.size >= g.memberCount - 5
    ? g.members.cache
    : g.members.fetch().catch(() => g.members.cache);
const DANGER = [
  'Administrator',
  'ManageGuild',
  'ManageRoles',
  'ManageChannels',
  'BanMembers',
  'KickMembers',
  'ManageWebhooks',
  'MentionEveryone',
  'ModerateMembers',
  'ManageMessages',
];

// Bulk role changes go slowly so Discord doesn't rate limit the bot
async function bulk(ctx, targets, fn, verb) {
  assert(targets.length, 'Nobody matches.');
  assert(targets.length <= 1000, `That's ${targets.length} members. I do 1,000 at most at a time.`);
  await ctx.reply(
    card({
      description: `⏳ ${verb} ${targets.length} members. This takes about ${fmtDur(targets.length * 1100)}.`,
      color: C.info,
    }),
  );
  let done = 0,
    failed = 0;
  for (const m of targets) {
    await fn(m).then(
      () => done++,
      () => failed++,
    );
    await new Promise((r) => setTimeout(r, 1000));
  }
  return ok(`Done: ${done} changed${failed ? `, ${failed} failed (role too high or member left)` : ''}.`);
}

const cmds = [
  {
    name: 'rolemembers',
    description: 'Everyone who has a role',
    options: [role()],
    async run(ctx, a) {
      await members(ctx.guild);
      const m = a.role.members.map((x) => `${x} (${x.user.username})`);
      return list(`👥 ${a.role.name} · ${m.length}`, m.slice(0, 80));
    },
  },
  {
    name: 'rolecount',
    description: 'How many members each role has',
    async run(ctx) {
      await members(ctx.guild);
      return list(
        '🏷️ Role sizes',
        ctx.guild.roles.cache
          .filter((r) => r.id !== ctx.guild.id)
          .sort((x, y) => y.members.size - x.members.size)
          .map((r) => `${r} ${r.members.size}`)
          .slice(0, 50),
      );
    },
  },
  {
    name: 'emptyroles',
    description: 'Roles nobody has',
    async run(ctx) {
      await members(ctx.guild);
      return list(
        '🫥 Empty roles',
        ctx.guild.roles.cache
          .filter((r) => r.id !== ctx.guild.id && !r.managed && r.members.size === 0)
          .map((r) => `${r.name} (${r.id})`),
      );
    },
  },
  {
    name: 'dangerousroles',
    description: 'Roles with powerful permissions, for a security check',
    perms: [P.ManageGuild],
    async run(ctx) {
      return list(
        '⚠️ Powerful roles',
        ctx.guild.roles.cache
          .filter((r) => r.permissions.any(DANGER))
          .sort((x, y) => y.position - x.position)
          .map(
            (r) =>
              `${r} · ${r.permissions
                .toArray()
                .filter((p) => DANGER.includes(p))
                .join(', ')}`,
          ),
      );
    },
  },
  {
    name: 'admins2',
    description: 'Every member with Administrator, bots included',
    perms: [P.ManageGuild],
    async run(ctx) {
      await members(ctx.guild);
      return list(
        '👑 Administrators',
        ctx.guild.members.cache
          .filter((m) => m.permissions.has(P.Administrator))
          .map((m) => `${m}${m.user.bot ? ' 🤖' : ''}${m.id === ctx.guild.ownerId ? ' (owner)' : ''}`),
      );
    },
  },
  {
    name: 'mods',
    description: 'Members who can moderate (kick, ban or timeout)',
    async run(ctx) {
      await members(ctx.guild);
      return list(
        '🛡️ Moderators',
        ctx.guild.members.cache
          .filter((m) => !m.user.bot && m.permissions.any([P.KickMembers, P.BanMembers, P.ModerateMembers]))
          .map((m) => `${m} (${m.user.username})`),
      );
    },
  },
  {
    name: 'nopfp',
    description: 'Members without a profile picture (often alts or bots)',
    perms: [P.ManageGuild],
    async run(ctx) {
      await members(ctx.guild);
      return list(
        '👤 No avatar',
        ctx.guild.members.cache
          .filter((m) => !m.user.avatar && !m.user.bot)
          .map((m) => `${m} joined ${ts(m.joinedAt, 'R')}`)
          .slice(0, 60),
      );
    },
  },
  {
    name: 'newaccounts',
    description: 'Members whose Discord account is under a set number of days old',
    perms: [P.ModerateMembers],
    options: [{ name: 'days', type: 'integer', min: 1, max: 365, description: 'Account age (default 7)' }],
    async run(ctx, a) {
      await members(ctx.guild);
      const d = a.days || 7;
      return list(
        `🐣 Accounts under ${d} days`,
        ctx.guild.members.cache
          .filter((m) => Date.now() - m.user.createdTimestamp < d * 86400000)
          .map((m) => `${m} created ${ts(m.user.createdAt, 'R')}`),
      );
    },
  },
  {
    name: 'joinedtoday',
    description: 'Members who joined in the last 24 hours',
    async run(ctx) {
      await members(ctx.guild);
      return list(
        '📥 Joined today',
        ctx.guild.members.cache
          .filter((m) => Date.now() - m.joinedTimestamp < 86400000)
          .sort((x, y) => y.joinedTimestamp - x.joinedTimestamp)
          .map((m) => `${m} ${ts(m.joinedAt, 'R')}`),
      );
    },
  },
  {
    name: 'joinpos',
    description: 'Which number a member was to join the server',
    options: [user('user', false)],
    async run(ctx, a) {
      await members(ctx.guild);
      const id = (a.user || ctx.user).id;
      const sorted = [...ctx.guild.members.cache.values()].sort(
        (x, y) => x.joinedTimestamp - y.joinedTimestamp,
      );
      const i = sorted.findIndex((m) => m.id === id);
      assert(i >= 0, "That person isn't in the server.");
      return `📍 <@${id}> was member **#${i + 1}** of ${sorted.length}.`;
    },
  },
  {
    name: 'joinedafter',
    description: 'Members who joined after someone',
    options: [user()],
    async run(ctx, a) {
      await members(ctx.guild);
      const ref = ctx.guild.members.cache.get(a.user.id);
      assert(ref, 'Not in the server.');
      return list(
        `After ${a.user.username}`,
        ctx.guild.members.cache
          .filter((m) => m.joinedTimestamp > ref.joinedTimestamp)
          .sort((x, y) => x.joinedTimestamp - y.joinedTimestamp)
          .first(30)
          .map((m) => `${m} ${ts(m.joinedAt, 'd')}`),
      );
    },
  },
  {
    name: 'membergrowth',
    description: 'How many joined in the last day, week and month',
    async run(ctx) {
      await members(ctx.guild);
      const n = (d) =>
        ctx.guild.members.cache.filter((m) => Date.now() - m.joinedTimestamp < d * 86400000).size;
      return card({
        title: '📈 Member growth',
        fields: [
          ['24 hours', n(1)],
          ['7 days', n(7)],
          ['30 days', n(30)],
          ['Total', ctx.guild.memberCount],
        ],
        footer: 'Only counts people still in the server',
        color: C.info,
      });
    },
  },
  {
    name: 'statuscount',
    description: 'Members online, idle, busy and offline',
    async run(ctx) {
      await members(ctx.guild);
      const c = { online: 0, idle: 0, dnd: 0, offline: 0 };
      ctx.guild.members.cache.forEach((m) => c[m.presence?.status || 'offline']++);
      return `🟢 ${c.online} · 🌙 ${c.idle} · ⛔ ${c.dnd} · ⚫ ${c.offline}\n-# Needs the Presence intent for live numbers.`;
    },
  },
  {
    name: 'humans',
    description: 'How many humans and bots are here',
    async run(ctx) {
      await members(ctx.guild);
      const b = ctx.guild.members.cache.filter((m) => m.user.bot).size;
      return `👥 **${ctx.guild.memberCount - b}** humans and 🤖 **${b}** bots.`;
    },
  },
  {
    name: 'nickedmembers',
    description: 'Members using a nickname',
    async run(ctx) {
      await members(ctx.guild);
      return list(
        '🏷️ Nicknames',
        ctx.guild.members.cache
          .filter((m) => m.nickname)
          .map((m) => `${m.nickname} → ${m.user.username}`)
          .slice(0, 80),
      );
    },
  },
  {
    name: 'hoisters',
    description: 'Members whose names start with symbols to sit at the top of the list',
    perms: [P.ManageNicknames],
    async run(ctx) {
      await members(ctx.guild);
      return list(
        '⬆️ Hoisting names',
        ctx.guild.members.cache
          .filter((m) => /^[^a-zA-Z0-9]/.test(m.displayName))
          .map((m) => `${m} "${m.displayName}"`),
      );
    },
  },
  {
    name: 'dehoistall',
    description: "Remove leading symbols from everyone's display name",
    perms: [P.ManageNicknames],
    botPerms: [P.ManageNicknames],
    async run(ctx) {
      await members(ctx.guild);
      const t = [
        ...ctx.guild.members.cache
          .filter((m) => /^[^a-zA-Z0-9]/.test(m.displayName) && m.manageable)
          .values(),
      ];
      return bulk(
        ctx,
        t,
        (m) => m.setNickname(m.displayName.replace(/^[^a-zA-Z0-9]+/, '') || 'dehoisted', 'Dehoist'),
        'Dehoisting',
      );
    },
  },
  {
    name: 'searchmembers',
    description: 'Find members whose name contains some text',
    options: [{ name: 'text', type: 'string', required: true, description: 'Text to look for' }],
    async run(ctx, a) {
      await members(ctx.guild);
      const q = a.text.toLowerCase();
      return list(
        `🔎 "${a.text}"`,
        ctx.guild.members.cache
          .filter((m) => m.displayName.toLowerCase().includes(q) || m.user.username.toLowerCase().includes(q))
          .map((m) => `${m} (${m.user.username})`)
          .slice(0, 50),
      );
    },
  },
  {
    name: 'roleall',
    description: 'Give a role to every human member',
    perms: [P.ManageRoles],
    botPerms: [P.ManageRoles],
    options: [role()],
    async run(ctx, a) {
      assert(a.role.editable, "That role is above mine, so I can't hand it out.");
      await members(ctx.guild);
      return bulk(
        ctx,
        [...ctx.guild.members.cache.filter((m) => !m.user.bot && !m.roles.cache.has(a.role.id)).values()],
        (m) => m.roles.add(a.role, `roleall by ${ctx.user.username}`),
        'Adding the role to',
      );
    },
  },
  {
    name: 'rolebots',
    description: 'Give a role to every bot',
    perms: [P.ManageRoles],
    botPerms: [P.ManageRoles],
    options: [role()],
    async run(ctx, a) {
      assert(a.role.editable, 'That role is above mine.');
      await members(ctx.guild);
      return bulk(
        ctx,
        [...ctx.guild.members.cache.filter((m) => m.user.bot && !m.roles.cache.has(a.role.id)).values()],
        (m) => m.roles.add(a.role),
        'Adding the role to',
      );
    },
  },
  {
    name: 'roleremoveall',
    description: 'Take a role away from everyone who has it',
    perms: [P.ManageRoles],
    botPerms: [P.ManageRoles],
    options: [role()],
    async run(ctx, a) {
      assert(a.role.editable, 'That role is above mine.');
      await members(ctx.guild);
      return bulk(ctx, [...a.role.members.values()], (m) => m.roles.remove(a.role), 'Removing the role from');
    },
  },
  {
    name: 'roleswap',
    description: 'Give everyone with one role another role instead',
    perms: [P.ManageRoles],
    botPerms: [P.ManageRoles],
    options: [role('from'), role('to')],
    async run(ctx, a) {
      assert(a.from.editable && a.to.editable, 'Both roles have to be below mine.');
      await members(ctx.guild);
      return bulk(
        ctx,
        [...a.from.members.values()],
        (m) => m.roles.add(a.to).then(() => m.roles.remove(a.from)),
        'Swapping roles for',
      );
    },
  },
  {
    name: 'rolecopy',
    description: 'Give everyone with one role another role as well',
    perms: [P.ManageRoles],
    botPerms: [P.ManageRoles],
    options: [role('from'), role('to')],
    async run(ctx, a) {
      assert(a.to.editable, 'The target role has to be below mine.');
      await members(ctx.guild);
      return bulk(
        ctx,
        [...a.from.members.filter((m) => !m.roles.cache.has(a.to.id)).values()],
        (m) => m.roles.add(a.to),
        'Adding the role to',
      );
    },
  },
  {
    name: 'inroles',
    description: 'Members who have both of two roles',
    options: [role('first'), role('second')],
    async run(ctx, a) {
      await members(ctx.guild);
      return list(
        `${a.first.name} + ${a.second.name}`,
        a.first.members.filter((m) => m.roles.cache.has(a.second.id)).map((m) => `${m}`),
      );
    },
  },
  {
    name: 'norole',
    description: 'Members who have no roles at all',
    async run(ctx) {
      await members(ctx.guild);
      return list(
        '🚫 No roles',
        ctx.guild.members.cache
          .filter((m) => m.roles.cache.size === 1 && !m.user.bot)
          .map((m) => `${m} joined ${ts(m.joinedAt, 'R')}`)
          .slice(0, 80),
      );
    },
  },
  {
    name: 'setrolecolor',
    description: 'Change a role color (hex)',
    perms: [P.ManageRoles],
    botPerms: [P.ManageRoles],
    options: [
      { ...role(), rest: false },
      { name: 'hex', type: 'string', required: true, description: 'Like #ff9900' },
    ],
    async run(ctx, a) {
      assert(/^#?[0-9a-f]{6}$/i.test(a.hex), 'Use a hex color like #ff9900.');
      assert(a.role.editable, 'That role is above mine.');
      await a.role.setColor(`#${a.hex.replace('#', '')}`);
      return ok(`${a.role} is now #${a.hex.replace('#', '')}.`);
    },
  },
  {
    name: 'rolename',
    description: 'Rename a role',
    perms: [P.ManageRoles],
    botPerms: [P.ManageRoles],
    options: [
      { ...role(), rest: false },
      { name: 'name', type: 'string', required: true, description: 'New name' },
    ],
    async run(ctx, a) {
      assert(a.role.editable, 'That role is above mine.');
      const old = a.role.name;
      await a.role.setName(a.name.slice(0, 100));
      return ok(`Renamed **${old}** to ${a.role}.`);
    },
  },
  {
    name: 'rolehoist',
    description: 'Show a role separately in the member list, or stop',
    perms: [P.ManageRoles],
    botPerms: [P.ManageRoles],
    options: [role()],
    async run(ctx, a) {
      assert(a.role.editable, 'That role is above mine.');
      await a.role.setHoist(!a.role.hoist);
      return ok(`${a.role} is ${a.role.hoist ? 'now' : 'no longer'} shown separately.`);
    },
  },
  {
    name: 'rolementionable',
    description: 'Let anyone mention a role, or stop',
    perms: [P.ManageRoles],
    botPerms: [P.ManageRoles],
    options: [role()],
    async run(ctx, a) {
      assert(a.role.editable, 'That role is above mine.');
      await a.role.setMentionable(!a.role.mentionable);
      return ok(`${a.role} ${a.role.mentionable ? 'can now' : 'can no longer'} be mentioned by everyone.`);
    },
  },
  {
    name: 'roleperms',
    description: 'Every permission a role has',
    options: [role()],
    run: (ctx, a) => list(`🔑 ${a.role.name}`, [a.role.permissions.toArray().join(', ') || 'none']),
  },
  {
    name: 'comparepermissions',
    description: 'Permissions one role has that another does not',
    options: [role('first'), role('second')],
    run: (ctx, a) =>
      card({
        title: `${a.first.name} vs ${a.second.name}`,
        fields: [
          [
            `Only ${a.first.name}`,
            a.first.permissions
              .toArray()
              .filter((p) => !a.second.permissions.has(p))
              .join(', ') || 'none',
          ],
          [
            `Only ${a.second.name}`,
            a.second.permissions
              .toArray()
              .filter((p) => !a.first.permissions.has(p))
              .join(', ') || 'none',
          ],
        ],
        color: C.info,
      }),
  },
  {
    name: 'whocan',
    description: 'Members who have a permission, like BanMembers',
    options: [{ name: 'permission', type: 'string', required: true, description: 'Permission name' }],
    async run(ctx, a) {
      const p = Object.keys(P).find(
        (k) => k.toLowerCase() === a.permission.toLowerCase().replace(/[\s_]/g, ''),
      );
      assert(p, `Unknown permission. Examples: ${Object.keys(P).slice(0, 12).join(', ')}`);
      await members(ctx.guild);
      return list(
        `🔑 Who has ${p}`,
        ctx.guild.members.cache
          .filter((m) => m.permissions.has(P[p]))
          .map((m) => `${m}${m.user.bot ? ' 🤖' : ''}`)
          .slice(0, 80),
      );
    },
  },
  {
    name: 'channelperms',
    description: 'Permission overwrites set on a channel',
    options: [chan()],
    run(ctx, a) {
      const ch = a.channel || ctx.channel;
      return list(
        `🔐 #${ch.name}`,
        ch.permissionOverwrites?.cache.map(
          (o) =>
            `${o.type === 0 ? `<@&${o.id}>` : `<@${o.id}>`} ✅ ${new PermissionsBitField(o.allow).toArray().join(', ') || '-'} ❌ ${new PermissionsBitField(o.deny).toArray().join(', ') || '-'}`,
        ) || [],
        'No overwrites, it follows the category / server.',
      );
    },
  },
  {
    name: 'canSee'.toLowerCase(),
    description: 'Check whether a member can see and talk in a channel',
    options: [{ ...user(), rest: false }, chan()],
    async run(ctx, a) {
      const m = await ctx.guild.members.fetch(a.user.id);
      const ch = a.channel || ctx.channel;
      const p = m.permissionsIn(ch);
      return `**${m.displayName}** in ${ch}: view ${p.has(P.ViewChannel) ? '✅' : '❌'} · send ${p.has(P.SendMessages) ? '✅' : '❌'} · read history ${p.has(P.ReadMessageHistory) ? '✅' : '❌'} · connect ${p.has(P.Connect) ? '✅' : '❌'}`;
    },
  },
  {
    name: 'privatechannels',
    description: 'Channels @everyone cannot see',
    perms: [P.ManageChannels],
    run: (ctx) =>
      list(
        '🙈 Hidden channels',
        ctx.guild.channels.cache
          .filter(
            (c) =>
              c.type !== ChannelType.GuildCategory &&
              !c.permissionsFor(ctx.guild.roles.everyone)?.has(P.ViewChannel),
          )
          .map((c) => `${c}`),
      ),
  },
  {
    name: 'emptycategories',
    description: 'Categories with no channels in them',
    run: (ctx) =>
      list(
        '📂 Empty categories',
        ctx.guild.channels.cache
          .filter(
            (c) =>
              c.type === ChannelType.GuildCategory &&
              !ctx.guild.channels.cache.some((x) => x.parentId === c.id),
          )
          .map((c) => c.name),
      ),
  },
  {
    name: 'nsfwchannels',
    description: 'Channels marked age-restricted',
    run: (ctx) =>
      list(
        '🔞 Age-restricted channels',
        ctx.guild.channels.cache.filter((c) => c.nsfw).map((c) => `${c}`),
      ),
  },
  {
    name: 'slowmodes',
    description: 'Channels that have slowmode on',
    run: (ctx) =>
      list(
        '🐢 Slowmode',
        ctx.guild.channels.cache
          .filter((c) => c.rateLimitPerUser)
          .map((c) => `${c} ${fmtDur(c.rateLimitPerUser * 1000)}`),
      ),
  },
  {
    name: 'voicestats',
    description: 'Who is in voice channels right now',
    run: (ctx) =>
      list(
        '🔊 In voice',
        ctx.guild.channels.cache
          .filter((c) => c.isVoiceBased() && c.members.size)
          .map((c) => `**${c.name}** (${c.members.size}): ${c.members.map((m) => m.displayName).join(', ')}`),
      ),
  },
  {
    name: 'channeltree',
    description: 'The channel list as a tree',
    run(ctx) {
      const cs = ctx.guild.channels.cache;
      const icon = (c) =>
        c.isVoiceBased()
          ? '🔊'
          : c.type === ChannelType.GuildForum
            ? '💬'
            : c.type === ChannelType.GuildAnnouncement
              ? '📢'
              : '#';
      const kids = (id) =>
        cs
          .filter((c) => c.parentId === id && !c.isThread())
          .sort((x, y) => x.rawPosition - y.rawPosition)
          .map((c) => `  ${icon(c)} ${c.name}`);
      const top = cs
        .filter((c) => !c.parentId && c.type !== ChannelType.GuildCategory && !c.isThread())
        .map((c) => `${icon(c)} ${c.name}`);
      const cats = cs
        .filter((c) => c.type === ChannelType.GuildCategory)
        .sort((x, y) => x.rawPosition - y.rawPosition)
        .map((c) => [`📁 ${c.name.toUpperCase()}`, ...kids(c.id)].join('\n'));
      return card({
        title: '🌳 Channels',
        description: `\`\`\`\n${trunc([...top, ...cats].join('\n'), 3300)}\n\`\`\``,
        color: C.info,
      });
    },
  },
  {
    name: 'threads',
    description: 'Active threads in the server',
    async run(ctx) {
      const t = await ctx.guild.channels.fetchActiveThreads();
      return list(
        `🧵 ${t.threads.size} active threads`,
        t.threads.map((th) => `${th} in <#${th.parentId}> · ${th.messageCount ?? '?'} messages`).slice(0, 40),
      );
    },
  },
  {
    name: 'invites',
    description: 'Server invites and how often they were used',
    perms: [P.ManageGuild],
    botPerms: [P.ManageGuild],
    async run(ctx) {
      const inv = await ctx.guild.invites.fetch();
      return list(
        '✉️ Invites',
        inv
          .sort((x, y) => y.uses - x.uses)
          .map(
            (i) =>
              `\`${i.code}\` by ${i.inviter?.username || '?'} · ${i.uses} uses${i.maxAge ? ` · expires ${ts(i.expiresAt, 'R')}` : ''}`,
          )
          .slice(0, 40),
      );
    },
  },
  {
    name: 'topinviters',
    description: 'Who has brought in the most people',
    perms: [P.ManageGuild],
    botPerms: [P.ManageGuild],
    async run(ctx) {
      const inv = await ctx.guild.invites.fetch();
      const by = {};
      inv.forEach((i) => i.inviter && (by[i.inviter.id] = (by[i.inviter.id] || 0) + i.uses));
      return list(
        '🏆 Top inviters',
        Object.entries(by)
          .sort((x, y) => y[1] - x[1])
          .slice(0, 15)
          .map(([id, n], i) => `${i + 1}. <@${id}> ${n}`),
      );
    },
  },
  {
    name: 'vanity',
    description: "The server's vanity invite, if it has one",
    async run(ctx) {
      const v = await ctx.guild.fetchVanityData().catch(() => null);
      return v?.code ? `🔗 discord.gg/${v.code} · ${v.uses} uses` : 'This server has no vanity link.';
    },
  },
  {
    name: 'webhooks',
    description: 'Webhooks in the server and who made them',
    perms: [P.ManageWebhooks],
    botPerms: [P.ManageWebhooks],
    async run(ctx) {
      const w = await ctx.guild.fetchWebhooks();
      return list(
        '🪝 Webhooks',
        w.map(
          (h) =>
            `**${h.name}** in <#${h.channelId}> by ${h.owner?.username || '?'} · ${ts(h.createdAt, 'd')}`,
        ),
      );
    },
  },
  {
    name: 'integrations',
    description: 'Bots and apps connected to the server',
    perms: [P.ManageGuild],
    botPerms: [P.ManageGuild],
    async run(ctx) {
      const i = await ctx.guild.fetchIntegrations();
      return list(
        '🔌 Integrations',
        i.map((x) => `**${x.name}** (${x.type})${x.account?.name ? ` · ${x.account.name}` : ''}`),
      );
    },
  },
  {
    name: 'auditlog',
    description: 'The last 15 entries in the audit log',
    perms: [P.ViewAuditLog],
    botPerms: [P.ViewAuditLog],
    async run(ctx) {
      const l = await ctx.guild.fetchAuditLogs({ limit: 15 });
      return list(
        '📜 Audit log',
        l.entries.map(
          (e) =>
            `${ts(e.createdAt, 'R')} **${e.executor?.username || '?'}** ${String(e.action).replace(/(\d+)/, (n) => Object.entries(require('discord.js').AuditLogEvent).find(([, v]) => v === Number(n))?.[0] || n)}${e.target?.name || e.target?.username ? ` → ${e.target.name || e.target.username}` : ''}${e.reason ? ` · ${trunc(e.reason, 60)}` : ''}`,
        ),
      );
    },
  },
  {
    name: 'recentbans',
    description: 'The latest bans and their reasons',
    perms: [P.BanMembers],
    botPerms: [P.BanMembers],
    async run(ctx) {
      const b = await ctx.guild.bans.fetch({ limit: 25 });
      return list(
        `🔨 ${b.size} bans`,
        b.map((x) => `**${x.user.username}** (${x.user.id}) · ${trunc(x.reason || 'no reason', 80)}`),
      );
    },
  },
  {
    name: 'stickers',
    description: "The server's custom stickers",
    run: async (ctx) =>
      list(
        '🏷️ Stickers',
        (await ctx.guild.stickers.fetch()).map(
          (s) => `**${s.name}** ${s.description ? `· ${s.description}` : ''}`,
        ),
      ),
  },
  {
    name: 'emojistats',
    description: 'How many emoji slots are used',
    run(ctx) {
      const e = ctx.guild.emojis.cache;
      const max = [50, 100, 150, 250][ctx.guild.premiumTier];
      return `😀 Static **${e.filter((x) => !x.animated).size}/${max}** · animated **${e.filter((x) => x.animated).size}/${max}**`;
    },
  },
  {
    name: 'serverage',
    description: 'How old the server is',
    run: (ctx) =>
      `🎂 **${ctx.guild.name}** was created ${ts(ctx.guild.createdAt, 'F')} (${ts(ctx.guild.createdAt, 'R')}).`,
  },
  {
    name: 'boostlevel',
    description: 'Boost level, count and what the next level needs',
    run(ctx) {
      const n = ctx.guild.premiumSubscriptionCount || 0;
      const need = [2, 7, 14].find((x) => x > n);
      return `💎 Level **${ctx.guild.premiumTier}** with **${n}** boosts.${need ? ` ${need - n} more for level ${[2, 7, 14].indexOf(need) + 1}.` : ' Maxed out!'}`;
    },
  },
  {
    name: 'serverfeatures',
    description: 'Discord features this server has unlocked',
    run: (ctx) =>
      list(
        '✨ Server features',
        ctx.guild.features.map((f) => f.toLowerCase().replace(/_/g, ' ')),
      ),
  },
  {
    name: 'security2fa',
    description: 'Verification level, 2FA requirement and content filter',
    run: (ctx) =>
      card({
        title: '🔐 Security settings',
        fields: [
          ['Verification level', ['None', 'Low', 'Medium', 'High', 'Highest'][ctx.guild.verificationLevel]],
          ['2FA for mods', ctx.guild.mfaLevel ? 'required' : 'off'],
          [
            'Explicit content filter',
            ['Off', 'Members without roles', 'Everyone'][ctx.guild.explicitContentFilter],
          ],
          ['Default notifications', ctx.guild.defaultMessageNotifications ? 'mentions only' : 'all messages'],
        ],
        color: C.info,
      }),
  },
  {
    name: 'pins',
    description: 'Pinned messages in a channel',
    options: [chan()],
    async run(ctx, a) {
      const ch = a.channel || ctx.channel;
      const p = await ch.messages.fetchPinned();
      return list(
        `📌 ${p.size}/50 pins in #${ch.name}`,
        p
          .map((m) => `[${trunc(m.content || '(attachment)', 70)}](${m.url}) · ${m.author.username}`)
          .slice(0, 25),
      );
    },
  },
  {
    name: 'lastmessages',
    description: 'The last messages someone sent in this channel',
    options: [user()],
    async run(ctx, a) {
      const msgs = await ctx.channel.messages.fetch({ limit: 100 });
      return list(
        `💬 ${a.user.username}`,
        msgs
          .filter((m) => m.author.id === a.user.id)
          .first(10)
          .map((m) => `${ts(m.createdAt, 'R')} [${trunc(m.content || '(attachment)', 90)}](${m.url})`),
      );
    },
  },
  {
    name: 'topchatters',
    description: 'Who sent the most of the last 100 messages here',
    async run(ctx) {
      const msgs = await ctx.channel.messages.fetch({ limit: 100 });
      const by = {};
      msgs.forEach((m) => !m.author.bot && (by[m.author.id] = (by[m.author.id] || 0) + 1));
      return list(
        '🗣️ Top chatters (last 100)',
        Object.entries(by)
          .sort((x, y) => y[1] - x[1])
          .slice(0, 10)
          .map(([id, n], i) => `${i + 1}. <@${id}> ${n}`),
      );
    },
  },
  {
    name: 'attachments',
    description: 'Recent files and images posted in this channel',
    async run(ctx) {
      const msgs = await ctx.channel.messages.fetch({ limit: 100 });
      return list(
        '📎 Recent files',
        msgs
          .filter((m) => m.attachments.size)
          .map((m) =>
            m.attachments.map((x) => `[${trunc(x.name, 50)}](${m.url}) by ${m.author.username}`).join('\n'),
          )
          .slice(0, 20),
      );
    },
  },
  {
    name: 'links',
    description: 'Recent links posted in this channel',
    async run(ctx) {
      const msgs = await ctx.channel.messages.fetch({ limit: 100 });
      return list(
        '🔗 Recent links',
        msgs
          .flatMap((m) =>
            (m.content.match(/https?:\/\/\S+/g) || []).map((u) => `<${u}> by ${m.author.username}`),
          )
          .slice(0, 25),
      );
    },
  },
  {
    name: 'messagecount',
    description: 'How many messages were sent here in the last hour',
    async run(ctx) {
      let count = 0,
        before;
      const since = Date.now() - 3600000;
      for (let i = 0; i < 5; i++) {
        const b = await ctx.channel.messages.fetch({ limit: 100, before });
        const recent = b.filter((m) => m.createdTimestamp > since);
        count += recent.size;
        if (recent.size < b.size || !b.size) break;
        before = b.last().id;
      }
      return `📊 **${count}** messages in the last hour here.`;
    },
  },
];

module.exports = cmds.map((x) => ({ ...base, ...x }));
