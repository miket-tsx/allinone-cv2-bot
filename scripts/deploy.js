// Registers the slash commands without starting the bot, and clears the other scope so nothing
// shows up twice. Uses SLASH_SCOPE from .env (guild by default, see .env.example).
//   npm run deploy            register in the chosen scope, clear the other one
//   npm run deploy -- --clear remove every slash command this bot has, everywhere
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
const { REST, Routes } = require('discord.js');
const { loadCommands, slashCommands } = require('../src/lib/registry');

(async () => {
  const { DISCORD_TOKEN, CLIENT_ID, DEV_GUILD_ID } = process.env;
  if (!DISCORD_TOKEN || !CLIENT_ID) {
    console.error('Missing DISCORD_TOKEN or CLIENT_ID. Add them to your .env and try again.');
    process.exit(1);
  }
  const clear = process.argv.includes('--clear');
  const global = String(process.env.SLASH_SCOPE || 'guild').toLowerCase() === 'global';
  const body = clear ? [] : slashCommands(loadCommands().commands);
  const rest = new REST().setToken(DISCORD_TOKEN);

  let guilds = (await rest.get(Routes.userGuilds())).map((g) => [g.id, g.name]);
  if (DEV_GUILD_ID && !global && !clear) guilds = guilds.filter(([id]) => id === DEV_GUILD_ID);

  await rest.put(Routes.applicationCommands(CLIENT_ID), { body: global ? body : [] });
  console.log(
    global && !clear ? `Registered ${body.length} global slash commands.` : 'Cleared global slash commands.',
  );
  for (const [id, name] of guilds) {
    try {
      await rest.put(Routes.applicationGuildCommands(CLIENT_ID, id), { body: global ? [] : body });
      console.log(
        global || clear
          ? `Cleared slash commands in ${name}.`
          : `Registered ${body.length} slash commands in ${name}.`,
      );
    } catch (e) {
      console.warn(`Skipped ${name}: ${e.message}`);
    }
  }
  console.log('Done. If Discord still shows doubles, press Ctrl+R to reload the Discord app.');
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
