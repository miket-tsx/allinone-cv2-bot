// A Lavalink node that lives in data/lavalink: jar downloaded on first use, spawned with
// whatever Java the panel image has, connected to through lavalink-client. Localhost only.
// Music used to stream through yt-dlp + @discordjs/voice; Lavalink replaces both — it does
// its own searching/decoding server-side and is far less fragile about either.
const fs = require('fs');
const net = require('net');
const path = require('path');
const { spawn, spawnSync } = require('child_process');
const musicdeps = require('./musicdeps');

const DATA_DIR = path.join(__dirname, '..', '..', 'data', 'lavalink');
const JAR_URL = 'https://github.com/lavalink-devs/Lavalink/releases/download/4.3.0/Lavalink.jar';
const PLUGINS_DIR = path.join(DATA_DIR, 'plugins');
const PLUGINS = [
  // YouTube is a plugin in Lavalink v4; without this jar ytsearch comes back empty.
  [
    'youtube-plugin.jar',
    'https://github.com/lavalink-devs/youtube-source/releases/download/1.18.2/youtube-plugin-1.18.2.jar',
  ],
];
const HOST = '127.0.0.1';
const PORT = 2333;
const PASSWORD = process.env.LAVALINK_PASSWORD || 'mystro-lavalink-local';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (...a) => console.log('[lavalink]', ...a);

function findJava() {
  const exe = process.platform === 'win32' ? 'java.exe' : 'java';
  const tries = [];
  if (process.env.JAVA_HOME) tries.push(path.join(process.env.JAVA_HOME, 'bin', exe));
  tries.push(exe, '/usr/bin/java', '/usr/local/bin/java');
  try {
    for (const d of fs.readdirSync('/usr/lib/jvm')) tries.push(path.join('/usr/lib/jvm', d, 'bin', exe));
  } catch {}
  for (const bin of [...new Set(tries)]) {
    try {
      const r = spawnSync(bin, ['-version'], { encoding: 'utf8', timeout: 10_000 });
      if (r.status === 0 && /version|openjdk/i.test(`${r.stdout || ''}${r.stderr || ''}`)) return bin;
    } catch {}
  }
  return null;
}

async function download(url, dest, label) {
  log(`downloading ${label} (one-off)`);
  const res = await fetch(url, { redirect: 'follow', signal: AbortSignal.timeout(900_000) });
  if (!res.ok) throw new Error(`${label} download answered ${res.status}`);
  const tmp = `${dest}.part`;
  fs.writeFileSync(tmp, Buffer.from(await res.arrayBuffer()));
  fs.renameSync(tmp, dest);
  log(`${label} saved (${(fs.statSync(dest).size / 1048576).toFixed(1)} MB)`);
}

function writeConfig() {
  const file = path.join(DATA_DIR, 'application.yml');
  if (fs.existsSync(file)) return;
  fs.writeFileSync(
    file,
    `server:
  port: ${PORT}
  address: ${HOST}
lavalink:
  server:
    password: "${PASSWORD}"
    sources:
      youtube: false # the youtube plugin provides this source; the builtin one 400s on search
      bandcamp: true
      soundcloud: false
      twitch: true
      vimeo: true
      http: true
      local: false
    filters:
      volume: true
      equalizer: true
      karaoke: true
      timescale: true
      tremolo: true
      vibrato: true
      distortion: true
      rotation: true
      channelMix: true
      lowPass: true
spring:
  main:
    banner-mode: off
`,
  );
}

async function ensureFiles() {
  fs.mkdirSync(PLUGINS_DIR, { recursive: true });
  const jar = path.join(DATA_DIR, 'Lavalink.jar');
  if (!fs.existsSync(jar)) await download(JAR_URL, jar, 'Lavalink server');
  for (const [name, url] of PLUGINS) {
    const dest = path.join(PLUGINS_DIR, name);
    if (fs.existsSync(dest)) continue;
    try {
      await download(url, dest, name);
    } catch (e) {
      console.warn('[lavalink] plugin download failed:', e.message);
    }
  }
  writeConfig();
}

function portOpen() {
  return new Promise((resolve) => {
    const sock = net.createConnection({ host: HOST, port: PORT });
    const done = (v) => {
      sock.destroy();
      resolve(v);
    };
    sock.setTimeout(800);
    sock.once('connect', () => done(true));
    sock.once('timeout', () => done(false));
    sock.once('error', () => done(false));
  });
}

let serverProc = null;
async function ensureServer() {
  if (await portOpen()) {
    log(`node already answering on ${HOST}:${PORT}`);
    return;
  }
  await ensureFiles();
  const java = findJava();
  if (!java)
    throw new Error(
      'no Java found on this box to run Lavalink with (checked PATH, JAVA_HOME and /usr/lib/jvm)',
    );
  log(`starting Lavalink with ${java}`);
  serverProc = spawn(java, ['-Xms64m', '-Xmx512m', '-jar', 'Lavalink.jar'], {
    cwd: DATA_DIR,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const pipe = (stream, tag) =>
    stream.on('data', (d) =>
      String(d)
        .split('\n')
        .filter(Boolean)
        .forEach((l) => console.log(`[lavalink${tag}] ${l}`)),
    );
  pipe(serverProc.stdout, '');
  pipe(serverProc.stderr, '!');
  serverProc.on('exit', (code) => {
    console.warn(`[lavalink] server exited (${code})`);
    serverProc = null;
  });
  const deadline = Date.now() + 180_000;
  while (Date.now() < deadline) {
    if (await portOpen()) {
      log('Lavalink port is up');
      return;
    }
    if (!serverProc) throw new Error('Lavalink exited during startup — see the [lavalink] lines above');
    await sleep(1000);
  }
  throw new Error('Lavalink did not open its port in time');
}

let manager = null;
let starting = null;
const idleTimers = new Map();

function getManager(client) {
  if (manager) return manager;
  const { LavalinkManager } = require('lavalink-client');
  manager = new LavalinkManager({
    nodes: [
      {
        id: 'mystro',
        host: HOST,
        port: PORT,
        authorization: PASSWORD,
        secure: false,
        retryAmount: 30,
        retryDelay: 2000,
      },
    ],
    sendToShard: (guildId, payload) => {
      const guild = client.guilds.cache.get(guildId);
      if (guild) guild.shard?.send(payload);
    },
    client: { id: client.user.id, username: client.user.username },
    autoSkip: true,
    catchLifeCycleRejections: true,
  });
  client.on('raw', (packet) => {
    if (packet?.t && ['VOICE_STATE_UPDATE', 'VOICE_SERVER_UPDATE', 'CHANNEL_DELETE'].includes(packet.t))
      manager.sendRawData(packet).catch((e) => console.warn('[lavalink] raw packet failed:', e.message));
  });
  manager.on('trackError', (player, track, payload) =>
    console.warn(
      `[lavalink] track error in ${player.guildId}:`,
      payload?.exception?.message || payload?.exception?.severity || 'unknown',
    ),
  );
  manager.on('queueEnd', (player) => {
    // Hang around connected for a bit (same as the old player), then leave if still idle.
    clearTimeout(idleTimers.get(player.guildId));
    idleTimers.set(
      player.guildId,
      setTimeout(() => {
        if (!player.queue.current) player.destroy('Idle queue').catch(() => {});
      }, 120_000),
    );
  });
  manager.on('trackStart', (player) => clearTimeout(idleTimers.get(player.guildId)));
  return manager;
}

async function waitForNode() {
  const deadline = Date.now() + 90_000;
  while (Date.now() < deadline) {
    if (manager.nodeManager.getNode('mystro')?.sessionId) return;
    await sleep(500);
  }
  throw new Error('the Lavalink node never connected');
}

async function ensureStarted(client) {
  starting ??= (async () => {
    await musicdeps.ensureMusicDeps();
    await ensureServer();
    const m = getManager(client);
    if (!m.initiated) await m.init({ id: client.user.id, username: client.user.username });
    await waitForNode();
    log('node connected');
    return m;
  })().catch((e) => {
    starting = null;
    throw e;
  });
  return starting;
}

module.exports = {
  ensureStarted,
  getPlayer: (guildId) => manager?.getPlayer(guildId),
  createPlayer: (ctx, voiceChannelId) =>
    manager.createPlayer({
      guildId: ctx.guild.id,
      voiceChannelId,
      textChannelId: ctx.channel.id,
      selfDeaf: true,
      volume: 100,
    }),
  DATA_DIR,
};
