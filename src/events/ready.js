// Background scheduler for reminders and giveaways. State lives in the db so it survives restarts.
const { Events, ChannelType } = require('discord.js');
const db = require('../lib/db');
const { card, C } = require('../lib/ui');
const giveaways = require('../lib/giveaways');
const ticketsLib = require('../lib/tickets');

module.exports = {
  event: Events.ClientReady,
  once: true,
  async run(client) {
    client.user.setActivity(`${process.env.DEFAULT_PREFIX || '!'}help · /help`);

    // One-time seed for the rank shop: if this guild has no shop panel yet, post it.
    const RANK_SHOP_GUILD = '1553749862288199802';
    const rankSetup = client.commands.get('rankbuysetup');
    const shopGuild = client.guilds.cache.get(RANK_SHOP_GUILD);
    if (rankSetup && shopGuild && !db.guild(RANK_SHOP_GUILD).rankBuy?.panel?.messageId) {
      try {
        const anyChannel =
          shopGuild.channels.cache.find((c) => c.isTextBased()) || shopGuild.channels.cache.first();
        await rankSetup.run({ guild: shopGuild, channel: anyChannel }, { rank: 'hero' });
        console.log('[rankbuy] shop seeded in ' + shopGuild.name);
      } catch (e) {
        console.error('[rankbuy] seed failed:', e);
      }
    }

    // One-time seed for support tickets in the configured panel channel.
    const TICKET_GUILD = '1553749862288199802';
    const TICKET_PANEL = '1582031663939064053';
    const ticketGuild = client.guilds.cache.get(TICKET_GUILD);
    const ticketTarget = ticketGuild?.channels.cache.get(TICKET_PANEL);
    if (ticketGuild && ticketTarget && !ticketsLib.cfgOf(ticketGuild).topics.includes('Partnership')) {
      try {
        const cfg = ticketsLib.cfgOf(ticketGuild);
        const detected = ticketGuild.roles.cache
          .filter(
            (role) =>
              role.id !== ticketGuild.id && /(staff|admin|mod|helper|manager|owner|founder)/i.test(role.name),
          )
          .map((role) => role.id);
        const rankStaff = db.guild(TICKET_GUILD).rankBuy?.staffRoles || [];
        cfg.staffRoles = [
          ...new Set([...rankStaff, ...detected].filter((id) => ticketGuild.roles.cache.has(id))),
        ];
        let panelChannel = ticketTarget;
        if (ticketTarget.type === ChannelType.GuildCategory) {
          cfg.category = ticketTarget.id;
          panelChannel =
            ticketTarget.children.cache.find((c) => c.isTextBased()) ||
            (await ticketGuild.channels.create({
              name: 'create-ticket',
              type: ChannelType.GuildText,
              parent: ticketTarget.id,
            }));
        }
        if (!cfg.category) {
          const cat = await ticketGuild.channels.create({ name: 'Tickets', type: ChannelType.GuildCategory });
          cfg.category = cat.id;
        }
        cfg.topics = ['Partnership', 'Request', 'Support', 'Report', 'Staff Application', 'Appeal'];
        cfg.maxOpen = 3;
        db.save();
        await panelChannel.send(
          ticketsLib.panel(
            ticketGuild,
            '🎫 Open a ticket',
            'Pick what you need below and a private channel opens — only you and staff can see it.\n\n**Partnership** · business & collabs\n**Request** · ask for something\n**Support** · help with the server\n**Report** · a player or a bug\n**Staff Application** · join the team\n**Appeal** · appeal a punishment',
          ),
        );
        console.log(
          '[tickets] panel posted in ' +
            ticketGuild.name +
            ' #' +
            panelChannel.name +
            ' (target type ' +
            ticketTarget.type +
            ')',
        );
      } catch (e) {
        console.error('[tickets] seed failed:', e);
      }
    }

    if (ticketGuild && ticketTarget && ticketTarget.isTextBased()) {
      try {
        const cfgNow = ticketsLib.cfgOf(ticketGuild);
        if (cfgNow.category && ticketTarget.parentId !== cfgNow.category) {
          await ticketTarget.setParent(cfgNow.category);
          console.log('[tickets] panel channel moved into Tickets category');
        }
      } catch (e) {
        console.error('[tickets] move failed:', e);
      }
    }
    setInterval(async () => {
      const now = Date.now();
      const due = db.data.reminders.filter((r) => r.at <= now);
      if (due.length) {
        // Save before sending so a slow send can't double-fire on the next tick.
        db.data.reminders = db.data.reminders.filter((r) => r.at > now);
        db.save();
        for (const r of due) {
          // Mentions inside Components V2 text displays still ping when allowed.
          const payload = {
            ...card({
              title: '⏰ Psst, your reminder is here',
              description: `<@${r.userId}> ${r.text}`,
              color: C.info,
              footer: 'You asked for this on ' + new Date(r.created).toUTCString(),
            }),
            allowedMentions: { users: [r.userId] },
          };
          const ch = await client.channels.fetch(r.channelId).catch(() => null);
          const sent = ch?.isTextBased() ? await ch.send(payload).catch(() => null) : null;
          // Channel gone or locked down? Slide into their DMs instead.
          if (!sent) (await client.users.fetch(r.userId).catch(() => null))?.send(payload).catch(() => {});
        }
      }
      for (const g of db.data.giveaways.filter((x) => !x.ended && x.endsAt <= now))
        await giveaways.end(client, g).catch((e) => console.error('[giveaway]', e));
    }, 10000);
  },
};
