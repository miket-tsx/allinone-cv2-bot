// Slash commands live in exactly one place, so they never show up twice.
//   SLASH_SCOPE=guild  (default) every server gets its own copy, which updates instantly
//   SLASH_SCOPE=global one copy for all servers, which can take a while to update
// Whichever scope isn't used gets wiped on startup. Older builds registered both ways,
// and that leftover set is what made every command appear twice.
const { Events } = require('discord.js');
const { slashCommands } = require('../lib/registry');

const scope = () =>
  String(process.env.SLASH_SCOPE || 'guild').toLowerCase() === 'global' ? 'global' : 'guild';

async function syncGuild(guild, body) {
  try {
    await guild.commands.set(scope() === 'guild' ? body : []);
    if (scope() === 'guild') console.log(`Slash commands ready in ${guild.name} (${body.length})`);
  } catch (err) {
    // 50001 means the bot was invited without the applications.commands scope.
    console.warn(`Couldn't update slash commands in ${guild.name}: ${err.message}`);
  }
}

async function syncAll(client) {
  const body = slashCommands(client.commands);
  const app = client.application;
  try {
    if (scope() === 'global') {
      await app.commands.set(body);
      console.log(
        `Registered ${body.length} global slash commands (new ones can take up to an hour to show).`,
      );
    } else {
      const old = await app.commands.fetch();
      if (old.size) {
        await app.commands.set([]);
        console.log(`Removed ${old.size} old global slash commands so nothing shows up twice.`);
      }
    }
  } catch (err) {
    console.warn(`Couldn't update global slash commands: ${err.message}`);
  }
  for (const guild of client.guilds.cache.values()) await syncGuild(guild, body);
}

module.exports = [
  { event: Events.ClientReady, once: true, run: (client) => syncAll(client) },
  { event: Events.GuildCreate, run: (client, guild) => syncGuild(guild, slashCommands(client.commands)) },
];
module.exports.scope = scope;
