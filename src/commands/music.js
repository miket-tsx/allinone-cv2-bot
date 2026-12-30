// Music through a local Lavalink node (src/lib/lavalink.js) — it owns searching, decoding
// and the voice connection; this file is just the commands on top. The node, its jar and
// the lavalink-client package all fetch themselves on first play (panel has no shell),
// so there is nothing to install by hand anymore.
const { card, ok, C, trunc } = require('../lib/ui');
const { assert, UserError, fmtDur } = require('../lib/util');
const { isOn } = require('../lib/features');
const lava = require('../lib/lavalink');

function trackLine(t, i) {
  const info = t?.info || {};
  const dur = info.isStream ? 'live' : fmtDur(info.duration || 0);
  return `${i != null ? `${i}. ` : ''}**[${trunc(info.title || 'Unknown title', 100)}](${info.uri || ''})** (${dur})`;
}

function playerFor(ctx, needSameChannel = true) {
  const player = lava.getPlayer(ctx.guild.id);
  assert(player, "Nothing's playing right now.");
  if (needSameChannel)
    assert(ctx.member.voice?.channelId === player.voiceChannelId, 'Join my voice channel first.');
  return player;
}

async function search(player, query, user) {
  const isUrl = /^https?:\/\//.test(query);
  const res = await player.search({ query: isUrl ? query : `ytsearch:${query}` }, user).catch((e) => {
    console.warn('[music] search failed:', e.message);
    return null;
  });
  if (res?.exception) console.warn('[music] search failed:', res.exception.message || res.exception.severity);
  return res?.tracks?.length ? res : null;
}

const base = { guildOnly: true, category: 'music' };
module.exports = [
  {
    ...base,
    name: 'play',
    description: 'Play a song or a link in your voice channel',
    aliases: ['p'],
    defer: true,
    options: [{ name: 'song', description: 'Song name, or a link', required: true }],
    async run(ctx, a) {
      assert(isOn(ctx.guild.id, 'music'), 'Music is switched off in this server.');
      const vc = ctx.member?.voice?.channel;
      assert(vc, 'Join a voice channel first.');
      await lava.ensureStarted(ctx.client);
      let player = lava.getPlayer(ctx.guild.id);
      if (player) assert(player.voiceChannelId === vc.id, "I'm already playing in another channel.");
      else {
        player = lava.createPlayer(ctx, vc.id);
        await player.connect();
      }
      const res = await search(player, a.song.trim(), ctx.user);
      if (!res) throw new UserError("I couldn't find that song.");
      const wasCurrent = player.queue.current;
      player.queue.add(res.tracks);
      if (!player.playing) {
        if (!player.queue.current) await player.play();
        else await player.resume().catch(() => {});
      }
      if (res.playlistInfo && res.tracks.length > 1)
        return ok(
          `Queued playlist **${trunc(res.playlistInfo.name || 'Playlist', 80)}** (${res.tracks.length} tracks).`,
        );
      const first = res.tracks[0];
      if (wasCurrent)
        return ok(`Queued **${trunc(first.info.title, 150)}** at #${player.queue.tracks.length}.`);
      const now = player.queue.current || first;
      return card({
        description: `🎶 Now playing **[${trunc(now.info.title, 150)}](${now.info.uri})** (${fmtDur(now.info.duration || 0)})`,
        color: C.fun,
      });
    },
  },
  {
    ...base,
    name: 'skip',
    description: 'Skip the song that is playing',
    aliases: ['s'],
    async run(ctx) {
      const player = playerFor(ctx);
      if (!player.queue.current) return ok('Nothing is playing right now.');
      await player.setRepeatMode('off').catch(() => {});
      await player.skip();
      return ok('⏭ Skipped.');
    },
  },
  {
    ...base,
    name: 'stop',
    description: 'Stop the music and leave the voice channel',
    aliases: ['leave'],
    async run(ctx) {
      const player = playerFor(ctx);
      await player.destroy('Stopped by user');
      return ok('Stopped. See ya! 👋');
    },
  },
  {
    ...base,
    name: 'pause',
    description: 'Pause the music',
    async run(ctx) {
      const player = playerFor(ctx);
      await player.pause(true);
      return ok('⏸ Paused.');
    },
  },
  {
    ...base,
    name: 'resume',
    description: 'Resume the music',
    async run(ctx) {
      const player = playerFor(ctx);
      await player.resume();
      return ok('▶ Back on.');
    },
  },
  {
    ...base,
    name: 'queue',
    description: 'Show what is queued up next',
    aliases: ['q'],
    async run(ctx) {
      const player = playerFor(ctx, false);
      const lines = [];
      if (player.queue.current) lines.push(`🎶 Now: ${trackLine(player.queue.current)}`);
      const upNext = player.queue.tracks || [];
      if (upNext.length) {
        lines.push('', '**Up next:**', ...upNext.slice(0, 15).map((t, i) => trackLine(t, i + 1)));
        if (upNext.length > 15) lines.push(`…and ${upNext.length - 15} more`);
      }
      if (!lines.length) lines.push('Nothing queued.');
      if (player.repeatMode === 'track') lines.push('', '🔁 Looping this song.');
      else if (player.repeatMode === 'queue') lines.push('', '🔁 Looping the queue.');
      return card({ title: 'Music queue', description: lines.join('\n') });
    },
  },
  {
    ...base,
    name: 'nowplaying',
    description: 'Show the song playing right now',
    aliases: ['np'],
    async run(ctx) {
      const player = playerFor(ctx, false);
      const cur = player.queue.current;
      assert(cur, "Nothing's playing right now.");
      const by = cur.requester?.id || cur.requester;
      const askedBy = by && /^\d{15,}$/.test(String(by)) ? `, asked for by <@${by}>` : '';
      return card({
        description: `🎶 Now playing **[${trunc(cur.info.title, 150)}](${cur.info.uri})** (${fmtDur(cur.info.duration || 0)})${askedBy}`,
        color: C.fun,
      });
    },
  },
  {
    ...base,
    name: 'loop',
    description: 'Loop the current song on or off',
    async run(ctx) {
      const player = playerFor(ctx);
      const next = player.repeatMode === 'track' ? 'off' : 'track';
      await player.setRepeatMode(next);
      return ok(next === 'track' ? '🔁 Looping this song.' : 'Loop off.');
    },
  },
];
