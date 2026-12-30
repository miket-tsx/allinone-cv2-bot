// Video and audio downloads from YouTube, Instagram, TikTok, X, Reddit, Twitch clips, SoundCloud
// and the ~1,800 other sites yt-dlp supports. The file is shrunk to fit the server's upload
// limit: first by picking a smaller format, then by re-encoding with ffmpeg. When even that
// can't fit, you get the link back instead of a broken upload.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { card, C, trunc } = require('../lib/ui');
const { assert, UserError, fmtDur } = require('../lib/util');
const bin = require('../lib/binaries');

const MAX_MINUTES = () => Number(process.env.DOWNLOAD_MAX_MINUTES) || 20;
const MAX_JOBS = 2; // downloads at once, across every server
let jobs = 0;

// Discord's upload limit for bots follows the server's boost level
function limitMB(guild) {
  if (process.env.DOWNLOAD_MAX_MB) return Number(process.env.DOWNLOAD_MAX_MB);
  const tier = guild?.premiumTier || 0;
  return tier >= 3 ? 100 : tier === 2 ? 50 : 10;
}

function extraArgs() {
  const a = ['--no-playlist', '--no-warnings', '--restrict-filenames'];
  // Instagram and some others want a logged-in session; export cookies.txt and point COOKIES_FILE at it
  if (process.env.COOKIES_FILE && fs.existsSync(process.env.COOKIES_FILE))
    a.push('--cookies', process.env.COOKIES_FILE);
  return a;
}

function why(stderr) {
  const line =
    stderr
      .split('\n')
      .filter((l) => l.includes('ERROR'))
      .pop() ||
    stderr.split('\n').pop() ||
    '';
  if (/login|sign in|cookies|private/i.test(line))
    return 'That post needs a logged-in account (private, age-restricted or login-walled). The owner can set COOKIES_FILE in .env.';
  if (/Unsupported URL/i.test(line)) return "That site isn't supported.";
  if (/not available|removed|404/i.test(line))
    return 'That video is gone or not available where the bot is hosted.';
  return `The download failed: ${trunc(line.replace(/^ERROR:\s*/, ''), 200)}`;
}

async function ytdlp(args, timeout) {
  const { cmd, args: full } = await bin.ytdlpArgs([...extraArgs(), ...args]);
  return bin.run(cmd, full, { timeout, maxBuffer: 64 * 1024 * 1024 });
}

async function probe(url) {
  const r = await ytdlp(['-J', '--skip-download', url], 60_000);
  if (!r.ok) throw new UserError(why(r.stderr));
  const info = JSON.parse(r.stdout);
  return {
    title: info.title || 'video',
    duration: info.duration || 0,
    site: info.extractor_key || info.extractor || 'site',
    url: info.webpage_url || url,
    uploader: info.uploader || info.channel || '',
  };
}

// Re-encode to hit a size: bitrate = size / duration, with a little headroom for the container
async function shrink(file, info, maxBytes, audio) {
  const ff = bin.getFfmpeg();
  if (!ff || !info.duration) return null;
  const totalKbps = Math.floor((maxBytes * 8 * 0.9) / info.duration / 1000);
  const out = file.replace(/\.[^.]+$/, '') + (audio ? '.small.mp3' : '.small.mp4');
  let args;
  if (audio) {
    if (totalKbps < 32) return null;
    args = ['-y', '-i', file, '-vn', '-b:a', `${Math.min(totalKbps, 128)}k`, out];
  } else {
    const audioKbps = totalKbps > 400 ? 96 : 64;
    const videoKbps = totalKbps - audioKbps;
    if (videoKbps < 120) return null;
    const height = videoKbps > 1500 ? 720 : videoKbps > 600 ? 480 : 360;
    args = [
      '-y',
      '-i',
      file,
      '-vf',
      `scale=-2:'min(${height},ih)'`,
      '-c:v',
      'libx264',
      '-preset',
      'veryfast',
      '-b:v',
      `${videoKbps}k`,
      '-maxrate',
      `${videoKbps}k`,
      '-bufsize',
      `${videoKbps * 2}k`,
      '-c:a',
      'aac',
      '-b:a',
      `${audioKbps}k`,
      '-movflags',
      '+faststart',
      out,
    ];
  }
  const r = await bin.run(ff, args, { timeout: 10 * 60_000 });
  return r.ok && fs.existsSync(out) ? out : null;
}

async function download(url, { audio = false, maxBytes }) {
  const info = await probe(url);
  assert(
    !info.duration || info.duration <= MAX_MINUTES() * 60,
    `That's ${fmtDur(info.duration * 1000)} long. I only grab things up to ${MAX_MINUTES()} minutes.`,
  );
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dl-'));
  const mb = Math.floor(maxBytes / 1024 / 1024);
  // Prefer a format that already fits, then fall back to small-ish ones that ffmpeg can shrink
  const format = audio
    ? ['-f', 'ba/b', '-x', '--audio-format', 'mp3', '--audio-quality', '5']
    : [
        '-f',
        `b[filesize<${mb}M][ext=mp4]/b[filesize_approx<${mb}M][ext=mp4]/bv*[height<=720][filesize<${mb}M]+ba/bv*[height<=720]+ba/b[height<=720]/b`,
        '-S',
        'vcodec:h264,ext:mp4:m4a',
        '--merge-output-format',
        'mp4',
      ];
  const r = await ytdlp([...format, '-o', path.join(dir, 'file.%(ext)s'), info.url], 8 * 60_000);
  const file = fs
    .readdirSync(dir)
    .map((f) => path.join(dir, f))
    .find((f) => !f.endsWith('.part') && !f.endsWith('.ytdl'));
  if (!r.ok || !file) {
    fs.rmSync(dir, { recursive: true, force: true });
    throw new UserError(why(r.stderr));
  }
  let final = file;
  if (fs.statSync(file).size > maxBytes) final = await shrink(file, info, maxBytes, audio);
  if (final && fs.statSync(final).size > maxBytes) final = null;
  return { info, dir, file: final, original: fs.statSync(file).size };
}

const cleanup = (dir) => setTimeout(() => fs.rmSync(dir, { recursive: true, force: true }), 60_000);

module.exports = [
  {
    name: 'download',
    description: 'Download a video from YouTube, Instagram, TikTok, X, Reddit and more, and post it here',
    aliases: ['dl', 'video', 'save'],
    defer: true,
    cooldown: 20,
    botPerms: ['AttachFiles'],
    options: [
      { name: 'link', type: 'string', required: true, rest: false, description: 'Link to the video or post' },
      {
        name: 'format',
        type: 'string',
        lower: true,
        choices: ['video', 'audio'],
        description: 'Video (default) or just the audio as mp3',
      },
    ],
    async run(ctx, a) {
      const url = String(a.link).replace(/^<|>$/g, '');
      assert(/^https?:\/\/\S+$/i.test(url), 'Give me a full link, starting with https://');
      assert(jobs < MAX_JOBS, "I'm already downloading a couple of things. Try again in a minute.");
      const audio = a.format === 'audio';
      const maxBytes = limitMB(ctx.guild) * 1024 * 1024 - 256 * 1024;
      jobs++;
      let result;
      try {
        await bin.getYtdlp().catch((e) => {
          console.error('[download]', e.message);
          throw new UserError(
            "I couldn't find yt-dlp and couldn't download it either. The owner can set YTDLP_PATH in .env.",
          );
        });
        result = await download(url, { audio, maxBytes });
      } finally {
        jobs--;
      }
      const { info, dir, file, original } = result;
      cleanup(dir);
      const head = `**${trunc(info.title, 180)}**${info.uploader ? ` by ${trunc(info.uploader, 60)}` : ''} · ${info.site}${info.duration ? ` · ${fmtDur(info.duration * 1000)}` : ''}`;
      if (!file)
        return card({
          title: '📦 Too big to upload',
          description: `${head}\n\nIt's ${(original / 1048576).toFixed(1)} MB and this server's upload limit is ${limitMB(ctx.guild)} MB. Even squeezed down it wouldn't fit without turning to mush.\n[Open the original](${info.url})${audio ? '' : '\nTip: `format: audio` gets just the sound, which is much smaller.'}`,
          color: C.warn,
        });
      const name = `${
        info.title
          .replace(/[^\w\- ]+/g, '')
          .trim()
          .slice(0, 60) || 'download'
      }${path.extname(file)}`;
      return {
        components: [],
        content: `${audio ? '🎵' : '🎬'} ${head}\n<${info.url}>`,
        files: [{ attachment: file, name }],
        allowedMentions: { parse: [] },
      };
    },
  },
];

module.exports.limitMB = limitMB;
module.exports.download = download;
