// Load .env from the bot folder even when it's started from somewhere else
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });
const fs = require('fs');
const net = require('net');
const { Client, GatewayIntentBits, Partials, Events } = require('discord.js');
const { loadCommands } = require('./lib/registry');

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMembers,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent,
    GatewayIntentBits.GuildModeration,
    GatewayIntentBits.GuildVoiceStates,
    GatewayIntentBits.GuildExpressions,
    GatewayIntentBits.GuildMessageReactions,
    GatewayIntentBits.GuildInvites,
    GatewayIntentBits.DirectMessages,
  ],
  // Partials let us react to old, uncached messages: DMs, starboard and reaction roles
  partials: [Partials.Channel, Partials.Message, Partials.Reaction, Partials.User, Partials.GuildMember],
});

const { commands, aliases } = loadCommands();
client.commands = commands;
client.aliases = aliases;
client.snipes = new Map();
client.editSnipes = new Map();
client.startedAt = Date.now();

for (const f of fs.readdirSync(path.join(__dirname, 'events')).filter((x) => x.endsWith('.js'))) {
  for (const ev of [].concat(require(path.join(__dirname, 'events', f)))) {
    client[ev.once ? 'once' : 'on'](ev.event, (...a) => ev.run(client, ...a));
  }
}
client.once(Events.ClientReady, (c) => {
  console.log(`Online as ${c.user.tag} with ${commands.size} commands ready to go.`);
  require('./lib/m2d').start(c);
  // Tell the owner straight away if the AI can't work, instead of every user finding out
  if (process.env.GROQ_API_KEY || process.env.NVIDIA_API_KEY)
    require('./ai/groq')
      .check()
      .then((r) =>
        console.log(
          `[groq] ${r.ok ? 'AI ready' : 'AI NOT working'}: ${r.message}${
            r.picks
              ? ` (${Object.entries(r.picks)
                  .map(([k, v]) => `${k}=${v}`)
                  .join(', ')})`
              : ''
          }`,
        ),
      )
      .catch((e) => console.warn('[groq] startup check failed:', e.message));
});

// flush before exiting so pending writes don't get lost
const shutdown = () => {
  require('./lib/db').flush();
  process.exit(0);
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
process.on('unhandledRejection', (e) => console.error('[unhandledRejection]', e));

// One copy only, enforced before login: if another MystroBot on this box already holds
// the lock port, this process bows out without ever touching Discord. Two live logins is
// what put two Slash#3202s in the member list (the bridge-port guard fires too late —
// by then the second copy is already connected and visible).
const instanceLock = net.createServer();
instanceLock.once('error', (e) => {
  if (e.code === 'EADDRINUSE') {
    console.error('[instance] another MystroBot copy is already running here — exiting.');
    process.exit(1);
  }
  console.warn('[instance] lock check failed, logging in anyway:', e.message);
  login();
});
instanceLock.listen(18765, '127.0.0.1', login);

function login() {
  if (!process.env.DISCORD_TOKEN) {
    console.error("No DISCORD_TOKEN found in .env, and I can't log in without one.");
    process.exit(1);
  }
  client.login(process.env.DISCORD_TOKEN);
}
