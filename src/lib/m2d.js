// Minecraft <-> Discord chat bridge.
// Discord -> Minecraft: uses RCON to run a tellraw, so the panel's server says it in chat.
// Minecraft -> Discord: the Paper plugin POSTs player chat here, and it goes out through a
// webhook whose name/avatar are the player's Minecraft name and skin head.
const net = require('node:net');
const http = require('node:http');
const panel = require('./panel');

const CFG = () => ({
  enabled: String(process.env.M2D_ENABLED || 'true').toLowerCase() !== 'false',
  channelId: process.env.M2D_CHANNEL_ID || '',
  webhookUrl: process.env.M2D_WEBHOOK_URL || '',
  port: Number(process.env.M2D_HTTP_PORT || 8765),
  secret: process.env.M2D_SECRET || '',
  rconHost: process.env.MC_RCON_HOST || '127.0.0.1',
  rconPort: Number(process.env.MC_RCON_PORT || 25575),
  rconPassword: process.env.MC_RCON_PASSWORD || '',
  avatar: (name) => `https://mc-heads.net/avatar/${encodeURIComponent(name)}/128`,
});

let server = null;
let webhookUrl = CFG().webhookUrl;

function log(...a) {
  console.log('[m2d]', ...a);
}

// ---------------------------------------------------------------- RCON client

function rconCommand(command, timeoutMs = 2500) {
  const c = CFG();
  if (!c.rconPassword) return Promise.reject(new Error('MC_RCON_PASSWORD is not set'));

  return new Promise((resolve, reject) => {
    const socket = net.createConnection({ host: c.rconHost, port: c.rconPort });
    let buf = Buffer.alloc(0);
    let authed = false;
    let done = false;

    const finish = (err, value) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      socket.destroy();
      err ? reject(err) : resolve(value);
    };

    const timer = setTimeout(() => finish(new Error('RCON timeout')), timeoutMs);

    const packet = (id, type, body) => {
      const payload = Buffer.from(body, 'utf8');
      const out = Buffer.alloc(14 + payload.length);
      out.writeInt32LE(10 + payload.length, 0);
      out.writeInt32LE(id, 4);
      out.writeInt32LE(type, 8);
      payload.copy(out, 12);
      out.writeInt16LE(0, 12 + payload.length);
      return out;
    };

    socket.on('connect', () => socket.write(packet(1, 3, c.rconPassword)));
    socket.on('error', (e) => finish(e));
    socket.on('data', (chunk) => {
      buf = Buffer.concat([buf, chunk]);
      while (buf.length >= 4) {
        const len = buf.readInt32LE(0);
        if (buf.length < 4 + len) break;
        const body = buf.subarray(4, 4 + len);
        buf = buf.subarray(4 + len);
        const id = body.readInt32LE(0);
        if (!authed) {
          if (id === -1) return finish(new Error('RCON auth failed'));
          if (id === 1) {
            authed = true;
            socket.write(packet(2, 2, command));
          }
          continue;
        }
        finish(null, body.subarray(8, body.length - 2).toString('utf8'));
        return;
      }
    });
  });
}

// ---------------------------------------------------------------- Discord webhook

function cleanForMc(text) {
  return String(text)
    .replace(/<@!?(\d+)>/g, (_, id) => `@${id}`)
    .replace(/<#(\d+)>/g, (_, id) => `#${id}`)
    .replace(/<@&(\d+)>/g, (_, id) => `@role`)
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 400);
}

function jsonTellraw(text) {
  return JSON.stringify({ text, color: 'gray' });
}

async function relayDiscordToMc(message) {
  const c = CFG();
  if (!c.enabled || !c.channelId || message.channelId !== c.channelId) return false;
  if (!message.guild || message.author.bot || message.webhookId) return false;
  if (!message.content) return false;

  const body = cleanForMc(
    message.content.replace(/<@!?(\d+)>/g, (match, id) => {
      const user = message.mentions.users.get(id);
      if (!user) return match;
      return `@${message.guild.members.cache.get(id)?.displayName || user.username}`;
    }),
  );
  if (!body) return false;

  const line = `${message.member?.displayName || message.author.username}: ${body}`;
  try {
    if (panel.configured()) await panel.sendCommand(`tellraw @a ${jsonTellraw(line)}`);
    else await rconCommand(`tellraw @a ${jsonTellraw(line)}`);
    return true;
  } catch (e) {
    log('could not relay to Minecraft:', e.message);
    return false;
  }
}

async function relayMcToDiscord(name, text) {
  const c = CFG();
  if (!c.enabled || !webhookUrl) return false;

  const username = String(name || 'Player').slice(0, 80);
  const content = String(text || '').slice(0, 1900);
  if (!content) return false;

  const res = await fetch(webhookUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      content,
      username,
      avatar_url: c.avatar(username),
      allowed_mentions: { parse: [] },
    }),
  });
  if (!res.ok) {
    log('webhook post failed:', res.status, (await res.text()).slice(0, 200));
    return false;
  }
  return true;
}

async function ensureWebhook(client) {
  const c = CFG();
  if (webhookUrl || !c.channelId) return webhookUrl;
  try {
    const channel = await client.channels.fetch(c.channelId);
    const hooks = await channel.fetchWebhooks();
    const found = hooks.find((h) => h.name === 'Minecraft' && h.token);
    if (found) {
      webhookUrl = found.url;
    } else {
      const created = await channel.createWebhook({ name: 'Minecraft' });
      webhookUrl = created.url;
      log('created webhook in', channel.name);
    }
    log('webhook ready (set M2D_WEBHOOK_URL in .env to pin it)');
    return webhookUrl;
  } catch (e) {
    log('webhook setup failed:', e.message);
    return null;
  }
}

// ---------------------------------------------------------------- MC -> bot HTTP

function startServer(client) {
  const c = CFG();
  if (server || !c.enabled) return null;

  server = http.createServer((req, res) => {
    if (req.method !== 'POST' || !req.url.startsWith('/chat')) {
      res.writeHead(404).end();
      return;
    }
    if (c.secret && req.headers['x-m2d-secret'] !== c.secret) {
      res.writeHead(403).end();
      return;
    }
    let raw = '';
    req.on('data', (d) => {
      raw += d;
      if (raw.length > 8192) req.destroy();
    });
    req.on('end', async () => {
      try {
        const body = JSON.parse(raw || '{}');
        await relayMcToDiscord(body.name, body.message);
        res.writeHead(200, { 'Content-Type': 'application/json' }).end('{"ok":true}');
      } catch (e) {
        res.writeHead(400, { 'Content-Type': 'application/json' }).end('{"ok":false}');
      }
    });
  });

  server.on('error', (e) => {
    log('bridge server error:', e.message);
    // Another copy of this bot already holds the port (double spawn after a restart):
    // two of us answering would duplicate every reply, so bow out.
    if (e.code === 'EADDRINUSE') setTimeout(() => process.exit(1), 1500);
  });
  server.listen(c.port, '127.0.0.1', () => log(`listening on 127.0.0.1:${c.port}`));
  return server;
}

function start(client) {
  const c = CFG();
  if (!c.enabled) return;
  ensureWebhook(client).catch(() => {});
  startServer(client);
}

module.exports = {
  start,
  relayDiscordToMc,
  relayMcToDiscord,
  ensureWebhook,
  rconCommand,
};
