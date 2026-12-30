const {
  PermissionFlagsBits: P,
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  ChannelType,
} = require('discord.js');
const db = require('../lib/db');
const panel = require('../lib/panel');
const ticketLib = require('../lib/tickets');
const { card, ok, C } = require('../lib/ui');
const { assert, UserError } = require('../lib/util');

const TARGET_GUILD = '1553749862288199802';
const SHOP_CHANNEL = 'rank-shop';
const ACCENT = 0x55dfff;
const STAFF_ROLE_RE = /(staff|admin|mod|helper|manager|owner|founder)/i;
const admin = {
  guildOnly: true,
  perms: [P.ManageGuild],
  botPerms: [P.ManageChannels, P.SendMessages, P.ManageRoles],
};
const pending = new Set();

// The ladder mirrors plugins/DeluxeMenus/gui_menus/ranks.yml — perks and labels
// come straight from that menu, prices are the in-game cash numbers. When the
// menu changes, mirror it here. `group` is the LuckPerms group the Done button grants.
const RANKS = [
  {
    key: 'hero',
    group: 'hero',
    label: 'HERO',
    priceText: '₹30',
    tagline: 'Cheaper than a cold drink!',
    emoji: '🛡️',
    perks: ['Protection III Netherite Armor', 'Daily Kit', '3 Homes', 'Vault 3', '100,000 In-Game Cash'],
  },
  {
    key: 'champion',
    group: 'champion',
    label: 'CHAMPION',
    priceText: '₹70',
    tagline: 'Power beyond limits!',
    emoji: '⚔️',
    perks: [
      'Protection IV Netherite Armor',
      'Daily Kit',
      '4 Homes',
      'Vault 3',
      '300,000 In-Game Cash',
      '/ec, /craft, /hat',
    ],
  },
  {
    key: 'emperor',
    group: 'emperor',
    label: 'EMPEROR',
    priceText: '₹159',
    tagline: 'Rule the entire kingdom!',
    emoji: '👑',
    perks: [
      'Protection VI Netherite Armor',
      'Daily Kit',
      '6 Homes',
      'Vault 4',
      '400,000 In-Game Cash',
      '/ec, /craft, /hat',
    ],
  },
  {
    key: 'mystro',
    group: 'mystro',
    label: 'MYSTRO',
    priceText: '₹209',
    tagline: 'Unleash your true power!',
    emoji: '🔮',
    perks: [
      'Protection VII Netherite Armor',
      'Daily Kit',
      '7 Homes',
      'Vault 5',
      '500,000 In-Game Cash',
      '/ec, /craft, /hat, /anvil',
    ],
  },
  {
    key: 'mystroplus',
    group: 'mystro+',
    label: 'MYSTRO+',
    priceText: '₹259',
    tagline: 'Everything in MYSTRO — and then some.',
    emoji: '✨',
    perks: [
      'Protection VIII Netherite Armor',
      'Daily Kit',
      '8 Homes',
      'Vault 7',
      '5,000,000 In-Game Cash',
      '/ec, /craft, /hat, /anvil',
    ],
  },
];

const money = (n) => Number(n).toLocaleString('en-US');
const md = (s) => String(s ?? '').replace(/([\\`*_~|<>[\]()])/g, '\\$1');
const cleanLabel = (s) =>
  String(s ?? '')
    .replace(/[`*_~|<>\[\]()]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 32)
    .toUpperCase();

function parseCash(raw) {
  const cleaned = String(raw ?? '')
    .trim()
    .toLowerCase()
    .replace(/[₹$,]/g, '')
    .replace(/\s+/g, '')
    .replace(/cash$/, '');
  const m = cleaned.match(/^(\d+(?:\.\d+)?)([kmb])?$/);
  if (!m) throw new UserError('Price needs to look like 750k, 5m, 30,000,000, or ₹30.');
  const mult = { k: 1000, m: 1000000, b: 1000000000 }[m[2]] || 1;
  return Math.round(parseFloat(m[1]) * mult);
}

function splitPerks(raw) {
  return String(raw ?? '')
    .split(/[\n;]+/)
    .map((perk) =>
      perk
        .replace(/^\s*[•*-]\s*/, '')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 140),
    )
    .filter(Boolean)
    .slice(0, 12);
}

function ranksFor(store) {
  const builtins = RANKS.map((rank) => store.overrides?.[rank.key] || rank);
  return [...builtins, ...Object.values(store.custom || {})];
}

function applyDetails(store, key, details) {
  if (key === 'custom') {
    const parts = details.split('|').map((part) => part.trim());
    if (parts.length < 4)
      throw new UserError('For a new rank use: LABEL | luckperms-group | price | perk; perk');
    const label = cleanLabel(parts[0]);
    const group = parts[1].toLowerCase();
    if (!label || !/^[a-z0-9_+.-]{1,32}$/.test(group))
      throw new UserError(
        'That label or LuckPerms group does not look right. Try something like LEGEND | legend | 8m.',
      );
    const perks = splitPerks(parts.slice(3).join('|'));
    if (!perks.length) throw new UserError('Give the new rank at least one perk after the price.');
    const customKey = 'custom-' + group.replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    store.custom[customKey] = {
      key: customKey,
      group,
      label,
      priceText: '₹' + money(parseCash(parts[2])),
      tagline: '',
      emoji: '✦',
      perks,
    };
    return;
  }

  const base = RANKS.find((rank) => rank.key === key);
  if (!base) throw new UserError('Pick hero, champion, emperor, mystro, mystroplus, or custom.');
  // Optional override for a listed rank: price | perk; perk
  const parts = details.split('|').map((part) => part.trim());
  if (parts.length < 2) throw new UserError('To change a listed rank use: price | perk; perk');
  const perks = splitPerks(parts.slice(1).join('|'));
  if (!perks.length) throw new UserError('Give the rank at least one perk after the price.');
  store.overrides[key] = { ...base, priceText: '₹' + money(parseCash(parts[0])), perks };
}

function shop(guild) {
  const state = db.guild(guild.id);
  state.rankBuy ??= { panel: null, staffRoles: [], tickets: {}, orders: {}, custom: {}, overrides: {} };
  state.rankBuy.tickets ??= {};
  state.rankBuy.orders ??= {};
  state.rankBuy.custom ??= {};
  state.rankBuy.overrides ??= {};
  return state.rankBuy;
}

function shopEmbed(guild, ranks = RANKS) {
  const logo = guild.iconURL({ size: 1024 });
  const embed = new EmbedBuilder()
    .setColor(ACCENT)
    .setTitle('⬥  ᴍʏsᴛʀᴏ ･ ᴍᴄ — ʀᴀɴᴋ ꜱʜᴏᴘ  ⬥')
    .setDescription(
      [
        '**╭───────── ·✦· ─────────╮**',
        '',
        'every rank below is permanent — it lands the moment staff',
        'approves your ticket. pick one and a private ticket opens,',
        'pay the ₹ price in there, and you are set.',
        '',
        '**╭──── ʜᴏᴡ ɪᴛ ᴡᴏʀᴋꜱ ────╮**',
        '`①` choose your rank below',
        '`②` a private ticket opens for you + staff',
        '`③` pay the ₹ price, drop your minecraft name when staff asks',
        '`④` staff clicks **done** — rank granted, ticket closed',
        '',
        '*something custom in mind? open a ticket anyway and ask — staff are one click away.*',
        '**╰───────── ·✦· ─────────╯**',
      ].join('\n'),
    )
    .setFooter({ text: 'prices are in rupees (₹) · one ticket per player at a time' });
  if (logo) embed.setThumbnail(logo);
  for (const rank of ranks) {
    embed.addFields({
      name: rank.emoji + '  ' + md(rank.label),
      value: [
        ...rank.perks.map((perk) => '`✦` ' + md(perk)),
        '',
        '**' + rank.priceText + '** rupees' + (rank.tagline ? '  ·  *' + md(rank.tagline) + '*' : ''),
      ].join('\n'),
      inline: false,
    });
  }
  return embed;
}

function rankRows(ranks = RANKS) {
  const styles = [
    ButtonStyle.Secondary,
    ButtonStyle.Secondary,
    ButtonStyle.Primary,
    ButtonStyle.Primary,
    ButtonStyle.Success,
  ];
  const rows = [];
  for (let i = 0; i < ranks.length; i += 5) {
    rows.push(
      new ActionRowBuilder().addComponents(
        ranks.slice(i, i + 5).map((rank, offset) =>
          new ButtonBuilder()
            .setCustomId('rankbuy:pick-' + rank.key)
            .setLabel(rank.label + ' · ' + rank.priceText.replace(/,000,000$/, 'm').replace(/,000$/, 'k'))
            .setStyle(styles[(i + offset) % styles.length]),
        ),
      ),
    );
  }
  return rows;
}

function ticketEmbed(guild, user, rank, username) {
  const logo = guild.iconURL({ size: 256 });
  const embed = new EmbedBuilder()
    .setColor(ACCENT)
    .setTitle('✦  ʀᴀɴᴋ ᴘᴜʀᴄʜᴀꜱᴇ  ✦')
    .setDescription(
      '<@' +
        user.id +
        '> wants **' +
        rank.label +
        '** — pay the ₹ price here, then staff sorts the rank. Drop your Minecraft name in this ticket when staff asks.',
    )
    .addFields(
      { name: 'rank', value: rank.emoji + ' ' + rank.label, inline: true },
      { name: 'price', value: '**' + rank.priceText + '**', inline: true },
      {
        name: 'minecraft name',
        value: username ? '`' + username + '`' : 'not given yet \u2014 staff asks in the ticket',
        inline: true,
      },
      { name: 'status', value: 'waiting for payment', inline: true },
    )
    .setFooter({ text: 'done = grant the rank and close · cancel = close without granting' });
  if (logo) embed.setThumbnail(logo);
  return embed;
}

function closeRow() {
  return new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId('rankbuy:done')
      .setLabel('Done — grant rank')
      .setStyle(ButtonStyle.Success),
    new ButtonBuilder().setCustomId('rankbuy:cancel').setLabel('Cancel — close').setStyle(ButtonStyle.Danger),
  );
}

async function openTicket(interaction, rankKey) {
  await interaction.deferReply({ flags: 64 });
  const store = shop(interaction.guild);
  const rank = ranksFor(store).find((item) => item.key === rankKey);
  if (!rank)
    return interaction.editReply(
      card({ title: 'Not for sale', description: 'That rank is not on the board right now.' }),
    );
  if (interaction.guildId !== TARGET_GUILD)
    return interaction.editReply(card({ description: 'This shop is set up for ᴍʏsᴛʀᴏ ･ ᴍᴄ only.' }));
  if (!panel.configured())
    return interaction.editReply(
      card({ description: 'The Minecraft panel connection is not configured. Please contact staff.' }),
    );

  if (pending.has(interaction.user.id))
    return interaction.editReply(
      card({ description: 'Your last ticket is still opening — give it a second.' }),
    );
  if (Object.values(store.tickets).some((ticket) => ticket.userId === interaction.user.id))
    return interaction.editReply(
      card({ description: 'You already have an open ticket. Close it first, then try again.' }),
    );

  pending.add(interaction.user.id);
  try {
    const name = interaction.user.username;

    const shopChannel = store.panel?.channelId
      ? interaction.guild.channels.cache.get(store.panel.channelId)
      : null;
    const channel = await interaction.guild.channels.create({
      name: ('ticket-' + rank.key + '-' + name).toLowerCase().replace(/[^a-z0-9_-]+/g, '-'),
      type: ChannelType.GuildText,
      parent: shopChannel?.parentId ?? undefined,
      topic: 'Rank purchase — ' + name + ' wants ' + rank.label,
      permissionOverwrites: [
        { id: interaction.guild.roles.everyone.id, deny: [P.ViewChannel] },
        {
          id: interaction.user.id,
          allow: [P.ViewChannel, P.SendMessages, P.ReadMessageHistory, P.AttachFiles],
        },
        ...store.staffRoles.map((roleId) => ({
          id: roleId,
          allow: [P.ViewChannel, P.SendMessages, P.ReadMessageHistory],
        })),
        { id: interaction.guild.members.me.id, allow: [P.ViewChannel, P.SendMessages, P.ReadMessageHistory] },
      ],
    });

    const staffPing = store.staffRoles.map((roleId) => '<@&' + roleId + '>').join(' ');
    await channel.send({
      content: staffPing || undefined,
      embeds: [ticketEmbed(interaction.guild, interaction.user, rank, '')],
      components: [closeRow()],
    });

    store.tickets[channel.id] = {
      userId: interaction.user.id,
      username: '',
      rank: rank.key,
      openedAt: Date.now(),
    };
    db.save();
    return interaction.editReply(
      card({
        title: 'Ticket opened',
        description:
          'Your private ticket for **' +
          rank.label +
          '** is ready — head over to ' +
          channel +
          '. Staff will be with you shortly.',
        color: C.success,
      }),
    );
  } catch (error) {
    console.error('[rankbuy] opening ticket failed:', error);
    if (error instanceof UserError) return interaction.editReply(card({ description: error.message }));
    return interaction.editReply(
      card({ description: 'Something broke while opening the ticket — try again in a moment.' }),
    );
  } finally {
    pending.delete(interaction.user.id);
  }
}

async function grantTicket(interaction) {
  const store = shop(interaction.guild);
  const ticket = store.tickets[interaction.channelId];
  if (!ticket) return interaction.reply({ content: 'This channel is not a rank ticket.', flags: 64 });
  const username = interaction.fields.getTextInputValue('username').trim();
  if (!/^[A-Za-z0-9_]{3,16}$/.test(username))
    return interaction.reply({
      content: 'That Minecraft name does not look right \u2014 3–16 letters, numbers, or underscores.',
      flags: 64,
    });
  ticket.username = username;
  db.save();
  return closeTicket(interaction, true);
}

async function closeTicket(interaction, grant) {
  const store = shop(interaction.guild);
  const ticket = store.tickets[interaction.channelId];
  if (!ticket) return interaction.reply({ content: 'This channel is not a rank ticket.', flags: 64 });

  const member = interaction.member;
  const isStaff =
    member.permissions?.has(P.ManageGuild) ||
    member.permissions?.has(P.Administrator) ||
    store.staffRoles.some((roleId) => member.roles?.cache?.has(roleId));
  if (!isStaff) return interaction.reply({ content: 'Only staff can close this ticket.', flags: 64 });

  if (grant && !ticket.username) {
    const found = ranksFor(store).find((item) => item.key === ticket.rank);
    const modal = new ModalBuilder()
      .setCustomId('rankbuy:grant')
      .setTitle('Grant ' + (found ? found.label : 'rank'))
      .addComponents(
        new ActionRowBuilder().addComponents(
          new TextInputBuilder()
            .setCustomId('username')
            .setLabel('Buyer Minecraft username')
            .setStyle(TextInputStyle.Short)
            .setMinLength(3)
            .setMaxLength(16)
            .setPlaceholder('e.g. Asura')
            .setRequired(true),
        ),
      );
    return interaction.showModal(modal);
  }

  await interaction.deferReply({ flags: 64 });
  const rank = ranksFor(store).find((item) => item.key === ticket.rank);
  if (!rank)
    return interaction.editReply(
      card({
        description: 'This ticket points at a rank that no longer exists — close it manually with cancel.',
      }),
    );

  if (grant) {
    if (!panel.configured())
      return interaction.editReply(
        card({
          description:
            'The panel connection is missing — fix the bot config before granting. Ticket stays open.',
        }),
      );
    const server = await panel.resources().catch(() => null);
    if (!server || server.current_state !== 'running')
      return interaction.editReply(
        card({
          description: 'The Minecraft server is offline — start it and click done again. Ticket stays open.',
        }),
      );
    try {
      await panel.sendCommand('lp user ' + ticket.username + ' parent add ' + rank.group);
    } catch (error) {
      console.error('[rankbuy] grant failed:', error);
      return interaction.editReply(
        card({ description: 'Could not reach LuckPerms — the ticket stays open, click done again.' }),
      );
    }
    store.orders[ticket.userId] ??= [];
    store.orders[ticket.userId].push({
      rank: rank.key,
      username: ticket.username,
      status: 'granted',
      by: interaction.user.id,
      at: Date.now(),
    });
    db.save();
    const granted =
      '**' + rank.label + '** granted to **' + ticket.username + '** — closing the ticket in a moment.';
    await interaction.editReply(card({ description: granted, color: C.success }));
    await interaction.channel.send({ content: '✅ ' + granted }).catch(() => {});
  } else {
    store.orders[ticket.userId] ??= [];
    store.orders[ticket.userId].push({
      rank: rank.key,
      username: ticket.username,
      status: 'cancelled',
      by: interaction.user.id,
      at: Date.now(),
    });
    db.save();
    const closed = 'Ticket closed — **' + rank.label + '** was not granted to **' + ticket.username + '**.';
    await interaction.editReply(card({ description: closed }));
    await interaction.channel.send({ content: '❌ ' + closed }).catch(() => {});
  }

  delete store.tickets[interaction.channelId];
  db.save();
  setTimeout(() => interaction.channel.delete().catch(() => {}), 2500);
}

module.exports = [
  {
    name: 'rankbuysetup',
    description: 'Create the rank shop channel and post the buy panel',
    category: 'community',
    ...admin,
    options: [
      {
        name: 'rank',
        description: 'Listed rank, or custom to add a new one',
        required: true,
        lower: true,
        choices: ['hero', 'champion', 'emperor', 'mystro', 'mystroplus', 'custom'],
      },
      {
        name: 'details',
        description: 'Price/perks: price | perk; perk · custom: LABEL | group | price | perk; perk',
        required: false,
        rest: true,
      },
    ],
    async run(ctx, args = {}) {
      assert(ctx.guild.id === TARGET_GUILD, 'This shop is for ᴍʏsᴛʀᴏ ･ ᴍᴄ only.');
      const guild = ctx.guild;
      const store = shop(guild);
      const key = String(args.rank || 'hero')
        .trim()
        .toLowerCase();
      const details = String(args.details || '').trim();
      if (details) applyDetails(store, key, details);
      const ranks = ranksFor(store);
      if (!ranks.some((rank) => rank.key === (key === 'custom' ? ranks[ranks.length - 1]?.key : key)))
        throw new UserError('Pick hero, champion, emperor, mystro, mystroplus, or custom.');

      const configuredStaff = ticketLib.cfgOf(guild).staffRoles || [];
      const detectedStaff = guild.roles.cache
        .filter((role) => role.id !== guild.roles.everyone.id && STAFF_ROLE_RE.test(role.name))
        .map((role) => role.id);
      store.staffRoles = [
        ...new Set([...configuredStaff, ...detectedStaff].filter((id) => guild.roles.cache.has(id))),
      ];
      if (store.staffRoles.length === 0)
        throw new UserError(
          'No staff role found (names like Staff, Admin, Mod, Manager...). Create one and run this again.',
        );

      let channel = store.panel?.channelId ? guild.channels.cache.get(store.panel.channelId) : null;
      if (!channel?.isTextBased())
        channel = guild.channels.cache.find(
          (item) => item.name === SHOP_CHANNEL && item.type === ChannelType.GuildText,
        );
      if (!channel) {
        channel = await guild.channels.create({
          name: SHOP_CHANNEL,
          type: ChannelType.GuildText,
          parent: ctx.channel.parent?.type === ChannelType.GuildCategory ? ctx.channel.parentId : undefined,
          topic: 'Pick a rank, open a ticket, and staff will sort you out.',
        });
      }

      const payload = { embeds: [shopEmbed(guild, ranks)], components: rankRows(ranks) };
      let message = null;
      if (store.panel?.channelId === channel.id && store.panel.messageId)
        message = await channel.messages.fetch(store.panel.messageId).catch(() => null);
      if (message) await message.edit(payload);
      else message = await channel.send(payload);
      store.panel = { channelId: channel.id, messageId: message.id };
      db.save();

      const roles = store.staffRoles.map((roleId) => '<@&' + roleId + '>').join(' ');
      return ok(
        (message ? 'Rank shop is live' : 'Rank shop updated') +
          ' in ' +
          channel +
          '. Staff on tickets: ' +
          roles,
      );
    },
  },
  {
    name: 'rankbuy',
    description: 'Buy a rank from the rank shop',
    category: 'community',
    guildOnly: true,
    perms: [],
    run() {
      throw new UserError('Open the rank shop channel and pick a rank from the buttons there.');
    },
    async onComponent(interaction, [action]) {
      if (action.startsWith('pick-') && interaction.isButton())
        return openTicket(interaction, action.slice(5));
      if (action === 'grant' && interaction.isModalSubmit()) return grantTicket(interaction);
      if (action === 'done' && interaction.isButton()) return closeTicket(interaction, true);
      if (action === 'cancel' && interaction.isButton()) return closeTicket(interaction, false);
    },
  },
];
