const {
  PermissionFlagsBits: P,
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
const { card, ok, C } = require('../lib/ui');
const { assert, UserError } = require('../lib/util');

const TARGET_GUILD = '1553749862288199802';
const admin = { guildOnly: true, perms: [P.ManageGuild], botPerms: [P.ManageChannels, P.SendMessages] };
const CASH = 500000;
const pendingUsers = new Set();
const pendingNames = new Set();

function claims(guild) {
  const state = db.guild(guild.id);
  state.vipClaims ??= { users: {}, players: {}, panel: null };
  state.vipClaims.users ??= {};
  state.vipClaims.players ??= {};
  return state.vipClaims;
}

function panelCard() {
  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId('vipclaim:open')
      .setLabel('Claim Free VIP')
      .setEmoji('🎁')
      .setStyle(ButtonStyle.Success),
  );
  return card({
    title: 'Free VIP Rank',
    description:
      'Enter your Minecraft username and we will add the permanent VIP rank plus 500,000 cash. One claim per Discord account and Minecraft name.',
    color: C.success,
    rows: [row],
    footer: 'The VIP prefix appears before your name in chat.',
  });
}

async function submitClaim(interaction) {
  await interaction.deferReply({ flags: 64 });
  const username = interaction.fields.getTextInputValue('username').trim();
  if (!/^[A-Za-z0-9_]{3,16}$/.test(username))
    return interaction.editReply(
      card({
        title: 'Invalid username',
        description: 'Minecraft usernames must be 3–16 letters, numbers, or underscores.',
      }),
    );
  if (interaction.guildId !== TARGET_GUILD)
    return interaction.editReply(card({ description: 'This claim panel is not set up for this server.' }));
  if (!panel.configured())
    return interaction.editReply(
      card({ description: 'The Minecraft panel connection is not configured. Please contact staff.' }),
    );
  const server = await panel.resources();
  if (server.current_state !== 'running')
    return interaction.editReply(
      card({ description: 'The Minecraft server is not online right now. Try again after it is back up.' }),
    );

  const store = claims(interaction.guild);
  const userKey = interaction.user.id;
  const playerKey = username.toLowerCase();
  if (store.users[userKey])
    return interaction.editReply(
      card({ description: 'Your Discord account has already used its free VIP claim.' }),
    );
  if (store.players[playerKey])
    return interaction.editReply(
      card({ description: 'That Minecraft name has already used a free VIP claim.' }),
    );
  if (pendingUsers.has(userKey) || pendingNames.has(playerKey))
    return interaction.editReply(
      card({
        description:
          'A claim for this account or Minecraft name is already being checked. Try again shortly.',
      }),
    );

  pendingUsers.add(userKey);
  pendingNames.add(playerKey);
  let rankSent = false;
  let cashSent = false;
  try {
    const cached = JSON.parse(await panel.readFile('/usercache.json'));
    const player = cached.find((entry) => entry.name?.toLowerCase() === playerKey);
    if (!player)
      return interaction.editReply(
        card({
          description:
            'I could not find that Minecraft name in the server’s player cache. Join the server once, then try again.',
        }),
      );

    await panel.sendCommand('lp user ' + player.name + ' parent add vip');
    rankSent = true;
    await panel.sendCommand('eco give ' + player.name + ' ' + CASH);
    cashSent = true;
    store.users[userKey] = { username: player.name, claimedAt: Date.now() };
    store.players[playerKey] = userKey;
    db.save();
    return interaction.editReply(
      card({
        title: 'VIP claim submitted',
        description:
          'VIP rank and **' +
          CASH.toLocaleString('en-US') +
          '** cash were granted to **' +
          player.name +
          '**. Join or reconnect to see the tag.',
        color: C.success,
      }),
    );
  } catch (error) {
    if (rankSent) {
      store.users[userKey] = { username, claimedAt: Date.now(), pending: !cashSent };
      store.players[playerKey] = userKey;
      db.save();
      console.error('[vipclaim] assignment sent but not confirmed:', error);
      if (cashSent)
        return interaction.editReply(
          card({
            description:
              'The rank and cash commands were sent, but I could not confirm the result. Don’t submit another claim; ask staff to check LuckPerms and the balance for **' +
              username +
              '**.',
          }),
        );
      return interaction.editReply(
        card({
          description:
            'The VIP rank was sent, but the 500,000 cash failed. Don’t submit another claim; ask staff to add the cash for **' +
            username +
            '**.',
        }),
      );
    }
    if (error instanceof UserError) return interaction.editReply(card({ description: error.message }));
    console.error('[vipclaim]', error);
    return interaction.editReply(
      card({ description: 'I could not reach LuckPerms. No claim was recorded; try again later.' }),
    );
  } finally {
    pendingUsers.delete(userKey);
    pendingNames.delete(playerKey);
  }
}

module.exports = [
  {
    name: 'vipclaimsetup',
    description: 'Create the public free VIP claim channel and button panel',
    category: 'community',
    ...admin,
    async run(ctx) {
      assert(ctx.guild.id === TARGET_GUILD, 'This panel is for ᴍʏsᴛʀᴏ ･ ᴍᴄ only.');
      const store = claims(ctx.guild);
      let channel = ctx.guild.channels.cache.find(
        (item) => item.name === 'free-vip' && item.type === ChannelType.GuildText,
      );
      if (!channel) {
        channel = await ctx.guild.channels.create({
          name: 'free-vip',
          type: ChannelType.GuildText,
          parent: ctx.channel.parent?.type === ChannelType.GuildCategory ? ctx.channel.parentId : undefined,
          topic: 'Claim the permanent VIP rank for your Minecraft account.',
        });
      }
      if (store.panel?.channelId === channel.id && store.panel.messageId) {
        const message = await channel.messages.fetch(store.panel.messageId).catch(() => null);
        if (message) return ok('The free VIP panel is already posted in ' + channel + '.');
      }
      const message = await channel.send(panelCard());
      store.panel = { channelId: channel.id, messageId: message.id };
      db.save();
      return ok('Created the free VIP claim panel in ' + channel + '.');
    },
  },
  {
    name: 'vipclaim',
    description: 'Use the free VIP button in the claim channel',
    category: 'community',
    run() {
      throw new UserError('Use the Claim Free VIP button in the free-vip channel.');
    },
    async onComponent(interaction, [action]) {
      if (action === 'open' && interaction.isButton()) {
        const modal = new ModalBuilder()
          .setCustomId('vipclaim:submit')
          .setTitle('Claim Free VIP')
          .addComponents(
            new ActionRowBuilder().addComponents(
              new TextInputBuilder()
                .setCustomId('username')
                .setLabel('Minecraft username')
                .setStyle(TextInputStyle.Short)
                .setMinLength(3)
                .setMaxLength(16)
                .setPlaceholder('e.g. Asura')
                .setRequired(true),
            ),
          );
        return interaction.showModal(modal);
      }
      if (action === 'submit' && interaction.isModalSubmit()) return submitClaim(interaction);
    },
  },
];
